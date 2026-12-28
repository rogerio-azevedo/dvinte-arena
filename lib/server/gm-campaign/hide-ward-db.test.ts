import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { getLegalActions } from "@/lib/rules/combat/engine";
import { HIDE_WARD_EFFECT, hideWardBlocksObserver } from "@/lib/rules/spells/hide-from-undead/runtime";
import type { CharacterBuild } from "@/lib/rules/types";

const QA_DB=process.env.HIDE_WARD_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Hide from Undead — disposable Mesa host",()=>{
  test("explicit pilot only, exact self prep, owner ACL/private observer, replay and attack break",async()=>{
    const url=new URL(QA_DB!);
    if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_hide_ward_qa")throw Error("Exclusivamente banco PG local descartável dvinte_hide_ward_qa.");
    process.env.DATABASE_URL=QA_DB!;
    process.env.BETTER_AUTH_SECRET="hide-ward-qa-disposable-synthetic-local-secret";
    process.env.GM_CAMPAIGN_ENABLED="true";
    const priorFlag=process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS;
    delete process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS;
    try{
      const {db}=await import("@/lib/db/client");
      const schema=await import("@/lib/db/schema");
      const {auth}=await import("@/lib/auth");
      const store=await import("./store");
      const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
      const gm=await user("GM Ward QA"),p=await user("Cleric Ward QA"),q=await user("Other Ward QA");
      const cleric:CharacterBuild={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),
        id:randomUUID(),ownerId:p.id,name:"QA Cleric Ward",baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},
        bag:["holy-symbol-wooden"],grimoire:{preparedSpells:{"cleric:1":["hide-from-undead","hide-from-undead","cure-light-wounds"]},domainPreparedSpells:{},revision:1}};
      const other={...generateCharacter({classId:"fighter",level:13,seed:803,raceId:"human"}),id:randomUUID(),ownerId:q.id,name:"QA Other Ward"};
      await db.insert(schema.character).values([cleric,other].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
      const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,cleric.id));
      const camp=await store.createGmCampaign(gm.id,{title:"QA Ward",description:"Synthetic disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"individual"}});
      await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
      const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
      const w=(await store.acceptGmInvite(p.id,"Cleric",invite.token,{alias:"Cleric",characterId:cleric.id})).heroId!;
      const f=(await store.acceptGmInvite(q.id,"Other",invite.token,{alias:"Other",characterId:other.id})).heroId!;
      const units=[{unitId:"qa-ward-skeleton",label:"QA Skeleton",source:{kind:"srd" as const,templateId:"human-warrior-skeleton"},team:"monsters" as const,position:{x:7,y:4},control:"manual" as const},
        {unitId:"qa-ward-ghoul",label:"QA Ghoul",source:{kind:"srd" as const,templateId:"ghoul"},team:"monsters" as const,position:{x:9,y:4},control:"manual" as const},
        {unitId:"qa-ward-living",label:"QA Living",source:{kind:"srd" as const,templateId:"orc"},team:"monsters" as const,position:{x:11,y:6},control:"manual" as const}];
      const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Ward",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:16,height:12},aiDifficulty:"adventurer",partySpawns:[{x:2,y:4},{x:2,y:6}],units});
      const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
      const sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
      const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,camp.id,sess.sessionId);
      const playerView=async(uid:string)=>{
        const view=await snap(uid);
        if(view.viewerRole!=="player")throw Error("Expected player snapshot in synthetic QA");
        return view;
      };
      type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
      const envelope=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
      const send=(uid:string,e:Awaited<ReturnType<typeof envelope>>)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,e);
      const cmd=async(uid:string,c:Command)=>send(uid,await envelope(c));
      const row=async()=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0]!;
      const combat=async()=>(await row()).data.combat;
      const actor=async()=>(await combat()).combatants.find(c=>c.id===w)!;
      const owners=new Map<string,string>([[w,p.id],[f,q.id],...units.map(u=>[u.unitId,gm.id] as [string,string])]);
      await cmd(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:16,height:12}});
      await cmd(gm.id,{type:"scene_move_hero",heroId:w,position:{x:2,y:4}});
      await cmd(gm.id,{type:"scene_move_hero",heroId:f,position:{x:2,y:6}});
      await cmd(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:802});
      for(const r of (await combat()).interactiveRolls?.pending??[]){
        const uid=owners.get(r.actorId);if(!uid)throw Error("Unmapped synthetic actor");
        await cmd(uid,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
      }
      // Stage only the synthetic initiative turn and exact distinct positions.
      const before=await row(),data=structuredClone(before.data);
      data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===w);
      const a=data.combat.combatants.find(c=>c.id===w)!;a.position={x:2,y:4};
      data.combat.combatants.find(c=>c.id===f)!.position={x:2,y:6};
      expect(a.turnUndeadHasHolySymbol).toBe(true);
      const entries=a.preparedEntries!.filter(e=>e.spellId==="hide-from-undead"&&!e.spent);
      expect(entries).toHaveLength(2);
      await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,before.id));
      const castCommand:Command={type:"hide_from_undead_cast_self",actorId:w,preparedEntryId:entries[1]!.entryId};
      expect((await playerView(p.id)).hideWardPilot).toBeUndefined();
      await expect(cmd(p.id,castCommand)).rejects.toThrow();
      expect((await actor()).preparedEntries!.filter(e=>e.spellId==="hide-from-undead"&&e.spent)).toHaveLength(0);
      // Only disposable campaign ID is temporarily allowed in this test process.
      process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS=camp.id;
      expect((await playerView(p.id)).hideWardPilot?.entries.map(e=>e.preparedEntryId)).toEqual(entries.map(e=>e.entryId));
      expect((await playerView(q.id)).hideWardPilot).toBeUndefined();
      const cast=await envelope(castCommand);
      await expect(send(q.id,cast)).rejects.toThrow();
      await expect(send(gm.id,cast)).rejects.toThrow();
      const receipt=await send(p.id,cast);expect(await send(p.id,cast)).toEqual(receipt);
      const after=await combat(),warded=after.combatants.find(c=>c.id===w)!;
      expect(warded.preparedEntries!.filter(e=>e.spellId==="hide-from-undead"&&e.spent).map(e=>e.entryId)).toEqual([entries[1]!.entryId]);
      expect(warded.usedStandard).toBe(true);
      const ward=warded.activeEffects!.find(e=>e.effectSpecId===HIDE_WARD_EFFECT)!;
      expect(ward.remainingSeconds).toBe(7800);
      expect(hideWardBlocksObserver(after,"qa-ward-skeleton",w)).toBe(true);
      expect(hideWardBlocksObserver(after,"qa-ward-living",w)).toBe(false);
      const will=after.interactiveRolls!.pending.find(r=>r.continuation.kind==="hide-ward-will")!;
      expect(will).toMatchObject({actorId:"qa-ward-ghoul",visibility:"gm-only",blocksTurnProgression:false});
      for(const uid of [p.id,q.id]){
        const view=await playerView(uid);
        expect(JSON.stringify(view)).not.toContain("hideWardPrivate");
        expect(JSON.stringify(view.encounter?.combat.interactiveRolls)).not.toContain(will.id);
        expect(JSON.stringify(view.encounter?.combat.interactiveRolls)).not.toContain("hide-ward-will");
      }
      const roll=await envelope({type:"combat_action",action:{type:"resolve-roll",actorId:will.actorId,rollRequestId:will.id}});
      await expect(send(p.id,roll)).rejects.toThrow();
      await expect(send(q.id,roll)).rejects.toThrow();
      const resolved=await send(gm.id,roll);expect(await send(gm.id,roll)).toEqual(resolved);
      const current=await combat(),currentWard=current.combatants.find(c=>c.id===w)!.activeEffects!.find(e=>e.effectSpecId===HIDE_WARD_EFFECT)!;
      const outcome=currentWard.hideWardPrivate!.ward.observerWill[will.actorId];
      expect(["pass","fail"]).toContain(outcome);
      expect(hideWardBlocksObserver(current,will.actorId,w)).toBe(outcome==="fail");
      expect(current.interactiveRolls!.pending.some(r=>r.id===will.id)).toBe(false);
      expect(current.interactiveRolls!.hideWardPrivateResolved?.filter(r=>r.id===will.id)).toHaveLength(1);
      for(const uid of [p.id,q.id]){
        const view=await playerView(uid);expect(JSON.stringify(view.encounter?.combat.interactiveRolls)).not.toContain(will.id);
      }
      // Independently stage the next synthetic round for a genuine offensive
      // action; no change to the prep ledger, ward, or observer save.
      const row2=await row(),phase=structuredClone(row2.data);
      phase.combat.turnIndex=phase.combat.initiative.findIndex(i=>i.id===w);
      const striker=phase.combat.combatants.find(c=>c.id===w)!;
      striker.usedStandard=false;striker.usedFullRound=false;
      phase.combat.combatants.find(c=>c.id==="qa-ward-living")!.position={x:3,y:4};
      await db.update(schema.gmEncounterRun).set({data:phase}).where(eq(schema.gmEncounterRun.id,row2.id));
      const attack=getLegalActions(await combat(),w).find(a=>a.type==="attack"&&a.targetId==="qa-ward-living");
      expect(attack).toBeDefined();
      await cmd(p.id,{type:"combat_action",action:attack!});
      expect((await actor()).activeEffects?.some(e=>e.effectSpecId===HIDE_WARD_EFFECT)).toBeFalsy();
      expect(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id))).toEqual(globalBefore);
    }finally{
      if(priorFlag===undefined)delete process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS;
      else process.env.DVINTE_HIDE_FROM_UNDEAD_PILOT_CAMPAIGNS=priorFlag;
    }
  },90_000);
});
