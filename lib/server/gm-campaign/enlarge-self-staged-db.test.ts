import { randomUUID } from "node:crypto";
import { and,eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { sessionCommandEnvelopeSchema } from "@/lib/game/gm-campaign/schemas";
import { stagedEnlargeCommandSchema } from "./enlarge-self-host-store";
import type { CharacterBuild } from "@/lib/rules/types";

const entryId="prep:cleric:1:dom:enlarge-person";
test("Enlarge staged commands are exact and deliberately excluded from the public HTTP schema",()=>{
  const command={type:"enlarge_self_cast_prepared",actorId:"cleric-qa",preparedEntryId:entryId,selfConsent:true};
  expect(stagedEnlargeCommandSchema.safeParse(command).success).toBe(true);
  for(const invalid of [{...command,preparedEntryId:"prep:cleric:1:0:enlarge-person"},{...command,selfConsent:false},{...command,targetId:"other"}])
    expect(stagedEnlargeCommandSchema.safeParse(invalid).success).toBe(false);
  for(const internal of [command,{type:"gm_enlarge_self_opt_in",enabled:true}])
    expect(sessionCommandEnvelopeSchema.safeParse({expectedRevision:1,idempotencyKey:"qa",command:internal}).success).toBe(false);
});

const QA_DB=process.env.ENLARGE_SELF_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Enlarge Person — staged direct Mesa store, disposable PG",()=>{
  test("captures origin, exact D1 owner-only opt-in, CAS replay, round completion and private projection",async()=>{
    if(!QA_DB)throw Error("Missing disposable QA database");
    const url=new URL(QA_DB);
    if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_enlarge_self_qa")throw Error("Exclusivamente banco PG local descartável dvinte_enlarge_self_qa.");
    process.env.DATABASE_URL=QA_DB;
    process.env.BETTER_AUTH_SECRET="enlarge-self-qa-disposable-synthetic-local-secret";
    process.env.GM_CAMPAIGN_ENABLED="true";
    const {db}=await import("@/lib/db/client");
    const schema=await import("@/lib/db/schema");
    const {auth}=await import("@/lib/auth");
    const store=await import("./store");
    const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
    const gm=await user("GM Enlarge QA"),p=await user("Cleric Enlarge QA"),q=await user("Other Enlarge QA");
    const cleric:CharacterBuild={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),
      id:randomUUID(),ownerId:p.id,name:"QA Cleric Enlarge",alignment:"NB",deityId:"cause",domains:["domain:strength","domain:healing"],
      baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},armorId:null,shieldId:null,gear:{},feats:[],
      bag:["spell-component-pouch"],inventoryInstances:undefined,grimoire:{preparedSpells:{"cleric:1":["cure-light-wounds"]},domainPreparedSpells:{"cleric:1":"enlarge-person"},revision:1}};
    const other={...generateCharacter({classId:"fighter",level:13,seed:803,raceId:"human"}),id:randomUUID(),ownerId:q.id,name:"QA Other Enlarge"};
    await db.insert(schema.character).values([cleric,other].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,cleric.id));
    const camp=await store.createGmCampaign(gm.id,{title:"QA Enlarge",description:"Synthetic disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off"}});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
    const w=(await store.acceptGmInvite(p.id,"Cleric",invite.token,{alias:"Cleric",characterId:cleric.id})).heroId!;
    const f=(await store.acceptGmInvite(q.id,"Other",invite.token,{alias:"Other",characterId:other.id})).heroId!;
    const units=[{unitId:"qa-enlarge-orc",label:"QA Orc",source:{kind:"srd" as const,templateId:"orc"},team:"monsters" as const,position:{x:11,y:4},control:"manual" as const}];
    const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Enlarge",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:16,height:12},aiDifficulty:"adventurer",partySpawns:[{x:2,y:4},{x:2,y:7}],units});
    const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
    const sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
    const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,camp.id,sess.sessionId);
    const playerView=async(uid:string)=>{const view=await snap(uid);if(view.viewerRole!=="player")throw Error("Expected player snapshot");return view;};
    type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
    const envelope=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    const send=(uid:string,e:Awaited<ReturnType<typeof envelope>>)=>["gm_enlarge_self_opt_in","enlarge_self_cast_prepared"].includes(e.command.type)?store.executeStagedEnlargeSelfCommand(uid,camp.id,sess.sessionId,e):store.executeGmSessionCommand(uid,camp.id,sess.sessionId,e);
    const cmd=async(uid:string,c:Command)=>send(uid,await envelope(c));
    const row=async()=>(await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.sessionId,sess.sessionId),eq(schema.gmEncounterRun.status,"active"))))[0]!;
    const combat=async()=>(await row()).data.combat;
    const actor=async()=>(await combat()).combatants.find(c=>c.id===w)!;
    const owners=new Map<string,string>([[w,p.id],[f,q.id],...units.map(u=>[u.unitId,gm.id] as [string,string])]);
    await cmd(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:16,height:12}});
    await cmd(gm.id,{type:"scene_move_hero",heroId:w,position:{x:2,y:4}});
    await cmd(gm.id,{type:"scene_move_hero",heroId:f,position:{x:2,y:7}});
    await cmd(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:802});
    expect((await row()).data.enlargeSelfCapturedOrigins?.find(o=>o.actorId===w)).toBeDefined();
    for(const r of (await combat()).interactiveRolls?.pending??[]){
      const uid=owners.get(r.actorId);if(!uid)throw Error("Unmapped synthetic actor");
      await cmd(uid,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
    }
    // Stage only the fixture's initiative order, not slot or spell effects.
    const before=await row(),data=structuredClone(before.data);
    const i=data.combat.initiative.findIndex(i=>i.id===w);
    data.combat.initiative=[...data.combat.initiative.slice(i),...data.combat.initiative.slice(0,i)];data.combat.turnIndex=0;
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,before.id));
    const castCommand:Command={type:"enlarge_self_cast_prepared",actorId:w,preparedEntryId:entryId,selfConsent:true};
    expect((await playerView(p.id)).enlargeSelfPilot).toBeUndefined();
    await expect(cmd(p.id,castCommand)).rejects.toThrow();
    await expect(cmd(p.id,{type:"gm_enlarge_self_opt_in",enabled:true})).rejects.toThrow();
    await expect(store.executeGmSessionCommand(gm.id,camp.id,sess.sessionId,await envelope({type:"gm_enlarge_self_opt_in",enabled:true}))).rejects.toThrow(/privado/);
    await cmd(gm.id,{type:"gm_enlarge_self_opt_in",enabled:true});
    expect((await playerView(p.id)).enlargeSelfPilot?.entries).toEqual([{actorId:w,preparedEntryId:entryId}]);
    expect((await playerView(q.id)).enlargeSelfPilot).toBeUndefined();
    const cast=await envelope(castCommand);
    await expect(send(q.id,cast)).rejects.toThrow();await expect(send(gm.id,cast)).rejects.toThrow();
    await expect(send(p.id,{...cast,expectedRevision:cast.expectedRevision-1})).rejects.toThrow();
    const receipt=await send(p.id,cast);expect(await send(p.id,cast)).toEqual(receipt);
    expect((await actor()).size).toBe("medium");
    expect((await actor()).preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entryId]);
    expect((await playerView(p.id)).enlargeSelfPilot).toEqual({entries:[],pending:true});
    for(const uid of [p.id,q.id,gm.id]){
      const view=await snap(uid),serialized=JSON.stringify(view);
      for(const privateField of ["enlargeSelfCapturedOrigins","enlargeSelfStartedIds","enlargePersonSettlementReceipts","arcaneEnlargeSelf","buildHash"])
        expect(serialized).not.toContain(privateField);
    }
    const initialRound=(await combat()).round;
    for(let n=0;n<4;n++){
      const state=await combat();if(state.round>initialRound)break;
      const id=state.initiative[state.turnIndex]?.id,uid=id?owners.get(id):undefined;
      if(!id||!uid)throw Error("Unmapped turn");
      await cmd(uid,{type:"combat_action",action:{type:"end-turn",actorId:id}});
    }
    expect((await actor()).size).toBe("large");expect((await actor()).reachFeet).toBe(10);
    expect((await actor()).activeEffects?.find(e=>e.effectSpecId==="spell:enlarge-person")?.remainingRounds).toBe(130);
    const [hero]=await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,w));
    expect(hero?.vitals.spentPreparedEntryIds).toContain(entryId);
    const sourceRow=await row();
    const sourceEffect=(await actor()).activeEffects?.find(e=>e.effectSpecId==="spell:enlarge-person");if(!sourceEffect)throw Error("Missing source effect");
    expect(sourceEffect.enlargeSelfCarryReceipt?.sourceRunId).toBe(sourceRow.id);
    // End with the effect still active and start an actual second encounter
    // from a new published revision and a genuinely different spawn.
    await cmd(gm.id,{type:"finish_encounter",outcome:"party_won",returnToScene:true});
    const nextDraft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Enlarge Next",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:16,height:12},aiDifficulty:"adventurer",partySpawns:[{x:8,y:2},{x:4,y:7}],units});
    const nextPublished=await store.publishGmEncounter(gm.id,camp.id,nextDraft.id);
    await cmd(gm.id,{type:"start_encounter",revisionId:nextPublished.revisionId,seed:222});
    const nextRow=await row();expect(nextRow.id).not.toBe(sourceRow.id);
    const nextActor=await actor();expect(nextActor.size).toBe("large");expect(nextActor.reachFeet).toBe(10);expect(nextActor.position).toEqual({x:8,y:2});
    expect(nextActor.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entryId]);
    expect(nextActor.activeEffects?.find(e=>e.id===sourceEffect.id)).toMatchObject({remainingRounds:sourceEffect.remainingRounds,remainingSeconds:sourceEffect.remainingSeconds,sizeGrowthSnapshot:{previousPosition:{x:8,y:2}}});
    expect(nextActor.hp).toBe((await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,w)))[0]!.vitals.currentHp);
    expect(nextRow.data.enlargeSelfPilotOptIn).toBeUndefined();
    for(const uid of [p.id,q.id,gm.id])expect(JSON.stringify(await snap(uid))).not.toContain("enlargeSelfCarryReceipt");

    expect(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id))).toEqual(globalBefore);
  },90_000);
});
