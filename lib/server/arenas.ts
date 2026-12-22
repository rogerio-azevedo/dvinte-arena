import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant } from "@/lib/db/schema";
import type { CharacterBuild } from "@/lib/rules/types";
import type { ArenaRecord } from "./models";

function toRecord(
  row: typeof arena.$inferSelect,
  participants: (typeof arenaParticipant.$inferSelect)[],
): ArenaRecord {
  return {
    id: row.id,
    mode: row.mode,
    lobbyId: row.lobbyId ?? undefined,
    stage: row.stage,
    seed: row.seed,
    builds: participants.map((item) => ({
      ...item.buildSnapshot,
      ownerId: item.userId,
    })),
    combat: row.combat,
    title: row.title,
    log: row.actionLog,
    version: row.version,
    settledStage: row.settledStage,
    reward: row.reward ?? null,
    damageHistory: row.damageHistory ?? {},
    trades: row.trades ?? [],
    updatedAt: row.updatedAt,
  };
}

export async function loadArena(id: string): Promise<ArenaRecord | null> {
  const [row] = await db.select().from(arena).where(eq(arena.id, id));
  if (!row) return null;
  const participants = await db
    .select()
    .from(arenaParticipant)
    .where(eq(arenaParticipant.arenaId, id));
  return toRecord(row, participants);
}

export async function createArena(input: {
  id: string;
  lobbyId: string;
  stage: number;
  seed: number;
  title: string;
  builds: CharacterBuild[];
  combat: ArenaRecord["combat"];
}): Promise<ArenaRecord> {
  await db.insert(arena).values({
    id: input.id,
    mode: "multiplayer",
    lobbyId: input.lobbyId,
    stage: input.stage,
    seed: input.seed,
    title: input.title,
    combat: input.combat,
    actionLog: [],
    status: input.combat.status,
    version: 1,
    damageHistory: {},
    trades: [],
  });
  for (const build of input.builds) {
    if (!build.ownerId) continue;
    await db.insert(arenaParticipant).values({
      arenaId: input.id,
      userId: build.ownerId,
      characterId: build.id,
      buildSnapshot: build,
    });
  }
  return {
    id: input.id,
    mode: "multiplayer",
    lobbyId: input.lobbyId,
    stage: input.stage,
    seed: input.seed,
    builds: input.builds,
    combat: input.combat,
    title: input.title,
    log: [],
    version: 1,
    settledStage: null,
    reward: null,
    damageHistory: {},
    trades: [],
    updatedAt: new Date(),
  };
}

export async function saveArena(
  record: ArenaRecord,
): Promise<{ ok: true; arena: ArenaRecord } | { ok: false }> {
  const nextVersion = record.version + 1;
  const updatedAt = new Date();
  const updated = await db
    .update(arena)
    .set({
      stage: record.stage,
      seed: record.seed,
      title: record.title,
      combat: record.combat,
      actionLog: record.log,
      status: record.combat.status,
      version: nextVersion,
      damageHistory: record.damageHistory,
      trades: record.trades,
      updatedAt,
    })
    .where(and(eq(arena.id, record.id), eq(arena.version, record.version)))
    .returning({ id: arena.id });
  if (updated.length === 0) return { ok: false };
  for (const build of record.builds) {
    if (!build.ownerId) continue;
    await db
      .update(arenaParticipant)
      .set({ buildSnapshot: build, characterId: build.id })
      .where(
        and(
          eq(arenaParticipant.arenaId, record.id),
          eq(arenaParticipant.userId, build.ownerId),
        ),
      );
  }
  return { ok: true, arena: { ...record, version: nextVersion, updatedAt } };
}

export async function arenaVersion(id: string): Promise<number | null> {
  const [row] = await db
    .select({ version: arena.version })
    .from(arena)
    .where(eq(arena.id, id));
  return row?.version ?? null;
}
