// REVIEW-CAMSCAN P2-1/P2-2: viewfinder-only decoding, native decoder selection, camera track lifecycle.
// Run: node --test tests/camera-scan-roi.test.mjs
import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { VIEWFINDER, pickCenteredHit, viewfinderCrop } from "../src/lib/camera-scan.ts";
import { nativeDecoderFrom } from "../src/lib/camera-decoder.ts";

const EAN_OK = "4006381333931";
const EAN_BAD = "4006381333932";
const EAN_OTHER = "8934563138165";

describe("viewfinderCrop (object-fit: cover)", () => {
  it("same aspect: crop = the frame insets in video pixels", () => {
    // 1280x960 video in a 400x300 stage (4:3 both): scale 0.3125, no offset.
    assert.deepEqual(viewfinderCrop(1280, 960, 400, 300), { sx: 128, sy: 250, sw: 1024, sh: 461 });
  });
  it("wider video is cropped left/right by cover; crop stays inside the visible part", () => {
    // 1280x720 in 400x300: scale = max(400/1280, 300/720)=0.41667; displayed 533x300, offsetX -66.7.
    const c = viewfinderCrop(1280, 720, 400, 300);
    assert.ok(c);
    assert.equal(c.sx, Math.round((40 + 66.6667) / 0.416667));
    assert.equal(c.sy, Math.round(78 / 0.416667));
    assert.equal(c.sw, Math.round(320 / 0.416667));
    assert.equal(c.sh, Math.round(144 / 0.416667));
    assert.ok(c.sx > 0 && c.sx + c.sw < 1280 && c.sy + c.sh < 720);
  });
  it("portrait phone video in a 4:3 stage", () => {
    const c = viewfinderCrop(720, 1280, 400, 300);
    assert.ok(c && c.sx >= 0 && c.sx + c.sw <= 720 && c.sy >= 0 && c.sy + c.sh <= 1280);
    // the frame is wider than tall on screen, so the crop is too
    assert.ok(c.sw > c.sh);
  });
  it("no size yet → null (decode nothing rather than the whole frame)", () => {
    assert.equal(viewfinderCrop(0, 0, 400, 300), null);
    assert.equal(viewfinderCrop(1280, 720, 0, 0), null);
  });
  it("insets match the CSS frame", () => {
    assert.deepEqual(VIEWFINDER, { left: 0.1, right: 0.1, top: 0.26, bottom: 0.26 });
  });
});

describe("pickCenteredHit", () => {
  const crop = { sx: 100, sy: 100, sw: 200, sh: 100 }; // centre (200,150)
  const box = (cx, cy) => ({ x: cx - 20, y: cy - 10, width: 40, height: 20 });
  it("ignores a neighbouring label outside the viewfinder", () => {
    assert.equal(pickCenteredHit([{ rawValue: EAN_OTHER, format: "ean_13", boundingBox: box(40, 150) }], crop), null);
  });
  it("prefers the code closest to the centre", () => {
    const hits = [
      { rawValue: EAN_OTHER, format: "ean_13", boundingBox: box(110, 110) },
      { rawValue: EAN_OK, format: "ean_13", boundingBox: box(205, 152) },
    ];
    assert.deepEqual(pickCenteredHit(hits, crop), { code: EAN_OK, format: "ean_13" });
  });
  it("skips a bad EAN checksum even when centred", () => {
    assert.equal(pickCenteredHit([{ rawValue: EAN_BAD, format: "ean_13", boundingBox: box(200, 150) }], crop), null);
  });
  it("without a crop the first valid code wins", () => {
    assert.deepEqual(pickCenteredHit([{ rawValue: EAN_BAD, format: "ean_13" }, { rawValue: "SKU-1", format: "code_128" }], null), { code: "SKU-1", format: "code_128" });
  });
});

