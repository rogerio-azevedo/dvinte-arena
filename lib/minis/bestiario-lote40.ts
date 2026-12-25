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

interface Lote40Spec {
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

const SPECS: readonly Lote40Spec[] = [
  {
    id: "dream-larva",
    label: "Larva do sonho",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.66,
    impactCueMs: 485,
    previewYaw: -0.72,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Abominação onírica Grande sem pernas, corpo larvar negro-violeta com máscaras espectrais luminescentes, pinças e tentáculos de pesadelo em levitação (~0,485 s).",
  },
  {
    id: "formian-queen",
    label: "Formiana rainha",
    size: "large",
    footprintLabel: "Grande · 2×2 (estática)",
    targetHeight: 1.6,
    impactCueMs: 495,
    previewYaw: -0.74,
    walkTimeScale: 0.72,
    notes: "Rainha formiana Grande imóvel (deslocamento 0 m na SRD): abdômen ovígero âmbar-dourado ancorado ao solo, tórax quitinoso real e coroa psiônica; ciclo Walk estacionário sem passo indevido (~0,495 s).",
  },
  {
    id: "hecatoncheires",
    label: "Hecatônquiro",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.48,
    impactCueMs: 525,
    previewYaw: -0.7,
    walkTimeScale: 0.96,
    notes: "Abominação titânica Enorme de cem braços e cinquenta cabeças com coroa múltipla de rostos e leque radial de braços articulados empunhando montantes e armas épicas (~0,525 s). Poderes especiais épicos seguem apenas no texto SRD.",
  },
  {
    id: "horned-devil",
    label: "Diabo chifrudo",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.76,
    impactCueMs: 490,
    previewYaw: -0.7,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Baatezu Cornugon Grande carmesim-carvão com grandes chifres curvos, asas coriáceas, cauda farpada e corrente com cravos empunhada à frente (~0,490 s).",
  },
  {
    id: "hound-archon-hero-11th-level-paladin",
    label: "Herói arconte canino paladino de 11º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.04,
    impactCueMs: 455,
    previewYaw: -0.68,
    walkTimeScale: 1.08,
    notes: "Arconte canino paladino celestial Médio em armadura de placas prata e ouro com manto azul-safira, halo radiante e montante sagrado (~0,455 s).",
  },
  {
    id: "infernal",
    label: "Infernal",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.82,
    impactCueMs: 500,
    previewYaw: -0.7,
    walkTimeScale: 1.02,
    embeddedFlight: true,
    notes: "Abominação infernal épica Grande de obsidiana trincada por magma, coroa ígnea, asas vulcânicas recortadas e garras flamejantes (~0,500 s).",
  },
  {
    id: "marilith",
    label: "Marilith",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 480,
    previewYaw: -0.72,
    walkTimeScale: 1.08,
    notes: "Demônia tanar'ri Grande de torso guerreiro com seis braços empunhando espadas longas e metade inferior de serpente gigante verde-jade sinuosa sem pernas (~0,480 s).",
  },
  {
    id: "nalfeshnee",
    label: "Nalfeshnee",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.28,
    impactCueMs: 520,
    previewYaw: -0.72,
    walkTimeScale: 0.96,
    embeddedFlight: true,
    notes: "Demônio juiz abissal Enorme corpulento de cabeça de javali com presas longas, braços simiescos de garras pesadas e pequenas asas emplumadas (~0,520 s).",
  },
  {
    id: "phaethon",
    label: "Phaethon",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 3.05,
    impactCueMs: 545,
    previewYaw: -0.74,
    walkTimeScale: 0.94,
    notes: "Abominação vulcânica Imensa sem esqueleto humanoide: núcleo incandescente de magma e chama solar envolto em placas de obsidiana e pseudópodes ígneos (~0,545 s).",
  },
  {
    id: "phane",
    label: "Phane",
    size: "large",
    footprintLabel: "Grande · 2×2 (voo)",
    targetHeight: 1.68,
    impactCueMs: 475,
    previewYaw: -0.7,
    walkTimeScale: 1.08,
    embeddedFlight: true,
    notes: "Abominação temporal incorpórea Grande de silhueta sombria sem pés cercada por anéis cristalinos ciano translúcidos e garras de estase temporal (~0,475 s).",
  },
];

export const BESTIARIO_LOTE40_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
