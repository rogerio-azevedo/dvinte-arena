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

interface Lote19Spec {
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

const SPECS: readonly Lote19Spec[] = [
  {
    id: "wolf-skeleton",
    label: "Esqueleto de lobo",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.76,
    impactCueMs: 430,
    previewYaw: -0.72,
    notes: "Esqueleto quadrúpede de lobo com caixa torácica exposta, mandíbula articulada e olhos verde-espectrais (~0,43 s).",
  },
  {
    id: "wraith",
    label: "Aparição",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Espectro encapuzado flutuante envolto em névoa cinzenta, olhos rubros e garras incorpóreas (~0,455 s).",
  },
  {
    id: "wyvern-zombie",
    label: "Zumbi de viverna",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.62,
    impactCueMs: 520,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Viverna morta-viva bípede com asas esfarrapadas, costelas à mostra e cauda com ferrão venenoso (~0,52 s).",
  },
  {
    id: "young-adult-red-dragon-skeleton",
    label: "Esqueleto de dragão vermelho jovem adulto",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.28,
    impactCueMs: 575,
    previewYaw: -0.76,
    embeddedFlight: true,
    notes: "Esqueleto dracônico colossal com crânio chifrudo, brasas nas órbitas, costelas e grandes asas ósseas (~0,575 s).",
  },
  {
    id: "animated-object-small",
    label: "Objeto animado pequeno",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.74,
    impactCueMs: 420,
    previewYaw: -0.7,
    notes: "Cadeira de carvalho entalhado animada por runa arcana âmbar que marcha sobre quatro pés e golpeia (~0,42 s).",
  },
  {
    id: "animated-object-medium",
    label: "Objeto animado médio",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.06,
    impactCueMs: 460,
    previewYaw: -0.68,
    notes: "Armadura completa de aço vazia animada por energia arcana azul-ciano com elmo flutuante e golpe pesado (~0,46 s).",
  },
  {
    id: "animated-object-large",
    label: "Objeto animado grande",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.18,
    impactCueMs: 505,
    previewYaw: -0.74,
    notes: "Mesa pesada de banquete em carvalho e ferro forjado com runas arcanas, marchando e arremetendo (~0,505 s).",
  },
  {
    id: "animated-object-huge",
    label: "Objeto animado enorme",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.88,
    impactCueMs: 555,
    previewYaw: -0.76,
    notes: "Carroça mercante coberta animada com quatro rodas raiadas, arcos reforçados e investida frontal (~0,555 s).",
  },
  {
    id: "animated-object-gargantuan",
    label: "Objeto animado imenso",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 2.95,
    impactCueMs: 605,
    previewYaw: -0.72,
    notes: "Estátua colossal de mármore e bronze animada por selos arcanos dourados, avançando com golpe esmagador (~0,605 s).",
  },
  {
    id: "animated-object-colossal",
    label: "Objeto animado colossal",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.45,
    impactCueMs: 645,
    previewYaw: -0.76,
    notes: "Aríete de cerco blindado colossal sobre seis rodas de ferro com tora de aço arremessada por magia arcana (~0,645 s).",
  },
];

export const BESTIARIO_LOTE19_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
