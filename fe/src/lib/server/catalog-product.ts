import "server-only";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, normalizeLanguage } from "@/i18n/config";
import { catalogUpstream, jsonError, readJson, resolveCatalogImage } from "@/lib/catalog-upstream";

export async function fetchCatalogProductResponse(id: string) {
  if (!/^\d+$/.test(id) || Number(id) <= 0) return jsonError("Mã sản phẩm chưa hợp lệ.", 400);
  try {
    const language = normalizeLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
    const upstream = await catalogUpstream(`/api/v1/products/${id}`, language === "vi" ? undefined : new URLSearchParams({ lang: language }));
    const payload = (await readJson(upstream)) as {
      success?: boolean;
      message?: string;
      result?: Record<string, unknown>;
    } | null;
    if (!upstream.ok || !payload?.success || !payload.result) {
      return Response.json(
        payload ?? { success: false, code: upstream.status, message: "Không tìm thấy sản phẩm.", result: null },
        { status: upstream.status || 502 },
      );
    }
    return Response.json(
      { ...payload, result: { ...payload.result, imageUrl: resolveCatalogImage(payload.result.imageUrl) } },
      { status: upstream.status },
    );
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
