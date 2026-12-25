// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CharacterBuild } from "@/lib/rules/types";
import { figureLoadoutKey } from "@/lib/minis/board-scene";
import { miniSpec } from "@/lib/minis/manifest";
import { listEligibleTransformationForms } from "@/lib/rules/transformation";
import { ActionBar } from "./ActionBar";

afterEach(cleanup);

function makeFixture() {
  const summitBuild: CharacterBuild = {
    id: "hero-summit-mobile",
    name: "Summit Sintético",
    ownerId: "player-jardel",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
  };
  const summit = combatantFromBuild(summitBuild, { x: 3, y: 4 });
  summit.initiativeBonus = 60;
  const enemy = makeCombatant({
    id: "enemy-mobile",
    name: "Orc",
    team: "monsters",
    kind: "monster",
    miniId: "orc",
    position: { x: 7, y: 4 },
    hp: 30,
    bab: 2,
    abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
    attacks: [],
  });
  enemy.initiativeBonus = -20;

  return startCombat({
    seed: 123, party: [summit], monsters: [enemy],
    map: { width: 12, height: 10, walls: [] },
  });
}

describe("Forma Selvagem na barra da arena", () => {
  test.each(["bear-polar", "eagle"])("transforma em %s e volta ao modelo do herói", (formId) => {
    let state = makeFixture();
    const actorId = "hero-summit-mobile";
    const current = () => state.combatants.find(c => c.id === actorId)!;
    const original = figureLoadoutKey(current());
    const form = listEligibleTransformationForms(current(), "wild-shape").find(f => f.id === formId)!;
    const bar = () => (
      <ActionBar actor={current()} mode="attack" spellId={null} legal={getLegalActions(state)}
        hint="" result={null} disabled={false} phone={formId === "eagle"}
        combatantNames={Object.fromEntries(state.combatants.map(c => [c.id, c.name]))}
        onTarget={() => {}} onMode={() => {}} onSpell={() => {}}
        onAction={action => { state = applyAction(state, action); }}
      />
    );
    const view = render(bar());
    fireEvent.click(screen.getByText("Transformar"));
    fireEvent.click(screen.getByText(form.name));
    expect(current().miniId).toBe(formId);
    expect(miniSpec(current().miniId!)?.url).toBe(`/minis/tokens/monsters/${formId}.glb`);
    expect(figureLoadoutKey(current())).not.toBe(original);
    state = applyAction(state, { type: "end-turn", actorId });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-mobile" });
    view.rerender(bar());
    fireEvent.click(screen.getByRole("button", { name: "Voltar à forma natural" }));
    expect(figureLoadoutKey(current())).toBe(original);
  });
});
