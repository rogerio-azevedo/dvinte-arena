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

interface Lote43Spec {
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

const SPECS: readonly Lote43Spec[] = [
  {
    id: "shape-of-fire",
    label: "Forma de fogo",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.72,
    impactCueMs: 480,
    previewYaw: -0.7,
    walkTimeScale: 1.08,
    embeddedFlight: true,
    notes: "Morto-vivo incorpóreo ígneo Grande sem pernas, coluna rodopiante de fogo escarlate-solar com véu translúcido dourado e garras de toque ardente (~0,480 s).",
  },
  {
    id: "winterwight",
    label: "Aparição do inverno",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.7,
    walkTimeScale: 1.1,
    notes: "Morto-vivo épico glacial Médio de esqueleto enegrecido pelo gelo, coração radiante de fogo-praga azul-gélido no tórax, coroa de estalactites e garras congelantes (~0,455 s).",
  },
  {
    id: "adamantine-golem",
    label: "Golem de adamante",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.42,
    impactCueMs: 525,
    previewYaw: -0.7,
    walkTimeScale: 0.92,
    notes: "Construto monolítico Enorme forjado em placas maciças de adamante negro-púrpura com fendas arcanas ciano na forja peitoral e punhos-pistão hexagonais (~0,525 s).",
  },
  {
    id: "anaxim",
    label: "Anaxim",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.08,
    impactCueMs: 450,
    previewYaw: -0.72,
    walkTimeScale: 1.14,
    embeddedFlight: true,
    notes: "Abominação construto mecânica Média sem pernas humanoides: caldeira flutuante de latão e aço com engrenagens, núcleo ígneo e serras circulares giratórias articuladas (~0,450 s).",
  },
  {
    id: "flesh-colossus",
    label: "Colosso de carne",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.1,
    impactCueMs: 560,
    previewYaw: -0.7,
    walkTimeScale: 0.86,
    notes: "Colosso de carne Colossal costurado com grampos e vigas de ferro em retalhos ocre e oliva, botas ferradas e enorme clava cravejada de ferro (~0,560 s).",
  },
  {
    id: "iron-colossus",
    label: "Colosso de ferro",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.2,
    impactCueMs: 565,
    previewYaw: -0.7,
    walkTimeScale: 0.86,
    notes: "Colosso de ferro Colossal blindado em chapas rebitadas de aço-chumbo e bronze com chaminés nos ombros, fornalha incandescente no peito e punhos demolidores (~0,565 s).",
  },
  {
    id: "living-vault",
    label: "Cofre vivo",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.85,
    impactCueMs: 560,
    previewYaw: -0.74,
    walkTimeScale: 0.84,
    notes: "Cofre-fortaleza animado Colossal sem esqueleto humanoide: câmara blindada de aço e ouro com volante de fechadura frontal, tesouro transbordante na tampa-mandíbula e quatro pernas mecânicas (~0,560 s).",
  },
  {
    id: "marut",
    label: "Marut",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.82,
    impactCueMs: 495,
    previewYaw: -0.7,
    walkTimeScale: 1.0,
    notes: "Inevitável guardião da morte Grande em obsidiana e ouro polido com máscara clássica estoica e punhos icônicos de trovão azul-celeste e relâmpago dourado (~0,495 s).",
  },
  {
    id: "mithral-golem",
    label: "Golem de mithral",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.38,
    impactCueMs: 510,
    previewYaw: -0.7,
    walkTimeScale: 1.08,
    notes: "Construto esguio e veloz Enorme forjado em mithral prata-espelhado com crista aerodinâmica, núcleo safira luminoso e manoplas afiadas (~0,510 s).",
  },
  {
    id: "stone-colossus",
    label: "Colosso de pedra",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.15,
    impactCueMs: 565,
    previewYaw: -0.7,
    walkTimeScale: 0.86,
    notes: "Estátua-templo titânica Colossal esculpida em granito e arenito antigo com runas esmeralda luminosas, coroa escalonada e punhos monolíticos (~0,565 s).",
  },
];

export const BESTIARIO_LOTE43_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.7,
  embeddedFlight: spec.embeddedFlight,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 1.0,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
