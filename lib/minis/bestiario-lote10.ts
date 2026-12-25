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

interface Lote10Spec {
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

const SPECS: readonly Lote10Spec[] = [
  {
    id: "lamia",
    label: "Lamia",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.62,
    impactCueMs: 485,
    previewYaw: -0.7,
    notes: "Besta mágica do deserto com torso humanoide adorna em ouro/turquesa sobre corpo leonino e toque drenante (~0,485 s).",
  },
  {
    id: "lammasu",
    label: "Lammasu",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.66,
    impactCueMs: 515,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Leão alado celestial assírio barbado com tiara dourada, voo embutido no clipe Walk e garra (~0,515 s).",
  },
  {
    id: "owl-giant",
    label: "Coruja gigante",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.48,
    impactCueMs: 485,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Coruja gigante de disco facial claro, penachos auriculares, voo embutido em Walk e garras (~0,485 s).",
  },
  {
    id: "pegasus",
    label: "Pégaso",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.64,
    impactCueMs: 510,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Corcel alado branco puro com asas emplumadas em voo embutido em Walk e ataque de casco (~0,51 s).",
  },
  {
    id: "phase-spider",
    label: "Aranha etérea",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.06,
    impactCueMs: 485,
    previewYaw: -0.66,
    notes: "Aranha gigante azul-prateada etérea com padrões brilhantes ciano e bote venenoso (~0,485 s).",
  },
  {
    id: "puppeteer",
    label: "Marionetista",
    size: "fine",
    footprintLabel: "Minúsculo · 1×1",
    targetHeight: 0.28,
    impactCueMs: 400,
    previewYaw: -0.62,
    notes: "Sanguessuga psiônica púrpura com nódulos brilhantes magenta e bote frontal (~0,40 s).",
  },
  {
    id: "puppeteer-flesh-harrower",
    label: "Marionetista esfolador de carne",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.46,
    impactCueMs: 430,
    previewYaw: -0.64,
    notes: "Parasita psiônico carmesim com espinhos dorsais serrilhados e mordida voraz (~0,43 s).",
  },
  {
    id: "purple-worm",
    label: "Verme púrpura",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 2.68,
    impactCueMs: 600,
    previewYaw: -0.78,
    notes: "Titã subterrâneo púrpura segmentado com bocarra circular de presas e ferrão caudal (~0,60 s).",
  },
  {
    id: "remorhaz",
    label: "Remorhaz",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.98,
    impactCueMs: 565,
    previewYaw: -0.76,
    notes: "Centopeia-verme ártica azul-gelo com cristas dorsais incandescentes em laranja-brasa e mordida (~0,565 s).",
  },
  {
    id: "sea-cat",
    label: "Gato marinho",
    size: "large",
    footprintLabel: "Grande · 2×2 (nado)",
    targetHeight: 1.18,
    impactCueMs: 495,
    previewYaw: -0.74,
    notes: "Nado visual rente à base (y = 0), quimera felino-marinha com garras dianteiras e nadadeira caudal (~0,495 s).",
  },
];

export const BESTIARIO_LOTE10_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
