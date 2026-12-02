"use client";

import "./email-domains.css";

const DOMAINS = ["gmail.com", "yahoo.com", "outlook.com"] as const;

/** Gợi ý đuôi email phổ biến khi người dùng mới gõ phần tên; chạm để điền đủ địa chỉ. */
export function EmailDomains({ value, onPick }: { value: string; onPick: (email: string) => void }) {
  const text = value.trim();
  const at = text.indexOf("@");
  const local = at < 0 ? text : text.slice(0, at);
  const typed = at < 0 ? "" : text.slice(at + 1).toLowerCase();
  if (!local || /\s/.test(local) || text.indexOf("@", at + 1) >= 0) return null;
  const options = DOMAINS.filter((domain) => domain.startsWith(typed) && domain !== typed);
  if (!options.length) return null;
  return (
    <div className="fa-email-domains">
      {options.map((domain) => (
        <button key={domain} type="button" tabIndex={-1} onPointerDown={(event) => event.preventDefault()} onClick={() => onPick(`${local}@${domain}`)}>
          @{domain}
        </button>
      ))}
    </div>
  );
}
