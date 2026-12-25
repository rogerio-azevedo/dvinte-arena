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

interface Lote37Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  walkTimeScale?: number;
  notes: string;
}

const SPECS: readonly Lote37Spec[] = [
  {
    id: "elf-1st-level-warrior",
    label: "Elfo guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 440,
    previewYaw: -0.68,
    walkTimeScale: 1.12,
    notes: "Guerreiro élfico Médio esguio de orelhas pontudas, tiara prateada, túnica verde-prata, espada longa e escudo folha (~0,440 s).",
  },
  {
    id: "gnome-1st-level-warrior",
    label: "Gnomo guerreiro de 1º nível",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.64,
    impactCueMs: 430,
    previewYaw: -0.68,
    walkTimeScale: 1.14,
    notes: "Guerreiro gnomo Pequeno com elmo pontudo e óculos de latão, cavanhaque, brigantina azul-petróleo, espada longa e broquel (~0,430 s).",
  },
  {
    id: "halfling-1st-level-warrior",
    label: "Halfling guerreiro de 1º nível",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.6,
    impactCueMs: 425,
    previewYaw: -0.68,
    walkTimeScale: 1.16,
    notes: "Guerreiro halfling Pequeno ágil de manto oliva, gibão de couro batido, espada longa proporcional e escudo leve (~0,425 s).",
  },
  {
    id: "human-warrior",
    label: "Guerreiro humano",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.9,
    impactCueMs: 450,
    previewYaw: -0.68,
    walkTimeScale: 1.08,
    notes: "Soldado humano Médio com elmo de aço, cota de malha sob sobreveste azul-dourada, espada longa e escudo heráldico (~0,450 s).",
  },
  {
    id: "locathah",
    label: "Locathah",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 450,
    previewYaw: -0.7,
    walkTimeScale: 1.08,
    notes: "Humanoide aquático Médio de escamas verde-mar, crista dorsal, guelras laterais, arreio de conchas e lança longa (~0,450 s).",
  },
  {
    id: "maenad-1st-level-warrior",
    label: "Mênade guerreira de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 445,
    previewYaw: -0.68,
    walkTimeScale: 1.1,
    notes: "Guerreira mênade psiônica Média com veios cristalinos ametista brilhantes, peitoral cerúleo-violeta, espada longa e escudo (~0,445 s).",
  },
  {
    id: "merfolk-1st-level-warrior",
    label: "Povo do mar guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.94,
    impactCueMs: 455,
    previewYaw: -0.7,
    walkTimeScale: 1.06,
    notes: "Guerreiro do povo do mar Médio com cauda de peixe turquesa enrolada, ombreira de coral-pérola e tridente de bronze (~0,455 s).",
  },
  {
    id: "xeph-1st-level-warrior",
    label: "Xeph guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.88,
    impactCueMs: 430,
    previewYaw: -0.68,
    walkTimeScale: 1.18,
    notes: "Escaramuçador psiônico xeph Médio esguio de pele mogno, olhos âmbar, gibão carmesim-grafite, sabre/rapieira e broquel (~0,430 s).",
  },
  {
    id: "dromite-1st-level-warrior",
    label: "Dromite guerreiro de 1º nível",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.64,
    impactCueMs: 430,
    previewYaw: -0.68,
    walkTimeScale: 1.14,
    notes: "Humanoide monstruoso insetoide Pequeno de quitina bronze, olhos compostos âmbar brilhantes, antenas curvas, espada longa e escudo (~0,430 s).",
  },
  {
    id: "aasimar-1st-level-warrior",
    label: "Aasimar guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.95,
    impactCueMs: 445,
    previewYaw: -0.68,
    walkTimeScale: 1.1,
    notes: "Extraplanar celestial Médio de cabelos prateados, halo dourado sutil, armadura branca-dourada com tabardo celeste, espada longa e escudo solar (~0,445 s).",
  },
];

export const BESTIARIO_LOTE37_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 1.1,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
