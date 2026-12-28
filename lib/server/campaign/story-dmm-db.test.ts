import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { listHeroOutOfCombatOptions } from "@/lib/campaign/out-of-combat";
import { getLegalActions, currentActor } from "@/lib/rules/combat/engine";
import { isValidCampaignHero } from "@/lib/campaign/party";
import type { CharacterBuild } from "@/lib/rules/types";
import { onlineInput } from "./input";

// Never open production or a developer DB; use only this named temporary DB.
const url=process.env.STORY_DMM_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Story Coop DMM — disposable PostgreSQL",()=>{
  test("2 accounts: preparation + actual combat, exact costs, 24h, persisted replay/CAS, ACL, global sheet unchanged",async()=>{
    const parsed=new URL(url!);
    if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_dmm_qa") throw new Error("Only dvinte_story_dmm_qa loopback disposable database is allowed");
    process.env.DATABASE_URL=url!;
    const {db}=await import("@/lib/db/client");
    const schema=await import("@/lib/db/schema");
    const store=await import("./store");
    const rules=await import("./rules");
    const a=randomUUID(),b=randomUUID();
    await db.insert(schema.user).values([a,b].map(id=>({id,name:"Story DMM QA",email:id+"@example.invalid"})));
    const fighter:CharacterBuild={...generateCharacter({level:13,classId:"fighter",seed:1301}),id:randomUUID(),ownerId:a,name:"Gunther QA"};
    const base=generateCharacter({level:13,classId:"cleric",seed:1302});
    const required=["extend-spell","persistent-spell","divine-metamagic","extra-turning"];
    const ramza:CharacterBuild={...base,id:randomUUID(),ownerId:b,name:"Ramza QA",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],
      // Maximum legal Concentration ranks at level 13; defensive casting is not an automatic failure on a natural 1.
      skillRanks:{concentration:16},bag:["nightstick"],feats:[...required,...base.feats.filter(f=>!required.includes(f))].slice(0,base.feats.length),divineMetamagicFeatId:"persistent-spell",
      spells:["divine-favor","bless","shield-of-faith"],grimoire:{preparedSpells:{"1":["divine-favor","bless","shield-of-faith"]},revision:1}};
    expect(isValidCampaignHero(ramza)).toBe(true);
    await db.insert(schema.character).values([fighter,ramza].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
    const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,ramza.id));
    async function campaign(label:string) {
      const id=await store.createCampaign(a,randomUUID(),{characterId:fighter.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:label,alias:"Gunther"});
      type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
      const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===id)!;
      const envelope=async(uid:string,command:Cmd)=>{
        const current=await row(uid);
        return {campaignId:id,sessionId:current.sessionId,expectedRevision:current.revision,key:randomUUID(),command};
      };
      const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await envelope(uid,command));
      const read=async()=>{
        const current=(await db.select().from(schema.campaign).where(eq(schema.campaign.id,id)))[0]!;
        const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,id));
        return rules.restore(current.snapshot,current.revision,members);
      };
      await exec(a,{type:"invite",userId:b});
      const inv=await row(b);
      await store.executeCampaign(b,{campaignId:id,sessionId:null,expectedRevision:inv.revision,key:randomUUID(),command:{type:"accept",inviteId:inv.inviteId!,characterId:ramza.id}});
      await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a,b]});
      await exec(a,{type:"advance"});await exec(a,{type:"advance"});
      return {id,row,envelope,exec,read};
    }
    const prep=await campaign("DMM Story Prep QA");
    const start=await prep.read();const hero=start.party.find(h=>h.ownerId===b)!;
    const choice=listHeroOutOfCombatOptions(start,hero.id)!.spells.find(s=>s.spellId==="divine-favor"&&s.metamagic)!;
    expect(choice.metamagic).toEqual({featId:"persistent-spell",paidWithDmm:true});
    const prepCmd={type:"prepare-action",action:{kind:"cast",actorId:hero.id,targetId:hero.id,spellId:choice.spellId,preparedEntryId:choice.preparedEntryId,metamagic:choice.metamagic}} as const;
    await expect(prep.exec(a,prepCmd)).rejects.toMatchObject({code:"denied"});
    const request=await prep.envelope(b,prepCmd);
    expect(onlineInput.safeParse({key:request.key,sessionId:request.sessionId,expectedRevision:request.expectedRevision,command:prepCmd}).success).toBe(true);
    const receipt=await store.executeCampaign(b,request);
    expect(await store.executeCampaign(b,request)).toEqual(receipt);
    await expect(store.executeCampaign(b,{...request,key:randomUUID()})).rejects.toMatchObject({code:"conflict"});
    await expect(prep.exec(b,prepCmd)).rejects.toThrow();
    const after=await prep.read();
    expect(after.partyVitals![hero.id]).toMatchObject({dailyClassResources:{turnUndeadSpent:7},spentPreparedEntryIds:expect.arrayContaining([choice.preparedEntryId]),
      activeEffects:expect.arrayContaining([expect.objectContaining({effectSpecId:"spell:divine-favor",durationKind:"hours-24",remainingSeconds:86400,metamagic:{featId:"persistent-spell",paidWithDmm:true,turnUndeadSpent:7}})])});
    expect(after.journeyClock?.elapsedSeconds).toBe((start.journeyClock?.elapsedSeconds??0)+6);
    const ownerRead=await store.readCampaign(b,prep.id);
    expect(ownerRead.progress.partyVitals?.[hero.id]?.dailyClassResources?.turnUndeadSpent).toBe(7);
    await prep.exec(a,{type:"start"});
    const entering=(await prep.read()).activeCombat!.combatants.find(c=>c.id===hero.id)!;
    expect(entering.turnUndeadSpent).toBe(7);
    expect(entering.preparedEntries?.find(e=>e.entryId===choice.preparedEntryId)?.spent).toBe(true);
    expect(entering.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")?.durationKind).toBe("hours-24");

    // Separate Story save, same two accounts and global source. No pool reset in
    // a live battle: this is an independently initialized isolated adventure.
    const fight=await campaign("DMM Story Combat QA");
    const fightStart=await fight.read();const caster=fightStart.party.find(h=>h.ownerId===b)!;
    await fight.exec(a,{type:"start"});
    // Real interactive initiative and prior player turns through the store.
    let active=(await fight.read()).activeCombat!;
    for(let i=0;i<30;i++){
      const pending=active.interactiveRolls?.pending??[];
      if(pending.length){
        const req=pending[0]!;
        if(req.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11_000,req.availableAtMs-Date.now()+30)));
        await fight.exec(req.authorizedOwnerUserId??a,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
      }else{
        const cur=currentActor(active);
        if(cur.id===caster.id)break;
        if(cur.ownerId!==a)throw new Error("Fixture expected Gunther turn before Ramza");
        await fight.exec(a,{type:"act",action:{type:"end-turn",actorId:cur.id}});
      }
      active=(await fight.read()).activeCombat!;
    }
    expect(currentActor(active).id).toBe(caster.id);
    const unit=active.combatants.find(c=>c.id===caster.id)!;
    const initialPool=unit.turnUndeadRemaining!;
    const entry=unit.preparedEntries?.find(e=>e.spellId==="divine-favor"&&!e.spent);
    if(!entry)throw new Error("Prepared Favor Divino expected");
    const legal=getLegalActions(active,caster.id).find(x=>x.type==="cast"&&x.spellId==="divine-favor")!;
    expect(legal).toBeTruthy();
    const combatCmd={type:"act",action:{...legal,preparedEntryId:entry.entryId,metamagic:{featId:"persistent-spell",paidWithDmm:true}}} as const;
    await expect(fight.exec(a,combatCmd)).rejects.toMatchObject({code:"denied"});
    const combatRequest=await fight.envelope(b,combatCmd);
    expect(onlineInput.safeParse({key:combatRequest.key,sessionId:combatRequest.sessionId,expectedRevision:combatRequest.expectedRevision,command:combatCmd}).success).toBe(true);
    const castReceipt=await store.executeCampaign(b,combatRequest);
    expect(await store.executeCampaign(b,combatRequest)).toEqual(castReceipt);
    // Initiative depends on this synthetic party's IDs. If a wolf reached Ramza
    // first, the legal defensive cast opens a real human Concentration check.
    // No resource may be spent while it is pending; resolve the owner's request
    // through the same persisted command path rather than assuming synchronous completion.
    let resolvedCombat=(await fight.read()).activeCombat!;
    const concentration=resolvedCombat.interactiveRolls?.pending.find(req=>req.kind==="concentration"&&req.actorId===caster.id&&req.status==="pending");
    if(concentration){
      const pendingCaster=resolvedCombat.combatants.find(c=>c.id===caster.id)!;
      expect(pendingCaster.turnUndeadSpent??0).toBe(0);
      expect(pendingCaster.turnUndeadRemaining).toBe(initialPool);
      expect(pendingCaster.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(false);
      expect(concentration.bonus+1).toBeGreaterThanOrEqual(concentration.dc!);
      if(concentration.availableAtMs>Date.now())await new Promise(r=>setTimeout(r,Math.min(11_000,concentration.availableAtMs-Date.now()+30)));
      const resolveReq=await fight.envelope(b,{type:"act",action:{type:"resolve-roll",actorId:caster.id,rollRequestId:concentration.id}});
      const resolveReceipt=await store.executeCampaign(b,resolveReq);
      expect(await store.executeCampaign(b,resolveReq)).toEqual(resolveReceipt);
      resolvedCombat=(await fight.read()).activeCombat!;
      expect(resolvedCombat.interactiveRolls?.recentResolved.find(req=>req.id===concentration.id)?.result?.passed).toBe(true);
    }
    const reloaded=resolvedCombat.combatants.find(c=>c.id===caster.id)!;
    expect(reloaded.turnUndeadSpent).toBe(7);
    expect(reloaded.turnUndeadRemaining).toBe(initialPool-7);
    expect(reloaded.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
    expect(reloaded.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")).toMatchObject({durationKind:"hours-24",durationRounds:14400});
    await expect(fight.exec(b,combatCmd)).rejects.toThrow();
    expect(await db.select().from(schema.character).where(eq(schema.character.id,ramza.id))).toEqual(globalBefore);
  },120000);
});
