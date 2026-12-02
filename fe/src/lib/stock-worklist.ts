export const STOCK_STATUSES = ["OUT_OF_STOCK", "LOW_STOCK", "HEALTHY", "ATTENTION"] as const;
export const STOCK_SORTS = ["AVAILABLE_ASC", "AVAILABLE_DESC"] as const;

export type StockStatus = (typeof STOCK_STATUSES)[number];
export type StockSort = (typeof STOCK_SORTS)[number];

export function stockStatus(value: string | null | undefined): StockStatus | undefined {
  return STOCK_STATUSES.find((status) => status === value);
}

export function stockSort(value: string | null | undefined): StockSort | undefined {
  return STOCK_SORTS.find((sort) => sort === value);
}
