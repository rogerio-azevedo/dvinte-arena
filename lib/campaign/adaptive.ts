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
const FAMILIES = ["wolf", "goblin-1st-level-warrior", "kobold-1st-level-warrior", "hobgoblin-1st-level-warrior", "human-warrior-skeleton", "ghoul", "orc-1st-level-warrior"] as const;
const CRYPT_TIERS = [0.25, 1/3, ...TIERS] as const;
const ORC_TIERS = [0.25, ...TIERS] as const;
const isCryptFamily = (id:string) => id === "human-warrior-skeleton" || id === "ghoul";
const isOrcFamily = (id:string) => id === "orc-1st-level-warrior";
type Family = typeof FAMILIES[number];
const labels: Record<Family, string> = { wolf: "Lobo", "goblin-1st-level-warrior": "Goblin", "kobold-1st-level-warrior": "Kobold", "hobgoblin-1st-level-warrior": "Hobgoblin Capataz", "human-warrior-skeleton": "Esqueleto da vigília", ghoul: "Carniçal da cripta", "orc-1st-level-warrior": "Orc Guerreiro" };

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
/** Fichas locais autorais, ND estimado v1 (não SRD). Sem poderes que o motor não possui. */
export function adaptiveMonster(unit: PlannedEncounterUnit): MonsterDef {
  const base = getMonster(unit.templateId);
  if (isOrcFamily(unit.templateId) && (unit.variantCr !== undefined || unit.miniId === "capitao-orc")) {
    return orcMonster(base, unit.variantCr ?? base.cr, unit.miniId === "capitao-orc");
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
  const ghoulLeader=spec.rosterStrategy === "undead-crypt-ghouls";
  const guardian = spec.rosterStrategy === "kobolds-copper-guardian";
  const ronda = spec.rosterStrategy === "kobolds-copper-ronda";
  const factor = bridgeCaptain ? 0.65 : bridgeCamp ? 0.4 : bridge ? 0.45 : ghoulLeader ? 0.65 : crypt ? 0.45 : guardian ? 0.65 : ronda ? 0.4 : copper ? 0.45 : spec.rosterStrategy === "goblins-mill-rescue" ? 0.25 : 0.4;
  const allLevelOne = party.every(hero=>hero.level===1);
  const budget = (allLevelOne && !crypt && !bridge ? base : party.reduce((sum,h)=>sum+crPower(h.level),0)*factor) * d.multiplier;
  if (allLevelOne && !crypt && !bridge && d.id === "adventurer") return { units: legacy, budget, spent: base, el: combinedEl(legacy.map(unit=>adaptiveMonster(unit).cr)) };
  const leader: Family = bridge ? "orc-1st-level-warrior" : crypt ? (ghoulLeader ? "ghoul" : "human-warrior-skeleton") : copper ? "kobold-1st-level-warrior" : spec.rosterStrategy === "goblins-mill-rescue" ? "kobold-1st-level-warrior" : spec.rosterStrategy === "hobgoblin-mill-boss" ? "hobgoblin-1st-level-warrior" : "goblin-1st-level-warrior";
  const helpers: Family = bridge ? "orc-1st-level-warrior" : crypt ? "human-warrior-skeleton" : copper ? "kobold-1st-level-warrior" : "goblin-1st-level-warrior";
  const cap = Math.min(spec.enemySpawns.length, count * 2, 6);
  const maxCr = Math.min(20, Math.max(...party.map(h=>h.level),1) + (d.id === "nightmare" ? 2 : 1));
  const leaders = options(leader,maxCr)
    .filter(unit=>(!(guardian||ronda) || adaptiveMonster(unit).cr>=1) && (!ghoulLeader || budget<1 || adaptiveMonster(unit).cr>=1) && (!bridgeCaptain || budget<1 || adaptiveMonster(unit).cr>=1))
    .map(unit=>{
      const shaped: PlannedEncounterUnit = bridgeCaptain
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
  const pool = options(helpers,maxCr).map(unit=>{
    const shaped: PlannedEncounterUnit = bridgeGallery || bridgeCamp
      ? { ...unit, name: "Orc Batedor" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
      : bridgeCaptain
        ? { ...unit, name: "Orc da Guarda" + ((unit.variantCr ?? 0) >= 13 ? " Ancestral" : (unit.variantCr ?? 0) >= 7 ? " Veterano" : (unit.variantCr ?? 0) >= 3 ? " de Elite" : "") }
        : unit;
    return { unit: shaped, power: power(shaped) };
  });
  let best = [leaders[0]!.unit], spent = leaders[0]!.power;
  let bestFit = spent <= budget ? spent : -1;
  const desired = Math.min(cap,Math.max(1,Math.round(count*.75)));
  let bestDensity = Infinity;
  function search(units: PlannedEncounterUnit[], total: number, from: number) {
    if (total > budget + 1e-8) return;
    const density = Math.abs(units.length-desired);
    if (total > bestFit+1e-8 || (Math.abs(total-bestFit)<1e-8 && density < bestDensity)) {
      best = [...units]; spent = total; bestFit = total; bestDensity = density;
    }
    if (units.length >= cap) return;
    for(let i=from;i<pool.length;i++) {
      const next = pool[i]!;
      if(total+next.power>budget+1e-8 || ((ghoulLeader || bridgeCaptain) && next.power>power(units[0]!)+1e-8)) break;
      units.push(next.unit);search(units,total+next.power,i);units.pop();
    }
  }
  for(const first of leaders) search([first.unit],first.power,0);
  const units = best.map((unit,index)=>({
    ...unit,
    name: index === 0 && bridgeCaptain ? unit.name : unit.name+(best.length>1 ? " "+(index+1) : ""),
  }));
  return { units, budget, spent, el: combinedEl(units.map(unit=>adaptiveMonster(unit).cr)) };
}
