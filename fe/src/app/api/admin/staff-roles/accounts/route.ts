import type { NextRequest } from "next/server";
import { staffAccountList } from "@/lib/server/admin-staff-roles";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
export function GET(request: NextRequest) { return staffAccountList(request, request.nextUrl.searchParams); }
