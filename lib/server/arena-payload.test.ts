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
