import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server.js";
import { blockerTarget, readBlocker } from "../src/lib/trash-blocker.ts";
import { deletedByLabel, getTrashPage, restoreTrashItem, TrashAdminError } from "../src/lib/admin-trash-client.ts";
import { deleteCustomer } from "../src/lib/admin-customer-client.ts";
import { deleteAccount, deleteEmployee } from "../src/lib/admin-people-client.ts";
import { deleteCategory, deleteProduct, deleteVariant } from "../src/lib/admin-catalog-client.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("trash blocker navigation", () => {
  it("accepts only known kinds with positive integer ids from upstream", () => {
    assert.equal(readBlocker(null), null);
    assert.equal(readBlocker({ kind: "ORDER", id: 4 }), null);
    assert.equal(readBlocker({ kind: "PRODUCT", id: "4" }), null);
    assert.equal(readBlocker({ kind: "PRODUCT", id: 0 }), null);
    assert.deepEqual(readBlocker({ kind: "VARIANT", id: 9, inTrash: false, parentId: 3, extra: "x" }), {
      kind: "VARIANT",
      id: 9,
      inTrash: false,
      parentId: 3,
    });
  });

  it("opens trash tab for trashed deps and live page only when role may view it", () => {
    const trashed = { kind: "PRODUCT", id: 42, inTrash: true, parentId: null };
    assert.deepEqual(blockerTarget(trashed, "STAFF", ["TRASH_VIEW"]), { type: "tab", tab: "products" });
    const live = { kind: "VARIANT", id: 9, inTrash: false, parentId: 3 };
    assert.deepEqual(blockerTarget(live, "STAFF", ["PRODUCT_VIEW"]), { type: "link", href: "/quan-tri/san-pham/3" });
    assert.equal(blockerTarget(live, "STAFF", ["TRASH_VIEW"]), null);
    assert.deepEqual(blockerTarget({ kind: "EMPLOYEE", id: 5, inTrash: false, parentId: null }, "OWNER", []), {
      type: "link",
      href: "/quan-tri/nhan-vien/5",
    });
    assert.equal(blockerTarget({ kind: "EMPLOYEE", id: 5, inTrash: false, parentId: null }, "STAFF", ["CUSTOMER_VIEW"]), null);
  });

  it("never offers account blockers to a manager", () => {
    const account = { kind: "ACCOUNT", id: 18, inTrash: true, parentId: null };
    assert.equal(blockerTarget(account, "STAFF", ["TRASH_VIEW"]), null);
    assert.deepEqual(blockerTarget(account, "SYSTEM_ADMIN", []), { type: "tab", tab: "accounts" });
  });
});

describe("trash & soft-delete client adapters", () => {
  it("deletedByLabel falls back to Hệ thống when actor is blank", () => {
    assert.equal(deletedByLabel(null), "Hệ thống");
    assert.equal(deletedByLabel("   "), "Hệ thống");
    assert.equal(deletedByLabel(" admin.a "), "admin.a");
  });

  it("getTrashPage and restoreTrashItem call the BFF and surface parsed 409 blockers", () => {
    const calls = [];
    return withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body });
        if (String(url).includes("/restore")) {
          return jsonResponse(
            {
              success: false,
              code: 4402,
              message: "Cần khôi phục sản phẩm trước.",
              blocker: { kind: "PRODUCT", id: 42, inTrash: true, parentId: null },
            },
            409,
          );
        }
        return jsonResponse(
          envelope({ content: [], pageNumber: 0, pageSize: 20, totalElements: 0, totalPages: 0, last: true }),
        );
      },
      async () => {
        const page = await getTrashPage("products", 0, 20);
        assert.deepEqual(page.content, []);
        assert.equal(calls[0].url, "/api/admin/trash/products?page=0&size=20");

        await assert.rejects(restoreTrashItem("variants", 9), (err) => {
          assert.ok(err instanceof TrashAdminError);
          assert.equal(err.status, 409);
          assert.equal(err.code, 4402);
          assert.deepEqual(err.blocker, { kind: "PRODUCT", id: 42, inTrash: true, parentId: null });
          return true;
        });
        assert.equal(calls[1].url, "/api/admin/trash/variants/9/restore");
        assert.equal(calls[1].method, "POST");
      },
    );
  });

  it("all 6 soft-delete clients send DELETE with JSON { reason }", () => {
    const calls = [];
    return withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body });
        return jsonResponse(envelope(true));
      },
      async () => {
        await deleteCustomer("1", "Trùng hồ sơ");
        await deleteEmployee(2, "Nghỉ việc");
        await deleteAccount(3, "Thu hồi");
        await deleteProduct("4", "Ngừng bán");
        await deleteVariant(5, "Hết mẫu");
        await deleteCategory(6, "Gộp danh mục");
        assert.equal(calls.length, 6);
        for (const c of calls) {
          assert.equal(c.method, "DELETE");
          assert.equal(c.headers["content-type"], "application/json");
          assert.ok(JSON.parse(c.body).reason.length > 0, c.url);
        }
      },
    );
  });
});

