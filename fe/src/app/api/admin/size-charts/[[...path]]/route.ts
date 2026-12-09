import type { NextRequest } from "next/server";
import { authError, readJsonObject } from "@/lib/server/customer-auth";
import { catalogDelete, catalogRead, catalogWrite, idOf } from "@/lib/server/admin-catalog";

export const dynamic = "force-dynamic"; export const runtime = "nodejs";

type Ctx = { params: Promise<{ path?: string[] }> };

/** `[]` for the collection, `[id]` for one chart; anything else is rejected. */
async function target(params: Ctx["params"]): Promise<string | null> {
  const path = (await params).path ?? [];
  if (path.length === 0) return "/api/v1/admin/size-charts";
  if (path.length === 1 && idOf(path[0])) return `/api/v1/admin/size-charts/${path[0]}`;
  return null;
}
const bad = () => authError("Đường dẫn chưa hợp lệ.", 404);

export async function GET(request: NextRequest, { params }: Ctx) { const t = await target(params); return t ? catalogRead(request, t) : bad(); }
export async function POST(request: NextRequest, { params }: Ctx) {
  const t = await target(params); if (!t || t.endsWith("/size-charts") === false) return bad();
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  return catalogWrite(request, t, "POST", parsed.body);
}
export async function PUT(request: NextRequest, { params }: Ctx) {
  const t = await target(params); if (!t || t.endsWith("/size-charts")) return bad();
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  return catalogWrite(request, t, "PUT", parsed.body);
}
export async function DELETE(request: NextRequest, { params }: Ctx) { const t = await target(params); return t && !t.endsWith("/size-charts") ? catalogDelete(request, t) : bad(); }
