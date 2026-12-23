import type { NextRequest } from "next/server";
import { authCookie } from "@/lib/server/customer-auth";
import { BE } from "@/lib/server/admin-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ fileName: string }> }) {
  const { fileName } = await params;
  if (!/^[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/i.test(fileName)) {
    return new Response(null, { status: 400 });
  }
  const token = authCookie(request);
  if (!token) return new Response(null, { status: 401 });
  try {
    const upstream = await fetch(`${BE}/api/v1/sourcing/images/${encodeURIComponent(fileName)}`, {
      method: "GET",
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    });
    const headers = new Headers();
    const type = upstream.headers.get("content-type");
    if (type) headers.set("content-type", type);
    const cache = upstream.headers.get("cache-control");
    headers.set("cache-control", cache || "private, max-age=3600");
    headers.set("x-content-type-options", "nosniff");
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}
