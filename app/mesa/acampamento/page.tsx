import type { Metadata, Viewport } from "next";
import { CampSceneClient } from "@/components/tabletop/CampSceneClient";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Mesa 3D · Acampamento e Percepção ao Vivo | DVinte",
  description:
    "Cena interativa na mesa 3D com formação de acampamento, vigia, sinais sensoriais ao vivo (estalo de galho e vulto de baixa opacidade) e transição para combate.",
};

export default function CampScenePage() {
  return <CampSceneClient />;
}
