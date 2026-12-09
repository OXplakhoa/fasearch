import type { NextRequest } from "next/server";
import { forwardAdminSourcing, positiveId } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ quoteId: string }> }) {
  const quoteId = positiveId((await params).quoteId);
  if (quoteId === null) return Response.json({ success: false, code: 400, message: "Mã báo giá chưa hợp lệ.", result: null }, { status: 400 });
  return forwardAdminSourcing(request, `/api/v1/admin/sourcing/quotes/${quoteId}/approve`, "POST");
}
