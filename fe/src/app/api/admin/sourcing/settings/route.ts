import type { NextRequest } from "next/server";
import { forwardAdminSourcing } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return forwardAdminSourcing(request, "/api/v1/admin/sourcing/settings", "GET");
}

export async function PUT(request: NextRequest) {
  return forwardAdminSourcing(request, "/api/v1/admin/sourcing/settings", "PUT");
}
