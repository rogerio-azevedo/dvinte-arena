import type { Metadata } from "next";
import { CampaignListClient } from "@/components/gm-campaign/CampaignListClient";

export const metadata: Metadata = {
  title: "Campanha com Mestre | DVinte",
  description: "Prepare suas mesas, convide jogadores e conduza a aventura em D&D 3.5.",
};

export default function MesaIndexPage() {
  return <CampaignListClient />;
}
