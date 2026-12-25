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

interface Lote06Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  walkTimeScale?: number;
  embeddedFlight?: boolean;
  meleeVariants?: readonly string[];
  notes: string;
}

const SPECS: readonly Lote06Spec[] = [
  {
    id: "octopus",
    label: "Polvo",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (nado)",
    targetHeight: 0.42,
    impactCueMs: 440,
    previewYaw: -0.58,
    notes: "Nado visual rente à base (y = 0) com oito tentáculos articulados e açoite frontal (~0,44 s).",
  },
  {
    id: "octopus-giant",
    label: "Polvo gigante",
    size: "large",
    footprintLabel: "Grande · 2×2 (nado)",
    targetHeight: 1.12,
    impactCueMs: 520,
    previewYaw: -0.62,
    notes: "Nado visual rente à base (y = 0) com oito tentáculos maciços de ventosas claras e bote duplo (~0,52 s).",
  },
  {
    id: "orca",
    label: "Orca",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (nado)",
    targetHeight: 1.36,
    impactCueMs: 530,
    previewYaw: -0.78,
    walkTimeScale: 0.92,
    notes: "Nado visual rente à base (y = 0), barbatana dorsal alta e mordida poderosa (~0,53 s).",
  },
  {
    id: "rat-swarm",
    label: "Enxame de ratos",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (enxame)",
    targetHeight: 0.34,
    impactCueMs: 410,
    previewYaw: -0.52,
    walkTimeScale: 1.18,
    notes: "Enxame animado no solo com nove ratos individuais em onda de avanço e mordida coletiva (~0,41 s).",
  },
  {
    id: "rhinoceros",
    label: "Rinoceronte",
    size: "large",
    footprintLabel: "Grande · 2×2 (quadrúpede)",
    targetHeight: 1.38,
    impactCueMs: 540,
    previewYaw: -0.74,
    walkTimeScale: 0.95,
    notes: "Paquiderme couraçado com dois chifres curvados e investida de chifrada baixa-para-cima (~0,54 s).",
  },
  {
    id: "roc",
    label: "Roca",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (voo)",
    targetHeight: 2.65,
    impactCueMs: 580,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Ave de rapina mítica com voo embutido no clipe Walk, envergadura articulada e garras (~0,58 s).",
  },
  {
    id: "squid",
    label: "Lula",
    size: "medium",
    footprintLabel: "Médio · 1×1 (nado)",
    targetHeight: 0.56,
    impactCueMs: 450,
    previewYaw: -0.72,
    notes: "Nado visual rente à base (y = 0), manto hidrodinâmico com barbatanas e par de tentáculos de ataque (~0,45 s).",
  },
  {
    id: "squid-giant",
    label: "Lula gigante",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (nado)",
    targetHeight: 1.48,
    impactCueMs: 560,
    previewYaw: -0.78,
    walkTimeScale: 0.9,
    notes: "Nado visual rente à base (y = 0), manto carmesim abissal e chicote duplo de tentáculos (~0,56 s).",
  },
  {
    id: "wolverine",
    label: "Carcaju",
    size: "medium",
    footprintLabel: "Médio · 1×1 (quadrúpede)",
    targetHeight: 0.62,
    impactCueMs: 445,
    previewYaw: -0.66,
    notes: "Mustelídeo robusto de faixa lateral dourada sem espinhos atrozes, com golpe de garras dianteiras (~0,445 s).",
  },
  {
    id: "six-headed-hydra",
    label: "Hidra de seis cabeças",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.18,
    impactCueMs: 520,
    previewYaw: -1.02,
    meleeVariants: ["Attack_Head1", "Attack_Head6", "Attack_Head2", "Attack_Head5"],
    notes: "Derivada da hidra de cinco cabeças com seis pescoços articulados em leque e botes alternados (~0,52 s).",
  },
];

export const BESTIARIO_LOTE06_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
    ...(spec.meleeVariants ? { meleeVariants: spec.meleeVariants } : {}),
  },
  impactCueMs: spec.impactCueMs,
  ...(spec.walkTimeScale ? { walkTimeScale: spec.walkTimeScale } : {}),
  monsterIds: [spec.id],
  notes: spec.notes,
}));
