// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import { ActionBar } from "./ActionBar";
import { HeroCard, HeroLine } from "./HeroCard";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";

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
  const dinoRecord: AnimalCompanionRecord = {
    id: "dino-mobile-1",
    ownerContext: "gm_hero",
    ownerEntityId: summitBuild.id,
    ownerUserId: "player-jardel",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "stay"],
    bonusTricks: ["guard", "track"],
    feats: [],
    skillRanks: {},
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: "2026-12-25T00:00:00.000Z",
    },
    revision: 1,
    createdAt: "2026-12-25T00:00:00.000Z",
    updatedAt: "2026-12-25T00:00:00.000Z",
  };
  const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
  const summit = combatantFromBuild(summitBuild, { x: 3, y: 4 });
  summit.initiativeBonus = 60;
  const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, summit, { x: 4, y: 4 });
  dino.initiativeBonus = 20;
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

  const map: ArenaMap = { width: 12, height: 10, walls: [] };
  let state = startCombat({ seed: 123, party: [summit, dino], monsters: [enemy], map });
  state = applyAction(state, {
    type: "transform",
    actorId: summit.id,
    formId: "fleshraker",
    transformationSource: "wild-shape",
  });
  // Avança para Rodada 2 para ter ação padrão livre ("Voltar à forma natural") junto aos comandos de Elo
  state = applyAction(state, { type: "end-turn", actorId: summit.id });
  state = applyAction(state, { type: "end-turn", actorId: dino.id });
  state = applyAction(state, { type: "end-turn", actorId: enemy.id });
  const actor = state.combatants.find((c) => c.id === summit.id)!;
  const legal = getLegalActions(state);
  const combatantNames = Object.fromEntries(state.combatants.map((c) => [c.id, c.name]));
  return { actor, legal, combatantNames, dinoId: dino.id };
}

describe("ActionBar — Smoke desktop e mobile (390px) para Summit transformado + comandos de Dino Sauro", () => {
  test.each([
    { label: "desktop", phone: false },
    { label: "mobile 390px", phone: true },
  ])("exibe forma ativa Fleshraker e barra de comando do companheiro Dino Sauro em $label", ({ phone }) => {
    if (phone) {
      Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    }
    const { actor, legal, combatantNames, dinoId } = makeFixture();
    const onAction = vi.fn();

    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint=""
        result={null}
        disabled={false}
        phone={phone}
        combatantNames={combatantNames}
        onTarget={() => {}}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    expect(screen.getByText(/Fleshraker.*7h 59min/)).toBeTruthy();
    const companionStrip = screen.getByLabelText("Comandar companheiro animal");
    expect(companionStrip).toBeTruthy();
    expect(screen.getByText(/Dino Sauro:/)).toBeTruthy();

    fireEvent.click(within(companionStrip).getByRole("button", { name: "Atacar" }));
    expect(onAction).toHaveBeenCalledWith({
      type: "command-companion",
      actorId: actor.id,
      targetId: dinoId,
      trickId: "attack",
    });

    fireEvent.click(screen.getByRole("button", { name: "Voltar à forma natural" }));
    expect(onAction).toHaveBeenCalledWith({
      type: "revert-form",
      actorId: actor.id,
    });
  });

  test("turno do companheiro Dino Sauro: exibe badge Companheiro Animal + comando ativo no HeroCard (desktop) e HeroLine (mobile 390px)", () => {
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    const { combatantNames, dinoId } = makeFixture();
    const summitBuild: CharacterBuild = {
      id: "hero-summit-mobile-2",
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
    const dinoRecord: AnimalCompanionRecord = {
      id: dinoId,
      ownerContext: "gm_hero",
      ownerEntityId: summitBuild.id,
      ownerUserId: "player-jardel",
      kind: "animal-companion",
      name: "Dino Sauro",
      speciesId: "fleshraker",
      miniId: "fleshraker-dino",
      status: "active",
      knownTricks: ["attack", "defend", "heel"],
      bonusTricks: ["guard"],
      feats: [],
      skillRanks: {},
      vitals: {
        currentHp: 39,
        maxHp: 39,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: "2026-12-25T00:00:00.000Z",
      },
      revision: 1,
      createdAt: "2026-12-25T00:00:00.000Z",
      updatedAt: "2026-12-25T00:00:00.000Z",
    };
    const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const summit = combatantFromBuild(summitBuild, { x: 3, y: 4 });
    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, summit, { x: 4, y: 4 });
    dino.activeCompanionCommand = { trickId: "attack", issuedRound: 1 };
    const state = startCombat({
      seed: 124,
      party: [summit, dino],
      monsters: [],
      map: { width: 12, height: 10, walls: [] },
    });
    const activeDino = state.combatants.find((c) => c.id === dino.id)!;
    activeDino.flatFooted = false;

    expect(combatantNames[dinoId]).toBe("Dino Sauro");
    // Mobile 390px: HeroLine exibe CA 23 + badge Companheiro · Atacar
    render(
      <CompendiumProvider>
        <HeroCard actor={activeDino} combat={state} />
        <HeroLine hero={activeDino} combat={state} />
      </CompendiumProvider>,
    );
    expect(screen.getByText(/Companheiro · Atacar/i)).toBeTruthy();
    expect(screen.getByText(/CA 23/)).toBeTruthy();
    // Expande HeroCard (desktop/painel aberto) -> exibe badge completo com Elo + comando + CA 23
    const expandBtn = screen.queryByRole("button", { name: "Expandir" });
    if (expandBtn) fireEvent.click(expandBtn);
    expect(screen.getByText(/Companheiro Animal · Elo · Comando: Atacar/i)).toBeTruthy();
  });
});
