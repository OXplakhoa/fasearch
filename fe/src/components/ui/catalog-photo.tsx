"use client";

import { useState, type ComponentProps } from "react";
import { catalogImageSources } from "@/lib/catalog-image";
import "./catalog-photo.css";

type CatalogPhotoProps = Omit<ComponentProps<"img">, "src" | "srcSet" | "sizes"> & {
  src: string;
  sizes: string;
  minWidth?: number;
  maxWidth?: number;
};

/** Keep the existing media frame visible while the responsive photo loads. */
export function CatalogPhoto({
  src,
  sizes,
  minWidth = 64,
  maxWidth = 960,
  loading = "lazy",
  decoding = "async",
  referrerPolicy = "no-referrer",
  onLoad,
  onError,
  alt,
  ...props
}: CatalogPhotoProps) {
  const [retryOriginal, setRetryOriginal] = useState<string>();
  const sources = retryOriginal !== src ? catalogImageSources(src, minWidth, maxWidth) : undefined;

  return (
    // eslint-disable-next-line @next/next/no-img-element -- local catalog WebPs have their own cacheable URLs
    <img
      {...props}
      key={sources?.src ?? src}
      data-catalog-photo=""
      alt={alt}
      loading={loading}
      decoding={decoding}
      referrerPolicy={referrerPolicy}
      sizes={sources ? loading === "lazy" ? `auto, ${sizes}` : sizes : undefined}
      srcSet={sources?.srcSet}
      src={sources?.src ?? src}
      onLoad={(event) => {
        event.currentTarget.setAttribute("data-photo-loaded", "");
        onLoad?.(event);
      }}
      onError={(event) => {
        if (sources) setRetryOriginal(src);
        else {
          event.currentTarget.setAttribute("data-photo-error", "");
          onError?.(event);
        }
      }}
    />
  );
}
