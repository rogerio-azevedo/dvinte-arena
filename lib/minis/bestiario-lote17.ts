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

interface Lote17Spec {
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

const SPECS: readonly Lote17Spec[] = [
  {
    id: "spider-swarm",
    label: "Enxame de aranhas",
    size: "diminutive",
    footprintLabel: "Diminuto · 1×1 (enxame)",
    targetHeight: 0.38,
    impactCueMs: 405,
    previewYaw: -0.66,
    notes: "Agrupamento denso de 8 aranhas negras de olhos vermelhos avançando rente ao solo (~0,405 s).",
  },
  {
    id: "advanced-megaraptor-skeleton",
    label: "Esqueleto de megaraptor avançado",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.18,
    impactCueMs: 560,
    previewYaw: -0.74,
    notes: "Esqueleto bípede de terópode gigante com costelas expostas, cauda óssea e garras em foice (~0,56 s).",
  },
  {
    id: "allip",
    label: "Allip",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Espírito incorpóreo esfarrapado de névoa violeta-pálida com olhos ciano e toque enlouquecedor (~0,455 s).",
  },
  {
    id: "bugbear-zombie",
    label: "Zumbi de bugbear",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 475,
    previewYaw: -0.68,
    notes: "Cadáver reanimado de bugbear esverdeado corcunda com armadura rota e estrela-da-manhã (~0,475 s).",
  },
  {
    id: "caller-in-darkness",
    label: "Chamador na escuridão",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.66,
    impactCueMs: 510,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Vórtice sombrio psiônico flutuante pontilhado por rostos espectrais pálidos e tentáculos (~0,51 s).",
  },
  {
    id: "chimera-skeleton",
    label: "Esqueleto de quimera",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.54,
    impactCueMs: 515,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Esqueleto alado de três cabeças (leão, bode com chifres e dragão) com costelas e asas ósseas (~0,515 s).",
  },
  {
    id: "cloud-giant-skeleton",
    label: "Esqueleto de gigante das nuvens",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.38,
    impactCueMs: 575,
    previewYaw: -0.74,
    notes: "Esqueleto colossal com costelas expostas, mortalha azul-prateada e estrela-da-manhã gigante (~0,575 s).",
  },
  {
    id: "devourer",
    label: "Devorador",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 520,
    previewYaw: -0.7,
    notes: "Morto-vivo esguio acinzentado com caixa torácica aberta aprisionando uma alma luminosa verde-esmeralda (~0,52 s).",
  },
  {
    id: "dread-wraith",
    label: "Aparição pavorosa",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.74,
    impactCueMs: 515,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Espectro encapuzado negro-abissal com olhos escarlates incandescentes, voo embutido e garras (~0,515 s).",
  },
  {
    id: "ettin-skeleton",
    label: "Esqueleto de ettin",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.76,
    impactCueMs: 530,
    previewYaw: -0.72,
    notes: "Esqueleto gigante bicéfalo com dois crânios luminosos, costelas expostas e estrela-da-manhã (~0,53 s).",
  },
];

export const BESTIARIO_LOTE17_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  previewYaw: spec.previewYaw ?? -0.7,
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
