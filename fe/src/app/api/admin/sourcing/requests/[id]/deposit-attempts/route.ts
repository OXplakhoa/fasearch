import type { NextRequest } from "next/server";
import { forwardAdminSourcing, positiveId } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = positiveId((await params).id);
  if (id === null) return Response.json({ success: false, code: 400, message: "Mã yêu cầu chưa hợp lệ.", result: null }, { status: 400 });
  return forwardAdminSourcing(request, `/api/v1/admin/sourcing/requests/${id}/deposit-attempts`, "GET");
}
