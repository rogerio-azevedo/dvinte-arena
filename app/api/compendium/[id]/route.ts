import type { NextRequest } from "next/server";
import type {
  CompendiumEntryApiResponse,
  CompendiumRelatedPreview,
} from "@/lib/data/compendium/display";
import { OGL_NOTICE_PT } from "@/lib/data/compendium/legal";
import {
  findCompendiumEntry,
  getCompendiumIndexEntry,
  getCompendiumManifest,
  getCompendiumMonsterDetail,
  resolveComposedProtectionById,
  resolveComposedWeaponById,
} from "@/lib/data/compendium/query";
import { CompendiumKindSchema, type CompendiumEntry } from "@/lib/data/compendium/schema";

function resolveRelated(entry: CompendiumEntry): CompendiumRelatedPreview[] {
  const seen = new Set<string>([entry.id]);
  const related: CompendiumRelatedPreview[] = [];

  const pushRef = (rawId: string | undefined, preferredKind?: CompendiumEntry["kind"]) => {
    if (!rawId) return;
    const direct =
      (preferredKind ? getCompendiumIndexEntry(`${preferredKind}-${rawId}`) : null) ??
      getCompendiumIndexEntry(rawId);
    if (!direct || seen.has(direct.id)) return;
    if (preferredKind && direct.kind !== preferredKind) {
      const prefixed = getCompendiumIndexEntry(`${preferredKind}-${rawId}`);
      if (!prefixed || seen.has(prefixed.id)) return;
      seen.add(prefixed.id);
      related.push({
        id: prefixed.id,
        kind: prefixed.kind,
        namePt: prefixed.namePt,
        nameEn: prefixed.nameEn,
        support: prefixed.support,
        summaryPt: prefixed.summaryPt,
      });
      return;
    }
    seen.add(direct.id);
    related.push({
      id: direct.id,
      kind: direct.kind,
      namePt: direct.namePt,
      nameEn: direct.nameEn,
      support: direct.support,
      summaryPt: direct.summaryPt,
    });
  };

  for (const relId of entry.relatedIds) {
    pushRef(relId);
  }
  if (entry.kind === "potion") {
    pushRef(entry.spellId, "spell");
  } else if (entry.kind === "spell" && entry.baseSpellId) {
    pushRef(entry.baseSpellId, "spell");
  } else if (entry.kind === "magic-item" && entry.baseId) {
    pushRef(entry.baseId);
  } else if (entry.kind === "prestige-class") {
    for (const s of entry.requirements.skills) pushRef(s.skillId, "skill");
    for (const f of entry.requirements.feats) pushRef(f, "feat");
  }
  return related;
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/compendium/[id]">) {
  const { id } = await ctx.params;
  const decodedId = decodeURIComponent(id).trim();

  const kindParam = request.nextUrl.searchParams.get("kind");
  const kindParsed = kindParam ? CompendiumKindSchema.safeParse(kindParam) : null;
  const kind = kindParsed?.success ? kindParsed.data : undefined;

  const manifest = getCompendiumManifest();
  const direct = findCompendiumEntry(decodedId, kind);

  if (direct) {
    const monsterDetail =
      direct.kind === "monster" ? (getCompendiumMonsterDetail(direct.id) ?? undefined) : undefined;
    const payload: CompendiumEntryApiResponse = {
      entry: direct,
      ...(monsterDetail ? { monsterDetail } : {}),
      related: resolveRelated(direct),
      rulesVersion: manifest.rulesVersion,
      oglNoticePt: OGL_NOTICE_PT,
    };
    return Response.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    });
  }

  // Suporta também IDs compostos legados (mw-*, plus1-*..plus5-*) com decomposição de preço SRD 3.5.
  if (!kind || kind === "weapon") {
    const composedWeapon = resolveComposedWeaponById(decodedId);
    if (composedWeapon) {
      const base = findCompendiumEntry(composedWeapon.baseId, "weapon");
      if (base) {
        const payload: CompendiumEntryApiResponse = {
          entry: base,
          composed: composedWeapon,
          related: resolveRelated(base),
          rulesVersion: manifest.rulesVersion,
          oglNoticePt: OGL_NOTICE_PT,
        };
        return Response.json(payload, {
          headers: {
            "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
          },
        });
      }
    }
  }

  if (!kind || kind === "armor" || kind === "shield") {
    const composedProtection = resolveComposedProtectionById(decodedId);
    if (composedProtection) {
      const base =
        findCompendiumEntry(composedProtection.baseId, "armor") ??
        findCompendiumEntry(composedProtection.baseId, "shield");
      if (base) {
        const payload: CompendiumEntryApiResponse = {
          entry: base,
          composed: composedProtection,
          related: resolveRelated(base),
          rulesVersion: manifest.rulesVersion,
          oglNoticePt: OGL_NOTICE_PT,
        };
        return Response.json(payload, {
          headers: {
            "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
          },
        });
      }
    }
  }

  return Response.json(
    {
      error: `Entrada não encontrada no compêndio: ${decodedId}`,
      requestedId: decodedId,
    },
    { status: 404 },
  );
}
