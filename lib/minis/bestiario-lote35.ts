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

interface Lote35Spec {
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

const SPECS: readonly Lote35Spec[] = [
  {
    id: "monkey",
    label: "Macaco",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.44,
    impactCueMs: 415,
    previewYaw: -0.72,
    walkTimeScale: 1.2,
    notes: "Primata arborícola Miúdo de máscara facial clara, orelhas arredondadas, cauda preênsil enrolada e mordida ágil (~0,415 s).",
  },
  {
    id: "owl",
    label: "Coruja",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa (voo)",
    targetHeight: 0.46,
    impactCueMs: 420,
    previewYaw: -0.68,
    walkTimeScale: 1.16,
    embeddedFlight: true,
    notes: "Rapinante noturno Miúdo com disco facial claro, tufos auriculares, olhos dourados, voo silencioso embutido e garras (~0,420 s).",
  },
  {
    id: "pony",
    label: "Pônei",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 450,
    previewYaw: -0.76,
    walkTimeScale: 1.1,
    notes: "Equídeo Médio compacto alazão de crina clara, sela leve de montaria e golpe de casco (~0,450 s).",
  },
  {
    id: "pony-war",
    label: "Pônei de guerra",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.76,
    walkTimeScale: 1.12,
    notes: "Pônei de cavalaria Médio com testeira metálica, barda carmesim-aço, sela de combate e pisoteio de casco (~0,455 s).",
  },
  {
    id: "porpoise",
    label: "Boto",
    size: "medium",
    footprintLabel: "Médio · 1×1 (nado)",
    targetHeight: 0.62,
    impactCueMs: 440,
    previewYaw: -0.78,
    walkTimeScale: 1.15,
    embeddedFlight: true,
    notes: "Cetáceo aquático Médio cinza-ardósia com ventre prateado, nadadeira dorsal curva, cauda horizontal e investida (~0,440 s).",
  },
  {
    id: "rat",
    label: "Rato",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.3,
    impactCueMs: 405,
    previewYaw: -0.78,
    walkTimeScale: 1.24,
    notes: "Roedor familiar Miúdo pardo-castanho de proporções naturais, orelhas rosadas e cauda longa e fina (~0,405 s).",
  },
  {
    id: "raven",
    label: "Corvo",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa (voo)",
    targetHeight: 0.44,
    impactCueMs: 415,
    previewYaw: -0.68,
    walkTimeScale: 1.2,
    embeddedFlight: true,
    notes: "Corvídeo negro iridescente Miúdo de bico reto robusto, asas largas em voo embutido e ataque de garras (~0,415 s).",
  },
  {
    id: "snake-small-viper",
    label: "Víbora pequena",
    size: "small",
    footprintLabel: "Pequeno · 1×1",
    targetHeight: 0.46,
    impactCueMs: 425,
    previewYaw: -0.74,
    walkTimeScale: 1.14,
    notes: "Serpente peçonhenta Pequena oliva com losangos dorsais escuros, cabeça triangular, presas e bote rápido (~0,425 s).",
  },
  {
    id: "snake-tiny-viper",
    label: "Víbora minúscula",
    size: "tiny",
    footprintLabel: "Miúdo · ½ casa",
    targetHeight: 0.34,
    impactCueMs: 405,
    previewYaw: -0.74,
    walkTimeScale: 1.2,
    notes: "Serpente coral Miúda de anéis rubro-dourado-obsidiana, espiral compacta e bote veloz (~0,405 s).",
  },
  {
    id: "toad",
    label: "Sapo",
    size: "diminutive",
    footprintLabel: "Diminuto · < 1×1",
    targetHeight: 0.3,
    impactCueMs: 400,
    previewYaw: -0.72,
    walkTimeScale: 1.15,
    notes: "Anfíbio familiar Diminuto verde-musgo verrugoso com papo claro inflável, olhos saltados dourados e salto com língua (~0,400 s).",
  },
];

export const BESTIARIO_LOTE35_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
