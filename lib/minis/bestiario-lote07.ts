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

interface Lote07Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  embeddedFlight?: boolean;
  meleeVariants?: readonly string[];
  notes: string;
}

const SPECS: readonly Lote07Spec[] = [
  {
    id: "seven-headed-hydra",
    label: "Hidra de sete cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.2,
    impactCueMs: 525,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head7", "Attack_Head2", "Attack_Head5"],
    notes: "Derivada da hidra canônica com sete cabeças em leque amplo e botes alternados (~0,525 s).",
  },
  {
    id: "eight-headed-hydra",
    label: "Hidra de oito cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.22,
    impactCueMs: 530,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head8", "Attack_Head2", "Attack_Head6"],
    notes: "Derivada da hidra canônica com oito cabeças em duas fileiras escalonadas e botes alternados (~0,53 s).",
  },
  {
    id: "nine-headed-hydra",
    label: "Hidra de nove cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.24,
    impactCueMs: 535,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head9", "Attack_Head3", "Attack_Head6"],
    notes: "Derivada da hidra canônica com nove cabeças em coroa dupla e botes alternados (~0,535 s).",
  },
  {
    id: "ten-headed-hydra",
    label: "Hidra de dez cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.26,
    impactCueMs: 540,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head10", "Attack_Head3", "Attack_Head7"],
    notes: "Derivada da hidra canônica com dez cabeças em coroa dupla e botes alternados (~0,54 s).",
  },
  {
    id: "eleven-headed-hydra",
    label: "Hidra de onze cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.28,
    impactCueMs: 545,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head11", "Attack_Head3", "Attack_Head8"],
    notes: "Derivada da hidra canônica com onze cabeças em coroa dupla e botes alternados (~0,545 s).",
  },
  {
    id: "twelve-headed-hydra",
    label: "Hidra de doze cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.3,
    impactCueMs: 550,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head12", "Attack_Head3", "Attack_Head9"],
    notes: "Derivada da hidra canônica com doze cabeças em coroa dupla imponente e botes alternados (~0,55 s).",
  },
  {
    id: "hieracosphinx",
    label: "Hieracosfinge",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.52,
    impactCueMs: 475,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Esfinge de cabeça de falcão e corpo leonino com voo embutido no clipe Walk e bicada predatória (~0,475 s).",
  },
  {
    id: "criosphinx",
    label: "Criosfinge",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.58,
    impactCueMs: 505,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Esfinge de cabeça de carneiro com chifres espiralados, asas douradas em Walk e investida de chifrada (~0,505 s).",
  },
  {
    id: "gynosphinx",
    label: "Ginosfinge",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.56,
    impactCueMs: 495,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Esfinge régia com toucado nemes azul-lápis e ouro, voo em Walk e patada com garras (~0,495 s).",
  },
  {
    id: "androsphinx",
    label: "Androsfinge",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.68,
    impactCueMs: 525,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Esfinge faraônica barbada com juba real, asas douradas em Walk e golpe de garra poderoso (~0,525 s).",
  },
];

export const BESTIARIO_LOTE07_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  previewYaw: spec.previewYaw ?? -0.74,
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
    ...(spec.meleeVariants ? { meleeVariants: spec.meleeVariants } : {}),
  },
  impactCueMs: spec.impactCueMs,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
