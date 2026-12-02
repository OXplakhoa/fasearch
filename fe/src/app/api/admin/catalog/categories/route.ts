import type { NextRequest } from "next/server";
import { requireJsonPost, readJsonObject } from "@/lib/server/customer-auth";
import { catalogRead, catalogWrite, parseCategoryWrite } from "@/lib/server/admin-catalog";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
export async function GET(request: NextRequest) { return catalogRead(request, "/api/v1/categories"); }
export async function POST(request: NextRequest) {
  const guard = requireJsonPost(request); if (guard) return guard;
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  const body = parseCategoryWrite(parsed.body);
  return body instanceof Response ? body : catalogWrite(request, "/api/v1/categories", "POST", body);
}
