import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignHubClient } from "@/components/gm-campaign/CampaignHubClient";

export const metadata: Metadata = {
  title: "Painel da Campanha | DVinte",
  description: "Gerencie jogadores, vilões, encontros e sessões da sua campanha.",
};

export default function MesaCampaignPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Carregando campanha...</p>}>
      <CampaignLoader params={params} />
    </Suspense>
  );
}

async function CampaignLoader({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  return <CampaignHubClient campaignId={campaignId} />;
}
