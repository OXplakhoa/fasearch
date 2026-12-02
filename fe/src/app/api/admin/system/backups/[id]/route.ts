import type { NextRequest } from "next/server";
import { parseBackupId, systemBackupDelete, systemBackupStatus } from "@/lib/server/admin-system";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = parseBackupId(id);
  if (!parsed) {
    return Response.json({ success: false, code: 400, message: "Mã bản sao lưu chưa hợp lệ.", result: null }, { status: 400 });
  }
  return systemBackupDelete(request, parsed);
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const parsed = parseBackupId((await params).id);
  return parsed
    ? systemBackupStatus(request, parsed)
    : Response.json({ success: false, code: 400, errorCode: "INVALID_REQUEST" }, { status: 400 });
}
