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

interface Lote42Spec {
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

const SPECS: readonly Lote42Spec[] = [
  {
    id: "frost-giant-jarl-8th-level-blackguard",
    label: "Jarl gigante do gelo guarda negro de 8º nível",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.88,
    impactCueMs: 505,
    previewYaw: -0.7,
    walkTimeScale: 1.0,
    notes: "Jarl gigante do gelo guarda negro Grande em armadura enegrecida com chifres prateados, barba branca trançada, manto sombrio e machado grande rúnico profano (~0,505 s).",
  },
  {
    id: "atropal",
    label: "Atropal",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.66,
    impactCueMs: 485,
    previewYaw: -0.72,
    walkTimeScale: 1.02,
    embeddedFlight: true,
    notes: "Abominação morta-viva Grande em levitação sem pernas, silhueta pálido-violácea cercada por anéis de energia negativa rubra e garras de toque necrótico (~0,485 s).",
  },
  {
    id: "demilich",
    label: "Demilich",
    size: "diminutive",
    footprintLabel: "Diminuto · 1×1 (voo)",
    targetHeight: 0.44,
    impactCueMs: 410,
    previewYaw: -0.68,
    walkTimeScale: 1.18,
    embeddedFlight: true,
    notes: "Crânio flutuante Diminuto em escala real incrustado de gemas aprisionadoras de almas (rubis, safiras e esmeraldas) rodeado de centelhas arcanas orbitantes (~0,410 s).",
  },
  {
    id: "hunefer",
    label: "Hunefer",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.7,
    walkTimeScale: 1.08,
    notes: "Faraó morto-vivo épico Médio enfaixado em linho carbonizado negro e ouro antigo, nemés funerário dourado, olhos rubros amaldiçoados e punhos necróticos (~0,455 s).",
  },
  {
    id: "lavawight",
    label: "Aparição de lava",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.0,
    impactCueMs: 450,
    previewYaw: -0.7,
    walkTimeScale: 1.1,
    notes: "Morto-vivo épico Médio de ossos carbonizados e obsidiana trincada com caixa torácica, órbitas e garras ardendo em magma incandescente (~0,450 s).",
  },
  {
    id: "mummy-lord-10th-level-cleric",
    label: "Senhor múmia clérigo de 10º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.68,
    walkTimeScale: 0.96,
    notes: "Sumo-sacerdote múmia Médio com peitoral turquesa e ouro, coroa faraônica alta, bandagens desérticas, olhos esmeralda malditos e cajado-cajado sagrado (~0,455 s).",
  },
  {
    id: "nightcrawler",
    label: "Rastejador noturno",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 2.95,
    impactCueMs: 540,
    previewYaw: -0.74,
    walkTimeScale: 0.94,
    notes: "Nightshade verme titânico Imenso sem pernas, anéis quitinosos negro-violeta erguidos em arco, boca circular dentada, olhos ultravioleta e ferrão caudal (~0,540 s).",
  },
  {
    id: "nightwalker",
    label: "Andarilho noturno",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.42,
    impactCueMs: 520,
    previewYaw: -0.7,
    walkTimeScale: 0.96,
    notes: "Nightshade humanoide sombrio Enorme negro-abissal de crânio coroado por chifres serrilhados, olhos violeta-espectrais, manto rasgado de trevas e garras esmagadoras (~0,520 s).",
  },
  {
    id: "nightwing",
    label: "Asa noturna",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.24,
    impactCueMs: 515,
    previewYaw: -0.68,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Nightshade predador alado Enorme semelhante a morcego-arraia abissal sem pernas humanoides, envergadura sombria negra-violeta, presas afiadas e cauda farpada (~0,515 s).",
  },
  {
    id: "shadow-of-the-void",
    label: "Sombra do vazio",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.7,
    impactCueMs: 480,
    previewYaw: -0.7,
    walkTimeScale: 1.08,
    embeddedFlight: true,
    notes: "Morto-vivo incorpóreo épico Grande envolto em manto de vazio absoluto com véu translúcido azul-gélido, olhos de frio estelar e garras de toque congelante (~0,480 s).",
  },
];

export const BESTIARIO_LOTE42_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
