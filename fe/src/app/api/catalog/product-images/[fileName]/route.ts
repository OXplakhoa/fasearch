import type { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { CATALOG_IMAGE_FILE, CATALOG_IMAGE_VERSION, CATALOG_IMAGE_WIDTHS } from "@/lib/catalog-image";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BE = process.env.FASEARCH_BACKEND_URL?.replace(/\/+$/, "") || "http://127.0.0.1:18126";
const IMMUTABLE = "public, max-age=31536000, immutable";
const CACHE_DIR = join(process.cwd(), ".next", "cache", "catalog-images");
const VARIANT = new RegExp(`^(.+)\\.${CATALOG_IMAGE_VERSION}-([1-9]\\d{1,3})\\.webp$`);
const pending = new Map<string, Promise<Response | Buffer>>();

function fetchOriginal(fileName: string) {
  return fetch(`${BE}/api/v1/products/images/${encodeURIComponent(fileName)}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
}

async function makeVariant(fileName: string, width: number, cachePath: string) {
  const cached = await readFile(cachePath).catch(() => null);
  if (cached) return cached;

  const upstream = await fetchOriginal(fileName);
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return new Response(null, { status: upstream.status, headers: { "cache-control": "no-store" } });
  }
  if (!upstream.headers.get("content-type")?.startsWith("image/")) {
    await upstream.body?.cancel();
    return new Response(null, { status: 415, headers: { "cache-control": "no-store" } });
  }

  const bytes = await sharp(await upstream.arrayBuffer(), { limitInputPixels: 40_000_000 })
    .autoOrient()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();

  const temporaryPath = `${cachePath}.${randomUUID()}.tmp`;
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(temporaryPath, bytes);
    await rename(temporaryPath, cachePath);
  } catch {
    await rm(temporaryPath, { force: true }).catch(() => undefined);
  }
  return bytes;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ fileName: string }> }) {
  const { fileName } = await params;
  if (!fileName || fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
    return new Response("Bad request", { status: 400 });
  }
  try {
    const variant = fileName.match(VARIANT);
    if (variant) {
      const [, original, rawWidth] = variant;
      const width = Number(rawWidth);
      if (!CATALOG_IMAGE_FILE.test(original) || !CATALOG_IMAGE_WIDTHS.includes(width)) {
        return new Response("Bad request", { status: 400, headers: { "cache-control": "no-store" } });
      }

      let job = pending.get(fileName);
      if (!job) {
        job = makeVariant(original, width, join(CACHE_DIR, fileName)).finally(() => pending.delete(fileName));
        pending.set(fileName, job);
      }
      const image = await job;
      if (image instanceof Response) return new Response(null, { status: image.status, headers: image.headers });
      return new Response(new Uint8Array(image), {
        headers: {
          "cache-control": IMMUTABLE,
          "content-type": "image/webp",
          "content-length": String(image.length),
          "x-content-type-options": "nosniff",
        },
      });
    }

    const upstream = await fetchOriginal(fileName);
    const type = upstream.headers.get("content-type");
    const cache = upstream.ok && type?.startsWith("image/")
      ? CATALOG_IMAGE_FILE.test(fileName) ? IMMUTABLE : "public, max-age=3600"
      : "no-store";
    const headers = new Headers({ "cache-control": cache, "x-content-type-options": "nosniff" });
    if (type) headers.set("content-type", type);
    const length = upstream.headers.get("content-length");
    if (length && !upstream.headers.has("content-encoding")) headers.set("content-length", length);
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response("Unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
}
