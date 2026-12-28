/** Only actual authorized GM session store may call this host pilot ingress.
 * Explicit GM facts opt-in + owner action, no global magic registry. */
import {z} from "zod";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {canAct} from "@/lib/rules/conditions";
import {canCastSpellInCurrentForm} from "@/lib/rules/transformation";
import {hasPendingCombatResolution,hasBlockingPendingRolls} from "@/lib/rules/interactive-rolls/core";
import {isCombatantInvisible} from "@/lib/rules/vision";
import {beginVerifiedR4HostCast,canBeginVerifiedR4HostCast} from "@/lib/rules/combat/engine";
import {confirmR4EncounterBuildProof,deriveR4CanonicalSource} from "@/lib/rules/spells/r4-canonical-source";
import {preflightR4Host} from "@/lib/rules/spells/r4-host-preflight";
import {canAnchorR4Duration,type R4RuntimeHostContext} from "@/lib/rules/spells/r4-host-runtime";
import {DIVINE_WORD_SPELL_IDS,type DivineWordSpellId} from "@/lib/rules/spells/r4-divine-words";
import {R4DivineWordIdSchema,isDivineWordSpellId,normalizeR4AllowedWordIds} from "@/lib/rules/spells/r4-scene-facts";
import {resolveR4PersistedFacts,verifyR4CapturedOrigin,verifyR4FactsEnvelope} from "./r4-host-facts";

/** Isolated family command schema ready for serial wiring in lib/game/gm-campaign/schemas.ts. */
export const R4FamilyCastCommandSchema=z.object({
 type:z.literal("r4_cast_prepared"),
 actorId:z.string().min(1).max(180),
 preparedEntryId:z.string().min(1).max(180),
 spellId:R4DivineWordIdSchema,
}).strict();
export type R4FamilyCastCommand=z.infer<typeof R4FamilyCastCommandSchema>;
export interface R4FamilyPlayerPilotView {
 entries:{actorId:string;preparedEntryId:string;spellId:DivineWordSpellId;domainRestricted:boolean}[];
 pending:boolean;
}
export interface R4FamilyGmPilotView {
 status:"manual"|"confirmed"|"pending";
 publicScene:boolean;
 actors:{actorId:string;name:string;alignment?:string;hitDiceCount?:number;creatureType?:string}[];
 preparedWordIds:readonly DivineWordSpellId[];
 allowedWordIds:readonly DivineWordSpellId[];
}
export function isR4PublicScene(run:GmEncounterRunData):boolean{
 return Array.isArray(run.hiddenUnits)&&!run.hiddenUnits.length&&!!run.vision&&(!run.vision.enabled||run.vision.mode==="off")&&
  !Object.keys(run.vision?.stealthedUnits??{}).length&&!run.combat.combatants.some(c=>isCombatantInvisible(c))&&
  !run.combat.map.terrainLayout&&run.combat.map.ceilingFeet===undefined&&!run.combat.map.visionWalls?.length&&!run.combat.map.transparentWalls?.length&&
  !run.combat.combatants.some(c=>Boolean(c.flight?.elevationFeet));
}
export type R4PilotInput={run:GmEncounterRunData;campaignId:string;context:R4RuntimeHostContext;hero:GmHeroMemberView;
 actorId:string;requesterUserId:string;preparedEntryId:string;spellId:DivineWordSpellId;actionId:string;nowMs:number};
export function getR4AllowedPilotWords(run:GmEncounterRunData):readonly DivineWordSpellId[]{
 const facts=run.r4HostFacts;
 if(facts?.allowWordPilot!==true||facts.publicPilotEligibilityConsent!==true)return [];
 if(facts.allowedWordIds!==undefined)return normalizeR4AllowedWordIds(facts.allowedWordIds)??[];
 return ["dictum"];
}
export function hasR4PublicPilotPolicy(run:GmEncounterRunData,spellId?:DivineWordSpellId):boolean{
 const allowed=getR4AllowedPilotWords(run);
 if(!allowed.length)return false;
 return spellId?allowed.includes(spellId):true;
}
/** Owner attempt display deliberately does not evaluate target facts, geometry,
 * alignment/DV/immunity outcomes, threat, RM or durations. Host command is final. */
