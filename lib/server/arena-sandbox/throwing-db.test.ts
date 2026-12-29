import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import {NextRequest} from "next/server";
import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {equipItemByInstance} from "@/lib/game/inventory";
import {applyEconomyCommand} from "@/lib/server/economy";
import {applyAction,getLegalActions} from "@/lib/rules/combat/engine";
import {THROWING_ID,RETURNING_ID} from "@/lib/data/compendium/throwing-property";
import type {CombatAction} from "@/lib/rules/types";
const url=process.env.THROWING_QA_DATABASE_URL?.trim();
function safeUrl(s:string|undefined){try{const u=new URL(s??"");return u.hostname==="127.0.0.1"&&u.pathname==="/dvinte_throwing_qa";}catch{return false;}}
const origin="http://localhost:3000";
function request(path:string,cookie?:string,json?:unknown){const headers=new Headers({host:"localhost:3000",origin});if(cookie)headers.set("cookie",cookie);if(json!==undefined)headers.set("content-type","application/json");return new NextRequest(origin+path,{method:"POST",headers,...(json!==undefined?{body:JSON.stringify(json)}:{})});}
describe.skipIf(!safeUrl(url))("V12 Arena Coop PG",()=>{
 test("real lobby -> certified throw, ACL, CAS+retry, movement, pickup, victory and next stage, no global writeback",async()=>{
  process.env.DATABASE_URL=url!;process.env.BETTER_AUTH_URL=origin;process.env.BETTER_AUTH_SECRET="qa-throwing-synthetic-loopback";
  process.env.GM_CAMPAIGN_ENABLED="true";process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED="true";delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;
  const {db}=await import("@/lib/db/client"),schema=await import("@/lib/db/schema");
  const auth=await import("@/app/api/auth/[...all]/route"),gmStore=await import("@/lib/server/gm-campaign/store"),lobbies=await import("@/lib/server/lobbies"),arenas=await import("@/lib/server/arenas");
  const actionRoute=await import("@/app/api/arena/[id]/action/route"),nextRoute=await import("@/app/api/arena/[id]/next/route"),{arenaPayload}=await import("../arena-payload");
  try{
   async function signup(name:string){const r=await auth.POST(request("/api/auth/sign-up/email",undefined,{name,email:randomUUID()+"@example.invalid",password:"qa-only-password-2026"}));expect(r.status).toBe(200);return {id:(await r.json()).user.id as string,cookie:r.headers.getSetCookie().map(c=>c.split(";")[0]!).join("; ")};}
   const gm=await signup("GM QA"),owner=await signup("Titular QA"),other=await signup("Aliado QA");
   const campaign=await gmStore.createGmCampaign(gm.id,{title:"Arena V12 QA",description:"Synthetic",alias:"GM",settings:{version:1,showEnemyHpToPlayers:false,allowPlayerFreeRoll:true,defaultAiDifficulty:"adventurer"}});
   await db.insert(schema.gmMember).values({campaignId:campaign.id,userId:owner.id,role:"player",status:"active",alias:"Titular"});
   const heroId=randomUUID(),base={...generateCharacter({classId:"fighter",level:5,seed:44,raceId:"human"}),id:heroId,ownerId:owner.id,name:"Titular QA",goldCp:20_000_000,feats:[],gear:{},shieldId:null,secondaryWeaponId:null};
   const purchased=applyEconomyCommand(base,{action:"compose-buy",baseId:"longsword",masterwork:true,enhancement:1,specialAbilityIds:[THROWING_ID,RETURNING_ID]});
   if(!purchased.ok||!purchased.ledgerEntry?.instanceId)throw Error("purchase fixture");
   const equipped=equipItemByInstance(purchased.build,{instanceId:purchased.ledgerEntry.instanceId,slot:"weapon"});if(!equipped.ok)throw Error("equip fixture");
   const hero=equipped.build;
   await db.insert(schema.gmHero).values({id:heroId,campaignId:campaign.id,ownerId:owner.id,name:hero.name,classId:hero.classId,level:hero.level,build:hero,vitals:{currentHp:30,conditions:[],updatedAt:new Date().toISOString()}});
   const ally={...generateCharacter({classId:"fighter",level:5,seed:45,raceId:"human"}),id:"pc_"+randomUUID(),ownerId:other.id,name:"Aliado QA"};
   await db.insert(schema.character).values({id:ally.id,ownerId:other.id,name:ally.name,classId:ally.classId,raceId:ally.raceId,level:ally.level,xp:ally.xp,build:ally});
   const beforeHero=await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId)),beforeAlly=await db.select().from(schema.character).where(eq(schema.character.id,ally.id));
   const room=await lobbies.createLobby(owner.id,{name:"Arena QA V12"});await lobbies.enterRoom(other.id,{code:room.code});
   await lobbies.changeRoom(owner.id,room.id,"character",{heroRef:{kind:"campaign-hero",campaignId:campaign.id,heroId}});
   await lobbies.changeRoom(other.id,room.id,"character",{heroRef:{kind:"account-character",characterId:ally.id}});
   await lobbies.changeRoom(owner.id,room.id,"ready");await lobbies.changeRoom(other.id,room.id,"ready");const started=await lobbies.changeRoom(owner.id,room.id,"start");
   if(!("arenaId" in started)||!started.arenaId)throw Error("lobby start");
   const id=started.arenaId,params={params:Promise.resolve({id})},load=async()=>(await arenas.loadArena(id))!,post=(cookie:string,a:CombatAction)=>actionRoute.POST(request("/api/arena/"+id+"/action",cookie,a),params);
   let record=await load();expect(record.progressionPolicy).toBe("sandbox");expect(record.combat.weaponThrowingArena).toMatchObject({arenaId:id,stage:1});expect(record.combat.weaponThrowingPractice).toBeUndefined();
   const p=record.participants.find(p=>p.userId===owner.id)!,actorId=p.instanceId,allyId=record.participants.find(p=>p.userId===other.id)!.instanceId;
   const instance=p.buildSnapshot.inventoryInstances!.find(i=>i.boundSlot==="weapon")!.instanceId;expect(instance).not.toBe(purchased.ledgerEntry.instanceId);
   const self=(r:typeof record)=>r.combat.combatants.find(a=>a.id===actorId)!;
   for(const r of record.combat.interactiveRolls?.pending??[])r.availableAtMs=Date.now()-1000;
   expect((await arenas.saveArena(record)).ok).toBe(true);
   for(const r of (await load()).combat.interactiveRolls?.pending??[]){const acc=r.authorizedOwnerUserId===owner.id?owner:other;expect((await post(acc.cookie,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id})).status).toBe(200);}
   record=await load();const c=record.combat;c.turnIndex=c.initiative.findIndex(i=>i.id===actorId);c.map={width:16,height:12,walls:[]};
   const a=self(record);a.position={x:2,y:2};a.usedStandard=a.usedMove=a.usedFullRound=false;
   c.combatants.find(x=>x.id===allyId)!.position={x:2,y:8};
   const enemies=c.combatants.filter(x=>x.team==="monsters"),target=enemies[0]!;target.position={x:7,y:2};target.hp=target.maxHp=10000;target.attacks=[];target.aooRemaining=0;
   for(const m of enemies.slice(1)){m.hp=-10;m.attacks=[];}
   expect((await arenas.saveArena(record)).ok).toBe(true);
   record=await load();const chosen=getLegalActions(record.combat,actorId).find(x=>x.type==="throw-weapon"&&x.targetId===target.id)!;expect(chosen).toBeDefined();
   const action={...chosen,actionId:randomUUID()};
   expect((await post(other.cookie,action)).status).toBe(403);expect((await post(gm.cookie,action)).status).not.toBe(200);
   expect((await post(owner.cookie,{...action,itemId:"fake"})).status).not.toBe(200);
   expect((await post(owner.cookie,{...action,weaponThrowingArena:{arenaId:id,stage:1}} as CombatAction)).status).not.toBe(200);
   const rs=await Promise.all([post(owner.cookie,action),post(owner.cookie,action)]);expect(rs.some(r=>r.status===200)).toBe(true);expect(rs.every(r=>r.status===200||r.status===409)).toBe(true);
   record=await load();expect(self(record).weaponInFlight?.instanceId).toBe(instance);expect(self(record).weaponItemId).toBe("unarmed-strike");
   const version=record.version;expect((await post(owner.cookie,action)).status).toBe(200);expect((await load()).version).toBe(version);
   expect(arenaPayload(record,other.id).combat.combatants.find(x=>x.id===actorId)?.weaponInFlight).toBeUndefined();
   const step=getLegalActions(record.combat,actorId).find(x=>x.type==="five-foot-step")!;expect(step).toBeDefined();expect((await post(owner.cookie,step)).status).toBe(200);
   record=await load();expect(self(record).weaponInFlight?.moved).toBe(true);
   expect((await post(owner.cookie,{type:"end-turn",actorId})).status).toBe(200);
   for(let i=0;i<6;i++){record=await load();if(record.combat.initiative[record.combat.turnIndex]?.id===actorId)break;const cur=record.combat.initiative[record.combat.turnIndex]?.id;expect(cur).toBe(allyId);expect((await post(other.cookie,{type:"end-turn",actorId:allyId})).status).toBe(200);}
   record=await load();expect(self(record).weaponInFlight).toBeUndefined();expect(self(record).droppedWeapons?.[0]?.throwingInstanceId).toBe(instance);
   const pickup=getLegalActions(record.combat,actorId).find(x=>x.type==="swap-weapon"&&x.itemId===chosen.attackId&&!x.drop)!;expect(pickup).toBeDefined();expect((await post(owner.cookie,pickup)).status).toBe(200);
   record=await load();expect(self(record).attacks[0]?.equipmentWeaponV12?.instanceId).toBe(instance);expect(self(record).droppedWeapons??[]).toHaveLength(0);
   // Fixture prepares the final foe only; actual lethal strike and stage
   // settlement remain the canonical server action.
   const last=record.combat.combatants.find(x=>x.id===target.id)!;last.position={x:7,y:2};last.hp=last.maxHp=1;last.attacks=[];last.aooRemaining=0;
   self(record).usedStandard=false;self(record).usedFullRound=false;
   const finish=getLegalActions(record.combat,actorId).find(x=>x.type==="throw-weapon"&&x.targetId===target.id)!;expect(finish).toBeDefined();
   let seedFound=false;for(let i=1;i<200;i++){record.combat.rngState=i*9973;if(applyAction(structuredClone(record.combat),finish).status==="party_won"){seedFound=true;break;}}
   expect(seedFound).toBe(true);expect((await arenas.saveArena(record)).ok).toBe(true);expect((await post(owner.cookie,{...finish,actionId:randomUUID()})).status).toBe(200);
   record=await load();expect(record.combat.status).toBe("party_won");expect(self(record).weaponInFlight).toBeUndefined();expect(self(record).attacks[0]?.equipmentWeaponV12?.instanceId).toBe(instance);expect(record.combat.log.filter(x=>x.tag==="arena-throwing-victory-recovery")).toHaveLength(1);
   expect((await nextRoute.POST(request("/api/arena/"+id+"/next",owner.cookie),params)).status).toBe(200);
   record=await load();expect(record.stage).toBe(2);expect(record.combat.weaponThrowingArena?.stage).toBe(2);expect(self(record).attacks[0]?.equipmentWeaponV12?.instanceId).toBe(instance);
   expect(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId))).toEqual(beforeHero);expect(await db.select().from(schema.character).where(eq(schema.character.id,ally.id))).toEqual(beforeAlly);
  }finally{await db.$client.end();}
 },90000);
});
