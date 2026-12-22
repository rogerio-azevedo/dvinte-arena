import type { Metadata, Viewport } from "next";
import { CampaignSavePicker } from "@/components/campaign/CampaignSavePicker";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Modo História — O Último Sino de Valdória | DVinte",
  description:
    "Piloto jogável do Modo História do DVinte: campanha original O Último Sino de Valdória, Capítulo 1 — A caravana perdida.",
};

export default function CampaignPage() {
  return <CampaignSavePicker />;
}
