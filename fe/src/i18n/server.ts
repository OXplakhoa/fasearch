import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { LANGUAGE_COOKIE, normalizeLanguage, routeLanguage } from "./config";
import { createTranslator } from "./translate";

export const getLanguage = cache(async () => normalizeLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value));

export const getT = cache(async () => {
  const [language, requestHeaders] = await Promise.all([getLanguage(), headers()]);
  return createTranslator(routeLanguage(language, requestHeaders.get("x-fasearch-route")));
});
