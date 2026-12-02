import type { NextRequest } from "next/server";
import { systemRestoreStatus } from "@/lib/server/admin-system";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return systemRestoreStatus(request);
}
