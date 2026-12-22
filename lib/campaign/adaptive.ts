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
const FAMILIES = ["wolf", "goblin-1st-level-warrior", "kobold-1st-level-warrior", "hobgoblin-1st-level-warrior", "human-warrior-skeleton", "ghoul"] as const;
const CRYPT_TIERS = [0.25, 1/3, ...TIERS] as const;
const isCryptFamily = (id:string) => id === "human-warrior-skeleton" || id === "ghoul";
type Family = typeof FAMILIES[number];
const labels: Record<Family, string> = { wolf: "Lobo", "goblin-1st-level-warrior": "Goblin", "kobold-1st-level-warrior": "Kobold", "hobgoblin-1st-level-warrior": "Hobgoblin Capataz", "human-warrior-skeleton": "Esqueleto da vigília", ghoul: "Carniçal da cripta" };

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
    attacks:[attack],damageReduction:0,spellResistance:0,specialAttacksText:undefined,specialQualitiesText:undefined};
}
/** Fichas locais autorais, ND estimado v1 (não SRD). Sem poderes que o motor não possui. */
export function adaptiveMonster(unit: PlannedEncounterUnit): MonsterDef {
  const base = getMonster(unit.templateId);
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
  const levels = [base.cr, ...TIERS.filter(cr => cr !== base.cr && cr >= (family === "wolf" ? .5 : Math.max(1,base.cr)) && cr <= maxCr)].sort((a,b)=>a-b);
  return levels.map(cr => ({ templateId: family, ...(cr === base.cr ? {} : { variantCr: cr }),
    name: cr === base.cr ? labels[family] : cr < 1 ? labels[family]+" Faminto" : labels[family]+(cr >= 13 ? " Ancestral" : cr >= 7 ? " Veterano" : " de Elite") }));
}
function power(unit: PlannedEncounterUnit) { return crPower(adaptiveMonster(unit).cr); }
export function adaptiveRoster(spec: CampaignEncounterSpec, party: CharacterBuild[], settings: CampaignSettings, legacy: PlannedEncounterUnit[]) {
  const count = Math.max(1, party.length);
  const d = DIFFICULTIES.find(item => item.id === settings.difficulty)!;
  const base = legacy.reduce((sum,unit)=>sum+power(unit),0);
  // Calibrate to the published level-one lineup, then grow using summed SRD CR power (not average level).
  const copper = spec.rosterStrategy.startsWith("kobolds-copper-");
  const crypt=spec.rosterStrategy.startsWith("undead-crypt-");
  const ghoulLeader=spec.rosterStrategy === "undead-crypt-ghouls";
  const guardian = spec.rosterStrategy === "kobolds-copper-guardian";
  const ronda = spec.rosterStrategy === "kobolds-copper-ronda";
  const factor = ghoulLeader ? 0.65 : crypt ? 0.45 : guardian ? 0.65 : ronda ? 0.4 : copper ? 0.45 : spec.rosterStrategy === "wolves-caravan-ch01" ? 0.5 : spec.rosterStrategy === "goblins-mill-rescue" ? 0.25 : 0.4;
  const allLevelOne = party.every(hero=>hero.level===1);
  const budget = (allLevelOne && !crypt ? base : party.reduce((sum,h)=>sum+crPower(h.level),0)*factor) * d.multiplier;
  if (allLevelOne && !crypt && d.id === "adventurer") return { units: legacy, budget, spent: base, el: combinedEl(legacy.map(unit=>adaptiveMonster(unit).cr)) };
  const leader: Family = crypt ? (ghoulLeader ? "ghoul" : "human-warrior-skeleton") : copper ? "kobold-1st-level-warrior" : spec.rosterStrategy === "wolves-caravan-ch01" ? "wolf" : spec.rosterStrategy === "goblins-mill-rescue" ? "kobold-1st-level-warrior" : spec.rosterStrategy === "hobgoblin-mill-boss" ? "hobgoblin-1st-level-warrior" : "goblin-1st-level-warrior";
  const helpers: Family = crypt ? "human-warrior-skeleton" : copper ? "kobold-1st-level-warrior" : leader === "wolf" ? "wolf" : "goblin-1st-level-warrior";
  const cap = Math.min(spec.enemySpawns.length, count * 2, 6);
  const maxCr = Math.min(20, Math.max(...party.map(h=>h.level),1) + (d.id === "nightmare" ? 2 : 1));
  const leaders = options(leader,maxCr).filter(unit=>(!(guardian||ronda) || adaptiveMonster(unit).cr>=1) && (!ghoulLeader || budget<1 || adaptiveMonster(unit).cr>=1)).map(unit=>({unit:guardian ? {...unit,miniId:"guardiao-kobold" as const,name:"Guardião Kobold"+(unit.variantCr!>=7?" Veterano":"")} : ronda ? {...unit,name:"Contramestre Kobold"} : unit,power:power(unit)}));
  const pool = options(helpers,maxCr).map(unit=>({unit,power:power(unit)}));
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
      if(total+next.power>budget+1e-8 || (ghoulLeader && next.power>power(units[0]!)+1e-8)) break;
      units.push(next.unit);search(units,total+next.power,i);units.pop();
    }
  }
  for(const first of leaders) search([first.unit],first.power,0);
  const units = best.map((unit,index)=>({...unit,name:unit.name+(best.length>1 ? " "+(index+1) : "")}));
  return { units, budget, spent, el: combinedEl(units.map(unit=>adaptiveMonster(unit).cr)) };
}
