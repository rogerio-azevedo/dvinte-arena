import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { userDiceStyle } from "@/lib/db/schema";
import {
  sanitizeDiceCustomization,
  type DiceCustomization,
} from "@/lib/dice3d/styles";

type QueryClient = Pick<typeof db, "select">;

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

export async function getUserDiceStyle(
  userId: string,
): Promise<DiceCustomization | null> {
  try {
    const [row] = await db
      .select({ style: userDiceStyle.style })
      .from(userDiceStyle)
      .where(eq(userDiceStyle.userId, userId));
    return row ? sanitizeDiceCustomization(row.style) : null;
  } catch (err) {
    if (isMissingTableError(err)) return null;
    throw err;
  }
}

export async function loadUserDiceStyles(
  userIds: readonly (string | null | undefined)[],
  client: QueryClient = db,
): Promise<Record<string, DiceCustomization>> {
  const uniqueIds = Array.from(
    new Set(
      userIds.filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      ),
    ),
  );
  if (uniqueIds.length === 0) return {};

  try {
    const rows = await client
      .select({
        userId: userDiceStyle.userId,
        style: userDiceStyle.style,
      })
      .from(userDiceStyle)
      .where(inArray(userDiceStyle.userId, uniqueIds));

    const map: Record<string, DiceCustomization> = {};
    for (const row of rows) {
      const sanitized = sanitizeDiceCustomization(row.style);
      if (sanitized) map[row.userId] = sanitized;
    }
    return map;
  } catch (err) {
    if (isMissingTableError(err)) return {};
    throw err;
  }
}

export async function saveUserDiceStyle(
  userId: string,
  style: DiceCustomization | null,
): Promise<DiceCustomization | null> {
  if (!style) {
    await db
      .delete(userDiceStyle)
      .where(eq(userDiceStyle.userId, userId));
    return null;
  }

  const sanitized = sanitizeDiceCustomization(style);
  if (!sanitized) {
    throw new Error("Configuração de dados inválida.");
  }

  const now = new Date();
  await db
    .insert(userDiceStyle)
    .values({
      userId,
      style: sanitized,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userDiceStyle.userId,
      set: {
        style: sanitized,
        updatedAt: now,
      },
    });

  return sanitized;
}
