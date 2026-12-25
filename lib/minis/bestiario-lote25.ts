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

interface Lote25Spec {
  id: string;
  label: string;
  size: Size;
  footprintLabel: string;
  targetHeight: number;
  impactCueMs: number;
  previewYaw?: number;
  notes: string;
}

const SPECS: readonly Lote25Spec[] = [
  {
    id: "phantom-fungus",
    label: "Fungo fantasma",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.92,
    impactCueMs: 445,
    previewYaw: -0.7,
    notes: "Fungo espectral translúcido esverdeado-pálido com bocarra dentada brilhante e quatro raízes ágeis (~0,445 s).",
  },
  {
    id: "shrieker",
    label: "Gritador",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.94,
    impactCueMs: 440,
    previewYaw: -0.68,
    notes: "Cogumelo gigante roxo-manchado com lamelas acústicas pulsantes que dilatam no grito de alarme (~0,44 s).",
  },
  {
    id: "tendriculos",
    label: "Tendriculos",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.22,
    impactCueMs: 560,
    previewYaw: -0.74,
    notes: "Colosso vegetal musgoso de casca retorcida, bocarra espinhosa no tronco e dois braços-chicote de cipós (~0,56 s).",
  },
  {
    id: "treant",
    label: "Ente",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.38,
    impactCueMs: 575,
    previewYaw: -0.72,
    notes: "Árvore ancestral ambulante de carvalho nodoso, copa densa de folhagem esmeralda, olhos âmbar e punhos de galhos (~0,575 s).",
  },
  {
    id: "udoroot",
    label: "Udoroot",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 2.08,
    impactCueMs: 550,
    previewYaw: -0.7,
    notes: "Planta psiônica subterrânea com seis coroas florais violeta-luminosas erguidas de um monte de raízes (~0,55 s).",
  },
  {
    id: "violet-fungus",
    label: "Fungo violeta",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 455,
    previewYaw: -0.72,
    notes: "Cogumelo carnívoro violeta-escuro com chapéu estriado e quatro tentáculos venenosos que chicoteiam (~0,455 s).",
  },
  {
    id: "black-pudding",
    label: "Pudim negro",
    size: "huge",
    footprintLabel: "Enorme · 3×3",
    targetHeight: 1.72,
    impactCueMs: 530,
    previewYaw: -0.68,
    notes: "Massa amorfa cáustica de piche negro lustroso com bolhas borbulhantes e dois pseudópodes ácidos (~0,53 s).",
  },
  {
    id: "elder-black-pudding",
    label: "Pudim negro ancião",
    size: "gargantuan",
    footprintLabel: "Imenso · 4×4",
    targetHeight: 2.48,
    impactCueMs: 590,
    previewYaw: -0.72,
    notes: "Pudim negro gargantuesco milenar com veios cáusticos púrpura-esmeralda, restos corroídos e três pseudópodes colossais (~0,59 s).",
  },
  {
    id: "gray-ooze",
    label: "Gosma cinzenta",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.72,
    impactCueMs: 430,
    previewYaw: -0.66,
    notes: "Limosa cinza-ardósia mimética de rocha úmida com borda translúcida e pseudópode corrosivo (~0,43 s).",
  },
  {
    id: "dryad",
    label: "Dríade",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 0.96,
    impactCueMs: 440,
    previewYaw: -0.68,
    notes: "Fada da floresta de pele clara amadeirada, vestido de folhas esmeralda, cabelos de outono e adaga folhear (~0,44 s).",
  },
];

export const BESTIARIO_LOTE25_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
