import { z } from "zod";
import {
  campaignProfilePatchSchema,
  chapterCreateSchema,
  entryCreateSchema,
  locationCreateSchema,
  narrativeHookSchema,
  npcCreateSchema,
  rosterHeroCreateSchema,
  type GmChapterStatus,
  type GmContentVisibility,
  type GmEntryKind,
  type GmEntrySourceFormat,
} from "./organizer";

export type ImportDuplicateStatus = "new" | "possible_duplicate" | "exact_duplicate";
export type ImportResolution = "import" | "skip" | "update";

export interface ExistingImportIndex {
  chapters: Array<{ id: string; title: string; chapterNumber: number }>;
  locations: Array<{ id: string; name: string }>;
  npcs: Array<{ id: string; name: string }>;
  entries: Array<{ id: string; title: string; contentHash: string }>;
  roster: Array<{ id: string; name: string }>;
}

export interface DraftChapterImport {
  draftKey: string;
  resolution: ImportResolution;
  duplicateStatus: ImportDuplicateStatus;
  existingMatchId?: string;
  existingMatchLabel?: string;
  payload: z.infer<typeof chapterCreateSchema>;
}

export interface DraftLocationImport {
  draftKey: string;
  resolution: ImportResolution;
  duplicateStatus: ImportDuplicateStatus;
  existingMatchId?: string;
  existingMatchLabel?: string;
  payload: z.infer<typeof locationCreateSchema>;
}

export interface DraftNpcImport {
  draftKey: string;
  resolution: ImportResolution;
  duplicateStatus: ImportDuplicateStatus;
  existingMatchId?: string;
  existingMatchLabel?: string;
  payload: z.infer<typeof npcCreateSchema>;
}

export interface DraftEntryImport {
  draftKey: string;
  resolution: ImportResolution;
  duplicateStatus: ImportDuplicateStatus;
  existingMatchId?: string;
  existingMatchLabel?: string;
  contentHash: string;
  payload: z.infer<typeof entryCreateSchema>;
}

export interface DraftRosterImport {
  draftKey: string;
  resolution: ImportResolution;
  duplicateStatus: ImportDuplicateStatus;
  existingMatchId?: string;
  existingMatchLabel?: string;
  payload: z.infer<typeof rosterHeroCreateSchema>;
}

export interface ImportPreviewResult {
  sourceFormat: GmEntrySourceFormat;
  sourceFilename?: string;
  profilePatch?: z.infer<typeof campaignProfilePatchSchema>;
  hooks: Array<z.infer<typeof narrativeHookSchema>>;
  chapters: DraftChapterImport[];
  locations: DraftLocationImport[];
  npcs: DraftNpcImport[];
  entries: DraftEntryImport[];
  roster: DraftRosterImport[];
  warnings: string[];
}

export const campaignImportBundleSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  profile: campaignProfilePatchSchema.omit({ expectedRevision: true, currentChapterId: true }).optional(),
  hooks: z.array(narrativeHookSchema).max(30).default([]),
  chapters: z.array(chapterCreateSchema).max(60).default([]),
  locations: z.array(locationCreateSchema).max(80).default([]),
  npcs: z.array(npcCreateSchema).max(120).default([]),
  entries: z.array(entryCreateSchema).max(120).default([]),
  roster: z.array(rosterHeroCreateSchema).max(16).default([]),
});

export const manualImportPreviewInputSchema = z.object({
  mode: z.literal("preview"),
  format: z.enum(["markdown", "text", "json"]),
  rawText: z.string().min(1).max(350_000),
  filename: z.string().trim().max(160).optional(),
  defaultVisibility: z.enum(["public", "gm-secret"]).default("gm-secret"),
});

export const manualImportCommitInputSchema = z.object({
  mode: z.literal("commit"),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  profilePatch: campaignProfilePatchSchema.omit({ expectedRevision: true, currentChapterId: true }).optional(),
  hooks: z.array(narrativeHookSchema).max(30).default([]),
  chapters: z
    .array(
      z.object({
        resolution: z.enum(["import", "skip", "update"]),
        existingMatchId: z.uuid().optional(),
        payload: chapterCreateSchema,
      }),
    )
    .max(60)
    .default([]),
  locations: z
    .array(
      z.object({
        resolution: z.enum(["import", "skip", "update"]),
        existingMatchId: z.uuid().optional(),
        payload: locationCreateSchema,
      }),
    )
    .max(80)
    .default([]),
  npcs: z
    .array(
      z.object({
        resolution: z.enum(["import", "skip", "update"]),
        existingMatchId: z.uuid().optional(),
        payload: npcCreateSchema,
      }),
    )
    .max(120)
    .default([]),
  entries: z
    .array(
      z.object({
        resolution: z.enum(["import", "skip", "update"]),
        existingMatchId: z.uuid().optional(),
        payload: entryCreateSchema,
      }),
    )
    .max(120)
    .default([]),
  roster: z
    .array(
      z.object({
        resolution: z.enum(["import", "skip", "update"]),
        existingMatchId: z.uuid().optional(),
        payload: rosterHeroCreateSchema,
      }),
    )
    .max(16)
    .default([]),
});

