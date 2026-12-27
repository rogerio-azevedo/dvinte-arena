import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild, CombatAction } from "@/lib/rules/types";

const QA_DB = process.env.P7_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("P7 — Mesa real em PostgreSQL descartável", () => {
  test("quatro magias, isolamento, débito exato, CAS, condição e projeção RM", async () => {
    const url = new URL(QA_DB!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/dvinte_p7_qa") throw new Error("Use exclusivamente dvinte_p7_qa local descartável.");
    process.env.DATABASE_URL = QA_DB!;
    process.env.BETTER_AUTH_SECRET = "p7-synthetic-disposable-local-only-secret";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const store = await import("./store");
    const user = async (name: string) => (await auth.api.signUpEmail({ body: { name, email: randomUUID()+"@example.invalid", password: randomUUID()+"QA!" } })).user;
    const gm = await user("GM P7 QA"), p = await user("Druida QA"), q = await user("Mago QA");
    function build(ownerId: string, classId: "druid"|"wizard", preparedSpells: Record<string,string[]>): CharacterBuild {
      return {...generateCharacter({classId,level:16,seed:802,raceId:"human"}),id:randomUUID(),ownerId,name:classId+" P7 QA",
        baseScores:{str:14,dex:14,con:14,int:24,wis:24,cha:12},spells:[],feats:["extend-spell"],
        grimoire:{revision:1,preparedSpells}};
    }
    const druid=build(p.id,"druid",{"druid:2":["hold-animal","hold-animal"]}),wizard=build(q.id,"wizard",{"wizard:2":["hideous-laughter"],"wizard:5":["waves-of-fatigue"],"wizard:7":["waves-of-exhaustion"]});
    await db.insert(schema.character).values([druid,wizard].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const globalBefore = await db.select().from(schema.character).where(eq(schema.character.id,wizard.id));
    const camp=await store.createGmCampaign(gm.id,{title:"QA P7",description:"Local descartável",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"individual",enforceIlluminationConcealment:true}});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
    const d=(await store.acceptGmInvite(p.id,"Druida",invite.token,{alias:"Druida",characterId:druid.id})).heroId!;
    const w=(await store.acceptGmInvite(q.id,"Mago",invite.token,{alias:"Mago",characterId:wizard.id})).heroId!;
    const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA P7",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:16,height:12},aiDifficulty:"adventurer",partySpawns:[{x:3,y:4},{x:3,y:5}],units:[
      {unitId:"qa-wolf",label:"Animal QA",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:5,y:4},control:"manual"},
      {unitId:"qa-orc",label:"Orc QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:6,y:5},control:"manual"},
      {unitId:"qa-hidden",label:"Oculto QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:7,y:5},control:"manual"},
    ]});
    const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
    const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
    const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,camp.id,session.sessionId);
    const cmd=async(uid:string,command:Parameters<typeof store.executeGmSessionCommand>[3]["command"])=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    await cmd(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:16,height:12}});
    await cmd(gm.id,{type:"scene_move_hero",heroId:d,position:{x:3,y:4}});
    await cmd(gm.id,{type:"scene_move_hero",heroId:w,position:{x:3,y:5}});
    await cmd(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:701});
    for(const roll of (await snap()).encounter!.combat.interactiveRolls?.pending??[]) await cmd(roll.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:roll.actorId,rollRequestId:roll.id}});
    const fixTurn=async(actorId:string)=>{
      const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0]!;
      const data=structuredClone(row.data);
      data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===actorId);
      const actor=data.combat.combatants.find(c=>c.id===actorId)!;
      actor.usedStandard=actor.usedMove=actor.usedFullRound=false;
      const wolf=data.combat.combatants.find(c=>c.id==="qa-wolf")!;
      const orc=data.combat.combatants.find(c=>c.id==="qa-orc")!;
      wolf.saves.will=orc.saves.will=-30;
      wolf.creatureType="Animal"; orc.creatureType="Humanoid";
      const hidden=data.combat.combatants.find(c=>c.id==="qa-hidden")!;
      hidden.spellResistance=100;
      hidden.activeEffects=[{id:"qa-invis",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[],durationRounds:100,remainingRounds:100}];
      if(data.vision){data.vision.enabled=true;data.vision.mode="individual";}
      await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
    };
    async function cast(uid:string,actorId:string,spellId:string,targetId:string) {
      await fixTurn(actorId);
      const prep=(await snap()).encounter!.combat.combatants.find(c=>c.id===actorId)!.preparedEntries!.filter(e=>e.spellId===spellId&&!e.spent).at(-1)!;
      const action:CombatAction={type:"cast",actorId,targetId,spellId,preparedEntryId:prep.entryId};
      const envelope={expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command:{type:"combat_action" as const,action}};
      const result=await store.executeGmSessionCommand(uid,camp.id,session.sessionId,envelope);
      expect(await store.executeGmSessionCommand(uid,camp.id,session.sessionId,envelope)).toEqual(result);
      const state=(await snap()).encounter!.combat;
      expect(state.combatants.find(c=>c.id===actorId)!.preparedEntries!.filter(e=>e.spellId===spellId&&e.spent).map(e=>e.entryId)).toEqual([prep.entryId]);
      return state;
    }
    const hold=await cast(p.id,d,"hold-animal","qa-wolf");
    expect(hold.combatants.find(c=>c.id==="qa-wolf")!.activeEffects?.some(e=>e.effectSpecId==="spell:hold-animal")).toBe(true);
    const laughter=await cast(q.id,w,"hideous-laughter","qa-orc");
    expect(laughter.combatants.find(c=>c.id==="qa-orc")!.conditions).toContain("laughing");
    const fatigue=await cast(q.id,w,"waves-of-fatigue","qa-orc");
    expect(fatigue.combatants.find(c=>c.id==="qa-orc")!.conditions).toContain("fatigued");
    const exhausted=await cast(q.id,w,"waves-of-exhaustion","qa-orc");
    expect(exhausted.combatants.find(c=>c.id==="qa-orc")!.conditions).toContain("exhausted");
    expect(exhausted.combatants.find(c=>c.id==="qa-orc")!.conditions).not.toContain("fatigued");
    expect(exhausted.interactiveRolls?.pending.some(r=>r.kind==="spell-resistance")).toBe(false);
    expect(JSON.stringify((await snap(q.id)).encounter)).not.toContain("qa-hidden");
    expect(await db.select().from(schema.character).where(eq(schema.character.id,wizard.id))).toEqual(globalBefore);
  }, 60000);
});
