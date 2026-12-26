import { combinedEl, crPower, getMonster } from "@/lib/data/srd";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import type { CharacterBuild } from "@/lib/rules/types";
import type { CampaignEncounterSpec, CampaignSettings } from "./types";
import type { PlannedEncounterUnit } from "./encounter";

export const DIFFICULTIES = [
  { id: "explorer", label: "Explorador", multiplier: 0.65, description: "Menor pressão, foco na história." },
  { id: "adventurer", label: "Aventureiro", multiplier: 1, description: "Desafio padrão." },
  { id: "heroic", label: "Heroico", multiplier: 1.4, description: "Exige tática e coordenação." },
  { id: "nightmare", label: "Pesadelo", multiplier: 2, description: "Desafio extremo; derrotas são esperadas." },
] as const;
export const DEFAULT_CAMPAIGN_SETTINGS: CampaignSettings = { version: 1, difficulty: "adventurer", startingLevel: 1 };
export function parseCampaignSettings(raw: unknown): CampaignSettings | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Partial<CampaignSettings>;
  if (s.version !== 1 || !DIFFICULTIES.some(d => d.id === s.difficulty) || !Number.isInteger(s.startingLevel) || s.startingLevel! < 1 || s.startingLevel! > 20) return undefined;
  return { version: 1, difficulty: s.difficulty!, startingLevel: s.startingLevel! };
}

const TIERS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const FAMILIES = [
  "wolf",
  "goblin-1st-level-warrior",
  "kobold-1st-level-warrior",
  "hobgoblin-1st-level-warrior",
  "human-warrior-skeleton",
  "ghoul",
  "orc-1st-level-warrior",
  "monstrous-spider-small",
  "monstrous-spider-medium",
  "monstrous-spider-large",
  "dire-bat",
  "gargoyle",
  "ogre",
  "ochre-jelly",
  "gelatinous-cube",
  "human-commoner-zombie",
  "spectre",
  "human-warrior",
] as const;
const CRYPT_TIERS = [0.25, 1/3, ...TIERS] as const;
const ORC_TIERS = [0.25, ...TIERS] as const;
const SPIDER_TIERS = [0.25, ...TIERS] as const;
const GORGE_TIERS = [0.25, ...TIERS] as const;
const OGRE_TIERS = [0.5, ...TIERS.slice(1)] as const;
const OOZE_TIERS = [0.5, ...TIERS.slice(1)] as const;
const CITY_TIERS = [0.25, ...TIERS] as const;
const BELL_TIERS = [0.5, ...TIERS.slice(1)] as const;
const isCryptFamily = (id:string) => id === "human-warrior-skeleton" || id === "ghoul";
const isOrcFamily = (id:string) => id === "orc-1st-level-warrior";
const isSpiderFamily = (id:string) =>
  id === "monstrous-spider-small" ||
  id === "monstrous-spider-medium" ||
  id === "monstrous-spider-large";
const isGorgeFamily = (id:string) => id === "dire-bat" || id === "gargoyle";
const isOgreFamily = (id:string) => id === "ogre";
const isOozeFamily = (id:string) => id === "ochre-jelly" || id === "gelatinous-cube";
const isCityUndeadFamily = (id:string) => id === "human-commoner-zombie" || id === "spectre";
const isBellSineiroFamily = (id:string) => id === "human-warrior";
type Family = typeof FAMILIES[number];
const labels: Record<Family, string> = {
  wolf: "Lobo",
  "goblin-1st-level-warrior": "Goblin",
  "kobold-1st-level-warrior": "Kobold",
  "hobgoblin-1st-level-warrior": "Hobgoblin Capataz",
  "human-warrior-skeleton": "Esqueleto da vigília",
  ghoul: "Carniçal da cripta",
  "orc-1st-level-warrior": "Orc Guerreiro",
  "monstrous-spider-small": "Rastreadora das Raízes",
  "monstrous-spider-medium": "Aranha da Teia",
  "monstrous-spider-large": "A Tecelã das Raízes",
  "dire-bat": "Morcego Atroz",
  gargoyle: "Gárgula Sentinela",
  ogre: "Racha-Pedra",
  "ochre-jelly": "Gelatina Ocre",
  "gelatinous-cube": "Cubo do Reservatório",
  "human-commoner-zombie": "Zumbi da Praça",
  spectre: "Espectro do Campanário",
  "human-warrior": "Odran, o Último Sineiro",
};

/** Variantes autorais da cripta: ossos rachados, carniçal com garras. Sem DR plana
 * que inviabilize grupos de nível baixo e sem paralisia/ghoul fever não suportadas.
 * Constituição não escala em morto-vivo. A ND é estimativa da campanha, não SRD. */
function cryptMonster(base:MonsterDef,cr:number):MonsterDef {
  if(!CRYPT_TIERS.includes(cr))throw new Error("Variante de morto-vivo inválida.");
  const ghoul=base.id==="ghoul",level=Math.max(1,cr);
  const weak=cr<1;
  const strength=weak ? cr<=.25?9:11 : Math.min(32,12+Math.floor(level*.88));
  const dex=weak?10:Math.min(24,11+Math.floor(level*.58));
  const attack=ghoul ? {...base.attacks[0]!,id:"claw",name:"Garras",kind:"natural" as const,damage:cr<=.5?"1d3":level>=14?"3d6":level>=6?"2d6":"1d4",damageType:"slashing" as const,critRange:20,critMultiplier:2,attackBonus:0,damageBonus:0,trip:false} :
    {...base.attacks[0]!,name:"Cimitarra",damage:cr<=.25?"1d4":level>=14?"3d6":level>=6?"2d6":"1d6",attackBonus:0,damageBonus:0,trip:false};
  return {...base,cr,abilities:{...base.abilities,str:strength,dex},hp:weak?(cr<=.25?4:cr<.5?5:7):Math.round((level+(ghoul?1:0))*6.5),
    bab:weak?0:Math.floor(level*.85),armorBonus:weak?0:Math.min(7,Math.floor(level/3)),
    shieldBonus:ghoul||weak?0:base.shieldBonus,naturalArmor:weak?0:Math.min(13,1+Math.floor(level*.62)),
    saves:{fort:Math.floor(level/3),ref:Math.floor(level/3)+Math.floor((dex-10)/2),will:2+Math.floor(level/2)},
    attacks:[attack],naturalSlots:undefined,abilitiesSpec:undefined,damageReduction:0,spellResistance:0,specialAttacksText:undefined,specialQualitiesText:undefined};
}
/** Variantes autorais da Ponte dos Exilados: Orc guerreiro/batedor e Capitão Orc com machado.
 * Mantém Darkvision 60 ft. real da ficha SRD e evita arqueiro/ataques especiais fictícios. */
