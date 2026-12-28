import type {SpellDef} from "./catalog";
export const INSTANT_DEATH_SPELL_IDS=["finger-of-death","power-word-kill"] as const;
export type InstantDeathSpellId=typeof INSTANT_DEATH_SPELL_IDS[number];
export function isInstantDeathSpellId(id:string):id is InstantDeathSpellId{return (INSTANT_DEATH_SPELL_IDS as readonly string[]).includes(id);}
export const INSTANT_DEATH_SPELLS:SpellDef[]=[
 {id:"finger-of-death",name:"Dedo da Morte",level:7,school:"necromancy",target:"enemy",rangeFeet:25,rangeSpec:{kind:"close",baseFeet:25,perLevelFeet:5,stepLevels:2},
  support:"reference",description:"Fortitude para sobreviver; em sucesso, 3d6 + NC (máx. +25) de dano. RM sim.",classes:["wizard","sorcerer"],levelsByList:{druid:8,wizard:7,sorcerer:7},descriptors:["death"],save:"fort",components:{verbal:true,somatic:true,material:false}},
 {id:"power-word-kill",name:"Palavra de Poder: Matar",level:9,school:"enchantment",target:"enemy",rangeFeet:25,rangeSpec:{kind:"close",baseFeet:25,perLevelFeet:5,stepLevels:2},
  support:"reference",description:"Morte imediata se até 100 PV atuais. Afeta a mente, sem TR, RM sim.",classes:["wizard","sorcerer"],levelsByList:{wizard:9,sorcerer:9,"domain:war":9},descriptors:["death","mind-affecting"],components:{verbal:true,somatic:false,material:false}}
];
