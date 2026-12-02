"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { SaleCampaign } from "@/lib/sale-campaign";
import { useLiveBlackFriday } from "./use-black-friday";

const StorefrontSale = createContext<SaleCampaign | null | undefined>(undefined);
type SaleSeed = { campaigns: SaleCampaign[]; checkedAt: number };

export function StorefrontSaleProvider({ seed, children }: { seed: SaleSeed | null; children: ReactNode }) {
  const pathname = usePathname();
  const enabled = !/^\/(quan-tri|kenh-ban)(\/|$)/.test(pathname);
  const [initial] = useState(() => {
    if (!seed || typeof window === "undefined") return seed?.campaigns ?? null;
    // The serialized offset is relative to the Next server clock. Rebase it
    // before hydration so a skewed device clock cannot drop a live indicator.
    const navigation = performance.getEntriesByType("navigation").find((entry) => entry instanceof PerformanceNavigationTiming);
    const elapsed = navigation?.responseStart ? performance.now() - navigation.responseStart : 0;
    const offset = seed.checkedAt + elapsed - Date.now();
    return seed.campaigns.map((campaign) => ({ ...campaign, clockOffsetMs: campaign.clockOffsetMs + offset }));
  });
  const campaign = useLiveBlackFriday(initial, { enabled, refreshMs: 60_000 });
  return <StorefrontSale.Provider value={campaign}>{children}</StorefrontSale.Provider>;
}

export function useStorefrontSale() {
  return useContext(StorefrontSale);
}