export function offerR4OwnerAttempt(input:R4PilotInput){
 const {run,context,hero,actorId,requesterUserId,preparedEntryId,spellId}=input;
 if(!isDivineWordSpellId(spellId)||!hasR4PublicPilotPolicy(run,spellId)||hero.heroId!==actorId||hero.userId!==requesterUserId)return null;
 const actor=run.combat.combatants.find(c=>c.id===actorId&&c.ownerId===requesterUserId);
 if(!actor||actor.activeTransformation||actor.artifactPowers?.length||run.combat.status!=="active"||run.combat.initiative[run.combat.turnIndex]?.id!==actorId||
   !canAct(actor)||actor.usedStandard||actor.usedFullRound||!canCastSpellInCurrentForm(actor).allowed||actor.pendingSpellCast||hasPendingCombatResolution(run.combat)||hasBlockingPendingRolls(run.combat))return null;
 const identity={campaignId:input.campaignId,sessionId:context.sessionId,runId:context.runId,revision:context.currentRevision};
 const origin=verifyR4CapturedOrigin(run,hero,preparedEntryId,identity);
 if(!origin||origin.entry.spellId!==spellId)return null;
 // First pilot only straightforward cleric with fully known CL modifiers.
 // No magical equipped items, unknown prestige/gear/ritual interactions.
 const build=origin.build;
 if(build.classId!=="cleric"||build.classes?.some(c=>c.classId!=="cleric")||
   Object.values(build.gear??{}).some(Boolean)||build.slotlessGear?.length||build.inventoryInstances?.some(i=>Boolean(i.campaignArtifact)||i.boundSlot&&i.composition))return null;
 return origin;
}
export function preflightR4PilotFromRun(input:R4PilotInput){
 const {run,context,actorId,preparedEntryId,spellId,actionId}=input;
 const origin=offerR4OwnerAttempt(input);
 if(!origin||!isR4PublicScene(run))return null;
 const facts=resolveR4PersistedFacts(run,{campaignId:input.campaignId,sessionId:context.sessionId,runId:context.runId,revision:context.currentRevision},actorId);
 if(facts.kind!=="verified")return null;
 const build=origin.build;
 const proof=confirmR4EncounterBuildProof({combatantId:actorId,encounterId:context.runId,revision:context.currentRevision,build,
   grantsVerifiedByHost:true,casterLevelModifiersComplete:true,exactDomainId:origin.entry.exactDomainId});
 const source=deriveR4CanonicalSource(run.combat,context.runId,context.currentRevision,actorId,preparedEntryId,spellId,proof);
 if(source.kind!=="source")return null;
 const creatureFacts=Object.fromEntries(Object.entries(facts.creatureFacts).map(([id,f])=>[id,{...f,perception:{knownToCaster:true}}]));
 const preflight=preflightR4Host({actorId,preparedEntryId,spellId,actionId,sessionId:context.sessionId,expectedRevision:context.currentRevision},{
   readCurrentRecord:()=>({sessionId:context.sessionId,currentRevision:context.currentRevision,state:run.combat,actorAuthorized:true,plane:facts.plane,creatureFacts,creatureFactsVerified:true}),
   deriveCastFacts:()=>source.facts,verifyConditionTiming:(target,conditions,duration)=>canAnchorR4Duration(run.combat,actorId,target,conditions,duration),
 });
 if(preflight.kind!=="preflight")return null;
 return canBeginVerifiedR4HostCast(run.combat,preflight,context)?preflight:null;
}

export function startR4PilotFromRun(input:R4PilotInput){
 const preflight=preflightR4PilotFromRun(input);
 if(!preflight)return null;
 try{return beginVerifiedR4HostCast(input.run.combat,preflight,input.context,input.nowMs);}catch{return null;}
}
/** Isolated GM family projection helper ready for serial wiring in store.ts.
 * Never exposes private facts, ledger, or panel under GM view-as-player. */
