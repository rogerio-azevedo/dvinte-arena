import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { character, heroCompanion } from "@/lib/db/schema";
import { cloneCompanionEquipmentState } from "@/lib/rules/companion-equipment";
import {
  computeAnimalCompanionSheet,
  isCompanionOfficiallyDead,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { listSelectableCampaignHeroes } from "@/lib/server/arena-sandbox/resolver";
import { sanitizeCompanionForArena } from "@/lib/server/arena-sandbox/snapshot";
import { isAnimalCompanionsAllowedForUser } from "@/lib/server/companions/flag";
import { getSessionUser } from "@/lib/server/session";

export async function GET(request?: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    return Response.json(
      { sandboxEnabled: false, campaignHeroes: [], accountCompanions: [], authenticated: false },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const { enabled, heroes } = await listSelectableCampaignHeroes(
    user.id,
    undefined,
    user.email,
  );

  const accountCompanions: AnimalCompanionRecord[] = [];
  if (isAnimalCompanionsAllowedForUser(user.id, user.email)) {
    const ownedChars = await db
      .select({ id: character.id, build: character.build })
      .from(character)
      .where(and(eq(character.ownerId, user.id), isNull(character.deletedAt)));
    const buildById = new Map(ownedChars.map((c) => [c.id, { ...c.build, id: c.id, ownerId: user.id }]));
    if (buildById.size > 0) {
      const compRows = await db
        .select()
        .from(heroCompanion)
        .where(
          and(
            eq(heroCompanion.ownerContext, "character"),
            eq(heroCompanion.ownerUserId, user.id),
            eq(heroCompanion.status, "active"),
          ),
        )
        .orderBy(desc(heroCompanion.updatedAt));
      const seenOwner = new Set<string>();
      for (const row of compRows) {
        if (seenOwner.has(row.ownerEntityId)) continue;
        const ownerBuild = buildById.get(row.ownerEntityId);
        if (!ownerBuild) continue;
        const cfg = row.config;
        const rec: AnimalCompanionRecord = {
          id: row.id,
          ownerContext: row.ownerContext,
          ownerEntityId: row.ownerEntityId,
          ownerUserId: row.ownerUserId,
          kind: row.kind,
          name: row.name,
          speciesId: row.speciesId,
          miniId: row.miniId,
          status: row.status,
          knownTricks: [...(cfg.knownTricks ?? [])],
          bonusTricks: [...(cfg.bonusTricks ?? [])],
          feats: [...(cfg.feats ?? [])],
          skillRanks: { ...(cfg.skillRanks ?? {}) },
          ...(cfg.bardingArmorId !== undefined ? { bardingArmorId: cfg.bardingArmorId } : {}),
          ...(cfg.equipment ? { equipment: cloneCompanionEquipmentState(cfg.equipment) } : {}),
          ...(cfg.allowedGearNotes ? { allowedGearNotes: [...cfg.allowedGearNotes] } : {}),
          ...(cfg.legacyAudit ? { legacyAudit: structuredClone(cfg.legacyAudit) } : {}),
          vitals: structuredClone(row.vitals),
          revision: row.revision,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        };
        if (isCompanionOfficiallyDead(rec.vitals)) continue;
        try {
          computeAnimalCompanionSheet(ownerBuild, rec);
          accountCompanions.push(
            sanitizeCompanionForArena(rec, ownerBuild.id, user.id, ownerBuild),
          );
          seenOwner.add(row.ownerEntityId);
        } catch {
          // Companheiro inelegível é omitido sem bloquear personagens avulsos
        }
      }
    }
  }

  return Response.json(
    {
      sandboxEnabled: enabled,
      campaignHeroes: heroes,
      accountCompanions,
      authenticated: true,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
