import { ARENA_SCENARIOS } from "@/lib/game/scenarios";
import {
  AERIAL_ARENA_ENEMY_SPAWNS,
  AERIAL_ARENA_MAP,
  AERIAL_ARENA_PARTY_SPAWNS,
} from "@/lib/game/arena-aerial-map";
import {
  VERTICAL_ARENA_ENEMY_SPAWNS,
  VERTICAL_ARENA_MAP,
  VERTICAL_ARENA_PARTY_SPAWNS,
} from "@/lib/game/arena-vertical-map";
import {
  CAMPAIGN_BATTLE_SCENERY,
  type CampaignBattlePreset,
} from "@/lib/minis/campaign-battle-presets";
import type { BoardScenePreset } from "@/lib/minis/caravan-scenery";
import type { ArenaMap, Position } from "@/lib/rules/types";
import {
  LIGHT_SOURCE_PRESETS,
  type AmbientLightLevel,
  type LightSource,
} from "@/lib/rules/vision";
import { CAMPFIRE_CELL, CAMPFIRE_CLEARING_MAP } from "@/lib/tabletop/scene";

export interface GmMapPreset {
  id: string;
  name: string;
  category: "vertical" | "camp" | "valdoria" | "arena";
  description: string;
  hasVerticality: boolean;
  map: ArenaMap;
  scenePreset?: BoardScenePreset;
  defaultAmbientLight: AmbientLightLevel;
  defaultLightSources: LightSource[];
  defaultPartySpawns: Position[];
  defaultEnemySpawns: Position[];
}

const VALDORIA_LABELS: Record<CampaignBattlePreset, { name: string; desc: string }> = {
  "valdoria-ch02-ambush": {
    name: "Estrada do Moinho (Emboscada)",
    desc: "Muros baixos de pedra, rochas e arvoredo na beira da estrada.",
  },
  "valdoria-ch02-tome": {
    name: "Pátio da Serraria",
    desc: "Caixas, barris e cercas de madeira ao redor da serraria.",
  },
  "valdoria-ch02-capataz": {
    name: "Interior do Moinho",
    desc: "Tabuado, pilares e muretas quebradas para combate fechado.",
  },
  "valdoria-ch03-patrol": {
    name: "Entrada das Minas de Cobre",
    desc: "Trilhos, escoras de madeira e escombros na boca da mina.",
  },
  "valdoria-ch03-ronda": {
    name: "Galeria da Mina",
    desc: "Corredores estreitos com escoras, barris e rochas.",
  },
  "valdoria-ch03-guardian": {
    name: "Câmara do Cofre Subterrâneo",
    desc: "Salão com pilares, mesa quebrada e baú ao fundo.",
  },
  "valdoria-ch04-skeletons": {
    name: "Salão da Cripta",
    desc: "Colunas de pedra, urnas funerárias e arcos sombrios.",
  },
  "valdoria-ch04-ghouls": {
    name: "Corredor da Cripta",
    desc: "Passagem estreita com paredes partidas e colunas.",
  },
  "valdoria-ch05-gallery": {
    name: "Galeria das Correntes (Sob a Ponte)",
    desc: "Corredor subterrâneo 20×14 com curvas em L opacas, pilares e duas câmaras em breu real.",
  },
  "valdoria-ch05-blockade": {
    name: "Ponte dos Exilados (Posto de Passagem)",
    desc: "Passarela de pedra 18×12 sob penumbra, com pilares e carroça de cobertura.",
  },
  "valdoria-ch05-captain": {
    name: "Arquivo do Capitão (Casa de Pedágio)",
    desc: "Interior 18×12 parcialmente escuro com corredores paralelos e flancos acessíveis.",
  },
  "valdoria-ch06-scouts": {
    name: "Trilha das Raízes (Emboscada na Mata)",
    desc: "Mata antiga 18×12 sob penumbra, com crista elevada de raízes (1,5 m) e manchas de teia.",
  },
  "valdoria-ch06-rescue": {
    name: "Abrigo do Curandeiro (Clareira das Ervas)",
    desc: "Clareira 18×12 dividida entre passarela elevada de raízes ao norte e baixada sul.",
  },
  "valdoria-ch06-predator": {
    name: "Ninho da Tecelã das Raízes",
    desc: "Oco ancestral 20×14 com terraço elevado norte, pilares de cobertura, corredor sul e zonas de teia.",
  },
  "valdoria-ch07-bats": {
    name: "Passagem dos Ecos (Garganta de Pedra)",
    desc: "Desfiladeiro 18×12 para combate aéreo, com arco de pedra baixo (teto 6 m), esporão escalável (3 m) e cascalho solto.",
  },
  "valdoria-ch07-gargoyles": {
    name: "Altar das Doze Sentinelas (Desfiladeiro)",
    desc: "Passagem rochosa 20×14 com galeria coberta (teto 6 m), Terraço dos Pedreiros (1,5 m) e Pedestal das Sentinelas (3 m).",
  },
  "valdoria-ch08-orcs": {
    name: "Pátio da Fortaleza de Racha-Pedra",
    desc: "Pátio 18×12 com muralha elevada (1,5 m), guarita (3 m), arqueiros orcs e cobertura de caixotes.",
  },
  "valdoria-ch08-ogre": {
    name: "Câmara de Racha-Pedra (Fortaleza da Serra)",
    desc: "Salão abobadado 20×14 com pilares largos para porte 2×2, Galeria de Serviço (1,5 m) e Balcão do Guindaste (3 m).",
  },
  "valdoria-ch09-ochre": {
    name: "Câmara de Manutenção (Aquedutos Submersos)",
    desc: "Galeria úmida 18×12 com passarela seca elevada (1,5 m), plataforma das comportas (3 m) e canais rasos.",
  },
  "valdoria-ch09-cube": {
    name: "Reservatório do Cubo Gelatinoso (Aquedutos)",
    desc: "Reservatório amplo 20×14 para criatura Enorme 3×3, com passarela seca norte (1,5 m / 3 m) e vertedouros rasos.",
  },
  "valdoria-ch10-gate": {
    name: "Barricada do Bairro Baixo (Valdória Sitiada)",
    desc: "Rua fechada 18×12 sob crepúsculo com passarela de guardas (1,5 m), guarita (3 m) e barricadas.",
  },
  "valdoria-ch10-spectres": {
    name: "Praça do Campanário (Valdória Sitiada)",
    desc: "Praça monumental 20×14 com Arcada do Mercado (teto 6 m), Degraus do Campanário (1,5 m) e Plinto Duplo (3 m).",
  },
  "valdoria-ch11-bronze": {
    name: "Salão dos Autômatos (Campanário de Bronze)",
    desc: "Salão 18×12 de bronze com Galeria das Cordas (1,5 m), púlpito (3 m) e engrenagens caídas.",
  },
  "valdoria-ch11-sineiro": {
    name: "Câmara do Sino Rachado (Campanário de Bronze)",
    desc: "Salão monumental 20×14 sob o sino partido com Coro de Bronze (1,5 m), Palanque (3 m) e pilares de cobertura.",
  },
  "valdoria-ch12-shades": {
    name: "Limiar dos Alicerces (Fenda Sob Valdória)",
    desc: "Galeria profunda 18×12 com Arco Antigo (teto 6 m), Terraço dos Alicerces (1,5 m), Monólito (3 m) e fissuras.",
  },
  "valdoria-ch12-guardian": {
    name: "Coração do Abismo (Fenda Sob Valdória)",
    desc: "Caverna ampla 20×14 para criatura Enorme 3×3, com Anel de Bronze norte (1,5 m / 3 m), pilares largos e fissuras.",
  },
};

