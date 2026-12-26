/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { extractHeroVitals } from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import type { GmCampaignSettings } from "@/lib/game/gm-campaign/types";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { sanitizeActiveEffectsForViewer } from "@/lib/rules/effective-sheet";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { ArenaRecord } from "@/lib/server/models";
import type { ArenaMap, CharacterBuild, CombatState } from "@/lib/rules/types";

let mockPhone = false;

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockDynamicBoard() {
      return <div data-testid="mock-board-3d" />;
    },
}));

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: () => <div data-testid="mock-board-3d" />,
}));

vi.mock("@/components/arena/usePhone", () => ({
  usePhone: () => mockPhone,
}));

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => <div data-testid="token" data-token={tokenId} />,
}));

vi.mock("@/components/compendium/CompendiumContext", () => ({
  useCompendium: () => ({ openEntry: vi.fn() }),
}));

vi.mock("@/components/dice/DiceCustomizerContext", () => ({
  DiceCustomizerButton: () => <button type="button">Dados</button>,
  useDiceCustomization: () => ({ style: null }),
}));

import { ArenaClient } from "@/components/ArenaClient";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";

const OPEN_MAP: ArenaMap = { width: 12, height: 10, walls: [] };

function makeCleric13(id = "cleric-13", name = "Aurelio Integração"): CharacterBuild {
  return {
    id,
    name,
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 7 },
      { classId: "radiant-servant-of-pelor", level: 6, advancesClassId: "cleric" },
    ],
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    alignment: "LB",
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 17, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, heal: 10 },
    feats: ["extend-spell", "persistent-spell", "divine-metamagic", "extra-turning"],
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
    spells: ["barkskin", "aid", "bulls-strength"],
    xp: 78_000,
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
  mockPhone = false;
  window.localStorage.clear();
});

