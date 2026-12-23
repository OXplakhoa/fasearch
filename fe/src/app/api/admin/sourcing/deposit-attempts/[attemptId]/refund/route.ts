import type { NextRequest } from "next/server";
import { forwardAdminSourcing, positiveId } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ attemptId: string }> }) {
  const attemptId = positiveId((await params).attemptId);
  if (attemptId === null) return Response.json({ success: false, code: 400, message: "Mã thanh toán chưa hợp lệ.", result: null }, { status: 400 });
  return forwardAdminSourcing(request, `/api/v1/admin/sourcing/deposit-attempts/${attemptId}/refund`, "POST");
}
