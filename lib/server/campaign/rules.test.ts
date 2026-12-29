import { expect, test } from "vitest";

import { currentActor } from "@/lib/rules/combat/engine";
import { xpForLevel } from "@/lib/rules/character";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { changeJourneyEquipment } from "@/lib/campaign/journey";
import { applyEconomyCommand } from "@/lib/server/economy";
import { getWildingClaspBindings } from "@/lib/rules/wild-shape-equipment";
import { buildSandboxSnapshot, buildContainsSandboxArtifacts } from "@/lib/server/arena-sandbox/snapshot";
import { generateCharacter } from "@/lib/game/generate-character";
import { validateBuild } from "@/lib/game/build-character";
import { isValidCampaignHero } from "@/lib/campaign/party";
import {
  cloneHeroForCoop,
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
          ? { type: "decline-aoo", actorId: actor.id }
          : { type: "end-turn", actorId: actor.id },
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
  expect(() =>
    transition(start, "a", true, { type: "token", tokenId: "solar-fighter-f" }, now),
  ).toThrow("conflict");
});

test("players can change their own hero token between encounters and it survives restore and next combat", () => {
  const before = group();
  expect(() =>
    transition(before, "outsider", false, { type: "token", tokenId: "solar-fighter-f" }, now),
  ).toThrow("denied");
  const updated = transition(
    before,
    "a",
    false,
    { type: "token", tokenId: "solar-fighter-f" },
    now,
  );
  expect(updated.party[0]!.tokenId).toBe("solar-fighter-f");
  expect(() =>
    transition(updated, "a", false, { type: "token", tokenId: "solar-fighter-f" }, now),
  ).toThrow("invalid");
  const restored = restore(
    JSON.parse(JSON.stringify(snapshot(updated))),
    2,
    members(updated),
  );
  expect(restored.party[0]!.tokenId).toBe("solar-fighter-f");
  const combat = transition(restored, "a", true, { type: "start" }, now);
  expect(
    combat.activeCombat!.combatants.find((c) => c.id === restored.party[0]!.id)?.miniId,
  ).toBe("solar-fighter-f");
});

test("Ramza-style existing priest with prestige alignment conflict remains eligible for an isolated coop copy", () => {
  const source = {
    ...generateCharacter({ level: 4, classId: "cleric", seed: 311 }),
    id: "pc_ramza_fixture",
    name: "Clérigo de teste",
    alignment: "NB" as const,
    classes: [{ classId: "cleric", level: 3 }, { classId: "church-inquisitor", level: 1 }],
  };
  expect(validateBuild(source)).toEqual(["Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro."]);
  expect(isValidCampaignHero(source)).toBe(true);
  expect(cloneHeroForCoop(source, "player-a", "coop-copy")).toMatchObject({ alignment: "NB", classes: source.classes, id: "coop-copy", ownerId: "player-a" });
  expect(source.id).toBe("pc_ramza_fixture");
  expect(isValidCampaignHero({ ...source, level: 99 })).toBe(false);
  expect(isValidCampaignHero({ ...source, alignment: "invalid" })).toBe(false);
  expect(isValidCampaignHero({ ...source, name: "" })).toBe(false);
  // Global creation/edition still uses the default strict validation.
  expect(validateBuild(source)).not.toEqual([]);
});

test("custom characters can be cloned cleanly into coop campaigns at their real level without mutating the source", () => {
  const source = {
    ...generateCharacter({ level: 4, classId: "wizard", seed: 555 }),
    id: "pc_source",
    name: "Mirella",
  };
  const copy = cloneHeroForCoop(source, "user-a", "coop-hero-1");
  expect(copy.id).toBe("coop-hero-1");
  expect(copy.ownerId).toBe("user-a");
  expect(copy.name).toBe("Mirella");
  expect(copy.level).toBe(4);
  copy.bag?.push("potion-cure-light");
  expect(source.bag).not.toContain("potion-cure-light");

  // Default initialSave still enforces startingLevel match for generated heroes.
  expect(() =>
    initialSave(copy, { version: 1, difficulty: "adventurer", startingLevel: 1 }, now),
  ).toThrow("invalid");
  // Custom heroes may preserve their real level in initialSave and survive roster + restore.
  const save = initialSave(
    copy,
    { version: 1, difficulty: "adventurer", startingLevel: 1 },
    now,
    { allowAnyLevel: true },
  );
  const friendSource = {
    ...generateCharacter({ level: 2, classId: "cleric", seed: 777 }),
    id: "pc_friend",
    name: "Breno",
  };
  const friendHero = cloneHeroForCoop(friendSource, "user-b", "coop-hero-2");
  const updated = selectRoster(
    save,
    [
      { userId: "user-a", classId: copy.classId, hero: copy },
      { userId: "user-b", classId: friendHero.classId, hero: friendHero },
    ],
    (member, level) => build(member.userId, level, 9),
  );
  expect(updated.party.map((h) => [h.name, h.level])).toEqual([
    ["Mirella", 4],
    ["Breno", 2],
  ]);
  const restored = restore(
    JSON.parse(JSON.stringify(snapshot(updated))),
    2,
    [
      { userId: "user-a", classId: copy.classId, hero: copy },
      { userId: "user-b", classId: friendHero.classId, hero: friendHero },
    ],
  );
  expect(restored.party.map((h) => h.id)).toEqual(["coop-hero-1", "coop-hero-2"]);
});

