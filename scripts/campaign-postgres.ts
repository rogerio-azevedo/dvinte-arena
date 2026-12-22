// Local integration exercise only. Never run against a deployed application.
import assert from "node:assert/strict";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  campaign,
  campaignEvent,
  campaignMember,
  campaignReward,
  campaignSession,
  character,
  user,
} from "@/lib/db/schema";
import {
  createCampaign,
  executeCampaign,
  myCampaigns,
  presence,
  requestEntry,
  readCampaign,
  type CampaignRequest,
} from "@/lib/server/campaign/store";
import { onlineInput } from "@/lib/server/campaign/input";
import { newHero, restore } from "@/lib/server/campaign/rules";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { currentActor } from "@/lib/rules/combat/engine";
import { xpForLevel } from "@/lib/rules/character";
import type { CombatAction } from "@/lib/rules/types";
import { planCampaignEncounter } from "@/lib/campaign/encounter";
import { getCampaignChapter } from "@/lib/campaign/valdoria";
import { journeyStage } from "@/lib/campaign/journey";

async function run() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.host, "127.0.0.1:56472");
  assert.equal(url.pathname, "/lobbyqa");
  assert.equal(url.search, "");
  assert.equal(url.username, "lobbyqa");
  const ids = Array.from({ length: 6 }, () => crypto.randomUUID() as string);
  const [a, b, c, d, e, f] = ids;
  await db.insert(user).values(
    ids.map((id) => ({
      id,
      name: "Synthetic",
      email: id + "@example.invalid",
    })),
  );
  const settings = {
    version: 1,
    difficulty: "explorer",
    startingLevel: 10,
  } as const;
  const create = () => createCampaign(a, "create", "fighter", settings);
  const [id, duplicate] = await Promise.all([create(), create()]);
  assert.equal(id, duplicate);
  await assert.rejects(createCampaign(a, "create", "rogue", settings), {
    code: "conflict",
  });
  const load = (actor = a) => readCampaign(actor, id);
  const request = async (
    actor: string,
    command: CampaignRequest["command"],
  ): Promise<CampaignRequest> => {
    const state = (await myCampaigns(actor)).find((row) => row.id === id)!;
    return {
      campaignId: id,
      expectedRevision: state.revision,
      sessionId: state.sessionId,
      key: crypto.randomUUID(),
      command,
    };
  };
  const send = async (actor: string, cmd: CampaignRequest["command"]) =>
    executeCampaign(actor, await request(actor, cmd));
  const invite = async (userId: string) => {
    await send(a, { type: "invite", userId });
    const token = (await myCampaigns(userId)).find(
      (r) => r.id === id,
    )?.inviteId;
    assert(token);
    await assert.rejects(load(userId), { code: "denied" });
    return token;
  };
  const enroll = async (userId: string) => {
    const inviteId = await invite(userId);
    await send(userId, { type: "accept", inviteId, classId: "fighter" });
    await assert.rejects(
      send(userId, { type: "accept", inviteId, classId: "fighter" }),
      { code: "denied" },
    );
  };
  const [firstRequest, same] = await Promise.all([
    requestEntry(e, id, "Echo"),
    requestEntry(e, id, "Echo"),
  ]);
  assert.deepEqual(firstRequest, same);
  assert.equal((await myCampaigns(e)).length, 0);
  await assert.rejects(presence(e, id, null), { code: "denied" });
  await assert.rejects(
    send(a, { type: "invite", userId: e, requestId: crypto.randomUUID() }),
    { code: "conflict" },
  );
  const token = await invite(e);
  await assert.rejects(
    executeCampaign(
      f,
      await request(e, { type: "accept", inviteId: token, classId: "fighter" }),
    ),
    { code: "denied" },
  );
  await send(a, { type: "revoke", userId: e });
  assert.equal((await myCampaigns(e)).length, 0);
  const expired = await invite(f);
  const expiredRequest = await request(f, {
    type: "accept",
    inviteId: expired,
    classId: "fighter",
  });
  await db
    .update(campaignMember)
    .set({ expiresAt: new Date(0) })
    .where(eq(campaignMember.userId, f));
  await assert.rejects(executeCampaign(f, expiredRequest), { code: "denied" });
  await enroll(b);
  await enroll(c);
  await assert.rejects(send(b, { type: "open" }), { code: "denied" });
  const raced = await Promise.allSettled(
    [
      await request(a, { type: "open" }),
      await request(a, { type: "open" }),
    ].map((r) => executeCampaign(a, r)),
  );
  assert.equal(raced.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    raced.filter((r) => r.status === "rejected" && r.reason.code === "conflict")
      .length,
    1,
  );
  const first = (await load()).session!.id;
  await assert.rejects(load(b), { code: "denied" });
  await assert.rejects(presence(b, id, first), { code: "conflict" });
  await send(b, { type: "join" });
  await send(c, { type: "join" });
  const revision = (await load()).revision;
  await send(c, { type: "join" });
  assert.equal((await load()).revision, revision);
  await assert.rejects(send(b, { type: "close" }), { code: "denied" });
  await assert.rejects(send(b, { type: "roster", userIds: [b] }), {
    code: "denied",
  });
  await send(a, { type: "delegate", userId: c, cohost: true });
  await send(a, { type: "roster", userIds: [a, b, c] });
  const storedMembers = () =>
    db.select().from(campaignMember).where(eq(campaignMember.campaignId, id));
  const getRow = async () =>
    (await db.select().from(campaign).where(eq(campaign.id, id)))[0];
  // Repeatable generated fighters for deterministic initiative and drops. No combat result is injected.
  async function fixture(i: number, uid: string) {
    const hero = newHero(
      { userId: uid, classId: "fighter", hero: null },
      10,
      "fixture-5-" + i,
      101 + i,
    );
    await db
      .update(campaignMember)
      .set({ hero })
      .where(
        and(eq(campaignMember.campaignId, id), eq(campaignMember.userId, uid)),
      );
  }
  for (const [i, uid] of [a, b, c].entries()) await fixture(i, uid);
  const advance = () => send(a, { type: "advance" });
  await advance();
  await advance();
  await send(a, { type: "start" });
  await assert.rejects(send(a, { type: "roster", userIds: [a, b] }), {
    code: "conflict",
  });
  await assert.rejects(send(a, { type: "retry" }), { code: "invalid" });
  let state = await load();
  const frozen = state.progress.checkpoint!;
  assert(frozen.plan?.adaptive);
  const rewards = () =>
    db.select().from(campaignReward).where(eq(campaignReward.campaignId, id));
  async function fight() {
    for (let turn = 0; turn < 160; turn++) {
      state = await load();
      const combat = state.progress.activeCombat!;
      if (combat.status !== "active") {
        assert.equal(combat.status, "party_won");
        return;
      }
      const reaction = combat.pendingAoo;
      const actor = reaction
        ? combat.combatants.find((u) => u.id === reaction.reactorId)!
        : currentActor(combat);
      assert(actor.ownerId);
      const action: CombatAction = reaction
        ? { type: "aoo", actorId: actor.id }
        : chooseMonsterAction(combat);
      const input = await request(actor.ownerId, { type: "act", action });
      const wire = onlineInput.safeParse({
        expectedRevision: input.expectedRevision,
        key: input.key,
        command: input.command,
        sessionId: input.sessionId,
      });
      assert(wire.success, wire.error?.message);
      const other = state.party.find(
        (h) => h.ownerId !== actor.ownerId,
      )!.ownerId!;
      await assert.rejects(executeCampaign(other, input), { code: "denied" });
      const act = () => executeCampaign(actor.ownerId!, input);
      const [r1, r2] = await Promise.all([act(), act()]);
      assert.deepEqual(r1, r2);
      assert.equal(r1.revision, state.revision + 1);
      assert.deepEqual(await act(), r1);
      await assert.rejects(
        executeCampaign(actor.ownerId, {
          ...input,
          command: { type: "advance" },
        }),
        { code: "conflict" },
      );
      await assert.rejects(
        executeCampaign(actor.ownerId, { ...input, key: crypto.randomUUID() }),
        { code: "conflict" },
      );
    }
    assert.fail("fight did not finish");
  }
  await fight();
  const winners = state.party;
  const receipts = await rewards();
  assert.equal(receipts.length, 3);
  assert(receipts.some((r) => r.loot.length > 0));
  winners.forEach((hero, i) => {
    const payment = receipts.find((r) => r.heroId === hero.id)!;
    assert(payment.xp > 0);
    assert.equal(hero.xp, frozen.partySnapshot[i].xp + payment.xp);
    assert.deepEqual(hero.bag, [
      ...(frozen.partySnapshot[i].bag ?? []),
      ...payment.loot,
    ]);
  });
  console.log(
    "First chapter paid once",
    receipts.map((r) => ({ xp: r.xp, items: r.loot.length })),
  );
  await advance();
  const chapterId = "ch02-moinho-abandonado";
  await send(a, { type: "chapter", chapterId });
  const end = await load();
  await send(a, { type: "close" });
  assert.equal((await load()).session, null);
  // Fixture of the previous online envelope, then an unknown format.
  const original = (await getRow()).snapshot;
  const setFormat = async (raw: unknown) =>
    db
      .update(campaign)
      .set({ snapshot: raw as typeof original })
      .where(eq(campaign.id, id));
  await setFormat({ ...original, format: 99 });
  await assert.rejects(load(), { code: "incompatible" });
  await assert.rejects(send(a, { type: "open" }), { code: "incompatible" });
  assert.equal((await getRow()).snapshot.format, 99);
  await setFormat({
    format: 0,
    activeUserIds: original.roster,
    progress: original.progress,
  });
  assert.deepEqual((await load()).progress, end.progress);
  await send(c, { type: "open" });
  assert.equal((await getRow()).snapshot.format, 1);
  await send(a, { type: "join" });
  await send(b, { type: "join" });
  const wrongSession = await request(a, { type: "close" });
  await assert.rejects(
    executeCampaign(a, { ...wrongSession, sessionId: first }),
    { code: "conflict" },
  );
  await enroll(d);
  await send(d, { type: "join" });
  assert.equal((await load(d)).hero, null);
  const proposed = await request(c, { type: "roster", userIds: [a, b, c, d] });
  const doubleRoster = await Promise.allSettled(
    [proposed, { ...proposed, key: crypto.randomUUID() }].map((input) =>
      executeCampaign(c, input),
    ),
  );
  assert.equal(doubleRoster.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    doubleRoster.filter(
      (r) => r.status === "rejected" && r.reason.code === "conflict",
    ).length,
    1,
  );
  const tomorrow = await load(d);
  assert.notEqual(tomorrow.session!.id, first);
  assert.equal(tomorrow.progress.activeChapterId, chapterId);
  assert.equal(tomorrow.progress.journeys![chapterId].stageId, "mill-arrival");
  assert.deepEqual(tomorrow.party.slice(0, 3), winners);
  assert.equal(tomorrow.hero?.level, 10);
  assert.equal(tomorrow.hero?.xp, xpForLevel(10));
  assert(!(await rewards()).some((r) => r.userId === d));
  await advance();
  await fixture(3, d);
  const prior = restore(
    (await getRow()).snapshot,
    (await load()).revision,
    await storedMembers(),
  );
  const stage = journeyStage(prior);
  assert(stage?.kind === "encounter");
  const budget = (size: number) =>
    planCampaignEncounter(
      getCampaignChapter(chapterId)!,
      prior.party.slice(0, size),
      1,
      stage.encounter,
      settings,
    ).adaptive!.budget;
  await send(a, { type: "start" });
  const second = await load();
  assert.equal(second.progress.checkpoint!.plan!.adaptive!.budget, budget(4));
  assert(budget(4) > budget(3));
  await enroll(e);
  await send(e, { type: "join" });
  assert.equal((await load(e)).hero, null);
  await assert.rejects(send(c, { type: "roster", userIds: [a, c, d, e] }), {
    code: "conflict",
  });
  await send(a, { type: "close" });
  await send(c, { type: "open" });
  assert.deepEqual(
    (await load(c)).progress.activeCombat,
    second.progress.activeCombat,
  );
  for (const uid of [a, b, d]) await send(uid, { type: "join" });
  await fight();
  const allRewards = await rewards();
  assert.equal(allRewards.length, 7);
  assert.equal(allRewards.filter((row) => row.userId === d).length, 1);
  assert.deepEqual(
    allRewards.filter((row) => row.userId === d)[0].encounterId,
    stage.encounter.id,
  );
  for (const payment of receipts)
    assert(
      allRewards.some(
        (r) =>
          r.encounterId === payment.encounterId &&
          r.heroId === payment.heroId &&
          r.xp === payment.xp,
      ),
    );
  assert(!(await rewards()).some((r) => r.userId === e));
  await advance();
  const priorB = (await load(b)).hero;
  await send(c, { type: "roster", userIds: [a, c, d] });
  assert.deepEqual((await load(b)).hero, priorB);
  await send(c, { type: "roster", userIds: [a, b, c, d] });
  assert.deepEqual((await load()).party[1], priorB);
  await advance();
  await send(c, { type: "choice", optionId: "accept" });
  const owner = receipts.find((r) =>
    r.loot.includes("cloak-resistance-1"),
  )!.userId;
  await send(owner, {
    type: "equipment",
    equipment: { action: "equip", itemId: "cloak-resistance-1" },
  });
  const equipped = (await load(owner)).hero;
  assert(Object.values(equipped!.gear!).includes("cloak-resistance-1"));
  await send(a, { type: "close" });
  const final = await load(owner);
  assert.deepEqual(final.hero, equipped);
  assert.equal(
    final.progress.journeys![chapterId].choices["mara-choice"],
    "accept",
  );
  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(campaignEvent)
    .where(eq(campaignEvent.campaignId, id));
  assert.equal(count.n, (await load()).revision);
  assert.equal(
    (
      await db
        .select()
        .from(campaignSession)
        .where(eq(campaignSession.campaignId, id))
    ).length,
    3,
  );
  assert.equal(
    (await db.select().from(character).where(eq(character.ownerId, a))).length,
    0,
  );
  console.log(
    "Campaign PostgreSQL checks passed",
    count.n,
    "revisions across 3 sessions",
  );
  await send(a, { type: "open" });
  for (const uid of [b, c, d]) await send(uid, { type: "join" });
  await send(a, { type: "start" });
  const fourth = await load();
  const fightState = fourth.progress.activeCombat!;
  const absent = fightState.pendingAoo
    ? fightState.combatants.find(
        (u) => u.id === fightState.pendingAoo!.reactorId,
      )!
    : currentActor(fightState);
  assert(absent.ownerId);
  const host = absent.ownerId === a ? c : a;
  const session = fourth.session!.id;
  await assert.rejects(send(host, { type: "pass" }), { code: "conflict" });
  const age = async () =>
    db
      .update(campaignMember)
      .set({ lastSeenAt: new Date(0) })
      .where(
        and(
          eq(campaignMember.campaignId, id),
          eq(campaignMember.userId, absent.ownerId!),
        ),
      );
  await db
    .update(campaignSession)
    .set({ turnSince: new Date(0) })
    .where(eq(campaignSession.id, session));
  await age();
  assert(
    (await presence(absent.ownerId, id, session)).online.includes(
      absent.ownerId,
    ),
  );
  await assert.rejects(send(host, { type: "pass" }), { code: "conflict" });
  await age();
  await assert.rejects(send(b, { type: "pass" }), { code: "denied" });
  const pass = await request(host, { type: "pass" });
  const [one, two] = await Promise.all([
    executeCampaign(host, pass),
    executeCampaign(host, pass),
  ]);
  assert.deepEqual(one, two);
  assert.equal(one.revision, fourth.revision + 1);
  assert.deepEqual((await load()).party, fourth.party);
  assert.equal((await rewards()).length, 7);
  await send(a, { type: "close" });
  console.log(
    "Fourth session: presence, grace period, authorized pass and idempotency OK",
  );
}
run()
  .catch((error) => {
    console.error(
      error.name,
      error.code ?? error.cause?.code,
      error.stack
        ?.split("\n")
        .filter(
          (s: string) => s.trim().startsWith("at ") && /campaign/.test(s),
        ),
    );
    process.exitCode = 1;
  })
  .finally(() => db.$client.end());
