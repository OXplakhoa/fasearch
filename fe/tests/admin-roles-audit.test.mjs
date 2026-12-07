import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canManage,
  hasPermission,
  missingGrantPrerequisite,
  missingRoutePermission,
  routePermission,
} from "../src/lib/admin-roles.ts";
import { roleLabel } from "../src/lib/admin-people-client.ts";
import { auditActions, auditObjects, auditQuery, auditRead } from "../src/lib/admin-audit.ts";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const missing = (route, ...grants) => missingRoutePermission(`/quan-tri/${route}`, "STAFF", grants);

describe("admin roles & route permissions", () => {
  it("maps role labels and canManage boundaries", () => {
    assert.equal(roleLabel("OWNER"), "Chủ cửa hàng");
    assert.equal(roleLabel("SYSTEM_ADMIN"), "Quản trị hệ thống");
    assert.equal(roleLabel("STAFF"), "Nhân viên");
    assert.equal(roleLabel("CUSTOMER"), "Khách hàng");
    assert.equal(roleLabel(null), "—");

    assert.equal(canManage("OWNER"), true);
    assert.equal(canManage("SYSTEM_ADMIN"), true);
    assert.equal(canManage("STAFF"), true);
    assert.equal(hasPermission("OWNER", [], "ROLE_MANAGE"), true);
    assert.equal(hasPermission("SYSTEM_ADMIN", ["ORDER_VIEW"], "ORDER_VIEW"), false);
    assert.equal(hasPermission("STAFF", [], "ROLE_MANAGE"), false);
    assert.equal(missingRoutePermission("/quan-tri/vai-tro", "STAFF", []), "ROLE_MANAGE");
    assert.equal(missingRoutePermission("/quan-tri/vai-tro", "OWNER", []), null);
    assert.equal(canManage("CUSTOMER"), false);
    assert.equal(canManage(null), false);
  });

  it("a POS-only cashier can open the register without order or customer access", () => {
    assert.equal(missing("pos", "POS_USE"), null);
    assert.equal(missing("don-hang/8", "POS_USE"), "ORDER_VIEW");
    assert.equal(missing("khach-hang/7", "POS_USE"), "CUSTOMER_VIEW");
    assert.equal(missing("pos", "ORDER_VIEW", "CUSTOMER_VIEW", "ORDER_CANCEL"), "POS_USE");
    assert.equal(missingGrantPrerequisite("POS_USE", new Set(["POS_USE"])), null);
  });

  it("category writers and product readers can enter category administration", () => {
    assert.equal(missing("danh-muc", "CATEGORY_MANAGE"), null);
    assert.equal(missing("danh-muc", "PRODUCT_VIEW"), null);
    assert.equal(missing("danh-muc", "PRODUCT_EDIT"), "PRODUCT_VIEW");
  });

  it("label printing requires both catalog and inventory reads", () => {
    assert.equal(missing("in-tem", "PRODUCT_VIEW"), "INVENTORY_VIEW");
    assert.equal(missing("in-tem", "INVENTORY_VIEW"), "PRODUCT_VIEW");
    assert.equal(missing("in-tem", "PRODUCT_VIEW", "INVENTORY_VIEW"), null);
  });

  it("CSV import and draft review are independent, with separate edit and publish controls", () => {
    assert.equal(missing("san-pham/nhap-csv", "PRODUCT_IMPORT"), null);
    assert.equal(missing("san-pham/nhap-csv", "PRODUCT_VIEW"), "PRODUCT_IMPORT");
    assert.equal(missing("san-pham/nhap/7", "PRODUCT_IMPORT"), "PRODUCT_VIEW");
    assert.equal(missing("san-pham/nhap/7", "PRODUCT_VIEW"), null);
    assert.equal(hasPermission("STAFF", ["PRODUCT_VIEW", "PRODUCT_EDIT"], "PRODUCT_PUBLISH"), false);
    assert.equal(hasPermission("STAFF", ["PRODUCT_VIEW", "PRODUCT_PUBLISH"], "PRODUCT_EDIT"), false);
    assert.equal(missingGrantPrerequisite("PRODUCT_IMPORT", new Set(["PRODUCT_IMPORT"])), null);
    assert.equal(missingGrantPrerequisite("PRODUCT_PUBLISH", new Set(["PRODUCT_PUBLISH"])), "PRODUCT_VIEW");
  });

  it("flags stock writers with no access to the SKU picker", () => {
    assert.equal(missingGrantPrerequisite("STOCKTAKE_CREATE", new Set(["STOCKTAKE_CREATE"])), "INVENTORY_VIEW");
    assert.equal(missingGrantPrerequisite("INVENTORY_RECEIPT_CREATE", new Set(["INVENTORY_RECEIPT_CREATE"])), "INVENTORY_VIEW");
    assert.equal(missingGrantPrerequisite("STOCKTAKE_CREATE", new Set(["STOCKTAKE_CREATE", "INVENTORY_VIEW"])), null);
  });
});

