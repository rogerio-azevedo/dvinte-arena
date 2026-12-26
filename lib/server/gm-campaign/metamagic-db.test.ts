import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {beforeAll, describe, expect, it} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {getLegalActions} from "@/lib/rules/combat/engine";
import {effectiveBab} from "@/lib/rules/base-attack";
import {combatantFromBuild} from "@/lib/game/build-character";
import type {CharacterBuild} from "@/lib/rules/types";
const url=process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Metamagia no fluxo real e isolado da Mesa GM",()=>{
  let db: typeof import("@/lib/db/client").db;
  let schema: typeof import("@/lib/db/schema");
  let auth: typeof import("@/lib/auth").auth;
  let store: typeof import("./store");
  beforeAll(async()=>{
    if (!url || !["127.0.0.1","localhost","::1"].includes(new URL(url).hostname)) throw new Error("Use banco local descartável");
    process.env.DATABASE_URL=url;
    process.env.BETTER_AUTH_SECRET="qa-metamagia-secret-32-chars-local-2026";
    process.env.GM_CAMPAIGN_ENABLED="true";
    db=(await import("@/lib/db/client")).db; schema=await import("@/lib/db/schema");
    auth=(await import("@/lib/auth")).auth; store=await import("./store");
  });
  async function user(name:string) {
    return (await auth.api.signUpEmail({body:{email:`${randomUUID()}@dvinte.local`,password:"TesteMeta2026!",name}})).user;
  }
  it("gasta apenas no herói da campanha, reconecta, persiste no fim e recarrega por descanso",async()=>{
    const gm=await user("GM meta");
    const player=await user("Jogador meta");
    const unrelated=await user("Outro jogador");
    const id=randomUUID();
    const build: CharacterBuild={id,ownerId:player.id,name:"Clérigo meta",raceId:"human",classId:"cleric",level:13,alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:strength"],baseScores:{str:14,dex:12,con:14,int:10,wis:18,cha:18},levelScores:{wis:3},skillRanks:{concentration:16},feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning","extra-turning"],divineMetamagicFeatId:"persistent-spell",weaponId:"mace",armorId:null,shieldId:null,bag:["holy-symbol-wooden"],spells:["bless","bulls-strength","divine-power"],xp:78000,grimoire:{preparedSpells:{"1":["bless","bless"],"2":["bulls-strength"],"4":["divine-power"]},revision:1}};
    await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
    const globalBefore=JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id,id)));
    const camp=await store.createGmCampaign(gm.id,{title:"QA Metamagia",description:"QA descartável",alias:"Mestre",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:5});
    const binding=await store.acceptGmInvite(player.id,"Jogador",inv.token,{alias:"Jogador",characterId:id});
    const heroId=binding.heroId!;
    const sheetStore=await import("./hero-sheet-store");
    const preparedDomain=await sheetStore.runCampaignHeroGrimoire(player.id,camp.id,{
      action:"prepare",spellId:"magic-vestment",slotCircle:4,slotKind:"domain",metamagicFeatId:"extend-spell",
    });
    expect(preparedDomain.character.grimoire?.domainPreparedMetamagic?.["4"]).toMatchObject({nativeCircle:3,domainId:"domain:strength"});

    const encounter=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA encontro",objective:"Sobreviver",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",units:[{unitId:"qa-foe",label:"Esqueleto",source:{kind:"srd",templateId:"skeleton"},team:"monsters",position:{x:9,y:7},control:"manual"}],partySpawns:[{x:2,y:4}]});
    const published=await store.publishGmEncounter(gm.id,camp.id,encounter.id);
    const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
    const command=async(uid:string,cmd:Parameters<typeof store.executeGmSessionCommand>[3]["command"],key=randomUUID())=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{command:cmd,expectedRevision:(await snap()).revision,idempotencyKey:key});
    const sceneActor=combatantFromBuild({...preparedDomain.character,id:heroId},{x:2,y:4});
    const scenePower=sceneActor.preparedEntries!.find(e=>e.spellId==="divine-power")!;
    const sceneBull=sceneActor.preparedEntries!.find(e=>e.spellId==="bulls-strength")!;
    const prebuff={type:"scene_cast_buff",heroId,targetHeroId:heroId,preparedEntryId:scenePower.entryId,
      metamagic:{featId:"persistent-spell",paidWithDmm:true}} as const;
    const domainEntry=sceneActor.preparedEntries!.find(e=>e.spellId==="magic-vestment"&&e.domainRestricted)!;
    await command(player.id,{type:"scene_cast_buff",heroId,targetHeroId:heroId,preparedEntryId:domainEntry.entryId,magicVestmentTarget:"armor"});
    await expect(sheetStore.runCampaignHeroGrimoire(player.id,camp.id,{action:"replace",removeSpellId:"magic-vestment",addSpellId:"bulls-strength",slotCircle:4,slotKind:"domain"})).rejects.toThrow(/domínio.*gasto/);
    expect((await snap()).scene.explorationClock?.elapsedSeconds).toBe(6);
    const beforePrebuff=(await snap()).revision;
    await expect(command(gm.id,prebuff)).rejects.toThrow(/próprio herói/);
    await expect(command(unrelated.id,prebuff)).rejects.toBeTruthy();
    await expect(command(player.id,{...prebuff,targetHeroId:"not-on-scene"})).rejects.toThrow(/não está/);
    expect((await snap()).revision).toBe(beforePrebuff);
    const prebuffEnvelope={expectedRevision:beforePrebuff,idempotencyKey:"qa-prebuff",command:prebuff};
    const preReceipt=await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,prebuffEnvelope);
    expect(await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,prebuffEnvelope)).toEqual(preReceipt);
    let exploring=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(exploring.scene.explorationClock?.elapsedSeconds).toBe(12);
    expect(exploring.encounter).toBeNull();
    expect(exploring.members.find(m=>m.heroId===heroId)?.vitals).toMatchObject({
      dailyClassResources:{turnUndeadSpent:7},spentPreparedEntryIds:expect.arrayContaining([domainEntry.entryId,scenePower.entryId]),
      activeEffects:expect.arrayContaining([expect.objectContaining({effectSpecId:"spell:divine-power",remainingRounds:14400,baseAttackBonusEqualsLevel:true}),expect.objectContaining({effectSpecId:"spell:magic-vestment:armor",remainingRounds:15599})]),
      tempHp:13,tempHpSources:[expect.objectContaining({sourceId:"spell:divine-power",remaining:13})],
    });
    await expect(command(player.id,prebuff)).rejects.toThrow(/indisponível/);
    await expect(command(player.id,{...prebuff,preparedEntryId:sceneBull.entryId})).rejects.toThrow(/alcance/);
    expect((await snap()).scene.explorationClock?.elapsedSeconds).toBe(12);
    await command(player.id,{type:"scene_cast_buff",heroId,targetHeroId:heroId,preparedEntryId:sceneBull.entryId});
    exploring=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(exploring.scene.explorationClock?.elapsedSeconds).toBe(18);
    expect(exploring.members.find(m=>m.heroId===heroId)?.vitals?.activeEffects?.find(e=>e.effectSpecId==="spell:divine-power")?.remainingRounds).toBe(14399);
    await command(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:12,height:10}});
    expect((await snap()).scene.explorationClock?.elapsedSeconds).toBe(18);
    await command(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:2026});
    for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []){
      await command(req.authorizedOwnerUserId ?? gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
    }
    let state=(await snap()).encounter!.combat;
    for(let i=0;i<5 && state.initiative[state.turnIndex].id!==heroId;i++){
      await command(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA"}});
      state=(await snap()).encounter!.combat;
    }
    expect(state.initiative[state.turnIndex].id).toBe(heroId);
    const actor=state.combatants.find(c=>c.id===heroId)!;
    expect(actor.turnUndeadRemaining).toBe(8);
    expect(actor.preparedEntries!.find(e=>e.entryId===scenePower.entryId)?.spent).toBe(true);
    expect(actor.activeEffects?.find(e=>e.effectSpecId==="spell:divine-power")?.remainingRounds).toBeGreaterThanOrEqual(14398);
    expect(effectiveBab(actor)).toBe(13);
    expect(actor.tempHp).toBe(13);
    expect(actor.activeEffects?.find(e=>e.effectSpecId==="spell:divine-power")?.remainingRounds).toBeLessThanOrEqual(14399);
    const prep=actor.preparedEntries!.find(e=>e.spellId==="bless"&&!e.spent)!;
    const action={type:"cast",actorId:heroId,targetId:heroId,spellId:"bless",preparedEntryId:prep.entryId,metamagic:{featId:"persistent-spell",paidWithDmm:true}} as const;
    await expect(command(unrelated.id,{type:"combat_action",action})).rejects.toBeTruthy();
    const revision=(await snap()).revision;
    const env={expectedRevision:revision,idempotencyKey:"meta-cast",command:{type:"combat_action" as const,action}};
    const receipt=await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,env);
    const replay=await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,env);
    expect(replay).toEqual(receipt);
    const live=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(live.encounter!.combat.combatants.find(c=>c.id===heroId)).toMatchObject({turnUndeadRemaining:1,turnUndeadSpent:14});
    await command(player.id,{type:"combat_action",action:{type:"end-turn",actorId:heroId}});
    let turnState=(await snap()).encounter!.combat;
    for(let i=0;i<5 && turnState.initiative[turnState.turnIndex].id!==heroId;i++){
      await command(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA"}});
      turnState=(await snap()).encounter!.combat;
    }
    const turn={type:"turn-undead",actorId:heroId} as const;
    const greater={type:"greater-turn-undead",actorId:heroId} as const;
    await command(gm.id,{type:"vision_configure",enabled:true,mode:"individual",ambientLight:"bright"});
    const fogVisible=await snap();
    expect(getLegalActions(fogVisible.encounter!.combat,heroId)).toContainEqual(turn);
    expect(getLegalActions(fogVisible.encounter!.combat,heroId)).toContainEqual(greater);
    let playerFog=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(playerFog.encounter!.legalActions).not.toContainEqual(turn);
    expect(playerFog.encounter!.legalActions).not.toContainEqual(greater);
    const foe=fogVisible.encounter!.combat.combatants.find(c=>c.team==="monsters")!;
    expect(playerFog.encounter!.combat.combatants.some(c=>c.id===foe.id)).toBe(true);
    const beforeVisible=fogVisible.revision;
    await expect(command(player.id,{type:"combat_action",action:turn})).rejects.toThrow("Expulsão automática parcial indisponível com visão limitada");
    await expect(command(player.id,{type:"combat_action",action:greater})).rejects.toThrow("Expulsão automática parcial indisponível com visão limitada");
    expect((await snap()).revision).toBe(beforeVisible);
    await command(gm.id,{type:"vision_gm_brush",action:"hide",cells:[foe.position]});
    const beforeHidden=(await snap()).revision;
    playerFog=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(playerFog.encounter!.legalActions).not.toContainEqual(turn);
    expect(playerFog.encounter!.combat.combatants.some(c=>c.id===foe.id)).toBe(false);
    await expect(command(player.id,{type:"combat_action",action:turn})).rejects.toThrow("Expulsão automática parcial indisponível com visão limitada");
    await expect(command(player.id,{type:"combat_action",action:greater})).rejects.toThrow("Expulsão automática parcial indisponível com visão limitada");
    const unchanged=await snap();
    expect(unchanged.revision).toBe(beforeHidden);
    expect(unchanged.encounter!.combat.combatants.find(c=>c.id===heroId)).toMatchObject({turnUndeadRemaining:1,turnUndeadSpent:14,greaterTurningRemaining:1,greaterTurningSpent:0});
    await command(gm.id,{type:"vision_configure",enabled:false,mode:"off"});
    const turnEnvelope={expectedRevision:(await snap()).revision,idempotencyKey:"meta-greater-turn-undead",command:{type:"combat_action" as const,action:greater}};
    const turnReceipt=await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,turnEnvelope);
    expect(await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,turnEnvelope)).toEqual(turnReceipt);
    const afterTurn=(await snap()).encounter!.combat;
    expect(afterTurn.combatants.find(c=>c.id===heroId)).toMatchObject({turnUndeadRemaining:0,turnUndeadSpent:15,greaterTurningRemaining:0,greaterTurningSpent:1});
    expect(afterTurn.combatants.find(c=>c.team==="monsters")?.conditions).toContain("dead");
    await command(gm.id,{type:"finish_encounter",outcome:"party_won",returnToScene:true});
    const finished=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    const vitals=finished.members.find(m=>m.heroId===heroId)?.vitals;
    if (!vitals) throw new Error("Vitais do herói indisponíveis após encerrar");
    expect(vitals.dailyClassResources?.turnUndeadSpent).toBe(15);
    expect(vitals.dailyClassResources?.greaterTurningSpent).toBe(1);
    expect(vitals.activeEffects?.find(e=>e.effectSpecId==="spell:bless")).toMatchObject({durationKind:"hours-24"});
    await command(gm.id,{type:"rest_party",fullHeal:true,clearConditions:false});
    const restedSnapshot=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(restedSnapshot.scene.explorationClock?.elapsedSeconds).toBe(28818);
    const rested=restedSnapshot.members.find(m=>m.heroId===heroId)!.vitals!;
    expect(rested.dailyClassResources).toBeUndefined();
    expect(rested.spentPreparedEntryIds).toEqual([]);
    const afterRest=await sheetStore.runCampaignHeroGrimoire(player.id,camp.id,{action:"replace",removeSpellId:"magic-vestment",addSpellId:"bulls-strength",slotCircle:4,slotKind:"domain"});
    expect(afterRest.character.grimoire?.domainPreparedMetamagic?.["4"]).toBeUndefined();
    expect(rested.activeEffects?.find(e=>e.effectSpecId==="spell:bless")?.remainingRounds).toBeGreaterThanOrEqual(9599);
    expect(rested.tempHp).toBe(13);
    expect(rested.activeEffects?.find(e=>e.effectSpecId==="spell:divine-power")?.remainingRounds).toBeGreaterThanOrEqual(9597);
    expect(JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id,id)))).toBe(globalBefore);
  },30000);
  it("repreensão real compartilha pool, mantém alvo vivo e não duplica custo no retry",async()=>{
    const gm=await user("GM repreensão QA");
    const player=await user("Clérigo negativo QA");
    const id=randomUUID();
    const build: CharacterBuild={id,ownerId:player.id,name:"Clérigo negativo",raceId:"human",classId:"cleric",level:7,alignment:"NM",deityId:"hextor",domains:["domain:evil","domain:war"],baseScores:{str:10,dex:12,con:14,int:10,wis:16,cha:18},levelScores:{wis:1},skillRanks:{"knowledge-religion":7,concentration:7},feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning"],divineMetamagicFeatId:"persistent-spell",weaponId:"mace",armorId:null,shieldId:null,bag:["holy-symbol-wooden"],spells:["bless"],xp:21000,grimoire:{preparedSpells:{"1":["bless"]},revision:1}};
    await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
    const original=JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id,id)));
    const camp=await store.createGmCampaign(gm.id,{title:"QA Repreensão",description:"Fixture descartável",alias:"Mestre",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:1});
    const bind=await store.acceptGmInvite(player.id,"Jogador",invite.token,{alias:"Jogador",characterId:id});
    const heroId=bind.heroId!;
    const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Carniçal",objective:"Observar",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",units:[{unitId:"qa-ghoul",label:"Carniçal",source:{kind:"srd",templateId:"ghoul"},team:"monsters",position:{x:5,y:4},control:"manual"}],partySpawns:[{x:2,y:4}]});
    const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
    const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
    const command=async(uid:string,cmd:Parameters<typeof store.executeGmSessionCommand>[3]["command"],key=randomUUID())=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{command:cmd,expectedRevision:(await snap()).revision,idempotencyKey:key});
    await command(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:12,height:10}});
    const sceneActor=combatantFromBuild({...build,id:heroId},{x:2,y:4});
    const prep=sceneActor.preparedEntries!.find(e=>e.spellId==="bless")!;
    await command(player.id,{type:"scene_cast_buff",heroId,targetHeroId:heroId,preparedEntryId:prep.entryId,metamagic:{featId:"persistent-spell",paidWithDmm:true}});
    await command(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:2026});
    for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []){
      await command(req.authorizedOwnerUserId ?? gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
    }
    let state=(await snap()).encounter!.combat;
    for(let i=0;i<5 && state.initiative[state.turnIndex].id!==heroId;i++){
      await command(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA"}});
      state=(await snap()).encounter!.combat;
    }
    expect(state.combatants.find(c=>c.id===heroId)).toMatchObject({turnUndeadMode:"rebuke",turnUndeadRemaining:4});
    const foeBefore=state.combatants.find(c=>c.team==="monsters")!;
    const action={type:"turn-undead",actorId:heroId} as const;
    const envelope={expectedRevision:(await snap()).revision,idempotencyKey:"qa-rebuke",command:{type:"combat_action" as const,action}};
    const receipt=await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,envelope);
    expect(await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,envelope)).toEqual(receipt);
    const after=(await snap()).encounter!.combat;
    expect(after.status).toBe("active");
    expect(after.combatants.find(c=>c.id===heroId)).toMatchObject({turnUndeadRemaining:3,turnUndeadSpent:8});
    expect(after.combatants.find(c=>c.id===foeBefore.id)).toMatchObject({hp:foeBefore.hp,conditions:expect.arrayContaining(["rebuked"]), activeEffects:expect.arrayContaining([expect.objectContaining({effectSpecId:"divine:rebuke-undead",remainingRounds:10,dispellable:false})])});
    await command(gm.id,{type:"finish_encounter",outcome:"party_won",returnToScene:true});
    expect((await snap()).members.find(m=>m.heroId===heroId)?.vitals?.dailyClassResources?.turnUndeadSpent).toBe(8);
    expect(JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id,id)))).toBe(original);
  },30000);
  it("conversão clerical de cura na Mesa: efeito imediato, slot único, retry e repouso",async()=>{
    const gm=await user("GM cura QA");
    const player=await user("Clérigo cura QA");
    const id=randomUUID();
    const build:CharacterBuild={id,ownerId:player.id,name:"Clérigo cura",raceId:"human",classId:"cleric",level:7,alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:healing"],baseScores:{str:12,dex:12,con:14,int:10,wis:16,cha:16},levelScores:{wis:1},skillRanks:{concentration:8},feats:["extend-spell","extra-turning"],weaponId:"mace",armorId:null,shieldId:null,spells:["bless","bulls-strength"],xp:21000,grimoire:{preparedSpells:{"1":["bless"],"2":["bulls-strength"]},domainPreparedSpells:{"2":"cure-moderate-wounds"},revision:1}};
    await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp,build});
    const original=JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id,id)));
    const camp=await store.createGmCampaign(gm.id,{title:"QA conversão de cura",description:"Fixture descartável",alias:"Mestre",settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:1});
    const bind=await store.acceptGmInvite(player.id,"Jogador",invite.token,{alias:"Jogador",characterId:id});
    const heroId=bind.heroId!;
    const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA Cura",objective:"Observar",publicDescription:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",units:[{unitId:"qa-skeleton",label:"Esqueleto",source:{kind:"srd",templateId:"skeleton"},team:"monsters",position:{x:10,y:8},control:"manual"}],partySpawns:[{x:2,y:4}]});
    const published=await store.publishGmEncounter(gm.id,camp.id,draft.id);
    const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
    const command=async(uid:string,cmd:Parameters<typeof store.executeGmSessionCommand>[3]["command"],key=randomUUID())=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,{command:cmd,expectedRevision:(await snap()).revision,idempotencyKey:key});
    await command(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:12,height:10}});
    await command(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:2026});
    for(const req of (await snap()).encounter!.combat.interactiveRolls?.pending ?? []){
      await command(req.authorizedOwnerUserId ?? gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}});
    }
    let state=(await snap()).encounter!.combat;
    for(let i=0;i<5 && state.initiative[state.turnIndex].id!==heroId;i++){
      await command(gm.id,{type:"gm_intervene",intervention:{kind:"skip_turn",reason:"QA"}});
      state=(await snap()).encounter!.combat;
    }
    await command(gm.id,{type:"gm_intervene",intervention:{kind:"adjust_hp",combatantId:heroId,delta:-20,reason:"QA ferimento sintético"}});
    const before=(await snap()).encounter!.combat.combatants.find(c=>c.id===heroId)!;
    const prep=before.preparedEntries!.find(e=>e.spellId==="bulls-strength"&&!e.domainRestricted)!;
    const domain=before.preparedEntries!.find(e=>e.spellId==="cure-moderate-wounds"&&e.domainRestricted)!;
    const action={type:"convert-cleric-cure",actorId:heroId,targetId:heroId,spellId:"cure-moderate-wounds",preparedEntryId:prep.entryId} as const;
    const badRevision=(await snap()).revision;
    await expect(command(player.id,{type:"combat_action",action:{...action,preparedEntryId:domain.entryId}})).rejects.toBeTruthy();
    expect((await snap()).revision).toBe(badRevision);
    const playerView=await store.readGmSessionSnapshot(player.id,camp.id,session.sessionId);
    expect(playerView.encounter!.legalActions).toContainEqual(action);
    const envelope={expectedRevision:(await snap()).revision,idempotencyKey:"qa-cleric-cure",command:{type:"combat_action" as const,action}};
    const receipt=await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,envelope);
    expect(await store.executeGmSessionCommand(player.id,camp.id,session.sessionId,envelope)).toEqual(receipt);
    const real=(await snap()).encounter!.combat;
    const after=real.combatants.find(c=>c.id===heroId)!;
    expect(after.hp).toBeGreaterThan(before.hp);
    expect(real.initiative[real.turnIndex].id).toBe(heroId);
    expect(after.turnUndeadRemaining).toBe(before.turnUndeadRemaining);
    expect(after.preparedEntries!.find(e=>e.entryId===prep.entryId)?.spent).toBe(true);
    expect(after.preparedEntries!.find(e=>e.entryId===domain.entryId)?.spent).toBe(false);
    await command(gm.id,{type:"finish_encounter",outcome:"party_won",returnToScene:true});
    const vitals=(await snap()).members.find(m=>m.heroId===heroId)!.vitals!;
    expect(vitals.spentPreparedEntryIds).toContain(prep.entryId);
    expect(vitals.spentPreparedEntryIds).not.toContain(domain.entryId);
    await command(gm.id,{type:"rest_party",fullHeal:true,clearConditions:false});
    expect((await snap()).members.find(m=>m.heroId===heroId)!.vitals!.spentPreparedEntryIds).toEqual([]);
    expect(JSON.stringify(await db.select().from(schema.character).where(eq(schema.character.id,id)))).toBe(original);
  },30000);
});
