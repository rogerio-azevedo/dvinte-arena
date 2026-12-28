import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {VALDORIA_CHAPTERS} from "@/lib/campaign/valdoria";
import {getEligibleActions} from "@/lib/campaign/exploration";
import {listHeroOutOfCombatOptions} from "@/lib/campaign/out-of-combat";
import type {CharacterBuild} from "@/lib/rules/types";

const url=process.env.P8_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("P8 Encontrar Armadilhas — Story Coop Postgres descartável",()=>{
 test("preparo, relógio, membro autorizado e modificador P3 persistem após reload",async()=>{
   const parsed=new URL(url!);
   if(parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/dvinte_p8_qa")throw new Error("Exige exclusivamente banco dvinte_p8_qa local descartável");
   process.env.DATABASE_URL=url!;
   const {db}=await import("@/lib/db/client");
   const schema=await import("@/lib/db/schema");
   const store=await import("./store");
   const rules=await import("./rules");
   const a=randomUUID(),b=randomUUID();
   await db.insert(schema.user).values([a,b].map(id=>({id,name:"P8 QA",email:id+"@example.invalid"})));
   const caster:CharacterBuild={...generateCharacter({level:13,classId:"cleric",seed:213}),id:randomUUID(),ownerId:a,name:"Clérigo P8 QA",grimoire:{revision:1,preparedSpells:{"cleric:2":["find-traps","find-traps"]}}};
   const ally:CharacterBuild={...generateCharacter({level:13,classId:"fighter",seed:214}),id:randomUUID(),ownerId:b,name:"Aliado P8 QA"};
   await db.insert(schema.character).values([caster,ally].map(c=>({id:c.id,ownerId:c.ownerId!,name:c.name,raceId:c.raceId,classId:c.classId,level:c.level,xp:c.xp,build:c})));
   const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,caster.id));
   const campaignId=await store.createCampaign(a,randomUUID(),{characterId:caster.id},{version:1,difficulty:"adventurer",startingLevel:13},{title:"P8 QA",alias:"Clérigo"});
   const exec=async(uid:string,command:Parameters<typeof store.executeCampaign>[1]["command"])=>{
     const row=(await store.myCampaigns(uid)).find(r=>r.id===campaignId)!;
     return store.executeCampaign(uid,{campaignId,sessionId:row.sessionId,expectedRevision:row.revision,key:randomUUID(),command});
   };
   await exec(a,{type:"invite",userId:b});
   const invite=(await store.myCampaigns(b)).find(r=>r.id===campaignId)!;
   await store.executeCampaign(b,{campaignId,sessionId:null,expectedRevision:invite.revision,key:randomUUID(),command:{type:"accept",inviteId:invite.inviteId!,characterId:ally.id}});
   await exec(a,{type:"open"});await exec(b,{type:"join"});await exec(a,{type:"roster",userIds:[a,b]});
   const read=async()=>{
     const row=(await db.select().from(schema.campaign).where(eq(schema.campaign.id,campaignId)))[0]!;
     const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,campaignId));
     return rules.restore(row.snapshot,row.revision,members);
   };
   const full=await read();
   const chapterId="ch04-cripta-sem-descanso",stageId="crypt-arrival";
   const prior=VALDORIA_CHAPTERS.slice(0,VALDORIA_CHAPTERS.findIndex(c=>c.id===chapterId)).map(c=>c.id);
   const claimedRewards={...full.claimedRewards};
   for(const id of prior)claimedRewards[id]??={chapterId:id,grantedAt:"2026-12-27T12:00:00Z",storyXpEach:0,milestoneTitle:"QA",clueItems:[]};
   const updated={...full,phase:"chapter_scene" as const,activeCombat:null,activeCombatVision:null,checkpoint:null,activeChapterId:chapterId,
     completedChapterIds:[...new Set([...full.completedChapterIds,...prior])],claimedRewards,
     journeys:{...full.journeys,[chapterId]:{chapterId,stageId,completed:false,completedStageIds:[],choices:{},events:[],encounterAttempts:{},rewards:{}}},
     revision:full.revision+1};
   await db.update(schema.campaign).set({snapshot:rules.snapshot(updated),revision:updated.revision}).where(eq(schema.campaign.id,campaignId));
   const scene=await read();
   const hero=scene.party.find(h=>h.ownerId===a)!;
   const targetId="crypt-stair-trap",actionId="search-crypt-stair-trap";
   const before=getEligibleActions(scene,targetId,hero.id).find(x=>x.actionId===actionId)!;
   expect(before.skillTotal).toBeDefined();
   const entry=listHeroOutOfCombatOptions(scene,hero.id)!.spells.find(s=>s.spellId==="find-traps")!;
   expect(entry.preparedEntryId).toBeDefined();
   const command={type:"prepare-action" as const,action:{kind:"cast" as const,actorId:hero.id,targetId:hero.id,spellId:"find-traps",preparedEntryId:entry.preparedEntryId}};
   await expect(exec(b,command)).rejects.toThrow();
   const row=(await store.myCampaigns(a)).find(r=>r.id===campaignId)!;
   const envelope={campaignId,sessionId:row.sessionId,expectedRevision:row.revision,key:randomUUID(),command};
   const result=await store.executeCampaign(a,envelope);
   expect(await store.executeCampaign(a,envelope)).toEqual(result);
   const after=await read();
   expect(after.partyVitals![hero.id]!.spentPreparedEntryIds).toContain(entry.preparedEntryId);
   expect(after.journeyClock?.elapsedSeconds).toBe((scene.journeyClock?.elapsedSeconds??0)+6);
   expect(after.partyVitals![hero.id]!.activeEffects!.find(e=>e.effectSpecId==="spell:find-traps")).toMatchObject({casterLevel:13,remainingSeconds:780});
   expect(getEligibleActions(after,targetId,hero.id).find(x=>x.actionId===actionId)!.skillTotal).toBe(before.skillTotal!+6);
   await exec(a,{type:"explore-check",targetId,actionId});
   const pending=(await read()).exploration?.pendingRolls?.find(r=>r.actorId===hero.id);
   if(!pending)throw new Error("P3 busca pendente esperada");
   expect(pending.bonus).toBe(before.skillTotal!+6);
   expect(pending.modifiers).toContainEqual({label:"Encontrar Armadilhas (intuição)",value:6});
   await expect(exec(b,{type:"explore-resolve-roll",rollRequestId:pending.id})).rejects.toThrow();
   await exec(a,{type:"explore-resolve-roll",rollRequestId:pending.id});
   expect((await read()).exploration?.targets[targetId]?.rolls[hero.id]?.bonus).toBe(before.skillTotal!+6);
   expect(await db.select().from(schema.character).where(eq(schema.character.id,caster.id))).toEqual(globalBefore);
 },60000);
});
