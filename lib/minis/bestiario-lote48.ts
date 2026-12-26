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

interface Lote48Spec {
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

const SPECS: readonly Lote48Spec[] = [
  {
    id: "prismatic-dragon-wyrmling",
    label: "Dragão prismático filhote",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.15,
    impactCueMs: 505,
    previewYaw: -0.74,
    walkTimeScale: 1.08,
    embeddedFlight: true,
    notes: "Dragão prismático filhote Enorme com gola prismática juvenil de 5 lâminas, painéis iridescentes equilibrados e asas ágeis (~0,505 s).",
  },
  {
    id: "prismatic-dragon-young",
    label: "Dragão prismático jovem",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 2.7,
    impactCueMs: 530,
    previewYaw: -0.74,
    walkTimeScale: 1.0,
    embeddedFlight: true,
    notes: "Dragão prismático jovem Imenso com crista espectral em crescimento, escamas iridescentes e leque caudal colorido (~0,530 s).",
  },
  {
    id: "prismatic-dragon-young-adult",
    label: "Dragão prismático jovem adulto",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 3.04,
    impactCueMs: 545,
    previewYaw: -0.74,
    walkTimeScale: 0.96,
    embeddedFlight: true,
    notes: "Dragão prismático jovem adulto Imenso de colar prismático marcante, chifres facetados e asas espectrais iridescentes (~0,545 s).",
  },
  {
    id: "prismatic-dragon-wyrm",
    label: "Dragão prismático wyrm",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.36,
    impactCueMs: 580,
    previewYaw: -0.74,
    walkTimeScale: 0.85,
    embeddedFlight: true,
    notes: "Dragão prismático wyrm Colossal (ND 61) com gola prismática monumental, espinha dorsal policromática e envergadura iridescente titânica (~0,580 s).",
  },
];

export const BESTIARIO_LOTE48_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  walkTimeScale: spec.walkTimeScale ?? 0.94,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
