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

interface Lote15Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  notes: string;
}

const SPECS: readonly Lote15Spec[] = [
  {
    id: "monstrous-centipede-gargantuan",
    label: "Centopeia monstruosa imensa",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 1.72,
    impactCueMs: 565,
    previewYaw: -0.76,
    notes: "Centopeia titânica obsidiana com placas dorsais âmbar-carmesim e bote venenoso (~0,565 s).",
  },
  {
    id: "monstrous-centipede-colossal",
    label: "Centopeia monstruosa colossal",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 2.28,
    impactCueMs: 610,
    previewYaw: -0.78,
    notes: "Centopeia colossal abissal púrpura-escura com cristas douradas e mandíbulas gigantes (~0,61 s).",
  },
  {
    id: "monstrous-scorpion-medium",
    label: "Escorpião monstruoso médio",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.72,
    impactCueMs: 445,
    previewYaw: -0.7,
    notes: "Escorpião desértico âmbar-mogno com pinças articuladas e cauda arqueada com ferrão (~0,445 s).",
  },
  {
    id: "monstrous-scorpion-large",
    label: "Escorpião monstruoso grande",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.12,
    impactCueMs: 495,
    previewYaw: -0.72,
    notes: "Escorpião gigante bronze-escuro de pinças robustas e cauda venenosa elevada (~0,495 s).",
  },
  {
    id: "monstrous-scorpion-huge",
    label: "Escorpião monstruoso enorme",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.56,
    impactCueMs: 545,
    previewYaw: -0.74,
    notes: "Escorpião enorme obsidiana-rubro com placas de latão, pinças pesadas e ferrão (~0,545 s).",
  },
  {
    id: "monstrous-scorpion-gargantuan",
    label: "Escorpião monstruoso imenso",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 2.08,
    impactCueMs: 585,
    previewYaw: -0.76,
    notes: "Escorpião imenso carvão e âmbar brilhante de couraça segmentada e garras esmagadoras (~0,585 s).",
  },
  {
    id: "monstrous-scorpion-colossal",
    label: "Escorpião monstruoso colossal",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 2.72,
    impactCueMs: 630,
    previewYaw: -0.78,
    notes: "Escorpião titânico vulcânico negro-carmesim de garras colossais e aguilhão curvo (~0,63 s).",
  },
  {
    id: "monstrous-spider-huge",
    label: "Aranha monstruosa enorme",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.38,
    impactCueMs: 530,
    previewYaw: -0.7,
    notes: "Aranha enorme ardósia-escura com marcas carmesim no abdômen, 8 patas e quelíceras (~0,53 s).",
  },
  {
    id: "monstrous-spider-gargantuan",
    label: "Aranha monstruosa imensa",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 1.86,
    impactCueMs: 575,
    previewYaw: -0.72,
    notes: "Aranha imensa púrpura-obsidiana de olhos esmeralda luminosos e bote predador (~0,575 s).",
  },
  {
    id: "monstrous-spider-colossal",
    label: "Aranha monstruosa colossal",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 2.46,
    impactCueMs: 620,
    previewYaw: -0.74,
    notes: "Aranha colossal azeviche com ampulheta rubra dorsal, presas gigantes e 8 patas (~0,62 s).",
  },
];

export const BESTIARIO_LOTE15_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
