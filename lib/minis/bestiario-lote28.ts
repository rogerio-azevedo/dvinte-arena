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

interface Lote28Spec {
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

const SPECS: readonly Lote28Spec[] = [
  {
    id: "elder-tojanida",
    label: "Tojanida anciã",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.44,
    impactCueMs: 505,
    previewYaw: -0.72,
    notes: "Grande tojanida anciã de carapaça abissal azul-petróleo, pontas de coral rubi, quatro nadadeiras e pinças (~0,505 s).",
  },
  {
    id: "minor-xorn",
    label: "Xorn menor",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.72,
    impactCueMs: 430,
    previewYaw: -0.68,
    notes: "Extraplanar pétreo trilateral menor com três braços, três pernas, três olhos e bocarra no topo (~0,43 s).",
  },
  {
    id: "average-xorn",
    label: "Xorn comum",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Extraplanar da terra de simetria tripla em granito ocre-cinza com veios de topázio e garras escavadoras (~0,455 s).",
  },
  {
    id: "elder-xorn",
    label: "Xorn ancião",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.52,
    impactCueMs: 515,
    previewYaw: -0.68,
    notes: "Grande xorn ancião de basalto escuro incrustado de cristais esmeralda com três garras maciças e bocarra dentada (~0,515 s).",
  },
  {
    id: "flamebrother-salamander",
    label: "Salamandra irmã da chama",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.78,
    impactCueMs: 430,
    previewYaw: -0.7,
    notes: "Extraplanar ígneo serpentino menor de escamas cobre-rubro, crista flamejante e lança aquecida (~0,43 s).",
  },
  {
    id: "average-salamander",
    label: "Salamandra comum",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 460,
    previewYaw: -0.7,
    notes: "Ferreira ígnea serpentina de torso latão-escarlate, cauda enrolada em brasa e lança de ferro incandescente (~0,46 s).",
  },
  {
    id: "noble-salamander",
    label: "Salamandra nobre",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.62,
    impactCueMs: 520,
    previewYaw: -0.7,
    notes: "Grande salamandra nobre coroada em ouro-obsidiana com juba de chamas e tridente vulcânico incandescente (~0,52 s).",
  },
  {
    id: "abyssal-greater-basilisk",
    label: "Basilisco abissal maior",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.38,
    impactCueMs: 505,
    previewYaw: -0.74,
    notes: "Réptil demoníaco octópode de placas obsidiana-rubras, espinhos dorsais e olhar petrificante esmeralda (~0,505 s).",
  },
  {
    id: "achaierai",
    label: "Achaierai",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.68,
    impactCueMs: 525,
    previewYaw: -0.72,
    notes: "Ave infernal quadrúpede gigante de plumagem violáceo-aço, bico de ferro curvo e quatro pernas com garras (~0,525 s).",
  },
  {
    id: "avoral",
    label: "Avoral",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.02,
    impactCueMs: 450,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Guardinal celestial alado de feições de falcão, asas amplas branco-prateadas, plumagem dourada e garras (~0,45 s).",
  },
];

export const BESTIARIO_LOTE28_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
