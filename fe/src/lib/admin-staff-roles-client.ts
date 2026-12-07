export type RoleSummary = { id: number; name: string };
export type StaffRole = { id: number; name: string; description: string | null; isTemplate: boolean; permissions: string[]; assignedAccountCount: number };
export type CatalogGroup = { code: string; label: string; permissions: Array<{ code: string; label: string }> };
export type StaffAccountRoles = { accountId: number; username: string; status: string; employeeId: number | null; employeeName: string | null; roles: RoleSummary[]; effectivePermissions: string[] };
export class RoleError extends Error { status: number; constructor(message: string, status: number) { super(message); this.name = "RoleError"; this.status = status; } }
type Envelope<T> = { success?: boolean; message?: string; result?: T };
async function parse<T>(r: Response): Promise<T> {
  let j: Envelope<T> | null = null;
  try { j = await r.json(); } catch {}
  if (!r.ok || j?.success !== true || j.result === undefined) throw new RoleError(j?.message || "Yêu cầu vai trò thất bại.", r.status || 502);
  return j.result;
}
const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
export const getCatalog = async (signal?: AbortSignal) => parse<CatalogGroup[]>(await fetch("/api/admin/staff-roles/catalog", { cache: "no-store", signal }));
export const getRoles = async (signal?: AbortSignal) => parse<StaffRole[]>(await fetch("/api/admin/staff-roles", { cache: "no-store", signal }));
export const createRole = async (body: { name: string; description: string; fromTemplateId?: number; permissions?: string[] }) => parse<StaffRole>(await fetch("/api/admin/staff-roles", json("POST", body)));
export const updateRole = async (id: number, body: { name: string; description: string; permissions: string[] }) => parse<StaffRole>(await fetch(`/api/admin/staff-roles/${id}`, json("PUT", body)));
export const deleteRole = async (id: number) => parse<boolean>(await fetch(`/api/admin/staff-roles/${id}`, json("DELETE")));
export const getStaffAccounts = async (q = "", signal?: AbortSignal) => parse<StaffAccountRoles[]>(await fetch(`/api/admin/staff-roles/accounts${q}`, { cache: "no-store", signal }));
export const assignRoles = async (accountId: number, roleIds: number[]) => parse<StaffAccountRoles>(await fetch(`/api/admin/staff-roles/accounts/${accountId}`, json("PUT", { roleIds })));
