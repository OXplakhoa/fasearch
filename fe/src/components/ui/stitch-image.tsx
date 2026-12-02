"use client";

import { useState } from "react";
import { CatalogPhoto } from "./catalog-photo";

// Remote Stitch photography with a neutral fallback. A failed hotlink hides
// the <img> (leaving the tinted frame) instead of showing a broken glyph.
export function StitchImage({
  src,
  alt,
  sizes,
  className,
  priority = false,
}: {
  src?: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) return null;
  return (
    <CatalogPhoto
      src={src}
      alt={alt}
      sizes={sizes}
      minWidth={160}
      className={className}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      onError={() => setFailed(src)}
    />
  );
}
