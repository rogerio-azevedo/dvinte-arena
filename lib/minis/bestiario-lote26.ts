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

interface Lote26Spec {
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

const SPECS: readonly Lote26Spec[] = [
  {
    id: "grig",
    label: "Grig",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (voo)",
    targetHeight: 0.48,
    impactCueMs: 405,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Fada-grilo minúscula com patas saltadoras esmeralda, asas translúcidas, violino e espada curta (~0,405 s).",
  },
  {
    id: "nixie",
    label: "Nixie",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.72,
    impactCueMs: 425,
    previewYaw: -0.68,
    notes: "Fada aquática verde-mar com orelhas-nadadeiras, cabelos de algas e espada curta prateada (~0,425 s).",
  },
  {
    id: "nymph",
    label: "Ninfa",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 440,
    previewYaw: -0.68,
    notes: "Fada radiante de vestes esvoaçantes marfim-esmeralda, aura dourada nos cabelos e adaga ornamentada (~0,44 s).",
  },
  {
    id: "pixie",
    label: "Pixie",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.74,
    impactCueMs: 420,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Fada alada em pairado ágil com asas iridescentes turquesa-violeta, túnica silvestre e espada curta (~0,42 s).",
  },
  {
    id: "satyr",
    label: "Sátiro",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Fada silvestre de pernas caprinas, chifres espiralados de carneiro, flauta de Pã e cabeçada investida (~0,455 s).",
  },
  {
    id: "air-mephit",
    label: "Mefite do ar",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.76,
    impactCueMs: 425,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental aéreo azul-celeste translúcido com asas de vendaval, garras e cauda de vórtice (~0,425 s).",
  },
  {
    id: "dust-mephit",
    label: "Mefite da poeira",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.75,
    impactCueMs: 430,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental ressequido cor de areia ocre com asas esfarrapadas, chifres de duna e garras (~0,43 s).",
  },
  {
    id: "earth-mephit",
    label: "Mefite da terra",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.78,
    impactCueMs: 445,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental pétreo de granito cinza-musgo com ombros rochosos, asas de ardósia e garras pesadas (~0,445 s).",
  },
  {
    id: "fire-mephit",
    label: "Mefite do fogo",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.77,
    impactCueMs: 430,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental ígneo rubro-carvão com crista de chamas alaranjadas, asas incandescentes e garras (~0,43 s).",
  },
  {
    id: "ice-mephit",
    label: "Mefite do gelo",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.77,
    impactCueMs: 435,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental gélido azul-cristal facetado com chifres de estalactite, asas vítreas e garras congeladas (~0,435 s).",
  },
];

export const BESTIARIO_LOTE26_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
