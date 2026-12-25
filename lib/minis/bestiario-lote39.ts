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

interface Lote39Spec {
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

const SPECS: readonly Lote39Spec[] = [
  {
    id: "tarrasque",
    label: "Tarrasque",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.1,
    impactCueMs: 560,
    previewYaw: -0.74,
    walkTimeScale: 0.88,
    notes: "Fera mágica Colossal de carapaça dorsal espessa espigada, chifres frontais maciços, mandíbula titânica e cauda armada (~0,560 s). Poderes especiais épicos seguem apenas no texto SRD.",
  },
  {
    id: "tayellah",
    label: "Tayellah",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 2.95,
    impactCueMs: 530,
    previewYaw: -0.76,
    walkTimeScale: 1.0,
    notes: "Predador épico Imenso quadrúpede de quatro cabeças leonino-canídeas, juba escura e garras gigantes (~0,530 s).",
  },
  {
    id: "three-headed-sirrush",
    label: "Sirrush de três cabeças",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 485,
    previewYaw: -0.76,
    walkTimeScale: 1.1,
    notes: "Quimera dracônica épica Grande ouro-carmesim com três pescoços serpentinos chifrudos independentes, patas leoninas e garras traseiras de águia (~0,485 s).",
  },
  {
    id: "angel-astral-deva",
    label: "Anjo deva astral",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.04,
    impactCueMs: 450,
    previewYaw: -0.68,
    walkTimeScale: 1.1,
    embeddedFlight: true,
    notes: "Anjo celestial Médio de pele bronze-dourada, grandes asas emplumadas brancas em voo embutido e maça pesada radiante (~0,450 s).",
  },
  {
    id: "angel-planetar",
    label: "Anjo planetar",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.68,
    impactCueMs: 485,
    previewYaw: -0.68,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Arcanjo celestial Grande de pele esmeralda, asas brancas monumentais em voo embutido e montante radiante (~0,485 s).",
  },
  {
    id: "angel-solar",
    label: "Anjo solar",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.82,
    impactCueMs: 495,
    previewYaw: -0.68,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Soberano celestial Grande prateado com halo solar radiante, dois pares de asas brancas de pontas douradas e montante flamejante (~0,495 s).",
  },
  {
    id: "balor",
    label: "Balor",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.84,
    impactCueMs: 500,
    previewYaw: -0.7,
    walkTimeScale: 1.02,
    embeddedFlight: true,
    notes: "Lorde demoníaco abissal Grande carmesim de chifres curvos, asas vulcânicas, espada vorpal relampejante e chicote de chamas (~0,500 s).",
  },
  {
    id: "behemoth-eagle",
    label: "Águia colossal",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 3.85,
    impactCueMs: 540,
    previewYaw: -0.68,
    walkTimeScale: 0.96,
    embeddedFlight: true,
    notes: "Águia mítica extraplanar Colossal de plumagem bronze-dourada, envergadura monumental em voo embutido e garras titânicas (~0,540 s).",
  },
  {
    id: "behemoth-gorilla",
    label: "Gorila colossal",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.35,
    impactCueMs: 515,
    previewYaw: -0.72,
    walkTimeScale: 0.98,
    notes: "Gorila primordial extraplanar Enorme dorso-prateado de tórax maciço e esmagamento duplo de punhos (~0,515 s).",
  },
  {
    id: "chichimec",
    label: "Chichimec",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.06,
    impactCueMs: 445,
    previewYaw: -0.7,
    walkTimeScale: 1.16,
    embeddedFlight: true,
    notes: "Abominação extraplanar serpentina alada Média sem pernas, com seis asas emplumadas cortantes carmesim-turquesa e crista luminosa (~0,445 s).",
  },
];

export const BESTIARIO_LOTE39_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  walkTimeScale: spec.walkTimeScale ?? 1.04,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
