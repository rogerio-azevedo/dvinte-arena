/** Optional versioned host record for future R4 runtime. Not installed in shared
 * CombatState/store/schema. No defaults; old encounters remain manual.
 * Actor source identity and provenance are checked by the authoritative loader,
 * never by matching a displayed name or inferring from race/monster texture. */
import {z} from "zod";
import type {CombatState} from "../types";
import {getMonster,isArenaMonsterId} from "@/lib/data/srd/monsters";
import type {R4HostCreatureFacts} from "./r4-host-adapter";
import {DIVINE_WORD_SPELL_IDS,deepFreeze,type DivineWordSpellId,type PlanarContextInput} from "./r4-divine-words";

const key=z.string().min(1).max(180);
export const R4DivineWordIdSchema=z.enum(DIVINE_WORD_SPELL_IDS);
export function isDivineWordSpellId(value:unknown):value is DivineWordSpellId{
  return typeof value==="string"&&(DIVINE_WORD_SPELL_IDS as readonly string[]).includes(value);
}
export function normalizeR4AllowedWordIds(ids:readonly unknown[]|undefined):readonly DivineWordSpellId[]|null{
  if(!Array.isArray(ids)||!ids.length||ids.length>DIVINE_WORD_SPELL_IDS.length)return null;
  if(!ids.every(isDivineWordSpellId)||new Set(ids).size!==ids.length)return null;
  return DIVINE_WORD_SPELL_IDS.filter(id=>ids.includes(id));
}
const source=z.object({kind:z.enum(["scene-canon","gm-adjudicated","explicit-source"]),reference:key,revision:key}).strict();
const creatureType=z.enum(["aberration","animal","construct","dragon","elemental","fey","giant","humanoid","magical-beast","monstrous-humanoid","ooze","outsider","plant","undead","vermin"]);
const intrinsicImmunities=z.object({
 immuneToSonic:z.boolean(),immuneToDeafness:z.boolean(),immuneToSlow:z.boolean(),immuneToBlindness:z.boolean(),
 immuneToDaze:z.boolean(),immuneToWeakened:z.boolean(),immuneToStun:z.boolean(),immuneToParalysis:z.boolean(),
 immuneToMindAffecting:z.boolean(),immuneToConfusion:z.boolean(),immuneToBanishment:z.boolean(),immuneToInstantKill:z.boolean(),
 hasStrengthScore:z.boolean(),mindless:z.boolean(),sightless:z.boolean(),
}).strict();
const actorFact=z.object({
  actorId:key,
  binding:z.discriminatedUnion("kind",[
    z.object({kind:z.literal("encounter-build"),buildId:key}).strict(),
    z.object({kind:z.literal("srd-template"),templateId:key}).strict(),
    z.object({kind:z.literal("gm-unit"),unitSourceId:key}).strict(),
  ]),
  provenance:source,
  creatureType,intrinsicImmunities,alignment:z.enum(["LB","NB","CB","LN","N","CN","LM","NM","CM"]),hitDiceCount:z.number().positive().finite(),
  homePlaneId:key, isExtraplanar:z.boolean(), canHearNaturally:z.boolean(), canSpeakNaturally:z.boolean(),
  /** Explicit list of authoritative subtypes. Empty means verified absence,
   * never omit or derive from base type. */
  subtypeEvidence:z.discriminatedUnion("kind",[
    z.object({kind:z.literal("explicit-source"),subtypes:z.array(key).max(20)}).strict(),
    z.object({kind:z.literal("canonical-srd-type")}).strict(),
  ]),
}).strict();
/** GM adjudication may supply explicit facts, never authority/binding/revision.
 * The server stamps these from the active encounter under its existing GM ACL. */
