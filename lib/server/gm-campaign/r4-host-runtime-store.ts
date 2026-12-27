/** Only actual authorized GM session store may call this host pilot ingress.
 * Explicit GM facts opt-in + owner action, no global magic registry. */
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import {isCombatantInvisible} from "@/lib/rules/vision";
import {beginVerifiedR4HostCast,canBeginVerifiedR4HostCast} from "@/lib/rules/combat/engine";
import {confirmR4EncounterBuildProof,deriveR4CanonicalSource} from "@/lib/rules/spells/r4-canonical-source";
import {preflightR4Host} from "@/lib/rules/spells/r4-host-preflight";
import {canAnchorR4Duration,type R4RuntimeHostContext} from "@/lib/rules/spells/r4-host-runtime";
import type {DivineWordSpellId} from "@/lib/rules/spells/r4-divine-words";
import {resolveR4PersistedFacts,verifyR4CapturedOrigin} from "./r4-host-facts";
export function isR4PublicScene(run:GmEncounterRunData):boolean{
 return Array.isArray(run.hiddenUnits)&&!run.hiddenUnits.length&&!!run.vision&&(!run.vision.enabled||run.vision.mode==="off")&&
  !Object.keys(run.vision?.stealthedUnits??{}).length&&!run.combat.combatants.some(c=>isCombatantInvisible(c))&&
  !run.combat.map.terrainLayout&&run.combat.map.ceilingFeet===undefined&&!run.combat.map.visionWalls?.length&&!run.combat.map.transparentWalls?.length&&
  !run.combat.combatants.some(c=>Boolean(c.flight?.elevationFeet));
}
export type R4PilotInput={run:GmEncounterRunData;campaignId:string;context:R4RuntimeHostContext;hero:GmHeroMemberView;
 actorId:string;requesterUserId:string;preparedEntryId:string;spellId:DivineWordSpellId;actionId:string;nowMs:number};
export function preflightR4PilotFromRun(input:R4PilotInput){
 const {run,context,hero,actorId,requesterUserId,preparedEntryId,spellId,actionId}=input;
 if(!run.r4HostFacts?.allowWordPilot||!isR4PublicScene(run)||hero.heroId!==actorId||hero.userId!==requesterUserId)return null;
 const actor=run.combat.combatants.find(c=>c.id===actorId&&c.ownerId===requesterUserId);
 if(!actor||actor.activeTransformation||actor.artifactPowers?.length)return null;
 const identity={campaignId:input.campaignId,sessionId:context.sessionId,runId:context.runId,revision:context.currentRevision};
 const origin=verifyR4CapturedOrigin(run,hero,preparedEntryId,identity);
 const facts=resolveR4PersistedFacts(run,identity,actorId);
 if(!origin||facts.kind!=="verified")return null;
 // First pilot only straightforward cleric with fully known CL modifiers.
 // No magical equipped items, unknown prestige/gear/ritual interactions.
 const build=origin.build;
 if(build.classId!=="cleric"||build.classes?.some(c=>c.classId!=="cleric")||
   Object.values(build.gear??{}).some(Boolean)||build.slotlessGear?.length||build.inventoryInstances?.some(i=>Boolean(i.campaignArtifact)||i.boundSlot&&i.composition))return null;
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
