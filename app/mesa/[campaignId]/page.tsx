import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignHubClient } from "@/components/gm-campaign/CampaignHubClient";
import { isWizardInscriptionEnabled } from "@/lib/server/gm-campaign/wizard-pilot-config";

export const metadata: Metadata = {
  title: "Painel da Campanha | DVinte",
  description: "Gerencie jogadores, vilões, encontros e sessões da sua campanha.",
};

type CampaignSearchParams = {
  section?: string;
  view?: string;
  mapId?: string;
  sceneId?: string;
  chapterId?: string;
  locationId?: string;
  planId?: string;
  entryId?: string;
  npcId?: string;
  creatureId?: string;
  rosterId?: string;
  encounterId?: string;
};

export default function MesaCampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<CampaignSearchParams>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Carregando campanha...</p>}>
      <CampaignLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CampaignLoader({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<CampaignSearchParams>;
}) {
  const [{ campaignId }, resolvedSearch] = await Promise.all([params, searchParams]);
  return (
    <CampaignHubClient
      campaignId={campaignId}
      wizardStudiesEnabled={isWizardInscriptionEnabled()}
      initialSection={resolvedSearch.section}
      initialView={resolvedSearch.view}
      initialMapId={resolvedSearch.mapId}
      initialSceneId={resolvedSearch.sceneId}
      initialChapterId={resolvedSearch.chapterId}
      initialLocationId={resolvedSearch.locationId}
      initialPlanId={resolvedSearch.planId}
      initialEntryId={resolvedSearch.entryId}
      initialNpcId={resolvedSearch.npcId}
      initialCreatureId={resolvedSearch.creatureId}
      initialRosterId={resolvedSearch.rosterId}
      initialEncounterId={resolvedSearch.encounterId}
    />
  );
}
