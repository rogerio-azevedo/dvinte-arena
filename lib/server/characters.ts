import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { character, user as userTable } from "@/lib/db/schema";
import { validateBuild } from "@/lib/game/build-character";
import { equipmentForSave } from "@/lib/game/equipment-guard";
import { sanitizePhysicalProfile } from "@/lib/rules/physical";
import type { CharacterBuild } from "@/lib/rules/types";
import { ownsCharacter } from "./character-owner";

export { ownsCharacter };

function toBuild(
  row: typeof character.$inferSelect,
  ownerName?: string | null,
): CharacterBuild {
  return {
    ...row.build,
    id: row.id,
    ownerId: row.ownerId,
    ...(ownerName ? { ownerName } : row.build.ownerName ? { ownerName: row.build.ownerName } : {}),
  };
}

export async function listCharacters(userId: string): Promise<CharacterBuild[]> {
  const rows = await db
    .select({ row: character, ownerName: userTable.name })
    .from(character)
    .leftJoin(userTable, eq(character.ownerId, userTable.id))
    .where(and(eq(character.ownerId, userId), isNull(character.deletedAt)));
  return rows.map(({ row, ownerName }) => toBuild(row, ownerName));
}

export async function getCharacter(
  id: string,
  userId: string,
): Promise<CharacterBuild | null> {
  const [found] = await db
    .select({ row: character, ownerName: userTable.name })
    .from(character)
    .leftJoin(userTable, eq(character.ownerId, userTable.id))
    .where(and(eq(character.id, id), isNull(character.deletedAt)));
  if (!found || !ownsCharacter(found.row.ownerId, userId)) return null;
  return toBuild(found.row, found.ownerName);
}

export async function getCharactersByIds(ids: string[]): Promise<CharacterBuild[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ row: character, ownerName: userTable.name })
    .from(character)
    .leftJoin(userTable, eq(character.ownerId, userTable.id))
    .where(and(inArray(character.id, ids), isNull(character.deletedAt)));
  return rows.map(({ row, ownerName }) => toBuild(row, ownerName));
}

export async function upsertCharacter(
  userId: string,
  build: CharacterBuild,
  options: { legacy?: boolean; ownerName?: string } = {},
): Promise<{ ok: true; character: CharacterBuild } | { ok: false; error: string; status: number }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(character)
      .where(eq(character.id, build.id))
      .for("update");
    if (existing && !ownsCharacter(existing.ownerId, userId)) {
      return { ok: false, error: "Este personagem pertence a outra conta", status: 403 };
    }
    const sanitizedIncoming: CharacterBuild = {
      ...build,
      profile: sanitizePhysicalProfile(build.profile),
    };
    const guarded = equipmentForSave(existing ? toBuild(existing) : null, sanitizedIncoming, options);
    if (!guarded.ok) return { ok: false, error: guarded.error, status: 400 };
    const errors = validateBuild(guarded.build);
    if (errors.length) return { ok: false, error: errors[0], status: 400 };
    const next: CharacterBuild = {
      ...guarded.build,
      ownerId: userId,
      ...(options.ownerName ? { ownerName: options.ownerName } : {}),
    };
    const values = {
      id: next.id,
      ownerId: userId,
      name: next.name,
      raceId: next.raceId,
      classId: next.classId,
      level: next.level,
      xp: next.xp,
      build: next,
      updatedAt: new Date(),
      deletedAt: null,
    };
    if (existing) {
      await tx.update(character).set(values).where(eq(character.id, next.id));
    } else {
      await tx.insert(character).values(values);
    }
    return { ok: true, character: next };
  });
}

export async function deleteCharacter(
  id: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const [existing] = await db
    .select()
    .from(character)
    .where(and(eq(character.id, id), isNull(character.deletedAt)));
  if (!existing) return { ok: false, error: "Personagem não encontrado", status: 404 };
  if (!ownsCharacter(existing.ownerId, userId)) {
    return { ok: false, error: "Este personagem pertence a outra conta", status: 403 };
  }
  await db
    .update(character)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(character.id, id));
  return { ok: true };
}

export async function importCharacters(
  userId: string,
  builds: CharacterBuild[],
): Promise<number> {
  let imported = 0;
  for (const build of builds) {
    const [existing] = await db.select().from(character).where(eq(character.id, build.id));
    if (existing) continue;
    const result = await upsertCharacter(userId, build, { legacy: true });
    if (result.ok) imported += 1;
  }
  return imported;
}
