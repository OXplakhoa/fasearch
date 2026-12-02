import { useId } from "react";
import { membershipTier, type MembershipTier } from "@/lib/membership-tier";
import styles from "./membership-tier.module.css";

const metals = {
  bronze: { edge: "#743c29", shine: "#ffe0bd", mid: "#d68e61", base: "#ad6240" },
  silver: { edge: "#4b5f79", shine: "#f7fcff", mid: "#c8d6e6", base: "#8a9cb5" },
  gold: { edge: "#765324", shine: "#ffefb0", mid: "#e7b754", base: "#c68d31" },
};

function TierEmblem({ tier }: { tier: MembershipTier }) {
  const id = useId();
  const gradient = `url(#${id})`;

  if (tier === "diamond") {
    return (
      <svg className={styles.emblem} viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-tier={tier}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#f2ffff" />
            <stop offset=".48" stopColor="#a3e5ef" />
            <stop offset="1" stopColor="#777bda" />
          </linearGradient>
        </defs>
        <path d="M2 9 6.5 4.5h11L22 9 12 21Z" fill={gradient} stroke="#45499a" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M6.5 4.5 8.5 9 12 21 2 9Z" fill="#83c6ef" />
        <path d="m17.5 4.5-2 4.5L12 21 22 9Z" fill="#868ae1" />
        <path d="m6.5 4.5 2 4.5h7l2-4.5M2 9h20M8.5 9 12 21l3.5-12" fill="none" stroke="#45499a" strokeWidth="0.9" strokeLinejoin="round" />
      </svg>
    );
  }

  const metal = metals[tier];
  return (
    <svg className={styles.emblem} viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-tier={tier}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={metal.shine} />
          <stop offset=".48" stopColor={metal.mid} />
          <stop offset=".58" stopColor={metal.shine} />
          <stop offset="1" stopColor={metal.base} />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10" fill={gradient} stroke={metal.edge} strokeWidth="1.25" />
      <circle cx="12" cy="12" r="7.35" fill="none" stroke={metal.edge} strokeWidth="0.85" />
      <path d="M5.2 10a7.15 7.15 0 0 1 4.5-4.75" fill="none" stroke={metal.shine} strokeWidth="1.15" strokeLinecap="round" />
      {tier === "bronze" && <path d="m12 7.9 3.6 4.1-3.6 4.1L8.4 12Z" fill={metal.edge} />}
      {tier === "silver" && <path d="m7.7 10.3 4.3 3 4.3-3m-7.6 3.5 3.3 2.3 3.3-2.3" fill="none" stroke={metal.edge} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />}
      {tier === "gold" && <path d="m12 7.3 1.4 3.05 3.35.4-2.48 2.27.65 3.35L12 14.7l-2.92 1.67.65-3.35-2.48-2.27 3.35-.4Z" fill={metal.edge} />}
    </svg>
  );
}

export function MembershipTierLabel({ name, className }: { name: string; className?: string }) {
  const tier = membershipTier(name);
  if (!tier) return <span className={className}>{name}</span>;

  return (
    <span className={className ? `${styles.label} ${className}` : styles.label}>
      <TierEmblem tier={tier} />
      {name}
    </span>
  );
}
