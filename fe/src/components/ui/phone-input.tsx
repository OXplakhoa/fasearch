"use client";

import type { ComponentPropsWithoutRef } from "react";
import { PHONE_INPUT_LIMITS, nationalPhoneDigits, sanitizePhoneInput, type PhoneInputFormat } from "@/lib/phone-vn";
import "./phone-input.css";

type PhoneInputProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "maxLength" | "value" | "onChange" | "onPaste"> & {
  value: string;
  onValueChange: (value: string) => void;
  format?: PhoneInputFormat;
  /** Hiện sẵn +84; người dùng chỉ gõ phần số còn lại. Giá trị trả ra vẫn là 0xxxxxxxxx. */
  countryCode?: boolean;
};

export function PhoneInput({ value, onValueChange, format = "vn", countryCode = false, ...props }: PhoneInputProps) {
  if (countryCode) {
    const shown = nationalPhoneDigits(value);
    const update = (raw: string) => {
      const digits = nationalPhoneDigits(raw);
      const next = digits ? `0${digits}` : "";
      if (next !== value) onValueChange(next);
    };
    return (
      <span className="fa-phone">
        <span className="fa-phone-cc" aria-hidden="true">+84</span>
        <input
          {...props}
          type="tel"
          inputMode="tel"
          value={shown}
          onChange={(event) => update(event.currentTarget.value)}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text");
            if (!pasted) return;
            event.preventDefault();
            const { selectionStart, selectionEnd } = event.currentTarget;
            update(shown.slice(0, selectionStart ?? shown.length) + pasted + shown.slice(selectionEnd ?? shown.length));
          }}
        />
      </span>
    );
  }

  function update(raw: string) {
    const next = sanitizePhoneInput(raw, format);
    if (next !== value) onValueChange(next);
  }

  return (
    <input
      {...props}
      type="tel"
      maxLength={PHONE_INPUT_LIMITS[format]}
      value={value}
      onChange={(event) => update(event.currentTarget.value)}
      onPaste={(event) => {
        const pasted = event.clipboardData.getData("text");
        if (!pasted) return;
        event.preventDefault();
        // Filter the full clipboard text before the browser applies maxLength.
        const { selectionStart, selectionEnd } = event.currentTarget;
        update(value.slice(0, selectionStart ?? value.length) + pasted + value.slice(selectionEnd ?? value.length));
      }}
    />
  );
}
