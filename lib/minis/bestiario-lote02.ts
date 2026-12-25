import type { MonsterToken } from "./monster-tokens";
import type { Size } from "@/lib/rules/types";

const SIZE_BASE_HEIGHT: Record<"medium" | "large" | "huge", number> = {
  medium: 0.9,
  large: 1.5,
  huge: 2.15,
};

function lote02Token(spec: {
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

export const BESTIARIO_LOTE02_TOKENS: MonsterToken[] = [
  lote02Token({
    id: "cheetah",
    label: "Guepardo",
    size: "medium",
    targetHeight: 0.72,
    impactCueMs: 430,
    previewYaw: -0.76,
    walkTimeScale: 1.24,
    notes:
      "Felino veloz Médio (1×1) de corpo esguio, marcas lacrimais escuras, manchas no dorso e bote ágil.",
  }),
  lote02Token({
    id: "leopard",
    label: "Leopardo",
    size: "medium",
    targetHeight: 0.78,
    impactCueMs: 455,
    previewYaw: -0.76,
    walkTimeScale: 1.12,
    notes:
      "Leopardo Médio (1×1) compacto com pelagem dourada, rosetas escuras e bote de garras/mordida.",
  }),
  lote02Token({
    id: "lion",
    label: "Leão",
    size: "large",
    targetHeight: 1.18,
    impactCueMs: 495,
    previewYaw: -0.72,
    walkTimeScale: 1.04,
    heavyImpactShake: 0.16,
    notes:
      "Leão Grande (2×2) de pelagem fulva, juba volumosa castanho-escura e cauda com tufo.",
  }),
  lote02Token({
    id: "tiger",
    label: "Tigre",
    size: "large",
    targetHeight: 1.24,
    impactCueMs: 505,
    previewYaw: -0.74,
    walkTimeScale: 1.04,
    heavyImpactShake: 0.18,
    notes:
      "Tigre Grande (2×2) laranja-queimado com listras negras contínuas, focinho claro e patada de bote.",
  }),
  lote02Token({
    id: "dire-lion",
    label: "Leão atroz",
    size: "large",
    targetHeight: 1.42,
    impactCueMs: 530,
    previewYaw: -0.7,
    walkTimeScale: 0.98,
    heavyImpactShake: 0.24,
    notes:
      "Leão atroz pré-histórico com juba eriçada de placas ósseas, presas alongadas e olhar âmbar.",
  }),
  lote02Token({
    id: "dire-tiger",
    label: "Tigre atroz",
    size: "large",
    targetHeight: 1.46,
    impactCueMs: 540,
    previewYaw: -0.72,
    walkTimeScale: 0.98,
    heavyImpactShake: 0.28,
    notes:
      "Tigre atroz dente-de-sabre com presas curvas salientes, crista dorsal óssea e listras espessas.",
  }),
  lote02Token({
    id: "legendary-tiger",
    label: "Tigre lendário",
    size: "large",
    targetHeight: 1.56,
    impactCueMs: 550,
    previewYaw: -0.72,
    walkTimeScale: 1.08,
    heavyImpactShake: 0.32,
    notes:
      "Tigre lendário ancestral de pelagem marfim-prateada, listras índigo-negras, colar de juba e presas longas.",
  }),
  lote02Token({
    id: "deinonychus",
    label: "Deinonychus",
    size: "medium",
    targetHeight: 0.92,
    impactCueMs: 470,
    previewYaw: -0.82,
    walkTimeScale: 1.2,
    notes:
      "Predador bípede emplumado Médio (1×1) com crista rubra, cauda rígida e golpe de garra-foice.",
  }),
  lote02Token({
    id: "megaraptor",
    label: "Megaraptor",
    size: "large",
    targetHeight: 1.48,
    impactCueMs: 540,
    previewYaw: -0.82,
    walkTimeScale: 1.12,
    heavyImpactShake: 0.28,
    notes:
      "Megaraptor Grande (2×2) de escamas ardósia-carmesim, crista óssea e enormes garras-foice.",
  }),
  lote02Token({
    id: "elasmosaurus",
    label: "Elasmossauro",
    size: "huge",
    targetHeight: 1.78,
    impactCueMs: 560,
    previewYaw: -0.84,
    walkTimeScale: 0.96,
    heavyImpactShake: 0.22,
    notes:
      "Plesiossauro marinho Enorme (3×3) com quatro nadadeiras e pescoço longo sinuoso em bote de mordida.",
  }),
];
