// Camera scan logic: normalisation, error mapping, state machine, confirmer. Run: node --test tests/camera-scan.test.mjs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeScan, classifyCameraError, scanReducer, IDLE, createConfirmer, SCAN_ERROR_MESSAGES } from "../src/lib/camera-scan.ts";

describe("normalizeScan", () => {
  it("accepts a valid EAN-13 and rejects a bad checksum", () => {
    assert.equal(normalizeScan("4006381333931", "ean_13"), "4006381333931");
    assert.equal(normalizeScan("4006381333932", "ean_13"), null);
    assert.equal(normalizeScan("4006381333931", "EAN13"), "4006381333931");
  });
  it("turns UPC-A into EAN-13", () => {
    assert.equal(normalizeScan("036000291452", "upc_a"), "0036000291452");
    assert.equal(normalizeScan("036000291453", "upc_a"), null);
  });
  it("keeps printable Code128 text and strips control characters", () => {
    assert.equal(normalizeScan("SKU-00042\r\n", "code_128"), "SKU-00042");
    assert.equal(normalizeScan("A\u0001B", "code_128"), "AB");
    assert.equal(normalizeScan("", "code_128"), null);
    assert.equal(normalizeScan("x".repeat(65), "code_128"), null);
    assert.equal(normalizeScan("Đồ", "code_128"), null);
  });
  it("rejects other formats", () => {
    assert.equal(normalizeScan("12345", "qr_code"), null);
    assert.equal(normalizeScan(null, "code_128"), null);
  });
});

describe("classifyCameraError", () => {
  const e = (name) => Object.assign(new Error("x"), { name });
  it("maps DOM exceptions", () => {
    assert.equal(classifyCameraError(e("NotAllowedError")), "denied");
    assert.equal(classifyCameraError(e("NotFoundError")), "no-camera");
    assert.equal(classifyCameraError(e("NotReadableError")), "busy");
    assert.equal(classifyCameraError(e("TypeError")), "unsupported");
    assert.equal(classifyCameraError(e("Weird")), "failed");
    assert.equal(classifyCameraError(undefined), "failed");
  });
  it("has a Vietnamese message for every kind", () => {
    for (const k of ["insecure", "unsupported", "denied", "no-camera", "busy", "failed"]) assert.ok(SCAN_ERROR_MESSAGES[k].length > 10);
  });
});

describe("scanReducer", () => {
  it("walks the happy path and first detection wins", () => {
    let s = scanReducer(IDLE, { type: "open" });
    assert.equal(s.phase, "starting");
    s = scanReducer(s, { type: "ready", torchAvailable: true });
    assert.deepEqual(s, { phase: "scanning", torch: false, torchAvailable: true });
    s = scanReducer(s, { type: "torch", on: true });
    assert.equal(s.torch, true);
    s = scanReducer(s, { type: "detected", code: "A1" });
    assert.deepEqual(s, { phase: "done", code: "A1" });
    assert.deepEqual(scanReducer(s, { type: "detected", code: "B2" }), { phase: "done", code: "A1" });
    assert.deepEqual(scanReducer(s, { type: "close" }), IDLE);
  });
  it("ignores detections before the camera is ready and goes to error on failure", () => {
    const starting = scanReducer(IDLE, { type: "open" });
    assert.equal(scanReducer(starting, { type: "detected", code: "A1" }).phase, "starting");
    assert.deepEqual(scanReducer(starting, { type: "fail", kind: "denied" }), { phase: "error", kind: "denied" });
    assert.equal(scanReducer(IDLE, { type: "fail", kind: "denied" }).phase, "idle");
    assert.equal(scanReducer({ phase: "error", kind: "denied" }, { type: "open" }).phase, "starting");
  });
});

describe("createConfirmer", () => {
  it("needs the same code twice in a row inside the window", () => {
    const ok = createConfirmer(2, 1000);
    assert.equal(ok("A", 0), false);
    assert.equal(ok("A", 400), true);
    assert.equal(ok("B", 500), false);
    assert.equal(ok("A", 600), false);
    assert.equal(ok("A", 2000), false); // too late, restarts
    assert.equal(ok("A", 2300), true);
  });
});
