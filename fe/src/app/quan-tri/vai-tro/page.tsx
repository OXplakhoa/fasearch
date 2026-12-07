"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { useAdminIdentity } from "@/components/admin-b/admin-frame";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { AdminModal } from "@/components/admin-b/modal";
import { PageHeader } from "@/components/admin-b/page-header";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { useToast } from "@/components/admin-b/toast";
import { hasPermission } from "@/lib/admin-roles";
import { useT } from "@/i18n/provider";
import {
  assignRoles, createRole, deleteRole, getCatalog, getRoles, getStaffAccounts, updateRole,
  type CatalogGroup, type StaffAccountRoles, type StaffRole,
} from "@/lib/admin-staff-roles-client";

type Draft = { id: number | null; name: string; description: string; permissions: Set<string>; fromTemplateId: string };
const blank = (): Draft => ({ id: null, name: "", description: "", permissions: new Set(), fromTemplateId: "" });
const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export default function RolesPage() {
  const t = useT();
  const toast = useToast();
  const me = useAdminIdentity();
  const allowed: boolean | null = me ? hasPermission(me.role, me.permissions, "ROLE_MANAGE") : null;
  const [tab, setTab] = useState<"roles" | "staff">("roles");
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [catalog, setCatalog] = useState<CatalogGroup[]>([]);
  const [staff, setStaff] = useState<StaffAccountRoles[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [removing, setRemoving] = useState<StaffRole | null>(null);
  const [assigning, setAssigning] = useState<StaffAccountRoles | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [keyword, setKeyword] = useState("");

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (allowed !== true) return;
    const c = new AbortController();
    void Promise.resolve().then(() => { if (!c.signal.aborted) { setLoading(true); setError(""); } });
    Promise.all([getRoles(c.signal), getCatalog(c.signal), getStaffAccounts("", c.signal)])
      .then(([r, g, s]) => { if (!c.signal.aborted) { setRoles(r); setCatalog(g); setStaff(s); } })
      .catch((e) => { if (!c.signal.aborted) setError(msg(e, t("Không tải được vai trò."))); })
      .finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [allowed, nonce, t]);

  const templates = useMemo(() => roles.filter((r) => r.isTemplate), [roles]);
  const shownStaff = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    return k ? staff.filter((s) => s.username.toLowerCase().includes(k) || (s.employeeName ?? "").toLowerCase().includes(k)) : staff;
  }, [staff, keyword]);

  function openCreate() { setFormError(""); setDraft(blank()); }
  function openEdit(r: StaffRole) { setFormError(""); setDraft({ id: r.id, name: r.name, description: r.description ?? "", permissions: new Set(r.permissions), fromTemplateId: "" }); }
  function toggle(code: string) {
    setDraft((d) => { if (!d) return d; const next = new Set(d.permissions); if (next.has(code)) next.delete(code); else next.add(code); return { ...d, permissions: next }; });
  }
  function toggleGroup(g: CatalogGroup, on: boolean) {
    setDraft((d) => { if (!d) return d; const next = new Set(d.permissions); for (const p of g.permissions) { if (on) next.add(p.code); else next.delete(p.code); } return { ...d, permissions: next }; });
  }
  function pickTemplate(value: string) {
    setDraft((d) => {
      if (!d) return d;
      const tpl = templates.find((x) => String(x.id) === value);
      return { ...d, fromTemplateId: value, permissions: new Set(tpl ? tpl.permissions : []) };
    });
  }

  async function save() {
    if (!draft || busy) return;
    const name = draft.name.trim();
    if (name.length < 2) { setFormError(t("Tên vai trò phải từ 2 đến 100 ký tự.")); return; }
    setBusy(true); setFormError("");
    try {
      const permissions = [...draft.permissions];
      if (draft.id === null) {
        await createRole({ name, description: draft.description.trim(), permissions, ...(draft.fromTemplateId ? { fromTemplateId: Number(draft.fromTemplateId) } : {}) });
        toast.success(t("Đã tạo vai trò."));
      } else {
        await updateRole(draft.id, { name, description: draft.description.trim(), permissions });
        toast.success(t("Đã lưu vai trò."));
      }
      setDraft(null); reload();
    } catch (e) { setFormError(msg(e, t("Chưa lưu được vai trò."))); }
    finally { setBusy(false); }
  }

  async function confirmRemove() {
    if (!removing || busy) return;
    setBusy(true); setFormError("");
    try { await deleteRole(removing.id); setRemoving(null); toast.success(t("Đã xóa vai trò.")); reload(); }
    catch (e) { setFormError(msg(e, t("Chưa xóa được vai trò."))); }
    finally { setBusy(false); }
  }

  function openAssign(s: StaffAccountRoles) { setFormError(""); setPicked(new Set(s.roles.map((r) => r.id))); setAssigning(s); }
  async function saveAssign() {
    if (!assigning || busy) return;
    setBusy(true); setFormError("");
    try { await assignRoles(assigning.accountId, [...picked]); setAssigning(null); toast.success(t("Đã cập nhật vai trò cho nhân viên.")); reload(); }
    catch (e) { setFormError(msg(e, t("Chưa cập nhật được vai trò."))); }
    finally { setBusy(false); }
  }

  if (allowed === false) return <AdminShellB title={t("Vai trò")}><div className="order-empty" role="alert"><strong>{t("Không có quyền truy cập")}</strong></div></AdminShellB>;

  return <AdminShellB title={t("Vai trò")}>
    <PageHeader title={t("Vai trò")} actions={<button className="primary" type="button" onClick={openCreate}>{t("Tạo vai trò")}</button>} />
    <div role="tablist" aria-label={t("Vai trò")} className="o1-tabs" style={{ display: "flex", gap: "var(--s-2)", marginBottom: "var(--s-3)" }}>
      <button role="tab" type="button" aria-selected={tab === "roles"} className={tab === "roles" ? "primary" : "secondary"} onClick={() => setTab("roles")}>{t("Vai trò")}</button>
      <button role="tab" type="button" aria-selected={tab === "staff"} className={tab === "staff" ? "primary" : "secondary"} onClick={() => setTab("staff")}>{t("Nhân viên")}</button>
    </div>
    {error ? <div className="order-empty" role="alert"><strong>{error}</strong><button className="secondary" type="button" onClick={reload}>{t("Thử lại")}</button></div>
      : loading ? <TableSkeleton rows={5} columns={4} />
      : tab === "roles" ? <div className="o1-table-wrap" style={{ overflowX: "auto" }}>
        <table className="o1-table">
          <thead><tr><th>{t("Tên vai trò")}</th><th>{t("Quyền")}</th><th>{t("Nhân viên")}</th><th aria-label={t("Thao tác")} /></tr></thead>
          <tbody>
            {roles.length === 0 ? <tr><td colSpan={4}>{t("Chưa có vai trò")}</td></tr> : roles.map((r) => <tr key={r.id}>
              <th scope="row"><strong>{r.name}</strong>{r.isTemplate ? <span className="o1-count">{t("Mẫu")}</span> : null}{r.description ? <div className="meta">{r.description}</div> : null}</th>
              <td className="tabnum">{r.permissions.length}</td>
              <td className="tabnum">{r.assignedAccountCount}</td>
              <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                <button className="secondary" type="button" onClick={() => openEdit(r)}>{t("Sửa")}</button>{" "}
                {r.isTemplate ? null : <button className="secondary" type="button" onClick={() => { setFormError(""); setRemoving(r); }}>{t("Xóa")}</button>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
      : <>
        <div className="catalog-field"><label htmlFor="roles-staff-search">{t("Tìm nhân viên")}</label><input id="roles-staff-search" type="search" className="catalog-input" value={keyword} onChange={(e) => setKeyword(e.target.value)} /></div>
        <div className="o1-table-wrap" style={{ overflowX: "auto" }}>
          <table className="o1-table">
            <thead><tr><th>{t("Nhân viên")}</th><th>{t("Vai trò")}</th><th aria-label={t("Thao tác")} /></tr></thead>
            <tbody>
              {shownStaff.length === 0 ? <tr><td colSpan={3}>{t("Chưa có nhân viên")}</td></tr> : shownStaff.map((s) => <tr key={s.accountId}>
                <th scope="row"><strong>{s.employeeName ?? s.username}</strong><div className="meta">{s.username}</div></th>
                <td>{s.roles.length ? s.roles.map((r) => r.name).join(", ") : <span className="meta">{t("Chưa gán vai trò")}</span>}</td>
                <td style={{ textAlign: "right" }}><button className="secondary" type="button" onClick={() => openAssign(s)}>{t("Gán vai trò")}</button></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </>}

    <AdminModal open={draft !== null} size="lg" busy={busy} onClose={() => setDraft(null)}
      title={draft?.id === null ? t("Tạo vai trò") : t("Sửa vai trò")}
      footer={<><button className="secondary" type="button" disabled={busy} onClick={() => setDraft(null)}>{t("Hủy")}</button><button className="primary" type="button" disabled={busy} onClick={save}>{t("Lưu")}</button></>}>
      {draft ? <div style={{ display: "grid", gap: "var(--s-3)" }}>
        {formError ? <p className="catalog-warning" role="alert">{formError}</p> : null}
        <div className="catalog-field"><label htmlFor="role-name">{t("Tên vai trò")}</label><input id="role-name" className="catalog-input" maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
        <div className="catalog-field"><label htmlFor="role-desc">{t("Mô tả")}</label><input id="role-desc" className="catalog-input" maxLength={500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div>
        {draft.id === null ? <div className="catalog-field"><label htmlFor="role-tpl">{t("Tạo từ mẫu")}</label>
          <select id="role-tpl" className="catalog-input" value={draft.fromTemplateId} onChange={(e) => pickTemplate(e.target.value)}>
            <option value="">{t("Vai trò trống")}</option>
            {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select></div> : null}
        {catalog.map((g) => {
          const all = g.permissions.every((p) => draft.permissions.has(p.code));
          return <fieldset key={g.code} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "var(--s-3)", margin: 0, minWidth: 0 }}>
            <legend style={{ padding: "0 6px", fontWeight: 600 }}>
              <label className="o1-check"><input type="checkbox" checked={all} onChange={(e) => toggleGroup(g, e.target.checked)} />{g.label}</label>
            </legend>
            <div style={{ display: "grid", gap: "var(--s-2)", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
              {g.permissions.map((p) => <label key={p.code} className="o1-check"><input type="checkbox" checked={draft.permissions.has(p.code)} onChange={() => toggle(p.code)} />{p.label}</label>)}
            </div>
          </fieldset>;
        })}
      </div> : null}
    </AdminModal>

    <ConfirmDialog open={removing !== null} title={t("Xóa vai trò?")} message={removing?.name} confirmLabel={t("Xóa")} tone="danger" busy={busy} error={formError} onConfirm={confirmRemove} onClose={() => setRemoving(null)} />

    <AdminModal open={assigning !== null} size="sm" busy={busy} onClose={() => setAssigning(null)}
      title={assigning ? (assigning.employeeName ?? assigning.username) : ""}
      footer={<><button className="secondary" type="button" disabled={busy} onClick={() => setAssigning(null)}>{t("Hủy")}</button><button className="primary" type="button" disabled={busy} onClick={saveAssign}>{t("Lưu")}</button></>}>
      <div style={{ display: "grid", gap: "var(--s-2)" }}>
        {formError ? <p className="catalog-warning" role="alert">{formError}</p> : null}
        {roles.map((r) => <label key={r.id} className="o1-check"><input type="checkbox" checked={picked.has(r.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} />{r.name}</label>)}
      </div>
    </AdminModal>
  </AdminShellB>;
}
