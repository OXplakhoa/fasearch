import type { NextRequest } from "next/server";
import { forwardCustomerSourcing } from "@/lib/server/sourcing-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const qs = request.nextUrl.searchParams.toString();
  return forwardCustomerSourcing(request, `/api/v1/sourcing/requests${qs ? `?${qs}` : ""}`, "GET");
}

export async function POST(request: NextRequest) {
  return forwardCustomerSourcing(request, "/api/v1/sourcing/requests", "POST");
}
