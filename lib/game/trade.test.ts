import { describe, expect, test } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  cancelTrade,
  confirmTrade,
  openTrade,
  setOffer,
  settleTrade,
  type ArenaTrade,
} from "./trade";

const fighter: CharacterBuild = {
  id: "c1",
  name: "Bruenor",
  raceId: "dwarf",
  classId: "fighter",
  level: 1,
  alignment: "LB",
  baseScores: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
  skillRanks: { climb: 4 },
  feats: ["toughness"],
  weaponId: "battleaxe",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
  ownerId: "user_a",
  bag: ["longsword", "torch", "torch"],
};

const wizard: CharacterBuild = {
  ...fighter,
  id: "c2",
  name: "Raistlin",
  classId: "wizard",
  ownerId: "user_b",
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  bag: ["ring-protection-1", "dagger"],
};

function opened(): ArenaTrade[] {
  const result = openTrade([], {
    id: "trade_1",
    fromUserId: "user_a",
    fromCharacterId: "c1",
    toUserId: "user_b",
    toCharacterId: "c2",
  });
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("openTrade", () => {
  test("starts an empty trade between two players", () => {
    const trades = opened();
    expect(trades).toHaveLength(1);
    expect(trades[0]?.revision).toBe(1);
    expect(trades[0]?.sides.map((side) => side.items)).toEqual([[], []]);
  });

  test("refuses a second trade for a player who is already busy", () => {
    const busy = openTrade(opened(), {
      id: "trade_2",
      fromUserId: "user_a",
      fromCharacterId: "c1",
      toUserId: "user_c",
      toCharacterId: "c3",
    });
    expect(busy.ok).toBe(false);
    if (busy.ok) return;
    expect(busy.error).toMatch(/já está em uma troca/);
  });
});

describe("setOffer", () => {
  test("keeps duplicate bag items and drops both confirmations", () => {
    const offered = setOffer(opened(), "trade_1", "user_a", ["torch", "torch"], fighter.bag ?? []);
    expect(offered.ok).toBe(true);
    if (!offered.ok) return;
    const confirmed = confirmTrade(offered.value, "trade_1", "user_a", 2);
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    const changed = setOffer(confirmed.value.trades, "trade_1", "user_b", ["dagger"], wizard.bag ?? []);
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    expect(changed.value[0]?.revision).toBe(3);
    expect(changed.value[0]?.sides.every((side) => !side.confirmed)).toBe(true);
    expect(changed.value[0]?.sides[0]?.items).toEqual(["torch", "torch"]);
  });

  test("rejects an item that is not in the bag", () => {
    const result = setOffer(opened(), "trade_1", "user_a", ["mace"], fighter.bag ?? []);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/mochila/);
  });

  test("rejects a player who is not in the trade", () => {
    const result = setOffer(opened(), "trade_1", "user_c", ["torch"], ["torch"]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/não faz parte/);
  });
});

describe("confirmTrade", () => {
  test("rejects a confirmation of an older revision", () => {
    const offered = setOffer(opened(), "trade_1", "user_a", ["longsword"], fighter.bag ?? []);
    expect(offered.ok).toBe(true);
    if (!offered.ok) return;
    const stale = confirmTrade(offered.value, "trade_1", "user_b", 1);
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.error).toMatch(/oferta mudou/);
  });

  test("does not close a trade with no items", () => {
    const first = confirmTrade(opened(), "trade_1", "user_a", 1);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = confirmTrade(first.value.trades, "trade_1", "user_b", 1);
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error).toMatch(/pelo menos um item/);
  });

  test("settles only after both players confirm the same revision", () => {
    const offered = setOffer(opened(), "trade_1", "user_a", ["longsword"], fighter.bag ?? []);
    expect(offered.ok).toBe(true);
    if (!offered.ok) return;
    const first = confirmTrade(offered.value, "trade_1", "user_a", 2);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.settle).toBeNull();
    const second = confirmTrade(first.value.trades, "trade_1", "user_b", 2);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.trades).toEqual([]);
    expect(second.value.settle?.sides[0]?.items).toEqual(["longsword"]);
  });
});

describe("settleTrade", () => {
  test("swaps items from both bags", () => {
    const trade: ArenaTrade = {
      id: "trade_1",
      revision: 2,
      sides: [
        { userId: "user_a", characterId: "c1", items: ["longsword"], confirmed: true },
        { userId: "user_b", characterId: "c2", items: ["ring-protection-1"], confirmed: true },
      ],
    };
    const result = settleTrade(trade, [fighter, wizard]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value[0]?.bag).toEqual(["torch", "torch", "ring-protection-1"]);
    expect(result.value[1]?.bag).toEqual(["dagger", "longsword"]);
  });

  test("allows a gift when one side offers nothing", () => {
    const trade: ArenaTrade = {
      id: "trade_1",
      revision: 2,
      sides: [
        { userId: "user_a", characterId: "c1", items: ["torch"], confirmed: true },
        { userId: "user_b", characterId: "c2", items: [], confirmed: true },
      ],
    };
    const result = settleTrade(trade, [fighter, wizard]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value[0]?.bag).toEqual(["longsword", "torch"]);
    expect(result.value[1]?.bag).toEqual(["ring-protection-1", "dagger", "torch"]);
  });

  test("moves every copy when the offer repeats an item", () => {
    const trade: ArenaTrade = {
      id: "trade_1",
      revision: 2,
      sides: [
        { userId: "user_a", characterId: "c1", items: ["torch", "torch"], confirmed: true },
        { userId: "user_b", characterId: "c2", items: [], confirmed: true },
      ],
    };
    const result = settleTrade(trade, [fighter, wizard]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value[0]?.bag).toEqual(["longsword"]);
    expect(result.value[1]?.bag).toEqual(["ring-protection-1", "dagger", "torch", "torch"]);
  });

  test("fails when an offered item already left the bag", () => {
    const trade: ArenaTrade = {
      id: "trade_1",
      revision: 2,
      sides: [
        { userId: "user_a", characterId: "c1", items: ["longsword"], confirmed: true },
        { userId: "user_b", characterId: "c2", items: [], confirmed: true },
      ],
    };
    const result = settleTrade(trade, [{ ...fighter, bag: ["torch"] }, wizard]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/mochila/);
  });
});

describe("cancelTrade", () => {
  test("lets either player cancel", () => {
    const result = cancelTrade(opened(), "trade_1", "user_b");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([]);
  });

  test("rejects a player who is not in the trade", () => {
    const result = cancelTrade(opened(), "trade_1", "user_c");
    expect(result.ok).toBe(false);
  });
});
