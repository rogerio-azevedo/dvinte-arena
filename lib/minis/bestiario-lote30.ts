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

interface Lote30Spec {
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

const SPECS: readonly Lote30Spec[] = [
  {
    id: "couatl-psionic",
    label: "Couatl psiônico",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.58,
    impactCueMs: 515,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Serpente celestial psiônica alada de plumagem índigo-violeta, cristal frontal ciano e asas luminosas (~0,515 s).",
  },
  {
    id: "djinni",
    label: "Djinn",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.66,
    impactCueMs: 520,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Gênio nobre do ar azul-celeste emergindo de um vórtice de nuvens com turbante dourado e punhos de vendaval (~0,52 s).",
  },
  {
    id: "dretch",
    label: "Dretch",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.72,
    impactCueMs: 425,
    previewYaw: -0.68,
    notes: "Demônio menor atarracado e pançudo de pele bege-acinzentada, corcunda verrucosa e garras pesadas (~0,425 s).",
  },
  {
    id: "efreeti",
    label: "Ifrit",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.72,
    impactCueMs: 530,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Gênio poderoso do fogo rubro-obsidiana erguido sobre pilar de chamas, chifres curvos, braceletes dourados e punhos em brasa (~0,53 s).",
  },
  {
    id: "erinyes",
    label: "Erínia",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.02,
    impactCueMs: 450,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Diabo vingador de asas negras emplumadas, armadura carmesim-obsidiana e espada longa flamejante (~0,45 s).",
  },
  {
    id: "formian-myrmarch",
    label: "Formiano mirmarcha",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.56,
    impactCueMs: 515,
    previewYaw: -0.72,
    notes: "Comandante centauro-formiga de Mechanus em carapaça bronze-dourada, crista real, ferrão abdominal e azagaia (~0,515 s).",
  },
  {
    id: "formian-taskmaster",
    label: "Formiano feitor",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 455,
    previewYaw: -0.72,
    notes: "Formiano feitor telepático de carapaça cobre-rubro, crista safira psiônica e ferrão venenoso (~0,455 s).",
  },
  {
    id: "formian-warrior",
    label: "Formiano guerreiro",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 450,
    previewYaw: -0.72,
    notes: "Soldado centauro-formiga de carapaça mogno-cobre, mandíbulas serrilhadas, garras e ferrão (~0,45 s).",
  },
  {
    id: "ghaele",
    label: "Ghaele",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Campeão eladrin celestial em armadura pérola-ouro, halo solar radiante e montante de luz sagrada (~0,455 s).",
  },
  {
    id: "glabrezu",
    label: "Glabrezu",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.32,
    impactCueMs: 575,
    previewYaw: -0.72,
    notes: "Grande demônio abissal de quatro braços com cabeça canina chifruda, duas pinças colossais e dois braços menores (~0,575 s).",
  },
];

export const BESTIARIO_LOTE30_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
