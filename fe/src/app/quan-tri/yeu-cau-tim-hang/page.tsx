import type { Metadata } from "next";
import { AdminSourcingInboxClient } from "@/components/admin-b/sourcing-inbox";

export const metadata: Metadata = { title: "Yêu cầu tìm hàng | FaSearch Admin" };

export default function AdminSourcingInboxPage() {
  return <AdminSourcingInboxClient />;
}
