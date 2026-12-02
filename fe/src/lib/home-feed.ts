// Home storefront feed: curated REAL catalog ids + pure helpers shared by the
// `/api/catalog/home` aggregator and the Home client. No fixtures: every product
// shown on Home is a published catalog row fetched at runtime; ids below are only
// a hand-picked selection (checked ACTIVE + PUBLISHED on 2026-11-25) and any id
// that is no longer active is dropped, never replaced with invented data.
import { normalizeCollection, type Collection } from "./collections.ts";
import heroLooksData from "../components/home/hero-looks.json" with { type: "json" };

export type HomeFeedProduct = {
  id: number;
  name: string;
  nameEn?: string | null;
  price: number;
  imageUrl: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryNameEn: string | null;
  brandName: string | null;
  sale?: { salePrice: number; percent: number; endsAt: string };
};

export type HomeFeedCategory = {
  id: number;
  name: string;
  categoryNameEn: string | null;
  productCount: number | null;
  /** Representative real product photo for the tile (null = no photo found). */
  imageUrl: string | null;
};

export type MaterialShowcaseId = "knitwear" | "fleece" | "leather";
export type HeroSlideId = "photo" | "welcome" | "new" | "season";

export type HomeFeed = {
  categories: HomeFeedCategory[];
  newArrivals: HomeFeedProduct[];
  picks: HomeFeedProduct[];
  demo: { main: HomeFeedProduct | null; suggestions: HomeFeedProduct[] };
  photos: HomeFeedProduct[];
  showcases: Record<MaterialShowcaseId, HomeFeedProduct[]>;
  heroLooks: Record<HeroSlideId, HomeFeedProduct[]>;
  collections: Collection[];
  total: number | null;
};

/**
 * Editorial material showcases on Home: curated ACTIVE + PUBLISHED product ids
 * paired with verified catalog keyword routes (each returns >= 17 real matches).
 */
export const HOME_MATERIAL_SHOWCASES: ReadonlyArray<{
  id: MaterialShowcaseId;
  keyword: string;
  href: string;
  productIds: readonly number[];
}> = [
  {
    id: "knitwear",
    keyword: "dệt kim",
    href: "/san-pham?keyword=d%E1%BB%87t%20kim",
    productIds: [2608, 197, 2479, 2618],
  },
  {
    id: "fleece",
    keyword: "fleece",
    href: "/san-pham?keyword=fleece",
    productIds: [2274, 2194, 2195, 2205],
  },
  {
    id: "leather",
    keyword: "leather",
    href: "/san-pham?keyword=leather",
    productIds: [2278, 538, 3096, 4144],
  },
];

export const HOME_MATERIAL_SHOWCASE_IDS: readonly number[] = HOME_MATERIAL_SHOWCASES.flatMap((s) => s.productIds);

/** Nearest ACTIVE + PUBLISHED + in-stock products found by AI image search (`hero-looks.json`). */
export const HOME_HERO_LOOKS: Readonly<Record<HeroSlideId, readonly number[]>> = {
  photo: heroLooksData.slides.photo.items.map((item) => item.productId),
  welcome: heroLooksData.slides.welcome.items.map((item) => item.productId),
  new: heroLooksData.slides.new.items.map((item) => item.productId),
  season: heroLooksData.slides.season.items.map((item) => item.productId),
};

export const HOME_HERO_LOOK_IDS: readonly number[] = [...new Set(Object.values(HOME_HERO_LOOKS).flat())];

