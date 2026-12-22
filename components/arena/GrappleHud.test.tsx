// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { startCombat, getLegalActions } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, AttackProfile, CombatAction } from "@/lib/rules/types";
import { ActionBar } from "./ActionBar";
import { HeroCard } from "./HeroCard";
import { InitiativeTracker } from "./InitiativeTracker";

afterEach(cleanup);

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

function grappledFixture(withEscapeArtist: boolean) {
  const jellyDef = getMonster("ochre-jelly");
  const jelly = makeCombatant({
    id: "m-jelly",
    name: jellyDef.name,
    team: "monsters",
    kind: "monster",
    position: { x: 5, y: 5 },
    abilities: jellyDef.abilities,
    hp: jellyDef.hp,
    bab: jellyDef.bab,
    attacks: jellyDef.attacks,
    size: jellyDef.size,
    naturalSlots: jellyDef.naturalSlots,
    abilitiesSpec: jellyDef.abilitiesSpec,
  });
  const hero = makeCombatant({
    id: "pc-1",
    name: "Aldric",
    team: "party",
    position: { x: 5, y: 5 },
    abilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 30,
    bab: 2,
    escapeArtist: withEscapeArtist ? 6 : undefined,
    conditions: ["grappled"],
    attacks: [dagger],
  });
  const combat = startCombat({ seed: 1, party: [hero], monsters: [jelly], map: openMap });
  combat.initiative = [
    { id: "pc-1", total: 20, dex: 14 },
    { id: "m-jelly", total: 5, dex: 1 },
  ];
  combat.turnIndex = 0;
  combat.combatants.find((c) => c.id === "pc-1")!.conditions = ["grappled"];
  combat.combatants.find((c) => c.id === "m-jelly")!.conditions = ["grappled"];
  combat.holds = [
    {
      id: "hold-1",
      grapplerId: "m-jelly",
      targetId: "pc-1",
      mode: "normal",
      sourceAbilityId: "ochre-jelly-improved-grab",
      memberId: "pseudopod",
      initiatingAttackId: "slam",
      anchor: { x: 5, y: 5 },
      escapeSquare: { x: 4, y: 5 },
      roundStarted: 1,
    },
  ];
  return combat;
}

describe("Grapple HUD (ActionBar, HeroCard, InitiativeTracker)", () => {
  test("shows Soltar-se, Arte da Fuga (only when sheet supports it), disabled move tooltip, and never fakes Levantar", () => {
    const onAction = vi.fn<(action: CombatAction) => void>();
    const combat = grappledFixture(true);
    const actor = combat.combatants.find((c) => c.id === "pc-1")!;
    const legal = getLegalActions(combat, actor.id);

    render(
      <>
        <HeroCard actor={actor} combat={combat} />
        <InitiativeTracker combat={combat} currentId={actor.id} onHover={() => {}} />
        <ActionBar
          actor={actor}
          mode="attack"
          spellId={null}
          legal={legal}
          hint="Agarrado por Gelatina Ocre"
          disabled={false}
          onMode={() => {}}
          onSpell={() => {}}
          onAction={onAction}
        />
      </>,
    );

    expect(screen.getByRole("status").textContent).toMatch(/Preso por/i);
    expect(screen.getAllByText(/Agarrado/i).length).toBeGreaterThan(0);

    const escapeBtn = screen.getByRole("button", { name: /Soltar-se/i });
    const escapeArtistBtn = screen.getByRole("button", { name: /Arte da Fuga/i });
    expect(escapeBtn).toBeTruthy();
    expect(escapeArtistBtn).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Levantar/i })).toBeNull();

    const moveBtn = screen.getByRole("button", { name: /Mover/i });
    expect(moveBtn.hasAttribute("disabled")).toBe(true);
    expect(moveBtn.getAttribute("title")).toMatch(/Bloqueado: agarrado/i);

    fireEvent.click(escapeBtn);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "grapple-escape",
        actorId: "pc-1",
        holdId: "hold-1",
        escapeMethod: "grapple",
      }),
    );

    fireEvent.click(escapeArtistBtn);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "grapple-escape",
        actorId: "pc-1",
        holdId: "hold-1",
        escapeMethod: "escape-artist",
      }),
    );
  });

  test("omits Arte da Fuga button when sheet has no real Escape Artist skill and works in phone layout", () => {
    const combat = grappledFixture(false);
    const actor = combat.combatants.find((c) => c.id === "pc-1")!;
    const legal = getLegalActions(combat, actor.id);

    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Agarrado"
        disabled={false}
        phone
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: /Soltar-se/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Arte da Fuga/i })).toBeNull();
  });
});
