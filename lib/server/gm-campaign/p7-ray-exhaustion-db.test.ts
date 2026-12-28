import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe,expect,test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { getLegalActions, remainingMoveFeet } from "@/lib/rules/combat/engine";
import { hasAntimagicSuppressionAt } from "@/lib/rules/flight";
import { hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls/core";
import { restoreRng,rollD20 } from "@/lib/rules/dice";
import type { CharacterBuild,CombatAction,Combatant } from "@/lib/rules/types";

// Explicit disposable local DB only. Never accepts a developer DB or production URL.
const QA_DB=process.env.P7_RAY_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("P7 Raio — authoritative Mesa PostgreSQL",()=>{
 test("player C3/C4 exact preparations, RM ownership/timeout, NPC→PC human Fortitude, CAS and isolation",async()=>{
  const url=new URL(QA_DB!);
  if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_p7_ray_qa")throw new Error("Use exclusivamente dvinte_p7_ray_qa local descartável.");
  process.env.DATABASE_URL=QA_DB!;
  process.env.BETTER_AUTH_SECRET="p7-ray-synthetic-disposable-local-only-secret";
  process.env.GM_CAMPAIGN_ENABLED="true";
  const {db}=await import("@/lib/db/client");
  const schema=await import("@/lib/db/schema");
  const {auth}=await import("@/lib/auth");
  const store=await import("./store");
  const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
  const gm=await user("GM Ray QA"),p=await user("Mago QA"),q=await user("Alvo QA");
  const wizard:CharacterBuild={...generateCharacter({classId:"wizard",level:9,seed:701,raceId:"human"}),id:randomUUID(),ownerId:p.id,name:"Mago Ray QA",
    armorId:null,shieldId:null,spells:["magic-missile"],feats:["extend-spell"],grimoire:{preparedSpells:{"wizard:3":["ray-of-exhaustion","ray-of-exhaustion"],"wizard:4":["ray-of-exhaustion"]},
    preparedMetamagic:{"wizard:4":[{spellId:"ray-of-exhaustion",featId:"extend-spell",nativeCircle:3}]},revision:1}};
  const fighter={...generateCharacter({classId:"fighter",level:9,seed:702,raceId:"human"}),id:randomUUID(),ownerId:q.id,name:"Alvo Ray QA"};
  await db.insert(schema.character).values([wizard,fighter].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,wizard.id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA Ray",description:"Banco local descartável",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"individual",enforceIlluminationConcealment:true}});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  const w=(await store.acceptGmInvite(p.id,"Mago",invite.token,{alias:"Mago",characterId:wizard.id})).heroId!;
  const f=(await store.acceptGmInvite(q.id,"Alvo",invite.token,{alias:"Alvo",characterId:fighter.id})).heroId!;
  const npc=await store.createGmCreature(gm.id,camp.id,{name:"NPC Ray QA",kind:"npc-class",teamDefault:"monsters",build:{...wizard,ownerId:undefined}});
  const healer=await store.createGmCreature(gm.id,camp.id,{name:"Curador Ray QA",kind:"npc-class",teamDefault:"party",build:{
    ...generateCharacter({classId:"cleric",level:5,seed:703,raceId:"human"}),ownerId:undefined,grimoire:{preparedSpells:{"cleric:2":["restoration-lesser"]},revision:1}}});

  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Ray",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:16,height:12},aiDifficulty:"adventurer",partySpawns:[{x:3,y:4},{x:3,y:5}],units:[
    {unitId:"qa-orc-1",label:"Orc QA 1",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:6,y:4},control:"manual"},
    {unitId:"qa-orc-2",label:"Orc QA 2",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:6,y:5},control:"manual"},
    {unitId:"qa-ray-npc",label:"NPC Ray QA",source:{kind:"creature",creatureId:npc.id},team:"monsters",position:{x:3,y:8},control:"manual"},
    {unitId:"qa-ray-hidden",label:"Oculto Ray QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:7,y:7},control:"manual"},
    {unitId:"qa-ray-healer",label:"Curador Ray QA",source:{kind:"creature",creatureId:healer.id},team:"party",position:{x:2,y:5},control:"manual"},

  ]});
  const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
  const sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,camp.id,sess.sessionId);
  type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
  const envelope=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  const send=(uid:string,e:Awaited<ReturnType<typeof envelope>>)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,e);
  const cmd=async(uid:string,c:Command)=>send(uid,await envelope(c));
  const combat=async()=>(await snap()).encounter!.combat;
  const unit=async(id:string)=>(await combat()).combatants.find(c=>c.id===id)!;
  // Authority belongs to the live campaign membership, not to the projected
  // roll's optional owner field or global character id. Only these known fixture
  // NPCs may be controlled by the GM; an unexpected actor fails the fixture.
  const actorOwners=new Map<string,string>([[w,p.id],[f,q.id]]);
  const manualNpcIds=new Set(["qa-orc-1","qa-orc-2","qa-ray-npc","qa-ray-hidden","qa-ray-healer"]);
  const authorizedActorUser=(actorId:string):string=>{
    const owner=actorOwners.get(actorId);
    if(owner)return owner;
    if(manualNpcIds.has(actorId))return gm.id;
    throw new Error(`Unmapped synthetic actor: ${actorId}`);
  };
  await cmd(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:16,height:12}});
  await cmd(gm.id,{type:"scene_move_hero",heroId:w,position:{x:3,y:4}});
  await cmd(gm.id,{type:"scene_move_hero",heroId:f,position:{x:3,y:5}});
  await cmd(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:701});
  expect(await unit("qa-ray-healer")).toMatchObject({kind:"pc",team:"party",gmNpcClass:true});
  expect((await combat()).interactiveRolls!.pending.find(r=>r.actorId==="qa-ray-healer")?.authorizedController).toBe("gm");
  expect((await combat()).interactiveRolls!.pending.find(r=>r.actorId===w)?.authorizedController).toBe("player");
  expect((await combat()).interactiveRolls!.pending.find(r=>r.actorId===f)?.authorizedController).toBe("player");
  for(const r of (await combat()).interactiveRolls?.pending??[])await cmd(authorizedActorUser(r.actorId),{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
  // Deterministic fixtures created solely in local PG; a known seed ensures an
  // ordinary successful touch without changing any runtime roll/result. Restore
  // the turn and set explicit test saves/SR so enemy random initiative cannot
  // make this integration test flaky.
  const fix=async(actorId:string)=>{
    const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0]!;
    const data=structuredClone(row.data);
    data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===actorId);
    const actors=data.combat.combatants;
    const actor=actors.find(c=>c.id===actorId)!;
    actor.usedStandard=actor.usedFullRound=actor.usedMove=false;
    actor.arcaneSpellFailurePercent=0;
    for(const id of ["qa-orc-1","qa-orc-2"]){
      const t=actors.find(c=>c.id===id)!;t.spellResistance=5;t.saves.fort=id==="qa-orc-1"?100:-100;
    }
    const pc=actors.find(c=>c.id===f)!;pc.saves.fort=100;pc.spellResistance=0;
    const hidden=actors.find(c=>c.id==="qa-ray-hidden")!;
    hidden.activeEffects=[{id:"qa-invisibility",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[],durationRounds:100,remainingRounds:100}];
    if(data.vision){data.vision.enabled=true;data.vision.mode="individual";}
    for(let seed=1;seed<10000;seed++){
      const rng=restoreRng(seed);
      const a=rollD20(rng),b=rollD20(rng),c=rollD20(rng);
      if(a>=18&&b>1&&b<20&&c>1&&c<20){data.combat.rngState=seed;break;}
    }
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  };
  const buildAction=async(actorId:string,targetId:string,circle:number)=>{
    const state=await combat();
    const actor=state.combatants.find(c=>c.id===actorId)!;
    const entry=actor.preparedEntries!.filter(e=>e.spellId==="ray-of-exhaustion"&&!e.spent&&e.circle===circle).at(-1)!;
    expect(entry).toBeTruthy();
    const action:CombatAction={type:"cast",actorId,targetId,spellId:"ray-of-exhaustion",preparedEntryId:entry.entryId};
    expect(getLegalActions(state,actorId)).toContainEqual(action);
    return {action,entry};
  };
  const assertExact=(actor:Combatant,ids:string[])=>expect(actor.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId).sort()).toEqual([...ids].sort());
  await fix(w);
  const c3=await buildAction(w,"qa-orc-1",3);
  const illegal=await envelope({type:"combat_action",action:{...c3.action,targetId:"qa-ray-hidden"}});
  await expect(send(p.id,illegal)).rejects.toThrow();
  assertExact(await unit(w),[]);
  const cast=await envelope({type:"combat_action",action:c3.action});
  await expect(send(q.id,cast)).rejects.toThrow();
  const receipt=await send(p.id,cast);expect(await send(p.id,cast)).toEqual(receipt);
  assertExact(await unit(w),[c3.entry.entryId]);
  const sr=(await combat()).interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
  expect(sr.actorId).toBe(w);
  expect((await unit("qa-orc-1")).conditions).not.toContain("fatigued");
  expect(JSON.stringify(await snap(p.id))).not.toContain("failureEffect");
  expect(JSON.stringify(await snap(p.id))).not.toContain("qa-ray-hidden");
  const resolve=await envelope({type:"combat_action",action:{type:"resolve-roll",actorId:w,rollRequestId:sr.id}});
  await expect(send(q.id,resolve)).rejects.toThrow();
  const resolved=await send(p.id,resolve);expect(await send(p.id,resolve)).toEqual(resolved);
  expect((await unit("qa-orc-1")).conditions).toContain("fatigued");
  expect((await unit("qa-orc-1")).activeEffects?.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.durationRounds).toBe(90);
  assertExact(await unit(w),[c3.entry.entryId]);
  await fix(w);
  await cmd(gm.id,{type:"gm_roll_control",action:"set-mode",mode:"timed-10s"});
  const c4=await buildAction(w,"qa-orc-2",4);
  await cmd(p.id,{type:"combat_action",action:c4.action});
  const timed=(await combat()).interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
  expect(timed.deadlineAtMs).not.toBeNull();
  const timeout=await envelope({type:"combat_action",action:{type:"resolve-roll",actorId:w,rollRequestId:timed.id}});
  await new Promise(r=>setTimeout(r,Math.max(0,timed.deadlineAtMs!-Date.now()+30)));
  const timedReceipt=await send(p.id,timeout);expect(await send(p.id,timeout)).toEqual(timedReceipt);
  expect((await combat()).interactiveRolls?.recentResolved.find(r=>r.id===timed.id)?.status).toBe("expired");
  expect((await unit("qa-orc-2")).conditions).toContain("exhausted");
  expect((await unit("qa-orc-2")).activeEffects?.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toMatchObject({durationRounds:180,metamagic:{featId:"extend-spell"}});
  assertExact(await unit(w),[c3.entry.entryId,c4.entry.entryId]);
  await cmd(gm.id,{type:"gm_roll_control",action:"set-mode",mode:"narrative-no-deadline"});
  await fix("qa-ray-npc");
  const npcCast=await buildAction("qa-ray-npc",f,3);
  await cmd(gm.id,{type:"combat_action",action:npcCast.action});
  const fort=(await combat()).interactiveRolls!.pending.find(r=>r.kind==="save"&&r.actorId===f)!;
  const ownFort=(await snap(q.id)).encounter!.combat.interactiveRolls!.pending.find(r=>r.id===fort.id);
  expect(ownFort?.actorId).toBe(f);
  // The owner must see their own request; optional owner metadata may be
  // absent in the projection. The authoritative ACL is proved below.
  expect((await unit(f)).conditions).not.toContain("fatigued");
  const fCommand=await envelope({type:"combat_action",action:{type:"resolve-roll",actorId:f,rollRequestId:fort.id}});
  await expect(send(p.id,fCommand)).rejects.toThrow();
  await expect(send(gm.id,fCommand)).rejects.toThrow();
  const fReceipt=await send(q.id,fCommand);expect(await send(q.id,fCommand)).toEqual(fReceipt);
  expect((await unit(f)).conditions).toContain("fatigued");
  expect((await snap(q.id)).encounter!.combat.combatants.find(c=>c.id===f)?.conditions).toContain("fatigued");
  // Verify the timed magical claim stays in the persisted encounter while
  // entering/leaving a synthetic existing AMF. No artificial new action or
  // clock is accepted from either player.
  await fix(f);
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0]!;
  const data=structuredClone(row.data);
  const victim=data.combat.combatants.find(c=>c.id===f)!;
  // Stage a clear, straight AMF-edge path once in the disposable fixture.
  // Campaign member order/spawn occupancy is not deterministic; another unit
  // may otherwise occupy the return square or threaten the walk. Keep the
  // real AMF owner 10 ft from the inner cell, and all enemies except its
  // owner well away. Healer stays adjacent for the later legal touch cast.
  const positions=new Map([
    [f,{x:3,y:5}], [w,{x:2,y:2}], ["qa-ray-healer",{x:2,y:5}],
    ["qa-orc-1",{x:6,y:5}], ["qa-orc-2",{x:12,y:8}],
    ["qa-ray-npc",{x:12,y:5}], ["qa-ray-hidden",{x:13,y:9}],
  ]);
  for(const actor of data.combat.combatants){
    const position=positions.get(actor.id);
    if(!position)throw Error(`Unmapped synthetic actor position: ${actor.id}`);
    actor.position=position;
  }
  const field=data.combat.combatants.find(c=>c.id==="qa-orc-1")!;
  field.activeEffects=[...(field.activeEffects??[]),{id:"qa-amf",effectSpecId:"spell:antimagic-field",appliedRound:data.combat.round,conditions:[],antimagicFieldRadiusFeet:10,durationRounds:90,remainingRounds:90}];
  expect(remainingMoveFeet(victim)).toBeGreaterThanOrEqual(10);
  expect(hasAntimagicSuppressionAt(data.combat,victim)).toBe(false);
  expect(hasAntimagicSuppressionAt(data.combat,victim,{x:4,y:5})).toBe(true);
  expect(data.combat.pendingAoo).toBeUndefined();
  expect(hasBlockingPendingRolls(data.combat)).toBe(false);
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const effect=(await unit(f)).activeEffects!.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")!;
  const move=async(x:number)=>{
    const prior=await combat();
    const actor=prior.combatants.find(c=>c.id===f)!;
    expect(prior.initiative[prior.turnIndex]?.id).toBe(f);
    expect(prior.pendingAoo).toBeUndefined();
    expect(hasBlockingPendingRolls(prior)).toBe(false);
    expect(remainingMoveFeet(actor)).toBeGreaterThanOrEqual(5);
    expect(prior.combatants.filter(c=>c.id!==f).some(c=>c.position.x===x&&c.position.y===5)).toBe(false);
    const action=getLegalActions(prior,f).find(a=>a.type==="move"&&a.destination?.x===x&&a.destination.y===5)!;
    expect(action).toBeTruthy();
    await cmd(q.id,{type:"combat_action",action});
    const after=await combat();
    expect(after.pendingAoo).toBeUndefined();
    expect(hasBlockingPendingRolls(after)).toBe(false);
    expect(after.initiative[after.turnIndex]?.id).toBe(f);
    const moved=after.combatants.find(c=>c.id===f)!;
    expect(moved.position).toEqual({x,y:5});
    expect(remainingMoveFeet(moved)).toBeLessThanOrEqual(remainingMoveFeet(actor));
    expect(hasAntimagicSuppressionAt(after,moved)).toBe(x===4);
  };
  await move(4);
  expect((await unit(f)).conditions).not.toContain("fatigued");
  expect((await unit(f)).activeEffects!.find(e=>e.id===effect.id)).toEqual(effect);
  await move(3);
  expect((await unit(f)).conditions).toContain("fatigued");
  expect((await unit(f)).activeEffects!.find(e=>e.id===effect.id)).toEqual(effect);
  // The actual three-round Lesser Restoration path completes through store
  // commands and must remove this surviving fatigue claim/anchor.
  await fix("qa-ray-healer");
  const restActor=await unit("qa-ray-healer");
  // The legacy ordinary-cast menu may elide an occurrence id for a single
  // normal preparation. Prove uniqueness and consume exactly the offered
  // action; the authoritative engine must still bind/debit that exact entry.
  const restEntries=restActor.preparedEntries!.filter(e=>e.spellId==="restoration-lesser"&&e.executable&&!e.spent);
  expect(restEntries).toHaveLength(1);
  const restEntry=restEntries[0]!;
  expect(restEntry.viaAnyspell).toBeFalsy();
  expect(restEntry.domainRestricted).toBeFalsy();
  expect(restEntry.preparedMetamagic).toBeFalsy();
  const restActions=getLegalActions(await combat(),restActor.id).filter(a=>a.type==="cast"&&a.actorId===restActor.id&&a.spellId==="restoration-lesser"&&a.targetId===f&&!a.continueCast&&!a.defensive);
  expect(restActions).toHaveLength(1);
  const rest=restActions[0]!;
  if(rest.preparedEntryId)expect(rest.preparedEntryId).toBe(restEntry.entryId);
  assertExact(restActor,[]);
  const restCommand=await envelope({type:"combat_action",action:rest});
  const restReceipt=await send(gm.id,restCommand);
  expect(await send(gm.id,restCommand)).toEqual(restReceipt);
  const began=await unit(restActor.id);
  assertExact(began,[restEntry.entryId]);
  expect(began.pendingSpellCast).toMatchObject({spellId:"restoration-lesser",targetId:f,preparedEntryId:restEntry.entryId,roundsTotal:3,roundsCompleted:1});
  expect((await unit(f)).conditions).toContain("fatigued");
  const advanceToHealer=async()=>{
    for(let i=0;i<30;i++){
      const s=await combat();
      const req=s.interactiveRolls?.pending[0];
      if(req){await cmd(authorizedActorUser(req.actorId),{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});continue;}
      const current=s.combatants.find(c=>c.id===s.initiative[s.turnIndex]?.id)!;
      if(i>0&&current.id===restActor.id)return;
      await cmd(authorizedActorUser(current.id),{type:"combat_action",action:{type:"end-turn",actorId:current.id}});
    }
    throw new Error("Turno do curador não alcançado");
  };
  for(let round=2;round<=3;round++){
    await advanceToHealer();
    const cont=getLegalActions(await combat(),restActor.id).find(a=>a.type==="cast"&&a.continueCast)!;
    expect(cont).toBeTruthy();await cmd(gm.id,{type:"combat_action",action:cont});
    const channel=await unit(restActor.id);
    assertExact(channel,[restEntry.entryId]);
    expect(channel.pendingSpellCast).toMatchObject({preparedEntryId:restEntry.entryId,roundsCompleted:round});
    expect((await unit(f)).conditions).toContain("fatigued");
  }
  await advanceToHealer();
  expect((await unit(f)).conditions).not.toContain("fatigued");
  expect((await unit(f)).activeEffects?.some(e=>e.id===effect.id)).toBeFalsy();
  assertExact(await unit(restActor.id),[restEntry.entryId]);

  expect(await db.select().from(schema.character).where(eq(schema.character.id,wizard.id))).toEqual(globalBefore);
 },90_000);
});
