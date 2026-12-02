function positiveMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value < 1e17
    && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
}

export function policyBody(body: Record<string, unknown>, create: boolean): Record<string, unknown> | null {
  const { earnCurrencyPerPoint, redeemCurrencyPerPoint, status, version } = body;
  if (!positiveMoney(earnCurrencyPerPoint) || !positiveMoney(redeemCurrencyPerPoint)) return null;
  if (status !== undefined && status !== "ENABLED" && status !== "DISABLED") return null;
  if (!create && (!Number.isSafeInteger(version) || (version as number) < 1)) return null;
  return {
    earnCurrencyPerPoint,
    redeemCurrencyPerPoint,
    status: status ?? "DISABLED",
    ...(!create ? { version } : {}),
  };
}

function nonnegativeDecimal(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1e17
    && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
}

export function tierBody(body: Record<string, unknown>): Record<string, unknown> | null {
  // Tiers legitimately start at version 0 when unconfigured (minimumCumulativePaidSales null).
  if (!Number.isSafeInteger(body.version) || (body.version as number) < 0) return null;
  const { minimumCumulativePaidSales, discountPercent, freeShippingThreshold } = body;
  if (!nonnegativeDecimal(minimumCumulativePaidSales)) return null;
  if (discountPercent !== undefined && (!nonnegativeDecimal(discountPercent) || discountPercent > 100)) return null;
  if (freeShippingThreshold != null && !nonnegativeDecimal(freeShippingThreshold)) return null;
  return {
    version: body.version, minimumCumulativePaidSales,
    ...(discountPercent !== undefined ? { discountPercent } : {}),
    ...(freeShippingThreshold !== undefined ? { freeShippingThreshold } : {}),
  };
}

export function positiveId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}
