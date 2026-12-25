import type { MonsterToken } from "./monster-tokens";
import type { Size } from "@/lib/rules/types";

const SIZE_BASE_HEIGHT: Record<"medium" | "large" | "huge", number> = {
  medium: 0.9,
  large: 1.5,
  huge: 2.15,
};

function lote03Token(spec: {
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

export const BESTIARIO_LOTE03_TOKENS: MonsterToken[] = [
  lote03Token({
    id: "tyrannosaurus",
    label: "Tiranossauro",
    size: "huge",
    targetHeight: 2.28,
    impactCueMs: 580,
    previewYaw: -0.78,
    walkTimeScale: 0.92,
    heavyImpactShake: 0.36,
    notes:
      "Tiranossauro Enorme (3×3) bípede com mandíbula maciça, braços curtos e investida de mordida.",
  }),
  lote03Token({
    id: "triceratops",
    label: "Tricerátops",
    size: "huge",
    targetHeight: 1.72,
    impactCueMs: 570,
    previewYaw: -0.76,
    walkTimeScale: 0.94,
    heavyImpactShake: 0.34,
    notes:
      "Tricerátops Enorme (3×3) quadrúpede blindado com escudo ósseo, três chifres e chifrada frontal.",
  }),
  lote03Token({
    id: "shark-medium",
    label: "Tubarão médio",
    size: "medium",
    targetHeight: 0.54,
    impactCueMs: 430,
    previewYaw: -0.84,
    walkTimeScale: 1.15,
    notes:
      "Tubarão Médio (1×1) de recife em nado visual sinuoso com barbatana dorsal e bote de mordida.",
  }),
  lote03Token({
    id: "shark-large",
    label: "Tubarão grande",
    size: "large",
    targetHeight: 0.88,
    impactCueMs: 475,
    previewYaw: -0.84,
    walkTimeScale: 1.08,
    heavyImpactShake: 0.14,
    notes:
      "Tubarão Grande (2×2) rajado em nado visual com dorso musculoso e bote de mandíbula.",
  }),
  lote03Token({
    id: "shark-huge",
    label: "Tubarão enorme",
    size: "huge",
    targetHeight: 1.34,
    impactCueMs: 530,
    previewYaw: -0.84,
    walkTimeScale: 1.0,
    heavyImpactShake: 0.24,
    notes:
      "Grande tubarão branco Enorme (3×3) em nado visual com mandíbula serrilhada e barbatana alta.",
  }),
  lote03Token({
    id: "dire-shark",
    label: "Tubarão atroz",
    size: "huge",
    targetHeight: 1.56,
    impactCueMs: 560,
    previewYaw: -0.82,
    walkTimeScale: 0.96,
    heavyImpactShake: 0.32,
    notes:
      "Megalodonte/Tubarão atroz pré-histórico Enorme (3×3) com cristas ósseas dorsais e fileiras duplas de presas.",
  }),
  lote03Token({
    id: "snake-medium-viper",
    label: "Víbora média",
    size: "medium",
    targetHeight: 0.62,
    impactCueMs: 420,
    previewYaw: -0.68,
    walkTimeScale: 1.15,
    notes:
      "Víbora esmeralda Média (1×1) enrodilhada pronta para o bote com presas de veneno e língua bifurcada.",
  }),
  lote03Token({
    id: "constrictor-snake",
    label: "Cobra constritora",
    size: "medium",
    targetHeight: 0.66,
    impactCueMs: 460,
    previewYaw: -0.68,
    walkTimeScale: 1.0,
    notes:
      "Cobra constritora Média (1×1) espessa de padrão bronze-chocolate em espiral muscular com bote.",
  }),
  lote03Token({
    id: "snake-large-viper",
    label: "Víbora grande",
    size: "large",
    targetHeight: 1.04,
    impactCueMs: 480,
    previewYaw: -0.68,
    walkTimeScale: 1.08,
    heavyImpactShake: 0.14,
    notes:
      "Víbora Grande (2×2) ocre-obsidiana com capelo estreito, escamas losangulares e bote veloz.",
  }),
  lote03Token({
    id: "snake-huge-viper",
    label: "Víbora enorme",
    size: "huge",
    targetHeight: 1.58,
    impactCueMs: 530,
    previewYaw: -0.66,
    walkTimeScale: 1.02,
    heavyImpactShake: 0.24,
    notes:
      "Víbora colossal Enorme (3×3) carmesim-ébano com capelo expandido, crista dourada e presas curvas.",
  }),
];
