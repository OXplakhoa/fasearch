"use client";

import { useEffect, useMemo, useState } from "react";
import type { CatalogProduct } from "@/lib/customer-catalog";
import { blackFridayCampaigns, fetchSaleProducts, getCurrentSaleCampaigns, saleStatusAt, selectBlackFriday, type SaleCampaign } from "@/lib/sale-campaign";

import { useSaleBoundaries } from "./use-sale-boundaries";

const CAMPAIGNS_PENDING = () => undefined;
const NO_PRODUCTS: CatalogProduct[] = [];

function boundariesFor(campaign: SaleCampaign): number[] {
  return [Date.parse(campaign.startsAt) - campaign.clockOffsetMs, Date.parse(campaign.endsAt) - campaign.clockOffsetMs];
}

export function useSaleCampaignStatus(campaign: SaleCampaign | null) {
  const boundaries = useMemo(() => campaign ? boundariesFor(campaign) : [], [campaign]);
  return useSaleBoundaries(
    boundaries,
    () => campaign ? saleStatusAt(campaign) : null,
    () => campaign?.status ?? null,
  );
}

export function useLiveBlackFriday(
  initial: SaleCampaign[] | null = null,
  { enabled = true, refreshMs = 0 }: { enabled?: boolean; refreshMs?: number } = {},
): SaleCampaign | null | undefined {
  const [campaigns, setCampaigns] = useState(initial);
  const [initialCampaign] = useState(() => initial?.find((row) => row.status === "LIVE") ?? (initial ? null : undefined));
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    const load = () => {
      void getCurrentSaleCampaigns().then((rows) => {
        if (mounted) setCampaigns(blackFridayCampaigns(rows));
      }).catch(() => {
        if (mounted) setCampaigns((previous) => previous ?? []);
      });
    };
    const onVisible = () => { if (!document.hidden) load(); };
    if (!initial) load();
    const refreshTimer = refreshMs ? window.setInterval(onVisible, refreshMs) : undefined;
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted = false;
      window.clearInterval(refreshTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, initial, refreshMs]);
  const boundaries = useMemo(() => campaigns?.flatMap(boundariesFor) ?? [], [campaigns]);
  return useSaleBoundaries(boundaries, () => campaigns ? selectBlackFriday(campaigns) : undefined, initial === null ? CAMPAIGNS_PENDING : () => initialCampaign);
}

type FeaturedProducts = { slug: string; endsAt: string; products: CatalogProduct[] };

export function useBlackFridayProducts(campaign: SaleCampaign | null | undefined, initial: FeaturedProducts | null = null): CatalogProduct[] | null {
  const slug = campaign?.slug;
  const endsAt = campaign?.endsAt;
  const [result, setResult] = useState(initial);
  useEffect(() => {
    if (!slug || !endsAt || (slug === initial?.slug && endsAt === initial.endsAt)) return;
    const controller = new AbortController();
    void fetchSaleProducts(slug, { page: 0, size: 12 }, controller.signal).then(({ items }) => {
      if (!controller.signal.aborted) {
        setResult({ slug, endsAt, products: items.filter((p) => p.sale && !p.sale.soldOut && p.imageUrl) });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ slug, endsAt, products: NO_PRODUCTS });
    });
    return () => controller.abort();
  }, [slug, endsAt, initial]);
  if (!campaign) return NO_PRODUCTS;
  return result && result.slug === slug && result.endsAt === endsAt ? result.products : null;
}
