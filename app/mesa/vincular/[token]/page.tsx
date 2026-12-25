import type { Metadata } from "next";
import { Suspense } from "react";
import { HeroBindingInviteAcceptClient } from "@/components/gm-campaign/HeroBindingInviteAcceptClient";

export const metadata: Metadata = {
  title: "Vincular Ficha na Campanha | DVinte",
  description: "Revise e confirme a vinculação de ficha pré-cadastrada à sua participação na campanha.",
  robots: { index: false, follow: false },
};

export default function MesaHeroBindingInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Verificando convite de vinculação...</p>}>
      <HeroBindingInviteLoader params={params} />
    </Suspense>
  );
}

async function HeroBindingInviteLoader({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <HeroBindingInviteAcceptClient token={token} />;
}
