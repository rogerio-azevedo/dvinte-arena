import { describe, expect, it } from "vitest";
import { eventToDiceBatch, parseCellString } from "./event-dice";
import type { GmEventEntry } from "./types";

describe("eventToDiceBatch — dados 3D fora de combate", () => {
  it("converte CheckOutcome de resistência com CD e bônus", () => {
    const ev: GmEventEntry = {
      id: "ev-1",
      seq: 5,
      visibility: "public",
      kind: "check",
      summary: "Kael — Armadilha de flechas: Passou (19 vs CD 14)",
      payload: {
        check: {
          kind: "save",
          subkind: "ref",
          saveType: "ref",
          actorId: "hero-kael",
          targetId: "hero-kael",
          sourceLabel: "Armadilha de flechas",
          dice: [{ sides: 20, value: 15 }],
          bonus: 4,
          modifiers: [{ label: "Reflexos", value: 4 }],
          total: 19,
          dc: 14,
          status: "success",
          appliedSummary: "Sucesso",
          rulesVersion: "checks-v3",
        },
      },
      createdAt: "2026-12-24T12:00:00Z",
    };

    const batch = eventToDiceBatch(ev);
    expect(batch).not.toBeNull();
    expect(batch!.id).toBe("evt:ev-1");
    expect(batch!.actorName).toBe("Kael");
    expect(batch!.stages).toHaveLength(1);
    expect(batch!.stages[0]).toMatchObject({
      kind: "save",
      dice: [{ sides: 20, value: 15 }],
      bonus: 4,
      total: 19,
      dc: 14,
      outcome: "success",
      saveType: "ref",
    });
  });

  it("converte perícia aberta (sem CD) omitindo outcome de sucesso/falha", () => {
    const ev: GmEventEntry = {
      id: "ev-open",
      seq: 6,
      visibility: "public",
      kind: "check",
      summary: "Kael — Diplomacia: d20 12 +3 = 15",
      payload: {
        check: {
          kind: "skill",
          subkind: "diplomacy",
          actorId: "hero-kael",
          sourceLabel: "Diplomacia",
          dice: [{ sides: 20, value: 12 }],
          bonus: 3,
          modifiers: [{ label: "Diplomacia", value: 3 }],
          total: 15,
          status: "success",
          appliedSummary: "Total 15",
          rulesVersion: "checks-v3",
        },
      },
      createdAt: "2026-12-24T12:01:00Z",
    };

    const batch = eventToDiceBatch(ev);
    expect(batch).not.toBeNull();
    expect(batch!.stages[0]!.total).toBe(15);
    expect(batch!.stages[0]!.dc).toBeUndefined();
    expect(batch!.stages[0]!.outcome).toBeUndefined();
  });

  it("converte SceneCheckRecord de percepção com penalidade de postura", () => {
    const ev: GmEventEntry = {
      id: "ev-perc",
      seq: 7,
      visibility: "public",
      kind: "check",
      summary: "Lyra rolou Ouvir: 11 (Falha)",
      payload: {
        check: {
          id: "chk-1",
          cueOccurrenceId: "cue-1",
          heroId: "hero-lyra",
          heroName: "Lyra",
          skillId: "listen",
          skillName: "Ouvir",
          d20: 14,
          sheetBonus: 7,
          stancePenalty: -10,
          total: 11,
          dc: 12,
          success: false,
          narrative: "Nada",
          rolledAt: 1000,
        },
      },
      createdAt: "2026-12-24T12:02:00Z",
    };

    const batch = eventToDiceBatch(ev);
    expect(batch).not.toBeNull();
    expect(batch!.actorName).toBe("Lyra");
    expect(batch!.stages[0]).toMatchObject({
      kind: "skill",
      dice: [{ sides: 20, value: 14 }],
      bonus: -3,
      total: 11,
      dc: 12,
      outcome: "fail",
    });
  });

  it("converte rolagem de arbitragem manual e ignora eventos sem dados", () => {
    const rollEv: GmEventEntry = {
      id: "ev-man",
      seq: 8,
      visibility: "gm-secret",
      kind: "gm-intervention",
      summary: "[Arbitragem] Desmoronamento",
      payload: {
        roll: {
          expr: "2d6+2",
          total: 10,
          rolls: [5, 3],
          dice: [
            { sides: 6, value: 5 },
            { sides: 6, value: 3 },
          ],
        },
      },
      createdAt: "2026-12-24T12:03:00Z",
    };

    const batch = eventToDiceBatch(rollEv);
    expect(batch).not.toBeNull();
    expect(batch!.actorName).toContain("[Secreto GM]");
    expect(batch!.stages[0]).toMatchObject({
      kind: "special",
      dice: [
        { sides: 6, value: 5 },
        { sides: 6, value: 3 },
      ],
      bonus: 2,
      total: 10,
    });

    const narrativeEv: GmEventEntry = {
      id: "ev-nar",
      seq: 9,
      visibility: "public",
      kind: "narration",
      summary: "[Narração] A névoa avança.",
      payload: { messageStyle: "narration", text: "A névoa avança." },
      createdAt: "2026-12-24T12:04:00Z",
    };
    expect(eventToDiceBatch(narrativeEv)).toBeNull();
  });

  it("parseCellString interpreta coordenadas válidas e rejeita inválidas", () => {
    expect(parseCellString("5,4")).toEqual({ x: 5, y: 4 });
    expect(parseCellString(" 12,0 ")).toEqual({ x: 12, y: 0 });
    expect(parseCellString("x,y")).toBeNull();
    expect(parseCellString(undefined)).toBeNull();
  });
});
