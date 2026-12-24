import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatEvent, CombatState } from "@/lib/rules/types";
import { CampaignPresentationCursor } from "./campaign-presentation";

function makeCombat(round: number, log: CombatEvent[]): CombatState {
  const hero = makeCombatant({
    id: "kael",
    name: "Kael",
    team: "party",
    position: { x: 2, y: 2 },
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 121,
    bab: 6,
    attacks: [],
  });
  const construct = makeCombatant({
    id: "c1",
    name: "Construto Astral 1",
    team: "monsters",
    position: { x: 4, y: 2 },
    abilities: { str: 16, dex: 10, con: 10, int: 0, wis: 10, cha: 1 },
    hp: 40,
    bab: 3,
    attacks: [],
  });
  return {
    seed: 1,
    rngState: 1,
    round,
    turnIndex: 0,
    initiative: [
      { id: "c1", total: 18, dex: 10 },
      { id: "kael", total: 14, dex: 12 },
    ],
    combatants: [hero, construct],
    map: { width: 12, height: 10, walls: [] },
    log,
    status: "active",
    actionLog: [],
  };
}

describe("CampaignPresentationCursor", () => {
  test("desacopla session.revision de eventos de combate e preserva fila de ações rápidas MCP", () => {
    const cursor = new CampaignPresentationCursor();
    const baseLog: CombatEvent[] = [
      { seq: 0, type: "turn", actorId: "c1", message: "Turno de Construto Astral 1." },
    ];

    // Primeira hidratação
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "gm",
        revision: 10,
        combat: makeCombat(1, baseLog),
      }),
    ).toEqual({ apply: true, epoch: 0, reset: false });

    // Mesma revisão duplicada: ignorada
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "gm",
        revision: 10,
        combat: makeCombat(1, baseLog),
      }),
    ).toEqual({ apply: false, epoch: 0, reset: false });

    // Mudança narrativa/áudio avança session.revision sem novos logs de combate -> NÃO dá reset
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "gm",
        revision: 12,
        combat: makeCombat(1, baseLog),
      }),
    ).toEqual({ apply: true, epoch: 0, reset: false });

    // Turno delegado MCP rápido (movimento + ataque Slam + dano + passar turno = rev 12 -> 15 em 1 fetch)
    const afterMcpLog: CombatEvent[] = [
      ...baseLog,
      {
        seq: 1,
        type: "move",
        actorId: "c1",
        path: [
          { x: 4, y: 2 },
          { x: 3, y: 2 },
        ],
        message: "Construto Astral 1 move-se.",
      },
      {
        seq: 2,
        type: "hit",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 20, value: 19 }],
        bonus: 6,
        total: 25,
        dc: 20,
        message: "Slam acerta Kael.",
      },
      {
        seq: 3,
        type: "damage",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 6, value: 4 }],
        bonus: 1,
        total: 5,
        message: "5 de dano em Kael.",
      },
      { seq: 4, type: "turn", actorId: "kael", message: "Vez de Kael." },
    ];
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "gm",
        revision: 15,
        combat: makeCombat(1, afterMcpLog),
      }),
    ).toEqual({ apply: true, epoch: 0, reset: false });

    // Resposta antiga fora de ordem é rejeitada
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "gm",
        revision: 13,
        combat: makeCombat(1, baseLog),
      }),
    ).toEqual({ apply: false, epoch: 0, reset: false });
  });

  test("incrementa epoch em troca de run, retorno à cena, troca de visão GM/jogador, aba oculta e salto grande", () => {
    const cursor = new CampaignPresentationCursor({ maxLiveSteps: 3 });
    const log1: CombatEvent[] = [{ seq: 0, type: "turn", actorId: "c1", message: "" }];

    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "gm",
        revision: 1,
        combat: makeCombat(1, log1),
      }),
    ).toEqual({ apply: true, epoch: 0, reset: false });

    // Alternar para "Ver como jogador" -> epoch++
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "player:kael",
        revision: 1,
        combat: makeCombat(1, log1),
      }),
    ).toEqual({ apply: true, epoch: 1, reset: true });

    // Aba oculta + retorno na mesma revisão -> descarta fila sem replay (epoch++)
    cursor.suspend();
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "player:kael",
        revision: 1,
        combat: makeCombat(1, log1),
        hidden: true,
      }),
    ).toEqual({ apply: false, epoch: 1, reset: false });
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "player:kael",
        revision: 1,
        combat: makeCombat(1, log1),
        hidden: false,
      }),
    ).toEqual({ apply: true, epoch: 2, reset: true });

    // Salto de várias rodadas (> 1 rodada) -> snap consolidado sem replay
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "player:kael",
        revision: 9,
        combat: makeCombat(4, [
          ...log1,
          {
            seq: 1,
            type: "miss",
            actorId: "c1",
            targetId: "kael",
            dice: [{ sides: 20, value: 2 }],
            total: 8,
            dc: 20,
            message: "",
          },
        ]),
      }),
    ).toEqual({ apply: true, epoch: 3, reset: true });

    // Salto com muitos passos de playback (> maxLiveSteps=3) -> snap sem replay
    const burst: CombatEvent[] = [...log1];
    for (let i = 1; i <= 5; i += 1) {
      burst.push({
        seq: i + 10,
        type: "miss",
        actorId: "c1",
        targetId: "kael",
        dice: [{ sides: 20, value: 3 }],
        total: 9,
        dc: 20,
        message: "",
      });
    }
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r1",
        viewerScope: "player:kael",
        revision: 10,
        combat: makeCombat(4, burst),
      }),
    ).toEqual({ apply: true, epoch: 4, reset: true });

    // Fim do encontro (retorno à cena, runId=null) -> epoch++
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: null,
        viewerScope: "player:kael",
        revision: 11,
        combat: null,
      }),
    ).toEqual({ apply: true, epoch: 5, reset: true });

    // Novo encontro (rematch / novo runId) -> epoch++
    expect(
      cursor.accept({
        sessionId: "s1",
        runId: "r2",
        viewerScope: "player:kael",
        revision: 12,
        combat: makeCombat(1, log1),
      }),
    ).toEqual({ apply: true, epoch: 6, reset: true });
  });
});
