// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VERTICAL_ARENA_MAP, VERTICAL_ARENA_REVISION } from "@/lib/game/arena-vertical-map";
import { combatantFromBuild } from "@/lib/game/build-character";
import { playbackSteps, positionsBeforePlayback, stageSummary } from "@/lib/game/dice-feed";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CharacterBuild } from "@/lib/rules/types";
import { ClimbPrompt, groupClimbActions } from "./ClimbPrompt";

afterEach(cleanup);

const armoredFighterBuild: CharacterBuild = {
  id: "hero-1",
  name: "Kael",
  raceId: "human",
  classId: "fighter",
  level: 1,
  alignment: "LN",
  baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
  skillRanks: { climb: 4 },
  feats: [],
  weaponId: "longsword",
  armorId: "chainmail", // -5 ACP
  shieldId: "heavy-steel", // -2 ACP
  spells: [],
  xp: 0,
};

describe("ClimbPrompt UX and climb dice-feed playback", () => {
  it("shows height, real Climb modifier with armor penalty, AoO warning, fall risk, and confirms action in one click", () => {
    const hero = combatantFromBuild(armoredFighterBuild, { x: 4, y: 6 }); // adjacent to west crate (5,6)
    const wolf = makeCombatant({
      id: "wolf-1",
      name: "Lobo",
      team: "monsters",
      creatureType: "Animal",
      position: { x: 4, y: 5 }, // threatening hero!
      abilities: { str: 13, dex: 8, con: 15, int: 2, wis: 12, cha: 6 },
      hp: 13,
      bab: 1,
      attacks: [
        {
          id: "bite",
          name: "Mordida",
          kind: "natural",
          damage: "1d6",
          damageType: "piercing",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 1,
          damageBonus: 0,
        },
      ],
    });
    let state = startCombat({
      seed: 10,
      party: [hero],
      monsters: [wolf],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    while (currentActor(state).id !== hero.id) {
      state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id });
    }
    const actor = currentActor(state);
    const legal = getLegalActions(state, actor.id);
    const groups = groupClimbActions(state, legal);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.edgeId).toBe("crate-w-up-west");

    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ClimbPrompt
        actor={actor}
        combat={state}
        groups={groups}
        selectedEdgeId={groups[0]!.edgeId}
        phone={false}
        onSelectEdge={vi.fn()}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByTestId("climb-prompt");
    expect(dialog.textContent).toContain("0 m → 1,2 m · CD 5");
    expect(dialog.textContent).toContain("Escalar +0"); // 4 ranks + 3 Str - 7 ACP = 0
    expect(dialog.textContent).toContain("penalidade de armadura/escudo −7");
    expect(dialog.textContent).toContain("Ataque de Oportunidade");
    expect(dialog.textContent).toContain("0d6");

    fireEvent.click(screen.getByRole("button", { name: /Subir normal/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "climb",
        actorId: hero.id,
        edgeId: "crate-w-up-west",
        accelerated: false,
        expectedRevision: VERTICAL_ARENA_REVISION,
      }),
    );
  });

  it("shows 1d6 fall warning on 10 ft tower descent and sequences dice roll BEFORE climb movement animation", () => {
    const hero = combatantFromBuild(armoredFighterBuild, { x: 10, y: 8 }); // atop 10 ft tower
    hero.climb = 15; // guarantee success on climb-down test
    const wolf = makeCombatant({
      id: "wolf-1",
      name: "Lobo",
      team: "monsters",
      creatureType: "Animal",
      position: { x: 2, y: 2 },
      abilities: { str: 13, dex: 6, con: 15, int: 2, wis: 12, cha: 6 },
      hp: 13,
      bab: 1,
      attacks: [],
    });
    let state = startCombat({
      seed: 15,
      party: [hero],
      monsters: [wolf],
      map: VERTICAL_ARENA_MAP,
      rulesVersion: "tactics-v2",
    });
    while (currentActor(state).id !== hero.id) {
      state = applyAction(state, { type: "end-turn", actorId: currentActor(state).id });
    }
    const actor = currentActor(state);
    const legal = getLegalActions(state, actor.id);
    const groups = groupClimbActions(state, legal);

    render(
      <ClimbPrompt
        actor={actor}
        combat={state}
        groups={groups}
        selectedEdgeId={groups[0]!.edgeId}
        phone={true}
        onSelectEdge={vi.fn()}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId("climb-prompt").textContent).toContain("1d6 de dano e Caído");

    // Execute climb-down and verify dice-feed rolls d20 BEFORE animating movement
    const logBefore = state.log.length;
    const after = applyAction(state, groups[0]!.actions[0]!);
    const newEvents = after.log.slice(logBefore);

    const held = positionsBeforePlayback(after.combatants, newEvents);
    expect(held[hero.id]).toEqual({ x: 10, y: 8 });

    const steps = playbackSteps(newEvents, after.combatants);
    expect(steps.length).toBe(2);
    expect(steps[0]!.kind).toBe("batch");
    if (steps[0]!.kind === "batch") {
      expect(steps[0]!.batch.stages[0]!.kind).toBe("skill");
      expect(stageSummary(steps[0]!.batch.stages[0]!)).toContain("vs CD 10");
    }
    expect(steps[1]).toMatchObject({
      kind: "move",
      actorId: hero.id,
      tag: "climb",
      path: [
        { x: 10, y: 8 },
        { x: 9, y: 8 },
      ],
    });
  });
});
