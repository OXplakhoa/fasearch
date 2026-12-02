import assert from "node:assert/strict";
import test from "node:test";
import { addressAreaChanged, addressRules, composeAddress, emptyAddress, normalizeAddressSearch, readSavedAddress, selectAddressProvince } from "../src/lib/vietnam-address/address.ts";
import { loadWards, provinces } from "../src/lib/vietnam-address/units.ts";

test("the administrative dataset covers all 34 provinces and 3,321 coded wards", async () => {
  assert.equal(provinces.length, 34);
  assert.equal(new Set(provinces.map(({ code }) => code)).size, 34);
  const lists = await Promise.all(provinces.map(({ code }) => loadWards(code)));
  assert.ok(lists.every((wards) => wards.length > 0));
  const wards = lists.flat();
  assert.equal(wards.length, 3321);
  assert.equal(new Set(wards.map(({ code }) => code)).size, 3321);
  assert.ok(wards.every(({ code, name }) => /^\d{5}$/.test(code) && /^(Phường|Xã|Đặc khu) /u.test(name)));
  assert.equal(wards.filter(({ name }) => name.startsWith("Đặc khu ")).length, 13);
  assert.deepEqual(await loadWards("missing"), []);
});

test("ward lookup is scoped to the province and supports accent-insensitive search", async () => {
  const hanoi = await loadWards("01");
  const daNang = await loadWards("48");
  assert.deepEqual(hanoi.find(({ code }) => code === "00070"), { code: "00070", name: "Phường Hoàn Kiếm" });
  assert.equal(daNang.some(({ code }) => code === "00070"), false);
  assert.equal(daNang.some(({ name }) => name === "Đặc khu Hoàng Sa"), true);
  assert.equal(normalizeAddressSearch("  ĐẶC khu, Hoàng Sa "), "dac khu hoang sa");
});

test("the 2026 city and ward conversions retain their administrative codes", async () => {
  for (const [code, name] of [
    ["22", "Thành phố Quảng Ninh"],
    ["24", "Thành phố Bắc Ninh"],
    ["75", "Thành phố Đồng Nai"],
  ]) {
    assert.deepEqual(provinces.find((province) => province.code === code), { code, name });
  }
  const bacNinh = await loadWards("24");
  assert.equal(bacNinh.length, 99);
  assert.equal(bacNinh.filter(({ name }) => name.startsWith("Phường ")).length, 45);
  assert.equal(bacNinh.find(({ code }) => code === "09193")?.name, "Phường Yên Phong");

  const dongNai = await loadWards("75");
  assert.equal(dongNai.length, 95);
  assert.equal(dongNai.filter(({ name }) => name.startsWith("Phường ")).length, 33);
  assert.equal(dongNai.find(({ code }) => code === "26368")?.name, "Phường Long Thành");
});

test("addresses compose and round-trip with internal commas and original diacritics", async () => {
  const province = provinces.find(({ code }) => code === "01");
  const ward = (await loadWards("01")).find(({ code }) => code === "00070");
  const address = { street: "  10 Hàng Gai, tầng 2  ", province, ward };
  const composed = composeAddress(address);
  assert.equal(composed, "10 Hàng Gai, tầng 2, Phường Hoàn Kiếm, Thành phố Hà Nội");
  assert.deepEqual(await readSavedAddress(composed), { ...address, street: address.street.trim() });
});

test("legacy text stays intact, including a former district or an unrelated ward", async () => {
  for (const street of [
    "  10 Hàng Gai, Hoàn Kiếm, Hà Nội  ",
    "10 Hàng Gai, Phường Hoàn Kiếm, Thành phố Đà Nẵng",
    "10 Hàng Gai, Phường Hoàn Kiếm, Quận Hoàn Kiếm, Thành phố Hà Nội",
    "10 Đường Mẫu, Xã Long Thành, Tỉnh Đồng Nai",
  ]) {
    assert.deepEqual(await readSavedAddress(street), { ...emptyAddress, street, legacy: true });
  }
  assert.deepEqual(await readSavedAddress(null), emptyAddress);
});

test("street edits keep the map pin while province and ward changes invalidate it", async () => {
  const address = await readSavedAddress("10 Hàng Gai, Phường Hoàn Kiếm, Thành phố Hà Nội");
  assert.equal(addressAreaChanged(address, { ...address, street: "12 Hàng Gai" }), false);
  assert.equal(addressAreaChanged(address, { ...address, ward: { ...address.ward, name: "Other label" } }), false);
  assert.equal(addressAreaChanged(address, { ...address, ward: null }), true);
  assert.equal(addressAreaChanged(address, selectAddressProvince(address, provinces.find(({ code }) => code === "79"))), true);
});

test("selecting a province strips a saved legacy suffix and preserves street details", async () => {
  const province = provinces.find(({ code }) => code === "79");
  const ward = (await loadWards(province.code)).find(({ name }) => name === "Phường Bến Thành");
  const street = "123 Lê Lợi, tầng 2";
  const saved = await readSavedAddress(`${street}, Phường 2, Quận 1, TP.HCM`);
  assert.equal(composeAddress({ ...selectAddressProvince(saved, province), ward }),
    `${street}, Phường Bến Thành, Thành phố Hồ Chí Minh`);
  const freshStreet = "123 Lê Lợi, Xã Mẫu";
  assert.equal(selectAddressProvince({ ...emptyAddress, street: freshStreet }, province).street, freshStreet);
});

test("validation requires complete picks and 5–255 characters within the appropriate fields", async () => {
  const address = await readSavedAddress("10 Hàng Gai, Phường Hoàn Kiếm, Thành phố Hà Nội");
  const t = (key) => key;
  const required = addressRules(emptyAddress, t);
  assert.ok(required.province());
  assert.ok(required.ward());
  assert.ok(required.street());
  assert.equal(composeAddress({ ...address, province: null }), null);
  assert.equal(composeAddress({ ...address, ward: null }), null);
  assert.equal(composeAddress({ ...address, street: " 1234 " }), null);
  assert.ok(composeAddress({ ...address, street: "12345" }));
  const suffixLength = composeAddress({ ...address, street: "12345" }).length - 5;
  assert.equal(composeAddress({ ...address, street: "a".repeat(255 - suffixLength) }).length, 255);
  assert.equal(composeAddress({ ...address, street: "a".repeat(256 - suffixLength) }), null);
});
