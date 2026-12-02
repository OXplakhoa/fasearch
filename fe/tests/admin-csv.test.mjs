import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server.js";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";
import {
  csvFilename,
  customerCsvQuery,
  filenameFromDisposition,
  orderCsvQuery,
  personalDataNotice,
  productCsvQuery,
  stockCsvQuery,
} from "../src/lib/admin-csv.ts";
import {
  customerListQuery,
  isAccountStatus,
  isTierId,
  normalizeCustomerFilters,
} from "../src/lib/admin-customer-filters.ts";
import {
  IMPORT_HEADERS,
  IMPORT_MAX_FILE_BYTES,
  IMPORT_REQUIRED,
  canApplyCsv,
  draftHref,
  fileFingerprint,
  importSummary,
  pagedImportErrors,
  precheckCsvFile,
} from "../src/lib/admin-csv-import.ts";

const params = (query) => new URLSearchParams(query);
const sourceOf = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const cleanImport = (overrides = {}) => ({
  checksum: "a".repeat(64),
  totalRows: 3,
  validRows: 3,
  productCount: 3,
  errorCount: 0,
  truncated: false,
  errors: [],
  drafts: [],
  ...overrides,
});

describe("CSV export queries & filenames", () => {
  it("products carry keyword, category, status and omit blank filters", () => {
    const q = params(productCsvQuery({ keyword: "  Áo   sơ mi ", categoryId: "3", status: "ACTIVE" }));
    assert.equal(q.get("keyword"), "Áo sơ mi");
    assert.equal(q.get("categoryId"), "3");
    assert.equal(q.get("status"), "ACTIVE");

    assert.deepEqual([...params(productCsvQuery({ keyword: "", categoryId: "", status: "" })).keys()], []);
    assert.equal(params(productCsvQuery({ keyword: "a".repeat(150) })).get("keyword").length, 100);
  });

  it("stock and orders carry live-search and date-range filters", () => {
    assert.equal(params(stockCsvQuery({ keyword: "893850" })).get("keyword"), "893850");
    assert.equal(stockCsvQuery({ keyword: "" }), "");

    const q = params(orderCsvQuery({ keyword: "DH-2026", status: "SHIPPING", from: "2026-11-01", to: "2026-11-08" }));
    assert.equal(q.get("keyword"), "DH-2026");
    assert.equal(q.get("status"), "SHIPPING");
    assert.equal(q.get("startDate"), "2026-11-01");
    assert.equal(q.get("endDate"), "2026-11-08");
    assert.equal(params(orderCsvQuery({ keyword: "a" })).has("startDate"), false);
  });

  it("customer list and CSV carry the same tier/account filters and reject invalid values", () => {
    const list = params(customerListQuery({ keyword: " an ", tierId: "3", accountStatus: "LOCKED", page: 2, size: 10 }));
    const csv = params(customerCsvQuery({ keyword: " an ", tierId: "3", accountStatus: "LOCKED" }));
    for (const key of ["keyword", "tierId", "accountStatus"]) assert.equal(list.get(key), csv.get(key), key);
    assert.equal(list.get("page"), "2");
    assert.equal(csv.has("page"), false);

    assert.deepEqual(normalizeCustomerFilters({ tierId: "0", accountStatus: "DELETED" }), { tierId: "", accountStatus: "" });
    assert.deepEqual(normalizeCustomerFilters({ tierId: "x1", accountStatus: "active" }), { tierId: "", accountStatus: "" });
    assert.equal(customerListQuery({ tierId: "7; drop", accountStatus: "ALL", page: 0, size: 10 }), "page=0&size=10");
    assert.equal(isTierId("12"), true);
    assert.equal(isAccountStatus("INACTIVE"), true);
  });

  it("names files by dataset and Vietnam date across UTC boundaries", () => {
    assert.equal(csvFilename("products", new Date("2026-11-07T12:00:00+07:00")), "san-pham-2026-11-07.csv");
    assert.equal(csvFilename("stock", new Date("2026-11-07T12:00:00+07:00")), "ton-kho-2026-11-07.csv");
    assert.equal(csvFilename("orders", new Date("2026-11-07T12:00:00+07:00")), "don-hang-2026-11-07.csv");
    assert.equal(csvFilename("customers", new Date("2026-11-07T12:00:00+07:00")), "khach-hang-2026-11-07.csv");
    assert.equal(csvFilename("stock", new Date("2026-11-06T18:00:00Z")), "ton-kho-2026-11-07.csv");
  });

  it("reads server Content-Disposition filename and refuses path traversal", () => {
    assert.equal(filenameFromDisposition('attachment; filename="ton-kho-2026-11-07.csv"'), "ton-kho-2026-11-07.csv");
    assert.equal(filenameFromDisposition("attachment; filename=san-pham-2026-11-07.csv"), "san-pham-2026-11-07.csv");
    assert.equal(filenameFromDisposition('attachment; filename="../secret.csv"'), null);
    assert.equal(filenameFromDisposition('attachment; filename="a/b.csv"'), null);
    assert.equal(filenameFromDisposition('attachment; filename="data.txt"'), null);
    assert.equal(filenameFromDisposition(null), null);
  });

  it("shows explicit personal-data notice for customers and orders", () => {
    assert.match(personalDataNotice("customers"), /dữ liệu cá nhân/);
    assert.match(personalDataNotice("customers"), /số điện thoại, địa chỉ và ngày sinh/);
    assert.match(personalDataNotice("orders"), /dữ liệu cá nhân/);
    assert.match(personalDataNotice("orders"), /địa chỉ giao hàng/);
  });
});

