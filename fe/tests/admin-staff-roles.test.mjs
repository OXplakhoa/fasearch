import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";

describe("staff role BFF (ADR 0003)", () => {
  const origin = "https://admin.example.test";
  const backend = "https://backend.example.test";
  const saved = {};
  let deregister;
  let bff;
  let AUTH_ATTEMPT_COOKIE;
  let AUTH_COOKIE;

  before(async () => {
    for (const k of ["FASEARCH_AUTH_PILOT_ORIGIN", "FASEARCH_BACKEND_URL", "FASEARCH_CUSTOMER_AUTH_BACKEND_URL"]) saved[k] = process.env[k];
    process.env.FASEARCH_AUTH_PILOT_ORIGIN = origin;
    process.env.FASEARCH_BACKEND_URL = backend;
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = backend;
    deregister = registerNextAlias();
    bff = await import("../src/lib/server/admin-staff-roles.ts");
    ({ AUTH_ATTEMPT_COOKIE, AUTH_COOKIE } = await import("../src/lib/server/customer-auth.ts"));
  });

  after(() => {
    deregister?.();
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  const cookie = () => `${AUTH_ATTEMPT_COOKIE}=roles-test-attempt-01; ${AUTH_COOKIE}.roles-test-attempt-01=tok1`;

  it("refuses SYSTEM_ADMIN before calling the backend and forwards OWNER and STAFF", async () => {
    let role = "SYSTEM_ADMIN";
    const hits = [];
    await withFetch(
      async (url, init) => {
        if (String(url) === `${backend}/api/v1/auth/my-info`) return jsonResponse({ result: { id: 1, role, status: "ACTIVE", isDemo: false } });
        hits.push({ url: String(url), method: init?.method ?? "GET" });
        return jsonResponse(envelope([]));
      },
      async () => {
        const req = () => new NextRequest(`${origin}/api/admin/staff-roles`, { headers: { cookie: cookie() } });
        const denied = await bff.roleList(req());
        assert.equal(denied.status, 403);
        assert.equal(hits.length, 0);
        for (const r of ["OWNER", "STAFF"]) {
          role = r;
          assert.equal((await bff.roleList(req())).status, 200);
        }
        assert.deepEqual(hits.map((h) => h.url), [`${backend}/api/v1/auth/roles`, `${backend}/api/v1/auth/roles`]);
      },
    );
  });

  it("validates role payloads and assigned role ids before forwarding", async () => {
    const hits = [];
    await withFetch(
      async (url, init) => {
        if (String(url) === `${backend}/api/v1/auth/my-info`) return jsonResponse({ result: { id: 1, role: "OWNER", status: "ACTIVE", isDemo: false } });
        hits.push({ url: String(url), method: init?.method, body: init?.body });
        return jsonResponse(envelope({ id: 9 }));
      },
      async () => {
        const post = (body) => new NextRequest(`${origin}/api/admin/staff-roles`, {
          method: "POST",
          headers: { origin, "content-type": "application/json", cookie: cookie() },
          body: JSON.stringify(body),
        });
        assert.equal((await bff.roleCreate(post({ name: "x" }))).status, 400);
        assert.equal((await bff.roleCreate(post({ name: "Thu ngân", permissions: ["bad code"] }))).status, 400);
        assert.equal(hits.length, 0);
        assert.equal((await bff.roleCreate(post({ name: "Thu ngân", permissions: ["ORDER_VIEW"] }))).status, 200);
        assert.equal(hits.length, 1);
        assert.equal(hits[0].method, "POST");

        const put = (body) => new NextRequest(`${origin}/api/admin/staff-roles/accounts/4`, {
          method: "PUT",
          headers: { origin, "content-type": "application/json", cookie: cookie() },
          body: JSON.stringify(body),
        });
        assert.equal((await bff.staffAccountAssign(put({ roleIds: ["1"] }), 4)).status, 400);
        assert.equal((await bff.staffAccountAssign(put({ roleIds: [1, 2] }), 4)).status, 200);
        assert.equal(hits.at(-1).url, `${backend}/api/v1/auth/roles/accounts/4`);
      },
    );
  });
});