test("Wilding Clasp só altera o snapshot do herói correto no Story Solo/Coop e remapeia instâncias no Sandbox", () => {
  const save = group();
  const base = { ...save.party[0]!, gear: { neck: "periapt-wisdom-4" }, goldCp: 1_000_000 };
  const bought = applyEconomyCommand(base, { action: "buy", itemId: "wilding-clasp", quantity: 1 });
  expect(bought.ok).toBe(true);
  if (!bought.ok) throw new Error(bought.error);
  const source = bought.build;
  save.party[0] = source;

  const attach = { action: "attach-clasp" as const, targetSlot: "neck" as const };
  expect(() => transition(save, "outsider", false, { type: "equipment", equipment: attach }, now)).toThrow("denied");
  const other = structuredClone(save.party[1]);
  const solo = changeJourneyEquipment(save, source.id, attach, now);
  const coop = transition(save, "a", false, { type: "equipment", equipment: attach }, now);
  expect(getWildingClaspBindings(solo.party[0])).toHaveLength(1);
  expect(getWildingClaspBindings(coop.party[0])).toHaveLength(1);
  expect(solo.party[1]).toEqual(other);
  expect(coop.party[1]).toEqual(other);
  expect(getWildingClaspBindings(source)).toHaveLength(0);
  expect(() => changeJourneyEquipment({ ...save, phase: "combat" }, source.id, attach, now)).toThrow(/fora de combate/i);
  const detach = { action: "detach-clasp" as const, targetSlot: "neck" as const };
  expect(getWildingClaspBindings(transition(coop, "a", false, { type: "equipment", equipment: detach }, now).party[0])).toHaveLength(0);

  const linked = solo.party[0]!;
  const sandbox = buildSandboxSnapshot({ sourceBuild: linked, ownerId: linked.ownerId! });
  const binding = getWildingClaspBindings(sandbox)[0]!;
  expect(binding).toBeDefined();
  expect(binding.claspInstanceId).not.toBe(getWildingClaspBindings(linked)[0]!.claspInstanceId);
  expect(binding.targetInstanceId).not.toBe(getWildingClaspBindings(linked)[0]!.targetInstanceId);
  expect(sandbox.inventoryInstances?.find((i) => i.instanceId === binding.claspInstanceId)?.itemId).toBe("wilding-clasp");
  expect(sandbox.inventoryInstances?.find((i) => i.instanceId === binding.targetInstanceId)?.boundSlot).toBe("neck");
  expect(buildContainsSandboxArtifacts(sandbox)).toBe(true);
  expect(buildContainsSandboxArtifacts(linked)).toBe(false);
});

test("Story server fresh main encounter authorizes P1A/P1B only, never in old active state",()=>{
  const base=group();
  const config={interactiveRolls:{enabled:true as const,defaultTimeoutMs:10000,nowMs:Date.parse(now)}};
  const save=transition(base,"a",true,{type:"start"},now,config);
  expect(save.activeCombat?.fleshrakerStoryTrip).toBe(true);
  expect(save.activeCombat?.fleshrakerPounceGrapplePractice).toBe(true);
  expect(save.activeCombat?.fleshrakerPinnedRakePractice).toBeUndefined();
  expect(save.activeCombat?.fleshrakerPoisonPractice).toBeUndefined();
  const saved=restore(snapshot(save),save.revision,members(save));
  expect(saved.activeCombat?.fleshrakerStoryTrip).toBe(true);
  const old=structuredClone(save);delete old.activeCombat!.fleshrakerStoryTrip;delete old.activeCombat!.fleshrakerPounceGrapplePractice;
  const req=old.activeCombat!.interactiveRolls!.pending[0]!;
  const after=transition(old,req.authorizedOwnerUserId!,false,{type:"act",action:{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id}},now,config);
  expect(after.activeCombat?.fleshrakerStoryTrip).toBeUndefined();expect(after.activeCombat?.fleshrakerPounceGrapplePractice).toBeUndefined();
});
