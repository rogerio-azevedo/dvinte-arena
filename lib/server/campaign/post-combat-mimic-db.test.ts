import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, test } from "vitest";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { startCampNightWatch } from "@/lib/campaign/camp";
import { advanceJourneyEncounter, advanceJourneyScene, chooseJourneyOption, journeyStage } from "@/lib/campaign/journey";
import { buildPilotRoster } from "@/lib/campaign/party";
import { moveHeroInPostCombat } from "@/lib/campaign/post-combat";
import { CH05_STRONGBOX_INTERACTABLE_ID, CH05_STRONGBOX_MIMIC_REWARD_KEY } from "@/lib/campaign/post-combat-mimic";
import { configureCampaign, createInitialCampaignSave, openChapterIntro, startChapterCombat, updateActiveCombat } from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";

const url = process.env.MIMIC_QA_DATABASE_URL?.trim();
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const chest = CH05_STRONGBOX_INTERACTABLE_ID;

function settle(save: CampaignSaveV1, won: boolean, now: string): CampaignSaveV1 {
  const c = structuredClone(save.activeCombat!);
  for (const unit of c.combatants) {
    if (unit.team === (won ? "monsters" : "party")) {
      unit.hp = -10;
      unit.conditions = ["dead"];
    }
  }
  c.status = won ? "party_won" : "party_lost";
  return updateActiveCombat(save, c, now);
}

function fixture(owners: string[], now: string): CampaignSaveV1 {
  const party = buildPilotRoster(4).slice(0, 2).map((h, i) => ({ ...structuredClone(h), ownerId: owners[i]! }));
  let save = configureCampaign(createInitialCampaignSave(party, now), { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: 4 }, now);
  const completed = [FIRST_CHAPTER_ID, "ch02-moinho-abandonado", "ch03-minas-de-cobre", CH4];
  save = { ...save, party, prologueCompleted: true, phase: "chapter_complete", activeChapterId: CH4,
    completedChapterIds: completed, claimedRewards: Object.fromEntries(completed.map(id => [id, { chapterId: id, grantedAt: now, storyXpEach: 0, milestoneTitle: id, clueItems: [] }])) };
  save = openChapterIntro(save, CH5, now);
  save = startCampNightWatch(save, now);
  save = advanceJourneyEncounter(settle(startChapterCombat(save, CH5, now), true, now), now);
  save = advanceJourneyScene(save, now);
  save = chooseJourneyOption(save, "route-blockade", now);
  save = advanceJourneyEncounter(settle(startChapterCombat(save, CH5, now), true, now), now);
  save = chooseJourneyOption(save, "prioritize-trail", now);
  expect(journeyStage(save)?.id).toBe("bridge-captain");
  save = startChapterCombat(save, CH5, now);
  save.activeCombat!.combatants.find(h => h.id === party[0]!.id)!.hp = 2;
  save = settle(save, true, now);
  save = moveHeroInPostCombat(save, party[0]!.id, { x: 13, y: 5 }, Date.parse(now), now);
  save = moveHeroInPostCombat(save, party[1]!.id, { x: 13, y: 6 }, Date.parse(now), now);
  return save;
}

