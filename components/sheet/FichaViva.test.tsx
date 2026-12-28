/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ActiveEffect, ArenaMap, CharacterBuild, CombatState } from "@/lib/rules/types";
import { CharacterSheet } from "./CharacterSheet";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => <div data-testid="token" data-token={tokenId} />,
}));

vi.mock("@/components/compendium/CompendiumContext", () => ({
  useCompendium: () => ({ openEntry: vi.fn() }),
}));

const OPEN_MAP: ArenaMap = { width: 14, height: 10, walls: [] };

function makeCleric13(): CharacterBuild {
  return {
    id: "synth-cleric-ui",
    name: "Aurelio UI",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 3 },
      { classId: "church-inquisitor", level: 3, advancesClassId: "cleric" },
      { classId: "radiant-servant-of-pelor", level: 6, advancesClassId: "cleric" },
      { classId: "contemplative", level: 1, advancesClassId: "cleric" },
    ],
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    alignment: "LB",
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 17, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, heal: 10, climb: 4 },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "quarterstaff",
    armorId: "breastplate",
    shieldId: null,
    gear: {
      waist: "belt-giant-strength-4",
      neck: "amulet-natural-armor-1",
      shoulders: "cloak-resistance-1",
      ring1: "ring-protection-1",
    },
    spells: [
      "bulls-strength",
      "barkskin",
      "owls-wisdom",
      "aid",
      "haste",
      "recitation",
      "righteous-wrath-of-the-faithful",
      "magic-circle-against-evil",
      "heroism",
    ],
    xp: 78_000,
  };
}

