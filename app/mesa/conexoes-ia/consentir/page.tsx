import type { Metadata } from "next";
import { Suspense } from "react";
import { CopilotConsentClient } from "@/components/gm-campaign/CopilotConsentClient";

export const metadata: Metadata = {
  title: "Autorizar Assistente IA | DVinte",
  description:
    "Confirme quais campanhas e permissões você deseja conceder ao assistente MCP.",
};

export default function MesaCopilotConsentPage() {
  return (
    <Suspense
      fallback={
        <p className="p-8 text-sm text-[#b9a48a]">
          Carregando tela de autorização...
        </p>
      }
    >
      <CopilotConsentClient />
    </Suspense>
  );
}
