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

interface Lote33Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  embeddedFlight?: boolean;
  notes: string;
}

const SPECS: readonly Lote33Spec[] = [
  {
    id: "succubus",
    label: "Súcubo",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.0,
    impactCueMs: 445,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Demônia alada de vestes carmesim-obsidiana, chifres delicados, asas de morcego, cauda pontiaguda e garras (~0,445 s).",
  },
  {
    id: "triton",
    label: "Tritão",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Guardião oceânico extraplanar de pele azul-cerúleo, armadura de escamas prateadas, barbatanas e tridente (~0,455 s).",
  },
  {
    id: "vargouille",
    label: "Vargouille",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.72,
    impactCueMs: 425,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Cabeça demoníaca voadora grotesca com asas de morcego nas têmporas, tentáculos pendentes e mordida feroz (~0,425 s).",
  },
  {
    id: "xill",
    label: "Xill",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Guerreiro etéreo reptiliano-insectoide de quatro braços escarlate com mandíbulas, duas espadas curtas e garras (~0,455 s).",
  },
  {
    id: "yeth-hound",
    label: "Cão de yeth",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 0.9,
    impactCueMs: 440,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Cão infernal voador negro-carvão com rosto pálido sinistro, orelhas longas pontudas e olhos rubros (~0,44 s).",
  },
];

export const BESTIARIO_LOTE33_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  ...(spec.embeddedFlight ? { embeddedFlight: true } : {}),
  previewYaw: spec.previewYaw ?? -0.72,
  attack: "melee",
  clips: {
    idle: "Idle",
    walk: "Walk",
    hit: "Hit",
    death: "Death",
  },
  attackClips: {
    melee: "Attack",
    natural: "Attack",
    rangedContact: "Attack",
  },
  impactCueMs: spec.impactCueMs,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
