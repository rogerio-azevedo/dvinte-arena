import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {getLegalActions} from "@/lib/rules/combat/engine";
import {resolveInvisibilityTruth} from "@/lib/rules/spells/invisibility-purge/runtime";
import type {CharacterBuild,CombatState} from "@/lib/rules/types";

const QA_DB=process.env.INVISIBILITY_PURGE_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Private Purga Mesa — disposable PG",()=>{
 test("exact C3, owner and GM, CAS/retry, moving aura and hidden projection",async()=>{
  const url=new URL(QA_DB!);if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_invisibility_purge_qa")throw Error("Exclusivamente PG local descartável dvinte_invisibility_purge_qa.");
  process.env.DATABASE_URL=QA_DB!;process.env.BETTER_AUTH_SECRET="purge-qa-disposable-synthetic-local-secret";process.env.GM_CAMPAIGN_ENABLED="true";
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),{auth}=await import("@/lib/auth"),store=await import("./store");
  const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
  const gm=await user("QA GM Purge"),p=await user("QA Caster Purge"),q=await user("QA Peer Purge");
  const id="invisibility-purge";
  const cleric:CharacterBuild={...generateCharacter({classId:"cleric",level:5,seed:802,raceId:"human"}),id:randomUUID(),ownerId:p.id,name:"QA Cleric Purge",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:protection"],baseScores:{str:14,dex:14,con:14,int:12,wis:22,cha:14},spells:[],grimoire:{revision:1,preparedSpells:{"cleric:3":[id,id]},domainPreparedSpells:{}}};
  const peer={...generateCharacter({classId:"fighter",level:5,seed:803,raceId:"human"}),id:randomUUID(),ownerId:q.id,name:"QA Peer Purge"};
  await db.insert(schema.character).values([cleric,peer].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,cleric.id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA Purge",description:"Synthetic disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off"}});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const w=(await store.acceptGmInvite(p.id,"Cleric",invite.token,{alias:"Cleric",characterId:cleric.id})).heroId!,f=(await store.acceptGmInvite(q.id,"Peer",invite.token,{alias:"Peer",characterId:peer.id})).heroId!;
  const near="qa-purge-near",far="qa-purge-far";const mapRef={kind:"blank" as const,mode:"grid" as const,width:18,height:12};
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Purge",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:2,y:4},{x:2,y:6}],units:[{unitId:near,label:"QA Near",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:6,y:4},control:"manual"},{unitId:far,label:"QA Far",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:14,y:4},control:"manual"}]});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,camp.id,session.sessionId);
  type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
  const command=async(uid:string,command:Command)=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  const row=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0]!;
  const combat=async()=>(await row()).data.combat;
  const get=(s:CombatState,actorId:string)=>s.combatants.find(c=>c.id===actorId)!;
  await command(gm.id,{type:"scene_set_map",mapRef});await command(gm.id,{type:"scene_move_hero",heroId:w,position:{x:2,y:4}});await command(gm.id,{type:"scene_move_hero",heroId:f,position:{x:2,y:6}});await command(gm.id,{type:"start_encounter",revisionId:pub.revisionId,seed:802});
  const owners=new Map<string,string>([[w,p.id],[f,q.id],[near,gm.id],[far,gm.id]]);
  for(const r of (await combat()).interactiveRolls?.pending??[]){const owner=owners.get(r.actorId);if(!owner)throw Error("Unknown synthetic initiative actor");await command(owner,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});}
  // Only synthetic initial encounter metadata. No state mutation after cast.
  const initialRow=await row(),data=structuredClone(initialRow.data),c=data.combat;expect(c.interactiveRolls!.pending).toHaveLength(0);
  c.turnIndex=c.initiative.findIndex(i=>i.id===w);get(c,w).position={x:2,y:4};get(c,f).position={x:2,y:6};
  get(c,w).usedStandard=get(c,w).usedMove=get(c,w).usedFullRound=false;
  for(const actorId of [near,far])get(c,actorId).activeEffects=[{id:`invis-${actorId}`,effectSpecId:"spell:invisibility-greater",appliedRound:c.round,remainingRounds:100,conditions:[],dispellable:true}];
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,initialRow.id));
  const caster=get(c,w),entries=caster.preparedEntries!.filter(e=>e.spellId===id&&!e.spent);expect(entries).toHaveLength(2);expect(getLegalActions(c,w).some(a=>a.spellId===id)).toBe(false);
  const envelope={expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command:{actorId:w,preparedEntryId:entries[1]!.entryId,gmApprovedByUserId:gm.id}};
  const cast=(uid:string,env= envelope)=>store.executePrivateInvisibilityPurgeCast(uid,camp.id,session.sessionId,env);
  const before=await combat();await expect(cast(q.id)).rejects.toThrow();await expect(cast(gm.id)).rejects.toThrow();await expect(cast(p.id,{...envelope,command:{...envelope.command,gmApprovedByUserId:q.id}})).rejects.toThrow();
  // Even forged command typed on server cannot use the public ingress.
  await expect(store.executeGmSessionCommand(p.id,camp.id,session.sessionId,{...envelope,command:{...envelope.command,type:"private_invisibility_purge_cast_self"} as unknown as Command})).rejects.toThrow();
  expect(await combat()).toEqual(before);
  // Real public owner request/GM decision, no caller-supplied approver.
  const requestCommand:Command={type:"purge_request",actorId:w,preparedEntryId:entries[1]!.entryId};
  await expect(command(q.id,requestCommand)).rejects.toThrow();
  const ownerBefore=await snap(p.id);expect(ownerBefore.viewerRole).toBe("player");if(ownerBefore.viewerRole!=="player")throw Error("owner expected");expect(ownerBefore.purgePilot?.entries.map(e=>e.preparedEntryId)).toEqual(entries.map(e=>e.entryId));
  await command(p.id,requestCommand);expect(await combat()).toEqual(before);
  const gmView=await snap();if(gmView.viewerRole!=="gm")throw Error("GM expected");const pending=gmView.purgeRequest!;expect(pending).toBeTruthy();
  const owner=await snap(p.id),peerView=await snap(q.id);if(owner.viewerRole!=="player"||peerView.viewerRole!=="player")throw Error("player expected");expect(owner.purgePilot?.pending).toBe(true);expect(peerView.purgePilot).toBeUndefined();expect(JSON.stringify(peerView)).not.toContain(pending.requestId);
  await expect(command(p.id,{type:"purge_decide",requestId:pending.requestId,approve:true})).rejects.toThrow();
  await command(gm.id,{type:"purge_decide",requestId:pending.requestId,approve:false});expect(await combat()).toEqual(before);
  await command(p.id,requestCommand);const gm2=await snap();if(gm2.viewerRole!=="gm"||!gm2.purgeRequest)throw Error("request expected");
  const decide={expectedRevision:gm2.revision,idempotencyKey:randomUUID(),command:{type:"purge_decide" as const,requestId:gm2.purgeRequest.requestId,approve:true}};
  const result=await store.executeGmSessionCommand(gm.id,camp.id,session.sessionId,decide);expect(await store.executeGmSessionCommand(gm.id,camp.id,session.sessionId,decide)).toEqual(result);const after=await combat(),aura=get(after,w).activeEffects!.find(e=>e.effectSpecId===`spell:${id}`)!;
  expect(aura).toMatchObject({casterLevel:5,remainingSeconds:300,remainingRounds:50,sourceActorId:w,dispellable:true});expect(get(after,w).preparedEntries!.filter(e=>e.spellId===id&&e.spent).map(e=>e.entryId)).toEqual([entries[1]!.entryId]);
  expect(resolveInvisibilityTruth(after,get(after,near))).toMatchObject({raw:true,purge:true,effective:false});expect(resolveInvisibilityTruth(after,get(after,far))).toMatchObject({raw:true,purge:false,effective:true});
  for(const uid of [p.id,q.id]){const v=await snap(uid);expect(v.encounter!.combat.combatants.map(c=>c.id)).toContain(near);expect(v.encounter!.combat.combatants.map(c=>c.id)).not.toContain(far);}
  expect(get(after,near)).toEqual(get(before,near));expect(get(after,far)).toEqual(get(before,far));expect((await combat()).rngState).toBe(before.rngState);
  await expect(cast(p.id,{...envelope,idempotencyKey:randomUUID()})).rejects.toThrow();
  await command(p.id,{type:"combat_action",action:{type:"move",actorId:w,path:[{x:2,y:4},{x:1,y:4},{x:0,y:4}]}});
  const moved=await combat();expect(get(moved,w).position).toEqual({x:0,y:4});expect(resolveInvisibilityTruth(moved,get(moved,near))).toMatchObject({raw:true,purge:false,effective:true});
  for(const uid of [p.id,q.id])expect((await snap(uid)).encounter!.combat.combatants.map(c=>c.id)).not.toContain(near);
  expect(get(moved,near).activeEffects).toEqual(get(before,near).activeEffects);expect(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id))).toEqual(globalBefore);
 },90000);
});
