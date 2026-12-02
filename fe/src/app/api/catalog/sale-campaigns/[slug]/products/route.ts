import { catalogUpstream, jsonError, readJson, resolveCatalogImage } from "@/lib/catalog-upstream";
import { isSaleSlug } from "@/lib/sale-campaign";

export const dynamic = "force-dynamic";

function bounded(value: string | null, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!isSaleSlug(slug)) return jsonError("Không tìm thấy chiến dịch khuyến mãi.", 404);
  const incoming = new URL(request.url).searchParams;
  const params = new URLSearchParams({
    page: String(bounded(incoming.get("page"), 0, 0, 1000)),
    size: String(bounded(incoming.get("size"), 24, 1, 60)),
  });
  const category = incoming.get("categoryId");
  if (category && /^\d{1,12}$/.test(category)) params.set("categoryId", category);
  try {
    const upstream = await catalogUpstream(`/api/v1/sale-campaigns/${slug}/products`, params);
    if (upstream.status === 404) return jsonError("Không tìm thấy chiến dịch khuyến mãi.", 404);
    const payload = (await readJson(upstream)) as { success?: boolean; result?: { content?: Array<Record<string, unknown>> } } | null;
    const page = payload?.result;
    if (!upstream.ok || !payload?.success || !page || !Array.isArray(page.content)) return jsonError("Không tải được sản phẩm khuyến mãi.", 502);
    return Response.json(
      {
        success: true,
        code: 200,
        message: "OK",
        result: { ...page, content: page.content.map((item) => ({ ...item, imageUrl: resolveCatalogImage(item.imageUrl) })) },
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