export const GM_MAP_PRESET_CATEGORY_LABELS: Record<GmMapPreset["category"], string> = {
  camp: "Acampamento & Exploração",
  vertical: "Verticalidade & Elevação",
  arena: "Arenas Genéricas",
  valdoria: "Biblioteca de Cenários (Valdória)",
};

export function defaultGridSpawns(
  width: number,
  height: number,
  walls: readonly string[],
  side: "left" | "right",
): Position[] {
  const blocked = new Set(walls);
  const cols =
    side === "left"
      ? [2, 3, 1, 4, 0]
      : [width - 3, width - 4, width - 2, width - 5, width - 1];
  const out: Position[] = [];
  for (const x of cols) {
    for (let y = 1; y < height - 1; y += 2) {
      if (x >= 0 && x < width && !blocked.has(`${x},${y}`)) {
        out.push({ x, y });
      }
      if (out.length >= 8) return out;
    }
  }
  if (out.length < 8) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!blocked.has(`${x},${y}`) && !out.some((p) => p.x === x && p.y === y)) {
          out.push({ x, y });
          if (out.length >= 8) return out;
        }
      }
    }
  }
  return out;
}

const VALDORIA_PRESETS: GmMapPreset[] = (
  Object.entries(CAMPAIGN_BATTLE_SCENERY) as Array<[CampaignBattlePreset, (typeof CAMPAIGN_BATTLE_SCENERY)[CampaignBattlePreset]]>
).map(([id, spec]) => {
  const walls = spec.walls.map((w) => w.blockedCell).filter((cell): cell is string => Boolean(cell));
  const meta = VALDORIA_LABELS[id];
  const isUnderground =
    id.startsWith("valdoria-ch03-") ||
    id.startsWith("valdoria-ch04-") ||
    id === "valdoria-ch05-gallery" ||
    id === "valdoria-ch05-captain";
  const isDusk =
    id === "valdoria-ch05-blockade" ||
    id.startsWith("valdoria-ch06-") ||
    id.startsWith("valdoria-ch07-") ||
    id.startsWith("valdoria-ch08-") ||
    id.startsWith("valdoria-ch09-") ||
    id.startsWith("valdoria-ch10-") ||
    id.startsWith("valdoria-ch11-") ||
    id.startsWith("valdoria-ch12-");
  return {
    id,
    name: meta.name,
    category: "valdoria",
    description: meta.desc,
    hasVerticality: false,
    scenePreset: id,
    defaultAmbientLight: isUnderground ? "darkness" : isDusk ? "dim" : "bright",
    defaultLightSources: [],
    map: {
      width: spec.width,
      height: spec.height,
      walls,
      scenarioName: meta.name,
    },
    defaultPartySpawns: defaultGridSpawns(spec.width, spec.height, walls, "left"),
    defaultEnemySpawns: defaultGridSpawns(spec.width, spec.height, walls, "right"),
  };
});

