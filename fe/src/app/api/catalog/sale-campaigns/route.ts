import { catalogUpstream, jsonError, readJson } from "@/lib/catalog-upstream";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const upstream = await catalogUpstream("/api/v1/sale-campaigns");
    const payload = (await readJson(upstream)) as { success?: boolean; result?: unknown } | null;
    if (!upstream.ok || !payload?.success || !Array.isArray(payload.result)) {
      return jsonError("Không tải được chiến dịch khuyến mãi.", upstream.status || 502);
    }
    return Response.json({ success: true, code: 200, message: "OK", result: payload.result }, { headers: { "cache-control": "no-store" } });
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
