/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ActionBar } from "./ActionBar";
import { ArenaClient } from "@/components/ArenaClient";
import { getEmptyAttackTargetsMessage } from "./attack-target-feedback";
import { FOREST_PREDATOR_ENCOUNTER } from "@/lib/campaign/ch06";
import {
  createCampaignEncounterVision,
  projectCampaignCombatForViewer,
  resolveCampaignActionWithFogBump,
  syncCampaignCombatVision,
} from "@/lib/campaign/vision";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, AttackProfile, CombatAction, Combatant, CombatState } from "@/lib/rules/types";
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

const swordPlus3: AttackProfile = {
  id: "greatsword-plus-3",
  name: "Espada larga +3",
  kind: "melee",
  damage: "2d6",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 5,
  damageBonus: 10,
  twoHanded: true,
};

function makeGunther(pos = { x: 3, y: 5 }): Combatant {
  const base = makeCombatant({
    id: "pc-gunther",
    name: "Gunther Valorin",
    team: "party",
    kind: "pc",
    position: pos,
    abilities: { str: 24, dex: 14, con: 18, int: 10, wis: 12, cha: 12 },
    hp: 165,
    level: 15,
    bab: 15,
    speed: 30,
    attacks: [swordPlus3],
  });
  return {
    ...base,
    freedomOfMovement: true,
    activeEffects: [
      {
        id: "buff:bless",
        effectSpecId: "spell:bless",
        label: "Bênção",
        appliedRound: 1,
        conditions: [],
        attackBonus: 5,
        remainingRounds: 10,
      },
      {
        id: "buff:haste",
        effectSpecId: "spell:haste",
        label: "Velocidade",
        appliedRound: 1,
        conditions: [],
        extraAttack: true,
        remainingRounds: 10,
      },
    ],
  };
}

function makeSpider(id: string, name: string, pos: { x: number; y: number }, hp = 260) {
  return makeCombatant({
    id,
    name,
    team: "monsters",
    kind: "monster",
    position: pos,
    abilities: { str: 16, dex: 16, con: 14, int: 2, wis: 10, cha: 4 },
    hp,
    armorBonus: 10,
    bab: 10,
    speed: 30,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 4,
        damageBonus: 4,
      },
    ],
  });
}

