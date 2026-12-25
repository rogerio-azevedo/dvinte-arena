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

interface Lote09Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  elevation?: number;
  embeddedFlight?: boolean;
  notes: string;
}

const SPECS: readonly Lote09Spec[] = [
  {
    id: "frost-worm",
    label: "Verme do gelo",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.92,
    impactCueMs: 560,
    previewYaw: -0.76,
    notes: "Verme glacial segmentado com cristas de gelo cristalino, boca circular dentada e bote (~0,56 s).",
  },
  {
    id: "girallon",
    label: "Girallon",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.62,
    impactCueMs: 505,
    previewYaw: -0.68,
    notes: "Gorila branco feroz de quatro braços articulados e corte duplo com garras (~0,505 s).",
  },
  {
    id: "gorgon",
    label: "Górgona",
    size: "large",
    footprintLabel: "Grande · 2×2 (quadrúpede)",
    targetHeight: 1.46,
    impactCueMs: 530,
    previewYaw: -0.74,
    notes: "Touro couraçado de placas de ferro rebitadas, narinas esmeralda fumegantes e chifrada (~0,53 s).",
  },
  {
    id: "gray-glutton",
    label: "Glutão cinzento",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (quadrúpede)",
    targetHeight: 1.72,
    impactCueMs: 545,
    previewYaw: -0.74,
    notes: "Besta quadrúpede couraçada de dorso blindado cinzento e mordida esmagadora (~0,545 s).",
  },
  {
    id: "gray-render",
    label: "Rasgador cinzento",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.68,
    impactCueMs: 525,
    previewYaw: -0.68,
    notes: "Predador bípede corcunda cinza-ardósia com seis olhos amarelos e mordida/rasgo (~0,525 s).",
  },
  {
    id: "hellwasp-swarm",
    label: "Enxame de vespas infernais",
    size: "diminutive",
    footprintLabel: "Diminuto · 1×1 (enxame)",
    targetHeight: 0.44,
    impactCueMs: 420,
    elevation: 0.22,
    previewYaw: -0.58,
    notes: "Enxame voador de onze vespas infernais negras e laranja-brasa com avanço coletivo (~0,42 s).",
  },
  {
    id: "hippogriff",
    label: "Hipogrifo",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.54,
    impactCueMs: 490,
    previewYaw: -0.74,
    embeddedFlight: true,
    notes: "Híbrido alado de águia e cavalo com voo embutido no clipe Walk e garras dianteiras (~0,49 s).",
  },
  {
    id: "hoary-steed",
    label: "Corcel grisalho",
    size: "large",
    footprintLabel: "Grande · 2×2 (montaria)",
    targetHeight: 1.6,
    impactCueMs: 515,
    previewYaw: -0.74,
    notes: "Corcel feérico glacial branco-prateado com crina cristalina azulada e coice/casco (~0,515 s).",
  },
  {
    id: "kraken",
    label: "Kraken",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4 (nado)",
    targetHeight: 2.38,
    impactCueMs: 600,
    previewYaw: -0.72,
    notes: "Nado visual rente à base (y = 0), titã abissal com manto espinhoso e dez tentáculos farpados (~0,60 s).",
  },
  {
    id: "krenshar",
    label: "Krenshar",
    size: "medium",
    footprintLabel: "Médio · 1×1 (quadrúpede)",
    targetHeight: 0.72,
    impactCueMs: 440,
    previewYaw: -0.68,
    notes: "Predador felino esguio de crânio facial exposto em marfim e rubro com bote ágil (~0,44 s).",
  },
];

export const BESTIARIO_LOTE09_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  ...(spec.elevation !== undefined ? { elevation: spec.elevation } : {}),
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
  },
  impactCueMs: spec.impactCueMs,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
