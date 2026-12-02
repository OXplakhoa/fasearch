import type { Viewport } from "next";
import type { ReactNode } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";

export const viewport: Viewport = { viewportFit: "cover" };

export default function DetailLayout({ children }: { children: ReactNode }) {
  return <StorefrontShell active="/nam" themed palette="customer" header="customer">{children}</StorefrontShell>;
}
