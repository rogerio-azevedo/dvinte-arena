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

interface Lote14Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  notes: string;
}

const SPECS: readonly Lote14Spec[] = [
  {
    id: "hill-giant-dire-wereboar-hybrid-boar-form",
    label: "Gigante das colinas licantropo-javali atroz em forma híbrida de javali",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 535,
    previewYaw: -0.72,
    notes: "Colosso gigante híbrido com cabeça de javali atroz, presas curvas e clava pesada (~0,535 s).",
  },
  {
    id: "cloud-giant",
    label: "Gigante das nuvens",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.38,
    impactCueMs: 575,
    previewYaw: -0.74,
    notes: "Gigante aristocrático de pele azul-prateada em túnica marfim e ouro com estrela-da-manhã colossal (~0,575 s).",
  },
  {
    id: "ettin",
    label: "Ettin",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.76,
    impactCueMs: 530,
    previewYaw: -0.72,
    notes: "Gigante bicéfalo cavernícola de peles rústicas empunhando estrela-da-manhã (~0,53 s).",
  },
  {
    id: "half-giant-1st-level-warrior",
    label: "Meio-gigante guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.08,
    impactCueMs: 475,
    previewYaw: -0.68,
    notes: "Guerreiro meio-gigante musculoso de pele bronzeada empunhando espada larga pesada (~0,475 s).",
  },
  {
    id: "ogre-4th-level-barbarian",
    label: "Ogro bárbaro de 4º nível",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 520,
    previewYaw: -0.7,
    notes: "Ogro feroz com pinturas de guerra carmesim, couraça de peles e machado grande (~0,52 s).",
  },
  {
    id: "ogre-mage",
    label: "Ogro mago",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 525,
    previewYaw: -0.72,
    notes: "Oni azul-cerúleo com chifres de marfim, armadura oriental carmesim-dourada e montante (~0,525 s).",
  },
  {
    id: "storm-giant",
    label: "Gigante da tempestade",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.48,
    impactCueMs: 585,
    previewYaw: -0.76,
    notes: "Titã tempestuoso de pele violeta-bronze, armadura azul-tempestade dourada e montante colossal (~0,585 s).",
  },
  {
    id: "troll-hunter-6th-level-ranger",
    label: "Caçador troll patrulheiro de 6º nível",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.68,
    impactCueMs: 510,
    previewYaw: -0.7,
    notes: "Troll rastreador verde-musgo com manto florestal de caçador e garras duplas (~0,51 s).",
  },
  {
    id: "monstrous-centipede-large",
    label: "Centopeia monstruosa grande",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 0.92,
    impactCueMs: 470,
    previewYaw: -0.74,
    notes: "Centopeia quitinosa carmesim-mogno segmentada com antenas, mandíbulas venenosas e 12 patas (~0,47 s).",
  },
  {
    id: "monstrous-centipede-huge",
    label: "Centopeia monstruosa enorme",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.28,
    impactCueMs: 525,
    previewYaw: -0.76,
    notes: "Centopeia gigante couraçada bordô e ocre com placas dorsais serrilhadas e bote venenoso (~0,525 s).",
  },
];

export const BESTIARIO_LOTE14_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
