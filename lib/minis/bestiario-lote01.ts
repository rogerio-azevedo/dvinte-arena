import type { MonsterToken } from "./monster-tokens";
import type { Size } from "@/lib/rules/types";

const SIZE_BASE_HEIGHT: Record<"medium" | "large", number> = {
  medium: 0.9,
  large: 1.5,
};

function lote01Token(spec: {
  id: string;
  label: string;
  size: "medium" | "large";
  targetHeight: number;
  impactCueMs: number;
  previewYaw: number;
  walkTimeScale?: number;
  heavyImpactShake?: number;
  notes: string;
}): MonsterToken {
  const footprintLabel: string =
    spec.size === "medium"
      ? "Médio · 1×1 (quadrúpede)"
      : "Grande · 2×2 (quadrúpede)";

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

export const BESTIARIO_LOTE01_TOKENS: MonsterToken[] = [
  lote01Token({
    id: "horse-light",
    label: "Cavalo leve",
    size: "large",
    targetHeight: 1.38,
    impactCueMs: 510,
    previewYaw: -0.78,
    walkTimeScale: 1.18,
    notes:
      "Montaria veloz alazã com crina escura, sela leve de viagem e golpe de cascos dianteiros.",
  }),
  lote01Token({
    id: "horse-heavy",
    label: "Cavalo pesado",
    size: "large",
    targetHeight: 1.48,
    impactCueMs: 550,
    previewYaw: -0.78,
    walkTimeScale: 1.0,
    heavyImpactShake: 0.14,
    notes:
      "Cavalo de tração tordilho-escuro com peito largo, arreio de colarinho e boletos peludos.",
  }),
  lote01Token({
    id: "mule",
    label: "Mula",
    size: "large",
    targetHeight: 1.28,
    impactCueMs: 500,
    previewYaw: -0.76,
    walkTimeScale: 0.96,
    notes:
      "Mula de carga pardo-acinzentada com orelhas longas, crina curta ereta, focinho claro e alforjes.",
  }),
  lote01Token({
    id: "warhorse-light",
    label: "Cavalo de guerra leve",
    size: "large",
    targetHeight: 1.44,
    impactCueMs: 515,
    previewYaw: -0.78,
    walkTimeScale: 1.15,
    heavyImpactShake: 0.16,
    notes:
      "Corcel de guerra escuro com barda de couro cravado, gualdrapa carmesim e testeira reforçada.",
  }),
  lote01Token({
    id: "warhorse-heavy",
    label: "Cavalo de guerra pesado",
    size: "large",
    targetHeight: 1.56,
    impactCueMs: 560,
    previewYaw: -0.78,
    walkTimeScale: 1.02,
    heavyImpactShake: 0.24,
    notes:
      "Destrier pesado com barda completa de aço e latão, crinal articulado e gualdrapa azul-real.",
  }),
  lote01Token({
    id: "bear-black",
    label: "Urso negro",
    size: "medium",
    targetHeight: 0.78,
    impactCueMs: 470,
    previewYaw: -0.68,
    walkTimeScale: 1.05,
    notes:
      "Urso negro Médio (1×1) de pelagem escura, focinho castanho-claro e patada erguida.",
  }),
  lote01Token({
    id: "bear-brown",
    label: "Urso pardo",
    size: "large",
    targetHeight: 1.28,
    impactCueMs: 520,
    previewYaw: -0.68,
    walkTimeScale: 0.98,
    heavyImpactShake: 0.2,
    notes:
      "Urso pardo Grande (2×2) com corcova muscular nos ombros, pelagem canela e garras curvas.",
  }),
  lote01Token({
    id: "bear-polar",
    label: "Urso polar",
    size: "large",
    targetHeight: 1.32,
    impactCueMs: 525,
    previewYaw: -0.68,
    walkTimeScale: 1.0,
    heavyImpactShake: 0.2,
    notes:
      "Urso polar ártico com pescoço mais alongado, crânio afilado, pelagem marfim e patas largas.",
  }),
  lote01Token({
    id: "dire-bear",
    label: "Urso atroz",
    size: "large",
    targetHeight: 1.48,
    impactCueMs: 545,
    previewYaw: -0.66,
    walkTimeScale: 0.94,
    heavyImpactShake: 0.28,
    notes:
      "Urso atroz pré-histórico com cristas ósseas nos ombros e dorso, presas salientes e garras longas.",
  }),
  lote01Token({
    id: "legendary-bear",
    label: "Urso lendário",
    size: "large",
    targetHeight: 1.58,
    impactCueMs: 560,
    previewYaw: -0.66,
    walkTimeScale: 1.02,
    heavyImpactShake: 0.34,
    notes:
      "Urso lendário ancestral com juba prateada, porte monumental, cicatrizes de batalha e olhar âmbar.",
  }),
];
