import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild, CombatAction } from "@/lib/rules/types";

const QA_DB = process.env.DMM_MASS_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Metamagia Divina em Massa — Mesa real em PostgreSQL descartável", () => {
  test("seleção explícita, RM, DMM C3, sete expulsões, CAS e isolamento", async () => {
    const url = new URL(QA_DB!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/dvinte_dmm_mass_qa") throw new Error("Use exclusivamente dvinte_dmm_mass_qa local descartável.");
    process.env.DATABASE_URL = QA_DB!;
    process.env.BETTER_AUTH_SECRET = "p7-synthetic-disposable-local-only-secret";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const store = await import("./store");
    const user = async (name: string) => (await auth.api.signUpEmail({ body: { name, email: randomUUID()+"@example.invalid", password: randomUUID()+"QA!" } })).user;
    const gm = await user("GM Mass Vigor QA"), p = await user("Druida QA"), q = await user("Mago QA");
    function build(ownerId: string, classId: "cleric"|"druid", preparedSpells: Record<string,string[]>): CharacterBuild {
      return {...generateCharacter({classId,level:16,seed:802,raceId:"human"}),id:randomUUID(),ownerId,name:classId+" P7 QA",
        baseScores:{str:14,dex:14,con:14,int:24,wis:24,cha:12},spells:[],feats:["extend-spell","persistent-spell","divine-metamagic"],divineMetamagicFeatId:"persistent-spell",
        grimoire:{revision:1,preparedSpells}};
    }
    const druid=build(p.id,"cleric",{"cleric:3":["vigor-mass-lesser","vigor-mass-lesser"]}),wizard=build(q.id,"druid",{});
    await db.insert(schema.character).values([druid,wizard].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const globalBefore = await db.select().from(schema.character).where(eq(schema.character.id,druid.id));
    const camp=await store.createGmCampaign(gm.id,{title:"QA Mass Vigor",description:"Local descartável",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"individual",enforceIlluminationConcealment:true}});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
    const d=(await store.acceptGmInvite(p.id,"Druida",invite.token,{alias:"Druida",characterId:druid.id})).heroId!;
    const w=(await store.acceptGmInvite(q.id,"Mago",invite.token,{alias:"Mago",characterId:wizard.id})).heroId!;
    const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Mass Vigor",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:16,height:12},aiDifficulty:"adventurer",partySpawns:[{x:3,y:4},{x:3,y:5}],units:[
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

    // Synthetic fixture: set real turn, non-default HP and target SR. Never touch
    // another database; subsequent commands use the production store contract.
    const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0]!;
    const data=structuredClone(row.data);
    data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===d);
    const caster=data.combat.combatants.find(c=>c.id===d)!;
    const target=data.combat.combatants.find(c=>c.id===w)!;
    caster.hp=Math.max(1,caster.maxHp-20);
    target.hp=Math.max(1,target.maxHp-20);
    target.spellResistance=1;
    caster.usedStandard=caster.usedMove=caster.usedFullRound=false;
    caster.turnUndeadRemaining=9;caster.turnUndeadMax=9;caster.turnUndeadSpent=0;caster.divineMetamagicFeatId="persistent-spell";
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
    const prep=caster.preparedEntries!.filter(e=>e.spellId==="vigor-mass-lesser"&&!e.spent).at(-1)!;
    expect(prep.circle).toBe(3);
    const action:CombatAction={type:"cast",actorId:d,targetId:d,targetIds:[d,w],spellId:"vigor-mass-lesser",preparedEntryId:prep.entryId,metamagic:{featId:"persistent-spell",paidWithDmm:true}};
    const envelope={expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command:{type:"combat_action" as const,action}};
    await expect(store.executeGmSessionCommand(q.id,camp.id,session.sessionId,envelope)).rejects.toThrow();
    const result=await store.executeGmSessionCommand(p.id,camp.id,session.sessionId,envelope);
    expect(await store.executeGmSessionCommand(p.id,camp.id,session.sessionId,envelope)).toEqual(result);
    const pending=(await snap()).encounter!.combat;
    expect(pending.combatants.find(c=>c.id===d)!.turnUndeadRemaining).toBe(2);
    expect(pending.combatants.find(c=>c.id===d)!.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([prep.entryId]);
    expect(pending.combatants.find(c=>c.id===d)!.activeEffects?.some(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toBeFalsy();
    const rm=pending.interactiveRolls?.pending.find(r=>r.kind==="spell-resistance");
    if(!rm) throw new Error("RM pendente esperada na fixture");
    expect(rm.authorizedOwnerUserId).toBe(p.id);
    await cmd(p.id,{type:"combat_action",action:{type:"resolve-roll",actorId:d,rollRequestId:rm.id}});
    const finished=(await snap()).encounter!.combat;
    for(const id of [d,w]){
      const target=finished.combatants.find(c=>c.id===id)!;
      expect(target.activeEffects!.find(e=>e.effectSpecId==="spell:vigor-mass-lesser")).toMatchObject({fastHealing:1,durationRounds:14400,casterLevel:16,isPersistentSpell:true});
      expect(target.hp).toBeGreaterThan(0);
      expect(target.hp).toBeLessThan(target.maxHp);
    }
    expect(finished.combatants.find(c=>c.id===d)!.turnUndeadRemaining).toBe(2);
    expect(finished.combatants.find(c=>c.id===d)!.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([prep.entryId]);
    expect(await db.select().from(schema.character).where(eq(schema.character.id,druid.id))).toEqual(globalBefore);
  },60000);
});
