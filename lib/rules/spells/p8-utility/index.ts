/** Pure P8 proposal contract; no dispatcher, state mutation or public projection. */
export const P8_IDS = ["delay-poison","regenerate","find-traps","status","water-breathing","water-walk","pass-without-trace","hide-from-animals","hide-from-undead","air-walk"] as const;
export type P8Id = typeof P8_IDS[number];
type Spec = {roundsPerLevel:number|null; targetLimit:"one"|"self"|"per-level"|"per-three"|"touched"; save:"none"|"fort"|"will"; sr:boolean; castRounds:number; dismissible:boolean; dependency:string};
export const P8_SPECS: Readonly<Record<P8Id,Spec>> = {
 "delay-poison":{roundsPerLevel:600,targetLimit:"one",save:"fort",sr:true,castRounds:0,dismissible:false,dependency:"poison onset/expiry ledger; no retrospective healing"},
 regenerate:{roundsPerLevel:null,targetLimit:"one",save:"fort",sr:true,castRounds:3,dismissible:false,dependency:"three-round channel, anatomy and healing ledger"},
 "find-traps":{roundsPerLevel:10,targetLimit:"self",save:"none",sr:false,castRounds:0,dismissible:false,dependency:"trap search only; no disable permission"},
 status:{roundsPerLevel:600,targetLimit:"per-three",save:"will",sr:true,castRounds:0,dismissible:false,dependency:"consent, same-plane proof and private viewer projection"},
 "water-breathing":{roundsPerLevel:1200,targetLimit:"touched",save:"will",sr:true,castRounds:0,dismissible:false,dependency:"shared divided duration; aquatic breath model"},
 "water-walk":{roundsPerLevel:100,targetLimit:"per-level",save:"will",sr:true,castRounds:0,dismissible:true,dependency:"fluid surfaces, rising 60ft/round; lava heat still applies"},
 "pass-without-trace":{roundsPerLevel:600,targetLimit:"per-level",save:"will",sr:true,castRounds:0,dismissible:true,dependency:"tracking trace model, not invisibility"},
 "hide-from-animals":{roundsPerLevel:100,targetLimit:"per-level",save:"will",sr:true,castRounds:0,dismissible:true,dependency:"animal sensory exclusion; shared break group"},
 "hide-from-undead":{roundsPerLevel:100,targetLimit:"per-level",save:"will",sr:true,castRounds:0,dismissible:true,dependency:"undead observer saves, shared break group, private projection"},
 "air-walk":{roundsPerLevel:100,targetLimit:"one",save:"none",sr:true,castRounds:0,dismissible:false,dependency:"45-degree air walking, wind, fall/dispelling, trained mounts"},
};
export const P8_ADAPTER_MANIFEST = P8_IDS.map(id=>({id, catalogSupport:"reference" as const,runtimeEnabled:id==="regenerate"||id==="find-traps",dependency:P8_SPECS[id].dependency}));
export type Target = {id:string; living:boolean; willing:boolean; touched:boolean; size:"fine"|"diminutive"|"tiny"|"small"|"medium"|"large"|"huge"|"gargantuan"|"colossal"};
type Intent = {id:P8Id; casterId:string; casterLevel:number; targets:readonly Target[]; sourceVerified:boolean};
export type Proposal =
 | {kind:"manual";reason:string}
 | {kind:"proposal";id:P8Id;targetIds:readonly string[];durationSeconds:number|null;castRounds:number;requiresHarmlessResolution:boolean;runtimeEnabled:false};
/** Host supplies authoritative source, touch and consent facts; no slot or RNG consumed. */
export function proposeP8(i:Intent):Proposal {
 const spec=P8_SPECS[i.id];
 if(!spec||!i.sourceVerified||!Number.isSafeInteger(i.casterLevel)||i.casterLevel<1||i.casterLevel>100||!i.casterId) return {kind:"manual",reason:"source"};
 const count=i.targets.length;
 const max=spec.targetLimit==="per-level"?i.casterLevel:spec.targetLimit==="per-three"?Math.floor(i.casterLevel/3):spec.targetLimit==="touched"?Infinity:1;
 if(count<1||count>max||new Set(i.targets.map(t=>t.id)).size!==count) return {kind:"manual",reason:"target-count"};
 if(i.targets.some(t=>!t.id||!t.willing||(spec.targetLimit!=="self"&&!t.touched)))return {kind:"manual",reason:"unverified-target"};
 if(spec.targetLimit==="self"&&i.targets[0].id!==i.casterId)return {kind:"manual",reason:"personal"};
 if(["regenerate","status","water-breathing"].includes(i.id)&&i.targets.some(t=>!t.living))return {kind:"manual",reason:"living-only"};
 if(i.id==="air-walk"&&i.targets[0].size==="colossal")return {kind:"manual",reason:"size"};
 const total=spec.roundsPerLevel===null?null:spec.roundsPerLevel*i.casterLevel*6;
 // Water Breathing splits a single pool, not a copy per target. Whole-second
 // rounding down avoids granting time not present in the original pool.
 const durationSeconds=total===null?null:i.id==="water-breathing"?Math.floor(total/count):total;
 return {kind:"proposal",id:i.id,targetIds:i.targets.map(t=>t.id),durationSeconds,castRounds:spec.castRounds,requiresHarmlessResolution:spec.sr||spec.save!=="none",runtimeEnabled:false};
}
export function regenerateRecovery(cl:number, dice:readonly number[], living:boolean, memberPresentAndTouching:boolean, regrowthDice:readonly number[]=[]){
 if(!living||!Number.isSafeInteger(cl)||cl<1||dice.length!==4||dice.some(d=>!Number.isInteger(d)||d<1||d>8))return null;
 if(!memberPresentAndTouching&&(regrowthDice.length!==2||regrowthDice.some(d=>!Number.isInteger(d)||d<1||d>10)))return null;
 return {healing:dice.reduce((a,b)=>a+b,0)+Math.min(cl,35),removeFatigue:true,removeExhaustion:true,clearNonlethal:true,
 regrowthRounds:memberPresentAndTouching?1:regrowthDice.reduce((a,b)=>a+b,0)};
}
export const trapSearchInsight=(cl:number)=>Number.isSafeInteger(cl)&&cl>0?Math.min(10,Math.floor(cl/2)):null;
export type WardTrigger="touch-animal"|"touch-undead"|"attack-any"|"turn-undead"|"command-undead"|"other";
export function wardGroupBreak(id:"hide-from-animals"|"hide-from-undead", trigger:WardTrigger):boolean {
 return trigger==="attack-any"||(id==="hide-from-animals"&&trigger==="touch-animal")||(id==="hide-from-undead"&&["touch-undead","turn-undead","command-undead"].includes(trigger));
}
export function statusLinkActive(alive:boolean, samePlane:boolean|undefined):boolean|null {
 return !alive?false:samePlane===undefined?null:samePlane;
}
/** Unknown poison clock never erased; explicit delay until effect expiration. */
export function poisonDeferredUntil(originalDueSeconds:number, protectionEndSeconds:number){
 if(!Number.isSafeInteger(originalDueSeconds)||!Number.isSafeInteger(protectionEndSeconds)||originalDueSeconds<0||protectionEndSeconds<0)return null;
 return Math.max(originalDueSeconds,protectionEndSeconds);
}
export function airWalkHorizontalLimit(normalSpeedFeet:number, uphillOrDownhill:boolean){
 if(!Number.isFinite(normalSpeedFeet)||normalSpeedFeet<0)return null;
 return uphillOrDownhill?normalSpeedFeet/2:normalSpeedFeet;
}
