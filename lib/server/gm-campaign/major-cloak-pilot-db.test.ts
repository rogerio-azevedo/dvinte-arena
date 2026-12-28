import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { generateCharacter } from "@/lib/game/generate-character";
import { equipItemByInstance } from "@/lib/game/inventory";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyAction, getLegalActions } from "@/lib/rules/combat/engine";

const QA_DB = process.env.MESA_CLOAK_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Manto Mesa — piloto explícito PG descartável",()=>{
  test("GM opt-in, proprietário, replay, descanso/novo encontro e sessão não reconstituem saldo",async()=>{
    const url=new URL(QA_DB!);
    if(url.hostname!=="127.0.0.1"||url.pathname!=="/dvinte_mesa_cloak_qa")
      throw Error("Exclusivamente banco descartável local dvinte_mesa_cloak_qa");
    process.env.DATABASE_URL=QA_DB!;
    process.env.BETTER_AUTH_SECRET="qa-mesa-cloak-disposable-synthetic-local-secret";
    process.env.GM_CAMPAIGN_ENABLED="true";
    process.env.GM_MAJOR_CLOAK_PILOT_ENABLED="false";
    const {db}=await import("@/lib/db/client");
    const schema=await import("@/lib/db/schema");
    const {auth}=await import("@/lib/auth");
    const store=await import("./store");
    const {createMesaMajorCloakContext}=await import("./major-cloak-pilot");
    try{
      const user=async(name:string)=>(await auth.api.signUpEmail({body:{name,email:randomUUID()+"@example.invalid",password:randomUUID()+"QA!"}})).user;
      const gm=await user("GM Manto QA"),p=await user("Ramza Manto QA"),q=await user("Aliado Manto QA");
      const base={...generateCharacter({classId:"cleric",level:13,seed:4404}),id:randomUUID(),name:"Ramza Manto QA",ownerId:p.id,goldCp:15_000_000};
      const purchase=applyEconomyCommand(base,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
      if(!purchase.ok||!purchase.ledgerEntry?.instanceId)throw Error("Manto QA ausente.");
      const equipped=equipItemByInstance(purchase.build,{instanceId:purchase.ledgerEntry.instanceId,slot:"shoulders"});
      if(!equipped.ok)throw Error(equipped.error);
      const cleric=equipped.build;
      const ally={...generateCharacter({classId:"fighter",level:13,seed:4405}),id:randomUUID(),ownerId:q.id,name:"Aliado QA"};
      await db.insert(schema.character).values([cleric,ally].map(b=>({
        id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b,
      })));
      const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,cleric.id));
      const camp=await store.createGmCampaign(gm.id,{title:"QA Manto Mesa",description:"Descartável",alias:"GM",
        settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",rollTimerMode:"narrative-no-deadline"}});
      await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
      const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
      const hero=(await store.acceptGmInvite(p.id,"Ramza",invite.token,{alias:"Ramza",characterId:cleric.id})).heroId!;
      const other=(await store.acceptGmInvite(q.id,"Aliado",invite.token,{alias:"Aliado",characterId:ally.id})).heroId!;
      const mapRef={kind:"blank" as const,mode:"grid" as const,width:14,height:12};
      const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Manto",objective:"Teste",
        publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",
        partySpawns:[{x:4,y:4},{x:4,y:6}],units:[{unitId:"orc-qa",label:"Orc QA",source:{kind:"srd",templateId:"orc"},
          team:"monsters",position:{x:8,y:4},control:"manual"}]});
      const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
      const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
      let sid=session.sessionId;
      const snap=(id=gm.id)=>store.readGmSessionSnapshot(id,camp.id,sid);
      type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
      const envelope=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
      const send=async(uid:string,e:Awaited<ReturnType<typeof envelope>>)=>store.executeGmSessionCommand(uid,camp.id,sid,e);
      const cmd=async(uid:string,c:Command)=>send(uid,await envelope(c));
      const row=async()=>{
        const [r]=await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.sessionId,sid),
          eq(schema.gmEncounterRun.status,"active")));
        if(!r)throw Error("Run ausente");
        return r;
      };
      const start={type:"start_encounter" as const,revisionId:published.revisionId,seed:430,majorCloakPilot:true};
      expect((await snap()).viewerRole).toBe("gm");
      await expect(cmd(gm.id,start)).rejects.toThrow(/indisponível/);
      process.env.GM_MAJOR_CLOAK_PILOT_ENABLED="true";
      await expect(cmd(p.id,start)).rejects.toThrow();
      await cmd(gm.id,start);
      const first=await row();
      const context=first.data.combat.roundItemContext!;
      expect(context.encounterId).toBe(first.id);
      const instance=Object.keys(context.ledgers)[0]!;
      expect(context.ledgers[instance]!.chargedRoundIds).toEqual([]);
      expect(()=>createMesaMajorCloakContext({campaignId:camp.id,runId:"concurrent-run",combat:first.data.combat,priorRuns:[first]})).toThrow(/ativo/);
      for(const r of first.data.combat.interactiveRolls?.pending??[]){
        await cmd(r.actorId===hero?p.id:r.actorId===other?q.id:gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
      }
      const ready=await row();
      const state=ready.data.combat;
      state.turnIndex=state.initiative.findIndex(i=>i.id===hero);
      // Fixture positions and initiative only; no item receipts or resources altered.
      await db.update(schema.gmEncounterRun).set({data:ready.data}).where(eq(schema.gmEncounterRun.id,ready.id));
      const legal=getLegalActions(state,hero).find(a=>a.type==="major-cloak-command")!;
      expect(legal).toBeDefined();
      const action={...legal,roundItemEncounterId:ready.id};
      expect(()=>applyAction(state,action)).toThrow(/autorização direta/);
      const activate=await envelope({type:"combat_action",action});
      await expect(send(gm.id,activate)).rejects.toThrow();
      await expect(send(q.id,activate)).rejects.toThrow();
      const receipt=await send(p.id,activate);
      expect(await send(p.id,activate)).toEqual(receipt);
      const activated=await row();
      expect(activated.data.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(1);
      const owned=await snap(p.id),peer=await snap(q.id);
      expect(owned.encounter?.combat.roundItemContext?.ledgers[instance]?.active).toBe(true);
      expect(peer.encounter?.combat.roundItemContext).toBeUndefined();
      expect(JSON.stringify(peer.events)).not.toContain("restam 14 rodadas");
      expect(JSON.stringify(peer.encounter?.combat.log)).not.toContain("restam 14 rodadas");

      await cmd(gm.id,{type:"finish_encounter",outcome:"party_won",returnToScene:true});
      await cmd(gm.id,{type:"rest_party",fullHeal:false,clearConditions:false});
      await cmd(gm.id,start);
      const second=await row();
      expect(second.data.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(1);
      expect(second.data.combat.roundItemContext!.ledgers[instance]!.active).toBe(false);
      expect(second.id).not.toBe(first.id);
      for(const r of second.data.combat.interactiveRolls?.pending??[]){
        await cmd(r.actorId===hero?p.id:r.actorId===other?q.id:gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
      }
      const secondReady=await row();
      secondReady.data.combat.turnIndex=secondReady.data.combat.initiative.findIndex(i=>i.id===hero);
      await db.update(schema.gmEncounterRun).set({data:secondReady.data}).where(eq(schema.gmEncounterRun.id,secondReady.id));
      await expect(cmd(p.id,{type:"combat_action",action})).rejects.toThrow(/próprio dono/);
      expect((await row()).data.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(1);
      const secondAction=getLegalActions(secondReady.data.combat,hero).find(a=>a.type==="major-cloak-command")!;
      await cmd(p.id,{type:"combat_action",action:{...secondAction,roundItemEncounterId:second.id}});
      expect((await row()).data.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(2);
      await cmd(gm.id,{type:"finish_encounter",outcome:"party_won",returnToScene:true});
      await cmd(gm.id,{type:"close_session"});
      sid=(await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"})).sessionId;
      await cmd(gm.id,start);
      const third=await row();
      expect(third.data.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(2);
      expect(third.data.combat.roundItemContext!.dayId).toBe(context.dayId);
      expect(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id))).toEqual(globalBefore);
    }finally{await db.$client.end();}
  },90000);
});
