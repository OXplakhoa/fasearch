"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { useT } from "@/i18n/provider";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { validateNewPasswordInput } from "@/lib/account-contract";
import { authChangePassword } from "@/lib/customer-account-client";
import { announceAccountChange, beginAccountExit, loadAccountIdentity } from "@/lib/account-identity-cache";

import ac from "@/components/account/account-cards.module.css";
import { FieldMessage, RequiredMark, useFieldErrors } from "@/components/ui/form-field";

export function PasswordForm() {
  const t = useT();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let active = true;
    // Only a confirmed 401 sends the user to login; a transient failure still shows the form
    // (the submit itself reports a real session problem).
    void loadAccountIdentity().then((result) => {
      if (!active) return;
      if (result.state === "signedout") router.replace(currentCustomerLoginHref());
      else setReady(true);
    });
    return () => {
      active = false;
    };
  }, [router]);

  // Tiêu điểm về thông báo lỗi sau khi React đã gắn node: gọi focus() ngay sau
  // setError sẽ là no-op vì node lỗi còn chưa tồn tại.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const v = useFieldErrors(["current", "next", "confirm"] as const, {
    current: () => !current && t("Nhập mật khẩu hiện tại."),
    next: () => validateNewPasswordInput(next),
    confirm: () => (!confirm ? t("Nhập lại mật khẩu mới.") : next !== confirm && t("Mật khẩu nhập lại chưa khớp.")),
  }, (key) => `pw-${key}`);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!v.validate()) { setError(""); return; }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await authChangePassword(current, next);
      beginAccountExit();
      announceAccountChange();
      setCurrent("");
      setNext("");
      setConfirm("");
      router.replace(`${currentCustomerLoginHref()}&password=changed`);
    } catch (failure) {
      const status = (failure as { status?: number })?.status ?? 0;
      const code = (failure as { code?: string })?.code;
      // BE trả 401 cho "sai mật khẩu hiện tại" (INVALID_OLD_PASSWORD); 401 không kèm code
      // mới là phiên hết hạn. Không đăng xuất người dùng chỉ vì gõ sai mật khẩu cũ.
      if (status === 401 && code !== "INVALID_OLD_PASSWORD") {
        router.replace(currentCustomerLoginHref());
        return;
      }
      if (status === 401 && code === "INVALID_OLD_PASSWORD") {
        v.setServerErrors({ current: t("Mật khẩu hiện tại chưa đúng.") });
        return;
      }
      if (status === 400) {
        v.setServerErrors({ current: t("Mật khẩu hiện tại chưa đúng hoặc mật khẩu mới chưa đạt yêu cầu.") });
        return;
      }
      setError(failure instanceof Error ? t.error(failure) : t("Đổi mật khẩu chưa thành công. Hãy thử lại."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (!ready && !error) {
    return (
      <div className={ac.group} aria-label={t("Đang kiểm tra phiên")}>
        <div className={ac.skeleton} />
        <div className={ac.skeleton} />
      </div>
    );
  }

  return (
    <form className={`${ac.form} fa-form`} onSubmit={submit} noValidate method="post">
      <div className={ac.field}>
        <label className={ac.label} htmlFor="pw-current">{t("Mật khẩu hiện tại")}<RequiredMark /></label>
        <div className={ac.inputWrap}>
          <input
            id="pw-current"
            className={ac.input}
            type={showCurrent ? "text" : "password"}
            autoComplete="current-password"
            required
            {...v.props("current", { required: true, messageId: "pw-current-msg" })}
            value={current}
            onChange={(event) => { setCurrent(event.target.value); v.change("current"); }}
          />
          <button
            type="button"
            className={ac.reveal}
            aria-pressed={showCurrent}
            aria-label={showCurrent ? t("Ẩn mật khẩu hiện tại") : t("Hiện mật khẩu hiện tại")}
            onClick={() => setShowCurrent(!showCurrent)}
          >
            {showCurrent ? t("Ẩn") : t("Hiện")}
          </button>
        </div>
        <FieldMessage id="pw-current-msg" error={v.errors.current} />
      </div>

      <hr className={ac.divider} />

      <div className={ac.group}>
        <div className={ac.field}>
          <label className={ac.label} htmlFor="pw-next">{t("Mật khẩu mới")}<RequiredMark /></label>
          <div className={ac.inputWrap}>
            <input
              id="pw-next"
              className={ac.input}
              type={showNext ? "text" : "password"}
              autoComplete="new-password"
              required
              {...v.props("next", { required: true, messageId: "pw-next-hint", hasHint: true })}
              value={next}
              onChange={(event) => setNext(event.target.value)}
            />
            <button
              type="button"
              className={ac.reveal}
              aria-pressed={showNext}
              aria-label={showNext ? t("Ẩn mật khẩu mới") : t("Hiện mật khẩu mới")}
              onClick={() => setShowNext(!showNext)}
            >
              {showNext ? t("Ẩn") : t("Hiện")}
            </button>
          </div>
          <FieldMessage id="pw-next-hint" error={v.errors.next} hint={t("Từ 15 đến 64 ký tự. Một câu ngắn dễ nhớ cũng là mật khẩu tốt.")} hintClassName={ac.hint} />
        </div>
        <div className={ac.field}>
          <label className={ac.label} htmlFor="pw-confirm">{t("Nhập lại mật khẩu mới")}<RequiredMark /></label>
          <input
            id="pw-confirm"
            className={ac.input}
            type="password"
            autoComplete="new-password"
            required
            {...v.props("confirm", { required: true, messageId: "pw-confirm-msg" })}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <FieldMessage id="pw-confirm-msg" error={v.errors.confirm} />
        </div>
      </div>

      {error ? (
        <p ref={errorRef} tabIndex={-1} className={ac.alert} role="alert">
          {t.text(error)}
        </p>
      ) : v.summary ? (
        <p className={ac.alert} role="alert">{v.summary}</p>
      ) : null}

      <div className={ac.actions}>
        <button className={ac.primary} type="submit" disabled={busy}>
          {busy ? t("Đang đổi mật khẩu…") : t("Đổi mật khẩu")}
        </button>
        <p className={ac.footnote}>{t("Đổi xong, mọi thiết bị (kể cả máy này) sẽ được đăng xuất để bạn đăng nhập lại bằng mật khẩu mới.")}</p>
      </div>
    </form>
  );
}
