/** Source-backed selection data, not runtime monsters; templates never silently
 * resolve to their untemplated base. SRD OGL v1.0a pinned in repo legal.ts. */
export const P3B_SOURCE = {
  collection:"Revised System Reference Document v3.5",
  file:"spells/spells-s.md",
  commit:"c7f30a0ce11a579f75456746f278a4c75f67b4c1",
  anchors:["summon-monster-i","summon-monster-ii","summon-monster-iii","summon-monster-iv","summon-monster-v","summon-monster-vi","summon-monster-vii","summon-monster-viii","summon-monster-ix","summon-natures-ally-i","summon-natures-ally-ii","summon-natures-ally-iii","summon-natures-ally-iv","summon-natures-ally-v","summon-natures-ally-vi","summon-natures-ally-vii","summon-natures-ally-viii","summon-natures-ally-ix"],
} as const;
export type Family="monster"|"nature";
export type Tier=1|2|3|4|5|6|7|8|9;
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
const row=(family:Family,tier:Tier,id:string,alignment:Alignment="N",opts:{template?:Template;water?:boolean;variantManual?:string;baseId?:string|null;descriptors?:Descriptor[];key?:string}={}):SummonOption=>({
  family,tier,key:opts.key??(opts.template?opts.template+"-"+id:id),baseMonsterId:opts.baseId===undefined?id:opts.baseId,alignment,
  descriptors:[...alignmentDescriptors(alignment),...(opts.descriptors??[])],
  ...(opts.template?{template:opts.template}:{}),...(opts.water?{aquaticOnly:true}:{}),
  ...(opts.variantManual?{variantManual:opts.variantManual}:{}),
});
const m=(tier:Tier,id:string,a:Alignment,template?:Template,water=false)=>row("monster",tier,id,a,{template,water});
const n=(tier:Tier,id:string,a:Alignment="N",water=false)=>row("nature",tier,id,a,{water});
const elements=(family:Family,tier:Tier,size="small")=>["air","earth","fire","water"].map(x=>row(family,tier,x+"-elemental-"+size,"N",{descriptors:[x as Descriptor]}));
const mephits=[["air","air"],["dust","air"],["earth","earth"],["fire","fire"],["ice","air"],["magma","fire"],["ooze","water"],["salt","earth"],["steam","fire"],["water","water"]] as const;
const mephitRows=mephits.map(([id,descriptor])=>row("monster",4,id+"-mephit","N",{descriptors:[descriptor]}));
const e=(family:Family,tier:Tier,id:string,alignment:Alignment="N",descriptors:Descriptor[]=[],water=false)=>row(family,tier,id,alignment,{descriptors,water});
const manualVariant=(tier:Tier,id:string,key:string,alignment:Alignment,reason:string)=>row("nature",tier,id,alignment,{key,variantManual:reason});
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
  m(4,"lantern-archon","LB"),m(4,"owl-giant","LB","celestial"),m(4,"eagle-giant","CB","celestial"),m(4,"lion","CB","celestial"),
  ...mephitRows,m(4,"dire-wolf","LM","fiendish"),m(4,"giant-wasp","LM","fiendish"),m(4,"giant-praying-mantis","NM","fiendish"),
  m(4,"shark-large","NM","fiendish",true),m(4,"yeth-hound","NM"),m(4,"monstrous-spider-large","CM","fiendish"),m(4,"snake-huge-viper","CM","fiendish"),m(4,"howler","CM"),
  m(5,"hound-archon","LB"),m(5,"bear-brown","LB","celestial"),m(5,"giant-stag-beetle","NB","celestial"),m(5,"sea-cat","NB","celestial",true),m(5,"griffon","CB","celestial"),
  ...elements("monster",5,"medium"),m(5,"achaierai","LM"),m(5,"bearded-devil","LM"),m(5,"deinonychus","LM","fiendish"),m(5,"dire-ape","LM","fiendish"),
  m(5,"dire-boar","NM","fiendish"),m(5,"shark-huge","NM","fiendish",true),m(5,"monstrous-scorpion-large","NM","fiendish"),m(5,"shadow-mastiff","NM"),
  m(5,"dire-wolverine","CM","fiendish"),m(5,"crocodile-giant","CM","fiendish"),m(5,"tiger","CM","fiendish"),
  m(6,"bear-polar","LB","celestial"),m(6,"orca","NB","celestial",true),m(6,"bralani","CB"),m(6,"dire-lion","CB","celestial"),
  ...elements("monster",6,"large"),m(6,"janni","N"),m(6,"chaos-beast","CN"),m(6,"chain-devil","LM"),m(6,"xill","LM"),
  m(6,"monstrous-centipede-gargantuan","NM","fiendish"),m(6,"rhinoceros","NM","fiendish"),m(6,"elasmosaurus","CM","fiendish",true),m(6,"monstrous-spider-huge","CM","fiendish"),m(6,"constrictor-snake-giant","CM","fiendish"),
  m(7,"elephant","LB","celestial"),m(7,"avoral","NB"),m(7,"baleen-whale","NB","celestial",true),e("monster",7,"djinni","CB",["air"]),
  ...elements("monster",7,"huge"),e("monster",7,"invisible-stalker","N",["air"]),m(7,"bone-devil","LM"),m(7,"megaraptor","LM","fiendish"),m(7,"monstrous-scorpion-huge","NM","fiendish"),
  m(7,"babau","CM"),m(7,"octopus-giant","CM","fiendish",true),m(7,"girallon","CM","fiendish"),
  m(8,"dire-bear","LB","celestial"),m(8,"cachalot-whale","NB","celestial",true),m(8,"triceratops","NB","celestial"),m(8,"lillend","CB"),
  ...elements("monster",8,"greater"),m(8,"squid-giant","LM","fiendish",true),m(8,"hellcat","LM"),m(8,"monstrous-centipede-colossal","NM","fiendish"),m(8,"dire-tiger","CM","fiendish"),
  m(8,"monstrous-spider-gargantuan","CM","fiendish"),m(8,"tyrannosaurus","CM","fiendish"),m(8,"vrock","CM"),
  m(9,"couatl","LB"),m(9,"leonal","NB"),m(9,"roc","CB","celestial"),...elements("monster",9,"elder"),m(9,"barbed-devil","LM"),
  m(9,"dire-shark","LM","fiendish",true),m(9,"monstrous-scorpion-gargantuan","NM","fiendish"),m(9,"night-hag","NM"),m(9,"bebilith","CM"),m(9,"monstrous-spider-colossal","CM","fiendish"),m(9,"hezrou","CM"),
  n(1,"dire-rat"),n(1,"eagle"),n(1,"monkey"),n(1,"octopus","N",true),n(1,"owl"),n(1,"porpoise","N",true),n(1,"snake-small-viper"),n(1,"wolf"),
  n(2,"bear-black"),n(2,"crocodile"),n(2,"dire-badger"),n(2,"dire-bat"),...elements("nature",2),n(2,"hippogriff"),n(2,"shark-medium","N",true),n(2,"snake-medium-viper"),n(2,"squid","N",true),n(2,"wolverine"),
  n(3,"ape"),n(3,"dire-weasel"),n(3,"dire-wolf"),n(3,"eagle-giant","NB"),n(3,"lion"),n(3,"owl-giant","NB"),
  row("nature",3,"satyr","CN",{variantManual:"without-pipes"}),n(3,"shark-large","N",true),n(3,"constrictor-snake"),n(3,"snake-large-viper"),row("nature",3,"thoqqua","N",{descriptors:["earth","fire"]}),
  e("nature",4,"juvenile-arrowhawk","N",["air"]),n(4,"bear-brown"),n(4,"crocodile-giant"),n(4,"deinonychus"),n(4,"dire-ape"),n(4,"dire-boar"),n(4,"dire-wolverine"),
  ...elements("nature",4,"medium"),e("nature",4,"flamebrother-salamander","NM",["fire"]),n(4,"sea-cat","N",true),n(4,"shark-huge","N",true),n(4,"snake-huge-viper"),
  n(4,"tiger"),e("nature",4,"juvenile-tojanida","N",["water"],true),n(4,"unicorn","CB"),e("nature",4,"minor-xorn","N",["earth"]),
  e("nature",5,"adult-arrowhawk","N",["air"]),n(5,"bear-polar"),n(5,"dire-lion"),n(5,"elasmosaurus","N",true),...elements("nature",5,"large"),
  n(5,"griffon"),n(5,"janni"),n(5,"rhinoceros"),manualVariant(5,"satyr","satyr-with-pipes","CN","with-pipes"),
  n(5,"constrictor-snake-giant"),n(5,"nixie"),e("nature",5,"adult-tojanida","N",["water"],true),n(5,"orca","N",true),
  n(6,"dire-bear"),...elements("nature",6,"huge"),n(6,"elephant"),n(6,"girallon"),n(6,"megaraptor"),n(6,"octopus-giant","N",true),
  manualVariant(6,"pixie","pixie-no-special-arrows","NB","no-special-arrows-or-irresistible-dance"),e("nature",6,"average-salamander","NM",["fire"]),n(6,"baleen-whale","N",true),
  e("nature",6,"average-xorn","N",["earth"]),
  e("nature",7,"elder-arrowhawk","N",["air"]),n(7,"dire-tiger"),...elements("nature",7,"greater"),e("nature",7,"djinni","NB",["air"]),e("nature",7,"invisible-stalker","N",["air"]),
  manualVariant(7,"pixie","pixie-sleep-arrows","NB","sleep-arrows-no-irresistible-dance"),n(7,"squid-giant","N",true),n(7,"triceratops"),n(7,"tyrannosaurus"),
  n(7,"cachalot-whale","N",true),e("nature",7,"elder-xorn","N",["earth"]),
  n(8,"dire-shark","N",true),n(8,"roc"),e("nature",8,"noble-salamander","NM",["fire"]),e("nature",8,"elder-tojanida","N",["water"]),
  ...elements("nature",9,"elder"),manualVariant(9,"grig","grig-with-fiddle","NB","with-fiddle"),manualVariant(9,"pixie","pixie-sleep-memory-arrows","NB","sleep-memory-arrows-no-irresistible-dance"),
  row("nature",9,"celestial-charger-7th-level-cleric","CB",{variantManual:"verify-exact-celestial-charger-spellcasting-and-inventory"}),

];
export const SUMMON_OPTIONS:readonly Readonly<SummonOption>[] = Object.freeze(catalog.map(c=>Object.freeze({...c,descriptors:Object.freeze(c.descriptors)})));
const ROMAN=["i","ii","iii","iv","v","vi","vii","viii","ix"] as const;
type Roman=typeof ROMAN[number];
export type SummonSpellId=`summon-monster-${Roman}`|`summon-natures-ally-${Roman}`;
export const SUMMON_SPELL_IDS:readonly SummonSpellId[]=Object.freeze(ROMAN.flatMap(r=>[`summon-monster-${r}` as const,`summon-natures-ally-${r}` as const]));
export function spellTier(id:string):{family:Family;tier:Tier}|null {
  if(!SUMMON_SPELL_IDS.includes(id as SummonSpellId))return null;
  return {family:id.startsWith("summon-monster-")?"monster":"nature",tier:(ROMAN.indexOf(id.split("-").at(-1) as Roman)+1) as Tier};
}
