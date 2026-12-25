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

interface Lote32Spec {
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

const SPECS: readonly Lote32Spec[] = [
  {
    id: "mercane",
    label: "Mercane",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 520,
    previewYaw: -0.7,
    notes: "Mercador extraplanar gigante de pele azul-safira, vestes púrpura-ouro e falcione obra-prima (~0,52 s).",
  },
  {
    id: "nessian-warhound",
    label: "Cão de guerra nessiano",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.4,
    impactCueMs: 505,
    previewYaw: -0.74,
    notes: "Mastim infernal gigante em barding de ferro negro com espinhos, colar em brasa e mandíbulas flamejantes (~0,505 s).",
  },
  {
    id: "night-hag",
    label: "Bruxa noturna",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 450,
    previewYaw: -0.7,
    notes: "Extraplanar sombria de pele azul-noite, chifres pálidos, pedra-coração pulsante e garras afiadas (~0,45 s).",
  },
  {
    id: "nightmare",
    label: "Pesadelo",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.54,
    impactCueMs: 515,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Corcel demoníaco negro-carvão com crina, cauda e cascos envoltos em chamas infernais vivas (~0,515 s).",
  },
  {
    id: "nightmare-cauchemar",
    label: "Pesadelo cauchemar",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.24,
    impactCueMs: 565,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Grande corcel abissal cauchemar com placas frontais chifrudas e chamas dourado-carmesim incandescentes (~0,565 s).",
  },
  {
    id: "quasit",
    label: "Quasit",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (voo)",
    targetHeight: 0.48,
    impactCueMs: 405,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Demônio familiar miúdo verde-verrucoso com chifres curvos, asas de morcego e garras venenosas (~0,405 s).",
  },
  {
    id: "rakshasa",
    label: "Rakshasa",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 450,
    previewYaw: -0.68,
    notes: "Nobre extraplanar com cabeça de tigre listrado, casaca real carmesim-ouro e garras místicas (~0,45 s).",
  },
  {
    id: "rast",
    label: "Rast",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 0.94,
    impactCueMs: 445,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Predador flutuante do Plano do Fogo com carapaça vulcânica, mandíbulas e dez pernas com garras (~0,445 s).",
  },
  {
    id: "ravid",
    label: "Ravid",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 0.96,
    impactCueMs: 450,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Serpentino luminoso da Energia Positiva em marfim e ouro com garra frontal, antenas e cauda radiante (~0,45 s).",
  },
  {
    id: "shadow-mastiff",
    label: "Mastim sombrio",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.86,
    impactCueMs: 440,
    previewYaw: -0.74,
    notes: "Cão predador das Sombras negro-violáceo envolto em bruma escura com olhos brilhantes e mordida veloz (~0,44 s).",
  },
];

export const BESTIARIO_LOTE32_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
