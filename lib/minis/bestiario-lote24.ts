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

interface Lote24Spec {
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

const SPECS: readonly Lote24Spec[] = [
  {
    id: "dragon-turtle",
    label: "Tartaruga-dragão",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.92,
    impactCueMs: 560,
    previewYaw: -0.74,
    notes: "Dragão marinho encouraçado com casco verde-abissal em placas, cabeça chifruda e nadadeiras (~0,56 s).",
  },
  {
    id: "force-dragon-wyrmling",
    label: "Dragão da força filhote",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.15,
    impactCueMs: 565,
    previewYaw: -0.76,
    embeddedFlight: true,
    notes: "Dragão cristalino de força pura azul-prateado com cristas ciano luminosas e asas amplas (~0,565 s).",
  },
  {
    id: "golden-protector-celestial-half-dragon-lammasu",
    label: "Protetor dourado (lammasu celestial meio-dragão)",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.72,
    impactCueMs: 520,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Lammasu celestial dourado com chifres dracônicos, asas emplumadas marfim-ouro e olhos azul-celestes (~0,52 s).",
  },
  {
    id: "pseudodragon",
    label: "Pseudodragão",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (voo)",
    targetHeight: 0.46,
    impactCueMs: 410,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Dragãozinho familiar vermelho-cobre alado com cauda longa equipada com ferrão venenoso (~0,41 s).",
  },
  {
    id: "belker",
    label: "Belker",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.66,
    impactCueMs: 515,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Elemental demoníaco de fumaça cinza-carvão com chifres, olhos em brasa e asas esfumaçadas (~0,515 s).",
  },
  {
    id: "crysmal",
    label: "Crysmal",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.68,
    impactCueMs: 430,
    previewYaw: -0.72,
    notes: "Escorpião elemental de quartzo e ametista facetada com pinças cristalinas e ferrão ciano (~0,43 s).",
  },
  {
    id: "invisible-stalker",
    label: "Espreitador invisível",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.68,
    impactCueMs: 510,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Silhueta translúcida de distorção eólica azul-gelo com fitas de vento espiraladas e golpe de ar (~0,51 s).",
  },
  {
    id: "magmin",
    label: "Magmin",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.74,
    impactCueMs: 435,
    previewYaw: -0.68,
    notes: "Humanoide atarracado de crosta vulcânica rachada com núcleo de magma incandescente e punhos em chamas (~0,435 s).",
  },
  {
    id: "thoqqua",
    label: "Thoqqua",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.88,
    impactCueMs: 445,
    previewYaw: -0.72,
    notes: "Verme elemental de rocha fundida com anéis incandescentes de lava e ponta perfuradora branca-quente (~0,445 s).",
  },
  {
    id: "assassin-vine",
    label: "Vinha assassina",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.48,
    impactCueMs: 505,
    previewYaw: -0.72,
    notes: "Emaranhado vegetal predador de raízes e cipós espinhosos com bagas púrpura e quatro chicotes (~0,505 s).",
  },
];

export const BESTIARIO_LOTE24_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
