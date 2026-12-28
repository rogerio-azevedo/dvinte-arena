import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {listHeroOutOfCombatOptions} from "@/lib/campaign/out-of-combat";
import {createStoryCompanionSnapshot} from "@/lib/campaign/companions";
import {computeUnbuffedBaseMaxHp} from "@/lib/campaign/journey-resources";
import {computeAnimalCompanionSheet,type AnimalCompanionRecord} from "@/lib/rules/companions";
import {immunityReasonForSave} from "@/lib/rules/checks";
import type {CharacterBuild} from "@/lib/rules/types";

const url=process.env.STORY_NEUTRALIZE_POISON_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Neutralizar Veneno — Story Co-op local descartável",()=>{
 test("2 contas: preparo exato, efeito real, ACL/CAS/replay, não cura dano, próximo combate, companheiro bloqueado",async()=>{
   const parsed=new URL(url!);if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_story_neutralize_poison_qa")throw Error("Exige banco local descartável dvinte_story_neutralize_poison_qa");
   process.env.DATABASE_URL=url!;
   const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema"),store=await import("./store"),rules=await import("./rules");
   const a=randomUUID(),b=randomUUID();
   await db.insert(schema.user).values([a,b].map(id=>({id,name:"Neutralizar QA",email:id+"@example.invalid"})));
   const caster:CharacterBuild={...generateCharacter({level:13,classId:"cleric",seed:1302}),id:randomUUID(),ownerId:a,name:"Clérigo Neutralizar QA",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:good"],grimoire:{revision:1,preparedSpells:{"cleric:4":["neutralize-poison","neutralize-poison"]}}};
   const ally:CharacterBuild={...generateCharacter({level:13,classId:"druid",seed:1303}),id:randomUUID(),ownerId:b,name:"Druida Neutralizar QA",alignment:"NB",classes:[{classId:"druid",level:8},{classId:"warshaper",level:5}],feats:["natural-spell","toughness","iron-will","combat-casting","dodge"],spells:["cure-light-wounds","barkskin"],grimoire:{revision:1,preparedSpells:{"1":["cure-light-wounds"],"2":["barkskin"]}}};
   await db.insert(schema.character).values([caster,ally].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
   const globalBefore=async()=>Promise.all([caster,ally].map(c=>db.select().from(schema.character).where(eq(schema.character.id,c.id))));
   const globals=await globalBefore();
   const cid=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"Neutralizar Veneno QA",alias:"Clérigo"});
   type Cmd=Parameters<typeof store.executeCampaign>[1]["command"];
   const row=async(uid:string)=>(await store.myCampaigns(uid)).find(r=>r.id===cid)!;
   const env=async(uid:string,command:Cmd)=>{const x=await row(uid);return {campaignId:cid,sessionId:x.sessionId,expectedRevision:x.revision,key:randomUUID(),command};};
   const exec=async(uid:string,command:Cmd)=>store.executeCampaign(uid,await env(uid,command));
   const read=async()=>{const x=(await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid)))[0]!;const m=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));return rules.restore(x.snapshot,x.revision,m);};
   await exec(a,{type:"invite",userId:b});const invitation=await row(b);
   await store.executeCampaign(b,{campaignId:cid,sessionId:null,expectedRevision:invitation.revision,key:randomUUID(),command:{type:"accept",inviteId:invitation.inviteId!,characterId:ally.id}});
   await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a,b]});
   await exec(a,{type:"advance"});await exec(a,{type:"advance"});
   const full=await read(),h=full.party.find(u=>u.ownerId===a)!,t=full.party.find(u=>u.ownerId===b)!;
   // Fixture staging in this synthetic save only, equivalent to the passing pure test.
   const timestamp="2026-12-28T00:00:00Z";
   const draft={speciesId:"deinonychus",knownTricks:["attack","defend","heel"] as AnimalCompanionRecord["knownTricks"],bonusTricks:["come"] as AnimalCompanionRecord["bonusTricks"],feats:[] as string[],skillRanks:{} as Record<string,number>};
   const sheet=computeAnimalCompanionSheet(t,draft);
   const source:AnimalCompanionRecord={id:randomUUID(),ownerContext:"character",ownerEntityId:t.id,ownerUserId:b,kind:"animal-companion",name:"Dino Neutralizar QA",speciesId:draft.speciesId,miniId:sheet.species.companionMiniId,status:"active",knownTricks:draft.knownTricks,bonusTricks:draft.bonusTricks,feats:[],skillRanks:{},vitals:{currentHp:sheet.maxHp,maxHp:sheet.maxHp,nonlethalDamage:0,conditions:[],updatedAt:timestamp},revision:1,createdAt:timestamp,updatedAt:timestamp};
   const dino=createStoryCompanionSnapshot({sourceCompanion:source,ownerHero:t,ownerUserId:b,timestamp})!;
   const staged={...full,companions:[dino],partyVitals:{...full.partyVitals,[t.id]:{currentHp:10,maxHpSnapshot:computeUnbuffedBaseMaxHp(t),abilityDamage:{dex:2},conditions:["fatigued","shaken"],updatedAt:timestamp,activeEffects:[
     {id:"temporary-poison",effectSpecId:"poison:fixture",appliedRound:1,remainingRounds:100,conditions:["fatigued"]},
     {id:"unrelated-condition",effectSpecId:"spell:fixture",appliedRound:1,remainingRounds:100,conditions:["shaken"]},
   ]} as import("@/lib/rules/types").HeroVitals},revision:full.revision+1};
   await db.update(schema.campaign).set({snapshot:rules.snapshot(staged),revision:staged.revision}).where(eq(schema.campaign.id,cid));
   const before=await read(),opts=listHeroOutOfCombatOptions(before,h.id)!;
   const options=opts.spells.filter(x=>x.spellId==="neutralize-poison");
   expect(options).toHaveLength(2);const exact=options[1]!.preparedEntryId!;
   expect(options[1]!.eligibleTargetIds).toContain(t.id);const companion=opts.targets.find(x=>x.isCompanion)!;expect(companion).toBeDefined();
   expect(options[1]!.eligibleTargetIds).not.toContain(companion.id);
   const command={type:"prepare-action" as const,action:{kind:"cast" as const,actorId:h.id,targetId:t.id,spellId:"neutralize-poison",preparedEntryId:exact}};
   await expect(exec(b,command)).rejects.toMatchObject({code:"denied"});
   await expect(exec(a,{...command,action:{...command.action,targetId:companion.id}})).rejects.toThrow();
   await expect(exec(a,{...command,action:{...command.action,preparedEntryId:undefined}})).rejects.toThrow();
   const request=await env(a,command),receipt=await store.executeCampaign(a,request);
   expect(await store.executeCampaign(a,request)).toEqual(receipt);
   await expect(store.executeCampaign(a,{...request,key:randomUUID()})).rejects.toMatchObject({code:"conflict"});
   await expect(exec(a,command)).rejects.toThrow();
   const after=await read(),v=after.partyVitals![t.id]!;
   expect(after.partyVitals![h.id]!.spentPreparedEntryIds).toEqual([exact]);
   expect(after.journeyClock!.elapsedSeconds).toBe((before.journeyClock?.elapsedSeconds??0)+6);
   expect(v.currentHp).toBe(10);expect(v.abilityDamage?.dex).toBe(2);expect(v.conditions).not.toContain("fatigued");expect(v.conditions).toContain("shaken");
   expect(v.activeEffects?.some(e=>e.id==="temporary-poison")).toBe(false);
   expect(v.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")).toMatchObject({casterLevel:13,remainingSeconds:7800,remainingRounds:1300,dispellable:true});
   const ownerRead=await store.readCampaign(a,cid);
   expect(ownerRead.progress.partyVitals?.[h.id]?.spentPreparedEntryIds).toEqual([exact]);
   await exec(a,{type:"start"});
   const combat=(await read()).activeCombat!,victim=combat.combatants.find(c=>c.id===t.id)!,actor=combat.combatants.find(c=>c.id===h.id)!;
   expect(victim.hp).toBe(10);expect(victim.abilityDamage?.dex).toBe(2);
   expect(victim.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")).toMatchObject({remainingSeconds:7800});
   expect(immunityReasonForSave(victim,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
   expect(actor.preparedEntries?.find(e=>e.entryId===exact)?.spent).toBe(true);
   expect(actor.preparedEntries?.find(e=>e.entryId===options[0]!.preparedEntryId)?.spent).toBe(false);
   expect(await globalBefore()).toEqual(globals);
 },60000);
});
