// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ActionBar } from "@/components/arena/ActionBar";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { SpellsPanel } from "@/components/sheet/SpellsPanel";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyGrimoireCommand } from "@/lib/server/grimoire";

afterEach(cleanup);

const MAP: ArenaMap = { width: 16, height: 12, walls: [] };

function makeCleric13WithAnyspell(withScroll = true): CharacterBuild {
  const base: CharacterBuild = {
    id: "ui-ramza-cleric-13",
    name: "Clérigo UI",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 16 },
    feats: ["improved-initiative"],
    weaponId: "mace",
    armorId: "full-plate",
    shieldId: "heavy-steel",
    gear: { neck: "periapt-wisdom-4" },
    spells: ["bless"],
    xp: 78_000,
    goldCp: 500_000,
    grimoire: {
      preparedSpells: { "1": ["bless"] },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
  const a = applyClassLevelCommand(
    base,
    { action: "set-ritual-approval", ritualId: SPELL_DOMAIN_GM_APPROVAL_ID, approved: true },
    { allowGmRitualApproval: true },
  );
  if (!a.ok) throw new Error(a.error);
  const d = applyGrimoireCommand(a.build, {
    action: "set-domains",
    domains: ["domain:sun", "domain:spell"],
  });
  if (!d.ok) throw new Error(d.error);
  const p6 = applyGrimoireCommand(d.build, {
    action: "prepare",
    spellId: "anyspell-greater",
    slotCircle: 6,
    domainSlot: true,
  });
  if (!p6.ok) throw new Error(p6.error);

  if (!withScroll) return p6.build;
  const bought = applyEconomyCommand(p6.build, {
    action: "scroll-buy",
    spellId: "haste",
    tradition: "arcane",
    spellLevel: 3,
    idempotencyKey: "ui-buy-haste",
  });
  if (!bought.ok) throw new Error(bought.error);
  return bought.build;
}

describe("Anyspell UI — Grimório (SpellsPanel) e ActionBar", () => {
  test("SpellsPanel exibe Anyspell Maior — Preparar magia arcana (15 min), lista fonte escrita própria e mostra estado preparado após ação", async () => {
    const build = makeCleric13WithAnyspell(true);
    const onPrepare = vi.fn(async () => true);

    const { rerender } = render(
      <CompendiumProvider>
        <SpellsPanel
          spells={build.spells}
          build={build}
          editable
          anyspellSurface="campaign-session"
          explorationClockMinutes={30}
          character={{ name: build.name, classId: "cleric", level: 13, casterLevel: 13, spellAbilityMod: 7 }}
          onPrepareAnyspell={onPrepare}
        />
      </CompendiumProvider>,
    );

    expect(screen.getByText(/Anyspell Maior — Preparar magia arcana \(15 min\)/i)).toBeTruthy();
    expect(screen.getByText(/Fora da barra de combate até preparar/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Preparar magia arcana \(15 min\)/i }));
    expect(screen.getByText(/30 → 45 min/i)).toBeTruthy();
    expect(screen.getByText(/Pergaminho de Velocidade/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Preparar \(15 min\)$/i }));
    await waitFor(() => expect(onPrepare).toHaveBeenCalledTimes(1));
    expect(onPrepare).toHaveBeenCalledWith(
      expect.objectContaining({
        domainSlotCircle: 6,
        spellId: "haste",
        entryId: "prep:cleric:6:dom:anyspell-greater",
        sourceKind: "scroll",
      }),
    );

    // Após preparo: exibe estado canônico "Domínio 6º • Anyspell Maior → Velocidade (3º arcano) • disponível"
    const scrollInst = build.inventoryInstances!.find((i) => i.itemId.startsWith("scroll-arcane-haste-cl"))!;
    const prepped = prepareAnyspellOnBuild(build, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "scroll",
      sourceInstanceId: scrollInst.instanceId,
    });
    if (!prepped.ok) throw new Error(prepped.error);

    rerender(
      <CompendiumProvider>
        <SpellsPanel
          spells={prepped.build.spells}
          build={prepped.build}
          editable
          character={{ name: build.name, classId: "cleric", level: 13, casterLevel: 13, spellAbilityMod: 7 }}
        />
      </CompendiumProvider>,
    );
    expect(
      screen.getByText(/Domínio 6º • Anyspell Maior → Velocidade \(3º arcano\) • disponível/i),
    ).toBeTruthy();
    expect(screen.getByText(/Sem DMM \(arcana\)/i)).toBeTruthy();
  });

  test("SpellsPanel sem pergaminho/grimório não concede lista de mago ao jogador e mostra orientação de arbitragem GM", () => {
    const buildNoSource = makeCleric13WithAnyspell(false);
    render(
      <CompendiumProvider>
        <SpellsPanel
          spells={buildNoSource.spells}
          build={buildNoSource}
          editable
          gmRitualEditable={false}
          character={{ name: buildNoSource.name, classId: "cleric", level: 13, casterLevel: 13, spellAbilityMod: 7 }}
          onPrepareAnyspell={vi.fn(async () => true)}
        />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Preparar magia arcana \(15 min\)/i }));
    expect(screen.getByText(/Nenhuma fonte escrita arcana verificada encontrada na ficha/i)).toBeTruthy();
    expect(screen.queryByText(/Fonte externa concedida pelo Mestre/i)).toBeNull();
  });

  test("ActionBar exibe magia arcana preparada com badge Anyspell/ASF/CD, envia preparedEntryId exato e separa magia manual sob arbitragem GM", () => {
    let build = makeCleric13WithAnyspell(true);
    const scrollInst = build.inventoryInstances!.find((i) => i.itemId.startsWith("scroll-arcane-haste-cl"))!;
    const prepped = prepareAnyspellOnBuild(build, {
      domainSlotCircle: 6,
      spellId: "haste",
      sourceKind: "scroll",
      sourceInstanceId: scrollInst.instanceId,
    });
    if (!prepped.ok) throw new Error(prepped.error);
    build = prepped.build;

    const hero = combatantFromBuild(build, { x: 3, y: 5 });
    const foe = makeCombatant({
      id: "orc",
      name: "Orc",
      team: "monsters",
      kind: "monster",
      position: { x: 7, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 8, wis: 10, cha: 8 },
      hp: 40,
      bab: 3,
      attacks: [],
    });
    let state = startCombat({ seed: 12, party: [hero], monsters: [foe], map: MAP });
    while (state.initiative[state.turnIndex]?.id !== hero.id) {
      state = applyAction(state, { type: "end-turn", actorId: state.initiative[state.turnIndex]!.id });
    }
    const legal = getLegalActions(state, hero.id);
    const onSpell = vi.fn();

    render(
      <ActionBar
        actor={hero}
        mode="move"
        spellId={null}
        legal={legal}
        hint="Sua vez"
        disabled={false}
        onMode={vi.fn()}
        onSpell={onSpell}
        onAction={vi.fn()}
      />,
    );

    // Abre gaveta de Magias
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    expect(screen.getByText(/Anyspell · Dom 6º/i)).toBeTruthy();
    expect(screen.getByText(/ASF 50%/i)).toBeTruthy();

    // Preserva busca por texto (funciona por nome da magia ou "anyspell")
    const searchInput = screen.getByRole("searchbox");
    fireEvent.change(searchInput, { target: { value: "velocidade" } });
    const hasteBtn = screen.getByRole("button", { name: /Velocidade/i });
    fireEvent.click(hasteBtn);

    expect(onSpell).toHaveBeenCalledWith("haste", "prep:cleric:6:dom:anyspell-greater");
  });

  test("ActionBar mostra seção separada para magia arcana manual (arbitragem GM) sem oferecer conjuração falsa automatizada", () => {
    let build = makeCleric13WithAnyspell(false);
    const boughtDd = applyEconomyCommand(build, {
      action: "scroll-buy",
      spellId: "dimension-door",
      tradition: "arcane",
      spellLevel: 4,
      idempotencyKey: "ui-buy-dd",
    });
    if (!boughtDd.ok) throw new Error(boughtDd.error);
    build = boughtDd.build;
    const ddInst = build.inventoryInstances!.find((i) => i.itemId.startsWith("scroll-arcane-dimension-door-cl"))!;
    const prepped = prepareAnyspellOnBuild(build, {
      domainSlotCircle: 6,
      spellId: "dimension-door",
      sourceKind: "scroll",
      sourceInstanceId: ddInst.instanceId,
    });
    if (!prepped.ok) throw new Error(prepped.error);

    const hero = combatantFromBuild(prepped.build, { x: 3, y: 5 });
    const onCastManual = vi.fn();
    render(
      <ActionBar
        actor={hero}
        mode="move"
        spellId={null}
        legal={[]}
        hint="Sua vez"
        disabled={false}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onCastManualAnyspell={onCastManual}
        onAction={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    expect(screen.getByText(/Anyspell — Arbitragem manual do Mestre/i)).toBeTruthy();
    expect(screen.getByText(/Porta Dimensional/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Declarar \(GM\)/i }));
    expect(onCastManual).toHaveBeenCalledWith(
      "prep:cleric:6:dom:anyspell-greater",
      expect.objectContaining({ arcaneSpellId: "dimension-door", requiresManualAdjudication: true }),
    );
  });
});

