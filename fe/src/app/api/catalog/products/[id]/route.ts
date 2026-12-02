import { fetchCatalogProductResponse } from "@/lib/server/catalog-product";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return fetchCatalogProductResponse(id);
}
