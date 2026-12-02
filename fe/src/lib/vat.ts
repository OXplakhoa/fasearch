/** Retail prices already include 10% VAT. Mirrors the BE `VatMath.includedIn`: gross - round(gross / 1.1). */
export function vatIncluded(gross: number): number {
  if (!Number.isFinite(gross) || gross <= 0) return 0;
  const net = Math.round((gross * 10) / 11);
  return Math.round(gross) - net;
}
