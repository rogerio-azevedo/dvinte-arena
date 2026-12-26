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

interface Lote44Spec {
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

const SPECS: readonly Lote44Spec[] = [
  {
    id: "umbral-blot",
    label: "Mancha umbral",
    size: "medium",
    footprintLabel: "Médio · 1×1 (voo)",
    targetHeight: 0.94,
    impactCueMs: 440,
    previewYaw: -0.7,
    walkTimeScale: 1.12,
    embeddedFlight: true,
    notes: "Esfera de aniquilação construto Média flutuante sem corpo humanoide: orbe negro absoluto envolto em anel de horizonte de eventos violeta translúcido e fragmentos gravitacionais (~0,440 s).",
  },
  {
    id: "aboleth-mage-10th-level-wizard",
    label: "Aboleth mago de 10º nível",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.12,
    impactCueMs: 510,
    previewYaw: -0.74,
    walkTimeScale: 1.0,
    embeddedFlight: true,
    notes: "Leviatã aboleth arquimago Enorme sem pernas, corpo anfíbio azul-petróleo com três olhos rubros verticais, diadema e sigilos arcanos orbitantes e quatro tentáculos frontais (~0,510 s).",
  },
  {
    id: "gibbering-orb",
    label: "Orbe balbuciante",
    size: "huge",
    footprintLabel: "Enorme · 3×3 (voo)",
    targetHeight: 2.18,
    impactCueMs: 515,
    previewYaw: -0.7,
    walkTimeScale: 1.04,
    embeddedFlight: true,
    notes: "Aberração esférica flutuante Enorme sem membros humanoides: massa carnal violácea coberta de múltiplos olhos brilhantes, pedúnculos oculares e bocas dentadas balbuciantes (~0,515 s).",
  },
  {
    id: "ha-naga",
    label: "Ha-naga",
    size: "colossal",
    footprintLabel: "Colossal · 6×6 (voo)",
    targetHeight: 3.9,
    impactCueMs: 555,
    previewYaw: -0.72,
    walkTimeScale: 0.96,
    embeddedFlight: true,
    notes: "Serpente épica Colossal alada de escamas esmeralda e ouro sem pernas, capuz de naja irradiante, rosto coroado por chifres dourados e cauda serpentina articulada (~0,555 s).",
  },
  {
    id: "hagunemnon",
    label: "Hagunemnon",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.72,
    impactCueMs: 490,
    previewYaw: -0.72,
    walkTimeScale: 1.06,
    notes: "Aberração proteica metamorfa Grande sem esqueleto fixo: massa mutante prateado-magenta brotando simultaneamente garras, presas, olhos anômalos e pseudópodes (~0,490 s).",
  },
  {
    id: "neh-thalggu",
    label: "Neh-Thalggu",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.16,
    impactCueMs: 515,
    previewYaw: -0.74,
    walkTimeScale: 1.02,
    notes: "Coletor de cérebros aracnídeo-crustáceo Enorme sobre seis pernas articuladas, dorso inchado cravejado de bolsas cerebrais rosadas translúcidas, boca larga e pinças frontais (~0,515 s).",
  },
  {
    id: "neothelid",
    label: "Neothelid",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 3.0,
    impactCueMs: 545,
    previewYaw: -0.74,
    walkTimeScale: 0.94,
    notes: "Verme aberração colossal cego Imenso sem pernas nem olhos, anéis viscosos lavanda-índigo erguidos do solo e coroados por quatro longos tentáculos faciais ao redor da fauce (~0,545 s).",
  },
  {
    id: "thorciasid",
    label: "Thorciasid",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.98,
    impactCueMs: 445,
    previewYaw: -0.72,
    walkTimeScale: 1.14,
    notes: "Caçador extraplanar insetoide Médio quadrúpede de quitina obsidiana-turquesa iridescente, cabeça crestada, olhos facetados âmbar e patas dianteiras de toque dimensional (~0,445 s).",
  },
  {
    id: "vermiurge",
    label: "Vermiurge",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.76,
    impactCueMs: 490,
    previewYaw: -0.74,
    walkTimeScale: 1.04,
    notes: "Horror insetoide centáurico Grande sobre seis pernas de escorpião negro-ferrugem com cauda peçonhenta arqueada e torso quitinoso com mandíbulas e garras (~0,490 s).",
  },
  {
    id: "worm-that-walks",
    label: "Verme que anda",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 455,
    previewYaw: -0.7,
    walkTimeScale: 1.04,
    notes: "Arquimago aberração Médio composto por um enxame contorcido de vermes rosados preenchendo vestes encapuzadas carmesim e ouro, olhos esverdeados sob o capuz e cajado retorcido (~0,455 s).",
  },
];

export const BESTIARIO_LOTE44_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  attackClips: {
    melee: "Attack", natural: "Attack", claw: "Attack",
    ...(spec.id === "gibbering-orb" && { spell: "Attack" }),
  },
  impactCueMs: spec.impactCueMs,
  ...(spec.id === "gibbering-orb" && {
    spellReleaseMs: spec.impactCueMs,
    projectileSocket: "Spell_Origin",
  }),
  walkTimeScale: spec.walkTimeScale ?? 1.04,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
