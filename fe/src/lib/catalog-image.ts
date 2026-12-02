export const CATALOG_IMAGE_PREFIX = "/api/catalog/product-images/";
export const CATALOG_IMAGE_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpe?g|png|webp)$/i;
export const CATALOG_IMAGE_VERSION = "v1";
export const CATALOG_IMAGE_WIDTHS = [64, 96, 128, 160, 240, 320, 480, 640, 800, 960, 1280, 1600, 1920];

export const PDP_IMAGE_SIZES = "(max-width: 480px) calc(100vw - 34px), (max-width: 760px) calc(100vw - 42px), (max-width: 900px) calc((91vw - 30px) / 2), (max-width: 1480px) calc(49.45vw - 2px), 730px";

export function catalogImageSources(src: string, minWidth: number, maxWidth: number) {
  const file = src.startsWith(CATALOG_IMAGE_PREFIX) ? src.slice(CATALOG_IMAGE_PREFIX.length) : "";
  if (!CATALOG_IMAGE_FILE.test(file)) return;

  const widths = CATALOG_IMAGE_WIDTHS.filter((width) => width >= minWidth && width <= maxWidth);
  const url = (width: number) => `${src}.${CATALOG_IMAGE_VERSION}-${width}.webp`;
  return {
    src: url(widths[0]),
    srcSet: widths.map((width) => `${url(width)} ${width}w`).join(", "),
  };
}

const warmed = new Set<string>();

function warmPdpImage(src: string | null | undefined, href: string) {
  if (!src || !/^\/san-pham\/\d+(?:[?#]|$)/.test(href) || warmed.has(src)) return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;

  const sources = catalogImageSources(src, 320, 1920);
  if (!sources) return;
  if (warmed.size >= 64) {
    const oldest = warmed.values().next().value;
    if (oldest) warmed.delete(oldest);
  }
  warmed.add(src);
  const image = new Image();
  image.fetchPriority = "low";
  image.referrerPolicy = "no-referrer";
  image.onerror = () => warmed.delete(src);
  image.sizes = PDP_IMAGE_SIZES;
  image.srcset = sources.srcSet;
  image.src = sources.src;
}

export function pdpImageIntent(src: string | null | undefined, href: string) {
  return {
    onPointerEnter: (event: { pointerType: string }) => {
      if (event.pointerType === "mouse") warmPdpImage(src, href);
    },
    onTouchStart: () => warmPdpImage(src, href),
  };
}
