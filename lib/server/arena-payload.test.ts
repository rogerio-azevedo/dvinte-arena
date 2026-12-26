import { describe, expect, test } from "vitest";
import type { ArenaRecord } from "./models";
import { isNewerArenaVersion } from "@/lib/game/arena-sync";
import { arenaPayload } from "./arena-payload";

const record = {
  id: "arena_1",
  mode: "multiplayer",
  stage: 1,
  seed: 7,
  title: "Cripta",
  builds: [],
  combat: { log: [] },
  log: [],
  version: 4,
  damageHistory: { "pc-1": 18 },
  trades: [],
  updatedAt: new Date(),
} as unknown as ArenaRecord;

describe("arenaPayload", () => {
  test("includes the arena version so the client can drop stale replies", () => {
    expect(arenaPayload(record, "user_1")).toMatchObject({
      id: "arena_1",
      title: "Cripta",
      stage: 1,
      version: 4,
      you: "user_1",
    });
  });

  test("includes the damage accumulated in earlier stages", () => {
    expect(arenaPayload(record, "user_1").damageHistory).toEqual({ "pc-1": 18 });
  });

  test("includes the open trades so the other player can see the offer", () => {
    expect(arenaPayload(record, "user_1").trades).toEqual([]);
  });

  test("redacts enemy team HP and log PV annotations during active PvP for both sides", () => {
    const pvpRecord = {
      ...record,
      mode: "pvp",
      combat: {
        status: "active",
        combatants: [
          { id: "p-blue", name: "Legolas", team: "party", ownerId: "u-blue", hp: 11, maxHp: 23 },
          { id: "p-red", name: "RadBuguer", team: "monsters", ownerId: "u-red", hp: 19, maxHp: 31 },
        ],
        log: [
          { type: "damage", actorId: "p-red", targetId: "p-blue", message: "Legolas sofre 5 de dano (PV 11)." },
          { type: "damage", actorId: "p-blue", targetId: "p-red", message: "RadBuguer sofre 4 de dano (PV 19)." },
          { type: "heal", actorId: "p-red", targetId: "p-red", message: "Cura", total: 12, hpHealed: 4 },
        ],
      },
    } as unknown as ArenaRecord;

    const blueView = arenaPayload(pvpRecord, "u-blue");
    expect(blueView.combat.combatants.find((c) => c.id === "p-blue")?.hp).toBe(11);
    expect(blueView.combat.combatants.find((c) => c.id === "p-red")?.hp).toBe(1);
    expect(blueView.combat.combatants.find((c) => c.id === "p-red")?.maxHp).toBe(1);
    expect(blueView.combat.log[0]?.message).toContain("(PV 11)");
    expect(blueView.combat.log[1]?.message).toBe("RadBuguer sofre 4 de dano.");
    expect(blueView.combat.log[2]?.hpHealed).toBeUndefined();
    expect(blueView.combat.log[2]?.total).toBe(12);

    const redView = arenaPayload(pvpRecord, "u-red");
    expect(redView.combat.combatants.find((c) => c.id === "p-red")?.hp).toBe(19);
    expect(redView.combat.combatants.find((c) => c.id === "p-blue")?.hp).toBe(1);
    expect(redView.combat.combatants.find((c) => c.id === "p-blue")?.maxHp).toBe(1);
    expect(redView.combat.log[0]?.message).toBe("Legolas sofre 5 de dano.");
    expect(redView.combat.log[1]?.message).toContain("(PV 19)");
    expect(redView.combat.log[2]?.hpHealed).toBe(4);
  });

  test("sanitizes seed, rngState, actionLog and roll continuations in PvE/multiplayer arenas", () => {
    const pveRecord = {
      ...record,
      mode: "multiplayer",
      combat: {
        seed: 123456,
        rngState: 987654,
        status: "active",
        round: 1,
        turnIndex: 0,
        initiative: [{ id: "pc-1", total: 16, dex: 14 }],
        combatants: [
          { id: "pc-1", name: "Aldric", team: "party", ownerId: "user_1", hp: 20, maxHp: 20 },
        ],
        log: [],
        actionLog: [{ type: "end-turn", actorId: "pc-1" }],
        interactiveRolls: {
          schemaVersion: 1,
          enabled: true,
          phase: "combat",
          timerMode: "timed-10s",
          timerPaused: false,
          defaultTimeoutMs: 10_000,
          nextSeq: 2,
          revision: 1,
          pending: [
            {
              id: "roll:save:pc-1:1",
              seq: 1,
              kind: "save",
              actorId: "pc-1",
              actorName: "Aldric",
              authorizedController: "player",
              authorizedOwnerUserId: "user_1",
              visibility: "public",
              dcVisibility: "public",
              dieSides: 20,
              bonus: 4,
              modifiers: [{ label: "Reflexos", value: 4 }],
              dc: 16,
              title: "Reflexos — Bola de Fogo",
              narrative: "Role Reflexos!",
              status: "pending",
              availableAtMs: 1000,
              createdAtMs: 1000,
              timeoutMs: 10_000,
              deadlineAtMs: 11_000,
              version: 1,
              continuation: {
                kind: "spell-area-save",
                casterId: "orc-1",
                targetId: "pc-1",
                spellId: "fireball",
                spellName: "Bola de Fogo",
                spellLevel: 3,
                school: "evocation",
                saveType: "ref",
                dc: 16,
                onSave: "half",
                evasionEligible: true,
                primaryDamage: 29,
                secondaryDamage: 0,
                damageType: "fire",
                rolledDice: [{ sides: 6, value: 5 }],
                sourceLabelPt: "Bola de Fogo",
                cl: 5,
                rulesVersion: "checks-v3",
              },
            },
          ],
          recentResolved: [],
        },
      },
    } as unknown as ArenaRecord;

    const view = arenaPayload(pveRecord, "user_1");
    expect(view.combat.seed).toBe(0);
    expect(view.combat.rngState).toBe(0);
    expect(view.combat.actionLog).toEqual([]);
    const projectedPending = view.combat.interactiveRolls?.pending[0];
    expect(projectedPending?.continuation).toEqual({ kind: "spell-area-save" });
    expect((projectedPending?.continuation as Record<string, unknown>)?.primaryDamage).toBeUndefined();
    // Original record in memory remains untouched
    expect(pveRecord.combat.seed).toBe(123456);
    expect(pveRecord.combat.rngState).toBe(987654);
  });

  test("redacts seed/rngState, enemy roll results, opponent bonuses and enemy roll logs in PvP", () => {
    const pvpRecord = {
      ...record,
      mode: "pvp",
      combat: {
        seed: 5555,
        rngState: 9999,
        status: "active",
        round: 1,
        turnIndex: 0,
        initiative: [
          { id: "p-blue", total: 18, dex: 16 },
          { id: "p-red", total: 15, dex: 22 },
        ],
        combatants: [
          { id: "p-blue", name: "Legolas", team: "party", ownerId: "u-blue", hp: 18, maxHp: 23 },
          { id: "p-red", name: "RadBuguer", team: "monsters", ownerId: "u-red", hp: 19, maxHp: 31 },
        ],
        log: [
          {
            type: "initiative",
            actorId: "p-red",
            dice: [{ sides: 20, value: 9 }],
            bonus: 6,
            total: 15,
            modifiers: [{ label: "Destreza", value: 6 }],
            rollRequestId: "roll:init:p-red:1",
            message: "RadBuguer iniciativa 15 (d20 9 + 6)",
          },
          {
            type: "trip-fail",
            actorId: "p-red",
            targetId: "p-blue",
            dice: [{ sides: 20, value: 14 }],
            bonus: 5,
            total: 19,
            opposed: {
              kind: "trip",
              actorRoll: 10,
              actorBonus: 8,
              actorTotal: 18,
              targetRoll: 14,
              targetBonus: 5,
              targetTotal: 19,
              winner: "target",
              rerolls: 0,
            },
            rollRequestId: "roll:opposed:p-blue:2",
            message: "Legolas resiste à tentativa de derrubar (19 × 18).",
          },
        ],
        actionLog: [{ type: "end-turn", actorId: "p-blue" }],
        interactiveRolls: {
          schemaVersion: 1,
          enabled: true,
          phase: "combat",
          timerMode: "timed-10s",
          timerPaused: false,
          defaultTimeoutMs: 10_000,
          nextSeq: 3,
          revision: 2,
          pending: [],
          initiativeRolls: {
            "p-blue": {
              combatantId: "p-blue",
              actorName: "Legolas",
              team: "party",
              bonus: 3,
              dexScore: 16,
              status: "rolled",
              natural: 15,
              total: 18,
            },
            "p-red": {
              combatantId: "p-red",
              actorName: "RadBuguer",
              team: "monsters",
              bonus: 6,
              dexScore: 22,
              status: "rolled",
              natural: 9,
              total: 15,
            },
          },
          recentResolved: [
            {
              id: "roll:init:p-red:1",
              seq: 1,
              kind: "initiative",
              actorId: "p-red",
              actorName: "RadBuguer",
              authorizedController: "player",
              authorizedOwnerUserId: "u-red",
              visibility: "public",
              dcVisibility: "public",
              dieSides: 20,
              bonus: 6,
              modifiers: [{ label: "Destreza", value: 6 }],
              title: "Iniciativa",
              narrative: "Role Iniciativa",
              status: "resolved",
              availableAtMs: 1000,
              createdAtMs: 1000,
              timeoutMs: 10_000,
              deadlineAtMs: 11_000,
              version: 2,
              result: {
                naturalRolls: [9],
                natural: 9,
                bonus: 6,
                total: 15,
                summaryPt: "RadBuguer iniciativa 15 (d20 9 + 6)",
              },
              continuation: { kind: "initiative-entry", combatantId: "p-red", initiativeBonus: 6 },
            },
            {
              id: "roll:opposed:p-blue:2",
              seq: 2,
              kind: "opposed",
              actorId: "p-blue",
              actorName: "Legolas",
              sourceActorId: "p-red",
              sourceActorName: "RadBuguer",
              authorizedController: "player",
              authorizedOwnerUserId: "u-blue",
              visibility: "public",
              dcVisibility: "public",
              dieSides: 20,
              bonus: 5,
              modifiers: [{ label: "Força", value: 5 }],
              title: "Derrubar",
              narrative: "Resista!",
              status: "resolved",
              availableAtMs: 1000,
              createdAtMs: 1000,
              timeoutMs: 10_000,
              deadlineAtMs: 11_000,
              version: 2,
              result: {
                naturalRolls: [14],
                natural: 14,
                bonus: 5,
                total: 19,
                passed: true,
                opponentRoll: 10,
                opponentBonus: 8,
                opponentTotal: 18,
                summaryPt: "Legolas resiste (19 × 18).",
              },
              continuation: {
                kind: "opposed-trip-defend",
                attackerId: "p-red",
                targetId: "p-blue",
                attackerBonus: 8,
                targetBonus: 5,
              },
            },
          ],
        },
      },
    } as unknown as ArenaRecord;

    const blueView = arenaPayload(pvpRecord, "u-blue");
    expect(blueView.combat.seed).toBe(0);
    expect(blueView.combat.rngState).toBe(0);
    expect(blueView.combat.actionLog).toEqual([]);

    // Enemy initiative entry masks dex, bonus and natural (prevents total - natural bonus leak)
    const enemyInit = blueView.combat.interactiveRolls?.initiativeRolls?.["p-red"];
    expect(enemyInit?.bonus).toBe(0);
    expect(enemyInit?.dexScore).toBe(10);
    expect(enemyInit?.natural).toBeUndefined();
    expect(enemyInit?.total).toBe(15);
    expect(blueView.combat.initiative.find((e) => e.id === "p-red")?.dex).toBe(10);

    // Enemy resolved roll hides bonus/natural/total/modifiers/summary details
    const enemyResolved = blueView.combat.interactiveRolls?.recentResolved.find(
      (r) => r.id === "roll:init:p-red:1",
    );
    expect(enemyResolved?.bonus).toBe(0);
    expect(enemyResolved?.modifiers).toEqual([]);
    expect(enemyResolved?.result?.bonus).toBe(0);
    expect(enemyResolved?.result?.total).toBe(0);
    expect(enemyResolved?.result?.natural).toBe(0);
    expect(enemyResolved?.result?.summaryPt).not.toContain("+ 6");
    expect(enemyResolved?.result?.summaryPt).not.toContain("15");

    // Viewer's own opposed roll keeps own roll but masks opponentBonus/opponentTotal/opponentRoll
    const ownOpposed = blueView.combat.interactiveRolls?.recentResolved.find(
      (r) => r.id === "roll:opposed:p-blue:2",
    );
    expect(ownOpposed?.result?.total).toBe(19);
    expect(ownOpposed?.result?.opponentBonus).toBeUndefined();
    expect(ownOpposed?.result?.opponentTotal).toBeUndefined();
    expect(ownOpposed?.result?.opponentRoll).toBeUndefined();
    expect(ownOpposed?.result?.summaryPt).not.toContain("18");

    // Enemy initiative log redacted, opposed log scrubs opponent stats
    expect(blueView.combat.log[0]?.bonus).toBeUndefined();
    expect(blueView.combat.log[0]?.total).toBeUndefined();
    expect(blueView.combat.log[0]?.dice).toBeUndefined();
    expect(blueView.combat.log[0]?.message).not.toContain("+ 6");
    expect(blueView.combat.log[1]?.opposed?.actorBonus).toBe(0);
    expect(blueView.combat.log[1]?.opposed?.actorTotal).toBe(0);
    expect(blueView.combat.log[1]?.message).not.toContain("18");
  });

  test("omits hidden PvP enemy builds/damageHistory and redacts visible enemy tactical secrets", () => {
    const visibleEnemyBuild = {
      id: "p-red",
      name: "RadBuguer",
      raceId: "human",
      classId: "wizard",
      level: 10,
      alignment: "neutral",
      baseScores: { str: 8, dex: 14, con: 14, int: 20, wis: 10, cha: 10 },
      skillRanks: { concentration: 13 },
      feats: ["extend-spell"],
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: ["fireball"],
      grimoire: { version: 1, knownSpellIds: ["fireball"], preparedByClass: {} },
      xp: 45000,
      ownerId: "u-red",
    };
    const hiddenEnemyBuild = {
      ...visibleEnemyBuild,
      id: "p-hidden",
      name: "Rival Invisivel",
      ownerId: "u-hidden",
    };
    const pvpRecord = {
      ...record,
      mode: "pvp",
      builds: [
        { ...visibleEnemyBuild, id: "p-blue", name: "Legolas", ownerId: "u-blue" },
        visibleEnemyBuild,
        hiddenEnemyBuild,
      ],
      damageHistory: { "p-blue": 12, "p-red": 7, "p-hidden": 19 },
      combat: {
        status: "active",
        round: 1,
        turnIndex: 2,
        initiative: [
          { id: "p-blue", total: 18, dex: 12 },
          { id: "p-red", total: 14, dex: 12 },
          { id: "p-hidden", total: 10, dex: 14 },
        ],
        map: { width: 10, height: 8, walls: [] },
        combatants: [
          { id: "p-blue", name: "Legolas", team: "party", ownerId: "u-blue", hp: 20, maxHp: 20, position: { x: 2, y: 2 }, conditions: [], activeEffects: [] },
          { id: "p-red", name: "RadBuguer", team: "monsters", ownerId: "u-red", hp: 20, maxHp: 20, position: { x: 6, y: 2 }, conditions: [], activeEffects: [] },
          {
            id: "p-hidden",
            name: "Rival Invisivel",
            team: "monsters",
            ownerId: "u-hidden",
            hp: 20,
            maxHp: 20,
            position: { x: 7, y: 2 },
            conditions: [],
            activeEffects: [{ id: "inv-1", effectSpecId: "spell:invisibility", appliedRound: 1, remainingRounds: 10, conditions: [] }],
          },
        ],
        log: [],
        actionLog: [],
      },
    } as unknown as ArenaRecord;

    const blueView = arenaPayload(pvpRecord, "u-blue");
    expect(blueView.currentActorHidden).toBe(true);
    expect(blueView.combat.turnIndex).toBe(-1);
    expect(blueView.builds.map((b) => b.id)).toEqual(["p-blue", "p-red"]);
    expect(blueView.damageHistory).toEqual({ "p-blue": 12, "p-red": 7 });
    // Visible enemy build keeps public identity without leaking grimoire/spells/feats/baseScores
    const redBuild = blueView.builds.find((b) => b.id === "p-red")!;
    expect(redBuild.grimoire).toBeUndefined();
    expect(redBuild.spells).toEqual([]);
    expect(redBuild.feats).toEqual([]);
    expect(redBuild.baseScores.int).toBe(10);
    // Entire serialized payload leaks ZERO trace of hidden enemy
    expect(JSON.stringify(blueView)).not.toContain("p-hidden");
    expect(JSON.stringify(blueView)).not.toContain("Rival Invisivel");
  });
});

describe("isNewerArenaVersion", () => {
  test("accepts the first reply and any later version", () => {
    expect(isNewerArenaVersion(null, 1)).toBe(true);
    expect(isNewerArenaVersion(3, 4)).toBe(true);
  });

  test("rejects a reply that is older than or equal to the version already shown", () => {
    expect(isNewerArenaVersion(4, 4)).toBe(false);
    expect(isNewerArenaVersion(4, 3)).toBe(false);
  });
});
