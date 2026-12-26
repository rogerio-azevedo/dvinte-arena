/**
 * HTTP acceptance smoke on a disposable, already migrated local Postgres.
 * Fixture creation uses normal store calls; all live commands, auth, snapshots,
 * SSE and membership revocation use the actual HTTP routes.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { GmEncounterDraft, GmSessionCommand, GmSessionSnapshot, PlayerSessionSnapshot } from "../lib/game/gm-campaign/types";
import { generateCharacter } from "../lib/game/generate-character";
import { currentActor } from "../lib/rules/combat/engine";

const origin = "http://127.0.0.1:3478";
assert.equal(process.env.BETTER_AUTH_URL, origin);
assert.equal(new URL(process.env.DATABASE_URL!).href, "postgresql://lobbyqa@127.0.0.1:56472/lobbyqa");

async function request(path: string, cookie = "", method = "GET", data?: object) {
  return fetch(origin + path, {
    method, headers: { origin, cookie, "content-type": "application/json" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
}
async function json<T>(path: string, cookie = "", method = "GET", data?: object, status = 200): Promise<T> {
  const r = await request(path, cookie, method, data);
  assert.equal(r.status, status, path + " " + (await r.clone().text()).slice(0, 240));
  return r.json() as Promise<T>;
}
type Account = { id: string; cookie: string; email: string; password: string };
function cookies(r: Response) { return r.headers.getSetCookie().map(v => v.split(";")[0]).join("; "); }
async function account(name: string): Promise<Account> {
  const email = randomUUID() + "@example.invalid", password = randomUUID();
  const r = await request("/api/auth/sign-up/email", "", "POST", {name, email, password});
  assert.equal(r.status, 200);
  const { user } = await r.json();
  return { id: user.id, cookie: cookies(r), email, password };
}
async function logInAgain(a: Account) {
  const r = await request("/api/auth/sign-in/email", "", "POST", { email: a.email, password: a.password });
  assert.equal(r.status, 200);
  return cookies(r);
}
async function run() {
  // Import server only after the hard safety guard above.
  const store = await import("../lib/server/gm-campaign/store");
  const chars = await import("../lib/server/characters");
  const [gm, a, b, outsider] = await Promise.all(["GM QA", "PC A", "PC B", "Intruso QA"].map(account));
  const campaign = await store.createGmCampaign(gm.id, {
    title: "Mesa QA Persistência", description: "Fixture sintética sem progresso real", alias: "Mestre",
    settings: {
      version: 1, showEnemyHpToPlayers: false, allowPlayerFreeRoll: true, defaultAiDifficulty: "adventurer",
      absenceControlPolicy: {
        allowTemporaryControl: true, allowGmManual: true, allowLocalAi: true, allowExternalCopilot: false,
        defaultResources: { allowConsumables: false, allowSpellSlots: false, allowDailyAbilities: false, allowArtifactPowers: false },
        returnBehavior: "auto_return",
      },
    },
  });
  const cid = campaign.id;
  const invite = await store.createGmInvite(gm.id, cid, { expiresInHours: 24, maxUses: 2 });
  const builds = [a,b].map((p,i) => ({...generateCharacter({ classId: "fighter", raceId: "human", level: 5, weaponId: "longsword", seed: i+12, name: "PC Sintético " + i }), id: randomUUID(), owner: p}));
  const heroes = await Promise.all(builds.map(async ({owner,...build}) => {
    const saved = await chars.upsertCharacter(owner.id, build);
    assert(saved.ok);
    return store.acceptGmInvite(owner.id, owner.email, invite.token, {alias: owner === a ? "PC A" : "PC B", characterId: build.id});
  }));
  const heroA = heroes[0].heroId!, heroB = heroes[1].heroId!;
  const draft: GmEncounterDraft = {
    schemaVersion: 1, title: "Encontro QA Persistência", objective: "Homologar sessão", publicDescription: "Sala de treinamento",
    privateNotes: "QA_NOTA_SECRETA_" + randomUUID(),
    mapRef: {kind:"blank",mode:"grid",width:14,height:10}, mapPresetId:"blank:grid:14x10", aiDifficulty:"adventurer",
    units: [
      { unitId:"visible-orc", label:"Orc visível", source:{kind:"srd",templateId:"orc"}, team:"monsters", position:{x:10,y:2}, control:"auto"},
      { unitId:"hidden-orc", label:"QA_REFORCO_OCULTO_" + randomUUID(), privateNotes:"QA_NOTA_UNIDADE_" + randomUUID(), source:{kind:"srd",templateId:"orc"}, team:"monsters", position:{x:11,y:7}, control:"auto", hidden:true},
    ],
    partySpawns:[{x:2,y:2},{x:2,y:5}],
  };
  const saved = await store.saveGmEncounterDraft(gm.id,cid,draft);
  const published = await store.publishGmEncounter(gm.id,cid,saved.id);
  const opened = await store.openGmSession(gm.id,cid,{title:"Sessão QA",mapRef:{kind:"blank",mode:"grid",width:14,height:10}});
  const sid=opened.sessionId, base=`/api/mesa/${cid}/sessoes/${sid}`;
  const snapGM = (cookie=gm.cookie) => json<GmSessionSnapshot>(base+"/snapshot",cookie);
  const snapPlayer = (cookie: string) => json<PlayerSessionSnapshot>(base+"/snapshot",cookie);
  const send = (cookie:string, revision:number, command:GmSessionCommand, idempotencyKey=randomUUID(), status=200) =>
    json<{revision:number}>(base+"/commands",cookie,"POST",{expectedRevision:revision,idempotencyKey,command},status);
  const gmCmd = async (command:GmSessionCommand) => send(gm.cookie,(await snapGM()).revision,command);
  const heartbeat = (p:Account,status:"active"|"leave") => json(base+"/presence",p.cookie,"POST",{clientTabId:"qa_"+p.id,status,visibilityState:status==="leave"?"hidden":"visible"});
  await Promise.all([heartbeat(a,"active"),heartbeat(b,"active")]);
  await gmCmd({type:"start_encounter",revisionId:published.revisionId,seed:20261226});
  const secret="QA_ROLAGEM_SECRETA_"+randomUUID(), whisper="QA_SUSSURRO_"+randomUUID();
  await gmCmd({type:"roll_check",check:{mode:"dice",expr:"1d20",label:secret,visibility:"gm-secret"}});
  await gmCmd({type:"session_send_message",style:"whisper",text:whisper,audienceUserIds:[a.id]});
  const gmSnap=await snapGM(), playerA=await snapPlayer(a.cookie), playerB=await snapPlayer(b.cookie);
  assert(JSON.stringify(gmSnap).includes(secret));
  assert(JSON.stringify(playerA).includes(whisper));
  for(const p of [playerA,playerB]){
    const raw=JSON.stringify(p);
    for (const s of [secret,draft.privateNotes!,draft.units[1].label,draft.units[1].privateNotes!]) assert(!raw.includes(s),"secret leaked");
    assert.equal(p.encounter!.combat.seed,0); assert.equal(p.encounter!.combat.rngState,0);
  }
  assert(!JSON.stringify(playerB).includes(whisper),"private whisper leaked");
  assert.equal((await request(base+"/snapshot",outsider.cookie)).status,404);
  assert.equal((await request(base+"/stream",outsider.cookie)).status,404);
  console.log("HTTP secrecy: hidden unit, private notes, secret roll and private whisper isolated; seed/RNG redacted; outsider denied.");
  // Race of two independent GM requests using the same persisted revision; replay one idempotency key.
  const rev=(await snapGM()).revision,key1=randomUUID(),key2=randomUUID();
  const responses=await Promise.all([key1,key2].map((k,i)=>request(base+"/commands",gm.cookie,"POST",{expectedRevision:rev,idempotencyKey:k,command:{type:"session_send_message",style:"narration",text:"Mensagem QA corrida "+i}})));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const winner=responses.findIndex(r=>r.status===200), winnerKey=[key1,key2][winner];
  await send(gm.cookie,rev,{type:"session_send_message",style:"narration",text:"Mensagem QA corrida "+winner},winnerKey);
  assert.equal((await snapGM()).events.filter(e=>e.summary.includes("Mensagem QA corrida")).length,1);
  console.log("Concurrent GM commands: exactly one accepted and replay idempotent.");
  // Advance natural turns; never mutate the stored initiative.
  for(let i=0;i<6;i++){
    const s=await snapGM(),actor=currentActor(s.encounter!.combat);
    if(actor.id===heroA) break;
    if(actor.id===heroB) await send(b.cookie,s.revision,{type:"combat_action",action:{type:"end-turn",actorId:heroB}});
    else await send(gm.cookie,s.revision,{type:"ai_play_unit_turn",actorId:actor.id});
  }
  assert.equal(currentActor((await snapGM()).encounter!.combat).id,heroA);
  await json(`/api/mesa/${cid}/absence-preference`,a.cookie,"PATCH",{
    allowGmManual:true,allowLocalAi:true,resources:{allowConsumables:false,allowSpellSlots:false,allowDailyAbilities:false,allowArtifactPowers:false},preferredAiTactic:"defensive"
  });
  await heartbeat(a,"leave");
  const abs=await snapGM();
  assert.equal(abs.members.find(m=>m.userId===a.id)?.presenceState,"absent");
  const lease=await json<{revision:number;lease:{id:string}}>(base+"/pc-control",gm.cookie,"POST",{
    combatantId:heroA,controller:"game_ai",reason:"Jogador sintético ausente",scopeKind:"until_return",aiTactic:"defensive",expectedRevision:abs.revision,idempotencyKey:randomUUID()
  });
  await send(gm.cookie,lease.revision,{type:"combat_action",action:{type:"end-turn",actorId:heroA}},randomUUID(),409);
  await send(gm.cookie,lease.revision,{type:"ai_play_unit_turn",actorId:heroA});
  const afterAi=await snapGM();
  assert.notEqual(currentActor(afterAi.encounter!.combat).id,heroA);
  assert(afterAi.activePcControlLeases?.some(l=>l.id===lease.lease.id));
  await heartbeat(a,"active");
  assert.equal((await snapGM()).activePcControlLeases?.length,0);
  const afterReturn=await snapPlayer(a.cookie);
  assert(afterReturn.recentlyReclaimedNotices?.length);
  console.log("Local AI operated one natural turn while absent; manual mode rejected; owner return reclaimed active lease.");
  const beforePause=await snapGM();
  await gmCmd({type:"pause_session",reason:"Intervalo QA"});
  const paused=await snapGM();
  assert.equal(paused.phase,"paused");
  assert.deepEqual(paused.encounter!.combat,beforePause.encounter!.combat);
  const gmNewCookie=await logInAgain(gm), aNewCookie=await logInAgain(a);
  const reconnect=await snapGM(gmNewCookie), playerReconnect=await snapPlayer(aNewCookie);
  assert.equal(reconnect.revision,paused.revision);
  assert.deepEqual(reconnect.encounter!.combat,paused.encounter!.combat);
  assert.equal(playerReconnect.phase,"paused");
  await send(aNewCookie,paused.revision,{type:"resume_session"},randomUUID(),409);
  await send(gmNewCookie,paused.revision,{type:"resume_session"});
  const resumed=await snapGM(gmNewCookie);
  assert.equal(resumed.phase,"combat");
  assert.deepEqual(resumed.encounter!.combat,paused.encounter!.combat);
  console.log("Pause, independent new logins, GM-only resume: exact combat state preserved.");
  const stream=await request(base+"/stream",b.cookie);
  assert.equal(stream.status,200);
  const reader=stream.body!.getReader();
  const initial=await reader.read();
  assert.match(new TextDecoder().decode(initial.value),/^data: \d+\n\n$/);
  await json(`/api/mesa/${cid}/members`,gmNewCookie,"DELETE",{userId:b.id});
  const end=await reader.read();
  assert.equal(end.done,true,"Revoked SSE must terminate on next tick");
  assert.equal((await request(base+"/snapshot",b.cookie)).status,404);
  assert.equal((await request(base+"/stream",b.cookie)).status,404);
  console.log("Membership revoked on real HTTP; open SSE closed and subsequent snapshot/SSE unavailable.");
}
run().then(()=>process.exit(0)).catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exit(1)});
