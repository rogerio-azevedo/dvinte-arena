import type { MonsterToken } from "./monster-tokens";
import type { Size } from "@/lib/rules/types";

const SIZE_BASE_HEIGHT: Record<"diminutive" | "medium" | "large" | "huge" | "gargantuan", number> = {
  diminutive: 0.42,
  medium: 0.9,
  large: 1.5,
  huge: 2.15,
  gargantuan: 2.85,
};

function lote04Token(spec: {
  id: string;
  label: string;
  size: "diminutive" | "medium" | "large" | "huge" | "gargantuan";
  targetHeight: number;
  impactCueMs: number;
  previewYaw: number;
  elevation?: number;
  walkTimeScale?: number;
  heavyImpactShake?: number;
  notes: string;
}): MonsterToken {
  const footprintMap = {
    diminutive: "Diminuto · < 1×1 (enxame)",
    medium: "Médio · 1×1",
    large: "Grande · 2×2",
    huge: "Enorme · 3×3",
    gargantuan: "Imenso · 4×4",
  } as const;

  return {
    id: spec.id,
    label: spec.label,
    displayName: spec.label,
    url: `/minis/tokens/monsters/${spec.id}.glb`,
    kind: "embedded",
    size: spec.size as Size,
    footprintLabel: footprintMap[spec.size],
    scale: spec.targetHeight / SIZE_BASE_HEIGHT[spec.size],
    targetHeight: spec.targetHeight,
    ...(spec.elevation ? { elevation: spec.elevation } : {}),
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

export const BESTIARIO_LOTE04_TOKENS: MonsterToken[] = [
  lote04Token({
    id: "constrictor-snake-giant",
    label: "Cobra constritora gigante",
    size: "huge",
    targetHeight: 1.62,
    impactCueMs: 530,
    previewYaw: -0.68,
    walkTimeScale: 0.96,
    heavyImpactShake: 0.24,
    notes:
      "Anaconda constritora Enorme (3×3) de anéis espessos oliva-bronze e bote de mordida.",
  }),
  lote04Token({
    id: "ape",
    label: "Símio",
    size: "large",
    targetHeight: 1.44,
    impactCueMs: 495,
    previewYaw: -0.64,
    walkTimeScale: 1.04,
    heavyImpactShake: 0.18,
    notes:
      "Grande símios (gorila) Grande (2×2) de ombros largos, apoio nos nós dos dedos e patada dupla.",
  }),
  lote04Token({
    id: "baleen-whale",
    label: "Baleia de barbatana",
    size: "gargantuan",
    targetHeight: 1.56,
    impactCueMs: 590,
    previewYaw: -0.84,
    walkTimeScale: 0.88,
    heavyImpactShake: 0.34,
    notes:
      "Baleia Imensa (4×4) em nado visual com sulcos ventrais, longas nadadeiras e golpe pesado.",
  }),
  lote04Token({
    id: "bat-swarm",
    label: "Enxame de morcegos",
    size: "diminutive",
    targetHeight: 0.64,
    elevation: 0.18,
    impactCueMs: 430,
    previewYaw: -0.68,
    walkTimeScale: 1.25,
    notes:
      "Enxame de morcegos em voo visual sincronizado com investida em nuvem sobre o alvo.",
  }),
  lote04Token({
    id: "bison",
    label: "Bisão",
    size: "large",
    targetHeight: 1.38,
    impactCueMs: 530,
    previewYaw: -0.74,
    walkTimeScale: 1.02,
    heavyImpactShake: 0.24,
    notes:
      "Bisão Grande (2×2) de corcova lanosa maciça, barba escura, chifres curvos e chifrada frontal.",
  }),
  lote04Token({
    id: "boar",
    label: "Javali",
    size: "medium",
    targetHeight: 0.68,
    impactCueMs: 455,
    previewYaw: -0.74,
    walkTimeScale: 1.14,
    notes:
      "Javali selvagem Médio (1×1) de crina eriçada, presas curvas de marfim e investida de chifrada.",
  }),
  lote04Token({
    id: "cachalot-whale",
    label: "Cachalote",
    size: "gargantuan",
    targetHeight: 1.66,
    impactCueMs: 600,
    previewYaw: -0.84,
    walkTimeScale: 0.86,
    heavyImpactShake: 0.36,
    notes:
      "Cachalote Imenso (4×4) em nado visual com cabeça quadrada cicatrizada e mandíbula dentada.",
  }),
  lote04Token({
    id: "camel",
    label: "Camelo",
    size: "large",
    targetHeight: 1.54,
    impactCueMs: 515,
    previewYaw: -0.78,
    walkTimeScale: 1.0,
    notes:
      "Dromedário Grande (2×2) de corcova única, manta desértica, pescoço curvo e mordida frontal.",
  }),
  lote04Token({
    id: "crocodile",
    label: "Crocodilo",
    size: "medium",
    targetHeight: 0.48,
    impactCueMs: 460,
    previewYaw: -0.82,
    walkTimeScale: 1.0,
    notes:
      "Crocodilo Médio (1×1) de placas dorsais blindadas, cauda longa e bote de mandíbula.",
  }),
  lote04Token({
    id: "crocodile-giant",
    label: "Crocodilo gigante",
    size: "huge",
    targetHeight: 0.96,
    impactCueMs: 540,
    previewYaw: -0.82,
    walkTimeScale: 0.94,
    heavyImpactShake: 0.28,
    notes:
      "Crocodilo pré-histórico Enorme (3×3) com osteodermas pronunciados, presas salientes e bote.",
  }),
];
