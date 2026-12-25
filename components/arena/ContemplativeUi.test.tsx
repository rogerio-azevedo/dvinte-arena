// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ActionBar } from "@/components/arena/ActionBar";
import { combatantFromBuild } from "@/lib/game/build-character";
import { getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { CONTEMPLATIVE_RITUAL_ID } from "@/lib/rules/contemplative";
import type { ArenaMap, CharacterBuild, CombatAction } from "@/lib/rules/types";

afterEach(cleanup);

const OPEN_MAP: ArenaMap = { width: 12, height: 10, walls: [] };

function makeContemplativeInCombat() {
  const build: CharacterBuild = {
    id: "cont-ui-1",
    name: "Serafim",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 10 },
      { classId: "contemplative", level: 3 },
    ],
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing", "domain:good"],
    alignment: "NB",
    pointBuyBudget: 25,
    baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 12 },
    levelScores: { wis: 3 },
    skillRanks: { "knowledge-religion": 13, concentration: 13 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
    divineMetamagicFeatId: "extend-spell",
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    spells: [],
    xp: 78000,
    goldCp: 0,
    gmApprovedRituals: [CONTEMPLATIVE_RITUAL_ID],
  };

  const hero = combatantFromBuild(build, { x: 4, y: 4 });
  hero.hp = hero.maxHp - 8;

  const goblin = makeCombatant({
    id: "m-goblin",
    name: "Goblin",
    team: "monsters",
    kind: "monster",
    position: { x: 7, y: 4 },
    abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 8 },
    hp: 20,
    bab: 1,
    attacks: [
      {
        id: "spear",
        name: "Lança",
        kind: "melee",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 1,
      },
    ],
  });

  const combat = startCombat({ seed: 77, party: [hero], monsters: [goblin], map: OPEN_MAP });
  combat.turnIndex = combat.initiative.findIndex((i) => i.id === hero.id);
  const liveHero = combat.combatants.find((c) => c.id === hero.id)!;
  liveHero.hp = liveHero.maxHp - 8;
  return { combat, actor: liveHero };
}

describe("Contemplativo UI — ActionBar (desktop e 390px phone)", () => {
  test("exibe e dispara Plenitude Divina no modo 390px phone e desktop com reserva restante", () => {
    const { combat, actor } = makeContemplativeInCombat();
    const legal = getLegalActions(combat, actor.id);
    const onAction = vi.fn<(a: CombatAction) => void>();

    // 390px mobile (phone=true)
    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Escolha"
        disabled={false}
        phone
        combatantNames={{ "m-goblin": "Goblin" }}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const btnPhone = screen.getByRole("button", { name: /Plenitude Divina/i });
    expect(btnPhone.textContent).toContain("12/12 PV");
    fireEvent.click(btnPhone);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ type: "divine-wholeness", actorId: actor.id }),
    );

    // Desktop (phone=false)
    cleanup();
    onAction.mockReset();
    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Escolha"
        disabled={false}
        combatantNames={{ "m-goblin": "Goblin" }}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const btnDesktop = screen.getByRole("button", { name: /Plenitude Divina/i });
    expect(btnDesktop.textContent).toContain("12/12 PV");
    fireEvent.click(btnDesktop);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ type: "divine-wholeness", actorId: actor.id }),
    );
  });
});
