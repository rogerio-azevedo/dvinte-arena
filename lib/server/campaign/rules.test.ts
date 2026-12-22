import { expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { currentActor } from "@/lib/rules/combat/engine";
import { xpForLevel } from "@/lib/rules/character";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import {
  initialSave,
  newHero,
  restore,
  selectRoster,
  settlements,
  snapshot,
  transition,
  type HeroOwner,
} from "./rules";

const now = "2026-12-22T00:00:00Z";
function person(userId: string): HeroOwner {
  return { userId, classId: "fighter", hero: null };
}
function build(userId: string, level: number, index = 0) {
  return newHero(person(userId), level, "fixture-8-" + index, 101 + index);
}
function group(): CampaignSaveV1 {
  const party = ["a", "b", "c"].map((id, index) => build(id, 10, index));
  return {
    ...initialSave(
      party[0],
      { version: 1, difficulty: "explorer", startingLevel: 10 },
      now,
    ),
    party,
    phase: "chapter_intro",
  };
}
function members(save: CampaignSaveV1) {
  return save.party.map((hero) => ({ ...person(hero.ownerId!), hero }));
}

test("newcomers use the lowest continuing level, not that of absentees or returning heroes", () => {
  const save = group();
  save.party[1] = build("b", 3, 1);
  save.party[2] = build("c", 8, 2);
  const [a, , c] = members(save);
  const make = (member: HeroOwner, level: number) =>
    build(member.userId, level, 4);
  const returning = {
    ...person("back"),
    hero: { ...build("back", 2, 3), bag: ["cloak-resistance-1"] },
  };
  const selected = selectRoster(save, [a, c, returning, person("d")], make);
  expect(selected.party.map((h) => h.level)).toEqual([10, 8, 2, 8]);
  expect(selected.party[2]).toEqual(returning.hero);
  expect(selected.party[3].xp).toBe(xpForLevel(8));
  expect(selectRoster(save, [person("d")], make).party[0].level).toBe(10);
  expect(() => selectRoster(save, [a, a], make)).toThrow("invalid");
  expect(() =>
    selectRoster(
      save,
      Array.from({ length: 7 }, (_, i) => person(String(i))),
      make,
    ),
  ).toThrow("invalid");
});

test("a real defeat retries the same budget, group and seed without payment", () => {
  const start = transition(group(), "a", true, { type: "start" }, now);
  let state = start;
  for (let i = 0; i < 120 && state.activeCombat!.status === "active"; i++) {
    const combat = state.activeCombat!;
    const pending = combat.pendingAoo;
    const actor = pending
      ? combat.combatants.find((u) => u.id === pending.reactorId)!
      : currentActor(combat);
    state = transition(
      state,
      actor.ownerId!,
      false,
      {
        type: "act",
        action: pending
          ? { type: "aoo", actorId: actor.id }
          : chooseMonsterAction(combat),
      },
      now,
    );
  }
  expect(state.activeCombat?.status).toBe("party_lost");
  expect(settlements(start, state)).toEqual([]);
  expect(() => selectRoster(state, [], () => build("x", 1))).toThrow(
    "conflict",
  );
  expect(() => transition(state, "b", false, { type: "retry" }, now)).toThrow(
    "denied",
  );
  const resumed = restore(
    JSON.parse(JSON.stringify(snapshot(state))),
    42,
    members(state),
  );
  const retry = transition(resumed, "a", true, { type: "retry" }, now);
  expect(retry.checkpoint?.plan).toEqual(start.checkpoint?.plan);
  expect(retry.checkpoint?.attempt).toBe(2);
  expect(retry.activeCombat?.seed).toBe(start.activeCombat?.seed);
  expect(retry.party).toEqual(start.party);
  expect(retry.claimedRewards).toEqual({});
});

test("unknown online formats, broken checkpoints and local saves never enter the recovery path", () => {
  const save = transition(group(), "a", true, { type: "start" }, now);
  const raw = snapshot(save);
  expect(raw.progress).not.toHaveProperty("mode");
  for (const bad of [
    null,
    save,
    { ...raw, format: 2 },
    { ...raw, roster: ["a", "a", "b"] },
    { ...raw, progress: { ...raw.progress, schemaVersion: 999 } },
    { ...raw, progress: { ...raw.progress, checkpoint: null } },
  ]) {
    expect(() => restore(bad, 8, members(save))).toThrow("incompatible");
  }
  expect(() => restore(raw, 8, members(save).slice(1))).toThrow("incompatible");
});

test("only the current player's action can change the shared state", () => {
  const start = transition(group(), "a", true, { type: "start" }, now);
  const combat = start.activeCombat!;
  const unit = currentActor(combat);
  const action = { type: "end-turn", actorId: unit.id } as const;
  expect(() =>
    transition(start, "outsider", true, { type: "act", action }, now),
  ).toThrow("denied");
  expect(() =>
    transition(
      start,
      unit.ownerId!,
      false,
      { type: "act", action: { ...action, actorId: "wrong" } },
      now,
    ),
  ).toThrow("denied");
  expect(() =>
    transition(
      start,
      "a",
      true,
      { type: "chapter", chapterId: "ch02-moinho-abandonado" },
      now,
    ),
  ).toThrow("invalid");
  expect(() =>
    transition(
      start,
      "a",
      true,
      { type: "equipment", equipment: { action: "unequip", slot: "armor" } },
      now,
    ),
  ).toThrow("conflict");
});
