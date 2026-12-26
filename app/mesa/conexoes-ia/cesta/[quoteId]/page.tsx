import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopCartApprovalClient } from "@/components/gm-campaign/ShopCartApprovalClient";

export const metadata: Metadata = {
  title: "Confirmar Cesta MCP | DVinte",
  description:
    "Revise e aprove ou recuse em 1 clique a cesta de loja e equipamento proposta pelo assistente MCP.",
};

async function ShopCartApprovalContent({
  params,
}: {
  params: Promise<{ quoteId: string }>;
}) {
  const { quoteId } = await params;
  return <ShopCartApprovalClient quoteId={quoteId} />;
}

export default function MesaShopCartApprovalPage({
  params,
}: {
  params: Promise<{ quoteId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p className="p-8 text-sm text-[#b9a48a]">
          Carregando proposta de cesta da Loja MCP...
        </p>
      }
    >
      <ShopCartApprovalContent params={params} />
    </Suspense>
  );
}
