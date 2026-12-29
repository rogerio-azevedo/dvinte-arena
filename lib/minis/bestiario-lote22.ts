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

interface Lote22Spec {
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

const SPECS: readonly Lote22Spec[] = [
  {
    id: "cloaker",
    label: "Manto vivo",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.48,
    impactCueMs: 505,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Aberração planadora semelhante a uma capa negra com fechos de marfim, olhos vermelhos e cauda chicote (~0,505 s).",
  },
  {
    id: "dark-naga",
    label: "Naga sombria",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.58,
    impactCueMs: 515,
    previewYaw: -0.72,
    notes: "Serpente enrodilhada negro-índigo de capelo sombrio, rosto pálido, olhos magenta e ferrão caudal (~0,515 s).",
  },
  {
    id: "delver",
    label: "Escavador",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.88,
    impactCueMs: 555,
    previewYaw: -0.74,
    notes: "Lesma subterrânea Enorme com carapaça segmentada e limo corrosivo. Golpe simultâneo das duas nadadeiras aos 555 ms.",
  },
  {
    id: "destrachan",
    label: "Destrachan",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 515,
    previewYaw: -0.72,
    notes: "Predador reptiliano bípede cego com orelhas acústicas triplas, bocarra sônica e garras (~0,515 s).",
  },
  {
    id: "drider",
    label: "Dríder",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.7,
    impactCueMs: 510,
    previewYaw: -0.74,
    notes: "Aberração metade drow de cabelos alvos e adaga curva, metade aranha negra gigante de seis patas (~0,51 s).",
  },
  {
    id: "ethereal-filcher",
    label: "Ladrão etéreo",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Aberração bizarra de uma única perna, quatro braços finos, um olho central dourado e bocarra (~0,455 s).",
  },
  {
    id: "folugub",
    label: "Folugub",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.78,
    impactCueMs: 440,
    previewYaw: -0.72,
    notes: "Devorador subterrâneo quadrúpede de cristais com cristas cristalinas ciano e longa língua ácida (~0,44 s).",
  },
  {
    id: "gibbering-mouther",
    label: "Boca balbuciante",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.84,
    impactCueMs: 450,
    previewYaw: -0.7,
    notes: "Massa amorfa carnosa crivada de dezenas de olhos esbugalhados, bocas dentadas e pseudópodes (~0,45 s).",
  },
  {
    id: "grick",
    label: "Grick",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Verme emboscador cinza-esverdeado erguido sobre anéis corporais com bico adunco e quatro tentáculos (~0,455 s).",
  },
  {
    id: "guardian-naga",
    label: "Naga guardiã",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.64,
    impactCueMs: 520,
    previewYaw: -0.72,
    notes: "Serpente nobre esmeralda e dourada com capelo real emplumado, rosto sereno e olhos dourados (~0,52 s).",
  },
];

export const BESTIARIO_LOTE22_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  previewYaw: spec.previewYaw ?? -0.72,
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
