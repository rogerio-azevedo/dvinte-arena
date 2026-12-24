import type { Metadata } from "next";
import { Suspense } from "react";
import { CopilotConnectionsClient } from "@/components/gm-campaign/CopilotConnectionsClient";

export const metadata: Metadata = {
  title: "Conexões de IA (MCP) | DVinte",
  description:
    "Gerencie conexões privadas de assistentes de IA autorizados nas suas campanhas do DVinte.",
};

export default function MesaCopilotConnectionsPage() {
  return (
    <Suspense
      fallback={
        <p className="p-8 text-sm text-[#b9a48a]">
          Carregando conexões do Copiloto MCP...
        </p>
      }
    >
      <CopilotConnectionsClient />
    </Suspense>
  );
}
