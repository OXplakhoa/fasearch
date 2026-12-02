import { catalogUpstream, jsonError, readJson, resolveCatalogImage } from "@/lib/catalog-upstream";
import { isCollectionSlug } from "@/lib/collections";

export const dynamic = "force-dynamic";

type Envelope = { success?: boolean; result?: unknown } | null;

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!isCollectionSlug(slug)) return jsonError("Không tìm thấy bộ sưu tập.", 404);
  try {
    const [detail, products] = await Promise.all([
      catalogUpstream(`/api/v1/collections/${slug}`),
      catalogUpstream(`/api/v1/collections/${slug}/products`, new URLSearchParams({ page: "0", size: "60" })),
    ]);
    const detailBody = (await readJson(detail)) as Envelope;
    const productsBody = (await readJson(products)) as Envelope;
    if (detail.status === 404 || products.status === 404) return jsonError("Không tìm thấy bộ sưu tập.", 404);
    const page = productsBody?.result as { content?: Array<Record<string, unknown>> } | undefined;
    if (!detail.ok || !products.ok || !detailBody?.success || !productsBody?.success || !Array.isArray(page?.content)) {
      return jsonError("Không tải được bộ sưu tập.", 502);
    }
    return Response.json(
      {
        success: true,
        code: 200,
        message: "OK",
        result: {
          collection: detailBody.result,
          products: page.content.map((item) => ({ ...item, imageUrl: resolveCatalogImage(item.imageUrl) })),
        },
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