function orcMonster(base: MonsterDef, cr: number, isCaptain: boolean): MonsterDef {
  if (!ORC_TIERS.includes(cr)) throw new Error("Variante de orc inválida.");
  const level = Math.max(1, cr);
  const weak = cr < 0.5;
  const strength = weak
    ? 14
    : Math.min(34, Math.max(base.abilities.str, (isCaptain ? 15 : 13) + Math.floor(level * 0.85)));
  const constitution = weak
    ? 10
    : Math.min(30, Math.max(base.abilities.con, (isCaptain ? 13 : 11) + Math.floor(level * 0.7)));
  const dex = weak ? 10 : Math.min(22, Math.max(base.abilities.dex, 11 + Math.floor(level / 4)));
  const conMod = Math.floor((constitution - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);
  const hd = weak ? 1 : Math.max(1, level + (isCaptain ? 1 : 0));
  const hp = weak
    ? (isCaptain ? 5 : 4)
    : cr === 0.5 && !isCaptain
      ? base.hp
      : Math.max(base.hp + (isCaptain ? 3 : 0), Math.round(hd * (5.5 + conMod)));
  const bab = weak ? 0 : Math.max(base.bab, Math.floor(level));
  const armorBonus = weak
    ? (isCaptain ? 3 : 2)
    : Math.max(base.armorBonus + (isCaptain ? 1 : 0), Math.min(10, (isCaptain ? 4 : 3) + Math.floor(level / 3)));
  const naturalArmor = weak ? 0 : Math.min(8, Math.floor(level / 4) + (isCaptain && level >= 2 ? 1 : 0));
  const axeDamage = weak ? "1d6" : level >= 14 ? "3d6" : level >= 6 ? "2d6" : "1d8";
  const falchionDamage = weak ? "1d6" : level >= 14 ? "3d6" : level >= 6 ? "2d6" : "2d4";
  const attack = isCaptain
    ? {
        id: "battleaxe",
        name: "Machado de Batalha",
        kind: "melee" as const,
        damage: axeDamage,
        damageType: "slashing" as const,
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      }
    : {
        ...base.attacks[0]!,
        id: "falchion",
        name: "Machado de Guerra",
        kind: "melee" as const,
        damage: falchionDamage,
        damageType: "slashing" as const,
        attackBonus: weak ? 0 : base.attacks[0]!.attackBonus + Math.floor(level / 5),
        damageBonus: weak ? 0 : base.attacks[0]!.damageBonus + Math.floor(level / 4),
      };
  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, con: constitution, dex },
    hp,
    bab,
    armorBonus,
    shieldBonus: 0,
    naturalArmor,
    saves: {
      fort: 2 + Math.floor(hd / 2) + conMod,
      ref: Math.floor(hd / 3) + Math.floor((dex - 10) / 2),
      will: Math.floor(hd / 3) + wisMod,
    },
    attacks: [attack],
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Variantes autorais da Floresta Esquecida: Rastreadoras (escaramuçadoras ágeis),
 * Aranhas da Teia (controladoras com teia à distância) e a semichefe A Tecelã das Raízes
 * (Grande 2×2, alcance 3 m, veneno e teia executáveis no motor SRD, sem inflar apenas PV). */
function spiderMonster(base: MonsterDef, cr: number, isWeaver: boolean): MonsterDef {
  if (!SPIDER_TIERS.includes(cr)) throw new Error("Variante de aranha inválida.");
  const isLarge = base.id === "monstrous-spider-large";
  const isSmall = base.id === "monstrous-spider-small";
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = weak
    ? isLarge
      ? 12
      : isSmall
        ? 8
        : 10
    : Math.min(
        34,
        (isLarge ? 13 : isSmall ? 10 : 11) + Math.floor(level * (isLarge ? 0.9 : 0.72)),
      );
  const dex = weak
    ? isLarge
      ? 15
      : 16
    : Math.min(28, (isSmall ? 17 : 16) + Math.floor(level * 0.45));
  const constitution = weak
    ? isLarge
      ? 11
      : 10
    : Math.min(28, (isLarge ? 12 : 11) + Math.floor(level * 0.65));
  const conMod = Math.floor((constitution - 10) / 2);
  const dexMod = Math.floor((dex - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);

  const hd = weak
    ? isLarge
      ? 2
      : 1
    : Math.max(2, Math.round(level * (isWeaver ? 1.5 : 1.25)) + (isWeaver ? 1 : 0));
  const hp = weak
    ? cr <= 0.25
      ? isLarge
        ? 7
        : 4
      : isLarge
        ? 10
        : isSmall
          ? 5
          : 7
    : Math.max(
        isLarge ? (cr === 1 ? 15 : base.hp + (isWeaver ? 4 : 0)) : base.hp,
        Math.round(hd * (4.5 + Math.max(0, conMod))),
      );
  const bab = weak ? (isLarge ? 1 : 0) : Math.max(1, Math.floor(hd * 0.75));
  const naturalArmor = weak
    ? isLarge
      ? 1
      : 0
    : Math.min(14, (isLarge ? 2 : isSmall ? 0 : 1) + Math.floor(level * (isWeaver ? 0.6 : 0.5)));

  const biteDamage = weak
    ? isLarge
      ? "1d6"
      : isSmall
        ? "1d4"
        : "1d6"
    : isLarge
      ? level >= 15
        ? "3d6"
        : level >= 10
          ? "2d8"
          : level >= 6
            ? "2d6"
            : "1d8"
      : isSmall
        ? level >= 12
          ? "2d4"
          : level >= 6
            ? "1d6"
            : "1d4"
        : level >= 14
          ? "2d8"
          : level >= 8
            ? "2d6"
            : level >= 4
              ? "1d8"
              : "1d6";

  const baseAttack = base.attacks[0]!;
  const bite = {
    ...baseAttack,
    id: "bite",
    name: "Mordida",
    kind: "natural" as const,
    damage: biteDamage,
    damageType: "piercing" as const,
    reachFeet: isLarge ? 10 : 5,
    attackBonus: weak ? 0 : Math.floor(level / 5),
    damageBonus: weak ? 0 : Math.floor(level / 5),
  };

  const saveDc = Math.min(26, 10 + Math.floor(cr * 0.75) + (isWeaver ? 1 : 0));
  const poisonDice = cr < 1 ? "1d3" : cr < 4 ? "1d4" : cr < 10 ? "1d6" : "1d8";
  const abilitiesSpec: NonNullable<MonsterDef["abilitiesSpec"]> = [
    {
      id: `${base.id}-poison`,
      name: isWeaver ? "Veneno da Tecelã" : "Veneno de Aranha",
      trigger: "on-hit",
      cost: "free-on-hit",
      attackIds: ["bite"],
      effect: {
        kind: "poison",
        save: "fort",
        saveDc,
        ability: "str",
        abilityDamageDice: poisonDice,
      },
    },
  ];
  // Médias e a Tecelã controlam o terreno à distância com Teia; Pequenas atuam como escaramuçadoras de flanco.
  if (!isSmall) {
    abilitiesSpec.push({
      id: `${base.id}-web`,
      name: isWeaver ? "Teia das Raízes" : "Teia",
      trigger: "active",
      cost: "standard",
      uses: { max: 8, refresh: "encounter" },
      cooldownRounds: isWeaver ? 2 : 3,
      effect: {
        kind: "web",
        rangeFeet: 50,
        entangleEscapeDc: saveDc,
        durationRounds: 5,
      },
    });
  }

  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, dex, con: constitution },
    hp,
    bab,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor,
    reachFeet: isLarge ? 10 : 5,
    saves: {
      fort: 2 + Math.floor(hd / 2) + conMod,
      ref: Math.floor(hd / 3) + dexMod,
      will: Math.floor(hd / 3) + wisMod,
    },
    attacks: [bite],
    abilitiesSpec,
    tacticalProfile: isSmall ? "skirmisher" : "controller",
    damageReduction: 0,
    spellResistance: 0,
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Variantes autorais do Desfiladeiro (Cap. 07): Morcegos Atrozes (Grande 2×2, voo bom 12 m)
 * e Gárgulas Sentinelas (Médio 1×1, voo médio 18 m, ataque total natural). Calibra RD/mágico por faixa
 * de ND para nunca travar grupos de nível baixo sem armas mágicas. */
function gorgeMonster(base: MonsterDef, cr: number, isSentinelLeader: boolean): MonsterDef {
  if (!GORGE_TIERS.includes(cr)) throw new Error("Variante do desfiladeiro inválida.");
  const isGargoyle = base.id === "gargoyle";
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = weak
    ? isGargoyle
      ? 12
      : 13
    : Math.min(34, (isGargoyle ? 13 : 14) + Math.floor(level * (isSentinelLeader ? 0.88 : 0.78)));
  const dex = weak
    ? isGargoyle
      ? 12
      : 16
    : Math.min(28, (isGargoyle ? 13 : 18) + Math.floor(level * 0.42));
  const constitution = weak
    ? 12
    : Math.min(30, (isGargoyle ? 14 : 13) + Math.floor(level * 0.68));
  const conMod = Math.floor((constitution - 10) / 2);
  const dexMod = Math.floor((dex - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);

  const hd = weak ? (isSentinelLeader ? 2 : 1) : Math.max(2, Math.round(level * (isSentinelLeader ? 1.45 : 1.25)) + (isGargoyle ? 1 : 0));
  const hp = weak
    ? cr <= 0.25
      ? 6
      : isSentinelLeader
        ? 11
        : 8
    : cr === 1
      ? isSentinelLeader
        ? 16
        : 13
      : Math.max(
          cr >= base.cr ? base.hp : 14,
          Math.round(hd * (4.5 + Math.max(1, conMod))),
        );
  const bab = weak ? (isSentinelLeader ? 1 : 0) : Math.max(1, Math.floor(hd * 0.85));
  const naturalArmor = weak
    ? isGargoyle
      ? 2
      : 1
    : Math.min(14, (isGargoyle ? 3 : 2) + Math.floor(level * 0.55));
  const dr = !isGargoyle ? 0 : cr < 4 ? 0 : cr < 7 ? 5 : 10;

  const attacks = isGargoyle
    ? (weak ? base.attacks.slice(0, 2) : base.attacks).map((atk) => ({
        ...atk,
        damage:
          atk.id.startsWith("claw")
            ? level >= 12
              ? "1d8"
              : level >= 6
                ? "1d6"
                : "1d4"
            : level >= 14
              ? "2d6"
              : level >= 8
                ? "1d8"
                : "1d6",
        attackBonus: weak ? 0 : atk.attackBonus + Math.floor(level / 5),
        damageBonus: weak ? 0 : atk.damageBonus + Math.floor(level / 5),
      }))
    : [
        {
          ...base.attacks[0]!,
          id: "bite",
          name: "Mordida",
          kind: "natural" as const,
          damage: weak ? "1d6" : level >= 14 ? "2d8" : level >= 7 ? "2d6" : "1d8",
          damageType: "piercing" as const,
          reachFeet: 5,
          attackBonus: weak ? 0 : Math.floor(level / 5),
          damageBonus: weak ? 0 : Math.floor(level / 5),
        },
      ];

  const attackIds = new Set(attacks.map((a) => a.id));
  const naturalSlots = base.naturalSlots?.filter((s) => attackIds.has(s.attackId));

  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, dex, con: constitution },
    hp,
    bab,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor,
    damageReduction: dr,
    damageReductionBypass: dr > 0 ? "magic" : undefined,
    spellResistance: 0,
    saves: {
      fort: Math.floor(hd / (isGargoyle ? 3 : 2)) + 2 + conMod,
      ref: 2 + Math.floor(hd / 2) + dexMod,
      will: Math.floor(hd / 2) + 2 + wisMod,
    },
    attacks,
    naturalSlots,
    tacticalProfile: isGargoyle ? "brute" : "skirmisher",
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Variante autoral do Orc Arqueiro (Torre de Racha-Pedra, Cap. 08): usa o token dedicado
 * `orc-arqueiro.glb` com arco longo à distância (e espada curta reserva no corpo a corpo). */
function orcArcherMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!ORC_TIERS.includes(cr)) throw new Error("Variante de orc arqueiro inválida.");
  const level = Math.max(1, cr);
  const weak = cr < 0.5;
  const strength = weak ? 12 : Math.min(24, 13 + Math.floor(level * 0.45));
  const dex = weak ? 13 : Math.min(28, 14 + Math.floor(level * 0.6));
  const constitution = weak ? 10 : Math.min(26, 11 + Math.floor(level * 0.58));
  const conMod = Math.floor((constitution - 10) / 2);
  const dexMod = Math.floor((dex - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);
  const hd = weak ? 1 : Math.max(1, level);
  const hp = weak ? 4 : cr === 0.5 ? 6 : Math.max(8, Math.round(hd * (4.5 + conMod)));
  const bab = weak ? 0 : Math.max(1, Math.floor(level * 0.9));
  const armorBonus = weak ? 2 : Math.min(8, 2 + Math.floor(level / 4));
  const naturalArmor = weak ? 0 : Math.min(6, Math.floor(level / 5));
  const bowDamage = weak ? "1d6" : level >= 14 ? "2d8" : level >= 8 ? "2d6" : "1d8";
  const swordDamage = weak ? "1d4" : level >= 10 ? "1d8" : "1d6";

  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, dex, con: constitution },
    hp,
    bab,
    armorBonus,
    shieldBonus: 0,
    naturalArmor,
    saves: {
      fort: 2 + Math.floor(hd / 2) + conMod,
      ref: 1 + Math.floor(hd / 2) + dexMod,
      will: Math.floor(hd / 3) + wisMod,
    },
    attacks: [
      {
        id: "longbow",
        name: "Arco Longo",
        kind: "ranged" as const,
        damage: bowDamage,
        damageType: "piercing" as const,
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 100,
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      },
      {
        id: "shortsword",
        name: "Espada Curta",
        kind: "melee" as const,
        damage: swordDamage,
        damageType: "piercing" as const,
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 6),
        damageBonus: 0,
      },
    ],
    tacticalProfile: "skirmisher",
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Variante autoral do chefe Ogro Racha-Pedra (Cap. 08): preserva porte Grande 2×2 e alcance
 * de 3 metros em todos os níveis (inclusive Solo Nv 1 calibrado sem virar esponja de PV). */
function ogreMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!OGRE_TIERS.includes(cr)) throw new Error("Variante de ogro inválida.");
  const level = Math.max(1, cr);
  const weak = cr < 1;
  const strength = weak
    ? 13
    : cr === 1
      ? 15
      : cr === 2
        ? 18
        : Math.min(36, 19 + Math.floor((level - 2) * 0.92));
  const dex = weak ? 8 : Math.min(18, 8 + Math.floor(level / 4));
  const constitution = weak
    ? 12
    : cr === 1
      ? 13
      : Math.min(32, 13 + Math.floor(level * 0.72));
  const conMod = Math.floor((constitution - 10) / 2);
  const dexMod = Math.floor((dex - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);

  const hd = weak ? 2 : cr === 1 ? 2 : cr === 2 ? 3 : Math.max(4, Math.round(level * 1.45) + 1);
  const hp = weak
    ? 11
    : cr === 1
      ? 16
      : cr === 2
        ? 23
        : Math.max(base.hp, Math.round(hd * (4.5 + Math.max(1, conMod))));
  const bab = weak ? 1 : cr === 1 ? 1 : cr === 2 ? 2 : Math.max(3, Math.floor(hd * 0.75));
  const armorBonus = weak ? 0 : cr <= 2 ? 1 : Math.min(7, 3 + Math.floor((level - 3) / 4));
  const naturalArmor = weak ? 2 : cr === 1 ? 2 : cr === 2 ? 3 : Math.min(13, 4 + Math.floor((level - 2) * 0.5));
  const clubDamage = weak
    ? "1d8"
    : cr === 1
      ? "1d10"
      : cr === 2
        ? "2d6"
        : level >= 14
          ? "3d8"
          : level >= 9
            ? "3d6"
            : "2d8";

  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, dex, con: constitution },
    hp,
    bab,
    armorBonus,
    shieldBonus: 0,
    naturalArmor,
    reachFeet: 10,
    saves: {
      fort: 2 + Math.floor(hd / 2) + conMod,
      ref: Math.floor(hd / 3) + dexMod,
      will: Math.floor(hd / 3) + wisMod,
    },
    attacks: [
      {
        ...base.attacks[0]!,
        id: "greatclub",
        name: "Clava Pesada",
        kind: "melee" as const,
        damage: clubDamage,
        damageType: "bludgeoning" as const,
        reachFeet: 10,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      },
    ],
    tacticalProfile: "brute",
    damageReduction: 0,
    spellResistance: 0,
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Variantes autorais dos Aquedutos Submersos (Cap. 09): Gelatina Ocre (Grande 2×2, agarrar/constrição)
 * e Cubo do Reservatório (Enorme 3×3, engolfar/paralisia calibrados por faixa de ND). */
function oozeMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!OOZE_TIERS.includes(cr)) throw new Error("Variante de limo inválida.");
  const isCube = base.id === "gelatinous-cube";
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = weak
    ? isCube
      ? 10
      : 12
    : isCube
      ? Math.min(28, 10 + Math.floor(level * 0.55))
      : Math.min(30, 12 + Math.floor(level * 0.65));
  const dex = 1;
  const constitution = weak
    ? 14
    : Math.min(34, (isCube ? 18 : 16) + Math.floor(level * 0.78));
  const conMod = Math.floor((constitution - 10) / 2);

  const hd = weak
    ? 2
    : cr === 1
      ? 2
      : cr === 2
        ? 3
        : Math.max(4, Math.round(level * (isCube ? 1.5 : 1.35)));
  const hp = weak
    ? isCube
      ? 14
      : 12
    : cr === 1
      ? isCube
        ? 20
        : 18
      : cr === 2
        ? isCube
          ? 32
          : 28
        : Math.max(
            cr >= base.cr ? base.hp : 34,
            Math.round(hd * (5.5 + Math.max(2, conMod))),
          );
  const bab = weak ? 1 : Math.max(1, Math.floor(hd * 0.75));
  const slamDice = weak
    ? "1d6"
    : isCube
      ? level >= 14
        ? "2d8"
        : level >= 8
          ? "2d6"
          : "1d6"
      : level >= 14
        ? "3d6"
        : level >= 8
          ? "2d6"
          : "2d4";
  const acidDice = weak ? "1d3" : isCube ? (level >= 10 ? "2d6" : "1d6") : level >= 10 ? "2d4" : "1d4";
  const strMod = Math.floor((strength - 10) / 2);
  const saveDc = Math.min(26, 10 + Math.floor(cr * 0.85));
  const paraDc = Math.min(26, 11 + Math.floor(cr * 0.9));
  const paraDur = cr < 2 ? "1d2" : cr < 4 ? "1d4" : cr < 8 ? "2d4" : "3d6";

  const baseAttack = base.attacks[0]!;
  const slam = {
    ...baseAttack,
    damage: slamDice,
    extraDamage: { dice: acidDice, type: "acid" as const, label: "ácido" },
    attackBonus: weak ? 0 : Math.floor(level / 5),
    damageBonus: weak ? 0 : Math.floor(level / 5),
  };

  const abilitiesSpec = (base.abilitiesSpec ?? []).map((spec) => {
    if (spec.effect.kind === "constrict") {
      return {
        ...spec,
        effect: {
          ...spec.effect,
          damage: `${slamDice}+${Math.max(1, Math.floor(strMod * 1.5))}`,
          extraDamage: { dice: acidDice, type: "acid" as const, label: "ácido" },
        },
      };
    }
    if (spec.effect.kind === "engulf") {
      return {
        ...spec,
        effect: {
          ...spec.effect,
          saveDc,
          escapeDc: saveDc,
          engulfAcidDice: acidDice,
          engulfParalysisDc: paraDc,
          engulfParalysisDurationDice: paraDur,
        },
      };
    }
    if (spec.effect.kind === "save-effect") {
      return {
        ...spec,
        effect: {
          ...spec.effect,
          saveDc: paraDc,
          onFail: {
            ...spec.effect.onFail,
            durationDice: paraDur,
          },
        },
      };
    }
    return spec;
  });

  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, dex, con: constitution },
    hp,
    bab,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor: 0,
    saves: {
      fort: Math.floor(hd / 3) + conMod,
      ref: Math.max(-5, Math.floor(hd / 3) - 5),
      will: Math.max(-5, Math.floor(hd / 3) - 5),
    },
    attacks: [slam],
    abilitiesSpec,
    tacticalProfile: "mindless",
    damageReduction: 0,
    spellResistance: 0,
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Variantes autorais da Cidade Sitiada (Cap. 10): Zumbi Humano (lento, RD/cortante calibrada por faixa)
 * e Espectro do Campanário (voador, incorpóreo imune a agarrar/derrubar, toque etéreo sem dreno não suportado). */
function cityUndeadMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!CITY_TIERS.includes(cr)) throw new Error("Variante de morto-vivo da cidade inválida.");
  const isSpectre = base.id === "spectre";
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = isSpectre
    ? 10
    : weak
      ? 11
      : Math.min(30, 12 + Math.floor(level * 0.8));
  const dex = isSpectre
    ? weak
      ? 13
      : Math.min(26, 14 + Math.floor(level * 0.45))
    : weak
      ? 8
      : Math.min(16, 8 + Math.floor(level / 4));
  const cha = isSpectre ? (weak ? 12 : Math.min(26, 13 + Math.floor(level * 0.45))) : base.abilities.cha;
  const dexMod = Math.floor((dex - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);
  const chaMod = Math.floor((cha - 10) / 2);

  const hd = weak ? (isSpectre ? 2 : 1) : Math.max(2, Math.round(level * (isSpectre ? 1.35 : 1.5)));
  const hp = weak
    ? cr <= 0.25
      ? 6
      : isSpectre
        ? 11
        : 10
    : cr === 1
      ? isSpectre
        ? 15
        : 16
      : Math.max(isSpectre ? 18 : base.hp, Math.round(hd * 6.5));
  const bab = weak ? (isSpectre ? 1 : 0) : Math.max(1, Math.floor(hd * 0.55));
  const naturalArmor = isSpectre
    ? Math.min(12, Math.max(1, chaMod) + Math.floor(level * 0.35))
    : weak
      ? 1
      : Math.min(12, 2 + Math.floor(level * 0.5));
  const dr = isSpectre ? 0 : cr < 3 ? 0 : 5;

  const attack = isSpectre
    ? {
        ...base.attacks[0]!,
        id: "incorporeal-touch",
        name: "Toque Incorpóreo",
        kind: "touch" as const,
        damage: weak ? "1d4" : level >= 14 ? "2d8" : level >= 9 ? "2d6" : "1d8",
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 4),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      }
    : {
        ...base.attacks[0]!,
        id: "slam",
        name: "Pancada",
        kind: "melee" as const,
        damage: weak ? "1d4" : level >= 14 ? "3d6" : level >= 8 ? "2d6" : "1d6",
        damageType: "bludgeoning" as const,
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 5),
      };

  return {
    ...base,
    cr,
    abilities: { ...base.abilities, str: strength, dex, cha },
    hp,
    bab,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor,
    damageReduction: dr,
    damageReductionBypass: dr > 0 ? "slashing" : undefined,
    spellResistance: 0,
    incorporeal: isSpectre ? true : undefined,
    saves: {
      fort: Math.floor(hd / 3),
      ref: Math.floor(hd / 3) + dexMod,
      will: 2 + Math.floor(hd / 2) + wisMod,
    },
    attacks: [attack],
    abilitiesSpec: undefined,
    tacticalProfile: isSpectre ? "skirmisher" : "mindless",
    specialQualitiesText: base.specialQualitiesText,
  };
}
/** Ficha local autoral do Guardião de Bronze (Cap. 11, token arte-only `guardiao-de-bronze.glb`):
 * Construto Grande 2×2 com alcance de 3 metros e ataque corpo a corpo de esmagamento,
 * sem habilidades fictícias e com RD/adamante calibrada por faixa de ND. */
function bronzeGuardianMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!BELL_TIERS.includes(cr)) throw new Error("Variante de guardião de bronze inválida.");
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = weak
    ? 13
    : cr === 1
      ? 15
      : cr === 2
        ? 17
        : Math.min(36, 18 + Math.floor((level - 2) * 0.92));
  const dex = weak ? 8 : Math.min(16, 8 + Math.floor(level / 5));
  const dexMod = Math.floor((dex - 10) / 2);

  const hd = weak ? 2 : cr === 1 ? 2 : cr === 2 ? 3 : Math.max(4, Math.round(level * 1.45) + 1);
  const hp = weak
    ? 12
    : cr === 1
      ? 17
      : cr === 2
        ? 25
        : Math.round(hd * 5.5) + (level >= 5 ? 10 : 0);
  const bab = weak ? 1 : cr === 1 ? 1 : cr === 2 ? 2 : Math.max(3, Math.floor(hd * 0.75));
  const naturalArmor = weak ? 3 : cr === 1 ? 4 : Math.min(16, 5 + Math.floor(level * 0.55));
  const dr = cr < 5 ? 0 : cr < 10 ? 5 : 10;
  const slamDice = weak
    ? "1d8"
    : cr === 1
      ? "1d10"
      : cr === 2
        ? "2d6"
        : level >= 14
          ? "3d8"
          : level >= 9
            ? "3d6"
            : "2d8";

  return {
    ...base,
    cr,
    type: "Construct",
    construct: true,
    critImmune: true,
    intelligence: 0,
    speed: 30,
    reachFeet: 10,
    abilities: { str: strength, dex, con: 10, int: 1, wis: 11, cha: 1 },
    hp,
    bab,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor,
    damageReduction: dr,
    damageReductionBypass: dr > 0 ? "adamantine" : undefined,
    spellResistance: 0,
    saves: {
      fort: Math.floor(hd / 3),
      ref: Math.floor(hd / 3) + dexMod,
      will: Math.floor(hd / 3),
    },
    attacks: [
      {
        id: "bronze-slam",
        name: "Punho de Bronze",
        kind: "melee" as const,
        damage: slamDice,
        damageType: "bludgeoning" as const,
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      },
    ],
    naturalSlots: undefined,
    abilitiesSpec: undefined,
    tacticalProfile: "brute",
    specialAttacksText: undefined,
    specialQualitiesText: "Construto Grande (imune a acerto crítico; RD calibrada por faixa).",
  };
}
/** Ficha local autoral de Odran, o Último Sineiro (Cap. 11, token arte-only `sineiro-corrompido.glb`):
 * Humanoide Médio 1×1 com ataque de toque à distância executável pelo motor (`ranged-touch`,
 * disparado do socket Spell_Origin do cetro) e bastão de bronze reserva no corpo a corpo.
 * Sem grimório fictício, sem dano em área e sem inflar apenas PV. */
function sineiroBossMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!BELL_TIERS.includes(cr)) throw new Error("Variante do último sineiro inválida.");
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = weak ? 10 : Math.min(22, 11 + Math.floor(level * 0.45));
  const dex = weak ? 13 : Math.min(26, 14 + Math.floor(level * 0.52));
  const constitution = weak ? 10 : cr === 1 ? 11 : Math.min(26, 12 + Math.floor(level * 0.58));
  const conMod = Math.floor((constitution - 10) / 2);
  const dexMod = Math.floor((dex - 10) / 2);
  const wis = Math.min(26, 14 + Math.floor(level * 0.5));
  const wisMod = Math.floor((wis - 10) / 2);

  const hd = weak ? 2 : cr === 1 ? 2 : Math.max(3, Math.round(level * 1.25) + 1);
  const hp = weak
    ? 11
    : cr === 1
      ? 15
      : Math.max(18, Math.round(hd * (4.5 + Math.max(0, conMod))));
  const bab = weak ? 1 : cr === 1 ? 1 : Math.max(2, Math.floor(hd * 0.75));
  const armorBonus = weak ? 2 : cr === 1 ? 3 : Math.min(8, 3 + Math.floor(level / 3));
  const naturalArmor = weak ? 0 : cr === 1 ? 1 : Math.min(8, 1 + Math.floor(level / 3));
  const pulseDice = weak
    ? "1d6"
    : level >= 15
      ? "3d6"
      : level >= 10
        ? "2d8"
        : level >= 6
          ? "2d6"
          : "1d8";
  const staffDice = weak ? "1d6" : level >= 12 ? "2d6" : level >= 6 ? "1d8" : "1d6";

  return {
    ...base,
    cr,
    speed: 30,
    reachFeet: 5,
    intelligence: 14,
    abilities: { str: strength, dex, con: constitution, int: 14, wis, cha: 14 },
    hp,
    bab,
    armorBonus,
    shieldBonus: 0,
    naturalArmor,
    damageReduction: 0,
    spellResistance: 0,
    saves: {
      fort: 1 + Math.floor(hd / 3) + conMod,
      ref: 1 + Math.floor(hd / 3) + dexMod,
      will: 3 + Math.floor(hd / 2) + wisMod,
    },
    attacks: [
      {
        id: "bronze-pulse",
        name: "Pulso de Bronze",
        kind: "ranged-touch" as const,
        damage: pulseDice,
        damageType: "cold" as const,
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 60,
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      },
      {
        id: "bronze-staff",
        name: "Cetro de Bronze",
        kind: "melee" as const,
        damage: staffDice,
        damageType: "bludgeoning" as const,
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: 0,
      },
    ],
    naturalSlots: undefined,
    abilitiesSpec: undefined,
    tacticalProfile: "caster",
    specialAttacksText: undefined,
    specialQualitiesText: "Pulso de Bronze (toque à distância, alvo único).",
  };
}
/** Ficha local autoral do Guardião do Abismo (Cap. 12, token arte-only `guardiao-do-abismo.glb`):
 * Construto Enorme 3×3 com alcance de 3 metros e ataque corpo a corpo de alvo único (Golpe de
 * Ressonância com dano extra glacial). A onda visual da animação é estritamente vinculada a este
 * golpe único — sem dano em área, sem repulsão, sem engolfar e sem paralisia. */
