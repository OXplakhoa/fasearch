import type { NextRequest } from "next/server";
import { authCookie, authError, readJsonObject, requireJsonPost } from "@/lib/server/customer-auth";
import { adminIdentity, BE } from "@/lib/server/admin-bff";

/**
 * Vai trò nhân viên (ADR 0003): Chủ cửa hàng tạo Vai trò, tích quyền và gán cho nhân viên.
 * BFF chỉ chặn sớm Quản trị hệ thống và khách hàng; quyền ROLE_MANAGE do BE kiểm tra ở mọi yêu cầu.
 */
const CODE = /^[A-Z_]{1,64}$/;
const ID = /^[1-9]\d{0,15}$/;
export const parseId = (raw: string): number | null => (ID.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null);

async function forward(request: NextRequest, path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<Response> {
  const who = await adminIdentity(request);
  if ("response" in who) return who.response;
  if (who.identity.role === "SYSTEM_ADMIN") return authError("Quản trị hệ thống không quản lý vai trò nhân viên.", 403, "ROLE_FORBIDDEN");
  const token = authCookie(request);
  if (!token) return authError("Thiếu phiên quản trị.", 401, "AUTH_REQUIRED");
  try {
    const upstream = await fetch(`${BE}${path}`, {
      method,
      headers: { accept: "application/json", authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    });
    const h = new Headers({ "cache-control": "no-store" });
    const type = upstream.headers.get("content-type");
    if (type) h.set("content-type", type);
    return new Response(upstream.body, { status: upstream.status, headers: h });
  } catch {
    return authError("Không kết nối được máy chủ vai trò.", 503, "ROLES_UNAVAILABLE");
  }
}

function permissions(value: unknown): string[] | null {
  return Array.isArray(value) && value.length <= 200 && value.every((c) => typeof c === "string" && CODE.test(c)) ? (value as string[]) : null;
}

export const roleCatalog = (request: NextRequest) => forward(request, "/api/v1/auth/roles/permissions-catalog", "GET");
export const roleList = (request: NextRequest) => forward(request, "/api/v1/auth/roles", "GET");
export const roleGet = (request: NextRequest, id: number) => forward(request, `/api/v1/auth/roles/${id}`, "GET");

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim().length <= max ? value.trim() : null;
}

export async function roleCreate(request: NextRequest): Promise<Response> {
  const guard = requireJsonPost(request); if (guard) return guard;
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  const name = text(parsed.body.name, 100);
  if (!name || name.length < 2) return authError("Tên vai trò phải từ 2 đến 100 ký tự.", 400, "INVALID_ROLE_NAME");
  const description = parsed.body.description === undefined ? "" : text(parsed.body.description, 500);
  if (description === null) return authError("Mô tả tối đa 500 ký tự.", 400, "INVALID_ROLE_DESCRIPTION");
  const body: Record<string, unknown> = { name, description };
  if (parsed.body.fromTemplateId !== undefined) {
    if (typeof parsed.body.fromTemplateId !== "number" || !Number.isSafeInteger(parsed.body.fromTemplateId) || parsed.body.fromTemplateId <= 0) return authError("Vai trò mẫu chưa hợp lệ.", 400, "INVALID_TEMPLATE");
    body.fromTemplateId = parsed.body.fromTemplateId;
  }
  if (parsed.body.permissions !== undefined) {
    const list = permissions(parsed.body.permissions);
    if (!list) return authError("Danh sách quyền chưa hợp lệ.", 400, "INVALID_PERMISSIONS");
    body.permissions = list;
  }
  return forward(request, "/api/v1/auth/roles", "POST", body);
}

export async function roleUpdate(request: NextRequest, id: number): Promise<Response> {
  const guard = requireJsonPost(request); if (guard) return guard;
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  const name = text(parsed.body.name, 100);
  if (!name || name.length < 2) return authError("Tên vai trò phải từ 2 đến 100 ký tự.", 400, "INVALID_ROLE_NAME");
  const description = parsed.body.description === undefined ? "" : text(parsed.body.description, 500);
  if (description === null) return authError("Mô tả tối đa 500 ký tự.", 400, "INVALID_ROLE_DESCRIPTION");
  const list = permissions(parsed.body.permissions);
  if (!list) return authError("Danh sách quyền chưa hợp lệ.", 400, "INVALID_PERMISSIONS");
  return forward(request, `/api/v1/auth/roles/${id}`, "PUT", { name, description, permissions: list });
}

export async function roleDelete(request: NextRequest, id: number): Promise<Response> {
  const guard = requireJsonPost(request); if (guard) return guard;
  return forward(request, `/api/v1/auth/roles/${id}`, "DELETE");
}

export function staffAccountList(request: NextRequest, query: URLSearchParams): Promise<Response> {
  const q = new URLSearchParams();
  const keyword = query.get("keyword")?.trim();
  if (keyword) q.set("keyword", keyword.slice(0, 100));
  if (query.get("unlinked") === "true") q.set("unlinked", "true");
  return forward(request, `/api/v1/auth/roles/staff-accounts${q.size ? `?${q}` : ""}`, "GET");
}

export async function staffAccountAssign(request: NextRequest, accountId: number): Promise<Response> {
  const guard = requireJsonPost(request); if (guard) return guard;
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  const ids = parsed.body.roleIds;
  if (!Array.isArray(ids) || ids.length > 100 || !ids.every((v) => typeof v === "number" && Number.isSafeInteger(v) && v > 0)) return authError("Danh sách vai trò chưa hợp lệ.", 400, "INVALID_ROLE_IDS");
  return forward(request, `/api/v1/auth/roles/accounts/${accountId}`, "PUT", { roleIds: ids });
}
