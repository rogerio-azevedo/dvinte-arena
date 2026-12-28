import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { equipItemByInstance } from "@/lib/game/inventory";
import { applyEconomyCommand } from "@/lib/server/economy";
import { getLegalActions } from "@/lib/rules/combat/engine";
import { arenaPayload } from "../arena-payload";

const qaUrl = process.env.CLOAK_QA_DATABASE_URL?.trim();
function safeUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try { const u = new URL(raw); return u.hostname === "127.0.0.1" && u.pathname === "/dvinte_cloak_qa"; }
  catch { return false; }
}
const ORIGIN = "http://localhost:3000";
function request(path: string, cookie?: string, json?: unknown) {
  const headers = new Headers({host: "localhost:3000", origin: ORIGIN});
  if (cookie) headers.set("cookie", cookie);
  if (json !== undefined) headers.set("content-type", "application/json");
  return new NextRequest(ORIGIN + path, {method:"POST", headers,
    ...(json !== undefined ? {body: JSON.stringify(json)} : {})});
}

describe.skipIf(!safeUrl(qaUrl))("Manto do Deslocamento Maior – Arena Coop PG descartável", () => {
  test("start lobby, duas contas, POST real, retry e próxima etapa sem novo saldo e sem writeback", async () => {
    process.env.DATABASE_URL = qaUrl!;
    process.env.BETTER_AUTH_URL = ORIGIN;
    process.env.BETTER_AUTH_SECRET = "qa-cloak-runtime-secret-not-used-outside-fixture";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
    delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;

    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const auth = await import("@/app/api/auth/[...all]/route");
    const gmStore = await import("@/lib/server/gm-campaign/store");
    const lobbies = await import("@/lib/server/lobbies");
    const arenas = await import("@/lib/server/arenas");
    const actionRoute = await import("@/app/api/arena/[id]/action/route");
    const nextRoute = await import("@/app/api/arena/[id]/next/route");
    try {
      async function signup(name: string) {
        const res = await auth.POST(request("/api/auth/sign-up/email", undefined, {
          name, email: `${randomUUID()}@example.invalid`, password: "qa-only-password-2026",
        }));
        expect(res.status).toBe(200);
        const payload = await res.json() as {user: {id: string}};
        return {id: payload.user.id, cookie:res.headers.getSetCookie().map(c=>c.split(";")[0]!).join("; ")};
      }
      const [gm, a, b] = [await signup("Mestre QA"), await signup("Ramza QA"), await signup("Aliado QA")];
      const campaign = await gmStore.createGmCampaign(gm.id, {
        title:"Campanha sintética Manto", description:"QA descartável", alias:"Mestre",
        settings:{version:1, showEnemyHpToPlayers:false, allowPlayerFreeRoll:true, defaultAiDifficulty:"adventurer"},
      });
      await db.insert(schema.gmMember).values({campaignId:campaign.id, userId:a.id, role:"player", status:"active", alias:"Ramza QA"});
      const heroId = randomUUID();
      const base = {...generateCharacter({classId:"cleric", level:13, seed:42}), id:heroId, name:"Ramza QA",
        ownerId:a.id, goldCp:15_000_000};
      const purchased = applyEconomyCommand(base,{action:"buy", itemId:"cloak-of-displacement-major",quantity:1});
      if (!purchased.ok || !purchased.ledgerEntry?.instanceId) throw new Error("Não comprou manto.");
      const equipped = equipItemByInstance(purchased.build,{instanceId:purchased.ledgerEntry.instanceId,slot:"shoulders"});
      if (!equipped.ok) throw new Error(equipped.error);
      const hero = equipped.build;
      await db.insert(schema.gmHero).values({
        id:heroId, campaignId:campaign.id, ownerId:a.id, name:hero.name, classId:hero.classId, level:hero.level,
        build:hero, vitals:{currentHp:30,conditions:[],updatedAt:new Date().toISOString()},
      });
      const ally = {...generateCharacter({classId:"fighter", level:13, seed:43}), id:`pc_${randomUUID()}`, ownerId:b.id};
      await db.insert(schema.character).values({id:ally.id,ownerId:b.id,name:ally.name,raceId:ally.raceId,classId:ally.classId,
        level:ally.level,xp:ally.xp,build:ally});
      const before = await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId));
      const beforeAlly = await db.select().from(schema.character).where(eq(schema.character.id,ally.id));
      const room = await lobbies.createLobby(a.id,{name:"Treino Manto QA"});
      await lobbies.enterRoom(b.id,{code:room.code});
      await lobbies.changeRoom(a.id,room.id,"character",{heroRef:{kind:"campaign-hero",campaignId:campaign.id,heroId}});
      await lobbies.changeRoom(b.id,room.id,"character",{heroRef:{kind:"account-character",characterId:ally.id}});
      await lobbies.changeRoom(a.id,room.id,"ready");
      await lobbies.changeRoom(b.id,room.id,"ready");
      const started = await lobbies.changeRoom(a.id,room.id,"start");
      if (!("arenaId" in started) || !started.arenaId) throw new Error("Não criou arena.");
      const id = started.arenaId;
      const params = {params:Promise.resolve({id})};
      const original = (await arenas.loadArena(id))!;
      expect(original.progressionPolicy).toBe("sandbox");
      expect(original.combat.roundItemContext?.encounterId).toBe(`${id}:stage:1`);
      const wearer = original.participants.find(p=>p.userId===a.id)!;
      const instance = wearer.buildSnapshot.inventoryInstances!.find(i=>i.boundSlot==="shoulders")!.instanceId;
      expect(instance).not.toBe(purchased.ledgerEntry.instanceId);
      expect(original.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toEqual([]);

      // Wait for the simulated lobby countdown; actual initiative resolutions remain authenticated HTTP.
      for (const pending of original.combat.interactiveRolls?.pending ?? []) {
        pending.availableAtMs = Date.now()-1000;
      }
      expect((await arenas.saveArena(original)).ok).toBe(true);
      for (const pending of (await arenas.loadArena(id))!.combat.interactiveRolls?.pending ?? []) {
        const owner = pending.authorizedOwnerUserId===a.id ? a : b;
        const res = await actionRoute.POST(request(`/api/arena/${id}/action`,owner.cookie,
          {type:"resolve-roll",actorId:pending.actorId,rollRequestId:pending.id}),params);
        expect(res.status).toBe(200);
      }
      const ownTurn = (await arenas.loadArena(id))!;
      // Controlled fixture advances to wearer instead of betting on initiative order.
      ownTurn.combat.turnIndex=ownTurn.combat.initiative.findIndex(i=>i.id===wearer.instanceId);
      expect((await arenas.saveArena(ownTurn)).ok).toBe(true);
      const choice = getLegalActions(ownTurn.combat,wearer.instanceId).find(x=>x.type==="major-cloak-command")!;
      expect(choice).toBeDefined();
      const action = {...choice,actionId:"qa-cloak-activate",roundItemEncounterId:`${id}:stage:1`};
      const postAction = (cookie: string, value: typeof action) =>
        actionRoute.POST(request(`/api/arena/${id}/action`,cookie,value),params);
      expect((await postAction(b.cookie,action)).status).toBe(403);
      const extraLedger = {...action,roundItemContext:{ledgers:{}}};
      expect((await postAction(a.cookie,extraLedger)).status).toBe(409);
      const concurrent = await Promise.all([postAction(a.cookie,action),postAction(a.cookie,action)]);
      expect(concurrent.map(res=>res.status)).toContain(200);
      expect(concurrent.every(res=>res.status===200||res.status===409)).toBe(true);
      const consumed = (await arenas.loadArena(id))!;
      expect(consumed.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(1);
      expect((await postAction(a.cookie,action)).status).toBe(200);
      expect((await arenas.loadArena(id))!.version).toBe(consumed.version);
      expect((await postAction(b.cookie,action)).status).toBe(403);
      expect(arenaPayload(consumed,b.id).combat.roundItemContext).toBeUndefined();

      // Settle a synthetic victory to exercise the real stage transition.
      consumed.combat.status="party_won";
      expect((await arenas.saveArena(consumed)).ok).toBe(true);
      const next = await nextRoute.POST(request(`/api/arena/${id}/next`,a.cookie),params);
      expect(next.status).toBe(200);
      const stage2=(await arenas.loadArena(id))!;
      expect(stage2.stage).toBe(2);
      expect(stage2.combat.roundItemContext!.ledgers[instance]!.chargedRoundIds).toHaveLength(1);
      expect(stage2.combat.roundItemContext!.ledgers[instance]!.active).toBe(false);
      expect((await postAction(a.cookie,action)).status).toBe(409);
      expect((await arenas.loadArena(id))!.version).toBe(stage2.version);
      expect(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,heroId))).toEqual(before);
      expect(await db.select().from(schema.character).where(eq(schema.character.id,ally.id))).toEqual(beforeAlly);
    } finally {
      await db.$client.end();
    }
  }, 90000);
});