describe("nativeDecoderFrom (mock BarcodeDetector)", () => {
  const ctor = (formats, hits = []) => {
    const C = class { constructor(o) { this.o = o; } async detect() { return hits; } };
    if (formats) C.getSupportedFormats = async () => formats;
    return C;
  };
  it("no constructor → null (zxing fallback)", async () => {
    assert.equal(await nativeDecoderFrom(undefined), null);
  });
  it("no getSupportedFormats → null", async () => {
    assert.equal(await nativeDecoderFrom(ctor(null)), null);
  });
  it("only ean_13 supported → null", async () => {
    assert.equal(await nativeDecoderFrom(ctor(["ean_13", "qr_code"])), null);
  });
  it("ean_13 + code_128 → native; bad checksum skipped, next valid returned", async () => {
    const d = await nativeDecoderFrom(ctor(["ean_13", "code_128"], [
      { rawValue: EAN_BAD, format: "ean_13", boundingBox: { x: 190, y: 140, width: 20, height: 20 } },
      { rawValue: EAN_OK, format: "ean_13", boundingBox: { x: 180, y: 135, width: 40, height: 20 } },
    ]));
    assert.equal(d?.kind, "native");
    assert.deepEqual(await d.decode({}, { sx: 100, sy: 100, sw: 200, sh: 100 }), { code: EAN_OK, format: "ean_13" });
  });
  it("a hit outside the crop is not returned", async () => {
    const d = await nativeDecoderFrom(ctor(["ean_13", "code_128"], [
      { rawValue: EAN_OK, format: "ean_13", boundingBox: { x: 0, y: 0, width: 30, height: 20 } },
    ]));
    assert.equal(await d.decode({}, { sx: 100, sy: 100, sw: 200, sh: 100 }), null);
  });
});

async function mountCamera(t, getUserMedia) {
  const { JSDOM } = await import("jsdom");
  const { act, createElement } = await import("react");
  const { registerNextAlias } = await import("./helpers/next-alias.mjs");
  const { window } = new JSDOM('<div id="root"></div>', { url: "https://admin.example.test/quan-tri/pos" });
  t.after(() => window.close());
  window.HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close ??= function close() { this.open = false; };
  window.HTMLMediaElement.prototype.play = async function play() {};
  window.requestAnimationFrame = (cb) => setTimeout(cb, 0);
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(window.navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  for (const [key, value] of Object.entries({
    window,
    self: window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLVideoElement: window.HTMLVideoElement,
    HTMLImageElement: window.HTMLImageElement,
    requestAnimationFrame: (cb) => setTimeout(cb, 0),
    getComputedStyle: window.getComputedStyle.bind(window),
    // native path with no hits: no zxing import, the loop just keeps polling
    BarcodeDetector: Object.assign(class { async detect() { return []; } }, { getSupportedFormats: async () => ["ean_13", "code_128"] }),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.after(registerNextAlias({ components: true }));
  const [{ createRoot }, { CameraScanButton }] = await Promise.all([
    import("react-dom/client"),
    import("../src/components/admin-b/camera-scan.tsx"),
  ]);
  const container = window.document.getElementById("root");
  const root = createRoot(container);
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  await act(async () => { root.render(createElement(CameraScanButton, { onCode: () => {} })); });
  return { act, root, container, settle, window };
}

function fakeStream() {
  const stopped = [];
  const track = { kind: "video", stop() { stopped.push(this); }, getCapabilities: () => ({}) };
  return { stopped, stream: { getTracks: () => [track], getVideoTracks: () => [track] } };
}

test("camera: opening starts one stream, closing stops every track", async (t) => {
  const { stopped, stream } = fakeStream();
  let calls = 0;
  const env = await mountCamera(t, async () => { calls += 1; return stream; });
  try {
    await env.act(async () => { env.container.querySelector(".cs-open").click(); });
    await env.settle();
    assert.equal(calls, 1);
    assert.equal(stopped.length, 0);
    assert.match(env.container.ownerDocument.body.textContent, /vào giữa khung/);
    const close = [...env.container.ownerDocument.querySelectorAll(".cs-actions button")].find((b) => b.textContent === "Đóng");
    await env.act(async () => { close.click(); });
    await env.settle();
    assert.equal(stopped.length, 1, "track stopped on close");
  } finally {
    await env.act(() => env.root.unmount());
  }
});

test("camera: unmounting while open stops the track", async (t) => {
  const { stopped, stream } = fakeStream();
  const env = await mountCamera(t, async () => stream);
  await env.act(async () => { env.container.querySelector(".cs-open").click(); });
  await env.settle();
  await env.act(() => env.root.unmount());
  assert.equal(stopped.length, 1);
});

test("camera: NotAllowedError → denied message with Thử lại, retry asks again", async (t) => {
  let calls = 0;
  const env = await mountCamera(t, async () => { calls += 1; throw Object.assign(new Error("no"), { name: "NotAllowedError" }); });
  try {
    await env.act(async () => { env.container.querySelector(".cs-open").click(); });
    await env.settle();
    const doc = env.container.ownerDocument;
    assert.match(doc.querySelector(".cs-error").textContent, /Chưa được cấp quyền dùng camera/);
    const retry = [...doc.querySelectorAll(".cs-actions button")].find((b) => b.textContent === "Thử lại");
    assert.ok(retry);
    await env.act(async () => { retry.click(); });
    await env.settle();
    assert.equal(calls, 2);
  } finally {
    await env.act(() => env.root.unmount());
  }
});
