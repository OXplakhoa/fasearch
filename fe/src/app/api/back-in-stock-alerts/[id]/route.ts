import type { NextRequest } from "next/server";
import { forwardBackInStock } from "@/lib/server/back-in-stock-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[1-9]\d*$/.test(id)) {
    return Response.json(
      { success: false, code: 400, message: "Mã đăng ký không hợp lệ.", result: null },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  return forwardBackInStock(request, `/api/v1/back-in-stock-alerts/${id}`, {
    method: "DELETE",
    requireAuth: true,
  });
}
