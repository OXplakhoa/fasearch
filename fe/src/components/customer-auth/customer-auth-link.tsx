"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSyncExternalStore, type ComponentProps } from "react";
import { customerAuthHref, currentCustomerAuthReturn, type CustomerAuthPage } from "@/lib/customer-auth-return";

function subscribeToLocation(notify: () => void) {
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
  return () => {
    window.removeEventListener("hashchange", notify);
    window.removeEventListener("popstate", notify);
  };
}

const serverPath = () => "/";

export function useCustomerAuthReturn() {
  // Next tracks route and query updates. The browser also tracks fragment navigation.
  usePathname();
  useSearchParams();
  return useSyncExternalStore(subscribeToLocation, currentCustomerAuthReturn, serverPath);
}

type Props = Omit<ComponentProps<typeof Link>, "href"> & { page?: CustomerAuthPage };

export function CustomerAuthLink({ page, ...props }: Props) {
  const returnTo = useCustomerAuthReturn();
  return <Link {...props} href={customerAuthHref(returnTo, page)} />;
}
