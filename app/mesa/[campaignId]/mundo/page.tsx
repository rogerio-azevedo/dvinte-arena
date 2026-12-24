import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { WorldMapPageClient } from "@/components/gm-campaign/WorldMapPageClient";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Mapa-múndi da Campanha | DVinte",
  description: "Atlas interativo da campanha com zoom, tela cheia e locais clicáveis.",
};

export default function MesaWorldMapPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-[#0a1217] text-sm text-[#b9a48a]">
          Carregando atlas da campanha...
        </div>
      }
    >
      <WorldMapLoader params={params} />
    </Suspense>
  );
}

async function WorldMapLoader({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  return <WorldMapPageClient campaignId={campaignId} />;
}
