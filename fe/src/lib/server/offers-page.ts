import "server-only";

import { catalogUpstream, readJson, resolveCatalogImage } from "@/lib/catalog-upstream";
import { normalizeCatalogProduct } from "@/lib/customer-catalog";
import { normalizeOffers } from "@/lib/offers";
import { blackFridayCampaigns, normalizeSaleCampaign, selectBlackFriday } from "@/lib/sale-campaign";

async function getResult(path: string, params?: URLSearchParams): Promise<unknown> {
  const response = await catalogUpstream(path, params);
  const body = await readJson(response);
  if (!response.ok || !body || typeof body !== "object" || !("success" in body) || body.success !== true || !("result" in body)) {
    throw new Error("Catalog request failed");
  }
  return body.result;
}

async function getFeaturedSale() {
  const sentAt = Date.now();
  const raw = await getResult("/api/v1/sale-campaigns");
  if (!Array.isArray(raw)) throw new Error("Invalid sale campaigns");
  const campaigns = blackFridayCampaigns(raw.map((row) => normalizeSaleCampaign(row, sentAt)));
  const current = selectBlackFriday(campaigns);
  if (!current) return { campaigns, featured: null };
  const page = await getResult(`/api/v1/sale-campaigns/${current.slug}/products`, new URLSearchParams({ page: "0", size: "12" }));
  if (!page || typeof page !== "object" || !("content" in page) || !Array.isArray(page.content)) throw new Error("Invalid sale products");
  const products = page.content
    .map((item) => normalizeCatalogProduct({ ...item, imageUrl: resolveCatalogImage(item.imageUrl) }))
    .filter((product) => product.sale && !product.sale.soldOut && product.imageUrl);
  return { campaigns, featured: { slug: current.slug, endsAt: current.endsAt, products } };
}

export async function loadOffersPage() {
  const [sale, offers] = await Promise.all([
    getFeaturedSale().catch(() => null),
    getResult("/api/v1/promotions")
      .then((raw) => {
        if (!Array.isArray(raw)) throw new Error("Invalid public offers");
        return normalizeOffers(raw).offers;
      })
      .catch(() => null),
  ]);
  return { sale, offers };
}