export const R4GmFactsInputSchema=z.object({
  currentPlaneId:key,currentPlaneIsTransitive:z.boolean(),
  allowWordPilot:z.boolean().optional(),
  publicPilotEligibilityConsent:z.boolean().optional(),
  /** Optional explicit per-word opt-in. Omitted with allowWordPilot + consent
   * preserves the conservative Dictum-only default; never enables unrequested words. */
  allowedWordIds:z.array(R4DivineWordIdSchema).max(DIVINE_WORD_SPELL_IDS.length).optional(),
  actors:z.array(actorFact.omit({binding:true,provenance:true,subtypeEvidence:true}).extend({
    subtypes:z.array(key).max(20),
  }).strict()).min(1).max(256),
}).strict();
export type R4GmFactsInput=z.infer<typeof R4GmFactsInputSchema>;
export interface R4PersistedHostFacts {
  version:"r4-host-facts-v1";campaignId:string;sessionId:string;runId:string;authoredByGmUserId:string;
  combatHash:string; factsHash:string; record:R4SceneFactsRecord;allowWordPilot?:true;publicPilotEligibilityConsent?:true;
  allowedWordIds?:readonly DivineWordSpellId[];
}
export interface R4CapturedOrigin {
  campaignId:string;sessionId:string;runId:string;encounterId:string;revisionId:string;capturedAtRevision:number;
  actorId:string; buildHash:string; grantedDomains:readonly string[]; deityId:string;
  entries:readonly {entryId:string;spellId:string;domainRestricted:boolean;exactDomainId?:string}[];
}
export const R4SceneFactsSchema=z.object({
  version:z.literal("r4-scene-facts-v1"),
  encounterId:key,sceneSourceKey:key,currentRevision:z.number().int().nonnegative(),
  currentPlaneId:key,currentPlaneIsTransitive:z.boolean(),planeProvenance:source,
  actors:z.array(actorFact).max(256),
}).strict();
export type R4SceneFactsRecord=z.infer<typeof R4SceneFactsSchema>;
type ActorFact=z.infer<typeof actorFact>;
/** Future trusted ingress must provide exact scene source/bindings from store
 * and verify provenance (source reference/revision, GM role if adjudicated). */
export interface R4SceneFactAuthority{
  encounterId:string;sceneSourceKey:string;currentRevision:number;
  verifySceneProvenance(facts:Readonly<R4SceneFactsRecord>):boolean;
  verifyActorProvenance(fact:Readonly<ActorFact>):boolean;
}
export type R4SceneFactsResult={kind:"verified";executable:false;plane:PlanarContextInput;creatureFacts:Readonly<Record<string,R4HostCreatureFacts>>}|{kind:"manual";reason:string};
function manual(reason:string):R4SceneFactsResult{return {kind:"manual",reason};}
/** Canonical bestiary explicit parenthesized subtype list only. If parsed type
 * lacks that information, require explicit GM/source evidence, never infer []. */
