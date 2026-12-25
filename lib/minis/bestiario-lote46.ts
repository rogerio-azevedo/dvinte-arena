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

interface Lote46Spec {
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

const SPECS: readonly Lote46Spec[] = [
  {
    id: "ruin-swarm",
    label: "Enxame da ruína",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (enxame / voo)",
    targetHeight: 0.58,
    impactCueMs: 420,
    previewYaw: -0.7,
    walkTimeScale: 1.24,
    embeddedFlight: true,
    notes: "Nuvem rodopiante de dezenas de escaravelhos-gafanhotos obsidiana-carmesim em três anéis contra-rotativos sobre a casa Miúda (~0,420 s).",
  },
  {
    id: "force-dragon-very-young",
    label: "Dragão da força muito jovem",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.28,
    impactCueMs: 515,
    previewYaw: -0.74,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Dragão da força muito jovem Enorme com escamas azul-safira, asas translúcidas de energia cristalina e cristas ciano (~0,515 s).",
  },
  {
    id: "force-dragon-juvenile",
    label: "Dragão da força juvenil",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 2.82,
    impactCueMs: 535,
    previewYaw: -0.74,
    walkTimeScale: 0.98,
    embeddedFlight: true,
    notes: "Dragão da força juvenil Imenso com envergadura cristalina ampliada, chifres gêmeos e asas translúcidas de força pura (~0,535 s).",
  },
  {
    id: "force-dragon-adult",
    label: "Dragão da força adulto",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 3.12,
    impactCueMs: 545,
    previewYaw: -0.74,
    walkTimeScale: 0.96,
    embeddedFlight: true,
    notes: "Dragão da força adulto Imenso envolto em anel cinético translúcido, asas cristalinas amplas e lâmina caudal de força (~0,545 s).",
  },
  {
    id: "force-dragon-mature-adult",
    label: "Dragão da força adulto maduro",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 3.85,
    impactCueMs: 555,
    previewYaw: -0.74,
    walkTimeScale: 0.92,
    embeddedFlight: true,
    notes: "Dragão da força adulto maduro Colossal com chifres varridos, asas translúcidas largas e halo de força cinética (~0,555 s).",
  },
  {
    id: "force-dragon-old",
    label: "Dragão da força velho",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 3.96,
    impactCueMs: 560,
    previewYaw: -0.74,
    walkTimeScale: 0.9,
    embeddedFlight: true,
    notes: "Dragão da força velho Colossal de porte monumental, crista dorsal cristalina densa e asas de campo de força translúcido (~0,560 s).",
  },
  {
    id: "force-dragon-very-old",
    label: "Dragão da força muito velho",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.06,
    impactCueMs: 565,
    previewYaw: -0.74,
    walkTimeScale: 0.88,
    embeddedFlight: true,
    notes: "Dragão da força muito velho Colossal com chifres duplos longos, anel cinético luminoso e envergadura translúcida legível (~0,565 s).",
  },
  {
    id: "force-dragon-ancient",
    label: "Dragão da força ancião",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.18,
    impactCueMs: 570,
    previewYaw: -0.74,
    walkTimeScale: 0.86,
    embeddedFlight: true,
    notes: "Dragão da força ancião Colossal coroado por anéis cinéticos duplos translúcidos, cristas de força intensas e lâmina caudal monumental (~0,570 s).",
  },
  {
    id: "force-dragon-wyrm",
    label: "Dragão da força wyrm",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.28,
    impactCueMs: 575,
    previewYaw: -0.74,
    walkTimeScale: 0.85,
    embeddedFlight: true,
    notes: "Dragão da força wyrm Colossal de escamas azul-prateadas radiantes, anéis cinéticos duplos e asas cristalinas titânicas (~0,575 s).",
  },
  {
    id: "force-dragon-great-wyrm",
    label: "Dragão da força grande wyrm",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.42,
    impactCueMs: 580,
    previewYaw: -0.74,
    walkTimeScale: 0.84,
    embeddedFlight: true,
    notes: "Dragão da força grande wyrm Colossal (ápice épico): crista cristalina máxima, dupla aura cinética translúcida e envergadura colossal (~0,580 s).",
  },
];

export const BESTIARIO_LOTE46_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.74,
  embeddedFlight: spec.embeddedFlight,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 0.92,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
