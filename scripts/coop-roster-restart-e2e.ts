/**
 * Real HTTP co-op checkpoint test with a local PostgreSQL. Run before, restart
 * both Next and PostgreSQL with the same data directory, run after, restart
 * once more while combat is active, then run verify-active.
 * SQL is read-only verification; every gameplay/roster/identity mutation uses HTTP.
 * QA_STATE_PATH holds synthetic credentials, outside git.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { chooseMonsterAction } from "../lib/ai/tactics";
import { currentActor } from "../lib/rules/combat/engine";
import { journeyStage } from "../lib/campaign/journey";
import { getNextChapter } from "../lib/campaign/valdoria";
import { generateCharacter } from "../lib/game/generate-character";
import { xpForLevel } from "../lib/rules/character";
import type { CampaignSaveV1 } from "../lib/campaign/types";
import type { CharacterBuild } from "../lib/rules/types";
import type { CampaignRequest } from "../lib/server/campaign/store";

const origin = "http://127.0.0.1:3478";
assert.equal(process.env.BETTER_AUTH_URL, origin);
assert.equal(new URL(process.env.DATABASE_URL!).href, "postgresql://lobbyqa@127.0.0.1:56472/lobbyqa");
const statePath = process.env.QA_STATE_PATH;
assert(statePath?.startsWith("/tmp/") || statePath?.includes("/qa-coop-"));
type Account = { id: string; email: string; password: string; cookie: string };
type View = { revision: number; session: {id:string; participants:string[]} | null; party: CharacterBuild[]; hero: CharacterBuild|null; progress: Omit<CampaignSaveV1,"party"|"mode"|"revision"> };
type Fixture = { cid:string; accounts:Account[]; priorSessionId:string; party:CharacterBuild[]; rewardCount:number; rewards:unknown[]; progress:View["progress"]; globalHero:CharacterBuild; revision:number; savedAt:number };
type ActiveFixture = { cid:string; accounts:Account[]; sessionId:string; combat:NonNullable<CampaignSaveV1["activeCombat"]>; party:CharacterBuild[]; revision:number; rewards:unknown[]; globalHero:CharacterBuild };
const phase = process.argv[2];
assert(phase==="before"||phase==="after"||phase==="snapshot-active"||phase==="verify-active");

async function req(path:string,cookie="",data?:object,status=200){
  const res=await fetch(origin+path,{method:data?"POST":"GET",headers:{origin,cookie,"content-type":"application/json"},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(60_000)});
  if(res.status!==status)assert.equal(res.status,status,path+" "+(await res.clone().text()).slice(0,180));
  return res;
}
async function json<T>(path:string,cookie="",data?:object,status=200):Promise<T>{
  return (await req(path,cookie,data,status)).json() as Promise<T>;
}
function cookie(r:Response){return r.headers.getSetCookie().map(v=>v.split(";")[0]).join("; ");}
async function register(i:number):Promise<Account>{
  const email=randomUUID()+"@example.invalid",password=randomUUID();
  const r=await req("/api/auth/sign-up/email","",{email,password,name:"Coop QA "+i});
  const {user}=await r.json();
  return {id:user.id,email,password,cookie:cookie(r)};
}
async function login(a:Account){return {...a,cookie:cookie(await req("/api/auth/sign-in/email","",{email:a.email,password:a.password}))};}
async function main() {
  // Only open database after the exact loopback guard.
  const dbModule=await import("../lib/db/client");
  const schema=await import("../lib/db/schema");
  const {restore}=await import("../lib/server/campaign/rules");
  const db=dbModule.db;
  async function raw(cid:string){
    const [c]=await db.select().from(schema.campaign).where(eq(schema.campaign.id,cid));
    assert(c);
    const members=await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId,cid));
    return {c,members,save:restore(c.snapshot,c.revision,members.filter(m=>m.acceptedAt!==null))};
  }
  async function rewards(cid:string){
    const rows=await db.select().from(schema.campaignReward).where(eq(schema.campaignReward.campaignId,cid));
    return rows.map(r=>({...r,grantedAt:r.grantedAt.toISOString()})).sort((a,b)=>(a.encounterId+a.heroId).localeCompare(b.encounterId+b.heroId));
  }
  async function global(id:string){
    const [r]=await db.select().from(schema.character).where(eq(schema.character.id,id));
    return r.build;
  }
  function view(cid:string,a:Account,status=200){return json<View>("/api/coop/"+cid,a.cookie,undefined,status);}
  async function command(cid:string,a:Account,cmd:CampaignRequest["command"],status=200,key=randomUUID(),expected?:number,sessionId?:string|null){
    const state=await raw(cid);
    const [session]=await db.select().from(schema.campaignSession).where(eq(schema.campaignSession.campaignId,cid)).then(rows=>rows.filter(s=>s.closedAt===null));
    return json<{revision:number;sessionId:string|null}>("/api/coop/"+cid,a.cookie,{
      key,command:cmd,expectedRevision:expected??state.c.revision,sessionId:sessionId===undefined?(session?.id??null):sessionId,
    },status);
  }
  async function invite(cid:string,host:Account,guest:Account){
    const path="/api/coop/"+cid;
    const asked=await json<{requestId:string}>(path,guest.cookie,{type:"request",alias:"QA "+guest.id.slice(0,5)});
    await command(cid,host,{type:"invite",userId:guest.id,requestId:asked.requestId});
    const list=await json<Array<{id:string;inviteId:string}>>("/api/coop",guest.cookie);
    const item=list.find(x=>x.id===cid)!;
    assert(item.inviteId);
    await command(cid,guest,{type:"accept",inviteId:item.inviteId,classId:"fighter"});
  }
  async function progress(cid:string,host:Account,accounts:Account[],stop:(save:CampaignSaveV1)=>boolean){
    let actions=0;
    for(;actions<300;actions++){
      const {save}=await raw(cid);
      if(stop(save))break;
      const active=save.activeCombat, stage=journeyStage(save);
      assert(active?.status!=="party_lost","synthetic party lost");
      let cmd:CampaignRequest["command"]={type:"advance"}, who=host;
      if(save.phase==="chapter_complete"){
        cmd={type:"chapter",chapterId:getNextChapter(save.activeChapterId)!.id};
      }else if(active?.status==="active"){
        const actor=active.pendingAoo?active.combatants.find(c=>c.id===active.pendingAoo!.reactorId)!:currentActor(active);
        assert(actor.ownerId,"server should run monster turns");
        who=accounts.find(a=>a.id===actor.ownerId)!;
        assert(who,"must use actual owner account");
        cmd={type:"act",action:active.pendingAoo?{type:"aoo",actorId:actor.id}:chooseMonsterAction(active)};
      }else if(!active&&(save.phase==="chapter_intro"||stage?.kind==="encounter"))cmd={type:"start"};
      else if(stage?.kind==="choice")cmd={type:"choice",optionId:stage.options[0].id};
      await command(cid,who,cmd);
    }
    assert(actions<300,"bounded gameplay failed to reach checkpoint");
    console.log("Real HTTP game commands:",actions);
  }
  async function before(){
    const accounts=await Promise.all([0,1,2,3,4].map(register));
    const [a,b,c,,outsider]=accounts;
    const globalHero={...generateCharacter({classId:"fighter",raceId:"human",level:10,weaponId:"longsword",seed:43,name:"Global QA nivel 10"}),id:"pc_"+randomUUID()};
    await json("/api/characters",a.cookie,globalHero);
    const original=await global(globalHero.id);
    const {id:cid}=await json<{id:string}>("/api/coop",a.cookie,{key:randomUUID(),alias:"Host QA",title:"Coop QA Restart",characterId:globalHero.id,settings:{version:1,difficulty:"explorer",startingLevel:10}});
    await invite(cid,a,b);await invite(cid,a,c);
    await command(cid,a,{type:"delegate",userId:c.id,cohost:true});
    const s1=await command(cid,a,{type:"open"});
    await command(cid,b,{type:"join"});await command(cid,c,{type:"join"});
    await command(cid,b,{type:"roster",userIds:[a.id,b.id,c.id]},404);
    await command(cid,a,{type:"roster",userIds:[a.id,b.id,c.id]});
    const start=(await raw(cid)).save;
    assert.deepEqual(start.party.map(h=>h.level),[10,10,10]);
    assert.notEqual(start.party[0].id,original.id);
    await req("/api/coop/"+cid,outsider.cookie,undefined,404);
    await req("/api/coop/"+cid+"/stream",outsider.cookie,undefined,404);
    await progress(cid,a,accounts,s=>s.phase==="chapter_complete"&&s.completedChapterIds.includes("ch01-caravana-perdida"));
    const done=(await raw(cid)).save;
    assert.equal(done.phase,"chapter_complete");
    const grants=await rewards(cid);
    assert.equal(grants.length,3);
    assert(grants.every(r=>r.xp>=0&&start.party.some(h=>h.id===r.heroId)));
    await command(cid,a,{type:"close"});
    const closed=await view(cid,a);
    assert.equal(closed.session,null);
    assert.deepEqual(closed.party,done.party);
    assert.deepEqual(await global(original.id),original);
    const persisted:Fixture={cid,accounts:accounts.map(a=>({...a,cookie:""})),priorSessionId:s1.sessionId!,party:done.party,rewards:grants,rewardCount:grants.length,progress:closed.progress,globalHero:original,revision:closed.revision,savedAt:Date.now()};
    writeFileSync(statePath!,JSON.stringify(persisted),{mode:0o600});
    console.log("Phase 1 complete: three level-10 PCs completed Chapter 1 via HTTP, three settlement rows; session closed, global hero untouched.");
  }
  async function after(){
    const old:Fixture=JSON.parse(readFileSync(statePath!,"utf8"));
    const accounts=await Promise.all(old.accounts.map(login));
    const [a,b,c,d,outsider]=accounts,cid=old.cid;
    const resumed=await view(cid,a);
    assert.equal(resumed.revision,old.revision);
    assert.equal(resumed.session,null);
    assert.deepEqual(resumed.party,old.party);
    assert.deepEqual(resumed.progress,old.progress);
    assert.deepEqual(await rewards(cid),old.rewards);
    assert.deepEqual(await global(old.globalHero.id),old.globalHero);
    // Cohost resumes without owner; absent B does not join this session.
    const s2=await command(cid,c,{type:"open"});
    assert.notEqual(s2.sessionId,old.priorSessionId);
    await command(cid,a,{type:"join"});
    await invite(cid,c,d);await command(cid,d,{type:"join"});
    await req("/api/coop/"+cid,b.cookie,undefined,404);
    await req("/api/coop/"+cid+"/stream",b.cookie,undefined,404);
    await command(cid,d,{type:"close"},404);
    const beforeRoster=(await raw(cid)).save;
    await command(cid,c,{type:"roster",userIds:[a.id,c.id,d.id]});
    const party=(await raw(cid)).save.party;
    const newcomer=party.find(x=>x.ownerId===d.id)!;
    const retained=beforeRoster.party.filter(x=>x.ownerId===a.id||x.ownerId===c.id);
    assert.equal(newcomer.level,Math.min(...retained.map(h=>h.level)));
    assert.equal(newcomer.xp,xpForLevel(newcomer.level));
    assert.deepEqual(party.filter(x=>x.ownerId!==d.id),retained);
    assert.deepEqual(await rewards(cid),old.rewards);
    const absent=(await raw(cid)).members.find(m=>m.userId===b.id)!;
    assert.deepEqual(absent.hero,old.party.find(h=>h.ownerId===b.id));
    console.log("Phase 2: full checkpoint recovered after restart; cohost resumes; absent old PC saved; newcomer level and XP baseline correct, no retroactive reward.");
    await progress(cid,c,accounts,s=>s.activeChapterId==="ch02-moinho-abandonado"&&s.activeCombat?.status==="active");
    const battle=(await raw(cid)).save;
    assert.equal(battle.checkpoint!.partySnapshot.length,3);
    assert(!battle.activeCombat!.combatants.some(x=>x.ownerId===b.id));
    await command(cid,b,{type:"join"});
    await command(cid,c,{type:"roster",userIds:[a.id,b.id,c.id,d.id]},409);
    assert.deepEqual((await raw(cid)).save.activeCombat,battle.activeCombat);
    const bView=await view(cid,b);
    assert(!bView.party.some(h=>h.ownerId===b.id));
    const actor=currentActor(battle.activeCombat!);
    await command(cid,b,{type:"act",action:{type:"end-turn",actorId:actor.id}},404);
    await req("/api/coop/"+cid+"/stream",outsider.cookie,undefined,404);
    const presentBefore=await rewards(cid);
    await progress(cid,c,accounts,s=>s.activeCombat?.status==="party_won");
    const afterFight=await rewards(cid);
    assert.equal(afterFight.length,presentBefore.length+3);
    assert.deepEqual(afterFight.filter(r=>r.userId===b.id),old.rewards.filter(r=>(r as {userId:string}).userId===b.id));
    assert.deepEqual((await raw(cid)).members.find(m=>m.userId===b.id)!.hero,absent.hero);
    await command(cid,c,{type:"advance"});
    assert.equal((await raw(cid)).save.activeCombat,null);
    await command(cid,c,{type:"roster",userIds:[a.id,b.id,c.id,d.id]});
    const four=(await raw(cid)).save.party;
    assert.equal(four.length,4);
    assert.deepEqual(four.find(h=>h.ownerId===b.id),absent.hero);
    assert.deepEqual(await rewards(cid),afterFight);
    await progress(cid,c,accounts,s=>s.activeCombat?.status==="active"&&s.activeChapterId==="ch02-moinho-abandonado");
    const next=(await raw(cid)).save;
    assert.equal(next.checkpoint!.partySnapshot.length,4);
    assert.deepEqual(new Set(next.checkpoint!.partySnapshot.map(h=>h.ownerId)),new Set([a.id,b.id,c.id,d.id]));
    assert.deepEqual(await rewards(cid),afterFight);
    assert.deepEqual(await global(old.globalHero.id),old.globalHero);
    console.log("Midfight absent PC denied roster/actor, no retroactive reward. Returned between encounters with original sheet. Next encounter planned for 4, prior reward rows and global hero unchanged.");
    await captureActive(old,accounts);
  }
  async function captureActive(old?:Fixture,accounts?:Account[]){
    old??=JSON.parse(readFileSync(statePath!,"utf8")) as Fixture;
    accounts??=await Promise.all(old.accounts.map(login));
    const {save,c}=await raw(old.cid), visible=await view(old.cid,accounts[0]);
    assert(save.activeCombat?.status==="active");
    assert(visible.session);
    const active:ActiveFixture={cid:old.cid,accounts:accounts.map(a=>({...a,cookie:""})),sessionId:visible.session.id,combat:save.activeCombat,party:save.party,revision:c.revision,rewards:await rewards(old.cid),globalHero:old.globalHero};
    writeFileSync(statePath!+".active",JSON.stringify(active),{mode:0o600});
    console.log("Open combat snapshot captured before process restart (4 PCs).");
  }
  async function verifyActive(){
    const active:ActiveFixture=JSON.parse(readFileSync(statePath!+".active","utf8"));
    const accounts=await Promise.all(active.accounts.map(login));
    const {save,c}=await raw(active.cid);
    assert.equal(c.revision,active.revision);
    assert.deepEqual(save.activeCombat,active.combat);
    assert.deepEqual(save.party,active.party);
    assert.deepEqual(await rewards(active.cid),active.rewards);
    const visible=await view(active.cid,accounts[0]);
    assert.equal(visible.session?.id,active.sessionId);
    assert.equal(visible.revision,active.revision);
    const stream=await req("/api/coop/"+active.cid+"/stream",accounts[0].cookie);
    const reader=stream.body!.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value),new RegExp("^data: "+active.revision+"\\n\\n$"));
    await reader.cancel();
    const combat=save.activeCombat!;
    const actor=combat.pendingAoo?combat.combatants.find(c=>c.id===combat.pendingAoo!.reactorId)!:currentActor(combat);
    const owner=accounts.find(a=>a.id===actor.ownerId)!;
    assert(owner);
    const key=randomUUID();
    const cmd:CampaignRequest["command"]={type:"act",action:combat.pendingAoo?{type:"aoo",actorId:actor.id}:chooseMonsterAction(combat)};
    const receipt=await command(active.cid,owner,cmd,200,key,active.revision,active.sessionId);
    const after=(await raw(active.cid)).save,rewardAfter=await rewards(active.cid);
    assert(receipt.revision>active.revision);
    const replay=await command(active.cid,owner,cmd,200,key,active.revision,active.sessionId);
    assert.deepEqual(replay,receipt);
    assert.deepEqual((await raw(active.cid)).save,after);
    assert.deepEqual(await rewards(active.cid),rewardAfter);
    assert.deepEqual(await global(active.globalHero.id),active.globalHero);
    console.log("In-combat restart: exact session, revision, combat, party and rewards recovered; SSE resumed; real owner action accepted once, replay did not duplicate anything.");
  }

  if(phase==="before")await before();
  else if(phase==="after")await after();
  else if(phase==="snapshot-active")await captureActive();
  else await verifyActive();
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e instanceof Error?e.stack:String(e));process.exit(1)});
