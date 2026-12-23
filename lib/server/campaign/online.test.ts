import { expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { currentActor } from "@/lib/rules/combat/engine";
import { journeyStage } from "@/lib/campaign/journey";
import { getNextChapter } from "@/lib/campaign/valdoria";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import {
  initialSave,
  newHero,
  transition,
  snapshot,
  restore,
  settlements,
  type GameCommand,
} from "./rules";
import { createInput, onlineInput } from "./input";

const key = crypto.randomUUID();
const command = (command: unknown) => ({
  command,
  key,
  sessionId: key,
  expectedRevision: 1,
});
test("commands cannot supply an identity, save, reward or unrequested invitation", () => {
  for (const input of [
    { ...command({ type: "close" }), actorId: "admin" },
    { ...command({ type: "open" }), snapshot: {} },
    command({ type: "invite", userId: "victim" }),
    command({ type: "pass", actorId: "victim" }),
    command({ type: "roster", userIds: ["pc"], xp: 999 }),
    command({
      type: "act",
      action: { type: "move", actorId: "pc", path: [{ x: 1, y: -1 }] },
    }),
    command({
      type: "act",
      action: { type: "attack", actorId: "pc", damage: 100 },
    }),
    { type: "request", alias: "private@example.invalid" },
    { type: "presence", sessionId: key, lastSeenAt: "now" },
  ])
    expect(onlineInput.safeParse(input).success).toBe(false);
  const valid = {
    key,
    alias: "Íris",
    title: "A vigília",
    classId: "fighter",
    settings: { version: 1, startingLevel: 1, difficulty: "explorer" },
  };
  expect(createInput.safeParse(valid).success).toBe(true);
  expect(createInput.safeParse({ ...valid, ownerId: "u" }).success).toBe(false);
  expect(
    createInput.safeParse({
      key,
      alias: "Íris",
      title: "A vigília",
      characterId: "pc_hero_1",
      settings: { version: 1, startingLevel: 3, difficulty: "explorer" },
    }).success,
  ).toBe(true);
  expect(
    createInput.safeParse({ ...valid, characterId: "pc_hero_1" }).success,
  ).toBe(false);
  expect(
    createInput.safeParse({
      key,
      alias: "Íris",
      title: "A vigília",
      settings: { version: 1, startingLevel: 1, difficulty: "explorer" },
    }).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(
      command({ type: "accept", inviteId: key, characterId: "pc_hero_1" }),
    ).success,
  ).toBe(true);
  expect(
    onlineInput.safeParse(
      command({
        type: "accept",
        inviteId: key,
        classId: "fighter",
        characterId: "pc_hero_1",
      }),
    ).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(command({ type: "accept", inviteId: key })).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(command({ type: "token", tokenId: "solar-fighter-f" })).success,
  ).toBe(true);
  expect(
    onlineInput.safeParse(command({ type: "token", tokenId: "solar-fighter-f", heroId: "x" }))
      .success,
  ).toBe(false);
});

test("all four chapters survive wire validation, settlement and restoration after every command", () => {
  const now = "2026-12-22T12:00:00.000Z";
  const party = Array.from({ length: 6 }, (_, i) =>
    newHero(
      { userId: "u" + i, classId: "fighter", hero: null },
      5,
      "fixture-0-" + i,
      101 + i,
    ),
  );
  let save: CampaignSaveV1 = {
    ...initialSave(
      party[0],
      { version: 1, startingLevel: 5, difficulty: "explorer" },
      now,
    ),
    party,
  };
  const granted = new Set<string>();
  for (let i = 0; i < 600 && save.completedChapterIds.length < 4; i++) {
    const combat = save.activeCombat,
      stage = journeyStage(save);
    let cmd: GameCommand = { type: "advance" },
      owner = "u0";
    if (save.phase === "chapter_complete") {
      cmd = {
        type: "chapter",
        chapterId: getNextChapter(save.activeChapterId)!.id,
      };
    } else if (combat?.status === "active") {
      const unit = combat.pendingAoo
        ? combat.combatants.find((m) => m.id === combat.pendingAoo!.reactorId)!
        : currentActor(combat);
      cmd = {
        type: "act",
        action: combat.pendingAoo
          ? { type: "aoo", actorId: unit.id }
          : chooseMonsterAction(combat),
      };
      owner = unit.ownerId!;
    } else if (
      !combat &&
      (save.phase === "chapter_intro" || stage?.kind === "encounter")
    )
      cmd = { type: "start" };
    else if (stage?.kind === "choice")
      cmd = { type: "choice", optionId: stage.options[0].id };
    onlineInput.parse(command(cmd));
    const next = transition(save, owner, owner === "u0", cmd, now);
    expect(next.activeCombat?.status).not.toBe("party_lost");
    for (const entry of settlements(save, next)) {
      const k = entry.encounterId + "/" + entry.heroId;
      expect(granted.has(k)).toBe(false);
      granted.add(k);
    }
    save = restore(
      JSON.parse(JSON.stringify(snapshot(next))),
      i + 2,
      next.party.map((hero) => ({
        userId: hero.ownerId!,
        hero,
        classId: "fighter",
      })),
    );
  }
  expect(save.phase).toBe("chapter_complete");
  expect(save.completedChapterIds).toEqual([
    "ch01-caravana-perdida",
    "ch02-moinho-abandonado",
    "ch03-minas-de-cobre",
    "ch04-cripta-sem-descanso",
  ]);
  expect(granted.size).toBe(48);
}, 20000);
