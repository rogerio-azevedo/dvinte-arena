import { redirect } from "next/navigation";

// A biblioteca pública de monstros foi unificada na aba Bestiário do Compêndio.
// Parâmetros de query compatíveis também são preservados em proxy.ts antes da renderização.
export default function LegacyMonstersPage() {
  redirect("/compendio?tab=monsters");
}
