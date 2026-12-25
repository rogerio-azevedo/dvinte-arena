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

interface Lote13Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  notes: string;
}

const SPECS: readonly Lote13Spec[] = [
  {
    id: "blue-1st-level-psion-telepath",
    label: "Blue psion de 1º nível (telepata)",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.72,
    impactCueMs: 430,
    previewYaw: -0.68,
    notes: "Goblinoide azulado psiônico em vestes índigo com cajado cristalino luminoso (~0,43 s).",
  },
  {
    id: "drow-1st-level-warrior",
    label: "Drow guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Elfo negro de cabelos alvos, cota escura violácea, broquel e rapieira prateada (~0,455 s).",
  },
  {
    id: "duergar-1st-level-warrior",
    label: "Duergar guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.84,
    impactCueMs: 465,
    previewYaw: -0.68,
    notes: "Anão cinzento das profundezas com elmo de aço escuro, barba férrea, escudo e martelo de guerra (~0,465 s).",
  },
  {
    id: "gnoll",
    label: "Gnoll",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 470,
    previewYaw: -0.68,
    notes: "Guerreiro hiena corcunda de crista arrepiada, couraça rústica, escudo e machado de batalha (~0,47 s).",
  },
  {
    id: "goblin-adept",
    label: "Adepto goblin",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.72,
    impactCueMs: 420,
    previewYaw: -0.68,
    notes: "Xamã goblin esverdeado de manto carmesim, adaga ritual e bastão tribal (~0,42 s).",
  },
  {
    id: "lizardfolk",
    label: "Homem-lagarto",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.0,
    impactCueMs: 465,
    previewYaw: -0.68,
    notes: "Guerreiro reptiliano verde-oliva com crista dorsal, cauda robusta, escudo e garras (~0,465 s).",
  },
  {
    id: "svirfneblin-1st-level-warrior",
    label: "Svirfneblin guerreiro de 1º nível",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.72,
    impactCueMs: 440,
    previewYaw: -0.68,
    notes: "Gnomo das profundezas de pele ardósia, elmo de minerador, broquel e picareta pesada (~0,44 s).",
  },
  {
    id: "troglodyte",
    label: "Troglodita",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 460,
    previewYaw: -0.68,
    notes: "Reptiloide cavernícola cinza-esverdeado corcunda com crista alta, cauda e clava (~0,46 s).",
  },
  {
    id: "hill-giant-dire-wereboar-dire-boar-form",
    label: "Gigante das colinas licantropo-javali atroz em forma de javali atroz",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.38,
    impactCueMs: 510,
    previewYaw: -0.72,
    notes: "Javali atroz colossal de cerdas grisalho-castanhas, espinhos dorsais e enormes presas para chifrada (~0,51 s).",
  },
  {
    id: "hill-giant-dire-wereboar-giant-form",
    label: "Gigante das colinas licantropo-javali atroz em forma de gigante",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 535,
    previewYaw: -0.72,
    notes: "Gigante das colinas brutal vestido em peles suínas rústicas empunhando clava gigante (~0,535 s).",
  },
];

export const BESTIARIO_LOTE13_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.68,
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
