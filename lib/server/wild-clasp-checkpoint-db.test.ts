import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";

const sessionUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/session", () => ({ getSessionUser: sessionUser }));

const QA_DB_URL = process.env.WILD_CLASP_QA_DATABASE_URL?.trim();
function isLocalQa(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return ["127.0.0.1", "localhost", "::1"].includes(url.hostname) && url.pathname.includes("_qa");
  } catch {
    return false;
  }
}
describe.skipIf(!isLocalQa(QA_DB_URL))("Wilding Clasp global — checkpoint e isolamento em PG descartável", () => {
  it("protege dono, snapshot ativo e sandbox; só prende/solta no checkpoint global", async () => {
    if (!QA_DB_URL || !isLocalQa(QA_DB_URL)) throw new Error("Exige DB QA loopback");
    process.env.DATABASE_URL = QA_DB_URL;
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { changeEquipment } = await import("./equipment");
    const { applyEconomyCommand } = await import("./economy");
    const { getWildingClaspBindings } = await import("@/lib/rules/wild-shape-equipment");
    const suffix = randomUUID();
    const owner = `qa-owner-${suffix}`;
    const other = `qa-other-${suffix}`;
    const id = `qa-summit-${suffix}`;
    const arenaId = `qa-arena-${suffix}`;
    const sandboxId = `qa-sandbox-${suffix}`;
    const gmCampaignId = randomUUID();
    const gmHeroId = randomUUID();
    const base: CharacterBuild = {
      id, ownerId: owner, name: "Summit sintético", raceId: "human", classId: "druid", level: 8,
      alignment: "NB", baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 16, cha: 10 },
      levelScores: { wis: 2 }, skillRanks: {}, feats: ["natural-spell"], weaponId: "quarterstaff",
      armorId: "leather", shieldId: null, gear: { neck: "periapt-wisdom-4" }, spells: ["barkskin"], xp: 28000,
      goldCp: 1_000_000,
    };
    const bought = applyEconomyCommand(base, { action: "buy", itemId: "wilding-clasp", quantity: 1 });
    expect(bought.ok).toBe(true);
    if (!bought.ok) throw new Error(bought.error);
    const initial = bought.build;
    const { buildSandboxSnapshot } = await import("./arena-sandbox/snapshot");
    const { startArenaCombat } = await import("@/lib/game/arena-session");
    const sandboxBuild = buildSandboxSnapshot({ sourceBuild: initial, ownerId: owner });
    const sandboxCombat = startArenaCombat({ builds: [sandboxBuild], stage: 1, seed: 43, difficulty: "adventurer" }).combat;
    const read = async () => (await db.select().from(schema.character).where(eq(schema.character.id, id)))[0]!.build;
    const snapshot = async (a: string) => (await db.select().from(schema.arenaParticipant).where(eq(schema.arenaParticipant.arenaId, a)))[0]!.buildSnapshot;
    const fight = { status: "active", round: 1, turnIndex: 0, combatants: [], log: [] } as unknown as typeof schema.arena.$inferInsert.combat;
    await db.insert(schema.user).values([
      { id: owner, name: "QA owner", email: `${owner}@qa.invalid` },
      { id: other, name: "QA other", email: `${other}@qa.invalid` },
    ]);
    try {
      await db.insert(schema.character).values({ id, ownerId: owner, name: base.name, raceId: base.raceId, classId: base.classId, level: base.level, xp: base.xp, build: initial });
      await db.insert(schema.arena).values([
        { id: arenaId, mode: "multiplayer", progressionPolicy: "legacy-persistent", stage: 1, seed: 42, title: "QA old fight", combat: fight, status: "active", actionLog: [] },
        { id: sandboxId, mode: "multiplayer", progressionPolicy: "sandbox", stage: 1, seed: 43, title: "QA sandbox", combat: sandboxCombat, status: "active", actionLog: [] },
      ]);
      await db.insert(schema.arenaParticipant).values([
        { arenaId, userId: owner, characterId: id, sourceCharacterId: id, sourceKind: "account-character", instanceId: id, buildSnapshot: initial },
        { arenaId: sandboxId, userId: owner, characterId: null, sourceCharacterId: id, sourceKind: "account-character", instanceId: sandboxBuild.id, buildSnapshot: sandboxBuild },
      ]);
      const attach = { action: "attach-clasp" as const, targetSlot: "neck" as const };
      const blocked = await changeEquipment(owner, id, attach);
      expect(blocked).toMatchObject({ ok: false, status: 409 });
      expect(blocked.ok ? "" : blocked.error).toContain(`/arena/${arenaId}`);
      const denied = await changeEquipment(other, id, attach);
      expect(denied).toMatchObject({ ok: false, status: 403 });
      expect(JSON.stringify(denied)).not.toContain(arenaId);
      expect(await read()).toEqual(initial);
      expect(await snapshot(arenaId)).toEqual(initial);
      await db.update(schema.arena).set({ status: "party_lost" }).where(eq(schema.arena.id, arenaId));
      const attached = await changeEquipment(owner, id, attach);
      expect(attached.ok).toBe(true);
      if (!attached.ok) throw new Error(attached.error);
      expect(getWildingClaspBindings(attached.character)).toHaveLength(1);
      expect(await read()).toEqual(attached.character);
      expect(await snapshot(arenaId)).toEqual(initial);
      expect(await snapshot(sandboxId)).toEqual(sandboxBuild);
      await db.update(schema.arena).set({ status: "active" }).where(eq(schema.arena.id, arenaId));
      const detach = { action: "detach-clasp" as const, targetSlot: "neck" as const };
      expect(await changeEquipment(owner, id, detach)).toMatchObject({ ok: false, status: 409 });
      expect(await read()).toEqual(attached.character);
      await db.update(schema.arena).set({ status: "party_lost" }).where(eq(schema.arena.id, arenaId));
      const detached = await changeEquipment(owner, id, detach);
      expect(detached.ok).toBe(true);
      if (!detached.ok) throw new Error(detached.error);
      expect(getWildingClaspBindings(detached.character)).toHaveLength(0);
      expect(detached.character.goldCp).toBe(initial.goldCp);
      expect(await snapshot(arenaId)).toEqual(initial);
      expect(await snapshot(sandboxId)).toEqual(sandboxBuild);


      // Actual Sandbox HTTP route: session identity mocked, all participant/DB/CAS
      // checks real. It may update only its temporary build between stages.
      const flagBefore = process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED;
      process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
      try {
        const route = await import("@/app/api/arena/[id]/equipment/route");
        const request = (command: typeof attach | typeof detach) => new Request("http://localhost/api/arena/qa/equipment", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(command),
        });
        const ctx = { params: Promise.resolve({ id: sandboxId }) };
        sessionUser.mockResolvedValue({ id: owner, name: "QA owner", email: `${owner}@qa.invalid` });
        expect((await route.POST(request(attach), ctx)).status).toBe(409);
        await db.update(schema.arena).set({ status: "party_won", combat: { ...sandboxCombat, status: "party_won" } }).where(eq(schema.arena.id, sandboxId));
        sessionUser.mockResolvedValue({ id: other, name: "QA other", email: `${other}@qa.invalid` });
        expect((await route.POST(request(attach), ctx)).status).toBe(404);
        sessionUser.mockResolvedValue({ id: owner, name: "QA owner", email: `${owner}@qa.invalid` });
        const response = await route.POST(request(attach), ctx);
        expect(response.status).toBe(200);
        expect(getWildingClaspBindings(await snapshot(sandboxId))).toHaveLength(1);
        expect(await read()).toEqual(detached.character);
        expect((await route.POST(request(detach), ctx)).status).toBe(200);
        expect(getWildingClaspBindings(await snapshot(sandboxId))).toHaveLength(0);
        expect(await read()).toEqual(detached.character);
      } finally {
        if (flagBefore === undefined) delete process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED;
        else process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = flagBefore;
      }

      // GM hero writes only to the isolated campaign row and honor member/target.
      const { DEFAULT_GM_CAMPAIGN_SETTINGS } = await import("@/lib/game/gm-campaign/types");
      const { changeCampaignHeroEquipment } = await import("./gm-campaign/artifacts-store");
      await db.insert(schema.gmCampaign).values({
        id: gmCampaignId, ownerId: other, title: "QA Wild", settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      await db.insert(schema.gmMember).values([
        { campaignId: gmCampaignId, userId: other, role: "gm", alias: "QA GM" },
        { campaignId: gmCampaignId, userId: owner, role: "player", alias: "QA player" },
      ]);
      const gmBuild = { ...initial, id: gmHeroId };
      await db.insert(schema.gmHero).values({
        id: gmHeroId, campaignId: gmCampaignId, ownerId: owner, name: gmBuild.name, classId: gmBuild.classId,
        level: gmBuild.level, build: gmBuild, vitals: { currentHp: 40, maxHpSnapshot: 40, conditions: [], updatedAt: new Date().toISOString() },
      });
      await expect(changeCampaignHeroEquipment(owner, gmCampaignId, { ...attach, heroId: randomUUID() })).rejects.toThrow(/herói não encontrado/i);
      await expect(changeCampaignHeroEquipment("qa-outsider", gmCampaignId, { ...attach, heroId: gmHeroId })).rejects.toThrow();
      const gmAttached = await changeCampaignHeroEquipment(owner, gmCampaignId, { ...attach, heroId: gmHeroId });
      expect(getWildingClaspBindings(gmAttached.build)).toHaveLength(1);
      expect(gmAttached.heroId).toBe(gmHeroId);
      expect(await read()).toEqual(detached.character);
      const gmDetached = await changeCampaignHeroEquipment(owner, gmCampaignId, { ...detach, heroId: gmHeroId });
      expect(getWildingClaspBindings(gmDetached.build)).toHaveLength(0);
      expect(await read()).toEqual(detached.character);
    } finally {
      await db.delete(schema.gmHero).where(eq(schema.gmHero.campaignId, gmCampaignId));
      await db.delete(schema.gmMember).where(eq(schema.gmMember.campaignId, gmCampaignId));
      await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, gmCampaignId));
      await db.delete(schema.arena).where(eq(schema.arena.id, arenaId));
      await db.delete(schema.arena).where(eq(schema.arena.id, sandboxId));
      await db.delete(schema.character).where(eq(schema.character.id, id));
      await db.delete(schema.user).where(eq(schema.user.id, owner));
      await db.delete(schema.user).where(eq(schema.user.id, other));
    }
  });
});
