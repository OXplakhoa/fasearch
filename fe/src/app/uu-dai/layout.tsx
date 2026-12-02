import type { ReactNode } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";

export default function OffersLayout({ children }: { children: ReactNode }) {
  return <StorefrontShell active="/uu-dai" themed palette="customer" header="customer">{children}</StorefrontShell>;
}
