// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VERTICAL_JUMP_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import { playbackSteps, positionsBeforePlayback } from "@/lib/game/dice-feed";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { ClimbPrompt, groupClimbActions } from "./ClimbPrompt";
afterEach(cleanup);

describe("Descida consciente — preview de danos e deslocamento", () => {
  it.each([false, true])("separa costa normal/letal e confirma salto único (mobile=%s)", (phone) => {
    const pc = makeCombatant({
      id: "pc", name: "Herói", team: "party", position: { x: 10, y: 8 }, hp: 30, speed: 30, bab: 3,
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }, jump: -100, jumpRanks: 4, attacks: [],
    });
    pc.initiativeBonus = 100;
    const foe = makeCombatant({ id: "foe", name: "Oponente", team: "monsters", position: { x: 12, y: 8 }, hp: 20, bab: 1,
      abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 }, attacks: [] });
    foe.initiativeBonus = -100;
    const map = structuredClone(VERTICAL_JUMP_ARENA_MAP);
    map.terrainLayout!.revision = "jump-down-20-fixture";
    map.terrainLayout!.surfaces.find(s => s.cell === "10,8")!.elevationFeet = 20;
    map.terrainLayout!.solids.find(s => s.cell === "10,8")!.topFeet = 20;
    map.terrainLayout!.transitions.find(e => e.mode === "drop")!.traverseFeet = 25;
    const state = startCombat({ seed: 9, party: [pc], monsters: [foe], map, rulesVersion: "tactics-v2" });
    const actor = currentActor(state);
    const before = structuredClone(state);
    const groups = groupClimbActions(state, getLegalActions(state, actor.id));
    const group = groups.find(g => g.actions[0]?.type === "jump-down")!;
    expect(groups.some(g => g.actions[0]?.type === "climb")).toBe(true);
    const onConfirm = vi.fn();
    render(<ClimbPrompt actor={actor} combat={state} groups={groups} selectedEdgeId={group.edgeId} phone={phone}
      onSelectEdge={() => {}} onConfirm={onConfirm} onCancel={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Confirmar Saltar para baixo" });
    expect(dialog.textContent).toContain("Sucesso: 1d6 não letal");
    expect(dialog.textContent).toContain("Falha: 1d6 não letal + 1d6 letal");
    expect(dialog.textContent).toContain("Você vai descer mesmo se o teste falhar.");
    expect(dialog.textContent).toContain("Custo 7,5 m");
    expect(state).toEqual(before);
    fireEvent.click(screen.getByRole("button", { name: /Confirmar descida por salto/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const after = applyAction(state, group.actions[0]!);
    const events = after.log.slice(state.log.length);
    expect(positionsBeforePlayback(after.combatants, events)[actor.id]).toEqual({ x: 10, y: 8 });
    const steps = playbackSteps(events, after.combatants);
    expect(steps[0]).toMatchObject({ kind: "batch", batch: { stages: [{ kind: "skill", dc: 15, outcome: "fail", label: "Herói · Saltar" }] } });
    expect(steps[1]).toMatchObject({ kind: "move", tag: "jump-down", path: [{ x: 10, y: 8 }, { x: 9, y: 8 }] });
    const damageStages = steps.filter(s => s.kind === "batch").flatMap(s => s.batch.stages).filter(s => s.kind === "damage");
    expect(damageStages).toHaveLength(2);
    expect(damageStages[0]).toMatchObject({ nonlethal: true, label: "Dano de queda (não letal)" });
    expect(damageStages[1]).not.toHaveProperty("nonlethal");
  });
});
