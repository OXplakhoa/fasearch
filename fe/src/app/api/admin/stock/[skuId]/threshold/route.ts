import type { NextRequest } from "next/server";
import { stockAction } from "@/lib/server/admin-stock";

export async function POST(request: NextRequest, { params }: { params: Promise<{ skuId: string }> }) {
  const { skuId } = await params;
  return stockAction(request, "/api/v1/inventory/stock/{id}/threshold", skuId);
}
