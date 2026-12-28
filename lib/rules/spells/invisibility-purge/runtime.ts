/** Private P1 contract: no caller in production combat/projection until all
 * consumers migrate together. This is truth, not a DTO or visibility grant. */
import {combatDistanceFeet,combatantElevationFeet,hasCombatLineOfEffect} from "../../terrain";
import {isVisionEffectActive,visionMagicSuppressedAt} from "../../vision-magic";
import type {ActiveEffect,Combatant,CombatState,CombatRuleVersion} from "../../types";

export const INVISIBILITY_PURGE_ID="invisibility-purge";
const trackedInvisibility=new Set(["spell:invisibility","spell:invisibility-greater","spell:invisibility-mass","spell:invisibility-sphere"]);
export function hasTrackedInvisibility(target:Pick<Combatant,"activeEffects">):boolean {
 return (target.activeEffects??[]).some(e=>trackedInvisibility.has(e.effectSpecId)&&isVisionEffectActive(e));
}
export function hasInvisibilityOutline(target:Pick<Combatant,"activeEffects">,magicSuppressed=false):boolean {
 return !magicSuppressed&&(target.activeEffects??[]).some(e=>isVisionEffectActive(e)&&(Boolean(e.glitterdustOutlined)||e.effectSpecId==="spell:glitterdust"));
}
/** Context-free legacy query: deliberately conservative/no position; do not
 * use it for actual target perception in a combat with available state. */
export function isInvisibleWithoutSpatialContext(target:Pick<Combatant,"activeEffects">,magicSuppressed=false):boolean {
 return !magicSuppressed&&!hasInvisibilityOutline(target)&&hasTrackedInvisibility(target);
}
export type InvisibilityTruth={raw:boolean;outline:boolean;antimagic:boolean;purge:boolean;effective:boolean};
type SpatialCombat=Pick<CombatState,"map"|"combatants">;

/** Base duration only. Metamagic and dismissal await authoritative cast host. */
export function makeInvisibilityPurgeEffect(input:{effectId:string;sourceActorId:string;casterLevel:number;appliedRound:number;rulesVersion:CombatRuleVersion}):ActiveEffect {
 const {effectId,sourceActorId,casterLevel,appliedRound,rulesVersion}=input;
 if(!effectId||!sourceActorId||!Number.isSafeInteger(casterLevel)||casterLevel<1||!Number.isSafeInteger(casterLevel*60)||!Number.isSafeInteger(appliedRound)||appliedRound<1)throw new Error("Purga: origem/NC/rodada inválidos.");
 return {id:effectId,effectSpecId:`spell:${INVISIBILITY_PURGE_ID}`,sourceActorId,casterLevel,appliedRound,rulesVersion,
  durationRounds:10*casterLevel,remainingRounds:10*casterLevel,durationSeconds:60*casterLevel,remainingSeconds:60*casterLevel,durationKind:"minutes",conditions:[],school:"evocation",dispellable:true,label:"Purga de Invisibilidade",sourceLabel:"Magia"};
}
function validPurgeRadius(carrier:Combatant,effect:ActiveEffect):number {
 if(effect.effectSpecId!==`spell:${INVISIBILITY_PURGE_ID}`||effect.sourceActorId!==carrier.id||effect.dispellable!==true||effect.school!=="evocation"||!isVisionEffectActive(effect))return 0;
 if(!(Number.isFinite(effect.remainingRounds)&&effect.remainingRounds!>0)&&!(Number.isFinite(effect.remainingSeconds)&&effect.remainingSeconds!>0))return 0;
 return Number.isSafeInteger(effect.casterLevel)&&effect.casterLevel!>=1&&Number.isSafeInteger(effect.casterLevel!*5)?effect.casterLevel!*5:0;
}
/** Radius follows the actual bearer; physical LoE not ordinary visual sight.
 * AMF at bearer suppresses emanation. A target's AMF is checked independently
 * and does not erase the radius or all other magic. Overlapping purges use OR. */
export function isInvisibilityPurgedAt(state:SpatialCombat,target:Combatant):boolean {
 return state.combatants.some(carrier=>{
  if(carrier.conditions.includes("dead")||carrier.hp<=-10)return false;
  const radius=Math.max(0,...(carrier.activeEffects??[]).map(e=>validPurgeRadius(carrier,e)));
  if(!radius||visionMagicSuppressedAt(state,carrier))return false;
  return combatDistanceFeet(state,carrier,target)<=radius&&hasCombatLineOfEffect(state,carrier.position,target.position,carrier.size,target.size,combatantElevationFeet(state.map,carrier),combatantElevationFeet(state.map,target));
 });
}
/** Only effects represented by the current combat model. Never infer innate
 * invisibility from name, sprite, monster appearance or projected visibility. */
export function resolveInvisibilityTruth(state:SpatialCombat,target:Combatant):InvisibilityTruth {
 const raw=hasTrackedInvisibility(target);
 const antimagic=visionMagicSuppressedAt(state,target);
 const outline=hasInvisibilityOutline(target,antimagic);
 const purge=isInvisibilityPurgedAt(state,target);
 return {raw,outline,antimagic,purge,effective:raw&&!outline&&!antimagic&&!purge};
}

/** Only the effective boolean for authoritative perception/attack callers.
 * Short-circuit context-free false to avoid terrain scans on ordinary actors. */
export function isInvisibleInCombat(state:SpatialCombat,target:Combatant):boolean {
 return isInvisibleWithoutSpatialContext(target)&&!visionMagicSuppressedAt(state,target)&&!isInvisibilityPurgedAt(state,target);
}
