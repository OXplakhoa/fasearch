"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";
import { routeLanguage, storefrontRoute, type Language } from "./config";
import { createTranslator, type Translator } from "./translate";

const LanguageContext = createContext<Translator>(createTranslator("vi"));
export function LanguageProvider({ language, children }: { language: Language; children: React.ReactNode }) {
  const pathname = usePathname();
  const lang = routeLanguage(language, storefrontRoute(pathname ?? ""));
  const t = useMemo(() => createTranslator(lang), [lang]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <LanguageContext.Provider value={t}>{children}</LanguageContext.Provider>;
}
export function useT(): Translator { return useContext(LanguageContext); }
