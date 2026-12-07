import { catalogUpstream, jsonError, readJson } from "@/lib/catalog-upstream";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[1-9]\d{0,17}$/.test(id)) return jsonError("Mã sản phẩm chưa hợp lệ.", 400);
  try {
    const upstream = await catalogUpstream(`/api/v1/products/${id}/size-chart`);
    const payload = await readJson(upstream);
    return Response.json(payload ?? { success: false, code: upstream.status, message: "Không có bảng size.", result: null }, { status: upstream.status || 502 });
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
