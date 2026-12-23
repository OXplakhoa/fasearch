const FALLBACK = "/";
const TARGETS = new Set(["/", "/tai-khoan", "/tai-khoan/yeu-cau-tim-hang", "/gio-hang", "/thanh-toan", "/don-hang", "/quan-tri", "/quan-tri/yeu-cau-tim-hang", "/quan-tri/he-thong", "/quan-tri/khuyen-mai", "/quan-tri/don-hang", "/quan-tri/san-pham", "/quan-tri/danh-muc", "/quan-tri/ton-kho", "/quan-tri/phieu-nhap", "/quan-tri/phieu-nhap/moi", "/quan-tri/phieu-xuat", "/quan-tri/kiem-ke", "/quan-tri/kiem-ke/moi", "/tim-kiem-ai", "/san-pham", "/quan-tri/khach-hang", "/quan-tri/khach-hang/moi", "/quan-tri/nhan-vien", "/quan-tri/nhan-vien/moi", "/quan-tri/tai-khoan-noi-bo",
  "/tai-khoan/thong-tin", "/tai-khoan/dia-chi", "/tai-khoan/bao-mat", "/tai-khoan/diem-thuong", "/yeu-thich", "/lich-su-ai",
  "/thanh-toan/ket-qua", "/catalog", "/nam", "/nu", "/bo-suu-tap", "/bo-suu-tap/thuong-hieu", "/sale", "/uu-dai", "/tap-chi", "/about", "/hang-moi", "/black-friday", "/voucher",
  "/catalog-study", "/cta-study"]);

const CATALOG_FILTERS = new Set(["brand", "categoryId", "keyword", "minPrice", "maxPrice", "sort", "page"]);
const RETURN_QUERY_KEYS = new Map([
  ["/", new Set(["sourcing"])],
  ["/thanh-toan", new Set(["voucher", "mua-ngay"])],
  ["/thanh-toan/ket-qua", new Set(["orderId", "attemptId", "cancelled", "purpose", "requestId", "quoteId"])],
  ["/tim-kiem-ai", new Set(["q", "anh", "handoff", "preview", "sourcing"])],
  ["/tap-chi", new Set(["category"])],
  ["/san-pham", CATALOG_FILTERS],
  ["/catalog", CATALOG_FILTERS],
  ["/bo-suu-tap", CATALOG_FILTERS],
  ["/bo-suu-tap/thuong-hieu", CATALOG_FILTERS],
  ["/nam", CATALOG_FILTERS],
  ["/nu", CATALOG_FILTERS],
  ["/hang-moi", CATALOG_FILTERS],
  ["/catalog-study", new Set(["direction"])],
]);

function hasControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function safeCustomerAuthReturn(raw: string | string[] | null | undefined): string {
  if (typeof raw !== "string" || !raw || raw.length > 4096) return FALLBACK;
  if (raw.includes("\\") || hasControlChar(raw)) return FALLBACK;

  // Match the raw path before URL parsing can normalize encoded or dot segments.
  const path = raw.split(/[?#]/, 1)[0];
  const ownedOrder = /^\/don-hang\/[1-9]\d*$/.test(path);
  const ownedSourcing = /^\/tai-khoan\/yeu-cau-tim-hang\/[1-9]\d*$/.test(path);
  const adminOrder = /^\/quan-tri\/don-hang\/[1-9]\d*$/.test(path);
  const adminSourcing = /^\/quan-tri\/yeu-cau-tim-hang\/[1-9]\d*$/.test(path);
  const adminCatalog = /^\/quan-tri\/san-pham\/(new|[1-9]\d*)(\/sua)?$/.test(path);
  const adminStock = /^\/quan-tri\/ton-kho\/[1-9]\d*$/.test(path);
  const adminImport = /^\/quan-tri\/phieu-nhap\/[1-9]\d*$/.test(path);
  const adminExport = /^\/quan-tri\/phieu-xuat\/[1-9]\d*$/.test(path);
  const adminStocktake = /^\/quan-tri\/kiem-ke\/[1-9]\d*$/.test(path);
  const adminCustomer = /^\/quan-tri\/khach-hang\/[1-9]\d*$/.test(path);
  const adminEmployee = /^\/quan-tri\/nhan-vien\/[1-9]\d*$/.test(path);
  const customerProduct = /^\/(san-pham|catalog)\/[1-9]\d*$/.test(path);
  const editorialPage = /^\/(bo-suu-tap|tap-chi)\/[a-z0-9-]+$/.test(path);
  if (!TARGETS.has(path) && !ownedOrder && !ownedSourcing && !adminOrder && !adminSourcing && !adminCatalog && !adminStock && !adminImport && !adminExport && !adminStocktake && !adminCustomer && !adminEmployee && !customerProduct && !editorialPage) {
    return FALLBACK;
  }

  const url = new URL(raw, "https://fasearch.invalid");
  if (url.search) {
    const allowedKeys = RETURN_QUERY_KEYS.get(path) ?? (customerProduct ? new Set(["sourcing"]) : undefined);
    // Keep the raw encoding of the surviving pairs; drop only unknown keys.
    const kept = allowedKeys
      ? url.search.slice(1).split("&").filter((pair) => {
          if (!pair) return false;
          let key = pair.split("=", 1)[0];
          try { key = decodeURIComponent(key.replace(/\+/g, " ")); } catch { return false; }
          return allowedKeys.has(key);
        })
      : [];
    return url.pathname + (kept.length ? `?${kept.join("&")}` : "") + url.hash;
  }
  return url.pathname + url.hash;
}


export type CustomerAuthPage = "/dang-nhap" | "/dang-ky";

export function currentCustomerAuthReturn(): string {
  const { pathname, search, hash } = window.location;
  return pathname + search + hash;
}

export function customerAuthHref(returnTo: string, page: CustomerAuthPage = "/dang-nhap"): string {
  return `${page}?next=${encodeURIComponent(safeCustomerAuthReturn(returnTo))}`;
}

export function currentCustomerLoginHref(): string {
  return customerAuthHref(currentCustomerAuthReturn());
}
