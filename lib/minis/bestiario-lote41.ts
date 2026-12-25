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

interface Lote41Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  walkTimeScale?: number;
  embeddedFlight?: boolean;
  notes: string;
}

/**
 * Nota de deduplicação (Gate 1):
 * `werewolf-lord-dire-wolf-form` (10º ID do Lote 41 no plano) já foi coberto
 * por `LORD_WOLF_TOKEN` em `4221116` (`werewolf-lord-dire-wolf-form.glb`) e
 * é preservado sem duplicação nem sobrescrita.
 */
const SPECS: readonly Lote41Spec[] = [
  {
    id: "pit-fiend",
    label: "Diabo do fosso",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.88,
    impactCueMs: 505,
    previewYaw: -0.7,
    walkTimeScale: 1.02,
    embeddedFlight: true,
    notes: "General supremo baatezu Grande de escamas escarlates e obsidiana, chifres infernais monumentais, asas venenosas em brasa, cauda farpada e garras dilacerantes (~0,505 s).",
  },
  {
    id: "pseudonatural-troll",
    label: "Troll pseudonatural",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.74,
    impactCueMs: 485,
    previewYaw: -0.72,
    walkTimeScale: 1.04,
    notes: "Troll épico mutado pelo Reino Distante Grande em carne musgo-violeta, tentáculos ciano-magenta brotando dos ombros e garras alongadas com cacho de olhos anômalos (~0,485 s).",
  },
  {
    id: "titan",
    label: "Titã",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.42,
    impactCueMs: 525,
    previewYaw: -0.7,
    walkTimeScale: 0.96,
    notes: "Titã extraplanar clássico Enorme de pele bronzeada, couraça hoplita marfim e ouro, manto carmesim, coroa de louros e martelo de guerra monumental (~0,525 s).",
  },
  {
    id: "titan-elder",
    label: "Titã ancião",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.1,
    impactCueMs: 560,
    previewYaw: -0.7,
    walkTimeScale: 0.88,
    notes: "Titã ancião épico Colossal de porte primordial em armadura celeste de mármore e ouro estelar, barba prateada, diadema solar, manto safira e grande malho rúnico (~0,560 s).",
  },
  {
    id: "trumpet-archon",
    label: "Arconte da trombeta",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.04,
    impactCueMs: 450,
    previewYaw: -0.68,
    walkTimeScale: 1.1,
    embeddedFlight: true,
    notes: "Arauto celestial Médio de asas brancas emplumadas em voo embutido, olhos esmeralda, túnica marfim-ouro, halo radiante, trombeta dourada e montante celestial (~0,450 s).",
  },
  {
    id: "uvuudaum",
    label: "Uvuudaum",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.76,
    impactCueMs: 485,
    previewYaw: -0.74,
    walkTimeScale: 1.08,
    notes: "Horror épico Grande sem cabeça humanoide: crânio substituído por grande espigão cefálico curvo farpado marfim-carmesim, dorso crestado e braços alongados de louva-a-deus (~0,485 s).",
  },
  {
    id: "xixecal",
    label: "Xixecal",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.15,
    impactCueMs: 565,
    previewYaw: -0.72,
    walkTimeScale: 0.88,
    notes: "Abominação glacial Colossal feita de gelo eterno translúcido e núcleo de permafrost ardósia, torres glaciais nos ombros, fauce azul-gélida e garras de geleira (~0,565 s).",
  },
  {
    id: "werewolf-lord-human-form",
    label: "Senhor lobisomem em forma humana",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 450,
    previewYaw: -0.68,
    walkTimeScale: 1.08,
    notes: "Senhor licantropo em forma humana Médio envolto em manto de pele de lobo escuro, armadura enegrecida com detalhes rubros, olhos âmbar e espada bastarda pesada (~0,450 s).",
  },
  {
    id: "werewolf-lord-hybrid-form",
    label: "Senhor lobisomem em forma híbrida",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.7,
    impactCueMs: 485,
    previewYaw: -0.72,
    walkTimeScale: 1.06,
    notes: "Senhor lobisomem em forma híbrida Grande com juba negra e marcas rubras alinhadas à forma atroz, focinho lupino com presas, patas digitígradas e garras dilacerantes (~0,485 s).",
  },
];

export const BESTIARIO_LOTE41_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.7,
  embeddedFlight: spec.embeddedFlight,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 1.04,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
