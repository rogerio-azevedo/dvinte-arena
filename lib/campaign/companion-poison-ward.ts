import type {AnimalCompanionRecord} from "@/lib/rules/companions";
import type {CharacterBuild} from "@/lib/rules/types";
import type {CampaignSaveV1} from "./types";

/**
 * Story-only dormant receipt. No Combatant/ActiveEffect mutation is performed by
 * this module. A future host must construct the receipt from an actual cast
 * and settle it against the authoritative combat effect at combat completion.
 * The clock is the Story game clock, never Date.now().
 */
export interface StoryCompanionPoisonWard {
  version: 1;
  spellId: "neutralize-poison";
  effectId: string;
  sourceHeroId: string;
  targetCompanionId: string;
  ownerHeroId: string;
  casterLevel: number;
  anchorElapsedSeconds: number;
  expiresElapsedSeconds: number;
  /** Host-bound, dormant until verified against committed event AND ledger. */
  proof?: StoryCompanionWardProof;
}
export interface StoryCompanionWardProof {
  campaignId: string;
  actorUserId: string;
  requestKey: string;
  entryId: string;
  eventRevision: number;
}

export interface StoryCompanionRecord extends AnimalCompanionRecord {
  /** Internal Story snapshot only; never accepted from global companion records or projected to players. */
  storyPoisonWard?: StoryCompanionPoisonWard;
}

const token=/^[a-zA-Z0-9_:-]{1,128}$/;
const keys=new Set(["version","spellId","effectId","sourceHeroId","targetCompanionId","ownerHeroId","casterLevel","anchorElapsedSeconds","expiresElapsedSeconds"]);
const safeInt=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;

/** Parse exactly one finite, normal Neutralize Poison ward bound to this Story animal and roster.
 * Reject arbitrary effect payloads, metamagic, private/source NPC IDs, mismatched identity, and dead animals.
 * Invalid receipt is dropped independently; do not discard an otherwise valid living/dead companion.
 */
export function parseStoryCompanionPoisonWard(
  record: StoryCompanionRecord,
  heroes: readonly CharacterBuild[],
): StoryCompanionPoisonWard | undefined {
  const raw=record.storyPoisonWard;
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).filter(k=>k!=="proof").length!==keys.size||Object.keys(raw).some(k=>k!=="proof"&&!keys.has(k)))return;
  const owner=heroes.find(h=>h&&h.id===record.ownerEntityId&&(!h.ownerId||h.ownerId===record.ownerUserId));
  if(!owner||typeof record.id!=="string"||!/^story_comp_[0-9a-f]{16}$/.test(record.id)||record.ownerContext!=="character"||record.kind!=="animal-companion"||record.status!=="active"||
    !record.vitals||!Number.isFinite(record.vitals.currentHp)||record.vitals.currentHp<=-10||record.vitals.deathRecordedAt||!Array.isArray(record.vitals.conditions)||record.vitals.conditions.includes("dead"))return;
  if(raw.version!==1||raw.spellId!=="neutralize-poison"||typeof raw.effectId!=="string"||!token.test(raw.effectId)||
    typeof raw.sourceHeroId!=="string"||!heroes.some(h=>h&&h.id===raw.sourceHeroId)||
    raw.targetCompanionId!==record.id||raw.ownerHeroId!==record.ownerEntityId||
    !safeInt(raw.casterLevel)||raw.casterLevel<1||!Number.isSafeInteger(raw.casterLevel*600)||
    !safeInt(raw.anchorElapsedSeconds)||!safeInt(raw.expiresElapsedSeconds)||raw.expiresElapsedSeconds<=raw.anchorElapsedSeconds||
    raw.expiresElapsedSeconds-raw.anchorElapsedSeconds>raw.casterLevel*600)return;
  const proof=raw.proof;
  if(proof!==undefined&&(!proof||typeof proof!=="object"||Array.isArray(proof)||Object.keys(proof).length!==5||
    !["campaignId","actorUserId","requestKey","entryId"].every(key=>typeof proof[key as "campaignId"]==="string"&&token.test(proof[key as "campaignId"]))||
    Object.keys(proof).some(k=>!["campaignId","actorUserId","requestKey","entryId","eventRevision"].includes(k))||!safeInt(proof.eventRevision)||proof.eventRevision<1))return;
  return {version:1,spellId:"neutralize-poison",effectId:raw.effectId,sourceHeroId:raw.sourceHeroId,targetCompanionId:raw.targetCompanionId,
    ownerHeroId:raw.ownerHeroId,casterLevel:raw.casterLevel,anchorElapsedSeconds:raw.anchorElapsedSeconds,expiresElapsedSeconds:raw.expiresElapsedSeconds,...(proof?{proof:{campaignId:proof.campaignId,actorUserId:proof.actorUserId,requestKey:proof.requestKey,entryId:proof.entryId,eventRevision:proof.eventRevision}}:{})};
}

