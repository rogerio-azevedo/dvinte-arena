import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll,describe,it,expect} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {gmSessionCommandSchema} from "@/lib/game/gm-campaign/schemas";
import {generateCharacter} from "@/lib/game/generate-character";
import type {CharacterBuild} from "@/lib/rules/types";
import type {R4GmFactsInput} from "@/lib/rules/spells/r4-scene-facts";
const url=process.env.R4_RUNTIME_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("R4 host-only pilot — actual GM store/P3, disposable PostgreSQL",()=>{
 let db:typeof import("@/lib/db/client").db,schema:typeof import("@/lib/db/schema");
 let auth:typeof import("@/lib/auth").auth,store:typeof import("./store");
 beforeAll(async()=>{
  if(!url||!["127.0.0.1","localhost","::1"].includes(new URL(url).hostname))throw Error("Use disposable loopback DB");
  process.env.DATABASE_URL=url;process.env.BETTER_AUTH_SECRET="qa-r4-pilot-local-32-chars-2026";process.env.GM_CAMPAIGN_ENABLED="true";
  db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");auth=(await import("@/lib/auth")).auth;store=await import("./store");
 });
 async function user(name:string){return (await auth.api.signUpEmail({body:{email:`${randomUUID()}@dvinte.local`,password:"TesteR4Pilot2026!",name}})).user;}
 it("owner-only preflight, GM opt-in/facts, exact slot, P3 official SR, reload/replay, anchored conditions and no global magic promotion",async()=>{
  const gm=await user("GM"),player=await user("Caster"),ally=await user("Ally");
  const casterBuild:CharacterBuild={id:randomUUID(),ownerId:player.id,name:"QA cleric",raceId:"human",classId:"cleric",level:15,alignment:"N",deityId:"cause",domains:["domain:strength","domain:healing"],baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{concentration:15},feats:["spell-penetration"],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:105000,grimoire:{preparedSpells:{"7":["dictum","word-of-chaos"]},revision:1}};
  const allyBuild:CharacterBuild={...generateCharacter({classId:"fighter",level:15,seed:234}),id:randomUUID(),ownerId:ally.id,name:"QA ally",alignment:"CN"};
  const globalRows=[casterBuild,allyBuild];
  for(const b of globalRows)await db.insert(schema.character).values({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b});
  const beforeGlobal=await db.select().from(schema.character).where(eq(schema.character.id,casterBuild.id));
  const camp=await store.createGmCampaign(gm.id,{title:"QA R4 pilot",description:"Disposable",alias:"GM",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
  const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:3});
  const casterId=(await store.acceptGmInvite(player.id,"Caster",inv.token,{alias:"Caster",characterId:casterBuild.id})).heroId!;
  const allyId=(await store.acceptGmInvite(ally.id,"Ally",inv.token,{alias:"Ally",characterId:allyBuild.id})).heroId!;
  const enc=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA public",objective:"test",publicDescription:"",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:20,height:20},aiDifficulty:"adventurer",
   units:[{unitId:"qa-far",label:"QA far",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:17,y:17},control:"manual"},
    {unitId:"qa-giant",label:"QA giant",source:{kind:"srd",templateId:"fire-giant"},team:"monsters",position:{x:9,y:2},control:"manual"}],partySpawns:[{x:2,y:2},{x:5,y:2}]});
  const published=await store.publishGmEncounter(gm.id,camp.id,enc.id);
  const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
  const command=async(uid:string,command:Parameters<typeof store.executeGmSessionCommand>[3]["command"],rev?:number,key:string=randomUUID())=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{command,expectedRevision:rev??(await snap()).revision,idempotencyKey:key});
  await command(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:2026});
  for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending??[])await command(req.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
  await command(gm.id,{type:"vision_configure",mode:"off",enabled:false});
  for(let i=0;i<6&&(await snap()).encounter!.combat.initiative[(await snap()).encounter!.combat.turnIndex]?.id!==casterId;i++)await command(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA initiative"}});
  const runId=(await snap()).encounter!.runId!;
  const load=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.id,runId)))[0]!;
  const fixture=structuredClone((await load()).data);
  const c=fixture.combat.combatants.find(c=>c.id===casterId)!,a=fixture.combat.combatants.find(c=>c.id===allyId)!;
  c.position={x:2,y:2};a.position={x:5,y:2};
  // Explicit synthetic SR state, used only on this disposable test row.
  c.spellResistance=40;a.spellResistance=1;const giant=fixture.combat.combatants.find(c=>c.name==="QA giant")!;giant.spellResistance=1;
  const entry=c.preparedEntries!.find(e=>e.spellId==="dictum")!;
  const other=c.preparedEntries!.find(e=>e.spellId==="word-of-chaos")!;
  expect(other).toBeDefined();
  expect(current()).toBe(casterId);
  function current(){return fixture.combat.initiative[fixture.combat.turnIndex]?.id;}
  expect(fixture.r4CapturedOrigins?.find(x=>x.actorId===casterId)?.entries).toContainEqual({entryId:entry.entryId,spellId:"dictum",domainRestricted:false});
  await db.update(schema.gmEncounterRun).set({data:fixture}).where(eq(schema.gmEncounterRun.id,runId));
  const start={type:"r4_cast_prepared",actorId:casterId,preparedEntryId:entry.entryId,spellId:"dictum"} as const;
  expect(gmSessionCommandSchema.safeParse(start).success).toBe(true);
  expect(gmSessionCommandSchema.safeParse({...start,source:{forged:true}}).success).toBe(false);
  for(const spellId of ["holy-word","blasphemy","word-of-chaos"])expect(gmSessionCommandSchema.safeParse({...start,spellId}).success).toBe(false);
  let rev=(await snap()).revision;
  await expect(command(player.id,start,rev)).rejects.toThrow(/indisponível/);
  const intrinsicImmunities={immuneToSonic:false,immuneToDeafness:false,immuneToSlow:false,immuneToBlindness:false,immuneToDaze:false,immuneToWeakened:false,immuneToStun:false,immuneToParalysis:false,immuneToMindAffecting:false,immuneToConfusion:false,immuneToBanishment:false,immuneToInstantKill:false,hasStrengthScore:true,mindless:false,sightless:false};
  const facts:R4GmFactsInput={allowWordPilot:true,publicPilotEligibilityConsent:true,currentPlaneId:"qa-material",currentPlaneIsTransitive:false,actors:fixture.combat.combatants.map(c=>({actorId:c.id,creatureType:c.kind==="pc"?"humanoid":c.id===giant.id?"giant":"animal",intrinsicImmunities,alignment:c.alignment??"N",hitDiceCount:c.hitDiceCount??2,homePlaneId:"qa-material",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:c.kind==="pc",subtypes:[]}))};
  const readOwner=()=>store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
  expect((await readOwner()).r4Pilot).toEqual({entries:[],pending:false});
  expect((await snap()).r4Pilot).toMatchObject({status:"manual"});
  // Host must refuse public authorization on a private scene, before any write.
  const hiddenFixture=structuredClone((await load()).data);
  hiddenFixture.hiddenUnits=[{unitId:"qa-secret",label:"QA secret",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:15,y:15},control:"manual"}];
  await db.update(schema.gmEncounterRun).set({data:hiddenFixture}).where(eq(schema.gmEncounterRun.id,runId));
  const hiddenRev=(await snap()).revision;
  await expect(command(gm.id,{type:"gm_set_r4_scene_facts",facts},hiddenRev)).rejects.toThrow(/cena pública/);
  expect((await snap()).revision).toBe(hiddenRev);
  expect((await readOwner()).r4Pilot).toEqual({entries:[],pending:false});
  await db.update(schema.gmEncounterRun).set({data:fixture}).where(eq(schema.gmEncounterRun.id,runId));
  // Previous saved opt-in without explicit public-eligibility consent is inert.
  await command(gm.id,{type:"gm_set_r4_scene_facts",facts:{...facts,publicPilotEligibilityConsent:false}});
  rev=(await snap()).revision;
  expect((await readOwner()).r4Pilot).toEqual({entries:[],pending:false});
  await expect(command(player.id,start,rev)).rejects.toThrow(/indisponível/);
  // Same scene, own slot and public geometry; private planar fact would make
  // unsupported banishment necessary. Projection must not distinguish it.
  const banishFacts={...facts,actors:facts.actors.map(a=>a.actorId===allyId?{...a,homePlaneId:"qa-private-plane",isExtraplanar:true}:a)};
  await command(gm.id,{type:"gm_set_r4_scene_facts",facts:banishFacts});
  rev=(await snap()).revision;
  const privateVariantView=(await readOwner()).r4Pilot;
  expect(privateVariantView).toEqual({entries:[{actorId:casterId,preparedEntryId:entry.entryId,spellId:"dictum",domainRestricted:false}],pending:false});
  const beforeRefusal=(await load()).data.combat;
  await expect(command(player.id,start,rev)).rejects.toThrow(/indisponível/);
  expect((await load()).data.combat).toEqual(beforeRefusal);
  expect((await snap()).revision).toBe(rev);
  expect(JSON.stringify(await readOwner())).not.toContain("qa-private-plane");
  await command(gm.id,{type:"gm_set_r4_scene_facts",facts});
  rev=(await snap()).revision;
  expect((await readOwner()).r4Pilot).toEqual(privateVariantView);
  expect((await snap()).r4Pilot).toMatchObject({status:"confirmed"});
  expect((await readOwner()).r4Pilot).toEqual({entries:[{actorId:casterId,preparedEntryId:entry.entryId,spellId:"dictum",domainRestricted:false}],pending:false});
  expect((await store.readGmSessionSnapshot(ally.id,camp.id,session.sessionId)).r4Pilot).toBeUndefined();
  expect((await store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId,{viewAsPlayer:true,asHeroId:casterId})).r4Pilot).toBeUndefined();
  expect(JSON.stringify(await readOwner())).not.toContain("qa-material");
  expect(JSON.stringify(await readOwner())).not.toContain("intrinsicImmunities");
  await expect(command(player.id,{type:"gm_disable_r4_pilot"},rev)).rejects.toThrow(/mestre/i);
  await command(gm.id,{type:"gm_disable_r4_pilot"},rev);
  expect((await readOwner()).r4Pilot).toEqual({entries:[],pending:false});
  await command(gm.id,{type:"gm_set_r4_scene_facts",facts});
  rev=(await snap()).revision;
  expect((await readOwner()).r4Pilot).toEqual({entries:[{actorId:casterId,preparedEntryId:entry.entryId,spellId:"dictum",domainRestricted:false}],pending:false});
  await expect(command(gm.id,start,rev)).rejects.toThrow(/indisponível/);
  await expect(command(ally.id,start,rev)).rejects.toThrow(/indisponível/);
  await expect(command(player.id,{...start,preparedEntryId:"fake"},rev)).rejects.toThrow(/indisponível/);
  const beforeOther=(await load()).data.combat;
  for(const spellId of ["holy-word","blasphemy","word-of-chaos"])await expect(command(player.id,{...start,spellId,preparedEntryId:other.entryId} as typeof start,rev)).rejects.toThrow(/indisponível/);
  expect((await load()).data.combat).toEqual(beforeOther);
  expect((await snap()).revision).toBe(rev);
  const key="r4-"+randomUUID(),receipt=await command(player.id,start,rev,key);
  expect(await command(player.id,start,rev,key)).toEqual(receipt);
  const pending=await load(),ir=pending.data.combat.interactiveRolls!;
  expect(ir.pendingR4Cast?.expectedRevision).toBe(rev+1);
  expect(ir.pending.filter(r=>r.continuation.kind==="r4-host-phase")).toHaveLength(1);
  expect(ir.pending[0]).toMatchObject({kind:"spell-resistance"});
  expect([allyId,giant.id]).toContain(ir.pending[0]!.sourceActorId);
  expect(pending.data.combat.combatants.find(c=>c.id===casterId)?.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
  expect(pending.data.combat.combatants.find(c=>c.id===casterId)?.usedStandard).toBe(true);
  expect(pending.data.combat.combatants.find(c=>c.id===casterId)?.conditions).not.toContain("deafened");
  const playerView=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
  expect(playerView.r4Pilot).toEqual({entries:[],pending:true});
  expect((await snap()).r4Pilot).toMatchObject({status:"pending"});
  expect(JSON.stringify(playerView)).not.toContain("pendingR4Cast");expect(JSON.stringify(await snap())).not.toContain("pendingR4Cast");
  const roll={type:"combat_action",action:{type:"resolve-roll",actorId:casterId,rollRequestId:ir.pending[0]!.id}} as const;
  await expect(command(ally.id,roll,rev+1)).rejects.toBeTruthy();
  await expect(command(gm.id,{type:"finish_encounter",outcome:"custom",returnToScene:true},rev+1)).rejects.toThrow(/pendente/);
  const rollKey="r4-roll-"+randomUUID();
  const rollReceipt=await command(player.id,roll,rev+1,rollKey);
  expect(await command(player.id,roll,rev+1,rollKey)).toEqual(rollReceipt);
  // The first owner roll advances the persisted phase/revision, but no effect
  // is applied until the second canonical request is settled by real timeout.
  const mid=await load(),midIr=mid.data.combat.interactiveRolls!;
  expect(midIr.pendingR4Cast?.expectedRevision).toBe(rev+2);
  expect(midIr.pending).toHaveLength(1);
  expect([allyId,giant.id]).toContain(midIr.pending[0]!.sourceActorId);
  expect(midIr.pending[0]!.sourceActorId).not.toBe(ir.pending[0]!.sourceActorId);
  expect(mid.data.combat.combatants.find(c=>c.id===casterId)?.conditions).not.toContain("deafened");
  // Disposable fixture expires the server-owned request instead of sleeping 10s.
  // No die, target, result, slot or authoritative ledger is changed.
  midIr.timerMode="timed-10s";midIr.pending[0]!.deadlineAtMs=Date.now()-1;
  await db.update(schema.gmEncounterRun).set({data:mid.data}).where(eq(schema.gmEncounterRun.id,runId));
  expect(await store.expireGmSessionPendingRollsIfDue(gm.id,camp.id,session.sessionId)).toBe(true);
  const settled=await load(),terminal=settled.data.combat.interactiveRolls?.settledR4Casts?.at(-1);
  expect(terminal).toMatchObject({status:"settled",slotSpent:true,revision:rev+3});
  expect(Object.keys(terminal?.rolls.srRolls??{})).toHaveLength(2);
  for(const id of [casterId,allyId,giant.id]){
   const unit=settled.data.combat.combatants.find(c=>c.id===id)!;
   expect(unit.conditions).toContain("deafened");
   expect(unit.activeEffects?.find(e=>e.effectSpecId==="spell:dictum:deafened")?.conditionClock?.mode).toBe("caster-initiative");
  }
  expect((await readOwner()).r4Pilot).toBeUndefined();
  expect((await snap()).encounter!.legalActions?.some(a=>a.type==="cast"&&a.spellId==="dictum")).toBe(false);
  expect(await db.select().from(schema.character).where(eq(schema.character.id,casterBuild.id))).toEqual(beforeGlobal);
 });
});