describe("trash & soft-delete BFF behavior", () => {
  const origin = "https://admin.example.test";
  const backend = "https://backend.example.test";
  let prevOrigin;
  let prevBe;
  let prevAuthBe;
  let deregister;
  let BE;
  let vietnameseFor;
  let trashRead;
  let trashRestore;
  let deleteWithReason;
  let AUTH_ATTEMPT_COOKIE;
  let AUTH_COOKIE;

  before(async () => {
    prevOrigin = process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    prevBe = process.env.FASEARCH_BACKEND_URL;
    prevAuthBe = process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    process.env.FASEARCH_AUTH_PILOT_ORIGIN = origin;
    process.env.FASEARCH_BACKEND_URL = backend;
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = backend;

    deregister = registerNextAlias();
    ({ BE, vietnameseFor, trashRead, trashRestore } = await import("../src/lib/server/admin-trash.ts"));
    ({ deleteWithReason } = await import("../src/lib/server/admin-delete.ts"));
    ({ AUTH_ATTEMPT_COOKIE, AUTH_COOKIE } = await import("../src/lib/server/customer-auth.ts"));
    assert.equal(BE, backend);
  });

  after(() => {
    deregister?.();
    if (prevOrigin === undefined) delete process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    else process.env.FASEARCH_AUTH_PILOT_ORIGIN = prevOrigin;
    if (prevBe === undefined) delete process.env.FASEARCH_BACKEND_URL;
    else process.env.FASEARCH_BACKEND_URL = prevBe;
    if (prevAuthBe === undefined) delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    else process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = prevAuthBe;
  });

  it("vietnameseFor forwards guard codes 4401-4408 and DEMO_READ_ONLY while masking raw 500s", () => {
    assert.deepEqual(vietnameseFor(409, 4401, "Cần khôi phục danh mục trước."), {
      message: "Cần khôi phục danh mục trước.",
      code: 4401,
    });
    assert.deepEqual(vietnameseFor(409, 4408, "Không thể khôi phục tài khoản."), {
      message: "Không thể khôi phục tài khoản.",
      code: 4408,
    });
    assert.equal(vietnameseFor(403, 4601, "ignored", "DEMO_READ_ONLY").code, 4601);
    assert.equal(vietnameseFor(404, 404, "raw entity not found").message, "Không tìm thấy mục này trong thùng rác.");
    assert.equal(vietnameseFor(500, 500, "NullPointerException").message, "Máy chủ chưa xử lý được yêu cầu. Thử lại sau.");
  });

  it("trashRead blocks STAFF on accounts before calling BE and allows SYSTEM_ADMIN", async () => {
    let role = "STAFF";
    const upstreamHits = [];
    await withFetch(
      async (url, init) => {
        if (String(url) === `${backend}/api/v1/auth/my-info`) {
          return jsonResponse({ result: { id: 1, role, status: "ACTIVE", isDemo: false } });
        }
        upstreamHits.push({ url: String(url), method: init?.method ?? "GET" });
        return jsonResponse(envelope({ content: [], pageNumber: 0, pageSize: 20, totalElements: 0, totalPages: 0, last: true }));
      },
      async () => {
        const makeReq = () =>
          new NextRequest(`${origin}/api/admin/trash/accounts`, {
            headers: { cookie: `${AUTH_ATTEMPT_COOKIE}=trash-test-attempt-01; ${AUTH_COOKIE}.trash-test-attempt-01=tok1` },
          });

        const staffRes = await trashRead(makeReq(), "accounts", "page=0&size=20");
        assert.equal(staffRes.status, 403);
        assert.equal(upstreamHits.length, 0);

        role = "SYSTEM_ADMIN";
        const adminRes = await trashRead(makeReq(), "accounts", "page=0&size=20");
        assert.equal(adminRes.status, 200);
        assert.deepEqual(upstreamHits, [{ url: `${backend}/api/v1/admin/trash/accounts?page=0&size=20`, method: "GET" }]);
      },
    );
  });

  it("trashRestore enforces origin, account SYSTEM_ADMIN role, 409 blocker pass-through, and DEMO_READ_ONLY", async () => {
    let role = "STAFF";
    let mode = "ok";
    let identityHits = 0;
    const upstreamHits = [];
    await withFetch(
      async (url, init) => {
        if (String(url) === `${backend}/api/v1/auth/my-info`) {
          identityHits++;
          return jsonResponse({ result: { id: 1, role, status: "ACTIVE", isDemo: false } });
        }
        upstreamHits.push({ url: String(url), method: init?.method, body: init?.body });
        if (mode === "blocker") {
          return jsonResponse(
            {
              success: false,
              code: 4402,
              message: "Cần khôi phục sản phẩm trước.",
              blocker: { kind: "PRODUCT", id: 42, inTrash: true, parentId: null, extra: "drop" },
            },
            409,
          );
        }
        if (mode === "demo") {
          return jsonResponse({ success: false, code: 4601, errorCode: "DEMO_READ_ONLY", message: "raw" }, 403);
        }
        return jsonResponse(envelope(true));
      },
      async () => {
        const makeReq = (reqOrigin = origin) =>
          new NextRequest(`${origin}/api/admin/trash/accounts/5/restore`, {
            method: "POST",
            headers: {
              origin: reqOrigin,
              "content-type": "application/json",
              cookie: `${AUTH_ATTEMPT_COOKIE}=trash-test-attempt-03; ${AUTH_COOKIE}.trash-test-attempt-03=tok1`,
            },
            body: JSON.stringify({}),
          });

        const badOrigin = await trashRestore(makeReq("https://evil.example.test"), "accounts", 5);
        assert.equal(badOrigin.status, 403);
        assert.equal((await badOrigin.json()).code, "BAD_ORIGIN");
        assert.equal(identityHits, 0);
        assert.equal(upstreamHits.length, 0);

        const staffDenied = await trashRestore(makeReq(), "accounts", 5);
        assert.equal(staffDenied.status, 403);
        assert.equal(upstreamHits.length, 0);

        role = "SYSTEM_ADMIN";
        const okRes = await trashRestore(makeReq(), "accounts", 5);
        assert.equal(okRes.status, 200);
        assert.equal((await okRes.json()).result, true);
        assert.deepEqual(upstreamHits, [
          { url: `${backend}/api/v1/admin/trash/accounts/5/restore`, method: "POST", body: "{}" },
        ]);

        mode = "blocker";
        const blockerRes = await trashRestore(makeReq(), "accounts", 9);
        assert.equal(blockerRes.status, 409);
        const blockerBody = await blockerRes.json();
        assert.equal(blockerBody.code, 4402);
        assert.equal(blockerBody.message, "Cần khôi phục sản phẩm trước.");
        assert.deepEqual(blockerBody.blocker, { kind: "PRODUCT", id: 42, inTrash: true, parentId: null });

        mode = "demo";
        const demoRes = await trashRestore(makeReq(), "accounts", 5);
        assert.equal(demoRes.status, 403);
        const demoBody = await demoRes.json();
        assert.equal(demoBody.code, 4601);
        assert.equal(demoBody.message, "Tài khoản demo chỉ xem.");
      },
    );
  });

  it("deleteWithReason enforces BAD_ORIGIN, systemOnly, 255-char reason limit, guard/DEMO_READ_ONLY, and 500 masking", async () => {
    let role = "STAFF";
    let upstreamMode = "ok";
    const requests = [];
    const upstreamHits = [];
    await withFetch(
      async (url, init) => {
        const call = { url: String(url), method: init?.method ?? "GET" };
        requests.push(call);
        if (call.url === `${backend}/api/v1/auth/my-info`) {
          return jsonResponse({ result: { id: 1, role, status: "ACTIVE", isDemo: false } });
        }
        upstreamHits.push(call);
        if (upstreamMode === "guard") {
          return jsonResponse({ success: false, code: 4403, message: "Tài khoản đang có đơn chờ." }, 409);
        }
        if (upstreamMode === "demo") {
          return jsonResponse({ success: false, code: 4601, errorCode: "DEMO_READ_ONLY", message: "raw" }, 403);
        }
        if (upstreamMode === "raw500") {
          return jsonResponse({ success: false, code: 500, message: "SQLIntegrityConstraintViolation" }, 500);
        }
        return jsonResponse(envelope(true));
      },
      async () => {
        const makeReq = (body, reqOrigin = origin) =>
          new NextRequest(`${origin}/api/admin/accounts/5`, {
            method: "DELETE",
            headers: {
              origin: reqOrigin,
              "content-type": "application/json",
              cookie: `${AUTH_ATTEMPT_COOKIE}=trash-test-attempt-02; ${AUTH_COOKIE}.trash-test-attempt-02=tok1`,
            },
            body: JSON.stringify(body),
          });
        const opts = { noun: "tài khoản", systemOnly: true, unavailable: "unavailable" };

        const badOrigin = await deleteWithReason(makeReq({ reason: "ok" }, "https://evil.example.test"), "/api/v1/admin/accounts/5", opts);
        assert.equal(badOrigin.status, 403);
        assert.equal((await badOrigin.json()).code, "BAD_ORIGIN");
        assert.deepEqual(requests, []);

        const denied = await deleteWithReason(makeReq({ reason: "ok" }), "/api/v1/admin/accounts/5", opts);
        assert.equal(denied.status, 403);
        assert.equal((await denied.json()).code, "ADMIN_REQUIRED");
        assert.equal(upstreamHits.length, 0);

        role = "SYSTEM_ADMIN";
        const tooLong = await deleteWithReason(makeReq({ reason: "x".repeat(256) }), "/api/v1/admin/accounts/5", opts);
        assert.equal(tooLong.status, 400);
        assert.equal((await tooLong.json()).code, "INVALID_REASON");

        const okRes = await deleteWithReason(makeReq({ reason: "ok" }), "/api/v1/admin/accounts/5", opts);
        assert.equal(okRes.status, 200);
        assert.deepEqual(upstreamHits, [{ url: `${backend}/api/v1/admin/accounts/5`, method: "DELETE" }]);

        upstreamMode = "guard";
        const guardRes = await deleteWithReason(makeReq({ reason: "ok" }), "/api/v1/admin/accounts/5", opts);
        assert.equal(guardRes.status, 409);
        const guardBody = await guardRes.json();
        assert.equal(guardBody.code, 4403);
        assert.equal(guardBody.message, "Tài khoản đang có đơn chờ.");

        upstreamMode = "demo";
        const demoRes = await deleteWithReason(makeReq({ reason: "ok" }), "/api/v1/admin/accounts/5", opts);
        assert.equal(demoRes.status, 403);
        const demoBody = await demoRes.json();
        assert.equal(demoBody.code, 4601);
        assert.equal(demoBody.message, "Tài khoản demo chỉ xem.");

        upstreamMode = "raw500";
        const masked = await deleteWithReason(makeReq({ reason: "ok" }), "/api/v1/admin/accounts/5", opts);
        assert.equal(masked.status, 500);
        assert.doesNotMatch((await masked.json()).message, /SQL/);
      },
    );
  });
});

describe("trash no-purge & route security guards", () => {
  it("never exposes permanent deletion, wires all 6 kinds, and keeps accountDelete systemOnly", () => {
    // Security guard: verifies UI/route files have no purge calls and accountDelete passes systemOnly: true.
    const trashPage = read("src/app/quan-tri/thung-rac/page.tsx");
    const trashClient = read("src/lib/admin-trash-client.ts");
    assert.doesNotMatch(trashPage, /purge|hard-delete|permanent/i);
    assert.doesNotMatch(trashPage, /method:\s*"DELETE"/);
    assert.doesNotMatch(trashClient, /purge|hard-delete|permanent/i);

    for (const route of ["src/app/api/admin/trash/[kind]/route.ts", "src/app/api/admin/trash/[kind]/[id]/restore/route.ts"]) {
      const src = read(route);
      for (const kind of ["products", "variants", "categories", "customers", "employees", "accounts"]) {
        assert.ok(src.includes(`"${kind}"`), `${route} missing ${kind}`);
      }
    }

    const peopleBff = read("src/lib/server/admin-people.ts");
    assert.match(peopleBff, /accountDelete[\s\S]*systemOnly:\s*true/);
  });
});
