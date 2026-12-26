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

interface Lote47Spec {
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

const SPECS: readonly Lote47Spec[] = [
  {
    id: "force-dragon-young",
    label: "Dragão da força jovem",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 2.68,
    impactCueMs: 530,
    previewYaw: -0.74,
    walkTimeScale: 1.0,
    embeddedFlight: true,
    notes: "Dragão da força jovem Imenso de escamas safira-gelo, asas cristalinas translúcidas e lâmina caudal luminosa (~0,530 s).",
  },
  {
    id: "force-dragon-young-adult",
    label: "Dragão da força jovem adulto",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 2.98,
    impactCueMs: 540,
    previewYaw: -0.74,
    walkTimeScale: 0.96,
    embeddedFlight: true,
    notes: "Dragão da força jovem adulto Imenso com chifres secundários cristalinos, crista dorsal estendida e asas de força translúcidas (~0,540 s).",
  },
  {
    id: "prismatic-dragon-very-young",
    label: "Dragão prismático muito jovem",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.3,
    impactCueMs: 515,
    previewYaw: -0.74,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Dragão prismático muito jovem Enorme com gola prismática em leque, asas iridescentes em camadas espectrais equilibradas e cristas multifacetadas (~0,515 s).",
  },
  {
    id: "prismatic-dragon-juvenile",
    label: "Dragão prismático juvenil",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 2.86,
    impactCueMs: 535,
    previewYaw: -0.74,
    walkTimeScale: 0.98,
    embeddedFlight: true,
    notes: "Dragão prismático juvenil Imenso com colar de raios espectrais ampliado, painéis alares iridescentes sem excesso de brilho e leque caudal (~0,535 s).",
  },
  {
    id: "prismatic-dragon-adult",
    label: "Dragão prismático adulto",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 3.82,
    impactCueMs: 555,
    previewYaw: -0.74,
    walkTimeScale: 0.92,
    embeddedFlight: true,
    notes: "Dragão prismático adulto Colossal com gola prismática ampla, chifres facetados e escamas iridescentes safira-esmeralda-ouro-violeta (~0,555 s).",
  },
  {
    id: "prismatic-dragon-mature-adult",
    label: "Dragão prismático adulto maduro",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 3.94,
    impactCueMs: 560,
    previewYaw: -0.74,
    walkTimeScale: 0.9,
    embeddedFlight: true,
    notes: "Dragão prismático adulto maduro Colossal de envergadura espectral expandida, cristas dorsais policromáticas e leque caudal prismático (~0,560 s).",
  },
  {
    id: "prismatic-dragon-old",
    label: "Dragão prismático velho",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.04,
    impactCueMs: 565,
    previewYaw: -0.74,
    walkTimeScale: 0.88,
    embeddedFlight: true,
    notes: "Dragão prismático velho Colossal de coroa prismática densa, chifres alongados e painéis iridescentes bem contrastados (~0,565 s).",
  },
  {
    id: "prismatic-dragon-very-old",
    label: "Dragão prismático muito velho",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.16,
    impactCueMs: 570,
    previewYaw: -0.74,
    walkTimeScale: 0.86,
    embeddedFlight: true,
    notes: "Dragão prismático muito velho Colossal com colar prismático monumental, espinha dorsal em prisma e asas iridescentes de grande porte (~0,570 s).",
  },
  {
    id: "prismatic-dragon-ancient",
    label: "Dragão prismático ancião",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.28,
    impactCueMs: 575,
    previewYaw: -0.74,
    walkTimeScale: 0.85,
    embeddedFlight: true,
    notes: "Dragão prismático ancião Colossal de silhueta majestosa em leque espectral, chifres dourado-cristalinos e asas iridescentes (~0,575 s).",
  },
  {
    id: "prismatic-dragon-great-wyrm",
    label: "Dragão prismático grande wyrm",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 4.46,
    impactCueMs: 585,
    previewYaw: -0.74,
    walkTimeScale: 0.84,
    embeddedFlight: true,
    notes: "Dragão prismático grande wyrm Colossal (ND 66, topo do bestiário): gola prismática máxima de 9 lâminas, envergadura iridescente colossal e cauda em leque (~0,585 s).",
  },
];

export const BESTIARIO_LOTE47_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  walkTimeScale: spec.walkTimeScale ?? 0.9,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
