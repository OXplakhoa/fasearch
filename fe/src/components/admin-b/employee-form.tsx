"use client";
import { useEffect, useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { PhoneInput } from "@/components/ui/phone-input";
import { isVnPhone } from "@/lib/phone-vn";
import { useAdminRole, useIsDemo } from "./use-admin-role";
import { DEMO_READ_ONLY_TOOLTIP } from "@/lib/demo-guard";
import { getStaffAccounts } from "@/lib/admin-staff-roles-client";
import { createEmployee, updateEmployee, PeopleError, roleLabel, type Employee, type InternalAccount } from "@/lib/admin-people-client";
export function EmployeeForm({ mode, employee, onSaved, onCancel, formId, onBusyChange, leaving }: { leaving?: boolean; mode: "create" | "edit"; employee?: Employee; onSaved: (e: Employee) => void; onCancel: () => void; formId?: string; onBusyChange?: (busy: boolean) => void }) {
  const role = useAdminRole(); const isAdmin = role === "OWNER"; const isDemo = useIsDemo();
  const [firstName, setFirstName] = useState(employee?.firstName ?? ""); const [lastName, setLastName] = useState(employee?.lastName ?? ""); const [phoneNumber, setPhoneNumber] = useState(employee?.phoneNumber ?? ""); const [cccd, setCccd] = useState(employee?.cccd ?? ""); const [gender, setGender] = useState(employee?.gender ?? ""); const [dob, setDob] = useState(employee?.dob ?? ""); const [address, setAddress] = useState(employee?.address ?? ""); const [accountId, setAccountId] = useState(employee?.accountId ? String(employee.accountId) : ""); const [accounts, setAccounts] = useState<InternalAccount[]>([]); const [accountQuery, setAccountQuery] = useState(""); const [accountsError, setAccountsError] = useState(""); const [unlink, setUnlink] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const linked = Boolean(employee?.accountId) && !unlink;
  useEffect(() => {
    if (!isAdmin || linked) return;
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      const q = new URLSearchParams({ unlinked: "true" }); if (accountQuery.trim()) q.set("keyword", accountQuery.trim());
      getStaffAccounts(`?${q}`, c.signal).then((list) => { setAccounts(list.map((a) => ({ id: a.accountId, username: a.username, email: "", role: "STAFF", status: a.status, createdAt: "" }))); setAccountsError(""); }).catch((e) => { if (!c.signal.aborted) setAccountsError(e instanceof Error ? e.message : "Không tải được tài khoản nội bộ."); });
    }, accountQuery ? 300 : 0);
    return () => { window.clearTimeout(timer); c.abort(); };
  }, [isAdmin, linked, accountQuery]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setError("");
    if (!lastName.trim()) { setError("Nhập tên trong hồ sơ nhân sự."); return; }
    if (!isVnPhone(phoneNumber)) { setError("Số điện thoại không đúng định dạng Việt Nam."); return; }
    if (!/^[0-9]{12}$/.test(cccd.trim())) { setError("CCCD phải đúng 12 chữ số."); return; }
    if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) { setError("Ngày sinh chưa hợp lệ."); return; }
    setBusy(true); onBusyChange?.(true);
    try {
      const body: Record<string, unknown> = { firstName: firstName.trim(), lastName: lastName.trim(), phoneNumber: phoneNumber.trim(), cccd: cccd.trim(), address: address.trim() }; if (gender) body.gender = gender; if (dob) body.dob = dob; if (isAdmin && unlink) body.unlinkAccount = true; else if (isAdmin && accountId && String(employee?.accountId ?? "") !== accountId) body.accountId = Number(accountId);
      const saved = mode === "create" ? await createEmployee(body) : await updateEmployee(String(employee!.id), body); onSaved(saved); if (leaving) return;
    } catch (failure) { setError(failure instanceof PeopleError && failure.status >= 400 && failure.status < 500 ? failure.message : failure instanceof PeopleError ? `${failure.message} Hồ sơ chưa được xác nhận đã lưu; tải lại trước khi thử tiếp.` : "Không lưu được hồ sơ nhân sự; tải lại trước khi thử tiếp."); }
    setBusy(false); onBusyChange?.(false);
  }
  return <form id={formId} className="catalog-form form-grid" onSubmit={submit} aria-busy={busy} noValidate>
    <div className="catalog-field"><label htmlFor="emp-first">Họ</label><input id="emp-first" className="catalog-input" maxLength={50} value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
    <div className="catalog-field"><label htmlFor="emp-last">Tên *</label><input id="emp-last" className="catalog-input" maxLength={50} value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
    <div className="catalog-field"><label htmlFor="emp-phone">Số điện thoại *</label><PhoneInput id="emp-phone" className="catalog-input" value={phoneNumber} onValueChange={setPhoneNumber} /></div>
    <div className="catalog-field"><label htmlFor="emp-cccd">CCCD *</label><input id="emp-cccd" className="catalog-input" inputMode="numeric" maxLength={12} value={cccd} onChange={(e) => setCccd(e.target.value)} /></div>
    <div className="catalog-field"><label htmlFor="emp-gender">Giới tính</label><select id="emp-gender" className="catalog-input" value={gender} onChange={(e) => setGender(e.target.value)}><option value="">Chưa chọn</option><option value="MALE">Nam</option><option value="FEMALE">Nữ</option><option value="OTHER">Khác</option></select></div>
    <div className="catalog-field"><label htmlFor="emp-dob">Ngày sinh</label><DateInput id="emp-dob" className="catalog-input" value={dob} onChange={setDob} /></div>
    <div className="catalog-field full"><label htmlFor="emp-address">Địa chỉ</label><input id="emp-address" className="catalog-input" maxLength={255} value={address} onChange={(e) => setAddress(e.target.value)} /></div>
    {isAdmin ? (linked
      ? <div className="catalog-field full"><label htmlFor="emp-account-linked">Tài khoản nội bộ liên kết</label><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--s-3)" }}><span id="emp-account-linked" className="tabnum">#{employee?.accountId} {employee?.username ?? ""}{employee?.role ? ` · ${roleLabel(employee.role)}` : ""}</span><button className="secondary" type="button" disabled={busy} onClick={() => { setUnlink(true); setAccountId(""); }}>Gỡ liên kết</button></div></div>
      : <div className="catalog-field full"><label htmlFor="emp-account-search">Tài khoản nội bộ liên kết (không bắt buộc)</label><input id="emp-account-search" type="search" className="catalog-input" value={accountQuery} onChange={(e) => setAccountQuery(e.target.value)} placeholder="Tìm tên đăng nhập hoặc email" />
        <select id="emp-account" aria-label="Chọn tài khoản" className="catalog-input" value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">{unlink ? "Sẽ gỡ liên kết khi lưu" : "Không liên kết tài khoản"}</option>{accounts.map((a) => <option key={a.id} value={a.id}>#{a.id} {a.username} · {roleLabel(a.role)}</option>)}</select>
        {unlink ? <button className="secondary" type="button" onClick={() => setUnlink(false)}>Hoàn tác gỡ liên kết</button> : null}
        {accountsError ? <p className="catalog-error" role="alert">{accountsError}</p> : null}</div>
    ) : <p className="meta">Liên kết tài khoản do Quản trị viên thực hiện.</p>}
    {error ? <p className="catalog-error" role="alert">{error}</p> : null}
    {formId ? null : <div className="catalog-actions"><button className="primary" type="submit" disabled={busy || isDemo} title={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined} data-demo-tooltip={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}>{busy ? "Đang lưu…" : mode === "create" ? "Tạo hồ sơ nhân sự" : "Lưu hồ sơ"}</button><button className="secondary" type="button" disabled={busy} onClick={onCancel}>Hủy</button></div>}
  </form>;
}