export const HOME_HERO_LOOK_SNAPSHOT: Record<HeroSlideId, HomeFeedProduct[]> = {
  photo: [
    {
      id: 798, name: "DUST DENIM JACKET - WASHED BLACK", price: 760000,
      imageUrl: "/api/catalog/product-images/4184bd68-16e1-5dc1-a895-99991bbdf098.jpg",
      categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "NOWSAIGON",
    },
    {
      id: 2610, name: "Quần Jeans Nữ Mitsu RR26QJ05", price: 630000,
      imageUrl: "/api/catalog/product-images/60ed5e08-3977-5931-8c5b-31e4f0ef2a33.png",
      categoryId: 73, categoryName: "Quần", categoryNameEn: "Pants", brandName: "Rubies",
    },
    {
      id: 4260, name: "Phụ Kiện DND4DES Multi-Strap Faux Fur Belt", price: 670000,
      imageUrl: "/api/catalog/product-images/8fb1e797-65f0-590f-b7f2-ca64372ff33d.jpg",
      categoryId: 103, categoryName: "Phụ kiện", categoryNameEn: "Accessories", brandName: "DND4DES",
    },
  ],
  welcome: [
    {
      id: 941, name: "Áo Kiểu Nữ Evy Top RR26AK98", price: 480000,
      imageUrl: "/api/catalog/product-images/2b45ee80-a532-58cc-8721-243bc12a2932.png",
      categoryId: 12, categoryName: "Áo kiểu", categoryNameEn: "Blouses", brandName: "Rubies",
    },
    {
      id: 939, name: "Váy Quần Maie Skort RR26VQ18", price: 400000,
      imageUrl: "/api/catalog/product-images/7225f44a-aea5-5ea9-875e-8cb3dfd0dd9b.png",
      categoryId: 92, categoryName: "Váy", categoryNameEn: "Dresses", brandName: "Rubies",
    },
    {
      id: 2042, name: "BASIC VINTAGE LOGO HOBO BAG", price: 2490000,
      imageUrl: "/api/catalog/product-images/124caee0-e905-5135-a385-ec4e76e33779.jpg",
      categoryId: 105, categoryName: "Túi & Balo", categoryNameEn: "Bags & Backpacks", brandName: "MLB",
    },
  ],
  new: [
    {
      id: 2577, name: "Áo Dệt Kim Avon Top RR26DK26", price: 380000,
      imageUrl: "/api/catalog/product-images/2ccc98b6-1401-569a-8b55-7309b272909a.png",
      categoryId: 12, categoryName: "Áo kiểu", categoryNameEn: "Blouses", brandName: "Rubies",
    },
    {
      id: 2530, name: "Quần Jeans Nữ Felix RR26QJ11", price: 640000,
      imageUrl: "/api/catalog/product-images/028daa9b-0875-56f3-a025-9a41bbe32008.png",
      categoryId: 73, categoryName: "Quần", categoryNameEn: "Pants", brandName: "Rubies",
    },
    {
      id: 2034, name: "Chunky Liner Denim Pk Monogram", price: 2990000,
      imageUrl: "/api/catalog/product-images/da509724-c2ef-58db-b56a-f53f8f4c018c.png",
      categoryId: 107, categoryName: "Giày", categoryNameEn: "Shoes", brandName: "MLB",
    },
  ],
  season: [
    {
      id: 193, name: "Áo Khoác Kiểu Nữ Fallin Coat RR26KK09", price: 1050000,
      imageUrl: "/api/catalog/product-images/12795e30-7c42-5679-9c5a-246872e2049f.png",
      categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "Rubies",
    },
    {
      id: 4185, name: "Áo Hoodie Aelfric Eden Boxy Contrast Stitching Pullover Hoodie", price: 1050000,
      imageUrl: "/api/catalog/product-images/f92a7371-813c-51db-932e-3ce0b590a706.jpg",
      categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "Aelfric Eden",
    },
    {
      id: 4262, name: "Túi DND4DES Distressed Wax Oversized Tote Shoulder Bag", price: 1040000,
      imageUrl: "/api/catalog/product-images/cafc961b-a6c0-55df-b3c8-40b11030f745.jpg",
      categoryId: 105, categoryName: "Túi & Balo", categoryNameEn: "Bags & Backpacks", brandName: "DND4DES",
    },
  ],
};

/** Category id → representative product id (good, clean product photo). */
export const HOME_CATEGORY_COVERS: Readonly<Record<number, number>> = {
  15: 2568, // Áo thun
  107: 3101, // Giày
  92: 2807, // Váy
  5: 2349, // Áo khoác & Hoodie
  73: 2530, // Quần
  103: 2425, // Phụ kiện
  54: 2884, // Nón
  12: 2596, // Áo kiểu
  108: 2786, // Set/Bộ
  8: 2615, // Áo sơ mi & Polo
  105: 3124, // Túi & Balo
};

/** "FaSearch picks" rail: one-by-one selection across categories. */
export const HOME_PICK_IDS: readonly number[] = [2617, 3121, 2356, 2585, 2882, 2756, 2847, 876, 2547, 2364, 3099, 2513];

/**
 * AI demo ("Áo khoác đen minimal, hợp đi chơi mùa đông."): real black jackets.
 * `main` is the explored item, `suggestions` the shortlist.
 */
export const HOME_DEMO_IDS = { main: 692, suggestions: [411, 628, 862] } as const;

/** Example photos that open /tim-kiem-ai in Image mode with that photo selected. */
export const HOME_PHOTO_IDS: readonly number[] = [2580, 3127, 2354];

/** Category shown last / skipped on Home ("Khác" = other). */
export const HOME_SKIP_CATEGORY_NAMES = new Set(["Khác"]);

/**
 * Snapshot of the demo products for the FIRST paint only (so the demo is never
 * blank before the feed arrives). Live data from the feed replaces it; a product
 * missing from the live feed is removed. Values copied from the catalog API.
 */
