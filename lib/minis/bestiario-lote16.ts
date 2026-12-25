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

interface Lote16Spec {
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

const SPECS: readonly Lote16Spec[] = [
  {
    id: "giant-ant-worker",
    label: "Formiga gigante operária",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.72,
    impactCueMs: 435,
    previewYaw: -0.7,
    notes: "Formiga operária quitinosa marrom-avermelhada com antenas, 6 patas articuladas e mordida (~0,435 s).",
  },
  {
    id: "giant-ant-queen",
    label: "Formiga gigante rainha",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.08,
    impactCueMs: 495,
    previewYaw: -0.74,
    notes: "Rainha formiga gigante carmesim-dourada de abdômen real dilatado e mandíbulas pesadas (~0,495 s).",
  },
  {
    id: "giant-ant-soldier",
    label: "Formiga gigante soldado",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.8,
    impactCueMs: 455,
    previewYaw: -0.7,
    notes: "Formiga soldado obsidiana-rubra de cabeça couraçada e enormes mandíbulas serrilhadas (~0,455 s).",
  },
  {
    id: "centipede-swarm",
    label: "Enxame de centopeias",
    size: "diminutive",
    footprintLabel: "Diminuto · 1×1 (enxame)",
    targetHeight: 0.42,
    impactCueMs: 410,
    previewYaw: -0.66,
    notes: "Massa fervilhante de 7 centopeias carmesim e ocre serpenteando rente ao solo (~0,41 s).",
  },
  {
    id: "giant-bee",
    label: "Abelha gigante",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 0.88,
    impactCueMs: 445,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Abelha gigante dourada e negra com asas translúcidas em voo embutido e ferrão abdominal (~0,445 s).",
  },
  {
    id: "giant-bombardier-beetle",
    label: "Besouro-bombardeiro gigante",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.78,
    impactCueMs: 450,
    previewYaw: -0.7,
    notes: "Besouro metálico azul-escuro e laranja-brasa com élitros arredondados e glândula caudal luminosa (~0,45 s).",
  },
  {
    id: "giant-praying-mantis",
    label: "Louva-a-deus gigante",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.56,
    impactCueMs: 500,
    previewYaw: -0.72,
    notes: "Louva-a-deus verde-esmeralda erguido com cabeça triangular, asas dobradas e garras raptoriais (~0,50 s).",
  },
  {
    id: "giant-stag-beetle",
    label: "Besouro-veado gigante",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.12,
    impactCueMs: 505,
    previewYaw: -0.72,
    notes: "Besouro-veado mogno e obsidiana couraçado com gigantescas galhadas mandibulares (~0,505 s).",
  },
  {
    id: "giant-wasp",
    label: "Vespa gigante",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.38,
    impactCueMs: 490,
    previewYaw: -0.72,
    embeddedFlight: true,
    notes: "Vespa predadora listrada de amarelo e negro com cintura fina, voo embutido e ferrão (~0,49 s).",
  },
  {
    id: "locust-swarm",
    label: "Enxame de gafanhotos",
    size: "diminutive",
    footprintLabel: "Diminuto · 1×1 (enxame · voo)",
    targetHeight: 0.56,
    impactCueMs: 415,
    previewYaw: -0.66,
    embeddedFlight: true,
    notes: "Nuvem rodopiante de 8 gafanhotos verde-oliva e ouro em voo embutido (~0,415 s).",
  },
];

export const BESTIARIO_LOTE16_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
