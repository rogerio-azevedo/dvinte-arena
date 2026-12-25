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

interface Lote36Spec {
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

const SPECS: readonly Lote36Spec[] = [
  {
    id: "weasel",
    label: "Doninha",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.3,
    impactCueMs: 410,
    previewYaw: -0.78,
    walkTimeScale: 1.24,
    notes: "Mustelídeo Miúdo esguio de dorso ruivo-canela, ventre creme, cauda de ponta escura e bote ágil (~0,410 s).",
  },
  {
    id: "giant-fire-beetle",
    label: "Besouro de fogo gigante",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.42,
    impactCueMs: 430,
    previewYaw: -0.76,
    walkTimeScale: 1.12,
    notes: "Escaravelho Pequeno mogno-bronze com mandíbulas serrilhadas e glândulas luminosas alaranjadas acima dos olhos e no abdômen (~0,430 s).",
  },
  {
    id: "monstrous-centipede-medium",
    label: "Centopeia monstruosa média",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.52,
    impactCueMs: 440,
    previewYaw: -0.78,
    walkTimeScale: 1.18,
    notes: "Quilópode Médio quitinoso carmesim-âmbar articulado em cinco segmentos com antenas e forcípulas venenosas (~0,440 s).",
  },
  {
    id: "monstrous-centipede-small",
    label: "Centopeia monstruosa pequena",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.4,
    impactCueMs: 425,
    previewYaw: -0.78,
    walkTimeScale: 1.22,
    notes: "Centopeia cavernícola Pequena oliva-ferrugem de quatro segmentos articulados e mordida rápida (~0,425 s).",
  },
  {
    id: "monstrous-centipede-tiny",
    label: "Centopeia monstruosa minúscula",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.28,
    impactCueMs: 410,
    previewYaw: -0.78,
    walkTimeScale: 1.26,
    notes: "Centopeia Miúda obsidiana com faixas âmbar, três segmentos ágeis e bote venenoso (~0,410 s).",
  },
  {
    id: "monstrous-scorpion-small",
    label: "Escorpião monstruoso pequeno",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.48,
    impactCueMs: 435,
    previewYaw: -0.72,
    walkTimeScale: 1.14,
    notes: "Escorpião Pequeno bronze-deserto com pinças serrilhadas largas e cauda arqueada com ferrão peçonhento (~0,435 s).",
  },
  {
    id: "monstrous-scorpion-tiny",
    label: "Escorpião monstruoso minúsculo",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.34,
    impactCueMs: 415,
    previewYaw: -0.72,
    walkTimeScale: 1.2,
    notes: "Escorpião Miúdo obsidiana-âmbar de pinças compactas e ferrão erguido brilhante (~0,415 s).",
  },
  {
    id: "monstrous-spider-small",
    label: "Aranha monstruosa pequena",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.46,
    impactCueMs: 430,
    previewYaw: -0.74,
    walkTimeScale: 1.16,
    notes: "Aracnídeo Pequeno ardósia-carmesim de oito pernas articuladas, seis olhos rubi e quelíceras (~0,430 s).",
  },
  {
    id: "monstrous-spider-tiny",
    label: "Aranha monstruosa minúscula",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.32,
    impactCueMs: 410,
    previewYaw: -0.74,
    walkTimeScale: 1.22,
    notes: "Aranha saltadora Miúda esmeralda-obsidiana com olhos brilhantes e bote veloz (~0,410 s).",
  },
  {
    id: "dwarf-1st-level-warrior",
    label: "Anão guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.78,
    impactCueMs: 455,
    previewYaw: -0.68,
    walkTimeScale: 1.04,
    notes: "Guerreiro anão Médio de proporção atarracada com cota de escamas, barba ruiva trançada, machado de guerra anão e escudo pesado (~0,455 s).",
  },
];

export const BESTIARIO_LOTE36_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.74,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 1.12,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
