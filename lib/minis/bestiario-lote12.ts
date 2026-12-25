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

interface Lote12Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  notes: string;
}

const SPECS: readonly Lote12Spec[] = [
  {
    id: "werewolf-wolf-form",
    label: "Lobisomem em forma de lobo",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.78,
    impactCueMs: 435,
    previewYaw: -0.7,
    notes: "Lobo selvagem de pelagem cinza-escura com manto dorsal escuro, olhos âmbar e mordida (~0,435 s).",
  },
  {
    id: "wereboar-boar-form",
    label: "Licantropo-javali em forma de javali",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.78,
    impactCueMs: 445,
    previewYaw: -0.7,
    notes: "Javali robusto de cerdas castanho-avermelhadas, crista dorsal e presas curvas para chifrada (~0,445 s).",
  },
  {
    id: "wereboar-human-form",
    label: "Licantropo-javali em forma humana",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 465,
    previewYaw: -0.68,
    notes: "Guerreiro robusto barbado em gibão de couro com escudo redondo e machado de batalha (~0,465 s).",
  },
  {
    id: "wereboar-hybrid-form",
    label: "Licantropo-javali em forma híbrida",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 475,
    previewYaw: -0.68,
    notes: "Híbrido suíno musculoso com presas de marfim, crista dorsal, escudo e machado de batalha (~0,475 s).",
  },
  {
    id: "werebear-bear-form",
    label: "Licantropo-urso em forma de urso",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.32,
    impactCueMs: 505,
    previewYaw: -0.72,
    notes: "Urso corpulento de pelagem castanho-canela, ombros largos e patada com garras (~0,505 s).",
  },
  {
    id: "werebear-human-form",
    label: "Licantropo-urso em forma humana",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 485,
    previewYaw: -0.68,
    notes: "Guardião florestal imponente com capa de pele e machado grande de duas lâminas (~0,485 s).",
  },
  {
    id: "werebear-hybrid-form",
    label: "Licantropo-urso em forma híbrida",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 525,
    previewYaw: -0.72,
    notes: "Colosso ursídeo bípede em túnica rasgada empunhando machado grande (~0,525 s).",
  },
  {
    id: "weretiger-human-form",
    label: "Licantropo-tigre em forma humana",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 470,
    previewYaw: -0.68,
    notes: "Caçadora ágil em armadura bronzeada e manto ocre empunhando glaive (~0,47 s).",
  },
  {
    id: "weretiger-hybrid-form",
    label: "Licantropo-tigre em forma híbrida",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.58,
    impactCueMs: 500,
    previewYaw: -0.7,
    notes: "Híbrido felino listrado de laranja e negro com cauda longa, presas e garras afiadas (~0,50 s).",
  },
  {
    id: "weretiger-tiger-form",
    label: "Licantropo-tigre em forma de tigre",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.18,
    impactCueMs: 485,
    previewYaw: -0.72,
    notes: "Tigre vigoroso de pelagem dourado-alaranjada com listras negras, ventre claro e bote (~0,485 s).",
  },
];

export const BESTIARIO_LOTE12_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