export const HOME_DEMO_SNAPSHOT: HomeFeed["demo"] = {
  main: {
    id: 692, name: "ONTOP Tactical Bomber Jacket", price: 440000,
    imageUrl: "/api/catalog/product-images/d6746d88-c7ab-5245-99d4-197114552e3f.jpg",
    categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "ONTOP",
  },
  suggestions: [
    {
      id: 411, name: "SWE FLIGHT JACKET - BLACK", price: 720000,
      imageUrl: "/api/catalog/product-images/f5fea3f0-62dc-531b-9bf1-1d99a7399207.jpg",
      categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "SWE",
    },
    {
      id: 628, name: "DSW Maverick Bomber Jacket", price: 680000,
      imageUrl: "/api/catalog/product-images/db4f7fae-dd75-5a82-853a-e2dee07aacaa.jpg",
      categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "Davies",
    },
    {
      id: 862, name: "BUTTON WINDBREAKER JACKET - BLACK", price: 580000,
      imageUrl: "/api/catalog/product-images/093812d3-554a-585f-80f6-993f369a5b92.jpg",
      categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "NOWSAIGON",
    },
  ],
};

/** Photos for the "try with a photo" chips — same snapshot rule as the demo. */
export const HOME_PHOTO_SNAPSHOT: HomeFeedProduct[] = [
  {
    id: 2580, name: "Áo Thun Nữ Boa Top RR26AT11", price: 330000,
    imageUrl: "/api/catalog/product-images/a34f8ec8-2693-5995-ae34-51c7e1cf9ca0.png",
    categoryId: 15, categoryName: "Áo thun", categoryNameEn: "T-shirts", brandName: "Rubies",
  },
  {
    id: 3127, name: "VANS SUEDE OLD SKOOL MULTI CHECK", price: 1980000,
    imageUrl: "/api/catalog/product-images/dd58de05-3e80-523d-8a42-6d6f69217ec8.jpg",
    categoryId: 107, categoryName: "Giày", categoryNameEn: "Shoes", brandName: "Vans",
  },
  {
    id: 2354, name: "DSW Sweater Daviesism", price: 400000,
    imageUrl: "/api/catalog/product-images/9cab8229-7647-5a76-816f-6e61e2c5c4ea.jpg",
    categoryId: 5, categoryName: "Áo khoác & Hoodie", categoryNameEn: "Jackets & Hoodies", brandName: "Davies",
  },
];

/** Only ACTIVE (and, when the field is present, PUBLISHED) rows may reach Home. */
export function isSellable(raw: Record<string, unknown> | null | undefined): boolean {
  if (!raw) return false;
  if (raw.status !== "ACTIVE") return false;
  return raw.publicationStatus === undefined || raw.publicationStatus === null || raw.publicationStatus === "PUBLISHED";
}

/** Normalise one upstream product row; null when required fields are unusable. */
export function toFeedProduct(raw: unknown, resolveImage: (value: unknown) => string | null, now = Date.now()): HomeFeedProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const id = p.id;
  const name = typeof p.productName === "string" ? p.productName.trim() : "";
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || !name) return null;
  if (typeof p.price !== "number" || !Number.isFinite(p.price)) return null;
  const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const nameEn = str(p.productNameEn) ?? str(p.nameEn) ?? str(p.name_en);
  const salePrice = p.salePrice;
  const endsAt = typeof p.saleEndsAt === "string" ? p.saleEndsAt : null;
  const hasLiveSale =
    typeof salePrice === "number" &&
    Number.isFinite(salePrice) &&
    salePrice > 0 &&
    salePrice < p.price &&
    p.saleSoldOut !== true &&
    endsAt !== null && Date.parse(endsAt) > now;
  const sale = hasLiveSale
    ? {
        salePrice,
        endsAt,
        percent:
          typeof p.salePercent === "number" && p.salePercent > 0
            ? Math.trunc(p.salePercent)
            : Math.round((1 - salePrice / p.price) * 100),
      }
    : null;
  return {
    id,
    name,
    ...(nameEn ? { nameEn } : {}),
    price: p.price,
    imageUrl: resolveImage(p.imageUrl),
    categoryId: typeof p.categoryId === "number" && Number.isInteger(p.categoryId) ? p.categoryId : null,
    categoryName: str(p.categoryName),
    categoryNameEn: str(p.categoryNameEn),
    brandName: str(p.brandName),
    ...(sale ? { sale } : {}),
  };
}

/**
 * Interleave per-category lists (each newest-first) so a rail never shows four
 * items of the same category in a row: round r takes the r-th item of every
 * category, ordered newest-first inside the round. Duplicates are skipped.
 */
