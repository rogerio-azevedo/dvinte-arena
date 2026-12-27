/**
 * @vitest-environment jsdom
 */
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useRef } from "react";
import { BRIDGE_GALLERY_ENCOUNTER } from "@/lib/campaign/ch05";
import {
  createCampaignEncounterVision,
  projectCampaignCombatForViewer,
  syncCampaignCombatVision,
  toggleCampaignHeroLight,
} from "@/lib/campaign/vision";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction } from "@/lib/rules/combat/engine";
import { generateCharacter } from "@/lib/game/generate-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { BoardSceneProps } from "@/lib/minis/board-scene";
import type { CharacterBuild, CombatEvent, CombatState } from "@/lib/rules/types";
import { CELL_VISION_CODE } from "@/lib/rules/vision";

let capturedBoardProps: BoardSceneProps | null = null;

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockDynamicBoard(props: BoardSceneProps) {
      capturedBoardProps = props;
      return (
        <div
          data-testid="mock-board-3d"
          data-legolas-pos={
            props.combat.combatants.find((c) => c.id === "legolas")
              ? `${props.combat.combatants.find((c) => c.id === "legolas")!.position.x},${props.combat.combatants.find((c) => c.id === "legolas")!.position.y}`
              : ""
          }
        />
      );
    },
}));

vi.mock("@/components/ArenaBoard3D", () => ({
  ArenaBoard3D: (props: BoardSceneProps) => {
    capturedBoardProps = props;
    return (
      <div
        data-testid="mock-board-3d"
        data-legolas-pos={
          props.combat.combatants.find((c) => c.id === "legolas")
            ? `${props.combat.combatants.find((c) => c.id === "legolas")!.position.x},${props.combat.combatants.find((c) => c.id === "legolas")!.position.y}`
            : ""
        }
      />
    );
  },
}));

import { useCombatPresentation } from "./useCombatPresentation";
import { ArenaClient } from "@/components/ArenaClient";

function makeHeroBuild(id: string, name: string, raceId: string, bag: string[] = []): CharacterBuild {
  const base = generateCharacter({ classId: "fighter", level: 4, seed: 410 });
  return { ...base, id, name, raceId, bag, inventoryInstances: [] };
}

