import type { NextRequest } from "next/server";
import { systemBackupCreate, systemBackupsList } from "@/lib/server/admin-system";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return systemBackupsList(request);
}

export async function POST(request: NextRequest) {
  return systemBackupCreate(request);
}
