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

interface Lote31Spec {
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

const SPECS: readonly Lote31Spec[] = [
  {
    id: "hellcat",
    label: "Gato infernal",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.32,
    impactCueMs: 500,
    previewYaw: -0.74,
    notes: "Felino infernal espectral translúcido em contorno âmbar-brasa com olhos flamejantes e garras fantasmais (~0,50 s).",
  },
  {
    id: "hezrou",
    label: "Hezrou",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 525,
    previewYaw: -0.72,
    notes: "Demônio-sapo abissal parrudo de pele verrucosa verde-musgo e carmesim, espinhos dorsais e bocarra ampla (~0,525 s).",
  },
  {
    id: "hound-archon",
    label: "Arconte canino",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Paladino celestial de cabeça canina em armadura aço-prata, tabardo azul-real e montante sagrada (~0,455 s).",
  },
  {
    id: "howler",
    label: "Uivador",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.38,
    impactCueMs: 505,
    previewYaw: -0.74,
    notes: "Fera extraplanar quadrúpede de Pandemônio em pelagem índigo-ardósia com juba densa de espinhos ósseos (~0,505 s).",
  },
  {
    id: "ice-devil",
    label: "Diabo do gelo",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 530,
    previewYaw: -0.72,
    notes: "Gelugon insectoide gigante de carapaça azul-gelo facetada, cauda segmentada congelante e lança de cristal (~0,53 s).",
  },
  {
    id: "imp",
    label: "Diabrete",
    size: "tiny",
    footprintLabel: "Miúdo · 1×1 (voo)",
    targetHeight: 0.48,
    impactCueMs: 405,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete infernal rubro miúdo com chifres curvos, asas de morcego e cauda com ferrão venenoso (~0,405 s).",
  },
  {
    id: "janni",
    label: "Jann",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.0,
    impactCueMs: 450,
    previewYaw: -0.68,
    notes: "Gênio mortal dos elementos em vestes safira-ouro, turbante adornado e cimitarra curva reluzente (~0,45 s).",
  },
  {
    id: "lantern-archon",
    label: "Arconte da lanterna",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.72,
    impactCueMs: 420,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Esfera celestial flutuante de luz dourado-branca com anéis concêntricos e feixe de raio luminoso (~0,42 s).",
  },
  {
    id: "leonal",
    label: "Leonal",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.06,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Guardinal celestial leonino de juba dourada majestosa, manto marfim-ouro e garras ferozes (~0,455 s).",
  },
  {
    id: "lillend",
    label: "Lillend",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.62,
    impactCueMs: 520,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Musa celestial serpentina com cauda enrolada esmeralda-ouro, grandes asas iridescentes, harpa e espada curta (~0,52 s).",
  },
];

export const BESTIARIO_LOTE31_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
