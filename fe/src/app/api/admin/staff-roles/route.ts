import type { NextRequest } from "next/server";
import { roleCreate, roleList } from "@/lib/server/admin-staff-roles";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
export function GET(request: NextRequest) { return roleList(request); }
export function POST(request: NextRequest) { return roleCreate(request); }
