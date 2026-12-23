import type { Metadata } from "next";
import { Suspense } from "react";
import { InviteAcceptClient } from "@/components/gm-campaign/InviteAcceptClient";

export const metadata: Metadata = {
  title: "Convite de Campanha | DVinte",
  description: "Aceite o convite para entrar na mesa com seu herói.",
};

export default function MesaInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Verificando convite...</p>}>
      <InviteLoader params={params} />
    </Suspense>
  );
}

async function InviteLoader({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InviteAcceptClient token={token} />;
}