const ARENA_PRESETS: GmMapPreset[] = ARENA_SCENARIOS.map((scenario) => {
  const walls = ["7,5", "7,6", "8,5", "8,6"];
  return {
    id: `arena-${scenario.id}`,
    name: `Arena · ${scenario.name}`,
    category: "arena",
    description: `Tabuleiro 16×12 com cobertura central em ${scenario.name.toLowerCase()}.`,
    hasVerticality: false,
    defaultAmbientLight: "bright",
    defaultLightSources: [],
    map: {
      width: 16,
      height: 12,
      walls,
      background: scenario.background,
      scenarioName: scenario.name,
    },
    defaultPartySpawns: defaultGridSpawns(16, 12, walls, "left"),
    defaultEnemySpawns: defaultGridSpawns(16, 12, walls, "right"),
  };
});

export const GM_MAP_PRESETS: readonly GmMapPreset[] = [
  {
    id: "aerial-dragon",
    name: "Arena Aérea (Teto 36 m, Arcos e Torre)",
    category: "vertical",
    description:
      "Tabuleiro 16×12 preparado para voo e combate aéreo (teto 36 m, arcos de 6 m, patamar com rampa e torre de 3 m).",
    hasVerticality: true,
    defaultAmbientLight: "bright",
    defaultLightSources: [],
    map: structuredClone(AERIAL_ARENA_MAP),
    defaultPartySpawns: AERIAL_ARENA_PARTY_SPAWNS.map((p) => ({ ...p })),
    defaultEnemySpawns: AERIAL_ARENA_ENEMY_SPAWNS.map((p) => ({ ...p.position })),
  },
  {
    id: "vertical-arena",
    name: "Arena Vertical (Patamar, Rampa e Torre)",
    category: "vertical",
    description:
      "Caixotes 1,2m (Escalar CD 5), patamar 1,5m com rampa caminhável e torre 3m para arqueiros.",
    hasVerticality: true,
    defaultAmbientLight: "bright",
    defaultLightSources: [],
    map: structuredClone(VERTICAL_ARENA_MAP),
    defaultPartySpawns: VERTICAL_ARENA_PARTY_SPAWNS.map((p) => ({ ...p })),
    defaultEnemySpawns: [
      ...VERTICAL_ARENA_ENEMY_SPAWNS.map((p) => ({ ...p })),
      { x: 10, y: 8 }, // torre sudeste 10 pés!
      { x: 9, y: 5 },
      { x: 11, y: 5 },
    ],
  },
  {
    id: "camp-night",
    name: "Acampamento Noturno na Clareira",
    category: "camp",
    description:
      "Fogueira central animada, iluminação noturna, formação de vigia e emboscada pela orla.",
    hasVerticality: false,
    scenePreset: "camp-night",
    defaultAmbientLight: "darkness",
    defaultLightSources: [
      {
        id: "camp-campfire",
        label: LIGHT_SOURCE_PRESETS.campfire.label,
        kind: "campfire",
        anchor: { kind: "cell", position: { ...CAMPFIRE_CELL } },
        brightFeet: LIGHT_SOURCE_PRESETS.campfire.brightFeet,
        dimFeet: LIGHT_SOURCE_PRESETS.campfire.dimFeet,
        active: true,
        colorHex: LIGHT_SOURCE_PRESETS.campfire.colorHex,
      },
    ],
    map: structuredClone(CAMPFIRE_CLEARING_MAP),
    defaultPartySpawns: [
      { x: 7, y: 3 },
      { x: 5, y: 5 },
      { x: 9, y: 5 },
      { x: 7, y: 7 },
      { x: 6, y: 6 },
      { x: 8, y: 6 },
    ],
    defaultEnemySpawns: [
      { x: 5, y: 0 },
      { x: 9, y: 0 },
      { x: 12, y: 1 },
      { x: 3, y: 1 },
      { x: 13, y: 5 },
      { x: 1, y: 5 },
    ],
  },
  ...VALDORIA_PRESETS,
  ...ARENA_PRESETS,
];

const PRESET_MAP = new Map(GM_MAP_PRESETS.map((preset) => [preset.id, preset]));

export function findGmMapPreset(id: string): GmMapPreset | null {
  return PRESET_MAP.get(id) ?? null;
}

export function getGmMapPreset(id: string): GmMapPreset {
  const preset = PRESET_MAP.get(id);
  if (!preset) {
    throw new Error(`Modelo de mapa desconhecido: ${id}`);
  }
  return preset;
}

export function hasGmMapPreset(id: string): boolean {
  return PRESET_MAP.has(id);
}
