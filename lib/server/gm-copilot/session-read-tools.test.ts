import { describe, expect, it } from "vitest";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
  GM_COPILOT_SCOPE_DESCRIPTORS,
} from "@/lib/game/gm-copilot/scopes";
import type { ArenaMap, Combatant } from "@/lib/rules/types";
import {
  getSessionStateInputSchema,
  listActiveSessionsInputSchema,
  renderCombatAsciiBoard,
} from "./session-read-tools";

const CAMP_ID = "00000000-0000-4000-8000-000000000001";
const SESS_ID = "00000000-0000-4000-8000-000000000002";

describe("Copiloto MCP (Fatia 3A) — Escopo session:read, schemas e miniatura ASCII", () => {
  it("expõe escopo read-only session:read no catálogo OAuth", () => {
    expect(GM_COPILOT_SCOPES).toContain("session:read");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("session:read");
    const desc = GM_COPILOT_SCOPE_DESCRIPTORS.find((d) => d.scope === "session:read");
    expect(desc?.readOnly).toBe(true);
  });

  it("valida schemas estritos de list_active_sessions e get_session_state", () => {
    expect(listActiveSessionsInputSchema.safeParse({ campaignId: CAMP_ID }).success).toBe(true);
    expect(
      listActiveSessionsInputSchema.safeParse({ campaignId: CAMP_ID, extra: 1 }).success,
    ).toBe(false);

    for (const view of ["overview", "combat", "events", "party_sheets"] as const) {
      expect(
        getSessionStateInputSchema.safeParse({
          campaignId: CAMP_ID,
          sessionId: SESS_ID,
          view,
        }).success,
      ).toBe(true);
    }

    expect(
      getSessionStateInputSchema.safeParse({
        campaignId: CAMP_ID,
        sessionId: SESS_ID,
        view: "raw_db",
      }).success,
    ).toBe(false);

    expect(
      getSessionStateInputSchema.safeParse({
        campaignId: CAMP_ID,
        sessionId: SESS_ID,
        limit: 200,
      }).success,
    ).toBe(false);
  });

  it("renderiza miniatura ASCII compacta com paredes, portas, luzes, heróis, aliados e inimigos", () => {
    const map: ArenaMap = {
      width: 6,
      height: 4,
      walls: ["0,0", "1,0", "2,0"],
    };
    const makeUnit = (overrides: Partial<Combatant>): Combatant =>
      ({
        id: "u1",
        name: "Unidade",
        team: "party",
        kind: "pc",
        size: "medium",
        reachFeet: 5,
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 20,
        maxHp: 20,
        armorBonus: 0,
        shieldBonus: 0,
        naturalArmor: 0,
        deflection: 0,
        dodge: 0,
        maxDex: null,
        bab: 1,
        initiativeBonus: 0,
        saves: { fort: 1, ref: 1, will: 1 },
        speed: 30,
        attacks: [],
        position: { x: 1, y: 1 },
        conditions: [],
        feats: [],
        sneakAttackDice: 0,
        spells: [],
        spellSlots: [],
        casterLevel: 0,
        spellcasting: "none",
        spellAbility: "int",
        level: 1,
        rageRemaining: 0,
        rageRounds: 0,
        rageHpBonus: 0,
        smiteRemaining: 0,
        smiteArmed: false,
        layOnHands: 0,
        uncannyDodge: false,
        intelligence: 10,
        cr: 1,
        damageReduction: 0,
        undead: false,
        construct: false,
        aooRemaining: 1,
        usedStandard: false,
        usedMove: false,
        usedFullRound: false,
        fiveFootStepUsed: false,
        movedThisTurn: false,
        movedFeet: 0,
        flatFooted: false,
        ...overrides,
      }) as Combatant;

    const board = renderCombatAsciiBoard({
      map,
      combatants: [
        makeUnit({ id: "h1", name: "Aldric", team: "party", ownerId: "u-p1", position: { x: 1, y: 2 } }),
        makeUnit({ id: "a1", name: "Tharion", team: "party", ownerId: undefined, position: { x: 2, y: 2 } }),
        makeUnit({ id: "e1", name: "Salamandra", team: "monsters", position: { x: 4, y: 2 } }),
      ],
      doors: [
        {
          id: "d1",
          cell: "3,0",
          orientation: "h",
          state: "closed",
          visibility: "gm-secret",
        },
      ],
      lightSources: [
        {
          id: "l1",
          label: "Braseiro",
          kind: "brazier",
          anchor: { kind: "cell", position: { x: 4, y: 1 } },
          brightFeet: 20,
          dimFeet: 40,
          active: true,
        },
      ],
    });

    expect(board.ascii).toContain("###S..");
    expect(board.ascii).toContain("*");
    expect(board.ascii).toContain("1A.a");
    expect(board.legend).toEqual([
      "1=Aldric (party/jogador, 1,2)",
      "A=Tharion (party, 2,2)",
      "a=Salamandra (monsters, 4,2)",
    ]);
  });
});
