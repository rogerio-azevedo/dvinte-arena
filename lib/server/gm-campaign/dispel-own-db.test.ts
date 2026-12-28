import {randomUUID} from "node:crypto";
import {inArray,eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {restoreRng,rollD20} from "@/lib/rules/dice";
const QA_DB=process.env.DISPEL_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Mesa Dispel own spell real transaction",()=>{
  test("actual C1 buff then C3 ally dispel, own provenance/auto, only 2 actual foreign dice, no global write/replay debit",async()=>{
    if(!QA_DB)throw Error("Missing disposable local DB");
    const url=new URL(QA_DB);if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_dispel_qa")throw Error("Exclusivamente banco descartável loopback dvinte_dispel_qa");
    process.env.DATABASE_URL=QA_DB;process.env.DISPEL_QA_DISPOSABLE="YES";process.env.GM_CAMPAIGN_ENABLED="true";process.env.BETTER_AUTH_SECRET="qa-dispel-synthetic-disposable-only-secret";
    const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),{auth}=await import("@/lib/auth"),store=await import("./store");
    const {createDispelQaFixture,readDispelQaRun,stageDispelQaInitial,legalDispelQaCast}=await import("../../../scripts/dispel-own-qa-fixture");
    const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
    const gm=await user("GM Dispel QA"),caster=await user("Caster Dispel QA"),ally=await user("Ally Dispel QA");
    const f=await createDispelQaFixture(gm.id,caster.id,ally.id),owner=new Map([[f.heroId,caster.id],[f.allyHeroId,ally.id],[f.foeId,gm.id]]);
    const globalRows=()=>db.select().from(schema.character).where(inArray(schema.character.id,[f.casterCharacterId,f.allyCharacterId])).orderBy(schema.character.id);
    const globalBefore=await globalRows();
    const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,f.campaignId,f.sessionId);
    const state=async()=>(await readDispelQaRun(f)).data.combat;
    type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
    const env=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    const send=(uid:string,packet:Awaited<ReturnType<typeof env>>)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,packet);
    const cmd=async(uid:string,c:Command)=>send(uid,await env(c));
    const authActor=(id:string)=>{const uid=owner.get(id);if(!uid)throw Error("Unexpected synthetic actor");return uid;};
    await cmd(gm.id,{type:"scene_set_map",mapRef:f.mapRef});
    await cmd(gm.id,{type:"scene_move_hero",heroId:f.heroId,position:{x:3,y:4}});
    await cmd(gm.id,{type:"scene_move_hero",heroId:f.allyHeroId,position:{x:4,y:4}});
    await cmd(gm.id,{type:"start_encounter",revisionId:f.revisionId,seed:730,fromCurrentScene:true});
    for(const req of (await state()).interactiveRolls?.pending??[])await cmd(authActor(req.actorId),{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
    await stageDispelQaInitial(f);
    const buff=await legalDispelQaCast(f,"shield-of-faith");
    await cmd(caster.id,{type:"combat_action",action:buff.cast});
    const own=(await state()).combatants.find(c=>c.id===f.allyHeroId)?.activeEffects?.find(e=>e.effectSpecId==="spell:shield-of-faith");
    expect(own).toMatchObject({sourceActorId:f.heroId,dispellable:true,casterLevel:13});
    if(!own)throw Error("No real own cast effect");
    for(let i=0;i<5;i++){
      const st=await state(),current=st.initiative[st.turnIndex]?.id;
      if(!current)throw Error("Missing active turn");
      if(current===f.heroId&&!st.combatants.find(c=>c.id===current)?.usedStandard)break;
      await cmd(authActor(current),{type:"combat_action",action:{type:"end-turn",actorId:current}});
    }
    const dispel=await legalDispelQaCast(f,"dispel-magic"),before=await state();
    const expectedRng=restoreRng(before.rngState),expectedDice=[rollD20(expectedRng),rollD20(expectedRng)];
    const packet=await env({type:"combat_action",action:dispel.cast});
    await expect(send(ally.id,packet)).rejects.toThrow();
    const result=await send(caster.id,packet);
    expect(await send(caster.id,packet)).toEqual(result);
    const after=await state(),target=after.combatants.find(c=>c.id===f.allyHeroId);
    expect(target?.activeEffects?.map(e=>e.id).sort()).toEqual(["qa-foreign","qa-unknown"]);
    const events=after.log.slice(before.log.length).filter(e=>e.type==="dispel");
    const ownEvent=events.find(e=>e.message.includes("sucesso automático"));
    expect(ownEvent).toMatchObject({dc:24,total:24});
    expect(ownEvent?.dice).toBeUndefined();
    expect(events.filter(e=>e.dice?.length).map(e=>e.dice?.[0]?.value)).toEqual(expectedDice);
    expect(after.rngState).toBe(expectedRng.state());
    expect(after.combatants.find(c=>c.id===f.heroId)?.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId).sort()).toEqual([buff.entryId,dispel.entryId].sort());
    for(const unspent of [buff.otherEntryId,dispel.otherEntryId]){
      expect(after.combatants.find(c=>c.id===f.heroId)?.preparedEntries?.find(e=>e.entryId===unspent)?.spent).toBe(false);
    }
    const [persisted]=await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,f.heroId));
    expect(persisted?.vitals.spentPreparedEntryIds?.slice().sort()).toEqual([buff.entryId,dispel.entryId].sort());
    const loaded=await snap(caster.id);
    if(loaded.viewerRole!=="player")throw Error("Missing player view");
    expect(loaded.encounter?.combat.combatants.find(c=>c.id===f.allyHeroId)?.activeEffects?.some(e=>e.id===own.id)).toBeFalsy();
    expect(await globalRows()).toEqual(globalBefore);
  },120_000);
});
