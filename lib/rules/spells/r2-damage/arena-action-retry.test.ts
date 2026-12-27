import { beforeEach, describe, expect, test, vi } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { createInteractiveRollsState } from "@/lib/rules/interactive-rolls";
import type { ArenaMap, CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import type { ArenaRecord } from "@/lib/server/models";

let currentUser: { id: string } | null = null;
let storedArena: ArenaRecord | null = null;
let saveCalls = 0;

vi.mock("@/lib/server/session", () => ({
  getSessionUser: vi.fn(async () => currentUser),
}));

vi.mock("@/lib/server/arenas", () => ({
  loadArena: vi.fn(async () => (storedArena ? structuredClone(storedArena) : null)),
  saveArena: vi.fn(async (record: ArenaRecord) => {
    saveCalls += 1;
    storedArena = structuredClone({ ...record, version: record.version + 1 });
    return { ok: true, arena: structuredClone(storedArena) };
  }),
  authorizeArenaParticipant: vi.fn(async (record: ArenaRecord | null, userId: string) => {
    if (!record) return { ok: false, status: 404, error: "Arena não encontrada" };
    if (record.participants?.some((p) => p.userId === userId)) return { ok: true };
    return { ok: false, status: 403, error: "Sem acesso" };
  }),
}));

import { POST } from "@/app/api/arena/[id]/action/route";

const OPEN_MAP: ArenaMap = { width: 20, height: 20, walls: [] };

function makeDruidBuild(id: string, ownerId: string): CharacterBuild {
  return {
    id,
    name: "Druida Retry",
    raceId: "human",
    classId: "druid",
    level: 8,
    alignment: "N",
    baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 20, cha: 10 },
    levelScores: {},
    skillRanks: { concentration: 11 },
    feats: ["toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 28_000,
    goldCp: 0,
    ownerId,
    grimoire: {
      preparedSpells: { "druid:4": ["flame-strike"] },
      revision: 1,
    },
  };
}

function makeReq(body: unknown): Request {
  return new Request("http://localhost/api/arena/arena-retry-1/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((e) => e.id === actorId);
  return { ...state, turnIndex: Math.max(0, idx) };
}

describe("Arena POST /api/arena/[id]/action — contrato estrito de retry por actionId", () => {
  beforeEach(() => {
    saveCalls = 0;
    currentUser = { id: "user-1" };
    const druidBuild = makeDruidBuild("druid-1", "user-1");
    const druid = combatantFromBuild(druidBuild, { x: 2, y: 2 });
    const ally = makeCombatant({
      id: "ally-1",
      name: "Aliado 1",
      team: "party",
      kind: "pc",
      ownerId: "user-2",
      position: { x: 8, y: 2 },
      abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 100,
      bab: 5,
      attacks: [],
    });
    const foe1 = makeCombatant({
      id: "foe-1",
      name: "Goblin A",
      team: "monsters",
      kind: "monster",
      position: { x: 8, y: 3 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 1,
      bab: 1,
      attacks: [],
    });
    foe1.saves.ref = -20;
    const combat = forceTurn(
      startCombat({
        seed: 3344,
        party: [druid, ally],
        monsters: [foe1],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      druid.id,
    );
    combat.interactiveRolls = createInteractiveRollsState(
      { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1_700_000_000_000 },
      "combat",
    );
    storedArena = {
      id: "arena-retry-1",
      title: "Retry Test",
      mode: "multiplayer",
      progressionPolicy: "legacy-persistent",
      stage: 1,
      seed: 3344,
      builds: [druidBuild],
      combat,
      log: [],
      version: 1,
      settledStage: null,
      reward: null,
      damageHistory: {},
      trades: [],
      updatedAt: new Date(1_700_000_000_000),
      participants: [
        {
          userId: "user-1",
          instanceId: "inst-1",
          sourceKind: "account-character",
          characterId: druidBuild.id,
          sourceCharacterId: druidBuild.id,
          sourceCampaignId: null,
          sourceGmHeroId: null,
          sourceRevision: null,
          buildSnapshot: druidBuild,
        },
        {
          userId: "user-2",
          instanceId: "inst-2",
          sourceKind: "account-character",
          characterId: "ally-1",
          sourceCharacterId: "ally-1",
          sourceCampaignId: null,
          sourceGmHeroId: null,
          sourceRevision: null,
          buildSnapshot: druidBuild,
        },
      ],
    };
  });

  test("mesma actionId + mesmo ator + mesmo payload retorna recibo 200 (inclusive com save pendente); payload ou ator divergente retorna 409/403 sem mutação", async () => {
    const firstAction: CombatAction = {
      type: "cast",
      actorId: "druid-1",
      spellId: "flame-strike",
      targetId: "foe-1",
      actionId: "arena-stable-key-1",
    };

    // 1) Primeira aplicação consome slot e enfileira save do aliado (combate segue active!)
    const res1 = await POST(makeReq(firstAction), {
      params: Promise.resolve({ id: "arena-retry-1" }),
    });
    expect(res1.status).toBe(200);
    expect(saveCalls).toBe(1);
    const body1 = (await res1.json()) as { version: number; combat: CombatState };
    expect(body1.combat.status).toBe("active");
    expect(body1.combat.interactiveRolls?.pending.some((p) => p.actorId === "ally-1")).toBe(true);

    // 2) Retry idêntico (mesmo actionId, mesmo ator, mesmo payload) retorna recibo 200 SEM re-salvar nem gastar 2x
    const resRetry = await POST(makeReq({ ...firstAction }), {
      params: Promise.resolve({ id: "arena-retry-1" }),
    });
    expect(resRetry.status).toBe(200);
    expect(saveCalls).toBe(1);
    const bodyRetry = (await resRetry.json()) as { version: number };
    expect(bodyRetry.version).toBe(body1.version);

    // 3) Mesmo actionId + mesmo ator + PAYLOAD DIVERGENTE (ex.: end-turn ou outro destino) -> 409 Conflict!
    const resDivergentType = await POST(
      makeReq({
        type: "end-turn",
        actorId: "druid-1",
        actionId: "arena-stable-key-1",
      }),
      { params: Promise.resolve({ id: "arena-retry-1" }) },
    );
    expect(resDivergentType.status).toBe(409);
    expect(saveCalls).toBe(1);

    const resDivergentTarget = await POST(
      makeReq({
        ...firstAction,
        targetId: "ally-1",
      }),
      { params: Promise.resolve({ id: "arena-retry-1" }) },
    );
    expect(resDivergentTarget.status).toBe(409);
    expect(saveCalls).toBe(1);

    // 4) Outro jogador tentando reusar actionId com ator do jogador 1 -> 403 Forbidden
    currentUser = { id: "user-2" };
    const resOtherUserSameActor = await POST(makeReq({ ...firstAction }), {
      params: Promise.resolve({ id: "arena-retry-1" }),
    });
    expect(resOtherUserSameActor.status).toBe(403);
    expect(saveCalls).toBe(1);

    // 5) Outro jogador tentando reusar actionId com o PRÓPRIO ator -> 409 Conflict
    const resOtherUserOwnActor = await POST(
      makeReq({
        type: "end-turn",
        actorId: "ally-1",
        actionId: "arena-stable-key-1",
      }),
      { params: Promise.resolve({ id: "arena-retry-1" }) },
    );
    expect(resOtherUserOwnActor.status).toBe(409);
    expect(saveCalls).toBe(1);

    // 6) Mesmo após o aliado resolver o save e o combate terminar (party_won), retry idêntico do user-1 ainda devolve recibo 200,
    //    mas retry com payload divergente continua rejeitado em 409!
    const pendingSaveId = storedArena!.combat.interactiveRolls!.pending[0]!.id;
    const resResolve = await POST(
      makeReq({ type: "resolve-roll", actorId: "ally-1", rollRequestId: pendingSaveId }),
      { params: Promise.resolve({ id: "arena-retry-1" }) },
    );
    expect(resResolve.status).toBe(200);
    expect(storedArena!.combat.status).toBe("party_won");

    currentUser = { id: "user-1" };
    const resPostEndSame = await POST(makeReq({ ...firstAction }), {
      params: Promise.resolve({ id: "arena-retry-1" }),
    });
    expect(resPostEndSame.status).toBe(200);

    const resPostEndDivergent = await POST(
      makeReq({ ...firstAction, destination: { x: 1, y: 1 } }),
      { params: Promise.resolve({ id: "arena-retry-1" }) },
    );
    expect(resPostEndDivergent.status).toBe(409);
  });

  test("rejeita actionId vazio/espaços em branco (400)", async () => {
    const res = await POST(
      makeReq({
        type: "end-turn",
        actorId: "druid-1",
        actionId: "   ",
      }),
      { params: Promise.resolve({ id: "arena-retry-1" }) },
    );
    expect(res.status).toBe(400);
    expect(saveCalls).toBe(0);
  });
});