function abyssGuardianMonster(base: MonsterDef, cr: number): MonsterDef {
  if (!BELL_TIERS.includes(cr)) throw new Error("Variante do guardião do abismo inválida.");
  const level = Math.max(1, cr);
  const weak = cr < 1;

  const strength = weak
    ? 13
    : cr === 1
      ? 15
      : cr === 2
        ? 18
        : Math.min(38, 19 + Math.floor((level - 2) * 0.95));
  const dex = weak ? 8 : Math.min(16, 8 + Math.floor(level / 5));
  const dexMod = Math.floor((dex - 10) / 2);

  const hd = weak ? 2 : cr === 1 ? 3 : cr === 2 ? 4 : Math.max(5, Math.round(level * 1.55) + 1);
  const hp = weak
    ? 14
    : cr === 1
      ? 20
      : cr === 2
        ? 28
        : Math.round(hd * 6) + (level >= 6 ? 15 : 0);
  const bab = weak ? 1 : cr === 1 ? 2 : cr === 2 ? 3 : Math.max(4, Math.floor(hd * 0.75));
  const naturalArmor = weak ? 3 : cr === 1 ? 4 : cr === 2 ? 5 : Math.min(18, 6 + Math.floor(level * 0.6));
  const dr = cr < 6 ? 0 : cr < 11 ? 5 : 10;
  const slamDice = weak
    ? "1d8"
    : cr === 1
      ? "1d10"
      : cr === 2
        ? "2d6"
        : level >= 14
          ? "3d8"
          : level >= 9
            ? "3d6"
            : "2d8";
  const coldDice = weak ? "1d3" : level >= 12 ? "2d6" : level >= 6 ? "1d8" : "1d4";

  return {
    ...base,
    cr,
    type: "Construct",
    size: "huge",
    construct: true,
    amorphous: false,
    critImmune: true,
    intelligence: 0,
    speed: 20,
    reachFeet: 10,
    abilities: { str: strength, dex, con: 10, int: 1, wis: 12, cha: 1 },
    hp,
    bab,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor,
    damageReduction: dr,
    damageReductionBypass: dr > 0 ? "adamantine" : undefined,
    spellResistance: 0,
    saves: {
      fort: Math.floor(hd / 3),
      ref: Math.floor(hd / 3) + dexMod,
      will: 1 + Math.floor(hd / 3),
    },
    attacks: [
      {
        id: "abyss-resonance-slam",
        name: "Golpe de Ressonância",
        kind: "melee" as const,
        damage: slamDice,
        damageType: "bludgeoning" as const,
        extraDamage: { dice: coldDice, type: "cold" as const, label: "ressonância fria" },
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 10,
        attackBonus: weak ? 0 : Math.floor(level / 5),
        damageBonus: weak ? 0 : Math.floor(level / 4),
      },
    ],
    naturalSlots: undefined,
    abilitiesSpec: undefined,
    tacticalProfile: "brute",
    specialAttacksText: undefined,
    specialQualitiesText:
      "Construto Enorme 3×3 (imune a acerto crítico; onda visual sincronizada a golpe corpo a corpo de alvo único, sem dano em área nem repulsão).",
  };
}
/** Fichas locais autorais, ND estimado v1 (não SRD). Sem poderes que o motor não possui. */
export function adaptiveMonster(unit: PlannedEncounterUnit): MonsterDef {
  const base = getMonster(unit.templateId);
  if (isOrcFamily(unit.templateId) && unit.miniId === "orc-arqueiro") {
    return orcArcherMonster(base, unit.variantCr ?? base.cr);
  }
  if (isOrcFamily(unit.templateId) && (unit.variantCr !== undefined || unit.miniId === "capitao-orc")) {
    return orcMonster(base, unit.variantCr ?? base.cr, unit.miniId === "capitao-orc");
  }
  if (isSpiderFamily(unit.templateId) && unit.variantCr !== undefined) {
    return spiderMonster(base, unit.variantCr, unit.templateId === "monstrous-spider-large");
  }
  if (isGorgeFamily(unit.templateId) && unit.variantCr !== undefined) {
    return gorgeMonster(base, unit.variantCr, unit.name === "Sentinela da Garganta");
  }
  if (isOgreFamily(unit.templateId) && unit.miniId === "guardiao-de-bronze") {
    return bronzeGuardianMonster(base, unit.variantCr ?? base.cr);
  }
  if (isBellSineiroFamily(unit.templateId) && unit.miniId === "sineiro-corrompido") {
    return sineiroBossMonster(base, unit.variantCr ?? base.cr);
  }
  if (unit.templateId === "gelatinous-cube" && unit.miniId === "guardiao-do-abismo") {
    return abyssGuardianMonster(base, unit.variantCr ?? base.cr);
  }
  if (isOgreFamily(unit.templateId) && unit.variantCr !== undefined) {
    return ogreMonster(base, unit.variantCr);
  }
  if (isOozeFamily(unit.templateId) && unit.variantCr !== undefined) {
    return oozeMonster(base, unit.variantCr);
  }
  if (isCityUndeadFamily(unit.templateId) && unit.variantCr !== undefined) {
    return cityUndeadMonster(base, unit.variantCr);
  }
  if (unit.variantCr === undefined) return base;
  const cr = unit.variantCr;
  if(isCryptFamily(unit.templateId)) return cryptMonster(base,cr);
  if (!FAMILIES.includes(unit.templateId as Family) || !TIERS.includes(cr)) throw new Error("Variante de campanha inválida.");
  if (cr === base.cr) return base;
  if (cr < 1) return { ...base, cr, hp: Math.max(4, Math.floor(base.hp * .65)), naturalArmor: Math.max(0, base.naturalArmor - 1), bab: 0,
    abilities: { ...base.abilities, str: Math.max(8, base.abilities.str - 2), con: Math.max(8, base.abilities.con - 2) },
    saves: { fort: Math.max(0, base.saves.fort - 1), ref: base.saves.ref, will: base.saves.will } };
  const level = Math.max(1, cr), animal = unit.templateId === "wolf";
  const strength = Math.min(34, Math.max(base.abilities.str, 11 + Math.floor(level * .85)));
  const constitution = Math.min(30, Math.max(base.abilities.con, 11 + Math.floor(level * .7)));
  const dex = Math.min(24, Math.max(base.abilities.dex, 12 + Math.floor(level / 4)));
  const conMod = Math.floor((constitution - 10) / 2);
  const wisMod = Math.floor((base.abilities.wis - 10) / 2);
  const hd = Math.max(1, level + (animal ? 1 : 0));
  return {
    ...base, cr, abilities: { ...base.abilities, str: strength, con: constitution, dex },
    hp: Math.max(base.hp, Math.round(hd * (5.5 + conMod))),
    bab: Math.max(base.bab, Math.floor(level * (animal ? .8 : 1))),
    armorBonus: animal ? base.armorBonus : Math.max(base.armorBonus, Math.min(9, 2 + Math.floor(level / 3))),
    naturalArmor: animal ? Math.max(base.naturalArmor, Math.floor(1 + level * .65)) : Math.max(base.naturalArmor, Math.floor(level / 4)),
    saves: { fort: 2 + Math.floor(hd / 2) + conMod, ref: Math.floor(hd / (animal ? 2 : 3)) + Math.floor((dex-10)/2), will: Math.floor(hd/3) + wisMod },
    attacks: base.attacks.map(a => ({ ...a, damage: a.kind === "melee" && level >= 6 ? (level >= 14 ? "3d6" : "2d6") : a.damage,
      attackBonus: a.attackBonus + Math.floor(level / 5), damageBonus: a.damageBonus + Math.floor(level / 4) })),
  };
}
function options(family: Family, maxCr: number): PlannedEncounterUnit[] {
  const base = getMonster(family);
  if(isCryptFamily(family)){
    return CRYPT_TIERS.filter(cr=>cr<=maxCr).map(cr=>({templateId:family,variantCr:cr,name:labels[family]+(cr<1?" Enfraquecido":cr>=13?" Ancestral":cr>=7?" Veterano":cr>=3?" de Elite":"")}));
  }
  if(isOrcFamily(family)){
    return ORC_TIERS.filter(cr=>cr<=maxCr).map(cr=>({templateId:family,variantCr:cr,name:labels[family]+(cr<0.5?" Batedor":cr>=13?" Ancestral":cr>=7?" Veterano":cr>=3?" de Elite":"")}));
  }
  if (isSpiderFamily(family)) {
    const minCr = family === "monstrous-spider-large" ? 0.5 : 0.25;
    return SPIDER_TIERS.filter((cr) => cr >= minCr && cr <= maxCr).map((cr) => ({
      templateId: family,
      variantCr: cr,
      name:
        family === "monstrous-spider-large"
          ? "A Tecelã das Raízes"
          : labels[family] + (cr >= 13 ? " Ancestral" : cr >= 7 ? " Veterana" : cr >= 3 ? " Caçadora" : ""),
    }));
  }
  if (isGorgeFamily(family)) {
    return GORGE_TIERS.filter((cr) => cr >= 0.5 && cr <= maxCr).map((cr) => ({
      templateId: family,
      variantCr: cr,
      name:
        labels[family] +
        (cr >= 13 ? " Ancestral" : cr >= 7 ? " Veterana" : cr >= 4 ? " das Escarpas" : ""),
    }));
  }
  if (isOgreFamily(family)) {
    return OGRE_TIERS.filter((cr) => cr <= maxCr).map((cr) => ({
      templateId: family,
      variantCr: cr,
      name: "Racha-Pedra",
    }));
  }
  if (isOozeFamily(family)) {
    return OOZE_TIERS.filter((cr) => cr <= maxCr).map((cr) => ({
      templateId: family,
      variantCr: cr,
      name:
        family === "gelatinous-cube"
          ? "Cubo do Reservatório"
          : labels[family] + (cr >= 13 ? " Ancestral" : cr >= 8 ? " Gigantesca" : cr >= 5 ? " dos Dutos" : ""),
    }));
  }
  if (isCityUndeadFamily(family)) {
    const minCr = family === "spectre" ? 0.5 : 0.25;
    return CITY_TIERS.filter((cr) => cr >= minCr && cr <= maxCr).map((cr) => ({
      templateId: family,
      variantCr: cr,
      name:
        family === "spectre"
          ? "Espectro do Campanário"
          : labels[family] + (cr >= 13 ? " Ancestral" : cr >= 7 ? " Implacável" : cr >= 3 ? " da Barricada" : ""),
    }));
  }
  if (isBellSineiroFamily(family)) {
    return BELL_TIERS.filter((cr) => cr <= maxCr).map((cr) => ({
      templateId: family,
      variantCr: cr,
      miniId: "sineiro-corrompido" as const,
      name: "Odran, o Último Sineiro",
    }));
  }
  const levels = [base.cr, ...TIERS.filter(cr => cr !== base.cr && cr >= (family === "wolf" ? .5 : Math.max(1,base.cr)) && cr <= maxCr)].sort((a,b)=>a-b);
  return levels.map(cr => ({ templateId: family, ...(cr === base.cr ? {} : { variantCr: cr }),
    name: cr === base.cr ? labels[family] : cr < 1 ? labels[family]+" Faminto" : labels[family]+(cr >= 13 ? " Ancestral" : cr >= 7 ? " Veterano" : " de Elite") }));
}
function power(unit: PlannedEncounterUnit) { return crPower(adaptiveMonster(unit).cr); }
/** Wolves are a pack, not a set of independent elites. Optimize count first,
 * then a single stronger leader, then remaining budget. Earlier mode results
 * provide floors so difficulty cannot reduce modeled threat or density. */
