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

interface Lote21Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  embeddedFlight?: boolean;
  rangedBow?: boolean;
  notes: string;
}

const SPECS: readonly Lote21Spec[] = [
  {
    id: "green-hag",
    label: "Bruxa verde",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Megera pantanosa verde-musgo de cabelos negros desgrenhados, nariz adunco e garras encurvadas (~0,455 s).",
  },
  {
    id: "grimlock",
    label: "Grimlock",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 465,
    previewYaw: -0.68,
    notes: "Humanoide subterrâneo cego de pele cinza-pedra sem olhos, mandíbula forte e machado de batalha (~0,465 s).",
  },
  {
    id: "harpy-archer-7th-level-fighter",
    label: "Harpia arqueira guerreira de 7º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.12,
    impactCueMs: 470,
    previewYaw: -0.7,
    embeddedFlight: true,
    rangedBow: true,
    notes: "Harpia alada de elite com armadura de couro, asas emplumadas e arco composto com socket Arrow_Origin (~0,47 s).",
  },
  {
    id: "phthisic",
    label: "Phthisic",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.68,
    impactCueMs: 515,
    previewYaw: -0.7,
    notes: "Predador psiônico corcunda azul-acinzentado com mandíbula escancarada, crista violeta e garras longas (~0,515 s).",
  },
  {
    id: "sahuagin",
    label: "Sahuagin",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 450,
    previewYaw: -0.7,
    notes: "Demônio marinho escamoso verde-abissal com crista dorsal serrilhada, cauda de tubarão e garras (~0,45 s).",
  },
  {
    id: "sea-hag",
    label: "Bruxa marinha",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.0,
    impactCueMs: 455,
    previewYaw: -0.68,
    notes: "Bruxa afogada turquesa-pálida coberta de algas marinhas, olhar horrendo e garras afiadas (~0,455 s).",
  },
  {
    id: "unbodied",
    label: "Incorpóreo",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.06,
    impactCueMs: 455,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Cérebro psiônico luminoso flutuante envolto em filamentos etéreos ciano e ametista (~0,455 s).",
  },
  {
    id: "aboleth-psionic",
    label: "Aboleth psiônico",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.85,
    impactCueMs: 555,
    previewYaw: -0.76,
    notes: "Aberração aquática enorme com três olhos verticais magenta, crista psiônica ciano e quatro tentáculos (~0,555 s).",
  },
  {
    id: "athach",
    label: "Athach",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.34,
    impactCueMs: 570,
    previewYaw: -0.72,
    notes: "Aberração gigante de três braços (um brotando do centro do peito), presas inferiores e estrela-da-manhã (~0,57 s).",
  },
  {
    id: "choker",
    label: "Estrangulador",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.76,
    impactCueMs: 430,
    previewYaw: -0.68,
    notes: "Aberração cavernícola agachada com braços-tentáculos elásticos alongados que se projetam para estrangular (~0,43 s).",
  },
];

export const BESTIARIO_LOTE21_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  attack: spec.rangedBow ? "bow" : "melee",
  clips: {
    idle: "Idle",
    walk: "Walk",
    hit: "Hit",
    death: "Death",
  },
  attackClips: spec.rangedBow
    ? {
        melee: "Attack",
        natural: "Attack",
        ranged: "Attack",
      }
    : {
        melee: "Attack",
        natural: "Attack",
        rangedContact: "Attack",
      },
  impactCueMs: spec.impactCueMs,
  ...(spec.rangedBow ? { projectileSocket: "Arrow_Origin", projectileReleaseMs: spec.impactCueMs } : {}),
  monsterIds: [spec.id],
  notes: spec.notes,
}));