describe.skipIf(!url)("Mímico Co-op — PostgreSQL descartável", () => {
  let db: typeof import("@/lib/db/client").db;
  let schema: typeof import("@/lib/db/schema");
  let store: typeof import("@/lib/server/campaign/store");
  let rules: typeof import("@/lib/server/campaign/rules");
  beforeAll(async () => {
    if (!url || !["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname)) throw new Error("MIMIC_QA_DATABASE_URL deve ser loopback descartável");
    process.env.DATABASE_URL = url;
    db = (await import("@/lib/db/client")).db;
    schema = await import("@/lib/db/schema");
    store = await import("@/lib/server/campaign/store");
    rules = await import("@/lib/server/campaign/rules");
  });
  test("duas contas, clique simultâneo CAS, replay, sigilo, derrota/retry, vitória única e legado", async () => {
    const owners = [randomUUID(), randomUUID()];
    const now = new Date().toISOString();
    const save = fixture(owners, now);
    const id = randomUUID(), sessionId = randomUUID();
    await db.insert(schema.user).values(owners.map((o, i) => ({ id: o, name: "QA " + i, email: o + "@qa.invalid" })));
    await db.insert(schema.campaign).values({ id, title: "QA Mímico", ownerId: owners[0]!, creationKey: randomUUID(), revision: save.revision, snapshot: rules.snapshot(save) });
    await db.insert(schema.campaignMember).values(save.party.map(hero => ({ campaignId: id, userId: hero.ownerId!, hero, classId: hero.classId, acceptedAt: new Date(), lastSeenAt: new Date() })));
    await db.insert(schema.campaignSession).values({ id: sessionId, campaignId: id, openedBy: owners[0]!, participants: owners, turnSince: new Date() });
    const read = async () => {
      const [row] = await db.select().from(schema.campaign).where(eq(schema.campaign.id, id));
      const members = await db.select().from(schema.campaignMember).where(eq(schema.campaignMember.campaignId, id));
      return rules.restore(row!.snapshot, row!.revision, members);
    };
    const persist = async (s: CampaignSaveV1) => {
      await db.transaction(async tx => {
        await tx.update(schema.campaign).set({ snapshot: rules.snapshot(s), revision: s.revision }).where(eq(schema.campaign.id, id));
        for (const hero of s.party) await tx.update(schema.campaignMember).set({ hero }).where(and(eq(schema.campaignMember.campaignId, id), eq(schema.campaignMember.userId, hero.ownerId!)));
      });
    };
    // Seed sintético replayável, servidor real de sessões/comandos a partir da vitória do Capitão.
    const beforePayload = await store.readCampaign(owners[1]!, id);
    expect(JSON.stringify(beforePayload.progress)).not.toMatch(/strongbox-mimic|retrySnapshot|Mímico/i);
    const before = await read();
    const revision = before.revision;
    const reqs = owners.map(() => ({ campaignId: id, sessionId, expectedRevision: revision, key: randomUUID(), command: { type: "explore-interact", targetId: chest } as const }));
    const concurrent = await Promise.allSettled(owners.map((owner, i) => store.executeCampaign(owner, reqs[i]!)));
    const winner = concurrent.findIndex(r => r.status === "fulfilled");
    expect(winner).toBeGreaterThanOrEqual(0);
    expect(concurrent.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(concurrent[1 - winner]).toMatchObject({ status: "rejected", reason: { code: "conflict" } });
    const result = concurrent[winner]!;
    if (result.status !== "fulfilled") throw Error("no winner");
    expect(await store.executeCampaign(owners[winner]!, reqs[winner]!)).toEqual(result.value);
    let active = await read();
    expect(active.activeCombat?.combatants.filter(c => c.team === "monsters" && c.templateId === "mimic")).toHaveLength(1);
    expect(active.party.map(h => h.goldCp)).toEqual(before.party.map(h => h.goldCp));
    expect(active.party.map(h => h.bag)).toEqual(before.party.map(h => h.bag));
    expect(active.partyVitals?.[before.party[0]!.id]?.currentHp).toBe(2);
    expect(active.postCombat?.secondaryEncounter?.initiatorHeroId).toBe(before.party[winner]!.id);
    const afterPayload = await store.readCampaign(owners[1]!, id);
    expect(afterPayload.progress.postCombat?.secondaryEncounter?.status).toBe("active");
    expect(afterPayload.progress.postCombat?.secondaryEncounter?.retrySnapshot).toBeUndefined();
    expect(afterPayload.progress.postCombat?.secondaryEncounter?.seed).toBe(0);
    await expect(store.executeCampaign(owners[1]!, { campaignId: id, sessionId, expectedRevision: active.revision, key: randomUUID(), command: { type: "advance" } })).rejects.toMatchObject({ code: "denied" });
    // Injeta desfecho de batalha apenas no banco efêmero, pelo mesmo adapter canônico.
    const defeated = settle(active, false, now);
    expect(defeated.party.map(h => h.goldCp)).toEqual(before.party.map(h => h.goldCp));
    await persist(defeated);
    expect((await read()).postCombat?.secondaryEncounter?.status).toBe("defeated");
    await store.executeCampaign(owners[0]!, { campaignId: id, sessionId, expectedRevision: defeated.revision, key: randomUUID(), command: { type: "retry" } });
    active = await read();
    expect(active.postCombat?.secondaryEncounter?.attempt).toBe(2);
    expect(active.activeCombat?.combatants.find(h => h.id === before.party[0]!.id)?.hp).toBe(2);
    const won = settle(active, true, now);
    await persist(won);
    const finalSave = await read();
    expect(finalSave.party[winner]!.goldCp).toBe((before.party[winner]!.goldCp ?? 0) + 7500);
    expect(finalSave.party[winner]!.bag?.filter(x => x === "potion-cure-light-wounds").length).toBe((before.party[winner]!.bag?.filter(x => x === "potion-cure-light-wounds").length ?? 0) + 1);
    expect(finalSave.journeyResources?.settledKeys.filter(key => key === CH05_STRONGBOX_MIMIC_REWARD_KEY)).toHaveLength(1);
    expect(finalSave.postCombat?.lootedInteractableIds).toContain(chest);
    expect(rules.settlements(active, finalSave)).toEqual([]);
    expect(updateActiveCombat(finalSave, finalSave.activeCombat!, now)).toBe(finalSave);
    // Save legado já saqueado não retcon, nem concede novo prêmio.
    const legacy = { ...before, revision: finalSave.revision + 1, postCombat: { ...before.postCombat!, lootedInteractableIds: [chest] }};
    await persist(legacy);
    const legacyRead = await read();
    expect(legacyRead.postCombat?.secondaryEncounter).toBeUndefined();
    expect(legacyRead.party.map(h => h.goldCp)).toEqual(before.party.map(h => h.goldCp));
    // Clique na recompensa já saqueada é no-op; transition usa invalid para no-op legado.
    const previous = await read();
    await expect(store.executeCampaign(owners[0]!, { campaignId: id, sessionId, expectedRevision: previous.revision, key: randomUUID(), command: { type: "explore-interact", targetId: chest } })).rejects.toMatchObject({ code: "invalid" });
    expect((await read()).revision).toBe(previous.revision);
    expect((await read()).postCombat?.secondaryEncounter).toBeUndefined();
    expect((await read()).party.map(h => h.goldCp)).toEqual(previous.party.map(h => h.goldCp));
  }, 30_000);
});