describe("Fatia D — Integração da Ficha Viva nas superfícies reais (Desktop, 390px, PvP e Mesa GM)", () => {
  test("ArenaClient desktop: atalho no HeroCard abre a mesma ficha direto na aba Efeitos e atualiza imediatamente após conjuração antes de encerrar turno", () => {
    mockPhone = false;
    const build = makeCleric13();
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.initiativeBonus = 20;
    hero.spells = [
      { id: "barkskin", remaining: 1 },
      { id: "aid", remaining: 1 },
    ];
    hero.preparedEntries = hero.spells.map((s, idx) => ({
      entryId: `qa-fv-int:${idx}:${s.id}`,
      spellId: s.id,
      progressionId: "cleric",
      circle: 2,
      domainRestricted: false,
      spent: false,
      executable: true,
    }));
    const foe = makeCombatant({
      id: "orc-d",
      name: "Orc",
      team: "monsters",
      position: { x: 8, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
      hp: 80,
      bab: 3,
      attacks: [],
    });
    foe.initiativeBonus = -20;

    let state = startCombat({ seed: 101, party: [hero], monsters: [foe], map: OPEN_MAP });
    state = advanceTo(state, build.id);

    const { rerender } = render(
      <ArenaClient
        title="Arena de Teste"
        combat={state}
        builds={[build]}
        stage={1}
        sheetContext="arena-local"
        sandbox
        skipInitialPlayback
        canControl={(id) => id === build.id}
        onAction={vi.fn()}
      />,
    );

    // Conjura Pele de Árvore (+5 sobre Amuleto +1 => +4 líquido) ANTES de encerrar o turno
    state = applyAction(state, {
      type: "cast",
      actorId: build.id,
      spellId: "barkskin",
      targetId: build.id,
    });
    rerender(
      <ArenaClient
        title="Arena de Teste"
        combat={state}
        builds={[build]}
        stage={1}
        sheetContext="arena-local"
        sandbox
        skipInitialPlayback
        canControl={(id) => id === build.id}
        onAction={vi.fn()}
      />,
    );

    // Atalho no HeroCard reflete o efeito ativo e abre a ficha única já na aba Efeitos
    const shortcut = screen.getByTestId("hero-card-effects-btn");
    expect(shortcut.textContent).toContain("1 efeito ativo");
    fireEvent.click(shortcut);

    const panel = screen.getByTestId("active-effects-panel");
    expect(panel.textContent).toContain("Pele de Árvore");
    // Ficha atual ativa com CA +4 líquido (+5 Pele de Árvore sobre Amuleto +1)
    expect(screen.getByTestId("sheet-mode-current").getAttribute("aria-pressed")).toBe("true");
    const caBtn = screen.getByRole("button", { name: /^CA:/i });
    expect(caBtn.getAttribute("aria-label")).toContain("variação +4");
  });

  test("ArenaClient mobile (390px): HeroLine oferece atalho compacto para abrir Efeitos na mesma ficha sem overflow", () => {
    mockPhone = true;
    const build = makeCleric13("cleric-mob", "Aurelio Mobile");
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.initiativeBonus = 20;
    hero.spells = [{ id: "aid", remaining: 1 }];
    const foe = makeCombatant({
      id: "orc-mob",
      name: "Orc",
      team: "monsters",
      position: { x: 8, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
      hp: 80,
      bab: 3,
      attacks: [],
    });
    foe.initiativeBonus = -20;

    let state = startCombat({ seed: 202, party: [hero], monsters: [foe], map: OPEN_MAP });
    state = advanceTo(state, build.id);
    state = applyAction(state, {
      type: "cast",
      actorId: build.id,
      spellId: "aid",
      targetId: build.id,
    });

    render(
      <ArenaClient
        title="Arena 390px"
        combat={state}
        builds={[build]}
        stage={1}
        sheetContext="arena-local"
        skipInitialPlayback
        canControl={(id) => id === build.id}
        onAction={vi.fn()}
      />,
    );

    const mobileShortcut = screen.getByTestId("hero-line-effects-btn");
    expect(mobileShortcut.textContent).toContain("✨");
    fireEvent.click(mobileShortcut);

    expect(screen.getByTestId("active-effects-panel").textContent).toContain("Ajuda");
    expect(screen.getByTestId("stat-temp-hp").textContent).toMatch(/\+\d+ PV temp\./);
  });

  test("Arena PvP: privacidade fail-closed oculta buffs e ficha do oponente durante combate ativo", () => {
    mockPhone = false;
    const blueBuild = makeCleric13("pc-blue", "Clerigo Azul");
    const redBuild = makeCleric13("pc-red", "Clerigo Vermelho");
    const blueC = combatantFromBuild(blueBuild, { x: 2, y: 5 });
    blueC.ownerId = "u-blue";
    blueC.team = "party";
    const redC = combatantFromBuild(redBuild, { x: 9, y: 5 });
    redC.ownerId = "u-red";
    redC.team = "monsters";
    redC.tempHp = 22;
    redC.activeEffects = [
      {
        id: "red-secret-buff",
        effectSpecId: "spell:barkskin",
        appliedRound: 1,
        durationRounds: 1300,
        remainingRounds: 1300,
        durationKind: "minutes",
        bonusType: "enhancement",
        conditions: [],
        label: "Pele de Árvore Secreta",
        naturalArmorBonus: 5,
      },
    ];

    const record = {
      id: "arena-pvp-1",
      mode: "pvp",
      progressionPolicy: "sandbox",
      stage: 1,
      seed: 303,
      title: "Duelo PvP",
      builds: [blueBuild, redBuild],
      combat: {
        seed: 303,
        rngState: 303,
        round: 1,
        turnIndex: 0,
        initiative: [
          { id: blueC.id, total: 18, dex: 12 },
          { id: redC.id, total: 12, dex: 12 },
        ],
        combatants: [blueC, redC],
        map: OPEN_MAP,
        log: [],
        status: "active",
        actionLog: [],
      },
      log: [],
      version: 5,
      damageHistory: {},
      trades: [],
      updatedAt: new Date(),
    } as unknown as ArenaRecord;

    const blueView = arenaPayload(record, "u-blue");
    const projectedRed = blueView.combat.combatants.find((c) => c.id === "pc-red")!;
    expect(projectedRed.activeEffects).toEqual([]);
    expect(projectedRed.tempHp).toBe(0);

    render(
      <ArenaClient
        title={blueView.title}
        combat={blueView.combat}
        builds={blueView.builds}
        stage={blueView.stage}
        sheetContext="arena-pvp"
        sheetRevision={String(blueView.version)}
        viewerTeam="party"
        skipInitialPlayback
        canControl={(id) => id === "pc-blue"}
        onAction={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("hero-card-effects-btn"));
    // Oponente não aparece no seletor de grupo nem vaza buffs
    expect(screen.queryByRole("button", { name: "Clerigo Vermelho" })).toBeNull();
    expect(screen.getByTestId("active-effects-panel").textContent).not.toContain("Pele de Árvore Secreta");
  });

  test("Mesa GM & Hub fora de combate: jogador vê seus buffs reais sanitizados (ocultando efeitos GM e origem oculta) e Mestre mantém visão completa", () => {
    const build = makeCleric13("pc-gm", "Aurelio Campanha");
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    const hiddenAssassin = makeCombatant({
      id: "hidden-npc-1",
      name: "Assassino Invisível",
      team: "monsters",
      position: { x: 7, y: 5 },
      abilities: { str: 14, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 5,
      attacks: [],
    });
    hero.activeEffects = [
      {
        id: "pub-buff",
        effectSpecId: "spell:barkskin",
        appliedRound: 1,
        durationRounds: 1300,
        remainingRounds: 1300,
        durationKind: "minutes",
        bonusType: "enhancement",
        conditions: [],
        label: "Pele de Árvore",
        naturalArmorBonus: 5,
        dispellable: true,
      },
      {
        id: "cursed-hidden-source",
        effectSpecId: "gm:shadow-mark",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "unknown-gm",
        sourceActorId: "hidden-npc-1",
        sourceLabel: "Assassino Invisível",
        conditions: [],
        label: "Marca Sombria",
      },
      {
        id: "gm-secret-only",
        effectSpecId: "gm:villain-scry",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "unknown-gm",
        visibility: "gm-only",
        hiddenFromPlayers: true,
        conditions: [],
        label: "Vidência Secreta do Arquivilão",
      },
    ];

    const combat: CombatState = {
      seed: 404,
      rngState: 404,
      round: 2,
      turnIndex: 0,
      initiative: [
        { id: hero.id, total: 16, dex: 12 },
        { id: hiddenAssassin.id, total: 14, dex: 16 },
      ],
      combatants: [hero, hiddenAssassin],
      map: OPEN_MAP,
      log: [],
      status: "active",
      actionLog: [],
    };
    const settings: GmCampaignSettings = {
      version: 1,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "adventurer",
    };

    // Projeção de combate para o jogador (com hidden-npc-1 oculto)
    const playerProj = projectCombatForPlayer(combat, settings, new Set(["hidden-npc-1"]), [build.id]);
    const playerHero = playerProj.combat.combatants.find((c) => c.id === build.id)!;

    const { rerender } = render(
      <CharacterSheet
        build={build}
        editable={false}
        initialTab="effects"
        combat={{
          hp: playerHero.hp,
          maxHp: playerHero.maxHp,
          spells: playerHero.spells,
          combatant: playerHero,
          combatState: playerProj.combat,
          context: "gm-combat",
          viewerRole: "owner",
          revision: "rev-10",
        }}
        perform={vi.fn()}
      />,
    );

    const playerPanel = screen.getByTestId("active-effects-panel");
    expect(playerPanel.textContent).toContain("Pele de Árvore");
    expect(playerPanel.textContent).toContain("Marca Sombria");
    expect(playerPanel.textContent).not.toContain("Assassino Invisível");
    expect(playerPanel.textContent).not.toContain("Vidência Secreta do Arquivilão");

    // Fora de combate (Hub / cena GM) via HeroVitals sanitizados
    const rawVitals = extractHeroVitals(hero, "2026-12-25T12:00:00Z");
    const playerVitals = {
      ...rawVitals,
      activeEffects: sanitizeActiveEffectsForViewer(rawVitals.activeEffects, {
        viewerRole: "player",
        isOwner: true,
        hiddenActorIds: new Set(["hidden-npc-1"]),
      }),
    };
    rerender(
      <CharacterSheet
        build={build}
        editable
        initialTab="effects"
        combat={{
          hp: playerVitals.currentHp,
          maxHp: playerVitals.maxHpSnapshot ?? hero.maxHp,
          spells: [],
          vitals: playerVitals,
          context: "campaign-hub",
          viewerRole: "owner",
          revision: playerVitals.updatedAt,
        }}
        perform={vi.fn()}
      />,
    );

    const hubPanel = screen.getByTestId("active-effects-panel");
    expect(hubPanel.textContent).toContain("Pele de Árvore");
    expect(hubPanel.textContent).not.toContain("Vidência Secreta do Arquivilão");
    expect(within(hubPanel).queryByText(/Assassino Invisível/i)).toBeNull();

    // Visão do Mestre preserva efeito secreto
    rerender(
      <CharacterSheet
        build={build}
        editable={false}
        initialTab="effects"
        combat={{
          hp: hero.hp,
          maxHp: hero.maxHp,
          spells: hero.spells,
          combatant: hero,
          combatState: combat,
          context: "gm-combat",
          viewerRole: "gm",
          revision: "rev-10",
        }}
        perform={vi.fn()}
      />,
    );
    expect(screen.getByTestId("active-effects-panel").textContent).toContain(
      "Vidência Secreta do Arquivilão",
    );
  });
});
