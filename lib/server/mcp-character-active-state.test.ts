import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { CopilotDbTx } from "./gm-copilot/grants";
import { checkMcpCharacterActiveStateTx, persistentArenaBlock } from "./mcp-character-active-state";

// Captures the real query predicates and supplies only synthetic rows for the
// staged branches. No database or production user is involved in this test.
function fixtureTx(responses: unknown[][]) {
  const predicates: { sql: string; params: unknown[] }[] = [];
  let query = 0;
  const tx = {
    select: () => {
      const rows = responses[query++];
      if (!rows) throw new Error("unexpected query");
      const chain = {
        from: () => chain,
        innerJoin: () => chain,
        leftJoin: () => chain,
        where: (condition: SQL) => {
          predicates.push(new PgDialect().sqlToQuery(condition));
          return chain;
        },
        orderBy: () => chain,
        limit: () => Promise.resolve(rows),
      };
      return chain;
    },
  } as unknown as CopilotDbTx;
  return { tx, predicates };
}

describe("canonical active state for MCP economy and grimoire", () => {
  it.each([
    ["running", true, "active"],
    ["running", false, "paused"],
    ["closed", false, "closed-lobby"],
    [null, false, "without-lobby"],
  ] as const)("retains the persistent arena lock: %s presence=%s", (lobbyStatus, online, state) => {
    const result = persistentArenaBlock({ arenaId: "my-arena", lobbyStatus, hasOnlinePlayer: online });
    expect(result.canModifyNow).toBe(false);
    expect(result.blockedCode).toBe("ACTIVE_COMBAT_BLOCKED");
    expect(result.blockingArena).toEqual({ id: "my-arena", path: "/arena/my-arena", state });
    expect(result.blockedReason).toContain("História Solo");
    expect(result.nextEntryNotice).toContain("não são observáveis");
  });

  it("uses character-specific persistent arena predicate regardless of current local story", async () => {
    const { tx, predicates } = fixtureTx([[{ arenaId: "old-arena", lobbyStatus: "running", hasOnlinePlayer: false }]]);
    const result = await checkMcpCharacterActiveStateTx(tx, { contextType: "global", characterId: "summit-test" });
    expect(result.blockingArena?.state).toBe("paused");
    expect(predicates).toHaveLength(1);
    expect(predicates[0]?.sql).toContain('"arena"."status"');
    expect(predicates[0]?.sql).toContain('"arena"."progression_policy"');
    expect(predicates[0]?.sql).toContain('"arena_participant"."character_id"');
    expect(predicates[0]?.sql).toContain('"arena_participant"."source_character_id"');
    expect(predicates[0]?.params).toEqual(["active", "sandbox", "summit-test", "summit-test"]);
  });

  it("does not treat a solo save as a server-side blocker; excludes terminal and sandbox rooms from running-lobby guard", async () => {
    const { tx, predicates } = fixtureTx([[], [], [], []]);
    const result = await checkMcpCharacterActiveStateTx(tx, { contextType: "global", characterId: "ramza-test" });
    expect(result.canModifyNow).toBe(true);
    expect(result.blockingArena).toBeUndefined();
    expect(result.nextEntryNotice).toContain("não observáveis");
    expect(predicates[1]?.sql).toContain('"arena"."id" is null');
    expect(predicates[1]?.sql).toContain("party_lost");
    expect(predicates[1]?.sql).toContain("party_won");
    expect(predicates[1]?.sql).toContain("IS NOT DISTINCT FROM");
    expect(predicates[1]?.params).toContain("sandbox");
    expect(predicates[2]?.sql).toContain("companionSources");
    expect(predicates[3]?.sql).toContain('"campaign_session"."closed_at" is null');
  });

  it("keeps a selected open lobby blocked with its own path", async () => {
    const { tx } = fixtureTx([[], [{ lobbyId: "test-lobby", status: "open", code: "TEST" }]]);
    const result = await checkMcpCharacterActiveStateTx(tx, { contextType: "global", characterId: "summit-test" });
    expect(result.canModifyNow).toBe(false);
    expect(result.blockedCode).toBe("ACTIVE_LOBBY_BLOCKED");
    expect(result.blockedReason).toContain("/lobby/TEST");
  });

  it("still blocks an open coop session, even between combats", async () => {
    const { tx } = fixtureTx([[], [], [], [{ sessionId: "session-only" }]]);
    const result = await checkMcpCharacterActiveStateTx(tx, { contextType: "global", characterId: "summit-test" });
    expect(result.canModifyNow).toBe(false);
    expect(result.blockedCode).toBe("ACTIVE_SESSION_BLOCKED");
  });
});
