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

interface Lote11Spec {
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

const SPECS: readonly Lote11Spec[] = [
  {
    id: "shocker-lizard",
    label: "Lagarto elétrico",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.56,
    impactCueMs: 420,
    previewYaw: -0.68,
    notes: "Réptil azul-petróleo com cristas elétricas ciano luminosas e mordida rápida (~0,42 s).",
  },
  {
    id: "spider-eater",
    label: "Come-aranhas",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.48,
    impactCueMs: 500,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Vespa-aranha alada com quitina azul-âmbar, asas translúcidas em voo embutido e ferrão paralisante (~0,50 s).",
  },
  {
    id: "unicorn",
    label: "Unicórnio",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.62,
    impactCueMs: 505,
    previewYaw: -0.74,
    notes: "Garanhão alvo celestial com crina prateada, barba caprina e chifre espiralado dourado-marfim (~0,505 s).",
  },
  {
    id: "winter-wolf",
    label: "Lobo invernal",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.24,
    impactCueMs: 495,
    previewYaw: -0.72,
    notes: "Lobo glacial branco-azulado de juba geada, olhos ciano e mordida gélida (~0,495 s).",
  },
  {
    id: "yrthak",
    label: "Yrthak",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.08,
    impactCueMs: 560,
    previewYaw: -0.76,
    embeddedFlight: true,
    notes: "Predador cego esverdeado-bronze com chifre sônico frontal, asas membranosas em voo embutido e mordida (~0,56 s).",
  },
  {
    id: "wererat-dire-rat-form",
    label: "Licantropo-rato em forma de rato atroz",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.58,
    impactCueMs: 415,
    previewYaw: -0.66,
    notes: "Rato atroz corcunda de pelagem cinza-escura, incisivos amarelados, cauda escamosa e mordida (~0,415 s).",
  },
  {
    id: "wererat-human-form",
    label: "Licantropo-rato em forma humana",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.94,
    impactCueMs: 445,
    previewYaw: -0.68,
    notes: "Ladino humano esguio encapuzado com rapieira prateada, broquel e estocada rápida (~0,445 s).",
  },
  {
    id: "wererat-hybrid-form",
    label: "Licantropo-rato em forma híbrida",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Híbrido bípede de focinho murino, cauda longa e gibão esfarrapado empunhando rapieira (~0,455 s).",
  },
  {
    id: "werewolf-human-form",
    label: "Lobisomem em forma humana",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 465,
    previewYaw: -0.68,
    notes: "Caçador humano robusto com capa de pele, escudo redondo e espada longa (~0,465 s).",
  },
  {
    id: "werewolf-hybrid-form",
    label: "Lobisomem em forma híbrida",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.06,
    impactCueMs: 470,
    previewYaw: -0.68,
    notes: "Licantropo bípede lupino de pelagem cinza-escura, focinho feroz, cauda cheia e garras (~0,47 s).",
  },
];

export const BESTIARIO_LOTE11_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
