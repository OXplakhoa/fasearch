"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import type { Translator } from "@/i18n/translate";

import { useCallback, useEffect, useRef, useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { MembershipTierLabel } from "@/components/ui/membership-tier";
import { FieldMessage, RequiredMark, phoneFieldError, useFieldErrors } from "@/components/ui/form-field";
import { PhoneInput } from "@/components/ui/phone-input";
import { AddressFields } from "@/components/customer-commerce/address-autocomplete";
import { addressFields, addressRules, composeAddress, emptyAddress, readSavedAddress, type AddressDraft } from "@/lib/vietnam-address/address";
import ac from "@/components/account/account-cards.module.css";
import {
  getSelfProfile,
  updateSelfProfile,
  customerFullName,
  ProfileError,
  profileGenderLabel,
  type CustomerProfile,
} from "@/lib/customer-profile-client";
import { fetchOwnLoyalty, type OwnLoyalty } from "@/lib/benefits-client";
import { loyaltyTierDisplayName } from "@/lib/benefits";
import { localizeMembershipTier } from "@/lib/membership-tier";

type Values = {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  gender: string;
  dob: string;
  address: AddressDraft;
};

function valuesOf(p: CustomerProfile, address: AddressDraft): Values {
  return {
    firstName: p.firstName ?? "",
    lastName: p.lastName ?? "",
    phoneNumber: p.phoneNumber ?? "",
    gender: p.gender ?? "",
    dob: p.dob ?? "",
    address,
  };
}

/** Ngày sinh khách nhập dạng YYYY-MM-DD; hiển thị một kiểu dd/MM/yyyy cho dễ đọc. */
function formatDob(value: string | null, t: Translator): string {
  if (!value) return t("Chưa cập nhật");
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return t("Chưa cập nhật");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function ProfileEditor() {
  const t = useT();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  // Hạng/điểm hiển thị lấy từ loyalty summary (cùng nguồn với trang điểm
  // thưởng); hồ sơ BE chỉ là dự phòng khi loyalty chưa tải được.
  const [loyalty, setLoyalty] = useState<OwnLoyalty | null>(null);
  const [values, setValues] = useState<Values | null>(null);
  const [addressEdit, setAddressEdit] = useState<AddressDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [errorVersion, setErrorVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const busyRef = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const reportError = useCallback((message: string) => {
    setError(message);
    setErrorVersion((v) => v + 1);
    if (errorRef.current) {
      errorRef.current.focus();
    }
  }, []);

  const load = useCallback(() => {
    setError("");
    const controller = new AbortController();
    getSelfProfile(controller.signal)
      .then(async (p) => {
        const address = await readSavedAddress(p.address);
        if (controller.signal.aborted) return;
        setProfile(p);
        setValues(valuesOf(p, address));
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          reportError(e instanceof Error ? sourceT.error(e) : sourceT("Không tải được hồ sơ khách hàng."));
        }
      });
    return () => controller.abort();
  }, [reportError]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: state sync/reset or one-shot mount read inside an effect; refactor would change behaviour
    return load();
  }, [load, retryCount]);

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.focus();
    }
  }, [error, errorVersion]);

  useEffect(() => {
    if (notice && noticeRef.current) {
      noticeRef.current.focus();
    }
  }, [notice]);

  useEffect(() => {
    if (editing || !profile) return;
    let live = true;
    fetchOwnLoyalty()
      .then((data) => { if (live) setLoyalty(data); })
      .catch(() => { if (live) setLoyalty(null); });
    return () => { live = false; };
  }, [editing, profile]);

  const address = addressEdit ?? values?.address ?? emptyAddress;
  const rules = addressRules(address, t);
  const v = useFieldErrors(["lastName", "phoneNumber", ...addressFields] as const, {
    lastName: () => !values?.lastName.trim() && t("Nhập tên của bạn."),
    phoneNumber: () => phoneFieldError(values?.phoneNumber ?? "", t),
    province: () => Boolean(addressEdit) && rules.province(),
    ward: () => Boolean(addressEdit) && rules.ward(),
    street: () => Boolean(addressEdit) && rules.street(),
  }, (key) => key === "lastName" ? "acct-last" : key === "phoneNumber" ? "acct-phone" : `acct-${key}`);

  function set(key: Exclude<keyof Values, "address">, value: string) {
    setValues((prev) => (prev ? { ...prev, [key]: value } : prev));
    if (key === "lastName" || key === "phoneNumber") v.change(key);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!values || busyRef.current) return;

    if (!v.validate()) { setError(""); return; }
    const changedAddress = addressEdit ? composeAddress(addressEdit) : null;
    if (values.dob && !/^\d{4}-\d{2}-\d{2}$/.test(values.dob)) {
      reportError(t("Ngày sinh chưa hợp lệ."));
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const saved = await updateSelfProfile({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        phoneNumber: values.phoneNumber.trim(),
        ...(values.gender ? { gender: values.gender } : {}),
        ...(values.dob ? { dob: values.dob } : {}),
        ...(changedAddress ? { address: changedAddress } : {}),
      });
      setProfile(saved);
      setValues(valuesOf(saved, address));
      setAddressEdit(null);
      setEditing(false);
      v.reset();
      setNotice(t("Đã lưu thông tin hồ sơ thành công."));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fasearch-auth-change"));
      }
    } catch (failure) {
      reportError(failure instanceof ProfileError ? t.error(failure) : t("Không lưu được thông tin hồ sơ."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (error && !profile) {
    return (
      <div className={ac.page}>
        <section className={`${ac.card} ${ac.empty}`} aria-label={t("Không tải được hồ sơ")}>
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("01 · Hồ sơ")}</p>
            <h2 className={ac.title}>{t("Không tải được hồ sơ")}</h2>
          </div>
          <p ref={errorRef} tabIndex={-1} className={ac.alert} role="alert">{t.text(error)}</p>
          <div className={ac.actions}>
            <button
              className={ac.secondary}
              type="button"
              onClick={() => {
                setError("");
                setRetryCount((c) => c + 1);
              }}
            >
              {t("Thử lại")}</button>
          </div>
        </section>
      </div>
    );
  }

  if (!profile || !values) {
    return (
      <div className={ac.page} aria-label={t("Đang tải hồ sơ")}>
        <section className={ac.card} aria-labelledby="profile-loading">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("01 · Hồ sơ")}</p>
            <h2 id="profile-loading" className={ac.title}>{t("Đang tải hồ sơ")}</h2>
          </div>
          <div className={ac.group} role="status">
            <div className={ac.skeleton} />
            <div className={ac.skeleton} />
          </div>
          <p className={ac.meta}>{t("Đang tải hồ sơ khách hàng…")}</p>
        </section>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className={ac.page}>
        {notice ? (
          <p ref={noticeRef} tabIndex={-1} className={ac.notice} role="status">
            {t.text(notice)}
          </p>
        ) : null}
        <section className={ac.card} aria-labelledby="profile-basic">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("01 · Hồ sơ")}</p>
            <h2 id="profile-basic" className={ac.title}>{t("Thông tin cơ bản")}</h2>
          </div>
          <dl className={ac.kv}>
            <div className={ac.kvRow}>
              <dt>{t("Họ và tên")}</dt>
              <dd>{customerFullName(profile) || t("Chưa cập nhật")}</dd>
            </div>
            <div className={ac.kvRow}>
              <dt>{t("Giới tính")}</dt>
              <dd>{t.text(profileGenderLabel(profile.gender))}</dd>
            </div>
            <div className={ac.kvRow}>
              <dt>{t("Ngày sinh")}</dt>
              <dd>{formatDob(profile.dob, t)}</dd>
            </div>
          </dl>
        </section>

        <section className={ac.card} aria-labelledby="profile-contact">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("02 · Liên hệ")}</p>
            <h2 id="profile-contact" className={ac.title}>{t("Liên hệ và nhận hàng")}</h2>
          </div>
          <dl className={ac.kv}>
            <div className={ac.kvRow}>
              <dt>{t("Số điện thoại")}</dt>
              <dd>{profile.phoneNumber || t("Chưa cập nhật")}</dd>
            </div>
            <div className={ac.kvRow}>
              <dt>{t("Địa chỉ hiện tại")}</dt>
              <dd className={ac.prose}>{profile.address || t("Chưa cập nhật")}</dd>
            </div>
            <div className={ac.kvRow}>
              <dt>{t("Hạng thành viên")}</dt>
              <dd>
                <strong><MembershipTierLabel name={localizeMembershipTier(
                  loyalty ? t.text(loyaltyTierDisplayName(loyalty.balance)) : (profile.tierName ?? t("Thành viên")), t,
                )} /></strong>
                {loyalty?.balance.availablePoints != null
                  ? t(" · {0} điểm khả dụng", [loyalty.balance.availablePoints.toLocaleString("vi-VN")])
                  : (typeof profile.accumulatePoint === "number" ? t(" · {0} điểm tích lũy", [profile.accumulatePoint]) : "")}
              </dd>
            </div>
          </dl>
          <div className={ac.actions}>
            <button
              className={ac.primary}
              type="button"
              onClick={() => {
                setEditing(true);
                setNotice("");
                setError("");
              }}
            >
              {t("Chỉnh sửa hồ sơ")}</button>
            <p className={ac.footnote}>{t("Thông tin liên hệ và địa chỉ nhận hàng của tài khoản.")}</p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={ac.page}>
      <form className={`${ac.form} fa-form`} onSubmit={save} aria-busy={busy} noValidate>
        {error ? (
          <p ref={errorRef} tabIndex={-1} className={ac.alert} role="alert">
            {t.text(error)}
          </p>
        ) : v.summary ? (
          <p className={ac.alert} role="alert">{v.summary}</p>
        ) : null}

        <section className={ac.card} aria-labelledby="profile-edit-basic">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("01 · Thông tin cơ bản")}</p>
            <h2 id="profile-edit-basic" className={ac.title}>{t("Sửa thông tin cơ bản")}</h2>
          </div>
          <div className={ac.grid2}>
            <div className={ac.field}>
              <label className={ac.label} htmlFor="acct-first">{t("Họ")}</label>
              <input
                id="acct-first"
                className={ac.input}
                maxLength={50}
                value={values.firstName}
                onChange={(e) => set("firstName", e.target.value)}
                autoComplete="family-name"
              />
            </div>
            <div className={ac.field}>
              <label className={ac.label} htmlFor="acct-last">{t("Tên")}<RequiredMark /></label>
              <input
                id="acct-last"
                className={ac.input}
                maxLength={50}
                value={values.lastName}
                onChange={(e) => set("lastName", e.target.value)}
                required
                {...v.props("lastName", { required: true, messageId: "acct-last-msg" })}
                autoComplete="given-name"
              />
              <FieldMessage id="acct-last-msg" error={v.errors.lastName} />
            </div>
          </div>
          <div className={ac.grid2}>
            <div className={ac.field}>
              <label className={ac.label} htmlFor="acct-gender">{t("Giới tính")}</label>
              <select
                id="acct-gender"
                className={ac.input}
                value={values.gender}
                onChange={(e) => set("gender", e.target.value)}
              >
                <option value="">{t("Không chỉ định")}</option>
                <option value="MALE">{t("Nam (giới tính)")}</option>
                <option value="FEMALE">{t("Nữ")}</option>
                <option value="OTHER">{t("Khác")}</option>
              </select>
            </div>
            <div className={ac.field}>
              <label className={ac.label} htmlFor="acct-dob">{t("Ngày sinh")}</label>
              <DateInput
                id="acct-dob"
                className={ac.input}
                value={values.dob}
                onChange={(v) => set("dob", v)}
                autoComplete="bday"
              />
            </div>
          </div>
        </section>

        <section className={ac.card} aria-labelledby="profile-edit-contact">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("02 · Liên hệ")}</p>
            <h2 id="profile-edit-contact" className={ac.title}>{t("Sửa liên hệ")}</h2>
          </div>
          <div className={ac.field}>
            <label className={ac.label} htmlFor="acct-phone">{t("Số điện thoại")}<RequiredMark /></label>
            <PhoneInput countryCode
              id="acct-phone"
              className={ac.input}
              value={values.phoneNumber}
              onValueChange={(value) => set("phoneNumber", value)}
              required
              {...v.props("phoneNumber", { required: true, messageId: "acct-phone-msg" })}
              autoComplete="tel"
            />
            <FieldMessage id="acct-phone-msg" error={v.errors.phoneNumber} />
          </div>
          <AddressFields id="acct" value={address} onChange={setAddressEdit} validation={v} required={Boolean(addressEdit)} />
          <div className={ac.actions}>
            <button className={ac.primary} type="submit" disabled={busy}>
              {busy ? t("Đang lưu…") : t("Lưu thay đổi")}
            </button>
            <button
              className={ac.secondary}
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setError("");
                v.reset();
                setValues(valuesOf(profile, values.address));
                setAddressEdit(null);
              }}
            >
              {t("Hủy")}</button>
          </div>
        </section>
      </form>
    </div>
  );
}