describe("admin audit", () => {
  it("requires explicit AUDIT_VIEW permission and never admits customers", () => {
    assert.equal(routePermission("/quan-tri/nhat-ky"), "AUDIT_VIEW");
    assert.equal(hasPermission("STAFF", [], "AUDIT_VIEW"), false);
    assert.equal(hasPermission("STAFF", ["AUDIT_VIEW"], "AUDIT_VIEW"), true);
    assert.equal(hasPermission("CUSTOMER", ["AUDIT_VIEW"], "AUDIT_VIEW"), false);
  });

  it("maps new audit object types and actions to Vietnamese labels", () => {
    for (const type of ["SALE_CAMPAIGN", "SALE_ITEM", "PRODUCT_DRAFT", "AI_SYNC", "SYSTEM_BACKUP"]) {
      assert.ok(auditObjects[type] && auditObjects[type].length > 0, type);
    }
    for (const action of ["CREATE", "UPDATE", "DELETE", "RESTORE", "DOWNLOAD"]) {
      assert.ok(auditActions[action] && auditActions[action].length > 0, action);
    }
  });

  it("encodes special characters in auditQuery and preserves 403 errors in auditRead", () =>
    withFetch(
      async (url, init) => {
        assert.equal(url, "/api/admin/audit/123");
        assert.equal(init.cache, "no-store");
        return jsonResponse({ success: false, message: "Không có quyền xem nhật ký." }, 403);
      },
      async () => {
        const filters = { q: " A&B%_ ", actor: "", from: "", to: "", objectType: "PRODUCT", action: "" };
        assert.equal(new URLSearchParams(auditQuery(filters)).get("q"), "A&B%_");
        assert.equal(new URLSearchParams(auditQuery(filters)).has("actor"), false);
        await assert.rejects(auditRead("/123"), /Không có quyền xem nhật ký/);
      },
    ));
});

describe("admin shell & BFF boundary guards", () => {
  it("guards the SYSTEM_ADMIN-only account boundary across AdminFrame and BFFs", () => {
    // Regression/security guard: verifies wiring in TSX/BFF modules that cannot be unit-imported directly in Node.
    const shell = read("src/components/admin-b/admin-frame.tsx");
    assert.match(shell, /href: "\/quan-tri\/tai-khoan-noi-bo"[^\n]*system: true/);
    assert.match(shell, /href: "\/quan-tri\/vai-tro"[^\n]*perm: "ROLE_MANAGE"/);
    assert.match(shell, /label: "Nhân sự", icon: "user-cog", perm: "EMPLOYEE_VIEW"\s*\}/);

    const people = read("src/lib/server/admin-people.ts");
    assert.match(people, /systemOnly && who\.identity\.role !== "SYSTEM_ADMIN"/);
    assert.match(people, /current\.role !== "OWNER" && checked\.body\.accountId !== undefined/);
    assert.match(people, /employeeUpdate[\s\S]*ctx\(request, false\)/);

    const roles = read("src/lib/server/admin-staff-roles.ts");
    assert.match(roles, /role === "SYSTEM_ADMIN"\) return authError/);

    for (const f of ["src/lib/server/admin-catalog.ts", "src/lib/server/admin-stock.ts", "src/lib/server/promotions-bff.ts"]) {
      assert.doesNotMatch(read(f), /identity\.role !== "(ADMIN|OWNER|SYSTEM_ADMIN)"/, f);
    }
  });

});
