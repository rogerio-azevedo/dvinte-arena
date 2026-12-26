/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ActionBar } from "./ActionBar";
import { ArenaClient } from "@/components/ArenaClient";
import {
  applyAction,
  getAttackSequenceSummary,
  getFullAttackBlockedReason,
  getLegalActions,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, AttackProfile, CombatAction, CombatState } from "@/lib/rules/types";
import type { ViewerVisionProjection } from "@/lib/rules/vision";

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: () => <div data-testid="mock-board-3d" />,
}));

vi.mock("@/lib/client/dice-style", () => ({
  useMyDiceStyle: () => ({ style: null }),
}));

afterEach(cleanup);

const openMap: ArenaMap = {
  width: 12,
  height: 10,
  walls: [],
};

const greatsword: AttackProfile = {
  id: "greatsword",
  name: "Espada larga +2",
  kind: "melee",
  damage: "2d6",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 20,
  damageBonus: 25,
  twoHanded: true,
};

function makeGunther(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}) {
  return makeCombatant({
    id: "pc-gunther",
    name: "Gunther Valorin",
    team: "party",
    kind: "pc",
    position: { x: 4, y: 5 },
    abilities: { str: 18, dex: 14, con: 16, int: 10, wis: 12, cha: 10 },
    hp: 120,
    level: 13,
    bab: 13,
    speed: 30,
    attacks: [greatsword],
    ...overrides,
  });
}

