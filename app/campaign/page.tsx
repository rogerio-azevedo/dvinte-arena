import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { CampaignSavePicker } from "@/components/campaign/CampaignSavePicker";
import { CampaignDirectory } from "@/components/coop/Directory";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Modo História — O Último Sino de Valdória | DVinte",
  description: "Viva O Último Sino de Valdória, sozinho ou cooperativamente com seus amigos.",
};

type StoryQuery = { modo?: string | string[]; nova?: string | string[] };

async function StoryMode({ searchParams }: { searchParams: Promise<StoryQuery> }) {
  const { modo, nova } = await searchParams;
  return modo === "coop"
    ? <CampaignDirectory startWithNew={nova === "1"} />
    : <CampaignSavePicker />;
}

export default function CampaignPage({ searchParams }: { searchParams?: Promise<StoryQuery> } = {}) {
  return searchParams
    ? <Suspense fallback={<p className="p-5">Carregando Modo História…</p>}><StoryMode searchParams={searchParams} /></Suspense>
    : <CampaignSavePicker />;
}