describe("CSV import pre-checks, apply guard & errors", () => {
  it("validates CSV file extension, MIME type, non-empty and 5MB cap", () => {
    assert.equal(precheckCsvFile({ name: "san-pham.csv", size: 1200, type: "text/csv" }), null);
    assert.equal(precheckCsvFile({ name: "a.csv", size: 1, type: "" }), null);
    assert.equal(precheckCsvFile({ name: "a.csv", size: 1, type: "application/vnd.ms-excel" }), null);
    assert.equal(precheckCsvFile({ name: "a.csv", size: 1, type: "text/plain" }), null);

    assert.match(precheckCsvFile({ name: "a.txt", size: 10, type: "text/csv" }), /\.csv/);
    assert.match(precheckCsvFile({ name: "a.csv", size: 0, type: "text/csv" }), /trống/);
    assert.match(precheckCsvFile({ name: "a.csv", size: 10, type: "application/pdf" }), /CSV/);
    assert.match(precheckCsvFile({ name: "a.csv", size: IMPORT_MAX_FILE_BYTES + 1, type: "text/csv" }), /5 MB/);
  });

  it("fingerprints file and guards apply on matching clean checksum", () => {
    const base = { name: "a.csv", size: 10, lastModified: 1000 };
    assert.equal(fileFingerprint(base), "a.csv|10|1000");
    assert.notEqual(fileFingerprint(base), fileFingerprint({ ...base, size: 11 }));
    assert.notEqual(fileFingerprint(base), fileFingerprint({ ...base, lastModified: 1001 }));

    assert.equal(canApplyCsv(cleanImport(), "a.csv|10|1", "a.csv|10|1"), true);
    assert.equal(canApplyCsv(cleanImport(), "a.csv|10|1", "a.csv|10|2"), false);
    assert.equal(canApplyCsv(cleanImport(), "", ""), false);
    assert.equal(canApplyCsv(null, "a.csv|10|1", "a.csv|10|1"), false);
    assert.equal(canApplyCsv(cleanImport({ errorCount: 1 }), "f", "f"), false);
    assert.equal(canApplyCsv(cleanImport({ checksum: "short" }), "f", "f"), false);
  });

  it("splits errors into 20-row pages, clamps bounds, and formats summary + draft links", () => {
    const errors = Array.from({ length: 45 }, (_, index) => ({
      row: index + 2,
      column: "Giá bán",
      code: "INVALID_NUMBER",
      message: "Giá bán phải là số không âm.",
    }));
    const first = pagedImportErrors(errors, 0);
    assert.equal(first.rows.length, 20);
    assert.equal(first.totalPages, 3);
    assert.equal(first.page, 0);

    const last = pagedImportErrors(errors, 2);
    assert.equal(last.rows.length, 5);
    assert.equal(last.rows[0].row, 42);
    assert.equal(pagedImportErrors(errors, 99).page, 2);
    assert.equal(pagedImportErrors(errors, -3).page, 0);

    assert.match(importSummary(cleanImport()), /3 dòng · 3 hợp lệ · 3 sản phẩm · không có lỗi/);
    assert.match(importSummary(cleanImport({ errorCount: 2 })), /2 lỗi/);
    assert.equal(draftHref(42), "/quan-tri/san-pham/nhap/42");
  });
});

