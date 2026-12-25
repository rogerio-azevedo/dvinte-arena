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

interface Lote08Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  elevation?: number;
  embeddedFlight?: boolean;
  notes: string;
}

const SPECS: readonly Lote08Spec[] = [
  {
    id: "aranea",
    label: "Aranea",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.62,
    impactCueMs: 450,
    previewYaw: -0.64,
    notes: "Aranha metamorfa inteligente de carapaça índigo com runas douradas e bote de quelíceras (~0,45 s).",
  },
  {
    id: "behir",
    label: "Behir",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.28,
    impactCueMs: 540,
    previewYaw: -0.82,
    notes: "Serpente dracônica azul-cobalto de doze patas com chifres elétricos e mordida estendida (~0,54 s).",
  },
  {
    id: "blink-dog",
    label: "Cão teleporte",
    size: "medium",
    footprintLabel: "Médio · 1×1 (quadrúpede)",
    targetHeight: 0.74,
    impactCueMs: 430,
    previewYaw: -0.66,
    notes: "Canídeo feérico dourado com brilho arcano ciano na crina e cauda, bote ágil (~0,43 s).",
  },
  {
    id: "celestial-charger-7th-level-cleric",
    label: "Corcel celestial clérigo de 7º nível",
    size: "large",
    footprintLabel: "Grande · 2×2 (montaria)",
    targetHeight: 1.66,
    impactCueMs: 525,
    previewYaw: -0.74,
    notes: "Unicórnio celestial branco com chifre dourado espiralado, barda sagrada e estocada (~0,525 s).",
  },
  {
    id: "cockatrice",
    label: "Cocatriz",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.58,
    impactCueMs: 435,
    previewYaw: -0.66,
    embeddedFlight: true,
    notes: "Galo-draconiano de asas de morcego (voo em Walk) e cauda serpentina com bicada (~0,435 s).",
  },
  {
    id: "darkmantle",
    label: "Manto negro",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.56,
    impactCueMs: 440,
    elevation: 0.22,
    previewYaw: -0.58,
    notes: "Cefalópode cavernícola flutuante com manto estalactítico, olhos rubros e pancada (~0,44 s).",
  },
  {
    id: "digester",
    label: "Digeridor",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.94,
    impactCueMs: 470,
    previewYaw: -0.72,
    notes: "Predador bípede ocre-oliva de focinho tubular ácido e garras podais (~0,47 s).",
  },
  {
    id: "dragonne",
    label: "Dragão-leão",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.54,
    impactCueMs: 515,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Leão-dragão de escamas de latão, juba metálica, asas dracônicas (voo em Walk) e mordida (~0,515 s).",
  },
  {
    id: "eagle-giant",
    label: "Águia gigante",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.56,
    impactCueMs: 495,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Águia nobre gigante de cabeça branca, asas em voo embutido no clipe Walk e garras (~0,495 s).",
  },
  {
    id: "ethereal-marauder",
    label: "Saqueador etéreo",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 465,
    previewYaw: -0.72,
    notes: "Predador planar bípede violeta-turquesa com mandíbula triangular de três garras (~0,465 s).",
  },
];

export const BESTIARIO_LOTE08_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  ...(spec.elevation !== undefined ? { elevation: spec.elevation } : {}),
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
  },
  impactCueMs: spec.impactCueMs,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