export const manualImportRequestSchema = z.discriminatedUnion("mode", [
  manualImportPreviewInputSchema,
  manualImportCommitInputSchema,
]);

export function normalizeCompareKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Hash determinístico FNV-1a 64-bit (em hex) para deduplicação local e server-side
 * sem depender de `node:crypto` no cliente.
 */
export function computeEntryContentHash(title: string, body: string): string {
  const canonical = `${normalizeCompareKey(title)}\n${body.replace(/\r\n/g, "\n").trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function detectChapterStatus(heading: string): {
  status: GmChapterStatus;
  markAsCurrent: boolean;
  cleanedTitle: string;
} {
  let cleaned = heading.trim();
  let status: GmChapterStatus = "not_started";
  let markAsCurrent = false;

  if (/[\[(]\s*(conclu[ií]do|finalizado|feito|done)\s*[\])]/i.test(cleaned)) {
    status = "completed";
    cleaned = cleaned.replace(/[\[(]\s*(conclu[ií]do|finalizado|feito|done)\s*[\])]/gi, "").trim();
  } else if (/[\[(]\s*(atual|em andamento|jogando|current)\s*[\])]/i.test(cleaned)) {
    status = "in_progress";
    markAsCurrent = true;
    cleaned = cleaned.replace(/[\[(]\s*(atual|em andamento|jogando|current)\s*[\])]/gi, "").trim();
  }
  return { status, markAsCurrent, cleanedTitle: cleaned || heading.trim() };
}

function parseBulletItems(body: string): Array<{ name: string; desc: string }> {
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-*•]\s+/.test(l));
  const out: Array<{ name: string; desc: string }> = [];
  for (const raw of lines) {
    const line = raw.replace(/^[-*•]\s+/, "").trim();
    if (!line) continue;
    const sepMatch = /^([^:—–-]{2,80}?)\s*(?::|—|–|\s-\s)\s*(.+)$/.exec(line);
    if (sepMatch) {
      out.push({
        name: sepMatch[1]!.replace(/^\*\*|\*\*$/g, "").trim(),
        desc: sepMatch[2]!.trim(),
      });
    } else {
      out.push({
        name: line.replace(/^\*\*|\*\*$/g, "").trim().slice(0, 80),
        desc: "",
      });
    }
  }
  return out;
}

function applyDeduplication(
  parsed: Omit<ImportPreviewResult, "chapters" | "locations" | "npcs" | "entries" | "roster"> & {
    chapters: Array<z.infer<typeof chapterCreateSchema>>;
    locations: Array<z.infer<typeof locationCreateSchema>>;
    npcs: Array<z.infer<typeof npcCreateSchema>>;
    entries: Array<z.infer<typeof entryCreateSchema>>;
    roster: Array<z.infer<typeof rosterHeroCreateSchema>>;
  },
  existing: ExistingImportIndex,
): ImportPreviewResult {
  const chapters: DraftChapterImport[] = parsed.chapters.map((payload, idx) => {
    const key = normalizeCompareKey(payload.title);
    const match =
      existing.chapters.find((c) => normalizeCompareKey(c.title) === key) ??
      existing.chapters.find(
        (c) => payload.chapterNumber > 0 && c.chapterNumber === payload.chapterNumber,
      );
    const exact = Boolean(match && normalizeCompareKey(match.title) === key);
    return {
      draftKey: `ch-${idx + 1}`,
      resolution: exact ? "skip" : "import",
      duplicateStatus: exact ? "exact_duplicate" : match ? "possible_duplicate" : "new",
      ...(match
        ? {
            existingMatchId: match.id,
            existingMatchLabel: `Cap. ${match.chapterNumber} · ${match.title}`,
          }
        : {}),
      payload,
    };
  });

  const locations: DraftLocationImport[] = parsed.locations.map((payload, idx) => {
    const key = normalizeCompareKey(payload.name);
    const match = existing.locations.find((l) => normalizeCompareKey(l.name) === key);
    return {
      draftKey: `loc-${idx + 1}`,
      resolution: match ? "skip" : "import",
      duplicateStatus: match ? "exact_duplicate" : "new",
      ...(match ? { existingMatchId: match.id, existingMatchLabel: match.name } : {}),
      payload,
    };
  });

  const npcs: DraftNpcImport[] = parsed.npcs.map((payload, idx) => {
    const key = normalizeCompareKey(payload.name);
    const match = existing.npcs.find((n) => normalizeCompareKey(n.name) === key);
    return {
      draftKey: `npc-${idx + 1}`,
      resolution: match ? "skip" : "import",
      duplicateStatus: match ? "exact_duplicate" : "new",
      ...(match ? { existingMatchId: match.id, existingMatchLabel: match.name } : {}),
      payload,
    };
  });

  const entries: DraftEntryImport[] = parsed.entries.map((payload, idx) => {
    const hash = computeEntryContentHash(payload.title, payload.body);
    const titleKey = normalizeCompareKey(payload.title);
    const exactMatch = existing.entries.find((e) => e.contentHash === hash);
    const titleMatch =
      exactMatch ?? existing.entries.find((e) => normalizeCompareKey(e.title) === titleKey);
    return {
      draftKey: `ent-${idx + 1}`,
      resolution: exactMatch ? "skip" : "import",
      duplicateStatus: exactMatch
        ? "exact_duplicate"
        : titleMatch
          ? "possible_duplicate"
          : "new",
      ...(titleMatch
        ? { existingMatchId: titleMatch.id, existingMatchLabel: titleMatch.title }
        : {}),
      contentHash: hash,
      payload,
    };
  });

  const roster: DraftRosterImport[] = parsed.roster.map((payload, idx) => {
    const key = normalizeCompareKey(payload.name);
    const match = existing.roster.find((r) => normalizeCompareKey(r.name) === key);
    return {
      draftKey: `ros-${idx + 1}`,
      resolution: match ? "skip" : "import",
      duplicateStatus: match ? "exact_duplicate" : "new",
      ...(match ? { existingMatchId: match.id, existingMatchLabel: match.name } : {}),
      payload,
    };
  });

  return {
    sourceFormat: parsed.sourceFormat,
    ...(parsed.sourceFilename ? { sourceFilename: parsed.sourceFilename } : {}),
    ...(parsed.profilePatch ? { profilePatch: parsed.profilePatch } : {}),
    hooks: parsed.hooks,
    chapters,
    locations,
    npcs,
    entries,
    roster,
    warnings: parsed.warnings,
  };
}

/**
 * Parser determinístico local (sem chamada a LLM) para importar campanhas já em andamento
 * via texto colado, Markdown estruturado ou JSON validado em lote.
 * Nunca inventa conteúdo e sempre retorna um rascunho revisável com deduplicação assistida.
 */
export function buildManualImportPreview(input: {
  format: "markdown" | "text" | "json";
  rawText: string;
  filename?: string;
  defaultVisibility?: GmContentVisibility;
  existing: ExistingImportIndex;
}): ImportPreviewResult {
  const defaultVis: GmContentVisibility = input.defaultVisibility ?? "gm-secret";
  const warnings: string[] = [];

  if (input.format === "json") {
    let rawObj: unknown;
    try {
      rawObj = JSON.parse(input.rawText);
    } catch {
      throw new Error("JSON inválido. Verifique vírgulas, aspas e chaves antes de pré-visualizar.");
    }
    const parsed = campaignImportBundleSchema.safeParse(rawObj);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(
        `JSON fora do schema de importação (${issue?.path.join(".") || "raiz"}): ${issue?.message ?? "inválido"}`,
      );
    }
    const bundle = parsed.data;
    return applyDeduplication(
      {
        sourceFormat: "json",
        sourceFilename: input.filename,
        profilePatch: bundle.profile,
        hooks: bundle.hooks,
        chapters: bundle.chapters,
        locations: bundle.locations,
        npcs: bundle.npcs,
        entries: bundle.entries.map((e) => ({
          ...e,
          sourceFormat: "json" as const,
          ...(input.filename && !e.sourceFilename ? { sourceFilename: input.filename } : {}),
        })),
        roster: bundle.roster,
        warnings,
      },
      input.existing,
    );
  }

  // Markdown ou texto livre: divide por títulos (#, ##, ###) preservando texto fiel.
  const lines = input.rawText.replace(/\r\n/g, "\n").split("\n");
  const sections: Array<{ heading: string; body: string }> = [];
  let currentHeading = "";
  let buffer: string[] = [];

  for (const line of lines) {
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      if (currentHeading || buffer.join("\n").trim()) {
        sections.push({
          heading: currentHeading,
          body: buffer.join("\n").trim(),
        });
      }
      currentHeading = hMatch[2]!.trim();
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  if (currentHeading || buffer.join("\n").trim()) {
    sections.push({
      heading: currentHeading,
      body: buffer.join("\n").trim(),
    });
  }

  const chapters: Array<z.infer<typeof chapterCreateSchema>> = [];
  const locations: Array<z.infer<typeof locationCreateSchema>> = [];
  const npcs: Array<z.infer<typeof npcCreateSchema>> = [];
  const entries: Array<z.infer<typeof entryCreateSchema>> = [];
  const hooks: Array<z.infer<typeof narrativeHookSchema>> = [];

  if (sections.length === 0) {
    warnings.push("Nenhum conteúdo reconhecido no texto enviado.");
  }

  let nextChapterNum =
    input.existing.chapters.reduce((max, c) => Math.max(max, c.chapterNumber), 0) + 1;

  for (const section of sections) {
    const heading = section.heading.trim();
    const body = section.body.trim();
    if (!heading && !body) continue;

    // 1) Capítulos / Atos
    const chMatch = /^(?:cap[ií]tulo|ato|arco)\s*(\d+)?\s*[:.\-–—]?\s*(.*)$/i.exec(heading);
    if (chMatch) {
      const explicitNum = chMatch[1] ? Number(chMatch[1]) : nextChapterNum;
      nextChapterNum = Math.max(nextChapterNum, explicitNum + 1);
      const rawTitle = chMatch[2]?.trim() || heading;
      const { status, markAsCurrent, cleanedTitle } = detectChapterStatus(rawTitle);
      chapters.push(
        chapterCreateSchema.parse({
          chapterNumber: explicitNum,
          title: cleanedTitle.length >= 2 ? cleanedTitle.slice(0, 100) : `Capítulo ${explicitNum}`,
          status,
          visibility: defaultVis,
          recap: body.slice(0, 12_000),
          markAsCurrent,
        }),
      );
      continue;
    }

    // 2) Lista de NPCs
    if (/^(?:npcs?|personagens?\s+n[ãa]o\s+jogadores?|aliados?|vil[õo]es?)$/i.test(heading)) {
      const bullets = parseBulletItems(body);
      if (bullets.length > 0) {
        for (const item of bullets) {
          if (item.name.length < 2) continue;
          npcs.push(
            npcCreateSchema.parse({
              name: item.name.slice(0, 80),
              visibility: defaultVis,
              publicDescription: item.desc.slice(0, 4000),
            }),
          );
        }
        continue;
      }
    }

    // 3) Lista de Locais
    if (/^(?:locais?|lugares?|regi[õo]es?|cidades?|cen[áa]rios?)$/i.test(heading)) {
      const bullets = parseBulletItems(body);
      if (bullets.length > 0) {
        for (const item of bullets) {
          if (item.name.length < 2) continue;
          locations.push(
            locationCreateSchema.parse({
              name: item.name.slice(0, 100),
              visibility: defaultVis,
              publicDescription: item.desc.slice(0, 4000),
            }),
          );
        }
        continue;
      }
    }

    // 4) Lista de Ganchos / Pendências narrativas
    if (/^(?:ganchos?|pend[êe]ncias?(?:\s+narrativas?)?|pistas?)$/i.test(heading)) {
      const bullets = parseBulletItems(body);
      if (bullets.length > 0) {
        bullets.forEach((item, idx) => {
          const text = item.desc ? `${item.name}: ${item.desc}` : item.name;
          if (text.trim()) {
            hooks.push({
              id: `imp-hook-${hooks.length + idx + 1}`,
              text: text.slice(0, 300),
              resolved: false,
              visibility: defaultVis,
            });
          }
        });
        continue;
      }
    }

    // 5) Entradas de diário (prólogo, sessão passada, recap ou nota importada)
    let kind: GmEntryKind = "imported_note";
    if (/^pr[óo]logo/i.test(heading)) kind = "prologue";
    else if (/^sess[ãa]o\b/i.test(heading)) kind = "past_session";
    else if (/^(?:recap|resumo)/i.test(heading)) kind = "recap";
    else if (/^(?:lore|hist[óo]ria|mundo|cronologia)/i.test(heading)) kind = "lore";

    const fallbackTitle =
      heading ||
      input.filename?.replace(/\.[^.]+$/, "") ||
      `Nota importada ${entries.length + 1}`;
    entries.push(
      entryCreateSchema.parse({
        kind,
        title: fallbackTitle.length >= 2 ? fallbackTitle.slice(0, 120) : "Nota importada",
        visibility: defaultVis,
        body: body.slice(0, 40_000),
        sourceFormat: input.format,
        ...(input.filename ? { sourceFilename: input.filename } : {}),
      }),
    );
  }

  return applyDeduplication(
    {
      sourceFormat: input.format,
      sourceFilename: input.filename,
      hooks,
      chapters,
      locations,
      npcs,
      entries,
      roster: [],
      warnings,
    },
    input.existing,
  );
}
