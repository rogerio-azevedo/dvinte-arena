/** Source-backed selection data, not runtime monsters; templates never silently
 * resolve to their untemplated base. SRD OGL v1.0a pinned in repo legal.ts. */
export const P3B_SOURCE = {
  collection:"Revised System Reference Document v3.5",
  file:"spells/spells-s.md",
  commit:"c7f30a0ce11a579f75456746f278a4c75f67b4c1",
  anchors:["summon-monster-i","summon-monster-ii","summon-monster-iii","summon-natures-ally-i","summon-natures-ally-ii","summon-natures-ally-iii"],
} as const;
export type Family="monster"|"nature";
export type Tier=1|2|3;
export type Alignment="LB"|"NB"|"CB"|"LN"|"N"|"CN"|"LM"|"NM"|"CM";
export type Template="celestial"|"fiendish";
export type Descriptor="air"|"chaos"|"earth"|"evil"|"fire"|"good"|"law"|"water";
export interface SummonOption {
  family:Family; tier:Tier; key:string; baseMonsterId:string|null; alignment:Alignment;
  descriptors:readonly Descriptor[]; template?:Template; aquaticOnly?:true;
  /** Manual until exact special equipment/abilities subset is represented. */
  variantManual?:string;
}
const alignmentDescriptors=(a:Alignment):Descriptor[]=>[
  ...(a[0]==="L"?["law" as const]:a[0]==="C"?["chaos" as const]:[]),
  ...(a.endsWith("B")?["good" as const]:a.endsWith("M")?["evil" as const]:[]),
];
const row=(family:Family,tier:Tier,id:string,alignment:Alignment="N",opts:{template?:Template;water?:boolean;variantManual?:string;baseId?:string|null;descriptors?:Descriptor[]}={}):SummonOption=>({
  family,tier,key:opts.template?opts.template+"-"+id:id,baseMonsterId:opts.baseId===undefined?id:opts.baseId,alignment,
  descriptors:[...alignmentDescriptors(alignment),...(opts.descriptors??[])],
  ...(opts.template?{template:opts.template}:{}),...(opts.water?{aquaticOnly:true}:{}),
  ...(opts.variantManual?{variantManual:opts.variantManual}:{}),
});
const m=(tier:Tier,id:string,a:Alignment,template?:Template,water=false)=>row("monster",tier,id,a,{template,water});
const n=(tier:Tier,id:string,a:Alignment="N",water=false)=>row("nature",tier,id,a,{water});
const elements=(family:Family,tier:Tier)=>["air","earth","fire","water"].map(x=>row(family,tier,x+"-elemental-small","N",{descriptors:[x as Descriptor]}));
const catalog:SummonOption[]=[
  m(1,"dog","LB","celestial"),m(1,"owl","LB","celestial"),m(1,"giant-fire-beetle","NB","celestial"),m(1,"porpoise","NB","celestial",true),
  m(1,"badger","CB","celestial"),m(1,"monkey","CB","celestial"),m(1,"dire-rat","LM","fiendish"),m(1,"raven","LM","fiendish"),
  m(1,"monstrous-centipede-medium","NM","fiendish"),m(1,"monstrous-scorpion-small","NM","fiendish"),
  m(1,"hawk","CM","fiendish"),m(1,"monstrous-spider-small","CM","fiendish"),m(1,"octopus","CM","fiendish",true),m(1,"snake-small-viper","CM","fiendish"),
  m(2,"giant-bee","LB","celestial"),m(2,"giant-bombardier-beetle","NB","celestial"),m(2,"dog-riding","NB","celestial"),m(2,"eagle","CB","celestial"),
  row("monster",2,"lemure","LM",{baseId:null,variantManual:"catalog-id-missing"}),m(2,"squid","LM","fiendish",true),m(2,"wolf","LM","fiendish"),
  m(2,"monstrous-centipede-large","NM","fiendish"),m(2,"monstrous-scorpion-medium","NM","fiendish"),m(2,"shark-medium","NM","fiendish",true),
  m(2,"monstrous-spider-medium","CM","fiendish"),m(2,"snake-medium-viper","CM","fiendish"),
  m(3,"bear-black","LB","celestial"),m(3,"bison","NB","celestial"),m(3,"dire-badger","CB","celestial"),m(3,"hippogriff","CB","celestial"),
  ...elements("monster",3),m(3,"ape","LM","fiendish"),m(3,"dire-weasel","LM","fiendish"),row("monster",3,"hellhound","LM",{descriptors:["fire"]}),m(3,"constrictor-snake","LM","fiendish"),
  m(3,"boar","NM","fiendish"),m(3,"dire-bat","NM","fiendish"),m(3,"monstrous-centipede-huge","NM","fiendish"),
  m(3,"crocodile","CM","fiendish"),m(3,"dretch","CM"),m(3,"snake-large-viper","CM","fiendish"),m(3,"wolverine","CM","fiendish"),
  n(1,"dire-rat"),n(1,"eagle"),n(1,"monkey"),n(1,"octopus","N",true),n(1,"owl"),n(1,"porpoise","N",true),n(1,"snake-small-viper"),n(1,"wolf"),
  n(2,"bear-black"),n(2,"crocodile"),n(2,"dire-badger"),n(2,"dire-bat"),...elements("nature",2),n(2,"hippogriff"),n(2,"shark-medium","N",true),n(2,"snake-medium-viper"),n(2,"squid","N",true),n(2,"wolverine"),
  n(3,"ape"),n(3,"dire-weasel"),n(3,"dire-wolf"),n(3,"eagle-giant","NB"),n(3,"lion"),n(3,"owl-giant","NB"),
  row("nature",3,"satyr","CN",{variantManual:"without-pipes"}),n(3,"shark-large","N",true),n(3,"constrictor-snake"),n(3,"snake-large-viper"),row("nature",3,"thoqqua","N",{descriptors:["earth","fire"]}),
];
export const SUMMON_OPTIONS:readonly Readonly<SummonOption>[] = Object.freeze(catalog.map(c=>Object.freeze({...c,descriptors:Object.freeze(c.descriptors)})));
export const SUMMON_SPELL_IDS=Object.freeze(["summon-monster-i","summon-monster-ii","summon-monster-iii","summon-natures-ally-i","summon-natures-ally-ii","summon-natures-ally-iii"] as const);
export type SummonSpellId=typeof SUMMON_SPELL_IDS[number];
export function spellTier(id:string):{family:Family;tier:Tier}|null {
  if(!SUMMON_SPELL_IDS.includes(id as SummonSpellId))return null;
  return {family:id.startsWith("summon-monster-")?"monster":"nature",tier:id.endsWith("-iii")?3:id.endsWith("-ii")?2:1};
}
