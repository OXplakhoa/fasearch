import { parseLanguageCookie } from "@/i18n/config";
import { catalogUpstream, jsonError, readJson } from "@/lib/catalog-upstream";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = new URLSearchParams();
  const categoryId = url.searchParams.get("categoryId") ?? "";
  if (categoryId) {
    if (!/^[1-9]\d{0,17}$/.test(categoryId)) return jsonError("Danh mục chưa hợp lệ.", 400);
    params.set("categoryId", categoryId);
  }
  const brand = (url.searchParams.get("brand") ?? "").trim();
  if (brand) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(brand) || brand.length > 64) return jsonError("Thương hiệu chưa hợp lệ.", 400);
    params.set("brand", brand);
  }
  const keyword = (url.searchParams.get("keyword") ?? "").trim();
  if ([...keyword].length > 200) return jsonError("Từ khóa tối đa 200 ký tự.", 400);
  if (keyword) params.set("keyword", keyword);
  params.set("lang", parseLanguageCookie(request.headers.get("cookie") ?? ""));
  try {
    const upstream = await catalogUpstream("/api/v1/products/attribute-facets", params);
    const payload = await readJson(upstream);
    return Response.json(payload ?? { success: false, code: upstream.status, message: "Không tải được bộ lọc.", result: null }, { status: upstream.status || 502 });
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
