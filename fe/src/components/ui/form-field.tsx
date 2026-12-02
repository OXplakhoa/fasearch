"use client";
import { useT } from "@/i18n/provider";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { PHONE_VN_MESSAGE, isVnPhone } from "@/lib/phone-vn";
import type { Translator } from "@/i18n/translate";
import "./form-field.css";

/*
 * Dùng chung cho form Customer (đăng ký/đăng nhập/mật khẩu/hồ sơ/địa chỉ/thanh toán).
 * - Ô sai chỉ hiện lỗi SAU khi gửi, hoặc sau khi người dùng đã gõ rồi rời ô.
 * - Đang gõ trong một ô chưa báo lỗi thì không chen lỗi mới vào giữa chừng; ô đang
 *   báo lỗi thì vẫn kiểm tra theo từng phím để lỗi biến mất ngay khi đã sửa đúng.
 * - Lỗi tính lại theo giá trị hiện tại nên tự biến mất ngay khi ô hợp lệ.
 * - Gửi lỗi: focus + cuộn tới ô sai đầu tiên theo thứ tự biểu mẫu.
 * Form cần class `fa-form` để CSS tô viền/nền ô có aria-invalid.
 */

type Rule = () => string | false | null | undefined;

/** Quy tắc số điện thoại dùng chung (đăng ký, hồ sơ, thanh toán): cùng regex, cùng thông báo. */
export function phoneFieldError(value: string, t: Translator): string | false {
  if (!value.trim()) return t("Nhập số điện thoại.");
  return !isVnPhone(value) && t(PHONE_VN_MESSAGE);
}

export function useFieldErrors<K extends string>(order: readonly K[], rules: Record<K, Rule>, idOf: (key: K) => string) {
  const t = useT();
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<K, true>>>({});
  const [server, setServer] = useState<Partial<Record<K, string>>>({});
  const [editing, setEditing] = useState<{ key: K; quiet: boolean } | null>(null);
  const frame = useRef(0);
  // Rời ô bằng cách bấm chuột/chạm (vd. vào nút Gửi): chờ nhả tay rồi mới hiện
  // lỗi, nếu không dòng lỗi mới chèn vào đẩy nút xuống và cú bấm bị "trượt".
  const pointerDown = useRef(false);
  useEffect(() => {
    const down = () => { pointerDown.current = true; };
    const up = () => { pointerDown.current = false; };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      cancelAnimationFrame(frame.current);
    };
  }, []);

  const errors: Partial<Record<K, string>> = {};
  for (const key of order) {
    const quiet = editing?.key === key && editing.quiet;
    const live = !quiet && (submitted || touched[key]) ? rules[key]() || undefined : undefined;
    const message = live ?? server[key];
    if (message) errors[key] = message;
  }
  const count = order.filter((key) => errors[key]).length;

  function focusFirst(found: Partial<Record<K, string>>) {
    const first = order.find((key) => found[key]);
    if (!first) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = document.getElementById(idOf(first));
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "center", behavior: "auto" });
    });
  }

  return {
    errors,
    count,
    /** Thông báo tổng chỉ hiện sau lần gửi lỗi và còn ô sai. */
    summary: submitted && count
      ? count === 1 ? t("Kiểm tra lại trường được đánh dấu.") : t("Kiểm tra lại {0} trường được đánh dấu.", [count])
      : "",
    /** Gọi đầu hàm submit. Trả true nếu mọi ô hợp lệ; nếu không, focus ô sai đầu tiên. */
    validate(): boolean {
      setSubmitted(true);
      setServer({});
      setEditing(null);
      const found: Partial<Record<K, string>> = {};
      for (const key of order) {
        const message = rules[key]();
        if (message) found[key] = message;
      }
      if (!Object.keys(found).length) return true;
      focusFirst(found);
      return false;
    },
    /** Lỗi theo ô do máy chủ trả về; xoá khi người dùng sửa ô đó. */
    setServerErrors(next: Partial<Record<K, string>>) {
      setServer(next);
      focusFirst(next);
    },
    change(key: K) {
      if (server[key]) setServer((prev) => ({ ...prev, [key]: undefined }));
    },
    reset() {
      setSubmitted(false);
      setTouched({});
      setServer({});
      setEditing(null);
    },
    /** aria-* + onBlur cho control. `messageId` là id của dòng gợi ý/lỗi bên dưới (nếu có). */
    props(key: K, options: { required?: boolean; messageId?: string; hasHint?: boolean } = {}) {
      const invalid = Boolean(errors[key]);
      return {
        "aria-invalid": invalid ? (true as const) : undefined,
        "aria-required": options.required ? (true as const) : undefined,
        "aria-describedby": options.messageId && (invalid || options.hasHint) ? options.messageId : undefined,
        onFocus: () => {
          setEditing({ key, quiet: !errors[key] });
        },
        onBlur: (event: FocusEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
          const filled = event.currentTarget.value !== "";
          const mark = () => {
            setEditing((current) => current?.key === key ? null : current);
            if (filled && !touched[key]) setTouched((prev) => ({ ...prev, [key]: true }));
          };
          if (!pointerDown.current) { mark(); return; }
          // Sau pointerup trình duyệt mới phát click; setTimeout đưa việc tô lỗi ra sau click.
          window.addEventListener("pointerup", () => window.setTimeout(mark, 0), { once: true, capture: true });
        },
      };
    },
  };
}

/** Dấu bắt buộc sau nhãn: dấu * màu brand cho mắt, chữ ẩn cho trình đọc màn hình. */
export function RequiredMark() {
  const t = useT();
  return (
    <>
      <span className="fa-req" aria-hidden="true">*</span>
      <span className="fa-sr"> {t("bắt buộc")}</span>
    </>
  );
}

/**
 * Dòng dưới ô: lỗi (màu danger + icon) nếu có, ngược lại là gợi ý thường.
 * Luôn giữ cùng `id` để aria-describedby của ô trỏ đúng nội dung đang hiện.
 */
export function FieldMessage({ id, error, hint, hintClassName }: { id: string; error?: string; hint?: ReactNode; hintClassName?: string }) {
  const t = useT();
  if (error) {
    return (
      <p className="fa-field-error" id={id}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 4.6v4.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="0.95" fill="currentColor" />
        </svg>
        <span>{t.text(error)}</span>
      </p>
    );
  }
  if (hint) return <p className={hintClassName} id={id}>{hint}</p>;
  return null;
}

/**
 * Gắn vào onKeyDown của form: Enter ở một ô nhập chuyển sang ô kế tiếp như bàn phím
 * điện thoại ("Tiếp"); ở ô cuối cùng thì Enter vẫn gửi form như bình thường.
 */
export function enterMovesToNextField(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.type === "checkbox" || target.type === "radio") return;
  const fields = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select"))
    .filter((el) => !el.disabled && el.type !== "hidden" && el.tabIndex >= 0 && el.offsetParent !== null);
  const next = fields[fields.indexOf(target) + 1];
  if (!next) return;
  event.preventDefault();
  next.focus();
}
