import "server-only";

import { catalogUpstream, readJson } from "@/lib/catalog-upstream";
import { normalizeCatalogBrands } from "@/lib/customer-catalog";
import { blackFridayCampaigns, normalizeSaleCampaign, saleStatusAt } from "@/lib/sale-campaign";

async function loadPublicList(path: "/api/v1/brands" | "/api/v1/sale-campaigns"): Promise<unknown[]> {
  const response = await catalogUpstream(path, undefined, 800);
  const body = await readJson(response);
  if (!response.ok || !body || typeof body !== "object" || !("success" in body) || body.success !== true || !("result" in body) || !Array.isArray(body.result)) {
    throw new Error("Invalid public catalog response");
  }
  return body.result;
}

export async function loadHeaderSaleCampaigns() {
  // This public read seeds the first paint. Keep it bounded so an unavailable
  // campaign endpoint cannot hold up the storefront.
  const sentAt = Date.now();
  const rows = await loadPublicList("/api/v1/sale-campaigns");
  const checkedAt = Date.now();
  const campaigns = blackFridayCampaigns(rows.map((row) => normalizeSaleCampaign(row, sentAt)))
    .map((campaign) => ({ ...campaign, status: saleStatusAt(campaign, checkedAt) }));
  return { campaigns, checkedAt };
}

export async function loadListingBrands() {
  return normalizeCatalogBrands(await loadPublicList("/api/v1/brands"));
}
