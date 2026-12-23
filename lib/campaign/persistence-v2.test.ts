import { describe, expect, test } from "vitest";
import { getMonster, MONSTER_CATALOG_REVISION } from "@/lib/data/srd";
import { applyAction, replayCombat, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  DEFAULT_NEW_COMBAT_RULES,
  effectiveRulesVersion,
} from "@/lib/rules/combat/maneuvers";
import type { ArenaMap, AttackProfile, CombatState } from "@/lib/rules/types";
import { defaultPilotParty } from "./party";
import {
  createInitialCampaignSave,
  parseCampaignSave,
  restartChapterFromCheckpoint,
  startChapterCombat,
  updateActiveCombat,
} from "./storage";
import { FIRST_CHAPTER_ID } from "./valdoria";

const openMap: ArenaMap = { width: 12, height: 10, walls: [] };

const dagger: AttackProfile = {
  id: "dagger",
  name: "Adaga",
  kind: "melee",
  damage: "1d4",
  damageType: "piercing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 0,
  damageBonus: 0,
  light: true,
};

describe("Rules versioning, persistence, and replay compatibility", () => {
  test("legacy save without rulesVersion or holds loads cleanly as legacy-v1 without mutating XP, inventory, or RNG", () => {
    let save = createInitialCampaignSave(defaultPilotParty(), "2026-12-22T10:00:00.000Z");
    save = startChapterCombat(save, FIRST_CHAPTER_ID, "2026-12-22T10:01:00.000Z");

    // Simula snapshot antigo gravado antes da existência de rulesVersion/holds
    const legacyRaw = JSON.parse(JSON.stringify(save));
    delete legacyRaw.activeCombat.rulesVersion;
    delete legacyRaw.activeCombat.catalogRevision;
    delete legacyRaw.activeCombat.holds;
    delete legacyRaw.activeCombat.nextHoldSeq;
    const savedRng = legacyRaw.activeCombat.rngState;

    const loaded = parseCampaignSave(JSON.stringify(legacyRaw));
    expect(loaded.source).toBe("restored");
    expect(loaded.save.activeCombat).toBeTruthy();
    expect(effectiveRulesVersion(loaded.save.activeCombat!)).toBe("legacy-v1");
    expect(loaded.save.activeCombat!.rngState).toBe(savedRng);
    expect(loaded.save.party[0]!.xp).toBe(save.party[0]!.xp);
    expect(loaded.save.party[0]!.bag).toEqual(save.party[0]!.bag);
  });

  test("v2 save round-trips mid-grapple state (Hero A held, Hero B free) and rejects corrupted holds", () => {
    let save = createInitialCampaignSave(defaultPilotParty().slice(0, 2), "2026-12-22T10:00:00.000Z");
    save = startChapterCombat(save, FIRST_CHAPTER_ID, "2026-12-22T10:01:00.000Z");

    const combat = structuredClone(save.activeCombat!);
    const enemy = combat.combatants.find((c) => c.team === "monsters")!;
    const heroA = combat.combatants.find((c) => c.team === "party")!;
    heroA.position = { ...enemy.position };
    heroA.conditions.push("grappled");
    combat.holds = [
      {
        id: "hold-1",
        grapplerId: enemy.id,
        targetId: heroA.id,
        mode: "member",
        sourceAbilityId: "otyugh-improved-grab",
        memberId: "tentacle-left",
        initiatingAttackId: "tentacle-left",
        anchor: { ...enemy.position },
        escapeSquare: { x: 2, y: 4 },
        roundStarted: 1,
      },
    ];
    save = updateActiveCombat(save, combat, "2026-12-22T10:02:00.000Z");

    const restored = parseCampaignSave(JSON.stringify(save));
    expect(restored.source).toBe("restored");
    expect(restored.save.activeCombat?.rulesVersion).toBe(DEFAULT_NEW_COMBAT_RULES);
    expect(restored.save.activeCombat?.catalogRevision).toBe(MONSTER_CATALOG_REVISION);
    expect(restored.save.activeCombat?.holds).toHaveLength(1);
    expect(restored.save.activeCombat?.holds![0]!.targetId).toBe(heroA.id);

    // Explicit tactics-v2 snapshot continues to restore as tactics-v2 without forced upgrade
    const v2Snapshot = structuredClone(save);
    v2Snapshot.activeCombat!.rulesVersion = "tactics-v2";
    const restoredV2 = parseCampaignSave(JSON.stringify(v2Snapshot));
    expect(restoredV2.source).toBe("restored");
    expect(restoredV2.save.activeCombat?.rulesVersion).toBe("tactics-v2");

    // Corrupted hold referencing nonexistent actor must be rejected gracefully (no phantom held token!)
    const corrupted = structuredClone(save);
    corrupted.activeCombat!.holds = [
      {
        id: "hold-ghost",
        grapplerId: "ghost-actor-missing",
        targetId: heroA.id,
        mode: "normal",
        sourceAbilityId: "basic-grapple",
        initiatingAttackId: "unarmed",
        anchor: { x: 1, y: 1 },
        roundStarted: 1,
      },
    ];
    const recovered = parseCampaignSave(JSON.stringify(corrupted));
    expect(recovered.source).toBe("recovered");
    expect(recovered.save.activeCombat).toBeNull();
    expect(recovered.save.phase).toBe("chapter_intro");
  });

  test("checkpoint retry recreates deterministic seed and current default rulesVersion cleanly", () => {
    let save = createInitialCampaignSave(defaultPilotParty().slice(0, 2));
    save = startChapterCombat(save, FIRST_CHAPTER_ID);
    const firstSeed = save.activeCombat!.seed;
    const retried = restartChapterFromCheckpoint(save);
    expect(retried.activeCombat?.rulesVersion).toBe(DEFAULT_NEW_COMBAT_RULES);
    expect(retried.activeCombat?.holds).toEqual([]);
    expect(retried.activeCombat?.seed).not.toBe(firstSeed);
  });

  test("replayCombat with seed + actionLog + rulesVersion reproduces identical state, holds, and log", () => {
    const jellyDef = getMonster("ochre-jelly");
    const jelly = makeCombatant({
      id: "m-jelly",
      name: jellyDef.name,
      team: "monsters",
      kind: "monster",
      miniId: jellyDef.id,
      templateId: jellyDef.id,
      position: { x: 5, y: 5 },
      abilities: jellyDef.abilities,
      hp: jellyDef.hp,
      bab: jellyDef.bab,
      attacks: jellyDef.attacks.map((a) => ({ ...a, attackBonus: 16 })),
      size: jellyDef.size,
      naturalArmor: jellyDef.naturalArmor,
      speed: jellyDef.speed,
      reachFeet: jellyDef.reachFeet,
      intelligence: jellyDef.intelligence,
      cr: jellyDef.cr,
      creatureType: jellyDef.type,
      naturalSlots: jellyDef.naturalSlots,
      abilitiesSpec: jellyDef.abilitiesSpec,
      tacticalProfile: jellyDef.tacticalProfile,
    });
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 12, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 1,
      escapeArtist: 4,
      attacks: [dagger],
    });

    const initial = startCombat({
      seed: 77,
      party: [hero],
      monsters: [jelly],
      map: openMap,
      rulesVersion: "tactics-v2",
      catalogRevision: MONSTER_CATALOG_REVISION,
    });

    let live: CombatState = initial;
    // Play 2 deterministic actions following actual initiative order
    for (let step = 0; step < 2 && live.status === "active"; step++) {
      const actor = live.combatants.find((c) => c.id === live.initiative[live.turnIndex]!.id)!;
      const target = live.combatants.find((c) => c.team !== actor.team)!;
      live = applyAction(live, {
        type: "attack",
        actorId: actor.id,
        targetId: target.id,
        attackId: actor.attacks[0]!.id,
      });
      if (live.status === "active") {
        live = applyAction(live, { type: "end-turn", actorId: actor.id });
      }
    }

    const replayed = replayCombat({
      seed: 77,
      party: [hero],
      monsters: [jelly],
      map: openMap,
      actions: live.actionLog,
      rulesVersion: "tactics-v2",
      catalogRevision: MONSTER_CATALOG_REVISION,
    });
    expect(replayed).toEqual(live);
  });
});
