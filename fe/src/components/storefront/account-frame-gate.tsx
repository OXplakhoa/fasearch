"use client";
import { usePathname } from "next/navigation";
import { isAccountPath } from "@/lib/account-routes";
import { AccountCenterFrame } from "./account-center-frame";

// Mounted once in the root layout. Account URLs render inside ONE persistent
// frame, so sidebar clicks swap only the body (no remount, no /me refetch).
export function AccountFrameGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return isAccountPath(pathname) ? <AccountCenterFrame>{children}</AccountCenterFrame> : <>{children}</>;
}