describe("useCombatPresentation & ArenaClient under Fog of War", () => {
  beforeEach(() => {
    capturedBoardProps = null;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("real Power Attack + keeps defeated marker from canonical combat on board rerender", () => {
    const build = { ...makeHeroBuild("power-fighter", "Guerreiro QA", "human"), feats: ["power-attack"], weaponId: "greatsword", shieldId: null };
    const actor = combatantFromBuild(build, {x: 3, y: 3});
    const monster = makeCombatant({id:"dead-monster", name:"Orc derrotado", team:"monsters", kind:"monster", position:{x:5,y:3}, hp:8,bab:1,attacks:[], abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
    const living = {...monster,id:"living-monster",name:"Orc ativo",position:{x:6,y:4}};
    monster.hp = 0;
    monster.conditions = ["dead"];
    let combat: CombatState = {seed:23,rngState:23,round:1,turnIndex:0,initiative:[{id:actor.id,total:20,dex:10},{id:living.id,total:10,dex:10}],combatants:[actor,monster,living],map:{width:12,height:10,walls:[]},log:[],status:"active",actionLog:[]};
    const onAction = vi.fn((action: Parameters<typeof applyAction>[1]) => { combat=applyAction(combat,action); });
    const view = () => <ArenaClient title="QA" combat={combat} builds={[build]} stage={1} canControl={()=>true} onAction={onAction} skipInitialPlayback />;
    const {rerender}=render(view());
    expect(capturedBoardProps?.defeatedVisualIds).toEqual([monster.id]);
    fireEvent.click(screen.getByRole("button",{name:/Táticas/i}));
    fireEvent.click(within(screen.getByRole("dialog",{name:/Talentos e táticas/i})).getByRole("button",{name:/Aumentar Ataque Poderoso/i}));
    expect(onAction).toHaveBeenCalledWith({type:"power-attack",actorId:actor.id,amount:1});
    rerender(view());
    expect(capturedBoardProps?.defeatedVisualIds).toEqual([monster.id]);
    expect(capturedBoardProps?.combat.combatants.find(c=>c.id===actor.id)?.powerAttack).toBe(1);
  });

  test("explicit-seq Fog log revealing older enemy entries never rewinds Legolas to Move 1 start position", async () => {
    const legolas = makeCombatant({
      id: "legolas",
      name: "Legolas",
      team: "party",
      raceId: "elf",
      position: { x: 9, y: 6 },
      abilities: { str: 12, dex: 18, con: 12, int: 10, wis: 12, cha: 10 },
      hp: 28,
      bab: 4,
      attacks: [],
    });
    const orc = makeCombatant({
      id: "orc-2",
      name: "Orc 2",
      team: "monsters",
      position: { x: 14, y: 6 },
      abilities: { str: 16, dex: 10, con: 12, int: 8, wis: 8, cha: 8 },
      hp: 15,
      bab: 2,
      attacks: [],
    });

    const move1Event: CombatEvent = {
      seq: 24,
      type: "move",
      actorId: "legolas",
      path: [
        { x: 7, y: 3 },
        { x: 8, y: 3 },
        { x: 9, y: 3 },
        { x: 9, y: 4 },
        { x: 9, y: 5 },
        { x: 9, y: 6 },
      ],
      message: "Legolas anda 7,5 m.",
    };
    const oldOrcTurnA: CombatEvent = { seq: 5, type: "turn", actorId: "orc-2", message: "Turno de Orc 2." };
    const oldOrcTurnB: CombatEvent = { seq: 11, type: "turn", actorId: "orc-2", message: "Turno de Orc 2." };
    const move2Event: CombatEvent = {
      seq: 25,
      type: "move",
      actorId: "legolas",
      path: [
        { x: 9, y: 6 },
        { x: 10, y: 6 },
        { x: 11, y: 6 },
        { x: 12, y: 6 },
      ],
      message: "Legolas anda 4,5 m.",
    };

    const combatAfterMove1: CombatState = {
      seed: 1,
      rngState: 1,
      round: 7,
      turnIndex: 0,
      initiative: [{ id: "legolas", total: 20, dex: 18 }],
      combatants: [legolas],
      map: structuredClone(BRIDGE_GALLERY_ENCOUNTER.map),
      log: [
        { seq: 0, type: "turn", actorId: "legolas", message: "Turno de Legolas." },
        move1Event,
      ],
      status: "active",
      actionLog: [],
    };

    const { result, rerender } = renderHook(
      ({ combat }) => {
        const boardRef = useRef(null);
        const stageRef = useRef(null);
        return useCombatPresentation({
          combat,
          phone: false,
          skipInitialPlayback: true,
          boardRef,
          stageRef,
        });
      },
      { initialProps: { combat: combatAfterMove1 } },
    );

    expect(result.current.displayCombat.combatants[0]!.position).toEqual({ x: 9, y: 6 });

    // Segundo movimento (4,5 m) revela Orc 2 e faz reaparecer eventos antigos seq 5 e 11 no log filtrado,
    // deslocando move1Event (seq 24) para além do índice logSeen anterior!
    const combatAfterMove2: CombatState = {
      ...combatAfterMove1,
      combatants: [{ ...legolas, position: { x: 12, y: 6 } }, orc],
      initiative: [
        { id: "legolas", total: 20, dex: 18 },
        { id: "orc-2", total: 10, dex: 10 },
      ],
      log: [
        { seq: 0, type: "turn", actorId: "legolas", message: "Turno de Legolas." },
        oldOrcTurnA,
        oldOrcTurnB,
        move1Event,
        move2Event,
      ],
      lastMove: { actorId: "legolas", path: move2Event.path! },
    };

    rerender({ combat: combatAfterMove2 });

    // CRÍTICO: Legolas deve iniciar o playback em (9,6) (origem do move 2), NUNCA rebobinar para (7,3) (origem do move 1)!
    expect(result.current.displayCombat.combatants.find((c) => c.id === "legolas")!.position).toEqual({
      x: 9,
      y: 6,
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(result.current.displayCombat.combatants.find((c) => c.id === "legolas")!.position).toEqual({
      x: 12,
      y: 6,
    });
  });

  test("ArenaClient projects local step-by-step vision, clarifies ambient darkness + torch carrier in HUD, and never recomputes vision in multiplayer", async () => {
    const legolasBuild = makeHeroBuild("legolas", "Legolas", "elf", ["torch"]);
    const callieBuild = makeHeroBuild("callie", "Callie", "halfling", []);
    const legolas = makeCombatant({
      id: "legolas",
      name: "Legolas",
      team: "party",
      kind: "pc",
      raceId: "elf",
      position: { x: 7, y: 3 },
      abilities: { str: 12, dex: 18, con: 12, int: 10, wis: 12, cha: 10 },
      hp: 28,
      bab: 4,
      attacks: [],
    });
    const callie = makeCombatant({
      id: "callie",
      name: "Callie",
      team: "party",
      kind: "pc",
      raceId: "halfling",
      position: { x: 2, y: 6 },
      abilities: { str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 24,
      bab: 3,
      attacks: [],
    });
    const baseCombat: CombatState = {
      seed: 5302,
      rngState: 5302,
      round: 7,
      turnIndex: 0,
      initiative: [
        { id: "legolas", total: 20, dex: 18 },
        { id: "callie", total: 15, dex: 16 },
      ],
      combatants: [legolas, callie],
      map: structuredClone(BRIDGE_GALLERY_ENCOUNTER.map),
      log: [{ seq: 0, type: "turn", actorId: "legolas", message: "Turno de Legolas." }],
      status: "active",
      actionLog: [],
    };
    let visionState = createCampaignEncounterVision(BRIDGE_GALLERY_ENCOUNTER, baseCombat)!;
    visionState.lightSources = visionState.lightSources.map((s) =>
      s.id === "ch05-gallery-entry-torch" ? { ...s, active: false } : s,
    );
    visionState = toggleCampaignHeroLight({
      vision: visionState,
      combat: baseCombat,
      hero: legolasBuild,
      itemId: "torch",
      active: true,
    });
    const proj0 = projectCampaignCombatForViewer({ combat: baseCombat, vision: visionState });

    const movedCombat: CombatState = {
      ...baseCombat,
      combatants: [{ ...legolas, position: { x: 9, y: 6 } }, callie],
      log: [
        ...baseCombat.log,
        {
          seq: 1,
          type: "move",
          actorId: "legolas",
          path: [
            { x: 7, y: 3 },
            { x: 8, y: 3 },
            { x: 9, y: 3 },
            { x: 9, y: 6 },
          ],
          message: "Legolas move.",
        },
      ],
      lastMove: {
        actorId: "legolas",
        path: [
          { x: 7, y: 3 },
          { x: 8, y: 3 },
          { x: 9, y: 3 },
          { x: 9, y: 6 },
        ],
      },
    };
    const visionAfterMove = syncCampaignCombatVision(visionState, movedCombat)!;
    const proj1 = projectCampaignCombatForViewer({ combat: movedCombat, vision: visionAfterMove });

    const projectLocal = vi.fn((stepCombat: CombatState) =>
      projectCampaignCombatForViewer({
        combat: stepCombat,
        vision: { ...visionAfterMove, exploredByKey: visionState.exploredByKey },
      }).vision,
    );

    const { rerender } = render(
      <ArenaClient
        title="Galeria das Correntes"
        combat={proj0.combat}
        builds={[legolasBuild, callieBuild]}
        stage={5}
        canControl={() => true}
        onAction={() => {}}
        vision={proj0.vision}
        projectLocalDisplayVision={projectLocal}
        lightItems={[{ id: "torch", label: "Tocha", active: true }]}
        lightStatusText="🔥 Tocha ativa com Legolas"
        onToggleLight={() => {}}
        skipInitialPlayback
      />,
    );

    // HUD esclarece iluminação ambiente + portador da luz
    expect(screen.getByTestId("vision-hud").textContent).toContain("Ambiente: Escuridão total");
    expect(screen.getByTestId("vision-hud").textContent).toContain("Tocha ativa com Legolas");
    // HUD mantém a hierarquia legível (inclusive a fonte herdada do status de luz).
    const visionHud = screen.getByTestId("vision-hud");
    expect(visionHud.className).toContain("text-[12px]");
    expect(visionHud.className).toContain("sm:text-sm");
    expect(visionHud.className).toContain("flex-wrap");
    expect(screen.getByText("Tocha ativa com Legolas", { exact: false }).className).not.toContain("text-[10px]");
    expect(screen.getByRole("button", { name: "Apagar Tocha" }).className).toContain("sm:text-sm");

    // Aplica movimento: durante playback com Legolas ainda em (7,3), projectLocalDisplayVision projeta em (7,3)!
    rerender(
      <ArenaClient
        title="Galeria das Correntes"
        combat={proj1.combat}
        builds={[legolasBuild, callieBuild]}
        stage={5}
        canControl={() => true}
        onAction={() => {}}
        vision={proj1.vision}
        projectLocalDisplayVision={projectLocal}
        lightItems={[{ id: "torch", label: "Tocha", active: true }]}
        lightStatusText="🔥 Tocha ativa com Legolas"
        onToggleLight={() => {}}
        skipInitialPlayback
      />,
    );

    expect(projectLocal).toHaveBeenCalled();
    expect(capturedBoardProps?.vision?.cells[3 * 20 + 7]).toBe(CELL_VISION_CODE["visible-bright"]);
    expect(capturedBoardProps?.onMoveStep).toBeTypeOf("function");

    // Simula passo intermediário em (8,3)
    act(() => {
      capturedBoardProps?.onMoveStep?.({ actorId: "legolas", position: { x: 8, y: 3 } });
    });
    expect(capturedBoardProps?.vision?.cells[3 * 20 + 8]).toBe(CELL_VISION_CODE["visible-bright"]);

    // Ao encerrar a animação (onMoveStep(null)), reconcilia para a projeção autoritativa final sem voltar para a origem
    act(() => {
      capturedBoardProps?.onMoveStep?.(null);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(capturedBoardProps?.vision).toBe(proj1.vision);

    // Modo multiplayer (sem projectLocalDisplayVision): usa estritamente a projeção do servidor e não ativa onMoveStep
    rerender(
      <ArenaClient
        title="Galeria das Correntes"
        combat={proj1.combat}
        builds={[legolasBuild, callieBuild]}
        stage={5}
        canControl={() => true}
        onAction={() => {}}
        vision={proj1.vision}
        lightItems={[{ id: "torch", label: "Tocha", active: true }]}
        onToggleLight={() => {}}
        skipInitialPlayback
      />,
    );
    expect(capturedBoardProps?.vision).toBe(proj1.vision);
    expect(capturedBoardProps?.onMoveStep).toBeUndefined();
  });
});
