import type { Metadata } from "next";
import { Suspense } from "react";
import { GrimoireQuoteApprovalClient } from "@/components/gm-campaign/GrimoireQuoteApprovalClient";

export const metadata: Metadata = {
  title: "Confirmar Grimório MCP | DVinte",
  description:
    "Revise e aprove ou recuse em 1 clique a seleção de grimório e preparo de magias proposta pelo assistente MCP.",
};

async function GrimoireQuoteApprovalContent({
  params,
}: {
  params: Promise<{ quoteId: string }>;
}) {
  const { quoteId } = await params;
  return <GrimoireQuoteApprovalClient quoteId={quoteId} />;
}

export default function MesaGrimoireQuoteApprovalPage({
  params,
}: {
  params: Promise<{ quoteId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p className="p-8 text-sm text-[#b9a48a]">
          Carregando proposta de grimório MCP...
        </p>
      }
    >
      <GrimoireQuoteApprovalContent params={params} />
    </Suspense>
  );
}
