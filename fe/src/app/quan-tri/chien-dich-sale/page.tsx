import type { Metadata } from "next";
import { SaleCampaignsClient } from "./sale-campaigns-client";

export const metadata: Metadata = { title: "Chiến dịch sale | FaSearch Admin" };

export default function SaleCampaignsPage() {
  return <SaleCampaignsClient />;
}
