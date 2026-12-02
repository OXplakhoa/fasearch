import type { NextRequest } from "next/server";
import { parseBackupId, systemBackupDownload } from "@/lib/server/admin-system";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = parseBackupId(id);
  if (!parsed) {
    return Response.json({ success: false, code: 400, message: "Mã bản sao lưu chưa hợp lệ.", result: null }, { status: 400 });
  }
  return systemBackupDownload(request, parsed);
}
