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

interface Lote20Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  embeddedFlight?: boolean;
  notes: string;
}

const SPECS: readonly Lote20Spec[] = [
  {
    id: "clay-golem",
    label: "Golem de barro",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.76,
    impactCueMs: 530,
    previewYaw: -0.7,
    notes: "Construto maciço de argila e terracota com runa frontal incandescente e punhos esmagadores (~0,53 s).",
  },
  {
    id: "flesh-golem",
    label: "Golem de carne",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.74,
    impactCueMs: 525,
    previewYaw: -0.7,
    notes: "Colosso costurado de retalhos anatômicos, pinos de aço no pescoço, olhos elétricos e golpes pesados (~0,525 s).",
  },
  {
    id: "homunculus",
    label: "Homúnculo",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (voo)",
    targetHeight: 0.48,
    impactCueMs: 410,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Familiar alquímico alado com orelhas pontudas, asas de morcego, cauda sinuosa e mordida venenosa (~0,41 s).",
  },
  {
    id: "psion-killer",
    label: "Mata-psions",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.78,
    impactCueMs: 520,
    previewYaw: -0.72,
    notes: "Construto cristalino facetado em ametista e ciano psiônico com espinhos dorsais e punhos de cristal (~0,52 s).",
  },
  {
    id: "retriever",
    label: "Recuperador",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.08,
    impactCueMs: 555,
    previewYaw: -0.74,
    notes: "Aracnídeo construto abissal de ferro e bronze com seis patas articuladas, quatro olhos elementais e foices frontais (~0,555 s).",
  },
  {
    id: "zelekhut",
    label: "Zelekhut",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.76,
    impactCueMs: 525,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Inevitável centauro mecânico dourado com asas metálicas articuladas e corrente com cravos (~0,525 s).",
  },
  {
    id: "annis",
    label: "Annis",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.7,
    impactCueMs: 510,
    previewYaw: -0.7,
    notes: "Megera gigante azul-ardósia encurvada com cabeleira desgrenhada, xale esfarrapado e garras de ferro (~0,51 s).",
  },
  {
    id: "centaur",
    label: "Centauro",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 515,
    previewYaw: -0.74,
    notes: "Guerreiro centauro de corpo equino castanho, túnica florestal, espada longa e broquel (~0,515 s).",
  },
  {
    id: "derro",
    label: "Derro",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.74,
    impactCueMs: 430,
    previewYaw: -0.68,
    notes: "Humanoide subterrâneo de pele azul-pálida, cabelos amarelados revoltos, olhos leitosos e espada curta (~0,43 s).",
  },
  {
    id: "doppelganger",
    label: "Duplicante",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Metamorfo esguio cinza-argila sem feições faciais, olhos amarelo-pálidos e contorno em mutação (~0,455 s).",
  },
];

export const BESTIARIO_LOTE20_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
    rangedContact: "Attack",
  },
  impactCueMs: spec.impactCueMs,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
