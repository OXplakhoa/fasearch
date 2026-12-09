import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseAttrTokens, toggleAttrToken, usedMeasurements, specGroups } from "../src/lib/catalog-enrichment.ts";
import { buildCatalogQuery, normalizeCatalogProductDetail } from "../src/lib/customer-catalog.ts";
import { aiBadge, changedAttributes, draftFromAttributes, toggleDraftValue } from "../src/lib/admin-enrichment-client.ts";
import { vi } from "../src/i18n/vi.ts";
import { en } from "../src/i18n/en.ts";
import { ja } from "../src/i18n/ja.ts";

describe("storefront attribute filters", () => {
  it("keeps only well-formed code:value tokens, sorted and unique", () => {
    assert.deepEqual(parseAttrTokens(["fit:slim", "color:black", "color:black", "bad", "COLOR:x", "a:b;c", ":x", "x:"]), ["color:black", "fit:slim"]);
  });
  it("toggles a token on and off", () => {
    assert.deepEqual(toggleAttrToken(["color:black"], "color:white"), ["color:black", "color:white"]);
    assert.deepEqual(toggleAttrToken(["color:black", "color:white"], "color:black"), ["color:white"]);
  });
  it("sends attr tokens in the catalogue query and drops malformed ones", () => {
    const q = new URLSearchParams(buildCatalogQuery({ page: 0, size: 12, sort: "id,desc", attrs: ["color:black", "fit:slim", "bad token"] }));
    assert.deepEqual(q.getAll("attr"), ["color:black", "fit:slim"]);
  });
  it("normalizes the product spec list and size chart flag", () => {
    const detail = normalizeCatalogProductDetail({
      id: 1, productName: "Áo", price: 100000, variants: [], hasSizeChart: true,
      attributes: [{ attributeCode: "color", attributeLabel: "Màu sắc", valueCode: "black", valueLabel: "Đen" }, { attributeCode: 1 }, null],
    });
    assert.equal(detail.hasSizeChart, true);
    assert.equal(detail.attributes.length, 1);
    assert.equal(normalizeCatalogProductDetail({ id: 1, productName: "Áo", price: 1, variants: [] }).hasSizeChart, false);
  });
  it("groups multi-value attributes on one spec row", () => {
    const rows = specGroups([
      { attributeCode: "material", attributeLabel: "Chất liệu", valueCode: "cotton", valueLabel: "Cotton" },
      { attributeCode: "color", attributeLabel: "Màu sắc", valueCode: "black", valueLabel: "Đen" },
      { attributeCode: "material", attributeLabel: "Chất liệu", valueCode: "denim", valueLabel: "Denim" },
    ]);
    assert.deepEqual(rows, [["material", "Chất liệu", "Cotton, Denim"], ["color", "Màu sắc", "Đen"]]);
    assert.deepEqual(specGroups(undefined), []);
  });
  it("renders only measurement columns that have a value", () => {
    const cols = usedMeasurements([{ sizeLabel: "S", chestCm: 90, waistCm: null }, { sizeLabel: "M", chestCm: 96 }]);
    assert.deepEqual(cols.map(([key]) => key), ["chestCm"]);
  });
});

describe("admin attribute editing", () => {
  const taxonomy = { single: { code: "fit", multiValue: false }, multi: { code: "color", multiValue: true } };
  it("single-value attributes replace, multi-value attributes toggle", () => {
    let d = toggleDraftValue({}, taxonomy.single, "slim");
    d = toggleDraftValue(d, taxonomy.single, "oversize");
    assert.deepEqual(d.fit, ["oversize"]);
    d = toggleDraftValue(d, taxonomy.multi, "black");
    d = toggleDraftValue(d, taxonomy.multi, "white");
    d = toggleDraftValue(d, taxonomy.multi, "black");
    assert.deepEqual(d.color, ["white"]);
  });
  it("sends only changed attributes so untouched AI values stay AI", () => {
    const saved = draftFromAttributes([
      { attributeCode: "fit", valueCode: "slim", source: "AI", locked: false },
      { attributeCode: "color", valueCode: "black", source: "AI", locked: false },
    ]);
    assert.deepEqual(changedAttributes(saved, saved), []);
    assert.deepEqual(changedAttributes(saved, { ...saved, fit: ["oversize"] }), [{ attributeCode: "fit", valueCodes: ["oversize"] }]);
    assert.deepEqual(changedAttributes(saved, { ...saved, color: [] }), [{ attributeCode: "color", valueCodes: [] }]);
  });
  it("shows the AI badge with the lowest confidence, and none for manual values", () => {
    const items = [
      { attributeCode: "color", valueCode: "black", source: "AI", confidence: 0.91, locked: false },
      { attributeCode: "color", valueCode: "white", source: "AI", confidence: 0.64, locked: false },
      { attributeCode: "fit", valueCode: "slim", source: "MANUAL", locked: true },
    ];
    assert.deepEqual(aiBadge(items, "color"), { percent: 64 });
    assert.equal(aiBadge(items, "fit"), null);
  });
});

describe("catalog enrichment wiring", () => {
  it("BFF routes only forward allowlisted enrichment paths", () => {
    const route = fs.readFileSync(new URL("../src/app/api/admin/catalog-enrichment/[...path]/route.ts", import.meta.url), "utf8");
    assert.match(route, /READ_PATHS/);
    assert.match(route, /matchesEnrichmentPath\(path, PUT_PATHS\)/);
    assert.doesNotMatch(route, /DELETE/);
  });
  it("size chart admin page and nav entry are permission-gated", () => {
    const roles = fs.readFileSync(new URL("../src/lib/admin-roles.ts", import.meta.url), "utf8");
    assert.match(roles, /bang-size[^\n]*PRODUCT_VIEW/);
  });
  it("new copy exists in vi, en and ja", () => {
    for (const key of ["AI gợi ý", "Cần xem lại", "Size gợi ý: {0}", "Gợi ý size"]) {
      assert.ok(vi[key] && en[key] && ja[key], key);
    }
  });
});