export function buildR4GmPilotView(params:{
 run:GmEncounterRunData;campaignId:string;sessionId:string;runId:string;revision:number;
 viewerRole:"gm"|"player";effectivePlayerView:boolean;
}):R4FamilyGmPilotView|undefined{
 const {run,campaignId,sessionId,runId,revision,viewerRole,effectivePlayerView}=params;
 if(viewerRole!=="gm"||effectivePlayerView||run.combat.status!=="active")return undefined;
 const pending=run.combat.interactiveRolls?.pendingR4Cast;
 const preparedSet=new Set<DivineWordSpellId>();
 for(const origin of run.r4CapturedOrigins??[]){
  for(const entry of origin.entries)if(isDivineWordSpellId(entry.spellId))preparedSet.add(entry.spellId);
 }
 const preparedWordIds=DIVINE_WORD_SPELL_IDS.filter(id=>preparedSet.has(id));
 if(!pending&&!preparedWordIds.length)return undefined;
 const publicScene=isR4PublicScene(run);
 const envelope=verifyR4FactsEnvelope(run,{campaignId,sessionId,runId,revision});
 const currentFacts=!!envelope&&hasR4PublicPilotPolicy(run);
 return {
  status:pending?"pending":currentFacts&&publicScene?"confirmed":"manual",
  publicScene,
  preparedWordIds,
  allowedWordIds:currentFacts?getR4AllowedPilotWords(run):[],
  actors:run.combat.combatants.map(c=>({
   actorId:c.id,name:c.name,alignment:c.alignment,hitDiceCount:c.hitDiceCount,
   creatureType:c.undead?"undead":c.construct?"construct":c.creatureType?.split("(")[0]?.trim().toLowerCase().replaceAll(" ","-"),
  })),
 };
}
/** Isolated owner-only family projection helper ready for serial wiring in store.ts.
 * Differential privacy: never reads target facts, planar outcomes, RM or ledger. */
export function buildR4PlayerPilotView(params:{
 run:GmEncounterRunData;campaignId:string;sessionId:string;runId:string;revision:number;
 viewerRole:"gm"|"player";userId:string;hero?:GmHeroMemberView;
 hasPendingCheckRequests:boolean;hasActivePcLease:boolean;delegationActive:boolean;nowMs:number;
}):R4FamilyPlayerPilotView|undefined{
 const {run,campaignId,sessionId,runId,revision,viewerRole,userId,hero,hasPendingCheckRequests,hasActivePcLease,delegationActive,nowMs}=params;
 if(viewerRole!=="player"||!hero||run.combat.status!=="active")return undefined;
 const actor=run.combat.combatants.find(c=>c.id===hero.heroId&&c.ownerId===userId);
 if(!actor)return undefined;
 const pending=run.combat.interactiveRolls?.pendingR4Cast;
 const wordEntries=actor.preparedEntries?.filter(e=>isDivineWordSpellId(e.spellId)&&e.progressionId==="cleric"&&e.circle===7&&!e.spent&&!e.viaAnyspell&&!e.preparedMetamagic)??[];
 const ownPending=Boolean(pending?.intent.actorId===actor.id);
 if(!wordEntries.length&&!ownPending)return undefined;
 const view:R4FamilyPlayerPilotView={entries:[],pending:ownPending};
 const currentFacts=hasR4PublicPilotPolicy(run)&&!!verifyR4FactsEnvelope(run,{campaignId,sessionId,runId,revision});
 if(!pending&&currentFacts&&!hasPendingCheckRequests&&!hasActivePcLease&&!delegationActive){
  for(const entry of wordEntries){
   if(!isDivineWordSpellId(entry.spellId))continue;
   const proof=offerR4OwnerAttempt({
    run,campaignId,context:{sessionId,runId,currentRevision:revision,nextRevision:revision+1},
    hero,actorId:actor.id,requesterUserId:userId,preparedEntryId:entry.entryId,
    spellId:entry.spellId,actionId:"r4-ui-preflight:"+entry.entryId,nowMs,
   });
   if(proof)view.entries.push({actorId:actor.id,preparedEntryId:entry.entryId,spellId:entry.spellId,domainRestricted:proof.entry.domainRestricted});
  }
 }
 return view;
}
