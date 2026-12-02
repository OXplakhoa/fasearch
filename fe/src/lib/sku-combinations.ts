// Deliberate color x size SKU generation.
//
// Pure helper so it is unit-testable without a browser or backend.
// - Normalizes color/size (trim; empty becomes null).
// - Skips combinations already present in existing variants (case-insensitive).
// - Rejects duplicate combinations inside the request itself.
// - Never invents stock or barcodes; leaves them to the server/defaults.

export type SkuInput = { color: string | null; size: string | null };
export type ExistingVariant = { color: string | null; size: string | null };

function norm(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function key(color: string | null, size: string | null): string {
  return `${(color ?? "").toLowerCase()}|${(size ?? "").toLowerCase()}`;
}

export function buildSkuCombinations(
  colors: Array<string | null | undefined>,
  sizes: Array<string | null | undefined>,
  existing: ExistingVariant[],
): { combinations: SkuInput[]; skippedDuplicate: number } {
  const seen = new Set(existing.map((v) => key(norm(v.color), norm(v.size))));
  const combinations: SkuInput[] = [];
  let skippedDuplicate = 0;
  const colorList = [...new Set(colors.map(norm))];
  const sizeList = [...new Set(sizes.map(norm))];
  for (const color of colorList) {
    for (const size of sizeList) {
      if (color === null && size === null) continue;
      const k = key(color, size);
      if (seen.has(k)) {
        skippedDuplicate += 1;
        continue;
      }
      seen.add(k);
      combinations.push({ color, size });
    }
  }
  return { combinations, skippedDuplicate };
}

export type SkuBatchOutcome = { completed: SkuInput[]; uncertain: SkuInput | null; unsent: SkuInput[]; failure: unknown };

/**
 * Creates the rows one at a time and stops at the first failure.
 * A failed write may or may not have reached the server, so that row is reported as uncertain,
 * never as sent or unsent, and the rest are reported as unsent.
 */
export async function createSkuBatch(rows: SkuInput[], create: (row: SkuInput) => Promise<unknown>): Promise<SkuBatchOutcome> {
  const completed: SkuInput[] = [];
  for (let index = 0; index < rows.length; index++) {
    try {
      await create(rows[index]);
      completed.push(rows[index]);
    } catch (failure) {
      return { completed, uncertain: rows[index], unsent: rows.slice(index + 1), failure };
    }
  }
  return { completed, uncertain: null, unsent: [], failure: null };
}
