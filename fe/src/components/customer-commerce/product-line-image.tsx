"use client";

import { useState, type CSSProperties } from "react";
import { CatalogPhoto } from "@/components/ui/catalog-photo";

const CART_IMAGE_SIZES = "(max-width: 760px) 64px, 82px";

export function ProductLineImage({ src, className, style, alt = "" }: { src: string | null | undefined; className?: string; style?: CSSProperties; alt?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <span className={className} style={style} aria-hidden="true" />;
  return (
    <CatalogPhoto
      className={className}
      style={style}
      src={src}
      alt={alt}
      sizes={className === "commerce-line-image" ? CART_IMAGE_SIZES : "56px"}
      maxWidth={320}
      onError={() => setFailed(src)}
    />
  );
}
