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

interface Lote29Spec {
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

const SPECS: readonly Lote29Spec[] = [
  {
    id: "azer",
    label: "Azer",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.86,
    impactCueMs: 445,
    previewYaw: -0.68,
    notes: "Anão elemental de pele cor de latão polido, barba e cabelos em chamas vivas, saiote de ferro e martelo de guerra (~0,445 s).",
  },
  {
    id: "babau",
    label: "Babau",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 445,
    previewYaw: -0.7,
    notes: "Demônio assassino esguio de pele oleosa negro-piche, chifre curvo na nuca, olhos carmesim e garras longas (~0,445 s).",
  },
  {
    id: "barbed-devil",
    label: "Diabo farpado",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.06,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Baatezu escarlate-obsidiana coberto de espinhos ósseos afiados nos ombros, dorso e cauda farpada (~0,455 s).",
  },
  {
    id: "bearded-devil",
    label: "Diabo barbado",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 460,
    previewYaw: -0.7,
    notes: "Diabo de infantaria infernal com barba retorcida de gavinhas, ombreiras de ferro e glaive serrilhada (~0,46 s).",
  },
  {
    id: "bebilith",
    label: "Bebilith",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.1,
    impactCueMs: 560,
    previewYaw: -0.74,
    notes: "Aracnídeo demoníaco colossal obsidiana-rubro com seis pernas, duas foices dianteiras e quelíceras venenosas (~0,56 s).",
  },
  {
    id: "bone-devil",
    label: "Diabo dos ossos",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 520,
    previewYaw: -0.72,
    notes: "Diabo esquelético alto de pele ressecada, caixa torácica exposta e cauda articulada de escorpião ósseo (~0,52 s).",
  },
  {
    id: "bralani",
    label: "Bralani",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 445,
    previewYaw: -0.68,
    notes: "Eladrin celestial dos ventos de cabelos prateados, manto azul-celeste esvoaçante e cimitarra curva (~0,445 s).",
  },
  {
    id: "cerebrilith",
    label: "Cerebrilith",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.64,
    impactCueMs: 525,
    previewYaw: -0.72,
    notes: "Demônio psiônico corcunda com enorme cérebro exposto pulsante estendendo-se do crânio à coluna (~0,525 s).",
  },
  {
    id: "chaos-beast",
    label: "Fera do caos",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Abominação polimórfica do Limbo em massas assimétricas magenta, turquesa e âmbar com garras e tentáculos (~0,455 s).",
  },
  {
    id: "couatl",
    label: "Couatl",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.56,
    impactCueMs: 515,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Serpente celestial emplumada em voo com escamas esmeralda-ouro, penacho real e grandes asas arco-íris (~0,515 s).",
  },
];

export const BESTIARIO_LOTE29_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