describe("CSV BFF security & timeout guards", () => {
  it("gates export and import on adminIdentity, caps import at 6MiB, and avoids 12s timeouts", () => {
    // Security/timeout guard: ensures long CSV streams/imports are not aborted at 12s and body limit stays capped.
    const csvBff = sourceOf("src/lib/server/admin-csv.ts");
    assert.match(csvBff, /import\s*\{[^}]*\badminIdentity\b[^}]*\}\s*from\s*"@\/lib\/server\/admin-bff"/);
    assert.equal(csvBff.includes("AbortSignal.timeout"), false);

    const importRoute = sourceOf("src/app/api/admin/csv/products/import/route.ts");
    assert.match(importRoute, /adminIdentity/);
    assert.match(importRoute, /MAX_BODY_BYTES = 6 \* 1024 \* 1024/);
    assert.equal(importRoute.includes("AbortSignal.timeout(12000)"), false);
  });
});

describe("CSV BFF route behavior", () => {
  const backend = "https://backend.example.test";
  let prevBe;
  let prevAuthBe;
  let deregister;
  let getTemplate;
  let postImport;
  let AUTH_ATTEMPT_COOKIE;
  let AUTH_COOKIE;

  before(async () => {
    prevBe = process.env.FASEARCH_BACKEND_URL;
    prevAuthBe = process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    process.env.FASEARCH_BACKEND_URL = backend;
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = backend;

    deregister = registerNextAlias();
    ({ GET: getTemplate } = await import("../src/app/api/admin/csv/products/template/route.ts"));
    ({ POST: postImport } = await import("../src/app/api/admin/csv/products/import/route.ts"));
    ({ AUTH_ATTEMPT_COOKIE, AUTH_COOKIE } = await import("../src/lib/server/customer-auth.ts"));
  });

  after(() => {
    deregister?.();
    if (prevBe === undefined) delete process.env.FASEARCH_BACKEND_URL;
    else process.env.FASEARCH_BACKEND_URL = prevBe;
    if (prevAuthBe === undefined) delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    else process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = prevAuthBe;
  });

  it("template route requires adminIdentity and proxies CSV headers/body from BE", async () => {
    let role = "CUSTOMER";
    const upstreamHits = [];
    await withFetch(
      async (url, init) => {
        if (String(url) === `${backend}/api/v1/auth/my-info`) {
          return jsonResponse({ result: { id: 1, role, status: "ACTIVE", isDemo: false } });
        }
        upstreamHits.push({ url: String(url), method: init?.method, headers: init?.headers });
        return new Response("ten_sp,gia_ban\n", {
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="san-pham-mau.csv"',
          },
        });
      },
      async () => {
        const makeReq = (withCookie = true) =>
          new NextRequest("https://admin.example.test/api/admin/csv/products/template", {
            headers: withCookie
              ? { cookie: `${AUTH_ATTEMPT_COOKIE}=csv-test-attempt-01; ${AUTH_COOKIE}.csv-test-attempt-01=tok1` }
              : {},
          });

        assert.equal((await getTemplate(makeReq(false))).status, 401);
        assert.equal((await getTemplate(makeReq(true))).status, 403);
        assert.equal(upstreamHits.length, 0);

        role = "STAFF";
        const okRes = await getTemplate(makeReq(true));
        assert.equal(okRes.status, 200);
        assert.equal(await okRes.text(), "ten_sp,gia_ban\n");
        assert.equal(okRes.headers.get("cache-control"), "no-store");
        assert.equal(okRes.headers.get("content-type"), "text/csv; charset=utf-8");
        assert.equal(okRes.headers.get("content-disposition"), 'attachment; filename="san-pham-mau.csv"');
        assert.equal(upstreamHits.length, 1);
        assert.equal(upstreamHits[0].url, `${backend}/api/v1/admin/csv/products/template`);
        assert.equal(upstreamHits[0].method, "GET");
        assert.equal(upstreamHits[0].headers.authorization, "Bearer tok1");
        assert.equal(upstreamHits[0].headers.accept, "text/csv");
      },
    );
  });

  it("import route enforces adminIdentity, multipart/form-data, 64-hex apply checksum, and 6MiB cap", async () => {
    let role = "CUSTOMER";
    const upstreamHits = [];
    const validChecksum = "a".repeat(64);
    await withFetch(
      async (url, init) => {
        if (String(url) === `${backend}/api/v1/auth/my-info`) {
          return jsonResponse({ result: { id: 1, role, status: "ACTIVE", isDemo: false } });
        }
        upstreamHits.push({ url: String(url), method: init?.method, headers: new Headers(init?.headers), body: init?.body });
        return jsonResponse({ success: true, code: 200, result: { totalRows: 1 } });
      },
      async () => {
        const csv = "ten_sp,gia_ban\nÁo thử,100000\n";
        const csvForm = () => {
          const form = new FormData();
          form.set("file", new File([csv], "products.csv", { type: "text/csv" }));
          return form;
        };
        const makeReq = (query = "", { withCookie = true, contentType, body = csvForm() } = {}) =>
          new NextRequest(`https://admin.example.test/api/admin/csv/products/import${query}`, {
            method: "POST",
            headers: {
              ...(contentType ? { "content-type": contentType } : {}),
              ...(withCookie ? { cookie: `${AUTH_ATTEMPT_COOKIE}=csv-test-attempt-02; ${AUTH_COOKIE}.csv-test-attempt-02=tok1` } : {}),
            },
            body,
          });

        assert.equal((await postImport(makeReq("?dryRun=true", { withCookie: false }))).status, 401);
        assert.equal((await postImport(makeReq("?dryRun=true"))).status, 403);
        assert.equal(upstreamHits.length, 0);

        role = "ADMIN";
        const wrongType = await postImport(makeReq("?dryRun=true", { contentType: "application/json", body: "{}" }));
        assert.equal(wrongType.status, 400);

        for (const badQuery of ["", "?dryRun=false", "?checksum=short", `?checksum=${"g".repeat(64)}`,
          `?dryRun=false&checksum=${"a".repeat(65)}`]) {
          const res = await postImport(makeReq(badQuery));
          assert.equal(res.status, 400, badQuery);
          assert.equal((await res.json()).code, "CHECKSUM_REQUIRED", badQuery);
        }
        assert.equal(upstreamHits.length, 0);

        const oversize = await postImport(makeReq("?dryRun=true", {
          contentType: "multipart/form-data; boundary=oversize-test",
          body: new Uint8Array(6 * 1024 * 1024 + 1),
        }));
        assert.equal(oversize.status, 413);
        assert.equal((await oversize.json()).code, "PAYLOAD_TOO_LARGE");
        assert.equal(upstreamHits.length, 0);

        for (const [index, query] of ["?dryRun=true", `?checksum=${validChecksum}`].entries()) {
          const request = makeReq(query);
          const contentType = request.headers.get("content-type");
          assert.match(contentType, /^multipart\/form-data; boundary=\S+$/);
          const expectedBody = Buffer.from(await request.clone().arrayBuffer());

          const response = await postImport(request);
          assert.equal(response.status, 200, query);
          assert.equal(upstreamHits.length, index + 1, query);
          const upstream = upstreamHits[index];
          assert.equal(upstream.url, `${backend}/api/v1/admin/csv/products/import${query}`);
          assert.equal(upstream.method, "POST");
          assert.equal(upstream.headers.get("authorization"), "Bearer tok1");
          assert.equal(upstream.headers.get("content-type"), contentType);
          assert.ok(upstream.body, "expected the multipart request body");
          assert.deepEqual(Buffer.from(upstream.body), expectedBody);
        }
      },
    );
  });
});

it("required import columns are a subset of the template headers", () => {
  assert.deepEqual(IMPORT_REQUIRED, ["Tên sản phẩm", "Danh mục", "Giá bán"]);
  for (const name of IMPORT_REQUIRED) assert.ok(IMPORT_HEADERS.includes(name), name);
});
