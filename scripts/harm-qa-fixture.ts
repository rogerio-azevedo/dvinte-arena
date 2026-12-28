/** Disposable synthetic Mesa fixture only. Never use on a real account. */
import { and,eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { applyAction,getLegalActions } from "@/lib/rules/combat/engine";
import { grantTemporaryHp } from "@/lib/rules/temporary-hp";
import type { CharacterBuild } from "@/lib/rules/types";

export function guardHarmQa(){
  const raw=process.env.DATABASE_URL;
  if(!raw||process.env.HARM_QA_DISPOSABLE!=="YES")throw Error("Exige autorização explícita de banco descartável.");
  const url=new URL(raw);
  if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_harm_qa")throw Error("Exclusivamente dvinte_harm_qa em loopback.");
}
export async function createHarmMesaFixture(gmId:string,playerId:string){
  guardHarmQa();
  const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");const store=await import("@/lib/server/gm-campaign/store");
  const build:CharacterBuild={...generateCharacter({classId:"cleric",raceId:"human",level:13,seed:430}),id:randomUUID(),ownerId:playerId,name:"QA Harm Cleric 13",
    alignment:"NB",deityId:"cause",domains:["domain:destruction","domain:sun"],baseScores:{str:18,dex:12,con:14,int:10,wis:24,cha:10},
    feats:[],armorId:null,shieldId:null,gear:{},grimoire:{preparedSpells:{"cleric:6":["harm","harm"]},domainPreparedSpells:{"cleric:6":"harm"},revision:1}};
  await db.insert(schema.character).values({id:build.id,ownerId:playerId,name:build.name,raceId:build.raceId,classId:build.classId,level:13,xp:build.xp,build});
  const camp=await store.createGmCampaign(gmId,{title:"[QA HARM] "+randomUUID(),description:"Synthetic disposable only",alias:"GM QA",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",showEnemyHpToPlayers:false,rollTimerMode:"narrative-no-deadline"}});
  await store.updateGmCampaign(gmId,camp.id,{status:"active"});
  const invite=await store.createGmInvite(gmId,camp.id,{expiresInHours:24,maxUses:1});
  const heroId=(await store.acceptGmInvite(playerId,"Clérigo QA",invite.token,{alias:"Clérigo",characterId:build.id})).heroId!;
  const targetId="qa-harm-target";
  const mapRef={kind:"blank" as const,mode:"grid" as const,width:14,height:12};
  const draft=await store.saveGmEncounterDraft(gmId,camp.id,{schemaVersion:1,title:"QA Harm",objective:"Synthetic Harm verification",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:4,y:4}],units:[{unitId:targetId,label:"Alvo Harm QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:5,y:4},control:"manual"}]});
  const published=await store.publishGmEncounter(gmId,camp.id,draft.id);
  const sess=await store.openGmSession(gmId,camp.id,{mapPresetId:"camp-night"});
  return {gmId,playerId,campaignId:camp.id,sessionId:sess.sessionId,heroId,targetId,characterId:build.id,revisionId:published.revisionId,mapRef};
}
export type HarmFixture=Awaited<ReturnType<typeof createHarmMesaFixture>>;
export async function readHarmFixtureRun(f:HarmFixture){
  guardHarmQa();const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");
  const [camp]=await db.select().from(schema.gmCampaign).where(eq(schema.gmCampaign.id,f.campaignId));
  if(!camp?.title.startsWith("[QA HARM] "))throw Error("Não é campanha sintética QA HARM");
  const [row]=await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.sessionId,f.sessionId),eq(schema.gmEncounterRun.campaignId,f.campaignId),eq(schema.gmEncounterRun.status,"active")));
  if(!row)throw Error("QA run missing");return row;
}
export async function stageHarmFixtureCase(f:HarmFixture,input:{hp:number;temp:boolean;pass:boolean;domain:boolean;initialTurn?:boolean}){
  guardHarmQa();const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");
  const row=await readHarmFixtureRun(f),data=structuredClone(row.data),state=data.combat;
  if(state.interactiveRolls?.phase!=="combat"||state.interactiveRolls.pending.some(r=>r.status==="pending"&&r.blocksTurnProgression))throw Error("QA initiative/pending actions must settle first");
  const actor=state.combatants.find(c=>c.id===f.heroId&&c.ownerId===f.playerId),target=state.combatants.find(c=>c.id===f.targetId&&c.team==="monsters");
  if(!actor||!target||actor.usedStandard||actor.usedFullRound)throw Error("QA requires fresh actual caster turn");
  if(input.initialTurn)state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id); // setup only, no slots/actions reset
  if(state.initiative[state.turnIndex]?.id!==actor.id)throw Error("QA needs actual caster turn");
  actor.position={x:4,y:4};target.position={x:5,y:4};target.maxHp=300;target.hp=input.hp;target.saves={fort:0,ref:0,will:input.pass?100:-100};
  target.attacks=[];target.aooRemaining=0;target.spellResistance=0;target.tempHp=0;target.tempHpSources=[];target.activeEffects=[];
  if(input.temp){grantTemporaryHp(target,"spell:aid",8,"qa-aid");grantTemporaryHp(target,"spell:false-life",12,"qa-false-life");}
  const entry=actor.preparedEntries?.find(e=>e.spellId==="harm"&&e.circle===6&&!e.spent&&Boolean(e.domainRestricted)===input.domain);
  if(!entry)throw Error("QA exact C6 prep missing");
  const action=getLegalActions(state,actor.id).find(a=>a.type==="cast"&&a.spellId==="harm"&&a.targetId===target.id&&!a.defensive&&(!a.preparedEntryId||a.preparedEntryId===entry.entryId));
  if(!action)throw Error("QA actual Harm not offered");
  const cast={...action,preparedEntryId:entry.entryId};
  // Choose deterministic test seed using actual touch + manual save resolver on
  // an isolated copy. Actual user's UI/store still rolls and spends normally.
  let witness:number|undefined;
  for(let seed=1;seed<=128;seed++){
    const copy=structuredClone(state);copy.rngState=seed;
    const casted=applyAction(copy,cast,{nowMs:1000,aooMode:"manual"});
    const pending=casted.interactiveRolls?.pending.find(r=>r.actorId===target.id&&r.saveType==="will"&&r.kind==="save");
    if(!pending)continue;
    const resolved=applyAction(casted,{type:"resolve-roll",actorId:target.id,rollRequestId:pending.id},{nowMs:1100,rollResolutionSource:"manual",rollResolvedByUserId:f.gmId});
    if(resolved.log.slice(casted.log.length).some(e=>e.type==="save"&&e.targetId===target.id&&e.check?.status===(input.pass?"success":"fail"))){witness=seed;break;}
  }
  if(witness===undefined)throw Error("QA seed search failed; do not force roll outcome");
  state.rngState=witness;
  await db.update(schema.gmEncounterRun).set({data}).where(and(eq(schema.gmEncounterRun.id,row.id),eq(schema.gmEncounterRun.campaignId,f.campaignId)));
  return {cast,entryId:entry.entryId,seed:witness,raw:130,postSave:input.pass?65:130,dealt:Math.min(input.pass?65:130,input.hp-1+(input.temp?20:0))};
}
