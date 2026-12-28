import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe,expect,test } from "vitest";
const QA_DB=process.env.HARM_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Harm NC13 — Mesa PG descartável",()=>{
  test("actual owner C6 normal/domain, NPC GM Will, real HP floor and temporary pools, replay/vitals/global isolation",async()=>{
    if(!QA_DB)throw Error("Missing disposable QA URL");
    const parsed=new URL(QA_DB);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_harm_qa")throw Error("Exclusivamente banco local descartável dvinte_harm_qa");
    process.env.DATABASE_URL=QA_DB;process.env.HARM_QA_DISPOSABLE="YES";process.env.BETTER_AUTH_SECRET="qa-harm-disposable-synthetic-local-secret";process.env.GM_CAMPAIGN_ENABLED="true";
    const {auth}=await import("@/lib/auth");const {db}=await import("@/lib/db/client");const schema=await import("@/lib/db/schema");const store=await import("./store");
    const {createHarmMesaFixture,readHarmFixtureRun,stageHarmFixtureCase}=await import("../../../scripts/harm-qa-fixture");
    const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
    const gm=await user("GM Harm QA"),player=await user("Cleric Harm QA");const f=await createHarmMesaFixture(gm.id,player.id);
    const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,f.characterId));
    const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,f.campaignId,f.sessionId);
    const combat=async()=>(await readHarmFixtureRun(f)).data.combat;
    type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
    const envelope=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    const send=(uid:string,e:Awaited<ReturnType<typeof envelope>>)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,e);
    const cmd=async(uid:string,c:Command)=>send(uid,await envelope(c));
    await cmd(gm.id,{type:"scene_set_map",mapRef:f.mapRef});await cmd(gm.id,{type:"scene_move_hero",heroId:f.heroId,position:{x:4,y:4}});
    await cmd(gm.id,{type:"start_encounter",revisionId:f.revisionId,seed:430,fromCurrentScene:true});
    for(const r of (await combat()).interactiveRolls?.pending??[]){await cmd(r.actorId===f.heroId?player.id:gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});}
    const spent:string[]=[];
    for(const [idx,c] of [{hp:17,temp:false,pass:false,domain:false},{hp:200,temp:false,pass:true,domain:true},{hp:17,temp:true,pass:false,domain:false}].entries()){
      if(idx>0){
        for(let i=0;i<3;i++){const st=await combat(),id=st.initiative[st.turnIndex]?.id;if(!id)throw Error("No current actor");if(id===f.heroId&&!st.combatants.find(x=>x.id===id)?.usedStandard)break;
          await cmd(id===f.heroId?player.id:gm.id,{type:"combat_action",action:{type:"end-turn",actorId:id}});}
      }
      const setup=await stageHarmFixtureCase(f,{...c,initialTurn:idx===0});
      const before=await combat();const cast=await envelope({type:"combat_action",action:setup.cast});
      await expect(send(gm.id,cast)).rejects.toThrow(); // GM cannot take over owner's turn
      const receipt=await send(player.id,cast);expect(await send(player.id,cast)).toEqual(receipt);
      spent.push(setup.entryId);
      const during=await combat(),req=during.interactiveRolls?.pending.find(r=>r.actorId===f.targetId&&r.kind==="save"&&r.saveType==="will");
      expect(req).toBeDefined();if(!req)throw Error("Missing real pending Will");
      expect(req.authorizedController).toBe("gm");
      expect(req.continuation).toMatchObject({kind:"spell-damage-save",baseDamage:130,cl:13,minHpFloor:1,spellId:"harm"});
      expect(during.combatants.find(a=>a.id===f.heroId)?.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId).sort()).toEqual([...spent].sort());
      expect(during.combatants.find(a=>a.id===f.targetId)?.hp).toBe(c.hp);
      const roll=await envelope({type:"combat_action",action:{type:"resolve-roll",actorId:f.targetId,rollRequestId:req.id}});
      await expect(send(player.id,roll)).rejects.toThrow();
      const rolled=await send(gm.id,roll);expect(await send(gm.id,roll)).toEqual(rolled);
      const after=await combat(),victim=after.combatants.find(a=>a.id===f.targetId)!;
      expect(victim.hp).toBe(c.hp-Math.max(0,setup.dealt-(c.temp?20:0)));expect(victim.tempHp??0).toBe(0);
      if(c.temp)expect(victim.tempHpSources).toEqual([]);
      const events=after.log.slice(before.log.length);expect(events.find(e=>e.type==="save"&&e.rollRequestId===req.id)?.check?.status).toBe(c.pass?"success":"fail");
      expect(events.find(e=>e.type==="damage"&&e.targetId===f.targetId)).toMatchObject({dealt:setup.dealt});
      const view=await snap(player.id);if(view.viewerRole!=="player")throw Error("Player view missing");
      expect(view.encounter?.combat.interactiveRolls?.pending.some(r=>r.id===req.id)).toBeFalsy();
      const [hero]=await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,f.heroId));expect(hero?.vitals.spentPreparedEntryIds?.slice().sort()).toEqual([...spent].sort());
    }
    expect(await db.select().from(schema.character).where(eq(schema.character.id,f.characterId))).toEqual(globalBefore);
  },120_000);
});
