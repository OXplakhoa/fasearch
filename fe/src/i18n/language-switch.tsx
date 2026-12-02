"use client";

import {
  useCallback,
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { useT } from "./provider";
import { LANGUAGES, writeLanguageCookie, type Language } from "./config";
import {
  initialLanguageMenuIndex,
  LANGUAGE_NAMES,
  languageMenuKeyIntent,
  LANGUAGE_OPTIONS,
  nextLanguageMenuIndex,
} from "./language-menu";
import "./language-switch.css";

export type LanguageSwitchVariant = "menu" | "segmented";

function LanguageChevron() {
  return (
    <svg
      className="faLangChev"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

function LanguageCheck() {
  return (
    <svg
      className="faLangCheck"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
    </svg>
  );
}

export function LanguageSwitch({
  variant = "menu",
  open: controlledOpen,
  onOpenChange,
}: {
  variant?: LanguageSwitchVariant;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic<Language, Language>(t.lang, (_, next) => next);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);

  const open = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusRef = useRef<number | null>(null);

  const triggerId = useId();
  const menuId = useId();

  const select = (language: Language) => {
    if (pending || language === shown) return;
    writeLanguageCookie(language, document);
    startTransition(() => {
      setShown(language);
      router.refresh();
    });
  };

  useEffect(() => {
    if (!open || pendingFocusRef.current === null) return;
    const idx = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const frame = window.requestAnimationFrame(() => {
      itemRefs.current[idx]?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !containerRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      const activeEl = document.activeElement;
      const focusInside = Boolean(activeEl && containerRef.current?.contains(activeEl));
      setOpen(false);
      if (focusInside) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  if (variant === "segmented") {
    // Keep the buttons focusable while refreshing to preserve keyboard focus.
    return (
      <div className="faLanguage" data-language={shown} role="group" aria-label={t("Ngôn ngữ")} aria-busy={pending}>
        <span className="faLanguagePill" aria-hidden="true" />
        {LANGUAGES.map((language) => (
          <button
            key={language}
            type="button"
            lang={language}
            aria-label={LANGUAGE_NAMES[language]}
            aria-pressed={shown === language}
            aria-disabled={pending || undefined}
            onClick={() => select(language)}
          >
            {language.toUpperCase()}
          </button>
        ))}
      </div>
    );
  }

  const triggerLabel = `${t("Ngôn ngữ")}: ${LANGUAGE_NAMES[shown]}`;

  return (
    <div className="faLangMenu" ref={containerRef} data-language={shown}>
      <button
        type="button"
        id={triggerId}
        ref={triggerRef}
        className="faLangTrigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        title={LANGUAGE_NAMES[shown]}
        aria-busy={pending || undefined}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          pendingFocusRef.current = initialLanguageMenuIndex("current", shown);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const idx = initialLanguageMenuIndex(event.key, shown);
            if (open) {
              itemRefs.current[idx]?.focus({ preventScroll: true });
            } else {
              pendingFocusRef.current = idx;
              setOpen(true);
            }
          } else if (open && languageMenuKeyIntent(event.key) === "close") {
            setOpen(false);
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <span className="faLangCode">{shown.toUpperCase()}</span>
        <LanguageChevron />
      </button>

      {open ? (
        <div
          id={menuId}
          className="faLangPop"
          role="menu"
          aria-labelledby={triggerId}
          aria-busy={pending || undefined}
        >
          {LANGUAGE_OPTIONS.map((option, idx) => {
            const checked = shown === option.code;
            return (
              <button
                key={option.code}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitemradio"
                lang={option.code}
                tabIndex={-1}
                className="faLangOpt"
                aria-checked={checked}
                aria-disabled={pending || undefined}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus({ preventScroll: true });
                  select(option.code);
                }}
                onKeyDown={(event) => {
                  const intent = languageMenuKeyIntent(event.key);
                  if (intent === "close-focus") {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                    triggerRef.current?.focus({ preventScroll: true });
                    return;
                  }
                  if (intent === "close") {
                    setOpen(false);
                    return;
                  }
                  const nextIdx = nextLanguageMenuIndex(idx, event.key);
                  if (intent === "move" && nextIdx !== null) {
                    event.preventDefault();
                    itemRefs.current[nextIdx]?.focus({ preventScroll: true });
                  }
                }}
              >
                <span className="faLangOptCode" aria-hidden="true">
                  {option.shortLabel}
                </span>
                <span className="faLangOptName">{option.nativeLabel}</span>
                {checked ? <LanguageCheck /> : <span className="faLangCheck" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
