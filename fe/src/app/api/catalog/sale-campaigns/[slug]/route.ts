import { catalogUpstream, jsonError, readJson } from "@/lib/catalog-upstream";
import { isSaleSlug } from "@/lib/sale-campaign";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!isSaleSlug(slug)) return jsonError("Không tìm thấy chiến dịch khuyến mãi.", 404);
  try {
    const upstream = await catalogUpstream(`/api/v1/sale-campaigns/${slug}`);
    if (upstream.status === 404) return jsonError("Không tìm thấy chiến dịch khuyến mãi.", 404);
    const payload = (await readJson(upstream)) as { success?: boolean; result?: unknown } | null;
    if (!upstream.ok || !payload?.success || !payload.result) return jsonError("Không tải được chiến dịch khuyến mãi.", 502);
    return Response.json({ success: true, code: 200, message: "OK", result: payload.result }, { headers: { "cache-control": "no-store" } });
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