export function mixByCategory(lists: HomeFeedProduct[][], limit: number, exclude: ReadonlySet<number> = new Set()): HomeFeedProduct[] {
  const out: HomeFeedProduct[] = [];
  const seen = new Set(exclude);
  const depth = Math.max(0, ...lists.map((list) => list.length));
  for (let round = 0; round < depth && out.length < limit; round += 1) {
    const layer = lists
      .map((list) => list[round])
      .filter((item): item is HomeFeedProduct => Boolean(item) && !seen.has(item.id))
      .sort((a, b) => b.id - a.id);
    for (const item of layer) {
      if (out.length >= limit) break;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

/** Keep curated order, drop ids that did not resolve to a sellable product. */
export function pickInOrder(ids: readonly number[], found: ReadonlyMap<number, HomeFeedProduct>): HomeFeedProduct[] {
  return ids.flatMap((id) => {
    const item = found.get(id);
    return item ? [item] : [];
  });
}

/** Defensive client-side parse of the aggregator payload. */
export function parseHomeFeed(raw: unknown, now = Date.now()): HomeFeed | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const product = (value: unknown): HomeFeedProduct | null => {
    if (!value || typeof value !== "object") return null;
    const p = value as Record<string, unknown>;
    if (typeof p.id !== "number" || typeof p.name !== "string" || typeof p.price !== "number") return null;
    const nameEn = typeof p.nameEn === "string" ? p.nameEn.trim() : "";
    const rawSale = p.sale && typeof p.sale === "object" ? (p.sale as Record<string, unknown>) : null;
    const sale =
      rawSale &&
      typeof rawSale.salePrice === "number" &&
      Number.isFinite(rawSale.salePrice) &&
      rawSale.salePrice > 0 &&
      rawSale.salePrice < p.price &&
      typeof rawSale.endsAt === "string" &&
      Date.parse(rawSale.endsAt) > now &&
      typeof rawSale.percent === "number" &&
      Number.isFinite(rawSale.percent)
        ? { salePrice: rawSale.salePrice, percent: Math.trunc(rawSale.percent), endsAt: rawSale.endsAt }
        : null;
    return {
      id: p.id,
      name: p.name,
      ...(nameEn ? { nameEn } : {}),
      price: p.price,
      imageUrl: typeof p.imageUrl === "string" ? p.imageUrl : null,
      categoryId: typeof p.categoryId === "number" ? p.categoryId : null,
      categoryName: typeof p.categoryName === "string" ? p.categoryName : null,
      categoryNameEn: typeof p.categoryNameEn === "string" ? p.categoryNameEn : null,
      brandName: typeof p.brandName === "string" ? p.brandName : null,
      ...(sale ? { sale } : {}),
    };
  };
  const products = (value: unknown) => (Array.isArray(value) ? value.map(product).filter((p): p is HomeFeedProduct => p !== null) : []);
  const categories = Array.isArray(r.categories)
    ? r.categories.flatMap((value): HomeFeedCategory[] => {
      if (!value || typeof value !== "object") return [];
      const c = value as Record<string, unknown>;
      if (typeof c.id !== "number" || typeof c.name !== "string" || !c.name.trim()) return [];
      return [{
        id: c.id,
        name: c.name,
        categoryNameEn: typeof c.categoryNameEn === "string" ? c.categoryNameEn : null,
        productCount: typeof c.productCount === "number" ? c.productCount : null,
        imageUrl: typeof c.imageUrl === "string" ? c.imageUrl : null,
      }];
    })
    : [];
  const demo = (r.demo && typeof r.demo === "object" ? r.demo : {}) as Record<string, unknown>;
  const rawShowcases = (r.showcases && typeof r.showcases === "object" ? r.showcases : {}) as Record<string, unknown>;
  const showcases = Object.fromEntries(
    HOME_MATERIAL_SHOWCASES.map((s) => [s.id, products(rawShowcases[s.id])]),
  ) as Record<MaterialShowcaseId, HomeFeedProduct[]>;
  const rawHeroLooks = (r.heroLooks && typeof r.heroLooks === "object" ? r.heroLooks : {}) as Record<string, unknown>;
  const heroLooks = Object.fromEntries(
    (Object.keys(HOME_HERO_LOOKS) as HeroSlideId[]).map((slideId) => [slideId, products(rawHeroLooks[slideId])]),
  ) as Record<HeroSlideId, HomeFeedProduct[]>;
  const collections = Array.isArray(r.collections)
    ? r.collections.flatMap((value) => {
      try {
        return [normalizeCollection(value)];
      } catch {
        return [];
      }
    })
    : [];
  return {
    categories,
    newArrivals: products(r.newArrivals),
    picks: products(r.picks),
    demo: { main: product(demo.main), suggestions: products(demo.suggestions) },
    photos: products(r.photos),
    showcases,
    heroLooks,
    collections,
    total: typeof r.total === "number" ? r.total : null,
  };
}
