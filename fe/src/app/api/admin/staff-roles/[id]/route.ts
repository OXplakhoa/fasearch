import type { NextRequest } from "next/server";
import { parseId, roleDelete, roleGet, roleUpdate } from "@/lib/server/admin-staff-roles";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };
const bad = () => Response.json({ success: false, code: 400, message: "Mã chưa hợp lệ.", result: null }, { status: 400 });
export async function GET(request: NextRequest, { params }: Ctx) { const id = parseId((await params).id); return id ? roleGet(request, id) : bad(); }
export async function PUT(request: NextRequest, { params }: Ctx) { const id = parseId((await params).id); return id ? roleUpdate(request, id) : bad(); }
export async function DELETE(request: NextRequest, { params }: Ctx) { const id = parseId((await params).id); return id ? roleDelete(request, id) : bad(); }
