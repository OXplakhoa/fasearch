import type { NextRequest } from "next/server";
import { parseId, staffAccountAssign } from "@/lib/server/admin-staff-roles";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
export async function PUT(request: NextRequest, { params }: { params: Promise<{ accountId: string }> }) {
  const id = parseId((await params).accountId);
  return id ? staffAccountAssign(request, id) : Response.json({ success: false, code: 400, message: "Mã chưa hợp lệ.", result: null }, { status: 400 });
}
