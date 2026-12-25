import type { Size } from "@/lib/rules/types";
import type { MonsterToken } from "./monster-tokens";

const BASE_HEIGHT: Record<Size, number> = {
  fine: 0.35,
  diminutive: 0.42,
  tiny: 0.52,
  small: 0.72,
  medium: 0.9,
  large: 1.5,
  huge: 2.15,
  gargantuan: 2.85,
  colossal: 3.95,
};

interface Lote34Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  walkTimeScale?: number;
  embeddedFlight?: boolean;
  notes: string;
}

const SPECS: readonly Lote34Spec[] = [
  {
    id: "baboon",
    label: "Babuíno",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.76,
    impactCueMs: 430,
    previewYaw: -0.74,
    walkTimeScale: 1.15,
    notes: "Primata quadrúpede ágil de focinho alongado, juba oliva-ocre, cauda arqueada e bote de mordida (~0,430 s).",
  },
  {
    id: "badger",
    label: "Texugo",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.44,
    impactCueMs: 435,
    previewYaw: -0.76,
    walkTimeScale: 1.12,
    notes: "Mustelídeo escavador Pequeno com máscara facial listrada preto-e-branco, dorso grisalho e garras longas (~0,435 s).",
  },
  {
    id: "bat",
    label: "Morcego",
    size: "diminutive",
    footprintLabel: "Diminuto · < 1×1 (voo)",
    targetHeight: 0.4,
    impactCueMs: 420,
    previewYaw: -0.66,
    walkTimeScale: 1.25,
    embeddedFlight: true,
    notes: "Morcego diminuto de orelhas amplas, asas membranosas recortadas e voo embutido no clipe Walk (~0,420 s).",
  },
  {
    id: "cat",
    label: "Gato",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.44,
    impactCueMs: 415,
    previewYaw: -0.72,
    walkTimeScale: 1.18,
    notes: "Felino miúdo tigrado alaranjado com peito e patas claros, cauda erguida em S e patada rápida (~0,415 s).",
  },
  {
    id: "dire-rat",
    label: "Rato atroz",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.5,
    impactCueMs: 425,
    previewYaw: -0.78,
    walkTimeScale: 1.2,
    notes: "Roedor atroz Pequeno de dorso arqueado eriçado, incisivos salientes, orelhas rosadas e cauda escamosa longa (~0,425 s).",
  },
  {
    id: "dog",
    label: "Cão",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.56,
    impactCueMs: 430,
    previewYaw: -0.74,
    walkTimeScale: 1.16,
    notes: "Cão de guarda/caça Pequeno de pelagem castanho-ruiva, coleira de couro com argola e bote de mordida (~0,430 s).",
  },
  {
    id: "donkey",
    label: "Burro",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.9,
    impactCueMs: 450,
    previewYaw: -0.76,
    walkTimeScale: 1.06,
    notes: "Equídeo Médio de pelagem cinza-taupe, orelhas muito longas, faixa dorsal em cruz, focinho claro e cabresto (~0,450 s).",
  },
  {
    id: "eagle",
    label: "Águia",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.7,
    impactCueMs: 435,
    previewYaw: -0.68,
    walkTimeScale: 1.12,
    embeddedFlight: true,
    notes: "Ave de rapina Pequena de cabeça clara, asas largas espalmadas, bico adunco e ataque em rasante com garras (~0,435 s).",
  },
  {
    id: "hawk",
    label: "Gavião",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa (voo)",
    targetHeight: 0.48,
    impactCueMs: 415,
    previewYaw: -0.68,
    walkTimeScale: 1.22,
    embeddedFlight: true,
    notes: "Rapinante Miúdo esguio de asas falcadas cinza-ardósia, peito barrado e mergulho ágil de garras (~0,415 s).",
  },
  {
    id: "lizard",
    label: "Lagarto",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.34,
    impactCueMs: 410,
    previewYaw: -0.82,
    walkTimeScale: 1.14,
    notes: "Réptil Miúdo esmeralda-bronze de patas espalmadas, crista dorsal sutil, cauda sinuosa e bote de mordida (~0,410 s).",
  },
];

export const BESTIARIO_LOTE34_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.72,
  embeddedFlight: spec.embeddedFlight,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 1.1,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
