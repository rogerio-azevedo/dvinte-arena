// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VERTICAL_HOP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { playbackSteps, positionsBeforePlayback } from "@/lib/game/dice-feed";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { ClimbPrompt, groupClimbActions } from "./ClimbPrompt";

afterEach(cleanup);

describe("Prévia do salto curto / dados e animação", () => {
  it.each([false, true])("preview preserva RNG; confirma ação autoritativa uma vez (mobile=%s)", (phone) => {
    const fighter = makeCombatant({
      id: "pc", name: "Treino", team: "party", position: { x: 4, y: 6 }, hp: 30, speed: 30, bab: 2,
      abilities: { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      jump: 100, jumpRanks: 2, attacks: [],
    });
    fighter.initiativeBonus = 100;
    const enemy = makeCombatant({
      id: "foe", name: "Inimigo", team: "monsters", position: { x: 12, y: 8 }, hp: 30, bab: 1,
      abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 }, attacks: [],
    });
    enemy.initiativeBonus = -100;
    const state = startCombat({ seed: 4, party: [fighter], monsters: [enemy], map: VERTICAL_HOP_ARENA_MAP, rulesVersion: "tactics-v2" });
    const actor = currentActor(state);
    const before = structuredClone(state);
    const groups = groupClimbActions(state, getLegalActions(state, actor.id));
    const group = groups.find(g => g.edgeId === "hop-medium-up")!;
    const onConfirm = vi.fn();
    render(<ClimbPrompt actor={actor} combat={state} groups={groups} selectedEdgeId={group.edgeId} phone={phone}
      onSelectEdge={() => {}} onConfirm={onConfirm} onCancel={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Confirmar Saltar" });
    expect(dialog.textContent).toContain("Saltar +100");
    expect(dialog.textContent).toContain("0 m → 0,6 m · CD 10");
    expect(dialog.textContent).toContain("Custo 3 m");
    expect(dialog.textContent).toContain("Sem corrida".toLowerCase());
    expect(state).toEqual(before);
    fireEvent.click(screen.getByRole("button", { name: /Confirmar salto/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(group.actions[0]);
    const after = applyAction(state, group.actions[0]!);
    const events = after.log.slice(state.log.length);
    expect(positionsBeforePlayback(after.combatants, events)[actor.id]).toEqual({ x: 4, y: 6 });
    const steps = playbackSteps(events, after.combatants);
    expect(steps[0]).toMatchObject({ kind: "batch", batch: { stages: [{ kind: "skill", dc: 10, outcome: "success", label: "Treino · Saltar" }] } });
    expect(steps[1]).toMatchObject({ kind: "move", tag: "hop-up", path: [{ x: 4, y: 6 }, { x: 4, y: 5 }] });
  });
});