function canonicalSubtypes(templateId:string):string[]|null{
  if(!isArenaMonsterId(templateId))return null;
  const def=getMonster(templateId);
  if(def.id!==templateId)return null;
  const found=/\(([^()]*)\)\s*$/.exec(def.type);
  if(!found)return null;
  const subtypes=found[1]!.split(",").map(x=>x.trim().toLowerCase().replaceAll(" ","-")).filter(Boolean);
  if(!subtypes.length||new Set(subtypes).size!==subtypes.length)return null;
  return subtypes;
}
export function resolveR4SceneFacts(raw:unknown,state:CombatState,casterId:string,authority:R4SceneFactAuthority):R4SceneFactsResult {
  const parsed=R4SceneFactsSchema.safeParse(raw);
  if(!parsed.success)return manual("scene-facts-absent-or-invalid");
  const record=deepFreeze(parsed.data);
  if(record.encounterId!==authority.encounterId||record.sceneSourceKey!==authority.sceneSourceKey||record.currentRevision!==authority.currentRevision||
    !authority.verifySceneProvenance(record))return manual("scene-provenance-unverified");
  if(new Set(record.actors.map(a=>a.actorId)).size!==record.actors.length)return manual("duplicate-actor-facts");
  const facts:Record<string,R4HostCreatureFacts>=Object.create(null);
  for(const actor of state.combatants){
    const a=record.actors.find(f=>f.actorId===actor.id);
    // Conservative full-scene preflight; missing metadata even on distant actor
    // is not exposed to player via different message/target count.
    if(!a||!authority.verifyActorProvenance(a)||(actor.alignment!==undefined&&actor.alignment!==a.alignment)||(actor.hitDiceCount!==undefined&&actor.hitDiceCount!==a.hitDiceCount))return manual("actor-provenance-or-hd-unverified");
    if(a.binding.kind==="encounter-build"&&(actor.kind!=="pc"||a.binding.buildId!==actor.id))return manual("actor-build-mismatch");
    if(a.binding.kind==="srd-template"&&(actor.kind!=="monster"||actor.templateId!==a.binding.templateId||!isArenaMonsterId(a.binding.templateId)))return manual("actor-template-mismatch");
    const actualType=actor.undead?"undead":actor.construct?"construct":actor.creatureType?.split("(")[0]?.trim().toLowerCase().replaceAll(" ","-");
    if(actualType&&actualType!==a.creatureType)return manual("actor-creature-type-mismatch");
    if(a.binding.kind==="srd-template"&&getMonster(a.binding.templateId).type.split("(")[0]?.trim().toLowerCase().replaceAll(" ","-")!==a.creatureType)return manual("template-creature-type-mismatch");
    const subtype=a.subtypeEvidence.kind==="explicit-source"?a.subtypeEvidence.subtypes.map(s=>s.trim().toLowerCase()):a.binding.kind==="srd-template"?canonicalSubtypes(a.binding.templateId):null;
    if(!subtype||subtype.some(s=>!s)||new Set(subtype).size!==subtype.length||
      (record.currentPlaneIsTransitive&&a.isExtraplanar)||
      (a.homePlaneId===record.currentPlaneId&&a.isExtraplanar)||
      (!record.currentPlaneIsTransitive&&a.homePlaneId!==record.currentPlaneId&&!a.isExtraplanar))return manual("planar-or-subtype-inconsistent");
    // Source metadata can establish non-current home plane while explicit status
    // records current deafness/silence via CombatState, not this immutable proof.
    const currentSubtypes=[...subtype.filter(s=>s!=="extraplanar"),...(a.isExtraplanar?["extraplanar"]:[])];
    facts[actor.id]={creatureType:a.creatureType,alignment:a.alignment,hitDice:a.hitDiceCount,immunities:a.intrinsicImmunities,subtypes:currentSubtypes,homePlaneId:a.homePlaneId,isExtraplanar:a.isExtraplanar,
      canHearNaturally:a.canHearNaturally,canSpeakNaturally:a.canSpeakNaturally,
      perception:{knownToCaster:false}};
  }
  if(record.actors.some(a=>!state.combatants.some(c=>c.id===a.actorId)))return manual("unknown-actor-facts");
  const own=facts[casterId];
  if(!own)return manual("caster-facts-unverified");
  return deepFreeze({kind:"verified",executable:false,plane:{currentPlaneId:record.currentPlaneId,currentPlaneIsTransitive:record.currentPlaneIsTransitive,casterHomePlaneId:own.homePlaneId},creatureFacts:facts});
}
/** Future lifecycle uses host monotonic caster-turn ordinal, not target start
 * or map round (extra/held/removed units). This is just an expiry contract. */
export function r4CasterAnchoredExpiry(startCasterTurn:number,durationRounds:number):number|null{
  if(!Number.isSafeInteger(startCasterTurn)||startCasterTurn<0||!Number.isSafeInteger(durationRounds)||durationRounds<1||
    !Number.isSafeInteger(startCasterTurn+durationRounds))return null;
  return startCasterTurn+durationRounds;
}
