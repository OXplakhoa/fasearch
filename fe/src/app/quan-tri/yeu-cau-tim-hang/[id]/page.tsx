import type { Metadata } from "next";
import { AdminSourcingDetailClient } from "@/components/admin-b/sourcing-detail";

export const metadata: Metadata = { title: "Chi tiết yêu cầu tìm hàng | FaSearch Admin" };

export default async function AdminSourcingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminSourcingDetailClient id={id} />;
}