/** Detached timing preview for future hydration. Missing/rewound clock fails closed.
 * It deliberately returns no ActiveEffect and grants no immunity.
 */
export function resolveStoryCompanionWardTiming(record:StoryCompanionRecord,heroes:readonly CharacterBuild[],clock:unknown) {
  const ward=parseStoryCompanionPoisonWard(record,heroes);
  const elapsed=clock&&typeof clock==="object"&&!Array.isArray(clock)?(clock as {elapsedSeconds?:unknown}).elapsedSeconds:undefined;
  if(!ward||!safeInt(elapsed)||elapsed<ward.anchorElapsedSeconds||elapsed>=ward.expiresElapsedSeconds)return;
  const remainingSeconds=ward.expiresElapsedSeconds-elapsed;
  return {ward,remainingSeconds,remainingRounds:Math.ceil(remainingSeconds/6)};
}

export type StoryWardReceiptVerifier=(record:StoryCompanionRecord,heroes:readonly CharacterBuild[],clock:unknown,resources:unknown,vitals:unknown)=>boolean;
function sanitizeRecords(records:StoryCompanionRecord[]|undefined,heroes:readonly CharacterBuild[],clock:unknown,resources:unknown,vitals:unknown,verify?:StoryWardReceiptVerifier):StoryCompanionRecord[]|undefined {
  if(!Array.isArray(records)||!records.some(r=>r&&Object.prototype.hasOwnProperty.call(r,"storyPoisonWard")))return records;
  return records.map(r=>{
    if(!r||!Object.prototype.hasOwnProperty.call(r,"storyPoisonWard"))return r;
    const {storyPoisonWard:_raw,...base}=r;
    void _raw;
    const valid=resolveStoryCompanionWardTiming(r,heroes,clock)?.ward;
    if(!valid || (verify&&!verify({...base,storyPoisonWard:valid},heroes,clock,resources,vitals)))return base;
    // A local parser may keep the dormant shape for diagnostics, never its server proof.
    if(!verify&&valid.proof){const {proof:_proof,...dormant}=valid;void _proof;return {...base,storyPoisonWard:dormant};}
    return {...base,storyPoisonWard:valid};
  });
}

/** Validate all saved roots using their OWN clock and roster. This is a pure
 * serialization boundary, not combat hydration. Checkpoints intentionally do
 * not inherit the current clock; retries must resume their matching clock.
 */
export function sanitizeStoryCompanionWardTree(save:CampaignSaveV1,allHeroes:readonly CharacterBuild[]=save.party,verify?:StoryWardReceiptVerifier):CampaignSaveV1 {
  const companions=sanitizeRecords(save.companions,allHeroes,save.journeyClock,save.journeyResources,save.partyVitals,verify);
  const cp=save.checkpoint;
  const cpCompanions=cp?sanitizeRecords(cp.companionsSnapshot,Array.isArray(cp.partySnapshot)?cp.partySnapshot:[],cp.journeyClockSnapshot,cp.journeyResourcesSnapshot,cp.partyVitalsSnapshot,verify):undefined;
  const night=save.dynamicCamp?.nightCheckpoint;
  const nightCompanions=night?sanitizeRecords(night.companionsSnapshot,Array.isArray(night.partySnapshot)?night.partySnapshot:[],night.journeyClockSnapshot,night.journeyResourcesSnapshot,night.partyVitalsSnapshot,verify):undefined;
  const mimic=save.postCombat?.secondaryEncounter?.retrySnapshot;
  const mimicCompanions=mimic?sanitizeRecords(mimic.companions,Array.isArray(mimic.party)?mimic.party:[],mimic.journeyClock,mimic.journeyResources,mimic.partyVitals,verify):undefined;
  if(companions===save.companions&&cpCompanions===cp?.companionsSnapshot&&nightCompanions===night?.companionsSnapshot&&mimicCompanions===mimic?.companions)return save;
  return {
    ...save,
    ...(companions!==save.companions?{companions}:{}),
    ...(cp&&cpCompanions!==cp.companionsSnapshot?{checkpoint:{...cp,companionsSnapshot:cpCompanions}}:{}),
    ...(night&&nightCompanions!==night.companionsSnapshot&&save.dynamicCamp?{dynamicCamp:{...save.dynamicCamp,nightCheckpoint:{...night,companionsSnapshot:nightCompanions}}}:{}),
    ...(mimic&&mimicCompanions!==mimic.companions&&save.postCombat?.secondaryEncounter?{postCombat:{...save.postCombat,secondaryEncounter:{...save.postCombat.secondaryEncounter,retrySnapshot:{...mimic,companions:mimicCompanions}}}}:{}),
  };
}
