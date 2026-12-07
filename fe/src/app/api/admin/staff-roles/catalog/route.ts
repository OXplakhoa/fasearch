import type { NextRequest } from "next/server";
import { roleCatalog } from "@/lib/server/admin-staff-roles";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
export function GET(request: NextRequest) { return roleCatalog(request); }