describe("UI P0 — Sequência de ataque sob Fog do Cap. 6 e feedback honesto sem alvos", () => {
  test("ArenaClient com projeção Fog do Cap. 6 mantém banner 1/4 e botão do alvo Caçadora da Teia Ancestral 4 após 1º ataque normal", () => {
    const gunther = makeGunther({ x: 3, y: 5 });
    const hiddenSpider = makeSpider("valdoria-ch06-predator-enemy-2", "Caçadora da Teia Ancestral 2", { x: 16, y: 10 });
    const spider4 = makeSpider("valdoria-ch06-predator-enemy-4", "Caçadora da Teia Ancestral 4", { x: 4, y: 6 });

    const raw = startCombat({
      seed: 2712,
      party: [gunther],
      monsters: [hiddenSpider, spider4],
      map: structuredClone(FOREST_PREDATOR_ENCOUNTER.map),
      rulesVersion: "tactics-v2",
    });
    let combat: CombatState = {
      ...raw,
      initiative: [
        { id: hiddenSpider.id, total: 22, dex: 16 },
        { id: spider4.id, total: 18, dex: 16 },
        { id: gunther.id, total: 14, dex: 14 },
      ],
      turnIndex: 2,
    };
    let vision = createCampaignEncounterVision(FOREST_PREDATOR_ENCOUNTER, combat);

    const dispatched: CombatAction[] = [];
    const onAction = vi.fn((action: CombatAction) => {
      dispatched.push(action);
    });

    // 1º ataque normal aplicado no combate autoritativo (como faz CampaignClient.handleAction)
    combat = resolveCampaignActionWithFogBump({
      combat,
      vision,
      action: {
        type: "attack",
        actorId: gunther.id,
        targetId: spider4.id,
        attackId: swordPlus3.id,
        sequenceCursor: 0,
      },
      applyOpts: { aooMode: "prompt" },
    }).combat;
    vision = syncCampaignCombatVision(vision, combat) ?? vision;

    const proj1 = projectCampaignCombatForViewer({ combat, vision });
    expect(proj1.hiddenEnemyIds).toContain(hiddenSpider.id);
    expect(proj1.combat.turnIndex).toBe(1); // deslocado pela aranha oculta!

    render(
      <ArenaClient
        title="A Tecelã das Raízes"
        combat={proj1.combat}
        vision={proj1.vision}
        builds={[]}
        stage={6}
        canControl={() => true}
        onAction={onAction}
        skipInitialPlayback
        accessibleTargets
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Atacar/i }));

    // Banner 1/4 presente e alvo Caçadora da Teia Ancestral 4 selecionável (SEM falso "Nenhum inimigo ao alcance"!)
    expect(screen.getByText(/Ataques: 1\/4/i)).toBeTruthy();
    const targetRegion = screen.getByLabelText("Alvos ao alcance");
    const spiderBtn = within(targetRegion).getByRole("button", {
      name: /Caçadora da Teia Ancestral 4/i,
    });
    expect(spiderBtn).toBeTruthy();
    expect(within(targetRegion).queryByText("Nenhum inimigo ao alcance")).toBeNull();
    expect(within(targetRegion).queryByRole("button", { name: /Caçadora da Teia Ancestral 2/i })).toBeNull();

    // Clicar no alvo dispara o 2º golpe com sequenceCursor = 1
    fireEvent.click(spiderBtn);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({
      type: "attack",
      actorId: gunther.id,
      targetId: spider4.id,
      sequenceCursor: 1,
    });
  });

  test("Exibe motivo honesto quando ação padrão ou completa já foi gasta (mesmo com inimigo adjacente)", () => {
    const gunther = makeGunther({ x: 3, y: 5 });
    const spider4 = makeSpider("m-spider4", "Caçadora da Teia Ancestral 4", { x: 5, y: 5 });

    const raw = startCombat({
      seed: 19,
      party: [gunther],
      monsters: [spider4],
      map: openMap,
      rulesVersion: "tactics-v2",
    });
    let combat: CombatState = {
      ...raw,
      initiative: [
        { id: gunther.id, total: 20, dex: 14 },
        { id: spider4.id, total: 10, dex: 16 },
      ],
      turnIndex: 0,
    };

    // Move 1,5 m + ataca 1× (regra 3.5 válida: ação padrão gasta, sem ataque total)
    combat = applyAction(combat, {
      type: "move",
      actorId: gunther.id,
      path: [
        { x: 3, y: 5 },
        { x: 4, y: 5 },
      ],
      destination: { x: 4, y: 5 },
    });
    combat = applyAction(combat, {
      type: "attack",
      actorId: gunther.id,
      targetId: spider4.id,
      attackId: swordPlus3.id,
    });

    const { rerender } = render(
      <ArenaClient
        title="Arena"
        combat={combat}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={vi.fn()}
        skipInitialPlayback
        accessibleTargets
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Atacar/i }));
    const region = screen.getByLabelText("Alvos ao alcance");
    expect(within(region).getByText("Ação padrão já gasta neste turno")).toBeTruthy();
    expect(within(region).queryByText("Nenhum inimigo ao alcance")).toBeNull();

    // Agora testa ação completa já gasta (após full-attack)
    const fullStart = startCombat({
      seed: 20,
      party: [makeGunther({ x: 4, y: 5 })],
      monsters: [makeSpider("m-spider4", "Caçadora da Teia Ancestral 4", { x: 5, y: 5 }, 500)],
      map: openMap,
      rulesVersion: "tactics-v2",
    });
    const afterFull = applyAction(
      {
        ...fullStart,
        initiative: [
          { id: "pc-gunther", total: 20, dex: 14 },
          { id: "m-spider4", total: 10, dex: 16 },
        ],
        turnIndex: 0,
      },
      {
        type: "full-attack",
        actorId: "pc-gunther",
        targetId: "m-spider4",
        attackId: swordPlus3.id,
      },
    );

    rerender(
      <ArenaClient
        title="Arena"
        combat={afterFull}
        builds={[]}
        stage={1}
        canControl={() => true}
        onAction={vi.fn()}
        skipInitialPlayback
        presentationEpoch={2}
        accessibleTargets
      />,
    );
    const regionFull = screen.getByLabelText("Alvos ao alcance");
    expect(within(regionFull).getByText("Ação completa já gasta neste turno")).toBeTruthy();
  });

  test("Exibe 'Fora do alcance (3 m · alcance 1,5 m)' em diagonal 3D no terraço do Cap. 6 e 'Alvo abatido' quando inimigo visível morreu, sem vazar ocultos no Fog", () => {
    // 1) Diagonal 3D no terraço do Cap. 6: (5,2 elev 0) vs (6,1 elev 5) = 10 pés (3 m)
    const ledgeStart = startCombat({
      seed: 27,
      party: [makeGunther({ x: 5, y: 2 })],
      monsters: [makeSpider("m-ledge", "Caçadora do Terraço", { x: 6, y: 1 })],
      map: structuredClone(FOREST_PREDATOR_ENCOUNTER.map),
      rulesVersion: "tactics-v2",
    });
    const ledgeCombat: CombatState = {
      ...ledgeStart,
      initiative: [
        { id: "pc-gunther", total: 20, dex: 14 },
        { id: "m-ledge", total: 10, dex: 16 },
      ],
      turnIndex: 0,
    };

    const { rerender } = render(
      <ArenaClient
        title="Terraço Cap. 6"
        combat={ledgeCombat}
        builds={[]}
        stage={6}
        canControl={() => true}
        onAction={vi.fn()}
        skipInitialPlayback
        accessibleTargets
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Atacar/i }));
    expect(
      within(screen.getByLabelText("Alvos ao alcance")).getByText("Fora do alcance (3 m · alcance 1,5 m)"),
    ).toBeTruthy();

    // 2) Inimigo visível abatido (morto)
    const deadCombat: CombatState = {
      ...ledgeCombat,
      combatants: ledgeCombat.combatants.map((c) =>
        c.id === "m-ledge" ? { ...c, hp: -12, conditions: ["dead"] } : c,
      ),
    };
    rerender(
      <ArenaClient
        title="Alvo abatido"
        combat={deadCombat}
        builds={[]}
        stage={6}
        canControl={() => true}
        onAction={vi.fn()}
        skipInitialPlayback
        presentationEpoch={2}
        accessibleTargets
      />,
    );
    expect(
      within(screen.getByLabelText("Alvos ao alcance")).getByText(/Alvo abatido/i),
    ).toBeTruthy();

    // 3) Fog oculta inimigo a 3 m -> NÃO pode revelar distância "3 m" nem nome!
    const fogCells = new Array<0 | 1 | 2 | 3 | 4>(
      FOREST_PREDATOR_ENCOUNTER.map.width * FOREST_PREDATOR_ENCOUNTER.map.height,
    ).fill(0);
    fogCells[2 * FOREST_PREDATOR_ENCOUNTER.map.width + 5] = 4; // apenas célula de Gunther visível
    const strictFog: ViewerVisionProjection = {
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
      width: FOREST_PREDATOR_ENCOUNTER.map.width,
      height: FOREST_PREDATOR_ENCOUNTER.map.height,
      cells: fogCells,
      visibleLightSources: [],
      observerSummary: { heroId: "pc-gunther", heroName: "Gunther Valorin", badges: [] },
    };
    rerender(
      <ArenaClient
        title="Fog Estrito"
        combat={ledgeCombat}
        vision={strictFog}
        builds={[]}
        stage={6}
        canControl={() => true}
        onAction={vi.fn()}
        skipInitialPlayback
        presentationEpoch={3}
        accessibleTargets
      />,
    );
    const fogRegion = screen.getByLabelText("Alvos ao alcance");
    expect(within(fogRegion).getByText("Nenhum inimigo ao alcance")).toBeTruthy();
    expect(fogRegion.textContent).not.toContain("3 m");
    expect(fogRegion.textContent).not.toContain("Caçadora");
  });

  test("ActionBar mobile também exibe motivo honesto quando ação padrão já foi gasta (sem falso 'Nenhum inimigo ao alcance')", () => {
    const start = startCombat({
      seed: 31,
      party: [makeGunther({ x: 3, y: 5 })],
      monsters: [makeSpider("m-spider4", "Caçadora da Teia Ancestral 4", { x: 5, y: 5 })],
      map: openMap,
      rulesVersion: "tactics-v2",
    });
    let combat: CombatState = {
      ...start,
      initiative: [
        { id: "pc-gunther", total: 20, dex: 14 },
        { id: "m-spider4", total: 10, dex: 16 },
      ],
      turnIndex: 0,
    };
    combat = applyAction(combat, {
      type: "move",
      actorId: "pc-gunther",
      path: [
        { x: 3, y: 5 },
        { x: 4, y: 5 },
      ],
      destination: { x: 4, y: 5 },
    });
    combat = applyAction(combat, {
      type: "attack",
      actorId: "pc-gunther",
      targetId: "m-spider4",
      attackId: swordPlus3.id,
    });
    const actor = combat.combatants.find((c) => c.id === "pc-gunther")!;
    const msg = getEmptyAttackTargetsMessage({
      combat,
      actor,
      legal: [],
      attackSequence: null,
    });
    expect(msg).toBe("Ação padrão já gasta neste turno");

    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={[]}
        hint={msg}
        disabled={false}
        phone
        targets={[]}
        emptyAttackTargetsMessage={msg}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    expect(screen.getAllByText("Ação padrão já gasta neste turno").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Nenhum inimigo ao alcance")).toBeNull();
  });
});
