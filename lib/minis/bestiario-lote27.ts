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

interface Lote27Spec {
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

const SPECS: readonly Lote27Spec[] = [
  {
    id: "magma-mephit",
    label: "Mefite do magma",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.78,
    impactCueMs: 440,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental de crosta obsidiana rachada com núcleo de lava alaranjada, asas vulcânicas e garras (~0,44 s).",
  },
  {
    id: "ooze-mephit",
    label: "Mefite do lodo",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.76,
    impactCueMs: 435,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental viscoso verde-pântano com brilho úmido, asas gotejantes de lodo e garras ácidas (~0,435 s).",
  },
  {
    id: "salt-mephit",
    label: "Mefite do sal",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.77,
    impactCueMs: 435,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental cristalino branco-giz com cristas facetadas de sal-gema, asas angulosas e garras (~0,435 s).",
  },
  {
    id: "steam-mephit",
    label: "Mefite do vapor",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.76,
    impactCueMs: 425,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental escaldante de névoa translúcida azul-branca com olhos em brasa e asas de vapor (~0,425 s).",
  },
  {
    id: "water-mephit",
    label: "Mefite da água",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.76,
    impactCueMs: 430,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Diabrete elemental aquático azul-turquesa lustroso com asas de barbatanas translúcidas e garras (~0,43 s).",
  },
  {
    id: "juvenile-arrowhawk",
    label: "Arrowhawk juvenil",
    size: "small",
    footprintLabel: "Pequeno · 1×1 (voo)",
    targetHeight: 0.74,
    impactCueMs: 420,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Ave elemental aérea juvenil de quatro asas em cruz, penas turquesa e descarga elétrica pelo bico (~0,42 s).",
  },
  {
    id: "adult-arrowhawk",
    label: "Arrowhawk adulto",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 0.98,
    impactCueMs: 455,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Ave elemental aérea adulta de quatro asas cobalto-turquesa, cauda longa e raio elétrico frontal (~0,455 s).",
  },
  {
    id: "elder-arrowhawk",
    label: "Arrowhawk ancião",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.56,
    impactCueMs: 510,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Grande ave elemental tempestuosa anciã com quatro asas imponentes, crista dourada-elétrica e arco voltaico (~0,51 s).",
  },
  {
    id: "juvenile-tojanida",
    label: "Tojanida juvenil",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.66,
    impactCueMs: 425,
    previewYaw: -0.72,
    notes: "Extraplanar aquático encouraçado juvenil com casco heptagonal azul-jade, quatro nadadeiras e duas pinças (~0,425 s).",
  },
  {
    id: "adult-tojanida",
    label: "Tojanida adulta",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.88,
    impactCueMs: 455,
    previewYaw: -0.72,
    notes: "Extraplanar aquático adulto de carapaça facetada verde-mar, cabeçorra dentada, nadadeiras e pinças serrilhadas (~0,455 s).",
  },
];

export const BESTIARIO_LOTE27_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
