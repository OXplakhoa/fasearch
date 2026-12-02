import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { readBoundedJsonObject } from "../src/lib/server/bounded-json.ts";
import { unwrap } from "../src/lib/mgmt-client.ts";
import { notificationApi } from "../src/lib/notification-client.ts";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const req = (body, headers = {}) => new Request("http://localhost/api", { method: "POST", body, headers });

describe("bounded JSON reader", () => {
  test("accepts a plain object and rejects malformed/non-object bodies", async () => {
    assert.deepEqual(await readBoundedJsonObject(req('{"code":"SAVE"}'), 64), { ok: true, body: { code: "SAVE" } });
    for (const body of ["{", "null", "[]", "true"]) {
      assert.deepEqual(await readBoundedJsonObject(req(body), 64), { ok: false, reason: "INVALID" });
    }
  });

  test("enforces actual UTF-8 byte length despite a misleading Content-Length", async () => {
    const body = JSON.stringify({ code: "é" });
    assert.ok(Buffer.byteLength(body) > 5);
    assert.deepEqual(await readBoundedJsonObject(req(body, { "content-length": "1" }), 5), { ok: false, reason: "TOO_LARGE" });
    assert.deepEqual(await readBoundedJsonObject(req("{}", { "content-length": "100" }), 5), { ok: false, reason: "TOO_LARGE" });
  });
});

describe("unwrap envelope helper", () => {
  test("returns result on ok envelope", async () => {
    const response = jsonResponse({ success: true, code: 200, message: "ok", result: { maSp: 7 } });
    assert.deepEqual(await unwrap(response), { maSp: 7 });
  });

  test("joins message + field errors on 409 and reports HTTP status on non-JSON", async () => {
    const conflict = jsonResponse(
      { success: false, code: 409, message: "Trùng", result: null, errors: [{ field: "tenDanhMuc", reason: "Đã tồn tại" }] },
      409,
    );
    await assert.rejects(() => unwrap(conflict), /Trùng: Đã tồn tại/);

    const html = new Response("<html/>", { status: 502, headers: { "content-type": "text/html" } });
    await assert.rejects(() => unwrap(html), /HTTP 502/);
  });
});

describe("notification client", () => {
  test("preserves server rejection, sends PUT preference JSON, and marks read via POST", async () => {
    let sent;
    await withFetch(
      async (url, init) => {
        sent = { url, ...init };
        if (url === "/api/admin/notifications") {
          return jsonResponse({ success: false, message: "Không có quyền" }, 403);
        }
        if (url === "/api/customer-account/notifications/preferences") {
          return jsonResponse({ success: true, result: { orderUpdates: false } });
        }
        return jsonResponse({ success: true, result: { read: true } });
      },
      async () => {
        await assert.rejects(notificationApi("/api/admin/notifications"), /Không có quyền/);
        assert.deepEqual(await notificationApi("/api/customer-account/notifications/preferences", { orderUpdates: false }), { orderUpdates: false });
        assert.equal(sent.method, "PUT");
        assert.equal(sent.cache, "no-store");
        assert.equal(sent.body, '{"orderUpdates":false}');

        assert.deepEqual(await notificationApi("/api/admin/notifications/42/read", {}, "POST"), { read: true });
        assert.equal(sent.url, "/api/admin/notifications/42/read");
        assert.equal(sent.method, "POST");
      },
    );
  });
});
