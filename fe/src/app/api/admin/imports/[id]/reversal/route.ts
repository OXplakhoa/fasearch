import type { NextRequest } from "next/server";
import { stockAction } from "@/lib/server/admin-stock";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return stockAction(request, "/api/v1/inventory/import-receipts/{id}/reversal", id);
}
