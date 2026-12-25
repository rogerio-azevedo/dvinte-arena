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

interface Lote18Spec {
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

const SPECS: readonly Lote18Spec[] = [
  {
    id: "ghast",
    label: "Necrófago",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 445,
    previewYaw: -0.68,
    notes: "Carniçal superior encurvado de pele verde-acinzentada, garras longas, mandíbula escancarada e aura pútrida (~0,445 s).",
  },
  {
    id: "gray-render-zombie",
    label: "Zumbi de rasgador cinzento",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 530,
    previewYaw: -0.72,
    notes: "Cadáver corcunda de rasgador cinzento com seis olhos amarelados, crista dorsal, costelas expostas e garras pesadas (~0,53 s).",
  },
  {
    id: "greater-shadow",
    label: "Sombra maior",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.14,
    impactCueMs: 470,
    previewYaw: -0.7,
    embeddedFlight: true,
    notes: "Sombra incorpórea coroada por chifres de fumaça abissal, manto amplo sombrio e olhos violeta-incandescentes (~0,47 s).",
  },
  {
    id: "minotaur-zombie",
    label: "Zumbi de minotauro",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.74,
    impactCueMs: 525,
    previewYaw: -0.72,
    notes: "Minotauro reanimado de pele pútrida, chifres amplos, costelas à mostra e machado grande oxidado (~0,525 s).",
  },
  {
    id: "ogre-zombie",
    label: "Zumbi de ogro",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 520,
    previewYaw: -0.7,
    notes: "Cadáver maciço de ogro acinzentado com farrapos rasgados, costelas expostas e clava grande (~0,52 s).",
  },
  {
    id: "owlbear-skeleton",
    label: "Esqueleto de urso-coruja",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.66,
    impactCueMs: 510,
    previewYaw: -0.72,
    notes: "Esqueleto bípede de urso-coruja com crânio de bico curvo, costelas expostas e garras ósseas (~0,51 s).",
  },
  {
    id: "shadow",
    label: "Sombra",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 1.0,
    impactCueMs: 450,
    previewYaw: -0.68,
    embeddedFlight: true,
    notes: "Silhueta sombria esguia flutuante com névoa negra, olhos azul-gélidos e garras incorpóreas (~0,45 s).",
  },
  {
    id: "troglodyte-zombie",
    label: "Zumbi de troglodita",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 465,
    previewYaw: -0.68,
    notes: "Troglodita reptiliano morto-vivo com focinho, cauda escamosa, costelas à mostra e clava (~0,465 s).",
  },
  {
    id: "troll-skeleton",
    label: "Esqueleto de troll",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.7,
    impactCueMs: 515,
    previewYaw: -0.72,
    notes: "Esqueleto esguio e corcunda de troll com orelhas pontudas, garras ósseas longas e olhos verde-tóxicos (~0,515 s).",
  },
  {
    id: "vampire-spawn",
    label: "Cria de vampiro",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 460,
    previewYaw: -0.68,
    notes: "Vampiro pálido aristocrático de capa negra com gola alta carmesim, olhos rubros, presas e investida de garras (~0,46 s).",
  },
];

export const BESTIARIO_LOTE18_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