function makeFoe(id: string, name: string, pos: { x: number; y: number }, hp = 150, extra: Partial<Parameters<typeof makeCombatant>[0]> = {}) {
  return makeCombatant({
    id,
    name,
    team: "monsters",
    kind: "monster",
    position: pos,
    abilities: { str: 14, dex: 12, con: 14, int: 8, wis: 10, cha: 8 },
    hp,
    bab: 4,
    attacks: [
      {
        id: "claw",
        name: "Garra",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...extra,
  });
}

function startGuntherFight(foes: ReturnType<typeof makeFoe>[], heroOverrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): CombatState {
  const hero = makeGunther(heroOverrides);
  const state = startCombat({
    seed: 17,
    party: [hero],
    monsters: foes,
    map: openMap,
    rulesVersion: "tactics-v2",
  });
  state.turnIndex = state.initiative.findIndex((e) => e.id === hero.id);
  return state;
}

describe("Lista vermelha Alvos ao alcance na Arena + UX Ataque Total Manual", () => {
  test("ArenaClient desktop reutiliza lista vermelha, dispara 1 ataque por clique com lock contra duplo clique, atualiza alvos após morte e respeita 2º golpe comprometido", () => {
    const orc = makeFoe("m-orc", "Orc Batedor", { x: 5, y: 5 }, 4);
    const bebilith = makeFoe("m-beb", "Bebilith", { x: 4, y: 6 }, 250);
    const farFoe = makeFoe("m-far", "Arqueiro Distante", { x: 10, y: 5 }, 80);
    let combat = startGuntherFight([orc, bebilith, farFoe]);

    const dispatched: CombatAction[] = [];
    const onAction = vi.fn((action: CombatAction) => {
      dispatched.push(action);
    });

    const { rerender } = render(
      <ArenaClient
        title="Arena Local"
        combat={combat}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={onAction}
        skipInitialPlayback
        accessibleTargets
      />,
    );

    // Muda para modo Atacar
    fireEvent.click(screen.getByRole("button", { name: /^Atacar/i }));

    // Lista vermelha mostra apenas inimigos ao alcance (sem Arqueiro Distante)
    const targetList = screen.getByLabelText("Alvos ao alcance");
    expect(within(targetList).getByRole("button", { name: /Atacar: Bebilith/i })).toBeTruthy();
    expect(within(targetList).getByRole("button", { name: /Atacar: Orc Batedor/i })).toBeTruthy();
    expect(within(targetList).queryByRole("button", { name: /Arqueiro Distante/i })).toBeNull();

    // Duplo clique no mesmo estado envia apenas UMA única ação (com sequenceCursor: 0)
    const orcChip = within(targetList).getByRole("button", { name: /Atacar: Orc Batedor/i });
    fireEvent.click(orcChip);
    fireEvent.click(orcChip);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(dispatched[0]).toMatchObject({
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-orc",
      sequenceCursor: 0,
    });

    // Aplica o 1º golpe (mata Orc Batedor) e re-renderiza: durante reprodução de FX a lista fica oculta/travada
    combat = applyAction(combat, dispatched[0]!);
    rerender(
      <ArenaClient
        title="Arena Local"
        combat={combat}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={onAction}
        skipInitialPlayback
        presentationEpoch={0}
        accessibleTargets
      />,
    );
    expect(screen.queryByLabelText("Alvos ao alcance")).toBeNull();

    // Após assentar a animação (nova presentationEpoch), lista vermelha reaparece atualizada sem Orc derrotado
    rerender(
      <ArenaClient
        title="Arena Local"
        combat={combat}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={onAction}
        skipInitialPlayback
        presentationEpoch={1}
        accessibleTargets
      />,
    );

    // Barra mostra progresso 1/3, próximos bônus reais, opção Mover (encerra extras) e Total restante (×2)
    expect(screen.getByLabelText("Sequência de ataque total")).toBeTruthy();
    expect(screen.getByText(/Ataques: 1\/3/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Total restante \(×2\)/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mover \(encerra extras\)/i })).toBeTruthy();

    // Lista vermelha atualizou: Orc derrotado removido, Bebilith permanece clicável com próximo bônus!
    const updatedList = screen.getByLabelText("Alvos ao alcance");
    expect(within(updatedList).queryByRole("button", { name: /Orc Batedor/i })).toBeNull();
    const bebChip = within(updatedList).getByRole("button", { name: /Atacar: Bebilith/i });
    fireEvent.click(bebChip);
    expect(onAction).toHaveBeenCalledTimes(2);
    expect(dispatched[1]).toMatchObject({
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-beb",
      sequenceCursor: 1,
    });

    // Aplica 2º golpe e assenta apresentação: compromete rodada completa, bloqueia Mover e atualiza para 2/3
    combat = applyAction(combat, dispatched[1]!);
    rerender(
      <ArenaClient
        title="Arena Local"
        combat={combat}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={onAction}
        skipInitialPlayback
        presentationEpoch={2}
        accessibleTargets
      />,
    );
    expect(screen.getByText(/Ataques: 2\/3/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Mover \(encerra extras\)/i })).toBeNull();
    const moveBtn = screen.getByRole("button", { name: /^Mover/i });
    expect((moveBtn as HTMLButtonElement).disabled).toBe(true);
  });

  test("Respeita Fog of War e altura 3D sem vazar inimigos ocultos e exibe estado vazio 'Nenhum inimigo ao alcance'", () => {
    const hiddenFoe = makeFoe("m-hidden", "Assassino Oculto", { x: 5, y: 5 }, 60);
    const highFoe = makeFoe("m-fly", "Harpia Alta", { x: 4, y: 6 }, 60, {
      flySpeed: 60,
      flyManeuverability: "good",
      flight: {
        schemaVersion: 1,
        mode: "flying",
        elevationFeet: 25,
        headingDeg: 180,
        forwardMovedThisTurnFeet: 0,
        levelFeetSinceDescent: 0,
        straightFeetSinceTurn: 0,
      },
    });
    const combat = startGuntherFight([hiddenFoe, highFoe]);

    // Projeção de Fog onde (5,5) NÃO é visível (apenas (4,5) visível)
    const cells = new Array<0 | 1 | 2 | 3 | 4>(openMap.width * openMap.height).fill(0);
    cells[5 * openMap.width + 4] = 4;
    const fogVision: ViewerVisionProjection = {
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
      width: openMap.width,
      height: openMap.height,
      cells,
      visibleLightSources: [],
      observerSummary: {
        heroId: "pc-gunther",
        heroName: "Gunther Valorin",
        badges: [],
      },
    };

    render(
      <ArenaClient
        title="Arena com Fog"
        combat={combat}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={vi.fn()}
        vision={fogVision}
        skipInitialPlayback
        accessibleTargets
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Atacar/i }));
    const region = screen.getByLabelText("Alvos ao alcance");
    expect(within(region).queryByRole("button", { name: /Assassino Oculto/i })).toBeNull();
    expect(within(region).queryByRole("button", { name: /Harpia Alta/i })).toBeNull();
    expect(within(region).getByText("Nenhum inimigo ao alcance")).toBeTruthy();
  });

  test("Lista grande (12 inimigos) usa scroll limitado sem cobrir mapa; modo mobile (390px) renderiza sequência e chips sem conflito com Voar/Magia", () => {
    const foes = Array.from({ length: 12 }, (_, i) =>
      makeFoe(`m-${i + 1}`, `Goblin ${i + 1}`, { x: 5 + (i % 3), y: 4 + Math.floor(i / 3) }, 200),
    );
    const combat = startGuntherFight([foes[0]!, foes[1]!], {
      flySpeed: 60,
      flyManeuverability: "good",
      spellcasting: "prepared",
      spellAbility: "wis",
      casterLevel: 5,
      spells: [{ id: "bless", remaining: 1 }],
    });
    const after1 = applyAction(combat, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-1",
      attackId: greatsword.id,
    });
    const actorAfter1 = after1.combatants.find((c) => c.id === "pc-gunther")!;
    const seqSummary = getAttackSequenceSummary(after1, actorAfter1);
    const legal = getLegalActions(after1, "pc-gunther");

    // Desktop com 12 alvos
    const { rerender } = render(
      <ActionBar
        actor={actorAfter1}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Escolha o alvo"
        disabled={false}
        accessibleTargets
        attackSequence={seqSummary}
        targets={foes.map((f) => ({ id: f.id, name: f.name }))}
        onTarget={vi.fn()}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    const desktopTargets = screen.getByLabelText("Alvos ao alcance");
    expect(desktopTargets.className).toContain("max-h-24");
    expect(desktopTargets.className).toContain("overflow-y-auto");
    expect(within(desktopTargets).getAllByRole("button")).toHaveLength(12);

    // Mobile 390px com Voar + Magia + Sequência ativa + chips vermelhos tocáveis
    rerender(
      <ActionBar
        actor={actorAfter1}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Toque no alvo"
        disabled={false}
        phone
        canFlyMode
        attackSequence={seqSummary}
        targets={[{ id: "m-1", name: "Goblin 1", altitudeLabel: "+6 m" }]}
        onTarget={vi.fn()}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    expect(screen.getByText(/Ataques: 1\/3/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Goblin 1 · \+6 m/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Voar/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Magia/i })).toBeTruthy();

    // Motivo explícito quando ataque total está bloqueado (ex.: moveu antes de atacar)
    const moved = applyAction(
      startGuntherFight([makeFoe("m-1", "Goblin", { x: 6, y: 5 })], { position: { x: 4, y: 5 } }),
      {
        type: "move",
        actorId: "pc-gunther",
        path: [
          { x: 4, y: 5 },
          { x: 5, y: 5 },
        ],
        destination: { x: 5, y: 5 },
      },
    );
    const movedActor = moved.combatants.find((c) => c.id === "pc-gunther")!;
    rerender(
      <ActionBar
        actor={movedActor}
        mode="attack"
        spellId={null}
        legal={getLegalActions(moved, "pc-gunther")}
        hint="Clique no inimigo"
        disabled={false}
        accessibleTargets
        fullAttackBlockedReason={getFullAttackBlockedReason(moved, movedActor)}
        targets={[{ id: "m-1", name: "Goblin" }]}
        onTarget={vi.fn()}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    expect(screen.getByText(/Ataque único · Já se deslocou neste turno/i)).toBeTruthy();
  });
});