function makeDruid8(): CharacterBuild {
  return {
    id: "synth-druid-ui",
    name: "Sylva UI",
    raceId: "human",
    classId: "druid",
    level: 8,
    alignment: "N",
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
    levelScores: { wis: 2 },
    skillRanks: { concentration: 11, spot: 10 },
    feats: ["improved-initiative"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: { waist: "belt-giant-strength-4" },
    spells: [],
    xp: 28_000,
  };
}

function advanceTo(state: CombatState, actorId: string): CombatState {
  let cur = state;
  for (let i = 0; i < 12; i += 1) {
    const active = cur.initiative[cur.turnIndex];
    if (!active || active.id === actorId) return cur;
    cur = applyAction(cur, { type: "end-turn", actorId: active.id });
  }
  return cur;
}

afterEach(() => {
  cleanup();
});

describe("Fatia B — CharacterSheet comparativa (Ficha base | Ficha atual) e painel Efeitos ativos", () => {
  test("Luminosa mostra −4 no ataque inimigo como contribuição contextual, não +4 à CA",()=>{
    const build=makeCleric13();
    build.grimoire={preparedSpells:{"cleric:5":["luminous-armor-greater"]},preparedMetamagic:{"cleric:5":[{spellId:"luminous-armor-greater",featId:"extend-spell",nativeCircle:4}]},revision:1};
    const hero=combatantFromBuild(build,{x:2,y:5});
    hero.initiativeBonus=40;
    const foe=makeCombatant({id:"qa-luminous-foe",name:"Foe QA",team:"monsters",kind:"monster",position:{x:10,y:5},hp:100,bab:1,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
    let state=startCombat({party:[hero],monsters:[foe],map:OPEN_MAP,seed:31});
    state=advanceTo(state,hero.id);
    const id=hero.preparedEntries!.find(e=>e.spellId==="luminous-armor-greater")!.entryId;
    state=applyAction(state,{type:"cast",actorId:hero.id,targetId:hero.id,spellId:"luminous-armor-greater",preparedEntryId:id});
    const current=state.combatants.find(c=>c.id===hero.id)!;
    render(<CharacterSheet build={build} editable={false} perform={vi.fn()} combat={{
      hp:current.hp,maxHp:current.maxHp,spells:current.spells,combatant:current,combatState:state,context:"arena-local",viewerRole:"owner"
    }}/>);
    fireEvent.click(screen.getByRole("button",{name:/^CA:/i}));
    const panel=screen.getByTestId("stat-breakdown-panel");
    const row=within(panel).getByText(/Armadura Luminosa Maior — ataque do inimigo/).closest("li")!;
    expect(within(row).getByText(/^[-−]4$/)).toBeTruthy();
    expect(row.textContent).toContain("não altera a CA geral nem os ataques à distância");
    expect(panel.textContent).toContain("Condicionais / contextuais (não somados no total geral)");
  });

  test("sem combate/sessão ativa abre em Ficha base e exibe aviso honesto ao alternar para Ficha atual", () => {
    const build = makeCleric13();
    render(<CharacterSheet build={build} editable={false} perform={vi.fn()} />);

    expect(screen.getByTestId("sheet-mode-base").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("sheet-no-live-state").textContent).toContain("Sem combate/sessão ativa");
    expect(screen.getByTestId("statblock-base")).toBeTruthy();

    fireEvent.click(screen.getByTestId("sheet-mode-current"));
    expect(screen.getByTestId("sheet-no-live-banner").textContent).toContain(
      "sem aplicar efeitos temporários hipotéticos",
    );
    expect(screen.getByTestId("statblock-base")).toBeTruthy();

    // Aba Efeitos sem estado vivo também é honesta
    fireEvent.click(screen.getByRole("button", { name: "Efeitos" }));
    expect(screen.getByTestId("active-effects-panel").textContent).toContain("Sem combate ou sessão ativa");
  });

  test("em combate abre em Ficha atual por padrão, atualiza imediatamente ao conjurar antes de encerrar turno, revela breakdown de supressão e volta à base ao expirar", () => {
    const build = makeCleric13();
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.spells = [
      { id: "bulls-strength", remaining: 1 },
      { id: "barkskin", remaining: 1 },
      { id: "aid", remaining: 1 },
      { id: "magic-circle-against-evil", remaining: 1 },
    ];
    hero.preparedEntries = hero.spells.map((s, idx) => ({
      entryId: `qa-fv:${idx}:${s.id}`,
      spellId: s.id,
      progressionId: "cleric",
      circle: s.id === "magic-circle-against-evil" ? 3 : 2,
      domainRestricted: false,
      spent: false,
      executable: true,
    }));
    hero.initiativeBonus = 20;
    const foe = makeCombatant({
      id: "foe-1",
      name: "Orc",
      team: "monsters",
      position: { x: 8, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
      hp: 80,
      bab: 3,
      attacks: [],
    });
    foe.initiativeBonus = -20;

    let state = startCombat({ seed: 701, party: [hero], monsters: [foe], map: OPEN_MAP });
    state = advanceTo(state, build.id);
    const liveBefore = state.combatants.find((c) => c.id === build.id)!;

    const { rerender } = render(
      <CharacterSheet
        build={build}
        editable={false}
        combat={{
          hp: liveBefore.hp,
          maxHp: liveBefore.maxHp,
          spells: liveBefore.spells,
          combatant: liveBefore,
          combatState: state,
          context: "arena-local",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );

    // Default = Ficha atual em combate
    expect(screen.getByTestId("sheet-mode-current").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("statblock-live")).toBeTruthy();

    // Conjura Força do Touro (+4 melhoria sobre Cinto +4 => 0 líquido!) — ANTES de encerrar o turno
    state = applyAction(state, {
      type: "cast",
      actorId: build.id,
      spellId: "bulls-strength",
      targetId: build.id,
    });
    const afterBull = state.combatants.find((c) => c.id === build.id)!;
    rerender(
      <CharacterSheet
        build={build}
        editable={false}
        combat={{
          hp: afterBull.hp,
          maxHp: afterBull.maxHp,
          spells: afterBull.spells,
          combatant: afterBull,
          combatState: state,
          context: "arena-local",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );

    // Clicar em FOR abre o breakdown mostrando supressão da Força do Touro pelo Cinto +4
    fireEvent.click(screen.getByRole("button", { name: /Força atual 18/i }));
    const breakdown = screen.getByTestId("stat-breakdown-panel");
    expect(breakdown.textContent).toContain("Fontes suprimidas");
    expect(breakdown.textContent).toContain("Força do Touro");
    expect(breakdown.textContent).toContain("Suprimido");

    // Avança e conjura Pele de Árvore (+5 sobre Amuleto +1 => +4 líquido), Ajuda (PV temp) e Círculo Mágico
    for (const spellId of ["barkskin", "aid", "magic-circle-against-evil"]) {
      state = applyAction(state, { type: "end-turn", actorId: build.id });
      state = advanceTo(state, build.id);
      state = applyAction(state, { type: "cast", actorId: build.id, spellId, targetId: build.id });
    }
    const afterAll = state.combatants.find((c) => c.id === build.id)!;
    rerender(
      <CharacterSheet
        build={build}
        editable={false}
        combat={{
          hp: afterAll.hp,
          maxHp: afterAll.maxHp,
          spells: afterAll.spells,
          combatant: afterAll,
          combatState: state,
          context: "arena-local",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );

    // PV temporários exibidos separadamente
    expect(screen.getByTestId("stat-temp-hp").textContent).toMatch(/\+\d+ PV temp\./);

    // Clicar em CA mostra Pele de Árvore aplicada, Amuleto suprimido e Círculo Mágico contextual
    fireEvent.click(screen.getByRole("button", { name: /^CA:/i }));
    const acPanel = screen.getByTestId("stat-breakdown-panel");
    expect(acPanel.textContent).toContain("Pele de Árvore");
    expect(acPanel.textContent).toContain("Amuleto");
    expect(acPanel.textContent).toContain("Condicionais / contextuais");
    expect(acPanel.textContent).toContain("Círculo Mágico contra o Mal");

    // Expirar/dissipar buffs faz valores voltarem exatamente à base sem resíduos
    const expiredHero = {
      ...afterAll,
      activeEffects: [],
      tempHp: 0,
      abilityBonus: {},
      naturalArmorBonus: 0,
    };
    rerender(
      <CharacterSheet
        build={build}
        editable={false}
        combat={{
          hp: expiredHero.hp,
          maxHp: expiredHero.maxHp,
          spells: expiredHero.spells,
          combatant: expiredHero,
          combatState: {
            ...state,
            combatants: state.combatants.map((c) => (c.id === build.id ? expiredHero : c)),
          },
          context: "arena-local",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("stat-temp-hp")).toBeNull();
    const caBtnAfter = screen.getByRole("button", { name: /^CA:/i });
    expect(caBtnAfter.getAttribute("aria-label")).not.toContain("variação");

    // Alternar para Ficha base exibe valores base puros sem deltas
    fireEvent.click(screen.getByTestId("sheet-mode-base"));
    expect(screen.getByTestId("statblock-base")).toBeTruthy();
  });

  test("abas Magias e Perícias refletem deltas vivos de atributo (Sabedoria da Coruja) e bônus de moral/sorte", () => {
    const build = makeCleric13();
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.flatFooted = false;
    hero.activeEffects = [
      {
        id: "e-owls",
        effectSpecId: "spell:owls-wisdom",
        appliedRound: 1,
        durationRounds: 130,
        remainingRounds: 130,
        durationKind: "minutes",
        bonusType: "enhancement",
        conditions: [],
        label: "Sabedoria da Coruja",
        abilityBonus: { wis: 4 },
        dispellable: true,
      },
      {
        id: "e-heroism",
        effectSpecId: "spell:heroism",
        appliedRound: 1,
        durationRounds: 1300,
        remainingRounds: 1300,
        durationKind: "minutes",
        bonusType: "morale",
        conditions: [],
        label: "Heroísmo",
        attackBonus: 2,
        saveBonus: 2,
        dispellable: true,
      },
    ];

    render(
      <CharacterSheet
        build={build}
        editable={false}
        initialTab="spells"
        combat={{
          hp: hero.hp,
          maxHp: hero.maxHp,
          spells: hero.spells,
          combatant: hero,
          context: "arena-local",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );

    // Aba Magias reflete aumento de CD (+2) por Sabedoria da Coruja
    expect(screen.getAllByText(/\(\+2\)/).length).toBeGreaterThanOrEqual(1);

    // Aba Perícias reflete modificador atualizado de Sabedoria (+2 em Cura) + badge contextual de Heroísmo
    fireEvent.click(screen.getByRole("button", { name: "Perícias" }));
    expect(screen.getAllByText(/\+2/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Heroísmo/i).length).toBeGreaterThanOrEqual(1);
  });

  test("painel Efeitos ativos lida com muitos buffs (10+), busca, filtros, agrupamento, durações distintas e privacidade", () => {
    const build = makeCleric13();
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.flatFooted = false;
    const manyEffects: ActiveEffect[] = [
      {
        id: "e-haste",
        effectSpecId: "spell:haste",
        appliedRound: 1,
        durationRounds: 13,
        remainingRounds: 3,
        durationKind: "rounds",
        conditions: [],
        label: "Velocidade",
        attackBonus: 1,
        acBonus: 1,
        refBonus: 1,
        speedBonus: 30,
        extraAttack: true,
        dispellable: true,
        casterLevel: 13,
      },
      {
        id: "e-prayer",
        effectSpecId: "spell:prayer",
        appliedRound: 1,
        durationRounds: 13,
        remainingRounds: 5,
        durationKind: "rounds",
        bonusType: "luck",
        conditions: [],
        label: "Oração",
        attackBonus: 1,
        saveBonus: 1,
        dispellable: true,
      },
      {
        id: "e-recit",
        effectSpecId: "spell:recitation",
        appliedRound: 1,
        durationRounds: 13,
        remainingRounds: 8,
        durationKind: "rounds",
        bonusType: "luck",
        conditions: [],
        label: "Recitação (mesma divindade)",
        attackBonus: 3,
        luckAcBonus: 3,
        saveBonus: 3,
        dispellable: true,
      },
      {
        id: "e-persist",
        effectSpecId: "spell:righteous-wrath-of-the-faithful",
        appliedRound: 1,
        durationRounds: 14400,
        remainingRounds: 14400,
        durationKind: "hours-24",
        isPersistentSpell: true,
        metamagic: { featId: "persistent-spell", paidWithDmm: true, turnUndeadSpent: 7 },
        bonusType: "morale",
        conditions: [],
        label: "Ira Justa dos Fiéis",
        meleeAttackBonus: 3,
        meleeDamageBonus: 3,
        extraMeleeAttack: true,
        dispellable: true,
      },
      {
        id: "e-extended",
        effectSpecId: "spell:shield-of-faith",
        appliedRound: 1,
        durationRounds: 260,
        remainingRounds: 200,
        durationKind: "minutes",
        metamagic: { featId: "extend-spell" },
        bonusType: "deflection",
        deflectionBonus: 4,
        conditions: [],
        label: "Escudo da Fé",
        dispellable: true,
      },
      {
        id: "e-perm",
        effectSpecId: "spell:darkvision",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "permanent",
        conditions: [],
        label: "Visão no Escuro (Permanência)",
        dispellable: true,
      },
      {
        id: "e-unknown",
        effectSpecId: "gm:blessing-altar",
        appliedRound: 1,
        remainingRounds: null,
        conditions: [],
        label: "Bênção do Altar",
        saveBonus: 1,
        bonusType: "untyped",
      },
      {
        id: "e-slow",
        effectSpecId: "spell:slow",
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 1,
        durationKind: "rounds",
        conditions: [],
        label: "Lentidão",
        slowed: true,
        dispellable: true,
      },
      {
        id: "e-hidden-gm",
        effectSpecId: "gm:secret-tracker",
        appliedRound: 1,
        remainingRounds: null,
        hiddenFromPlayers: true,
        visibility: "gm-only",
        conditions: [],
        label: "Rastreador Secreto do Vilão",
      },
    ];
    hero.activeEffects = manyEffects;

    render(
      <CharacterSheet
        build={build}
        editable={false}
        initialTab="effects"
        combat={{
          hp: hero.hp,
          maxHp: hero.maxHp,
          spells: hero.spells,
          combatant: hero,
          context: "gm-combat",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );

    const panel = screen.getByTestId("active-effects-panel");
    // Efeito secreto do GM NUNCA aparece para o jogador
    expect(panel.textContent).not.toContain("Rastreador Secreto do Vilão");
    // Distinções rigorosas de duração, separação Buffs/Debuffs, badges metamágicos e alerta de expiração visíveis
    expect(panel.textContent).toContain("Buffs (");
    expect(panel.textContent).toContain("Debuffs & Condições (");
    expect(panel.textContent).toContain("Persistente 24h");
    expect(panel.textContent).toContain("Persistida (DMM)");
    expect(panel.textContent).toContain("Estendida");
    expect(panel.textContent).toContain("Permanente");
    expect(panel.textContent).toContain("Duração indefinida (Mestre)");
    expect(within(panel).getByTestId("effects-expiring-alert").textContent).toContain("expirando");

    // Alerta Expirando filtra rapidamente os efeitos prestes a acabar (≤ 3 rodadas: Lentidão 1 rod., Velocidade 3 rod.)
    fireEvent.click(within(panel).getByTestId("effects-expiring-alert"));
    expect(panel.textContent).toContain("Lentidão");
    expect(panel.textContent).toContain("Velocidade");
    expect(panel.textContent).not.toContain("Visão no Escuro");

    // Filtro Negativos exibe apenas Lentidão
    fireEvent.click(within(panel).getByRole("button", { name: /Negativos/i }));
    expect(panel.textContent).toContain("Lentidão");
    expect(panel.textContent).not.toContain("Recitação");

    // Filtro Longos/Perm. inclui 24h Persistente e Permanente, exclui Lentidão
    fireEvent.click(within(panel).getByRole("button", { name: /Longos\/Perm/i }));
    expect(panel.textContent).toContain("Ira Justa dos Fiéis");
    expect(panel.textContent).toContain("Visão no Escuro");
    expect(panel.textContent).not.toContain("Lentidão");

    // Busca textual + expandir detalhes + agrupar
    fireEvent.click(within(panel).getByRole("button", { name: /Todos/i }));
    fireEvent.click(within(panel).getByRole("button", { name: "Agrupar" }));
    expect(panel.textContent).toContain("Buff (");
    const search = within(panel).getByLabelText("Buscar efeito ativo");
    fireEvent.change(search, { target: { value: "oracao" } });
    expect(panel.textContent).toContain("Oração");
    expect(panel.textContent).toContain("Suprimido");
    // Expandir detalhes
    fireEvent.click(within(panel).getByRole("button", { name: /Oração/i }));
    expect(panel.textContent).toContain("Dissipável");

    // Nenhum botão não autorizado de remoção/mutação no painel
    expect(within(panel).queryByRole("button", { name: /remover|dissipar|excluir|apagar/i })).toBeNull();
  });

  test("troca de herói exibe Druida transformado em Fleshraker com ataques naturais e equipamento mesclado", () => {
    const cleric = makeCleric13();
    const druid = makeDruid8();
    const druidC = combatantFromBuild(druid, { x: 2, y: 5 });
    druidC.initiativeBonus = 20;
    const foe = makeCombatant({
      id: "orc-d",
      name: "Orc",
      team: "monsters",
      position: { x: 9, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
      hp: 80,
      bab: 3,
      attacks: [],
    });
    foe.initiativeBonus = -20;
    let state = startCombat({ seed: 801, party: [druidC], monsters: [foe], map: OPEN_MAP });
    state = advanceTo(state, druid.id);
    state = applyAction(state, {
      type: "transform",
      actorId: druid.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const transformedDruid = state.combatants.find((c) => c.id === druid.id)!;

    const onSelectHero = vi.fn();
    const { rerender } = render(
      <CharacterSheet
        build={cleric}
        editable={false}
        party={[
          { id: cleric.id, name: cleric.name },
          { id: druid.id, name: druid.name },
        ]}
        onSelectHero={onSelectHero}
        perform={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: druid.name }));
    expect(onSelectHero).toHaveBeenCalledWith(druid.id);

    rerender(
      <CharacterSheet
        build={druid}
        editable={false}
        combat={{
          hp: transformedDruid.hp,
          maxHp: transformedDruid.maxHp,
          spells: transformedDruid.spells,
          combatant: transformedDruid,
          combatState: state,
          context: "arena-local",
          viewerRole: "owner",
        }}
        party={[
          { id: cleric.id, name: cleric.name },
          { id: druid.id, name: druid.name },
        ]}
        onSelectHero={onSelectHero}
        perform={vi.fn()}
      />,
    );

    expect(screen.getByTestId("sheet-live-banner").textContent).toContain("Equipamento mesclado");
    expect(screen.getByTestId("live-attacks-list").textContent).toMatch(/Garra|Mordida/i);
  });
});
