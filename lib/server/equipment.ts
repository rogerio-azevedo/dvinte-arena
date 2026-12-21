import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arenaParticipant, character } from "@/lib/db/schema";
import { equipItem, unequipItem } from "@/lib/game/inventory";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";
import { ownsCharacter } from "./character-owner";

export async function changeEquipment(
  userId: string,
  id: string,
  command: { action: "equip"; itemId: string; slot?: EquipSlot } | { action: "unequip"; slot: EquipSlot },
): Promise<{ ok: true; character: CharacterBuild } | { ok: false; error: string; status: number }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(character)
      .where(and(eq(character.id, id), isNull(character.deletedAt)));
    if (!row) return { ok: false, error: "Personagem não encontrado", status: 404 };
    if (!ownsCharacter(row.ownerId, userId)) {
      return { ok: false, error: "Este personagem pertence a outra conta", status: 403 };
    }
    const current: CharacterBuild = { ...row.build, id: row.id, ownerId: row.ownerId };
    const result =
      command.action === "equip"
        ? equipItem(current, command.itemId, command.slot)
        : unequipItem(current, command.slot);
    if (!result.ok) return { ok: false, error: result.error, status: 400 };
    const next: CharacterBuild = { ...result.build, ownerId: userId };
    await tx
      .update(character)
      .set({ build: next, updatedAt: new Date() })
      .where(eq(character.id, id));
    await tx
      .update(arenaParticipant)
      .set({ buildSnapshot: next })
      .where(eq(arenaParticipant.characterId, id));
    return { ok: true, character: next };
  });
}
