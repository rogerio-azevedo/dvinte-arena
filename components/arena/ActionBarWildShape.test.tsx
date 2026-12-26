// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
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
  test.each([false, true])("prévia Orca e resolução do fogo amigo após clique (mobile=%s)", (phone) => {
    const unit = (id: string, x: number, y: number, team: "party" | "monsters", druid = false) => makeCombatant({
      id, name: id, team, position: { x, y }, hp: 100,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, bab: 3, attacks: [],
      ...(druid ? { level: 20, druidLevel: 20, wildShapeUsesMax: 6, wildShapeUsesRemaining: 6 } : {}),
    });
    let state = startCombat({ seed: 123, party: [unit("druid", 1, 1, "party", true), unit("Gunther", 6, 5, "party")],
      monsters: [unit("enemy", 5, 6, "monsters"), unit("reserve", 12, 12, "monsters")],
      map: { width: 20, height: 18, walls: [], ceilingFeet: 120 }, rulesVersion: "checks-v3", endPolicy: "manual-gm", fallImpactEnabled: true });
    state.turnIndex = state.initiative.findIndex(e => e.id === "druid");
    state = applyAction(state, { type: "transform", actorId: "druid", formId: "dire-bat", transformationSource: "wild-shape" });
    const actor = state.combatants.find(c => c.id === "druid")!;
    actor.position = { x: 5, y: 5 };
    actor.flight = { schemaVersion: 1, mode: "flying", elevationFeet: 20, headingDeg: 0, forwardMovedThisTurnFeet: 0, levelFeetSinceDescent: 0, straightFeetSinceTurn: 0, sourceKind: "natural", sourceId: "form" };
    actor.usedStandard = false; actor.usedFullRound = false; actor.usedMove = false; actor.movedFeet = 0;
    const onFallImpactPreview = vi.fn();
    const beforePreview = structuredClone(state);
    render(<ActionBar actor={actor} mode="attack" spellId={null} legal={getLegalActions(state)} hint="" result={null} disabled={false}
      phone={phone} fallImpactMap={state.map} onFallImpactPreview={onFallImpactPreview} onMode={() => {}} onSpell={() => {}} onAction={action => { state = applyAction(state, action); }} />);
    fireEvent.click(screen.getByRole("button", { name: "Forma: Morcego atroz" }));
    const orca = listEligibleTransformationForms(actor, "wild-shape").find(f => f.id === "orca")!;
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar forma selvagem" }), { target: { value: "orca" } });
    expect(screen.getByText(/2d6 próprio.*4d6 impacto.*aliados incluídos, Reflexos/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `Ver zona de impacto: ${orca.name}` }));
    expect(onFallImpactPreview).toHaveBeenLastCalledWith(expect.objectContaining({ heightFeet: 20, impactDice: 4 }));
    const projected = onFallImpactPreview.mock.lastCall?.[0];
    expect(projected.cells).toHaveLength(9);
    expect(projected).not.toHaveProperty("targets");
    expect(state).toEqual(beforePreview);
    expect(screen.getByText(/Não prevê alvos/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar às formas" }));
    expect(onFallImpactPreview).toHaveBeenLastCalledWith(null);
    // The ordinary transformation flow still requires only its original click.
    fireEvent.click(screen.getByText(orca.name));
    expect(onFallImpactPreview).toHaveBeenLastCalledWith(null);
    expect(state.combatants.find(c => c.id === "druid")?.activeTransformation?.formId).toBe("orca");
    expect(state.log.filter(e => e.type === "fall-impact").map(e => e.targetId)).toEqual(["Gunther", "enemy"]);
    expect(state.log.filter(e => e.type === "save" && e.message.includes("impacto"))).toHaveLength(2);
  });

});
