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

interface Lote38Spec {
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

const SPECS: readonly Lote38Spec[] = [
  {
    id: "formian-worker",
    label: "Formiano operário",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.64,
    impactCueMs: 430,
    previewYaw: -0.74,
    walkTimeScale: 1.16,
    notes: "Extraplanar centauroide formiga Pequeno de quitina carmesim, quatro patas inferiores, dois braços operários e mandíbulas (~0,430 s).",
  },
  {
    id: "tiefling-1st-level-warrior",
    label: "Tiferino guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 440,
    previewYaw: -0.68,
    walkTimeScale: 1.12,
    notes: "Guerreiro tiferino Médio de pele rubra escura, chifres curvos, cauda infernal, olhos âmbar, rapieira e broquel (~0,440 s).",
  },
  {
    id: "elan-1st-level-warrior",
    label: "Elan guerreiro de 1º nível",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 445,
    previewYaw: -0.68,
    walkTimeScale: 1.1,
    notes: "Guerreiro elan psiônico Médio com runas ciano nas têmporas, lamelar azul-prata, martelo de guerra e escudo (~0,445 s).",
  },
  {
    id: "brain-mole",
    label: "Toupeira cerebral",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.3,
    impactCueMs: 410,
    previewYaw: -0.76,
    walkTimeScale: 1.18,
    notes: "Fera mágica psiônica Miúda com patas escavadoras largas, focinho estrelado rosado e crista cerebral violeta brilhante (~0,410 s).",
  },
  {
    id: "stirge",
    label: "Stirge",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa (voo)",
    targetHeight: 0.42,
    impactCueMs: 415,
    previewYaw: -0.68,
    walkTimeScale: 1.24,
    embeddedFlight: true,
    notes: "Fera mágica alada Miúda de corpo ferrugem, quatro asas membranosas, garras preênseis e probóscide longa perfurante (~0,415 s).",
  },
  {
    id: "animated-object-tiny",
    label: "Objeto animado minúsculo",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.42,
    impactCueMs: 420,
    previewYaw: -0.7,
    walkTimeScale: 1.18,
    notes: "Construto Miúdo: candelabro/lanterna encantada de latão com pernas articuladas, chama âmbar viva e investida (~0,420 s).",
  },
  {
    id: "kobold-zombie",
    label: "Zumbi de kobold",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.56,
    impactCueMs: 445,
    previewYaw: -0.72,
    walkTimeScale: 0.94,
    notes: "Morto-vivo reptiliano Pequeno encurvado de escamas verde-acinzentadas, costelas expostas, olhos necróticos e garras (~0,445 s).",
  },
  {
    id: "brachyurus",
    label: "Brachyurus",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.48,
    impactCueMs: 470,
    previewYaw: -0.76,
    walkTimeScale: 1.14,
    notes: "Predador lupino épico Grande de juba obsidiana-prata, crista dorsal serrilhada, presas de sabre e garras dilacerantes (~0,470 s).",
  },
  {
    id: "prismasaurus",
    label: "Prismasaurus",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.35,
    impactCueMs: 520,
    previewYaw: -0.76,
    walkTimeScale: 0.98,
    notes: "Terópode cristalino épico Enorme recoberto por placas prismáticas iridescentes (ciano, magenta, ouro e esmeralda) e mordida colosal (~0,520 s).",
  },
  {
    id: "sirrush",
    label: "Sirrush",
    size: "large",
    footprintLabel: "Grande · 2×2",
    targetHeight: 1.56,
    impactCueMs: 475,
    previewYaw: -0.76,
    walkTimeScale: 1.12,
    notes: "Quimera dracônica épica Grande de escamas dourado-âmbar, patas dianteiras leoninas, garras traseiras de águia, pescoço serpentino e chifres (~0,475 s).",
  },
];

export const BESTIARIO_LOTE38_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
  id: spec.id,
  label: spec.label,
  displayName: spec.label,
  url: `/minis/tokens/monsters/${spec.id}.glb`,
  kind: "embedded",
  size: spec.size,
  footprintLabel: spec.footprintLabel,
  scale: Number((spec.targetHeight / BASE_HEIGHT[spec.size]).toFixed(4)),
  targetHeight: spec.targetHeight,
  previewYaw: spec.previewYaw ?? -0.72,
  embeddedFlight: spec.embeddedFlight,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: spec.impactCueMs,
  walkTimeScale: spec.walkTimeScale ?? 1.1,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
