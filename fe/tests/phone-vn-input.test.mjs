import assert from "node:assert/strict";
import test from "node:test";
import { PHONE_INPUT_LIMITS, PHONE_VN, isVnPhone, POS_LOOKUP_PHONE, nationalPhoneDigits, sanitizePhoneInput } from "../src/lib/phone-vn.ts";

test("removes formatting and letters before applying the phone length limit", () => {
  assert.equal(sanitizePhoneInput("09 (12) abc 345-678"), "0912345678");
  assert.equal(sanitizePhoneInput("0900 0000 0000 99").length, PHONE_INPUT_LIMITS.vn);
  assert.equal(sanitizePhoneInput("abc"), "");
});

test("keeps only a leading plus for the supported +84 format", () => {
  const international = sanitizePhoneInput("  +84 (912) 345-678");
  assert.equal(international, "+84912345678");
  assert.equal(international.length, PHONE_INPUT_LIMITS.vn);
  assert.equal(isVnPhone(international), true);
  assert.equal(sanitizePhoneInput("+"), "+");
  assert.equal(sanitizePhoneInput("0+912+345678"), "0912345678");
});

test("POS lookup preserves the international number", () => {
  assert.equal(sanitizePhoneInput("+84 (912) 345-678", "pos-lookup"), "+84912345678");
  assert.equal(sanitizePhoneInput("0912 345 678 90", "pos-lookup"), "09123456789");
});


test("POS accepts historical digit-only numbers and exact +84 numbers", () => {
  for (const phone of ["0912345678", "84912345678", "+84912345678"]) assert.equal(POS_LOOKUP_PHONE.test(phone), true);
  for (const phone of ["+0912345678", "091234567890", "+8491234567"]) assert.equal(POS_LOOKUP_PHONE.test(phone), false);
});

test("PHONE_VN and isVnPhone require 0 or +84 followed by 9 digits", () => {
  assert.equal(String(PHONE_VN), String(/^(0|\+84)[0-9]{9}$/));
  for (const ok of ["0922222222", "+84922222222", " 0912345678 "]) assert.equal(isVnPhone(ok), true, ok);
  for (const bad of ["092222222", "09222222222", "922222222", "0922 222 222", "84922222222", ""]) {
    assert.equal(isVnPhone(bad), false, bad);
  }
});

test("+84 field keeps only the 9 national digits and accepts pasted or autofilled numbers", () => {
  assert.equal(nationalPhoneDigits("0353353637"), "353353637");
  assert.equal(nationalPhoneDigits("+84 353 353 637"), "353353637");
  assert.equal(nationalPhoneDigits("84353353637"), "353353637");
  assert.equal(nationalPhoneDigits("842123456"), "842123456");
  assert.equal(nationalPhoneDigits("35335363799"), "353353637");
  assert.ok(isVnPhone(`0${nationalPhoneDigits("+84353353637")}`));
});
