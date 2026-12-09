import type { NextRequest } from "next/server";
import { forwardCustomerSourcing, positiveId } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; quoteId: string }> },
) {
  const resolved = await params;
  const id = positiveId(resolved.id);
  const quoteId = positiveId(resolved.quoteId);
  if (id === null || quoteId === null) {
    return Response.json({ success: false, code: 400, message: "Mã yêu cầu hoặc báo giá chưa hợp lệ.", result: null }, { status: 400 });
  }
  return forwardCustomerSourcing(request, `/api/v1/sourcing/requests/${id}/quotes/${quoteId}/decline`, "POST");
}
