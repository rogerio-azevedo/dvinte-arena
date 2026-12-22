/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ArenaTrade } from "@/lib/game/trade";
import type { CharacterBuild } from "@/lib/rules/types";
import { TradePanel } from "./TradePanel";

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
  bag: ["longsword", "torch"],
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
  bag: ["ring-protection-1"],
};

const trade: ArenaTrade = {
  id: "trade_1",
  revision: 2,
  sides: [
    { userId: "user_a", characterId: "c1", items: ["longsword"], confirmed: false },
    { userId: "user_b", characterId: "c2", items: [], confirmed: false },
  ],
};

afterEach(() => {
  cleanup();
});

describe("TradePanel", () => {
  test("adds a bag item to the offer", () => {
    const onOffer = vi.fn();
    render(
      <TradePanel
        builds={[fighter, wizard]}
        you="user_a"
        trade={{ ...trade, sides: [{ ...trade.sides[0], items: [] }, trade.sides[1]] }}
        onOpen={vi.fn()}
        onOffer={onOffer}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Espada longa/ }));
    expect(onOffer).toHaveBeenCalledWith("trade_1", ["longsword"]);
  });

  test("confirms the revision currently on screen", () => {
    const onConfirm = vi.fn();
    render(
      <TradePanel
        builds={[fighter, wizard]}
        you="user_a"
        trade={trade}
        onOpen={vi.fn()}
        onOffer={vi.fn()}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledWith("trade_1", 2);
  });

  test("warns when the class cannot use the offered item", () => {
    render(
      <TradePanel
        builds={[fighter, wizard]}
        you="user_b"
        trade={trade}
        onOpen={vi.fn()}
        onOffer={vi.fn()}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/armas marciais/)).toBeTruthy();
  });

  test("cancels the open trade", () => {
    const onCancel = vi.fn();
    render(
      <TradePanel
        builds={[fighter, wizard]}
        you="user_a"
        trade={trade}
        onOpen={vi.fn()}
        onOffer={vi.fn()}
        onConfirm={vi.fn()}
        onCancel={onCancel}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledWith("trade_1");
  });
});