function adaptiveWolfPack(spec:CampaignEncounterSpec,party:CharacterBuild[],settings:CampaignSettings,legacy:PlannedEncounterUnit[]) {
  const count=Math.max(1,party.length);
  const cap=Math.min(spec.enemySpawns.length,count*2,6);
  const allLevelOne=party.every(hero=>hero.level===1);
  const base=allLevelOne?legacy.reduce((sum,u)=>sum+power(u),0):party.reduce((sum,h)=>sum+crPower(h.level),0)*.5;
  const maxLevel=Math.max(...party.map(h=>h.level),1);
  let previous:{units:PlannedEncounterUnit[];spent:number;budget:number}|undefined;
  for(const [mode,d] of DIFFICULTIES.entries()) {
    const budget=base*d.multiplier;
    const target=Math.min(cap,count+(mode>=2?mode-1:0));
    const pool=options("wolf",Math.min(20,maxLevel+(d.id==="nightmare"?2:1))).map(unit=>({unit,power:power(unit)}));
    // A previously accepted roster is always feasible in a harder mode.
    let best=previous?.units.map(u=>({...u}))??[pool[0]!.unit];
    let spent=previous?.spent??pool[0]!.power;
    let bestAlpha=best.length>1&&power(best[0]!)>power(best[1]!)+1e-8;
    let bestSpread=power(best[0]!)-power(best[best.length-1]!);
    const floor=previous?.spent??0;
    const minCount=previous?.units.length??1;
    function search(units:PlannedEncounterUnit[],total:number,from:number,leaderPower:number){
      if(total>budget+1e-8)return;
      const alpha=units.length>1&&leaderPower>power(units[1]!)+1e-8;
      const preferred=alpha&&units.length>=Math.max(minCount,target-1);
      const bestPreferred=bestAlpha&&best.length>=Math.max(minCount,target-1);
      const spread=leaderPower-power(units[units.length-1]!);
      const adequate=total>=budget*.9-1e-8, bestAdequate=spent>=budget*.9-1e-8;
      const balanceBetter=adequate!==bestAdequate?adequate:adequate&&Math.abs(spread-bestSpread)>1e-8?spread<bestSpread:total>spent+1e-8;
      if(units.length>=minCount&&total>=floor-1e-8&&(
        preferred!==bestPreferred?preferred:units.length!==best.length?units.length>best.length:
          alpha!==bestAlpha?alpha:balanceBetter
      )){best=[...units];spent=total;bestAlpha=alpha;bestSpread=spread;}
      if(units.length>=target)return;
      // Helpers are sorted strongest first; the first wolf is the leader.
      for(let i=from;i>=0;i--){const next=pool[i]!;if(total+next.power>budget+1e-8)continue;
        units.push(next.unit);search(units,total+next.power,i,leaderPower);units.pop();}
    }
    for(let i=pool.length-1;i>=0;i--){const first=pool[i]!;search([first.unit],first.power,i,first.power);}
    previous={units:best,spent,budget};
    if(d.id===settings.difficulty){
      const units=best.map((u,index):PlannedEncounterUnit=>({...u,
        ...(index===0&&bestAlpha?{miniId:"lobo-alfa",name:"Lobo Alfa da Estrada"}:{name:u.name+(best.length>1?" "+(index+1):"")})}));
      return {units,budget,spent,el:combinedEl(units.map(u=>adaptiveMonster(u).cr))};
    }
  }
  throw new Error("Dificuldade inválida.");
}
export function adaptiveRoster(spec: CampaignEncounterSpec, party: CharacterBuild[], settings: CampaignSettings, legacy: PlannedEncounterUnit[]) {
  if(spec.rosterStrategy==="wolves-caravan-ch01")return adaptiveWolfPack(spec,party,settings,legacy);
  const count = Math.max(1, party.length);
  const d = DIFFICULTIES.find(item => item.id === settings.difficulty)!;
  const base = legacy.reduce((sum,unit)=>sum+power(unit),0);
  // Calibrate to the published level-one lineup, then grow using summed SRD CR power (not average level).
  const copper = spec.rosterStrategy.startsWith("kobolds-copper-");
  const crypt=spec.rosterStrategy.startsWith("undead-crypt-");
  const bridge=spec.rosterStrategy.startsWith("orcs-bridge-");
  const bridgeCaptain=spec.rosterStrategy === "orcs-bridge-captain";
  const bridgeGallery=spec.rosterStrategy === "orcs-bridge-gallery";
  const bridgeCamp=spec.rosterStrategy === "orcs-bridge-camp";
  const forest = spec.rosterStrategy.startsWith("spiders-forest-");
  const forestPredator = spec.rosterStrategy === "spiders-forest-predator";
  const forestRescue = spec.rosterStrategy === "spiders-forest-rescue";
  const gorge = spec.rosterStrategy === "bats-gorge-swarm" || spec.rosterStrategy === "gargoyles-gorge-sentinels";
  const gorgeSentinels = spec.rosterStrategy === "gargoyles-gorge-sentinels";
  const tower = spec.rosterStrategy === "orcs-tower-courtyard" || spec.rosterStrategy === "ogre-tower-boss";
  const towerOgre = spec.rosterStrategy === "ogre-tower-boss";
  const aqueduct = spec.rosterStrategy === "oozes-aqueduct-ochre" || spec.rosterStrategy === "oozes-aqueduct-cube";
  const aqueductCube = spec.rosterStrategy === "oozes-aqueduct-cube";
  const city = spec.rosterStrategy === "undead-city-gate" || spec.rosterStrategy === "undead-city-spectres";
  const citySpectres = spec.rosterStrategy === "undead-city-spectres";
  const bell = spec.rosterStrategy === "constructs-bell-bronze" || spec.rosterStrategy === "boss-bell-sineiro";
  const bellSineiro = spec.rosterStrategy === "boss-bell-sineiro";
  const abyss = spec.rosterStrategy === "undead-abyss-shades" || spec.rosterStrategy === "boss-abyss-guardian";
  const abyssGuardian = spec.rosterStrategy === "boss-abyss-guardian";
  const ghoulLeader=spec.rosterStrategy === "undead-crypt-ghouls";
  const guardian = spec.rosterStrategy === "kobolds-copper-guardian";
  const ronda = spec.rosterStrategy === "kobolds-copper-ronda";
  const factor = abyssGuardian ? 0.7 : abyss ? 0.5 : bellSineiro ? 0.65 : bell ? 0.45 : citySpectres ? 0.65 : city ? 0.45 : aqueductCube ? 0.65 : aqueduct ? 0.45 : towerOgre ? 0.65 : tower ? 0.45 : gorgeSentinels ? 0.65 : gorge ? 0.45 : forestPredator ? 0.65 : forestRescue ? 0.4 : forest ? 0.45 : bridgeCaptain ? 0.65 : bridgeCamp ? 0.4 : bridge ? 0.45 : ghoulLeader ? 0.65 : crypt ? 0.45 : guardian ? 0.65 : ronda ? 0.4 : copper ? 0.45 : spec.rosterStrategy === "goblins-mill-rescue" ? 0.25 : 0.4;
  const allLevelOne = party.every(hero=>hero.level===1);
  const budget = (allLevelOne && !crypt && !bridge && !forest && !gorge && !tower && !aqueduct && !city && !bell && !abyss ? base : party.reduce((sum,h)=>sum+crPower(h.level),0)*factor) * d.multiplier;
  if (allLevelOne && !crypt && !bridge && !forest && !gorge && !tower && !aqueduct && !city && !bell && !abyss && d.id === "adventurer") return { units: legacy, budget, spent: base, el: combinedEl(legacy.map(unit=>adaptiveMonster(unit).cr)) };
  const leader: Family = abyss
    ? (abyssGuardian ? "gelatinous-cube" : "spectre")
    : bell
      ? (bellSineiro ? "human-warrior" : "ogre")
      : city
        ? (citySpectres ? "spectre" : "ghoul")
        : aqueduct
          ? (aqueductCube ? "gelatinous-cube" : "ochre-jelly")
          : tower
            ? (towerOgre ? "ogre" : "orc-1st-level-warrior")
            : gorge
              ? (gorgeSentinels ? "gargoyle" : "dire-bat")
              : forest
                ? (forestPredator ? "monstrous-spider-large" : "monstrous-spider-medium")
                : bridge
                  ? "orc-1st-level-warrior"
                  : crypt
                    ? (ghoulLeader ? "ghoul" : "human-warrior-skeleton")
                    : copper
                      ? "kobold-1st-level-warrior"
                      : spec.rosterStrategy === "goblins-mill-rescue"
                        ? "kobold-1st-level-warrior"
                        : spec.rosterStrategy === "hobgoblin-mill-boss"
                          ? "hobgoblin-1st-level-warrior"
                          : "goblin-1st-level-warrior";
  const helpers: Family = abyss
    ? (abyssGuardian ? "spectre" : "ghoul")
    : bell
      ? "ogre"
      : city
        ? "human-commoner-zombie"
        : aqueduct
          ? "ochre-jelly"
          : tower
            ? "orc-1st-level-warrior"
            : gorge
              ? "dire-bat"
              : forest
                ? "monstrous-spider-small"
                : bridge
                  ? "orc-1st-level-warrior"
                  : crypt
                    ? "human-warrior-skeleton"
                    : copper
                      ? "kobold-1st-level-warrior"
                      : "goblin-1st-level-warrior";
  const cap = abyssGuardian
    ? Math.min(spec.enemySpawns.length, count <= 3 ? 1 : Math.min(3, count - 2))
    : abyss
      ? Math.min(spec.enemySpawns.length, Math.max(1, count), 4)
      : bellSineiro
        ? Math.min(spec.enemySpawns.length, count <= 1 ? 1 : Math.min(4, count))
        : bell
          ? Math.min(spec.enemySpawns.length, Math.max(1, Math.min(3, count)))
          : city
            ? Math.min(spec.enemySpawns.length, Math.max(1, count + 1), 5)
            : aqueductCube
              ? Math.min(spec.enemySpawns.length, count <= 2 ? 1 : Math.min(3, count))
              : aqueduct
                ? Math.min(spec.enemySpawns.length, Math.max(1, Math.min(3, count)))
                : towerOgre
                  ? Math.min(spec.enemySpawns.length, Math.max(1, count), 5)
                  : tower
                    ? Math.min(spec.enemySpawns.length, Math.max(1, count * 2), 5)
                    : gorge
                      ? Math.min(spec.enemySpawns.length, Math.max(1, count), 4)
                      : forestPredator
                        ? Math.min(spec.enemySpawns.length, Math.max(1, count + 1), 5)
                        : forest
                          ? Math.min(spec.enemySpawns.length, count * 2, 5)
                          : Math.min(spec.enemySpawns.length, count * 2, 6);
  const maxCr = Math.min(20, Math.max(...party.map(h=>h.level),1) + (d.id === "nightmare" ? 2 : 1));
  const minLeaderCr = Math.max(0.5, maxCr - 5);
  const leaders = options(leader,maxCr)
    .filter(unit =>
      (!(guardian||ronda) || adaptiveMonster(unit).cr>=1) &&
      (!ghoulLeader || budget<1 || adaptiveMonster(unit).cr>=1) &&
      (!bridgeCaptain || budget<1 || adaptiveMonster(unit).cr>=1) &&
      (!(forest || gorge || tower || aqueduct || city || bell || abyss) || (unit.variantCr ?? 0) >= minLeaderCr || (unit.variantCr ?? 0) <= 2) &&
      (!(forestPredator || gorgeSentinels || towerOgre || aqueductCube || citySpectres || bellSineiro || abyssGuardian) || (budget >= 4 ? adaptiveMonster(unit).cr >= 2 : budget >= 1.5 ? adaptiveMonster(unit).cr >= 1 : adaptiveMonster(unit).cr >= 0.5)),
    )
    .map(unit=>{
      const shaped: PlannedEncounterUnit = abyssGuardian
        ? { ...unit, miniId: "guardiao-do-abismo" as const, name: "Guardião do Abismo" }
        : abyss
          ? { ...unit, name: "Espectro da Fenda" }
          : bellSineiro
            ? { ...unit, miniId: "sineiro-corrompido" as const, name: "Odran, o Último Sineiro" }
            : bell
              ? { ...unit, miniId: "guardiao-de-bronze" as const, name: "Guardião de Bronze" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 8 ? " Veterano" : (unit.variantCr ?? 0) >= 5 ? " do Salão" : "") }
              : citySpectres
                ? { ...unit, name: "Espectro do Campanário" }
                : city
                  ? { ...unit, name: "Carniçal da Barricada" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " Voraz" : "") }
                  : aqueductCube
                    ? { ...unit, name: "Cubo do Reservatório" }
                    : aqueduct
                      ? { ...unit, name: "Gelatina Ocre" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 8 ? " Gigantesca" : (unit.variantCr ?? 0) >= 5 ? " dos Dutos" : "") }
                      : towerOgre
                        ? { ...unit, name: "Racha-Pedra" }
                        : tower
                          ? { ...unit, name: "Orc da Fortaleza" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
                          : gorgeSentinels
                            ? { ...unit, name: "Sentinela da Garganta" }
                            : gorge
                              ? { ...unit, name: "Morcego Atroz dos Ecos" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 4 ? " Alfa" : "") }
                              : forestPredator
                                ? { ...unit, name: "A Tecelã das Raízes" }
                                : forestRescue
                                  ? { ...unit, name: "Tecelã do Abrigo" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterana" : (unit.variantCr ?? 0) >= 3 ? " Caçadora" : "") }
                                  : forest
                                    ? { ...unit, name: "Aranha Batedora" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterana" : (unit.variantCr ?? 0) >= 3 ? " Caçadora" : "") }
                                    : bridgeCaptain
                                      ? { ...unit, miniId: "capitao-orc" as const, name: "Capitão Orc" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
                                      : bridgeGallery || bridgeCamp
                                        ? { ...unit, name: "Orc Batedor" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
                                        : guardian
                                          ? { ...unit, miniId: "guardiao-kobold" as const, name: "Guardião Kobold" + (unit.variantCr! >= 7 ? " Veterano" : "") }
                                          : ronda
                                            ? { ...unit, name: "Contramestre Kobold" }
                                            : unit;
      return { unit: shaped, power: power(shaped) };
    });
  const minHelperCr = Math.max(0.25, maxCr - 4);
  const dynamicHelperPool = abyssGuardian
    ? options("spectre", maxCr)
        .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
        .map((unit) => ({
          ...unit,
          name: "Espectro da Fenda",
        }))
    : abyss
      ? [
          ...options("ghoul", maxCr)
            .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
            .map((unit) => ({
              ...unit,
              name: "Carniçal da Fenda" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " Voraz" : ""),
            })),
          ...options("spectre", maxCr)
            .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
            .map((unit) => ({
              ...unit,
              name: "Espectro da Fenda",
            })),
        ].sort((a, b) => power(a) - power(b))
      : bell
    ? options("ogre", maxCr)
        .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
        .map((unit) => ({
          ...unit,
          miniId: "guardiao-de-bronze" as const,
          name:
            (bellSineiro ? "Autômato da Câmara" : "Guardião de Bronze") +
            ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 8 ? " Veterano" : (unit.variantCr ?? 0) >= 5 ? " do Salão" : ""),
        }))
    : city
    ? [
        ...options("human-commoner-zombie", maxCr)
          .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
          .map((unit) => ({
            ...unit,
            name: "Zumbi da Praça" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Implacável" : (unit.variantCr ?? 0) >= 3 ? " da Barricada" : ""),
          })),
        ...options("ghoul", maxCr)
          .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
          .map((unit) => ({
            ...unit,
            name: "Carniçal da Praça" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " Voraz" : ""),
          })),
      ].sort((a, b) => power(a) - power(b))
    : aqueduct
      ? options("ochre-jelly", maxCr)
          .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
          .map((unit) => ({
            ...unit,
            name: "Gelatina Ocre" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 8 ? " Gigantesca" : (unit.variantCr ?? 0) >= 5 ? " dos Dutos" : ""),
          }))
      : tower
        ? [
            ...options("orc-1st-level-warrior", maxCr)
              .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
              .map((unit) => ({
                ...unit,
                miniId: "orc-arqueiro" as const,
                name: "Orc Arqueiro" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : ""),
              })),
            ...options("orc-1st-level-warrior", maxCr)
              .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
              .map((unit) => ({
                ...unit,
                name: "Orc da Fortaleza" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : ""),
              })),
          ].sort((a, b) => power(a) - power(b))
        : gorge
          ? (gorgeSentinels
              ? [
                  ...options("dire-bat", maxCr)
                    .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
                    .map((unit) => ({
                      ...unit,
                      name: "Morcego Atroz da Garganta" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : ""),
                    })),
                  ...options("gargoyle", maxCr)
                    .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
                    .map((unit) => ({
                      ...unit,
                      name: "Gárgula Vigia" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterana" : ""),
                    })),
                ].sort((a, b) => power(a) - power(b))
              : options("dire-bat", maxCr)
                  .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
                  .map((unit) => ({
                    ...unit,
                    name: "Morcego Atroz dos Ecos" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : ""),
                  })))
          : forest
            ? [
                ...options("monstrous-spider-small", maxCr)
                  .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
                  .map((unit) => ({
                    ...unit,
                    name:
                      (forestRescue ? "Rastreadora do Abrigo" : "Rastreadora das Raízes") +
                      ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterana" : (unit.variantCr ?? 0) >= 3 ? " Ágil" : ""),
                  })),
                ...options("monstrous-spider-medium", maxCr)
                  .filter((u) => (u.variantCr ?? 0) >= minHelperCr || (u.variantCr ?? 0) <= 1)
                  .map((unit) => ({
                    ...unit,
                    name:
                      (forestPredator ? "Caçadora da Teia" : forestRescue ? "Aranha do Abrigo" : "Aranha Batedora") +
                      ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterana" : (unit.variantCr ?? 0) >= 3 ? " Feroz" : ""),
                  })),
              ].sort((a, b) => power(a) - power(b))
            : options(helpers, maxCr);
  const pool = dynamicHelperPool.map(unit=>{
    const shaped: PlannedEncounterUnit = bridgeGallery || bridgeCamp
      ? { ...unit, name: "Orc Batedor" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
      : bridgeCaptain
        ? { ...unit, name: "Orc da Guarda" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
        : unit;
    return { unit: shaped, power: power(shaped) };
  });
  let best = [leaders[0]!.unit], spent = leaders[0]!.power;
  let bestFit = spent <= budget ? spent : -1;
  const desired = aqueductCube || abyssGuardian
    ? (count <= 3 ? 1 : Math.min(cap, 2))
    : bellSineiro
      ? Math.min(cap, count >= 2 ? Math.min(3, count) : 1)
      : forestPredator || gorgeSentinels || towerOgre || citySpectres
        ? Math.min(cap, Math.max(1, count >= 2 ? Math.min(4, count) : 1))
        : Math.min(cap, Math.max(1, Math.round(count * 0.75)));
  let bestDensity = Infinity;
  function search(units: PlannedEncounterUnit[], total: number, from: number) {
    if (total > budget + 1e-8) return;
    const density = Math.abs(units.length-desired);
    const hasMixedBossHelpers =
      forestPredator &&
      count >= 2 &&
      units.length >= 2 &&
      units.some((u) => u.templateId === "monstrous-spider-small") &&
      units.some((u) => u.templateId === "monstrous-spider-medium");
    const bestMixedBossHelpers =
      forestPredator &&
      count >= 2 &&
      best.length >= 2 &&
      best.some((u) => u.templateId === "monstrous-spider-small") &&
      best.some((u) => u.templateId === "monstrous-spider-medium");
    const hasTowerArcher =
      tower &&
      count >= 2 &&
      units.length >= 2 &&
      units.some((u) => u.miniId === "orc-arqueiro");
    const bestTowerArcher =
      tower &&
      count >= 2 &&
      best.length >= 2 &&
      best.some((u) => u.miniId === "orc-arqueiro");
    const preferGroupBossHelpers = (forestPredator || gorgeSentinels || towerOgre || citySpectres || bellSineiro) && count >= 2;
    const candidateHasHelpers = units.length >= 2;
    const bestHasHelpers = best.length >= 2;
    const closeEnoughBudget = bestFit > 0 && Math.abs(total - bestFit) <= budget * 0.08;
    const better =
      preferGroupBossHelpers && closeEnoughBudget && candidateHasHelpers !== bestHasHelpers
        ? candidateHasHelpers
        : preferGroupBossHelpers && closeEnoughBudget && hasMixedBossHelpers !== bestMixedBossHelpers
          ? hasMixedBossHelpers
          : tower && closeEnoughBudget && hasTowerArcher !== bestTowerArcher
            ? hasTowerArcher
            : total > bestFit + 1e-8 || (Math.abs(total - bestFit) < 1e-8 && density < bestDensity);
    if (better) {
      best = [...units]; spent = total; bestFit = total; bestDensity = density;
    }
    if (units.length >= cap) return;
    for(let i=from;i<pool.length;i++) {
      const next = pool[i]!;
      if(total+next.power>budget+1e-8 || ((ghoulLeader || bridgeCaptain || forestPredator || gorgeSentinels || towerOgre || aqueductCube || citySpectres || bellSineiro || abyssGuardian) && next.power>power(units[0]!)+1e-8)) break;
      units.push(next.unit);search(units,total+next.power,i);units.pop();
    }
  }
  for(const first of leaders) search([first.unit],first.power,0);
  // Em encontros da Torre, posiciona o primeiro Orc Arqueiro no slot 1 (muralha/galeria elevada!).
  const ordered = [...best];
  if (tower && ordered.length >= 2) {
    const archerIdx = ordered.findIndex((u, idx) => idx >= 1 && u.miniId === "orc-arqueiro");
    if (archerIdx > 1) {
      const [archer] = ordered.splice(archerIdx, 1);
      ordered.splice(1, 0, archer!);
    }
  }
  const units = ordered.map((unit,index)=>({
    ...unit,
    name: index === 0 && (bridgeCaptain || forestPredator || gorgeSentinels || towerOgre || aqueductCube || citySpectres || bellSineiro || abyssGuardian) ? unit.name : unit.name+(ordered.length>1 ? " "+(index+1) : ""),
  }));
  return { units, budget, spent, el: combinedEl(units.map(unit=>adaptiveMonster(unit).cr)) };
}
