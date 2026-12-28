import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { generateCharacter } from "@/lib/game/generate-character";
import { equipItemByInstance } from "@/lib/game/inventory";
import { getAttackSequenceSummary, getLegalActions } from "@/lib/rules/combat/engine";
import type { CharacterBuild, CombatAction } from "@/lib/rules/types";
import { applyEconomyCommand } from "@/lib/server/economy";

const qaDb = process.env.WEAPON_BANE_QA_DATABASE_URL?.trim();
describe.skipIf(!qaDb)("Bane + Velocidade ranged: Mesa GM e PostgreSQL descartável", () => {
  it("controle do dono, três golpes no BAB correto, CAS/retry, reload e fichas globais intactas", async () => {
    const url = new URL(qaDb!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/dvinte_weapon_bane_qa") {
      throw new Error("Use exclusivamente banco local descartável dvinte_weapon_bane_qa.");
    }
    process.env.DATABASE_URL = qaDb!;
    process.env.BETTER_AUTH_SECRET = "weapon-bane-synthetic-disposable-local-only-secret";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const store = await import("./store");
    const user = async (name: string) => (await auth.api.signUpEmail({
      body: { name, email: randomUUID()+"@example.invalid", password: randomUUID()+"QA!" },
    })).user;
    const gm = await user("Mestre Weapon QA"), owner = await user("Clérigo Weapon QA"), ally = await user("Aliado Weapon QA");
    const base:CharacterBuild = {...generateCharacter({classId:"fighter",level:8,seed:801,raceId:"human"}),
      id:randomUUID(),ownerId:owner.id,name:"Clérigo Weapon QA",alignment:"NB",
      baseScores:{str:18,dex:18,con:14,int:10,wis:18,cha:12},levelScores:{dex:2},
      feats:["point-blank-shot","precise-shot"],goldCp:15_000_000};
    const bought = applyEconomyCommand(base,{action:"compose-buy",baseId:"longbow",masterwork:true,enhancement:1,
      specialAbilityIds:["ability-weap-speed","ability-weap-bane"],baneDesignation:{type:"giant"}});
    if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error("Falha na arma sintética.");
    const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});
    if(!equipped.ok)throw new Error(equipped.error);
    const build=equipped.build;
    const other:CharacterBuild={...generateCharacter({classId:"fighter",level:5,seed:802,raceId:"human"}),
      id:randomUUID(),ownerId:ally.id,name:"Aliado Weapon QA"};
    await db.insert(schema.character).values([build,other].map(b=>({id:b.id,ownerId:b.ownerId!,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
    const globals=await db.select().from(schema.character).where(eq(schema.character.id,build.id));
    const campaign=await store.createGmCampaign(gm.id,{title:"Weapon Speed QA",description:"Sintético descartável",alias:"GM",
      settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false}});
    await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
    const heroId=(await store.acceptGmInvite(owner.id,"Clérigo",invite.token,{alias:"Clérigo",characterId:build.id})).heroId!;
    const allyId=(await store.acceptGmInvite(ally.id,"Aliado",invite.token,{alias:"Aliado",characterId:other.id})).heroId!;
    const mapRef={kind:"blank" as const,mode:"grid" as const,width:14,height:10};
    const targetId="weapon-qa-ogre";
    const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"Weapon Speed QA",objective:"QA",publicDescription:"QA",
      mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:3,y:4},{x:3,y:6}],
      units:[{unitId:targetId,label:"Ogro Weapon QA",source:{kind:"srd",templateId:"ogre"},team:"monsters",position:{x:7,y:4},control:"manual"}]});
    const published=await store.publishGmEncounter(gm.id,campaign.id,draft.id);
    const session=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
    const snap=(uid=gm.id)=>store.readGmSessionSnapshot(uid,campaign.id,session.sessionId);
    type Command=Parameters<typeof store.executeGmSessionCommand>[3]["command"];
    const envelope=async(command:Command)=>({expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
    const send=(uid:string,e:Awaited<ReturnType<typeof envelope>>)=>store.executeGmSessionCommand(uid,campaign.id,session.sessionId,e);
    const cmd=async(uid:string,c:Command)=>send(uid,await envelope(c));
    await cmd(gm.id,{type:"scene_set_map",mapRef});
    await cmd(gm.id,{type:"scene_move_hero",heroId,position:{x:3,y:4}});
    await cmd(gm.id,{type:"scene_move_hero",heroId:allyId,position:{x:3,y:6}});
    await cmd(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:7001,fromCurrentScene:true});
    for(const r of (await snap()).encounter!.combat.interactiveRolls?.pending??[])await cmd(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
    // Fixture controlado exclusivamente no PG descartável: neutraliza morte
    // incidental do alvo e assegura turno, sem simular execução de ação.
    const run=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,session.sessionId)))[0]!;
    const data=structuredClone(run.data);
    const combat=data.combat;
    combat.turnIndex=combat.initiative.findIndex(i=>i.id===heroId);
    const hero=combat.combatants.find(c=>c.id===heroId)!;
    hero.position={x:3,y:4};hero.usedStandard=hero.usedMove=hero.usedFullRound=false;
    const foe=combat.combatants.find(c=>c.id===targetId)!;
    foe.position={x:7,y:4};foe.hp=foe.maxHp=1000;foe.alignment="CM";
    await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,run.id));
    expect(hero.attacks[0]?.equipmentWeaponV2?.instanceId).toBe(bought.ledgerEntry.instanceId);
    expect(hero.attacks[0]?.equipmentWeaponV2?.version).toBe("equipped-bow-v5-bane-speed");
    const attackId=hero.weaponItemId!;
    const attack:CombatAction={type:"attack",actorId:heroId,targetId,attackId};
    const e=await envelope({type:"combat_action",action:attack});
    await expect(send(ally.id,e)).rejects.toThrow();
    const first=await send(owner.id,e);
    expect(await send(owner.id,e)).toEqual(first);
    const restored=(await snap(owner.id)).encounter!.combat;
    const stateActor=restored.combatants.find(c=>c.id===heroId)!;
    expect(getAttackSequenceSummary(restored,stateActor)?.remainingSlots.map(s=>s.origin)).toEqual(["weapon-speed","bab"]);
    expect((await snap(ally.id)).encounter!.combat.combatants.find(c=>c.id===heroId)?.attackSequence).toBeUndefined();
    expect(getLegalActions(restored,heroId).some(a=>a.type==="full-attack"&&a.attackId===attackId&&a.targetId===targetId)).toBe(true);
    const finishing=await envelope({type:"combat_action",action:{...attack,type:"full-attack"}});
    const final=await send(owner.id,finishing);
    expect(await send(owner.id,finishing)).toEqual(final);
    const end=(await snap()).encounter!.combat;
    const attacks=end.log.filter(ev=>["hit","miss"].includes(ev.type)&&ev.actorId===heroId&&ev.dice?.[0]?.sides===20);
    expect(attacks).toHaveLength(3);
    expect(end.log.filter(ev=>ev.tag==="equipment-v3-weapon-speed")).toHaveLength(1);
    expect(attacks.map(ev=>ev.bonus)).toEqual([attacks[0]!.bonus,attacks[0]!.bonus,attacks[0]!.bonus!-5]);
    expect(end.combatants.find(c=>c.id===heroId)?.usedFullRound).toBe(true);
    expect(end.combatants.find(c=>c.id===heroId)?.attackSequence).toBeUndefined();
    expect(end.log.some(ev=>ev.tag==="equipment-v5-bane"&&ev.dice?.length===2&&ev.dice.every(d=>d.sides===6))).toBe(true);
    expect(attacks[0]!.modifiers?.some(m=>m.label==="Inimigo Predileto (arma)"&&m.value===2)).toBe(true);
    expect(await db.select().from(schema.character).where(eq(schema.character.id,build.id))).toEqual(globals);
  },60_000);
});
