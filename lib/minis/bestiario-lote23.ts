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

interface Lote23Spec {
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

const SPECS: readonly Lote23Spec[] = [
  {
    id: "intellect-devourer",
    label: "Devorador de intelecto",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.64,
    impactCueMs: 425,
    previewYaw: -0.7,
    notes: "Cérebro rosado sulcado caminhando sobre quatro patas musculosas com garras afiadas (~0,425 s).",
  },
  {
    id: "phasm",
    label: "Phasm",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Metamorfo amorfo iridescente violeta e turquesa com pseudópodes espiralados e olhos luminosos (~0,455 s).",
  },
  {
    id: "rust-monster",
    label: "Monstro da ferrugem",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.86,
    impactCueMs: 445,
    previewYaw: -0.72,
    notes: "Insetoide blindado cor de ferrugem com longas antenas plumadas oxidantes e cauda em hélice (~0,445 s).",
  },
  {
    id: "skum",
    label: "Skum",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Servo anfíbio corcunda de pele verde-acinzentada, guelras, olhos esbugalhados e cauda de peixe (~0,455 s).",
  },
  {
    id: "spirit-naga",
    label: "Naga espiritual",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.6,
    impactCueMs: 515,
    previewYaw: -0.72,
    notes: "Naga carmesim e negra enrodilhada com capelo sombrio, rosto macabro e olhos rubros (~0,515 s).",
  },
  {
    id: "temporal-filcher",
    label: "Ladrão temporal",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.56,
    impactCueMs: 510,
    previewYaw: -0.7,
    notes: "Aberração cronal gigante de uma única perna, quatro braços e olho ciano-dourado (~0,51 s).",
  },
  {
    id: "thought-eater",
    label: "Come-pensamentos",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.68,
    impactCueMs: 430,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Criatura etérea esquelética flutuante com bico de ornitorrinco, costelas luminosas e cauda chata (~0,43 s).",
  },
  {
    id: "thought-slayer",
    label: "Mata-pensamentos",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.1,
    impactCueMs: 560,
    previewYaw: -0.74,
    notes: "Predador psiônico esquelético colossal índigo-violeta com mandíbula escancarada e espinhos magenta (~0,56 s).",
  },
  {
    id: "water-naga",
    label: "Naga da água",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.58,
    impactCueMs: 515,
    previewYaw: -0.72,
    notes: "Serpente aquática turquesa e cobalto com crista de barbatana dorsal e olhos água-marinha (~0,515 s).",
  },
  {
    id: "will-o-wisp",
    label: "Fogo-fátuo",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.72,
    impactCueMs: 420,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Esfera flutuante de plasma azul-esbranquiçado cercada por arcos elétricos cintilantes (~0,42 s).",
  },
];

export const BESTIARIO_LOTE23_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
