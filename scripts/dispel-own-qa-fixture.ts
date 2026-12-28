/** Actual Mesa synthetic QA only. Requires isolated loopback database. */
import { and,eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { getLegalActions } from "@/lib/rules/combat/engine";
import type { CharacterBuild } from "@/lib/rules/types";

export function guardDispelQa(){
  const raw=process.env.DATABASE_URL;
  if(!raw||process.env.DISPEL_QA_DISPOSABLE!=="YES")throw Error("Exige autorização explícita de banco descartável.");
  const url=new URL(raw);
  if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_dispel_qa")throw Error("Exclusivamente dvinte_dispel_qa em loopback.");
}
export async function createDispelQaFixture(gmId:string,casterId:string,allyId:string){
  guardDispelQa();
  const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");const store=await import("@/lib/server/gm-campaign/store");
  const caster:CharacterBuild={...generateCharacter({classId:"cleric",raceId:"human",level:13,seed:730}),id:randomUUID(),ownerId:casterId,name:"Clérigo Dissipar QA",
    alignment:"NB",deityId:"cause",domains:["domain:protection","domain:sun"],baseScores:{str:14,dex:12,con:14,int:10,wis:24,cha:10},feats:[],armorId:null,shieldId:null,gear:{},
    grimoire:{preparedSpells:{"cleric:1":["shield-of-faith","shield-of-faith"],"cleric:3":["dispel-magic","dispel-magic"]},revision:1}};
  const ally:CharacterBuild={...generateCharacter({classId:"fighter",raceId:"human",level:13,seed:731}),id:randomUUID(),ownerId:allyId,name:"Aliado Dissipar QA"};
  await db.insert(schema.character).values([caster,ally].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const camp=await store.createGmCampaign(gmId,{title:"[QA DISPEL] "+randomUUID(),description:"Synthetic disposable only",alias:"GM QA",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",rollTimerMode:"narrative-no-deadline"}});
  await store.updateGmCampaign(gmId,camp.id,{status:"active"});
  const invite=await store.createGmInvite(gmId,camp.id,{expiresInHours:24,maxUses:2});
  const heroId=(await store.acceptGmInvite(casterId,"Clérigo QA",invite.token,{alias:"Clérigo",characterId:caster.id})).heroId!;
  const allyHeroId=(await store.acceptGmInvite(allyId,"Aliado QA",invite.token,{alias:"Aliado",characterId:ally.id})).heroId!;
  const foeId="qa-dispel-npc",mapRef={kind:"blank" as const,mode:"grid" as const,width:16,height:14};
  const draft=await store.saveGmEncounterDraft(gmId,camp.id,{schemaVersion:1,title:"QA Dispel",objective:"Synthetic Dispel verification",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:3,y:4},{x:5,y:4}],units:[{unitId:foeId,label:"Inimigo QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:13,y:11},control:"manual"}]});
  const published=await store.publishGmEncounter(gmId,camp.id,draft.id);
  const session=await store.openGmSession(gmId,camp.id,{mapPresetId:"camp-night"});
  return {gmId,casterId,allyId,campaignId:camp.id,sessionId:session.sessionId,heroId,allyHeroId,foeId,casterCharacterId:caster.id,allyCharacterId:ally.id,revisionId:published.revisionId,mapRef};
}
export type DispelQaFixture=Awaited<ReturnType<typeof createDispelQaFixture>>;
export async function readDispelQaRun(f:DispelQaFixture){
  guardDispelQa();const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");
  const [camp]=await db.select().from(schema.gmCampaign).where(eq(schema.gmCampaign.id,f.campaignId));
  if(!camp?.title.startsWith("[QA DISPEL] "))throw Error("Não é campanha sintética QA DISPEL");
  const [row]=await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.campaignId,f.campaignId),eq(schema.gmEncounterRun.sessionId,f.sessionId),eq(schema.gmEncounterRun.status,"active")));
  if(!row)throw Error("Missing active QA run");
  return row;
}
/** Stage initial *foreign* effects only before the actual own spell cast,
 * never a fake own effect or a post-cast result. Explicit positions avoid spawn-order randomness. */
export async function stageDispelQaInitial(f:DispelQaFixture){
  const row=await readDispelQaRun(f);const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");
  const data=structuredClone(row.data),state=data.combat;
  if(state.interactiveRolls?.phase!=="combat"||state.interactiveRolls.pending.some(r=>r.status==="pending"&&r.blocksTurnProgression))throw Error("Initiative must settle");
  const actor=state.combatants.find(c=>c.id===f.heroId&&c.ownerId===f.casterId),ally=state.combatants.find(c=>c.id===f.allyHeroId&&c.ownerId===f.allyId);
  if(!actor||!ally||actor.usedStandard||actor.usedFullRound)throw Error("Expected fresh initial caster and target");
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  actor.position={x:3,y:4};ally.position={x:4,y:4};ally.spellResistance=0;
  if(ally.activeEffects?.length)throw Error("QA initial fixture must start with no effects");
  ally.activeEffects=[
    {id:"qa-foreign",effectSpecId:"spell:bless",label:"Bênção alheia QA",sourceActorId:f.foeId,appliedRound:state.round,durationRounds:100,remainingRounds:100,conditions:[],casterLevel:20,dispellable:true,attackBonus:1},
    {id:"qa-unknown",effectSpecId:"spell:aid",label:"Ajuda origem ausente QA",appliedRound:state.round,durationRounds:100,remainingRounds:100,conditions:[],casterLevel:20,dispellable:true,attackBonus:1},
  ];
  await db.update(schema.gmEncounterRun).set({data}).where(and(eq(schema.gmEncounterRun.id,row.id),eq(schema.gmEncounterRun.campaignId,f.campaignId)));
}
export async function legalDispelQaCast(f:DispelQaFixture,spellId:"shield-of-faith"|"dispel-magic"){
  const state=(await readDispelQaRun(f)).data.combat,actor=state.combatants.find(c=>c.id===f.heroId&&c.ownerId===f.casterId);
  if(!actor)throw Error("QA actor missing");
  const entries=actor.preparedEntries?.filter(e=>e.spellId===spellId&&!e.spent&&!e.domainRestricted&&e.circle===(spellId==="shield-of-faith"?1:3))??[];
  const [first,entry]=entries;
  if(entries.length!==2||!first||!entry||first.entryId===entry.entryId)throw Error("Two exact distinct normal slots required to prove explicit selection");
  const action=getLegalActions(state,actor.id).find(a=>a.type==="cast"&&a.spellId===spellId&&a.targetId===f.allyHeroId&&!a.defensive&&(!a.preparedEntryId||a.preparedEntryId===entry.entryId));
  if(!action)throw Error("Actual legal ally cast missing: "+spellId);
  return {cast:{...action,preparedEntryId:entry.entryId},entryId:entry.entryId,otherEntryId:first.entryId};
}