test("Pergaminho de Metamorfose resolve lista arcana e a UI envia transformação exata do Anyspell Maior", async () => {
  const purchased = applyEconomyCommand(makeCleric13WithAnyspell(false), {
    action: "scroll-buy", spellId: "polymorph", tradition: "arcane", spellLevel: 4, idempotencyKey: "ui-buy-polymorph",
  });
  if (!purchased.ok) throw new Error(purchased.error);
  const build = purchased.build;
  const source = build.inventoryInstances!.find((i) => i.itemId === "scroll-arcane-polymorph-cl7")!;
  const onPrepare = vi.fn(async () => true);
  const { unmount } = render(<CompendiumProvider><SpellsPanel build={build} spells={build.spells}
    editable character={{name: build.name, classId: "cleric", level: 13, casterLevel: 13, spellAbilityMod: 7}}
    onPrepareAnyspell={onPrepare}
  /></CompendiumProvider>);
  fireEvent.click(screen.getByRole("button", { name: /Preparar magia arcana \(15 min\)/i }));
  expect(screen.getByText(/Pergaminho de Metamorfose/i)).toBeTruthy();
  expect(screen.queryByText("Não é magia arcana.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Preparar \(15 min\)$/i }));
  await waitFor(() => expect(onPrepare).toHaveBeenCalledWith(expect.objectContaining({
    spellId: "polymorph", domainSlotCircle: 6, sourceInstanceId: source.instanceId,
  })));
  unmount();
  const prep = prepareAnyspellOnBuild(build, { domainSlotCircle: 6, spellId: "polymorph", sourceKind: "scroll", sourceInstanceId: source.instanceId });
  if (!prep.ok) throw new Error(prep.error);
  const hero = combatantFromBuild(prep.build, {x: 3, y: 5});
  const foe = makeCombatant({id: "orc-poly", name: "Orc", team: "monsters", kind: "monster",
    position: {x: 12, y: 5}, abilities: {str: 12,dex: 10,con: 10,int: 10,wis: 10,cha: 10}, hp: 50, bab: 1, attacks: []});
  let state = startCombat({seed: 12, party: [hero], monsters: [foe], map: MAP});
  while (state.initiative[state.turnIndex]?.id !== hero.id) {
    state = applyAction(state, {type: "end-turn", actorId: state.initiative[state.turnIndex]!.id});
  }
  const onSpell = vi.fn();
  const onAction = vi.fn();
  render(<ActionBar actor={state.combatants.find((c) => c.id === hero.id)!} mode="move" spellId={null}
    legal={getLegalActions(state, hero.id)} hint="Sua vez" disabled={false} onMode={vi.fn()} onSpell={onSpell} onAction={onAction}/>);
  fireEvent.click(screen.getByRole("button", {name: /Magia/i}));
  fireEvent.click(screen.getByRole("button", {name: /Metamorfose/i}));
  expect(onSpell).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", {name: /Troll das Cavernas/i}));
  expect(onAction).toHaveBeenCalledWith(expect.objectContaining({
    type: "transform", formId: "cave-troll", transformationSource: "polymorph",
    preparedEntryId: "prep:cleric:6:dom:anyspell-greater",
  }));
});
