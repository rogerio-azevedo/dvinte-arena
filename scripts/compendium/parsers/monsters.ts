import { listMonsterCatalog } from "@/lib/data/srd/catalog";
import { CURATED_MONSTER_OVERLAYS } from "@/lib/data/srd/monster-abilities";
import { slugifyMonsterName } from "@/lib/data/srd/parse-srd-monster";
import rawMonsters from "@/lib/data/srd/srd-monsters.json";
import type { SrdMonsterRow } from "@/lib/data/srd/srd-monster-row";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  MonsterEntrySchema,
  type EditionScope,
  type MonsterEntry,
  type SupportLevel,
} from "@/lib/data/compendium/schema";

function formatCrPt(cr: number): string {
  if (Math.abs(cr - 1 / 3) < 0.01) return "1/3";
  if (cr === 0.25) return "1/4";
  if (cr === 0.5) return "1/2";
  if (cr === 0.125) return "1/8";
  if (Math.abs(cr - 1 / 6) < 0.01) return "1/6";
  return String(cr);
}

function mapMonsterSupport(status: "executable" | "partial" | "pending"): SupportLevel {
  if (status === "executable") return "automated";
  if (status === "partial") return "partial";
  return "reference";
}

function refToSourceFile(ref: string): { file: string; scope: EditionScope } {
  if (/EpicMonsters\(A-E\)/i.test(ref)) {
    return { file: "epic/epic-monsters-a-e.md", scope: "epic" };
  }
  if (/EpicMonsters\(G-W\)/i.test(ref)) {
    return { file: "epic/epic-monsters-g-w.md", scope: "epic" };
  }
  if (/PsionicMonsters/i.test(ref)) {
    return { file: "psionics/psionic-monsters.md", scope: "psionic" };
  }
  const suffix = ref.replace(/^SRD 3\.5 Monsters/i, "").toLowerCase();
  return { file: `monsters/monsters-${suffix || "intro-a"}.md`, scope: "core" };
}

export function extractAllMonsters(): MonsterEntry[] {
  const rawBySlug = new Map<string, SrdMonsterRow>();
  for (const row of rawMonsters as SrdMonsterRow[]) {
    const slug = slugifyMonsterName(row.name);
    if (!rawBySlug.has(slug)) rawBySlug.set(slug, row);
  }

  const catalog = listMonsterCatalog();
  const entries: MonsterEntry[] = [];

  for (const entry of catalog) {
    const raw = rawBySlug.get(entry.id) ?? rawBySlug.get(entry.id.replace(/-\d+$/, ""));
    const refInfo = raw
      ? refToSourceFile(raw.reference)
      : { file: "lib/data/srd/monsters.ts", scope: "dvinte-variant" as const };
    const overlay = CURATED_MONSTER_OVERLAYS.get(entry.id);
    const nameEn = raw?.name ?? entry.name;
    const support = mapMonsterSupport(entry.supportStatus);

    const summaryPt = `ND ${formatCrPt(entry.cr)} · ${entry.typeLabel} · PV ${entry.hp} · CA ${entry.ac} · BBA ${entry.bab >= 0 ? `+${entry.bab}` : entry.bab}.`;
    const descriptionPt = `${entry.name} (${entry.typeLabel}, ND ${formatCrPt(entry.cr)}). PV ${entry.hp}, CA ${entry.ac}, Deslocamento ${entry.speedText ?? `${entry.speed} pés`}, Fort ${entry.saves.fort >= 0 ? `+${entry.saves.fort}` : entry.saves.fort}, Ref ${entry.saves.ref >= 0 ? `+${entry.saves.ref}` : entry.saves.ref}, Von ${entry.saves.will >= 0 ? `+${entry.saves.will}` : entry.saves.will}.${entry.specialAttacksText ? ` Ataques especiais: ${entry.specialAttacksText}.` : ""}${entry.specialQualitiesText ? ` Qualidades especiais: ${entry.specialQualitiesText}.` : ""}`;

    entries.push(
      MonsterEntrySchema.parse({
        id: entry.id,
        kind: "monster",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: refInfo.scope,
        namePt: entry.name,
        nameEn,
        aliases: [entry.id, entry.name.toLowerCase(), nameEn.toLowerCase()].filter(
          (v, i, arr) => v.length > 0 && arr.indexOf(v) === i,
        ),
        tags: [
          "monstro",
          "bestiario",
          refInfo.scope,
          entry.size,
          ...(overlay ? ["ia-tatica-curada"] : []),
          ...(entry.token === "unique" ? ["token-3d-proprio"] : []),
        ],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file: refInfo.file,
          anchor: entry.id,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: entry.name !== nameEn ? "reviewed-pt" : "structured-pt",
          wave: entry.name !== nameEn ? 1 : 2,
        },
        summaryPt,
        descriptionPt,
        descriptionEn: raw
          ? `${raw.name} (${raw.size} ${raw.type}, CR ${raw.challenge_rating}). HD ${raw.hit_dice}; AC ${raw.armor_class}; Atk ${raw.attack}; Full Atk ${raw.full_attack}; SA ${raw.special_attacks}; SQ ${raw.special_qualities}; SV ${raw.saves}; ${raw.abilities}.`
          : undefined,
        support,
        supportedModes: ["compendium", "arena", "story", "mesa"],
        ...(support !== "automated"
          ? {
              limitationsPt:
                "Combate básico funciona na arena; habilidades especiais listadas em texto aguardam overlay tático (Fase 5).",
            }
          : {}),
        relatedIds: [],
        cr: entry.cr,
        size: entry.size,
        creatureType: entry.typeLabel,
        hp: entry.hp,
        ac: entry.ac,
        bab: entry.bab,
        speedFeet: entry.speed,
        reachFeet: entry.reachFeet,
        saves: entry.saves,
        hasCuratedTactics: Boolean(overlay),
        ...(overlay?.tacticalProfile ? { tacticalProfile: overlay.tacticalProfile } : {}),
        tokenStatus: entry.token,
        ...(entry.specialAttacksText ? { specialAttacksText: entry.specialAttacksText } : {}),
        ...(entry.specialQualitiesText ? { specialQualitiesText: entry.specialQualitiesText } : {}),
      }),
    );
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}
