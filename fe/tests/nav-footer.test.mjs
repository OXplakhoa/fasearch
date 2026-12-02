import test from "node:test";
import assert from "node:assert/strict";
import {
  brandDisplayName,
  brandMonogram,
  normalizeBrandsPayload,
  selectTopMenuBrands,
} from "../src/components/storefront/brand-menu-data.ts";
import {
  activeSocialLinks,
  FOOTER_CONTACT,
  FOOTER_SOCIAL,
} from "../src/components/storefront/footer-config.ts";

test("brandDisplayName and brandMonogram normalize brand labels and fallbacks", () => {
  assert.equal(brandDisplayName("mlb-korea", "MLB"), "MLB Korea");
  assert.equal(brandDisplayName("mlb-korea", "MLB Korea"), "MLB Korea");
  assert.equal(brandDisplayName("rubies", " Rubies "), "Rubies");

  assert.equal(brandMonogram("Under Armour"), "UA");
  assert.equal(brandMonogram("New Balance"), "NB");
  assert.equal(brandMonogram("BAPE"), "BA");
  assert.equal(brandMonogram(" "), "FS");
});

test("normalizeBrandsPayload excludes mlb reference, maps logo URLs, and keeps counts", () => {
  const rows = normalizeBrandsPayload([
    { id: 6, slug: "mlb", name: "MLB", logoUrl: "/api/v1/brands/mlb/logo", country: "US" },
    { id: 32, slug: "mlb-korea", name: "MLB", logoUrl: "/api/v1/brands/mlb-korea/logo", country: "KR", productCount: 144 },
    { id: 14, slug: "vans", name: "Vans", logoUrl: null, country: "US", productCount: 145 },
    { id: 29, slug: "clownz", name: "ClownZ", logoUrl: "/api/v1/brands/clownz/logo", country: "VN" },
    { id: 0, slug: "bad", name: "Bad" },
  ]);

  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((b) => b.slug), ["mlb-korea", "vans", "clownz"]);
  assert.equal(rows[0].label, "MLB Korea");
  assert.equal(rows[0].logoUrl, "/api/catalog/brands/mlb-korea/logo");
  assert.equal(rows[0].productCount, 144);
  assert.equal(rows[1].logoUrl, null);
  assert.equal(rows[1].localLogoUrl, "/brands/vans.svg");
  assert.equal(rows[2].productCount, null);
});

test("selectTopMenuBrands filters zero-count brands, sorts by count DESC, and caps at 16", () => {
  const sample = Array.from({ length: 20 }, (_, i) => ({
    id: i + 1,
    slug: `brand-${i + 1}`,
    name: `Brand ${String(i + 1).padStart(2, "0")}`,
    label: `Brand ${String(i + 1).padStart(2, "0")}`,
    logoUrl: null,
    localLogoUrl: null,
    productCount: i < 2 ? 0 : (i + 1) * 10,
    country: "VN",
  }));

  const selected = selectTopMenuBrands(sample, 16);
  assert.equal(selected.hasCounts, true);
  assert.equal(selected.activeCount, 18);
  assert.equal(selected.items.length, 16);
  assert.equal(selected.items[0].slug, "brand-20");
  assert.equal(selected.items[15].slug, "brand-5");
});

test("selectTopMenuBrands handles missing counts gracefully by prioritizing logos", () => {
  const rows = normalizeBrandsPayload([
    { id: 1, slug: "bape", name: "BAPE", logoUrl: null },
    { id: 2, slug: "adidas", name: "Adidas", logoUrl: "/api/v1/brands/adidas/logo" },
    { id: 3, slug: "vans", name: "Vans", logoUrl: null },
  ]);
  const selected = selectTopMenuBrands(rows, 16);
  assert.equal(selected.hasCounts, false);
  assert.deepEqual(selected.items.map((b) => b.slug), ["adidas", "vans", "bape"]);
});

test("footer contact shows owner details and hides empty social links", () => {
  assert.equal(FOOTER_CONTACT.email, "hello@fasearch.me");
  assert.equal(FOOTER_CONTACT.phone, "0353353637");
  assert.match(FOOTER_CONTACT.address, /Lê Trọng Tấn/);
  assert.match(FOOTER_CONTACT.addressJa, /ホーチミン市/);
  assert.match(FOOTER_CONTACT.addressJa, /140/);
  assert.deepEqual(activeSocialLinks(FOOTER_SOCIAL).map((s) => s.key), ["github"]);

  assert.deepEqual(
    activeSocialLinks({
      github: "",
      facebook: "https://facebook.com/fasearch",
      instagram: "  ",
      tiktok: "javascript:alert(1)",
      youtube: "https://youtube.com/@fasearch",
    }),
    [
      { key: "facebook", label: "Facebook", href: "https://facebook.com/fasearch" },
      { key: "youtube", label: "YouTube", href: "https://youtube.com/@fasearch" },
    ],
  );
});
