import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { SessionTableClient } from "@/components/gm-campaign/SessionTableClient";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Sessão ao Vivo · Mesa 3D | DVinte",
  description: "Mesa tática 3D online em tempo real com direção do mestre e motor D&D 3.5.",
};

export default function MesaSessionPage({
  params,
}: {
  params: Promise<{ campaignId: string; sessionId: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Conectando à mesa 3D...</p>}>
      <SessionLoader params={params} />
    </Suspense>
  );
}

async function SessionLoader({
  params,
}: {
  params: Promise<{ campaignId: string; sessionId: string }>;
}) {
  const { campaignId, sessionId } = await params;
  return <SessionTableClient campaignId={campaignId} sessionId={sessionId} />;
}
