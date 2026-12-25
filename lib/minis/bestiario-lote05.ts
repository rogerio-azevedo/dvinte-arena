import type { MonsterToken } from "./monster-tokens";
import type { Size } from "@/lib/rules/types";

const SIZE_BASE_HEIGHT: Record<"medium" | "large" | "huge", number> = {
  medium: 0.9,
  large: 1.5,
  huge: 2.15,
};

function lote05Token(spec: {
  id: string;
  label: string;
  size: "medium" | "large" | "huge";
  targetHeight: number;
  impactCueMs: number;
  previewYaw: number;
  walkTimeScale?: number;
  heavyImpactShake?: number;
  notes: string;
}): MonsterToken {
  const footprintLabel =
    spec.size === "medium"
      ? "Médio · 1×1"
      : spec.size === "large"
        ? "Grande · 2×2"
        : "Enorme · 3×3";

  return {
    id: spec.id,
    label: spec.label,
    displayName: spec.label,
    url: `/minis/tokens/monsters/${spec.id}.glb`,
    kind: "embedded",
    size: spec.size as Size,
    footprintLabel,
    scale: spec.targetHeight / SIZE_BASE_HEIGHT[spec.size],
    targetHeight: spec.targetHeight,
    previewYaw: spec.previewYaw,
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
    ...(spec.walkTimeScale ? { walkTimeScale: spec.walkTimeScale } : {}),
    ...(spec.heavyImpactShake
      ? { heavyImpactShake: spec.heavyImpactShake }
      : {}),
    monsterIds: [spec.id],
    notes: spec.notes,
  };
}

export const BESTIARIO_LOTE05_TOKENS: MonsterToken[] = [
  lote05Token({
    id: "dire-ape",
    label: "Símio atroz",
    size: "large",
    targetHeight: 1.62,
    impactCueMs: 520,
    previewYaw: -0.64,
    walkTimeScale: 1.0,
    heavyImpactShake: 0.26,
    notes:
      "Símio atroz pré-histórico Grande (2×2) com cristas ósseas, presas longas, garras curvas e patada dupla.",
  }),
  lote05Token({
    id: "dire-badger",
    label: "Texugo atroz",
    size: "medium",
    targetHeight: 0.62,
    impactCueMs: 445,
    previewYaw: -0.72,
    walkTimeScale: 1.12,
    notes:
      "Texugo atroz Médio (1×1) com máscara facial listrada preto-e-branco, espinhos ósseos e garras escavadoras.",
  }),
  lote05Token({
    id: "dire-boar",
    label: "Javali atroz",
    size: "large",
    targetHeight: 1.24,
    impactCueMs: 525,
    previewYaw: -0.74,
    walkTimeScale: 1.04,
    heavyImpactShake: 0.26,
    notes:
      "Javali atroz Grande (2×2) couraçado com crista eriçada, esporões nos ombros e enormes presas duplas.",
  }),
  lote05Token({
    id: "dire-weasel",
    label: "Doninha atroz",
    size: "medium",
    targetHeight: 0.54,
    impactCueMs: 415,
    previewYaw: -0.78,
    walkTimeScale: 1.22,
    notes:
      "Doninha atroz esguia Média (1×1) castanho-ruiva com garganta clara, cauda longa e bote veloz.",
  }),
  lote05Token({
    id: "dire-wolverine",
    label: "Carcaju atroz",
    size: "large",
    targetHeight: 1.06,
    impactCueMs: 495,
    previewYaw: -0.72,
    walkTimeScale: 1.04,
    heavyImpactShake: 0.22,
    notes:
      "Carcaju atroz Grande (2×2) de pelagem chocolate com faixas laterais douradas, espinhos e garras longas.",
  }),
  lote05Token({
    id: "dog-riding",
    label: "Cão de montaria",
    size: "medium",
    targetHeight: 0.78,
    impactCueMs: 445,
    previewYaw: -0.76,
    walkTimeScale: 1.15,
    notes:
      "Mastim de montaria Médio (1×1) tigrado com coleira de couro, pequena sela e bote de mordida.",
  }),
  lote05Token({
    id: "elephant",
    label: "Elefante",
    size: "huge",
    targetHeight: 2.18,
    impactCueMs: 590,
    previewYaw: -0.74,
    walkTimeScale: 0.9,
    heavyImpactShake: 0.36,
    notes:
      "Elefante Enorme (3×3) com orelhas amplas, tromba articulada sinuosa, presas de marfim e chifrada.",
  }),
  lote05Token({
    id: "hyena",
    label: "Hiena",
    size: "medium",
    targetHeight: 0.76,
    impactCueMs: 440,
    previewYaw: -0.76,
    walkTimeScale: 1.16,
    notes:
      "Hiena Média (1×1) de dorso inclinado, crina escura, manchas e mandíbula robusta em bote.",
  }),
  lote05Token({
    id: "lizard-monitor",
    label: "Lagarto monitor",
    size: "medium",
    targetHeight: 0.52,
    impactCueMs: 455,
    previewYaw: -0.82,
    walkTimeScale: 1.04,
    notes:
      "Lagarto monitor (Komodo) Médio (1×1) de escamas oliva-ardósia, língua bifurcada e cauda comprida.",
  }),
  lote05Token({
    id: "manta-ray",
    label: "Raia-manta",
    size: "large",
    targetHeight: 0.56,
    impactCueMs: 480,
    previewYaw: -0.8,
    walkTimeScale: 1.04,
    notes:
      "Raia-manta Grande (2×2) em nado visual com grandes asas peitorais ondulantes, lobos cefálicos e cauda chicote.",
  }),
];
