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
