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

interface Lote45Spec {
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

const SPECS: readonly Lote45Spec[] = [
  {
    id: "hoary-hunter",
    label: "Caçador grisalho",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 450,
    previewYaw: -0.68,
    walkTimeScale: 1.1,
    notes: "Fada invernal épica Média de pele gélida, manto de peles brancas e prateadas, galhada de gelo e espada longa cristalina (~0,450 s).",
  },
  {
    id: "leshay",
    label: "Leshay",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.02,
    impactCueMs: 445,
    previewYaw: -0.68,
    walkTimeScale: 1.14,
    notes: "Soberano feérico imortal Médio de cabelos prateados longos, manto violeta-estelar e par de lâminas gêmeas de luz sólida (~0,445 s).",
  },
  {
    id: "gloom",
    label: "Gloom",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    targetHeight: 1.0,
    impactCueMs: 440,
    previewYaw: -0.68,
    walkTimeScale: 1.16,
    notes: "Assassino das sombras épico Médio esguio em sudário cinza-carvão esfarrapado, máscara sombria de olhos prateados e adaga afiada pálida (~0,440 s).",
  },
  {
    id: "mu-spore",
    label: "Esporo mu",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.05,
    impactCueMs: 560,
    previewYaw: -0.72,
    walkTimeScale: 0.88,
    notes: "Fungo gigante Colossal sem pernas humanoides: chapéu cogumelo carmesim-índigo salpicado, caule-raiz maciço com boca de esporos ácida e quatro gavinhas longas (~0,560 s).",
  },
  {
    id: "treant-elder",
    label: "Ente ancião",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 4.2,
    impactCueMs: 565,
    previewYaw: -0.7,
    walkTimeScale: 0.86,
    notes: "Patriarca arbóreo primordial Colossal de tronco nodoso de carvalho escuro, barba musgosa esmeralda, copa frondosa verde-outono e grandes galhos esmagadores (~0,565 s).",
  },
  {
    id: "genius-loci",
    label: "Gênio do lugar",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.75,
    impactCueMs: 555,
    previewYaw: -0.74,
    walkTimeScale: 0.84,
    notes: "Limo-terreno senciente Colossal sem esqueleto humanoide: monte vivo ondulante de rocha, musgo e limo translúcido esmeralda com veios luminosos e dois pseudópodes titânicos (~0,555 s).",
  },
  {
    id: "devastation-beetle",
    label: "Besouro da devastação",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.85,
    impactCueMs: 560,
    previewYaw: -0.74,
    walkTimeScale: 0.9,
    notes: "Escaravelho apocalíptico Colossal de élitros obsidiana-bronze fendidos por brasa, pinças mandibulares gigantes serrilhadas e seis pernas encouraçadas (~0,560 s).",
  },
  {
    id: "devastation-centipede",
    label: "Centopeia da devastação",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.9,
    impactCueMs: 555,
    previewYaw: -0.74,
    walkTimeScale: 0.94,
    notes: "Centopeia cataclísmica Colossal de segmentos obsidiana-carmesim erguidos em arco, antenas longas, presas peçonhentas incandescentes e doze pernas articuladas (~0,555 s).",
  },
  {
    id: "devastation-scorpion",
    label: "Escorpião da devastação",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.95,
    impactCueMs: 560,
    previewYaw: -0.74,
    walkTimeScale: 0.92,
    notes: "Escorpião titânico Colossal de carapaça negra e âmbar vulcânico, tenazes colossais, oito pernas pesadas e cauda arqueada com ferrão incandescente (~0,560 s).",
  },
  {
    id: "devastation-spider",
    label: "Aranha da devastação",
    size: "colossal",
    footprintLabel: "Colossal · 6×6",
    targetHeight: 3.9,
    impactCueMs: 555,
    previewYaw: -0.74,
    walkTimeScale: 0.94,
    notes: "Aranha cataclísmica Colossal negro-escarlate de abdômen pontiagudo, oito olhos rubros brilhantes, quelíceras venenosas e oito pernas aracnídeas monumentais (~0,555 s).",
  },
];

export const BESTIARIO_LOTE45_TOKENS: MonsterToken[] = SPECS.map((spec) => ({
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
  walkTimeScale: spec.walkTimeScale ?? 0.96,
  monsterIds: [spec.id],
  notes: spec.notes,
}));
