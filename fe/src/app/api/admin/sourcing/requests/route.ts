import type { NextRequest } from "next/server";
import { forwardAdminSourcing } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const qs = request.nextUrl.searchParams.toString();
  return forwardAdminSourcing(request, `/api/v1/admin/sourcing/requests${qs ? `?${qs}` : ""}`, "GET");
}
