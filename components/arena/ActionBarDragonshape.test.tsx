// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  ARMOR_DRAGONSHAPE_PRICE_CP,
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  buildArmorOfDragonshapeInventoryInstance,
  type DragonshapePersistenceCapabilities,
} from "@/lib/rules/armor-dragonshape";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CharacterBuild } from "@/lib/rules/types";
import { ActionBar } from "./ActionBar";

afterEach(cleanup);

const LOCAL_PERSISTENCE: DragonshapePersistenceCapabilities = {
  context: "arena-sandbox",
  persistsInstanceDailyLedger: true,
  hasAuthoritativeGameClock: true,
  hasAuthoritativeRestEpoch: true,
  enforcesRevisionCas: false,
  writesGlobalEconomy: false,
  isIsolatedSandbox: true,
};

function makeSummitDragonBuild(color: "red" | "blue", familiarColors?: ("red" | "blue")[]): CharacterBuild {
  const armorInst = buildArmorOfDragonshapeInventoryInstance({
    instanceId: `inst-ui-${color}`,
    color,
    origin: "shop",
    boundSlot: "armor",
    paidCp: ARMOR_DRAGONSHAPE_PRICE_CP,
    support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  });
  return {
    id: "summit-ui",
    name: "Summit (Sintético)",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 17, cha: 10 },
    skillRanks: {},
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: armorInst.itemId,
    shieldId: null,
    inventoryInstances: [armorInst],
    spells: [],
    xp: 78_000,
    ...(familiarColors ? { familiarDragonColors: familiarColors } : {}),
  };
}

describe("ActionBar — Armadura da Forma Dracônica (Arena Local UI)", () => {
  test("exibe seção separada com carga 1/1 mesmo com 0 FS normal, transforma em Dragão Vermelho sem sopro e permite retorno", () => {
    const build = makeSummitDragonBuild("red", ["red"]);
    const hero = combatantFromBuild(build, { x: 2, y: 2 });
    hero.wildShapeUsesRemaining = 0;

    let state = startCombat({
      seed: 101,
      party: [hero],
      monsters: [
        makeCombatant({
          id: "enemy-1",
          name: "Orc",
          team: "monsters",
          position: { x: 8, y: 8 },
          abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
          hp: 30,
          bab: 1,
          attacks: [],
          size: "medium",
          armorBonus: 2,
          shieldBonus: 0,
          naturalArmor: 0,
          speed: 30,
          reachFeet: 5,
          intelligence: 8,
        }),
      ],
      map: { width: 12, height: 12, walls: [] },
      dragonshapePersistence: LOCAL_PERSISTENCE,
      dragonshapeClock: { restEpoch: 1, day: 1, elapsedSeconds: 0 },
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === hero.id);

    const currentHero = () => state.combatants.find((c) => c.id === hero.id)!;
    const renderProps = () => ({
      actor: currentHero(),
      mode: "attack" as const,
      spellId: null,
      legal: getLegalActions(state),
      hint: "Seu turno",
      result: null,
      disabled: false,
      onMode: () => {},
      onSpell: () => {},
      onAction: (action: Parameters<typeof applyAction>[1]) => {
        state = applyAction(state, action);
      },
    });

    const view = render(<ActionBar {...renderProps()} />);
    fireEvent.click(screen.getByRole("button", { name: /transformar/i }));

    const section = screen.getByTestId("actionbar-armor-dragonshape");
    expect(section.textContent).toContain("Armadura da Forma Dracônica (Vermelho)");
    expect(section.textContent).toContain("Carga diária: 1/1 · 7h");
    expect(section.textContent).toContain("Não consome Forma Selvagem normal");

    const formBtn = screen.getByTestId("dragonshape-form-red-dragon-wyrmling");
    expect(formBtn.textContent).toContain("Dragão vermelho filhote");
    expect(formBtn.textContent).toContain("(sem sopro)");

    fireEvent.click(formBtn);
    expect(currentHero().activeTransformation?.sourceKind).toBe(ARMOR_DRAGONSHAPE_SOURCE_KIND);
    expect(currentHero().activeTransformation?.formId).toBe("red-dragon-wyrmling");
    expect(currentHero().wildShapeUsesRemaining).toBe(0);

    // Re-renderiza no turno seguinte para verificar estado transformado (0/1) e retorno
    currentHero().usedStandard = false;
    view.rerender(<ActionBar {...renderProps()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Forma: Dragão vermelho filhote$/i }));

    expect(screen.getByTestId("actionbar-armor-dragonshape").textContent).toContain("Carga diária: 0/1");
    expect(screen.getByTestId("actionbar-armor-dragonshape").textContent).toContain("suprimida (fundida)");
    fireEvent.click(screen.getAllByRole("button", { name: /voltar à forma natural/i })[0]!);
    expect(currentHero().activeTransformation).toBeUndefined();
  });

  test("exibe motivos honestos de bloqueio para formas > DV de Druida ou sem familiaridade", () => {
    const build = makeSummitDragonBuild("blue", ["blue"]);
    const hero = combatantFromBuild(build, { x: 2, y: 2 });
    const state = startCombat({
      seed: 102,
      party: [hero],
      monsters: [
        makeCombatant({
          id: "enemy-1",
          name: "Orc",
          team: "monsters",
          position: { x: 8, y: 8 },
          abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
          hp: 30,
          bab: 1,
          attacks: [],
          size: "medium",
          armorBonus: 2,
          shieldBonus: 0,
          naturalArmor: 0,
          speed: 30,
          reachFeet: 5,
          intelligence: 8,
        }),
      ],
      map: { width: 12, height: 12, walls: [] },
      dragonshapePersistence: LOCAL_PERSISTENCE,
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === hero.id);

    render(
      <ActionBar
        actor={state.combatants.find((c) => c.id === hero.id)!}
        mode="attack"
        spellId={null}
        legal={getLegalActions(state)}
        hint=""
        result={null}
        disabled={false}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /transformar/i }));

    expect(screen.getByTestId("dragonshape-form-blue-dragon-wyrmling")).toBeTruthy();
    const blocked9Hd = screen.getByTestId("dragonshape-blocked-blue-dragon-very-young");
    expect(blocked9Hd.textContent).toContain("9 DV");
    expect(blocked9Hd.textContent).toContain("acima do teto");
  });
});
