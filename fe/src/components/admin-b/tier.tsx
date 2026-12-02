"use client";

import { MembershipTierLabel } from "@/components/ui/membership-tier";
import { membershipTier, type MembershipTier } from "@/lib/membership-tier";
import type { Tone } from "./status-badge";

const tones: Record<MembershipTier, Tone> = {
  bronze: "orange",
  silver: "gray",
  gold: "amber",
  diamond: "cyan",
};

/** Tier colour by name (presentation only). Unknown names fall back to violet. */
export function tierTone(name: string | null | undefined): Tone {
  const tier = membershipTier(name);
  if (tier) return tones[tier];
  return /mới|moi|new/i.test(name ?? "") ? "orange" : "violet";
}

export function TierBadge({ name }: { name: string | null | undefined }) {
  if (!name) return <span className="empty-value">Chưa có hạng</span>;
  return <MembershipTierLabel name={name} className={`badge t-${tierTone(name)}`} />;
}
