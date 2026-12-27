import { and, asc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import { foldSearchText, normalizeSearchTokens } from "@/lib/data/compendium/glossary";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import {
  SupportLevelSchema,
  type SpellEntry,
  type SupportLevel,
} from "@/lib/data/compendium/schema";
import { getShardByKind } from "@/lib/data/compendium/shards";
import {
  arena,
  arenaParticipant,
  campaign,
  campaignEvent,
  campaignMember,
  campaignSession,
  gmEncounterRun,
  gmHero,
  gmMember,
  gmPcControlLease,
  gmSession,
  lobby,
  lobbyPlayer,
} from "@/lib/db/schema";
import { resolveLoadout } from "@/lib/data/srd";
import { summarizeBuild } from "@/lib/game/build-character";
import { findDomainSpellCircle } from "@/lib/game/domain-spells";
import {
  buildGrimoireView,
  canAccessDomainSpellsForProgression,
  collectPreparedForProgressionCircle,
  computeCircleSlotCapacity,
  defaultGrimoireListId,
  findDomainPreparedForProgressionCircle,
  hasDomainSlotForProgression,
  parseGrimoireCircleKey,
  type GrimoireRuntimeSnapshot,
  type GrimoireView,
} from "@/lib/game/grimoire-view";
import {
  effectiveCasterProgressions,
  effectiveDomains,
  type ActiveCasterProgression,
} from "@/lib/game/multiclass";
import {
  anyspellDomainEntryId,
  anyspellSpecForCircle,
  inspectCharacterArcaneWrittenSources,
  isAnyspellSpellId,
  parseScrollItemId,
} from "@/lib/rules/anyspell";
import {
  metamagicCost,
  metamagicSlotAdjustment,
  validateDurationMetamagic,
  type DurationMetamagicFeat,
} from "@/lib/rules/spells/metamagic";
import {
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isNonPlayableSpellGlossaryId,
  isSpellRuntimeExecutable,
  SPELL_RUNTIME_CONTRACT_VERSION,
  spellMandatoryResourceBlockReason,
} from "@/lib/rules/spells/runtime-contract";
import type {
  AnyspellPreparationMeta,
  CharacterBuild,
  CombatPreparedSpellEntry,
  HeroVitals,
} from "@/lib/rules/types";
import {
  listEligibleOwnWrittenAnyspellOptions,
  prepareAnyspellOnBuild,
} from "@/lib/server/anyspell";
import {
  applyGrimoireCommand,
  inscribeWizardSpellOnBuild,
  resolveSpellForProgression,
  validateSpellAlignmentRestrictions,
  validateWizardProhibitedSchool,
} from "@/lib/server/grimoire";
import {
  ANYSPELL_PREPARATION_SECONDS,
  computeSessionClockSeconds,
  previewSessionAnyspellPartyImpact,
  type SessionAnyspellPartyImpactPreview,
} from "@/lib/server/gm-campaign/anyspell-session";
import { validateSpentPreparationMutation } from "@/lib/server/gm-campaign/spent-preparations";
import type { CopilotDbTx } from "./gm-copilot/grants";
import { hashPayload } from "./gm-copilot/tools";

export const GRIMOIRE_QUOTE_TTL_MS = 15 * 60 * 1000; // 15 minutos

export const GRIMOIRE_SUPPORT_DESCRIPTIONS: Readonly<Record<SupportLevel, string>> = {
  automated: "Suporte automatizado no catálogo (verifique runtimeExecutable para execução real em combate).",
  partial: "Suporte parcial: efeito principal coberto, mas há limitações ou arbitragem de mesa.",
  manual: "Suporte manual: preparada/registrada na ficha, porém execução depende de arbitragem manual na mesa.",
  reference: "Somente referência no catálogo: pode constar na ficha, sem promessa de automação em combate.",
};

// =========================================================================
// Schemas Zod estritos — Operações permitidas no MCP Grimório
// (PROIBIDOS explicitamente: set-domains, rest, clear-anyspell, forget, cast)
// =========================================================================

const MetamagicFeatIdSchema = z.enum(["extend-spell", "persistent-spell"]);

const prepareOpSchema = z
  .object({
    action: z.literal("prepare"),
    spellId: z.string().trim().min(1).max(120),
    listId: z.string().trim().min(1).max(60).optional(),
    slotCircle: z.number().int().min(0).max(9).optional(),
    slotKind: z.enum(["normal", "domain"]).default("normal"),
    quantity: z.number().int().min(1).max(20).default(1),
    metamagicFeatId: MetamagicFeatIdSchema.optional(),
  })
  .strict();

const unprepareOpSchema = z
  .object({
    action: z.literal("unprepare"),
    spellId: z.string().trim().min(1).max(120),
    slotCircle: z.number().int().min(0).max(9),
    listId: z.string().trim().min(1).max(60).optional(),
    slotKind: z.enum(["normal", "domain"]),
    storageKey: z.string().trim().min(1).max(80),
    occurrenceIndex: z.number().int().min(0).optional(),
    entryId: z.string().trim().min(1).max(180).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.slotKind === "normal" && v.occurrenceIndex === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["occurrenceIndex"],
        message: "unprepare em slot normal exige occurrenceIndex exato.",
      });
    }
  });

const replaceOpSchema = z
  .object({
    action: z.literal("replace"),
    removeSpellId: z.string().trim().min(1).max(120),
    addSpellId: z.string().trim().min(1).max(120),
    slotCircle: z.number().int().min(0).max(9),
    listId: z.string().trim().min(1).max(60).optional(),
    slotKind: z.enum(["normal", "domain"]),
    storageKey: z.string().trim().min(1).max(80),
    occurrenceIndex: z.number().int().min(0).optional(),
    entryId: z.string().trim().min(1).max(180).optional(),
    metamagicFeatId: MetamagicFeatIdSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.slotKind === "normal" && v.occurrenceIndex === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["occurrenceIndex"],
        message: "replace em slot normal exige occurrenceIndex exato.",
      });
    }
  });

const learnSpontaneousOpSchema = z
  .object({
    action: z.literal("learn"),
    spellId: z.string().trim().min(1).max(120),
    listId: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

const inscribeWizardOpSchema = z
  .object({
    action: z.literal("inscribe"),
    spellId: z.string().trim().min(1).max(120),
    sourceInstanceId: z.string().trim().min(1).max(120),
  })
  .strict();

const prepareAnyspellOpSchema = z
  .object({
    action: z.literal("prepare-anyspell"),
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    spellId: z.string().trim().min(1).max(120),
    progressionId: z.string().trim().min(1).max(60).optional(),
    arcaneListId: z.enum(["wizard", "sorcerer", "bard", "assassin"]).optional(),
    // gm-granted é estritamente proibido via MCP (exige fluxo dedicado e auditoria de Mestre na Mesa)
    sourceKind: z.enum(["scroll", "spellbook"]),
    sourceInstanceId: z.string().trim().min(1).max(120).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.sourceKind === "scroll" && !v.sourceInstanceId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceInstanceId"],
        message:
          "sourceInstanceId exato do pergaminho arcano é obrigatório quando sourceKind='scroll'.",
      });
    }
  });

export const GrimoireMcpOperationSchema = z.discriminatedUnion("action", [
  prepareOpSchema,
  unprepareOpSchema,
  replaceOpSchema,
  learnSpontaneousOpSchema,
  inscribeWizardOpSchema,
  prepareAnyspellOpSchema,
]);

export type GrimoireMcpOperation = z.infer<typeof GrimoireMcpOperationSchema>;

export const GrimoireMcpOperationsListSchema = z
  .array(GrimoireMcpOperationSchema)
  .min(1, "Informe ao menos 1 operação de grimório.")
  .max(25, "Limite máximo de 25 operações por lote de grimório.");

// =========================================================================
// Ambiguidades legadas e diagnóstico estrutural
// =========================================================================

export interface GrimoireAmbiguity {
  code:
    | "AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN"
    | "AMBIGUOUS_KNOWN_SPELL_ORIGIN"
    | "AMBIGUOUS_LEGACY_PREPARED_KEY"
    | "LEGACY_DOMAIN_IN_NORMAL_SLOTS"
    | "SPECIALIST_BONUS_SLOTS_UNMODELED";
  severity: "blocking_write" | "warning";
  messagePt: string;
  affectedListIds?: string[];
  affectedKeys?: string[];
  affectedSpellIds?: string[];
}

export function inspectGrimoireAmbiguities(build: CharacterBuild): GrimoireAmbiguity[] {
  const ambiguities: GrimoireAmbiguity[] = [];
  const progressions = effectiveCasterProgressions(build);
  const spontaneousProgs = progressions.filter((p) => p.casting === "spontaneous");
  const preparedProgs = progressions.filter((p) => p.casting === "prepared");
  const defaultListId = defaultGrimoireListId(build, progressions);
  const summary = summarizeBuild(build);

  // 1. Múltiplas progressões espontâneas compartilham o array legado plano `knownSpells`
  if (spontaneousProgs.length > 1) {
    ambiguities.push({
      code: "AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN",
      severity: "blocking_write",
      messagePt:
        `Personagem multiclasse possui ${spontaneousProgs.length} progressões espontâneas ` +
        `(${spontaneousProgs.map((p) => p.labelPt).join(", ")}). ` +
        `O array legado knownSpells não distingue a progressão de origem; escrita de learn está bloqueada para evitar violação de limite.`,
      affectedListIds: spontaneousProgs.map((p) => p.listId),
      affectedSpellIds: [...(build.grimoire?.knownSpells ?? [])],
    });
  } else if (spontaneousProgs.length === 1 && (build.grimoire?.knownSpells?.length ?? 0) > 0) {
    const sole = spontaneousProgs[0]!;
    const orphanKnown: string[] = [];
    for (const id of build.grimoire!.knownSpells!) {
      const entry = findCompendiumEntry(id, "spell") as SpellEntry | null;
      if (!entry || !resolveSpellForProgression(entry, sole, build)) {
        orphanKnown.push(id);
      }
    }
    if (orphanKnown.length > 0) {
      ambiguities.push({
        code: "AMBIGUOUS_KNOWN_SPELL_ORIGIN",
        severity: "blocking_write",
        messagePt:
          `knownSpells legado contém magia(s) fora da lista de ${sole.labelPt} (${orphanKnown.join(", ")}). ` +
          `Escrita de learn fica bloqueada até saneamento da ficha.`,
        affectedListIds: [sole.listId],
        affectedSpellIds: orphanKnown,
      });
    }
  }

  // 2. Chaves legadas sem prefixo ("3") quando há 2+ progressões preparadas
  if (preparedProgs.length > 1) {
    const unprefixedKeys: string[] = [];
    for (const key of Object.keys(build.grimoire?.preparedSpells ?? {})) {
      if (!key.includes(":")) unprefixedKeys.push(`preparedSpells:${key}`);
    }
    for (const key of Object.keys(build.grimoire?.domainPreparedSpells ?? {})) {
      if (!key.includes(":")) unprefixedKeys.push(`domainPreparedSpells:${key}`);
    }
    if (unprefixedKeys.length > 0) {
      ambiguities.push({
        code: "AMBIGUOUS_LEGACY_PREPARED_KEY",
        severity: "warning",
        messagePt:
          `Chaves legadas sem prefixo de classe encontradas (${unprefixedKeys.join(", ")}); ` +
          `resolvidas para a progressão padrão "${defaultListId}". Informe listId e storageKey exatos nas operações.`,
        affectedListIds: preparedProgs.map((p) => p.listId),
        affectedKeys: unprefixedKeys,
      });
    }
  }

  // 3. Preparo legado de domínio armazenado dentro do array normal
  for (const prog of preparedProgs) {
    const hasDomainSlot = hasDomainSlotForProgression(build, prog);
    if (!hasDomainSlot) continue;
    const score = summary.scores[prog.spellAbility];
    for (let circle = 1; circle <= 9; circle += 1) {
      const cap = computeCircleSlotCapacity(prog, score, true, circle);
      const normals = collectPreparedForProgressionCircle(
        build.grimoire?.preparedSpells,
        prog.listId,
        circle,
        defaultListId,
      );
      const hasDomainOnlyInNormal = normals.some((ref) => {
        const entry = findCompendiumEntry(ref.spellId, "spell") as SpellEntry | null;
        return (
          entry !== null &&
          entry.levelsByList[prog.listId] === undefined &&
          findDomainSpellCircle(entry, effectiveDomains(build)) !== null
        );
      });
      if (normals.length > cap.normalCap || hasDomainOnlyInNormal) {
        ambiguities.push({
          code: "LEGACY_DOMAIN_IN_NORMAL_SLOTS",
          severity: "warning",
          messagePt:
            `${prog.labelPt} ${circle}º círculo contém preparo legado de domínio ou sobreocupação no array normal ` +
            `(${normals.length}/${cap.normalCap}). Reorganize essa ocorrência antes de preencher o espaço de domínio.`,
          affectedListIds: [prog.listId],
          affectedKeys: Array.from(new Set(normals.map((n) => n.storageKey))),
        });
      }
    }
  }

  // 4. Especialização escolar de Mago (escolas proibidas são aplicadas; slot extra de escola não é modelado em grimoire-view)
  if (build.wizardSpecialtySchool) {
    ambiguities.push({
      code: "SPECIALIST_BONUS_SLOTS_UNMODELED",
      severity: "warning",
      messagePt:
        `Mago especialista (${build.wizardSpecialtySchool}): escolas proibidas são bloqueadas rigorosamente, ` +
        `porém o espaço bônus extra de escola ainda não é adicionado automaticamente pela capacidade base de grimoire-view.`,
      affectedListIds: ["wizard"],
    });
  }

  return ambiguities;
}

// =========================================================================
// Fingerprint canônico integral do estado relevante para o grimório
// =========================================================================

export interface GrimoireSessionStateSnapshot {
  openSessionIds: string[];
  phases: string[];
  revisions: number[];
  clockSeconds: number[];
}

export interface MesaAnyspellSessionSnapshotForHash {
  sessionId: string;
  sessionRevision: number;
  phase: string;
  clockBeforeSeconds: number;
  partyVitalsHash: string;
}

export type MesaAnyspellSessionEligibilityResult =
  | {
      eligible: true;
      sessionId: string;
      sessionTitle: string;
      sessionRevision: number;
      clockBeforeSeconds: number;
      clockAfterSeconds: number;
      partyImpact: SessionAnyspellPartyImpactPreview;
      partyStateSnapshot: MesaAnyspellSessionSnapshotForHash;
    }
  | {
      eligible: false;
      code:
        | "NO_OPEN_MESA_SESSION"
        | "AMBIGUOUS_OPEN_SESSIONS"
        | "SESSION_ID_MISMATCH"
        | "SESSION_NOT_IN_EXPLORATION"
        | "ACTIVE_ENCOUNTER_BLOCKED"
        | "ACTIVE_ARENA_BLOCKED"
        | "ACTIVE_LOBBY_BLOCKED"
        | "ACTIVE_PC_CONTROL_LEASE_BLOCKED"
        | "SESSION_REVISION_CONFLICT"
        | "SESSION_CLOCK_DRIFT";
      reason: string;
      currentSessionId?: string;
      currentSessionRevision?: number;
      currentClockSeconds?: number;
    };

export function isSingleAnyspellMesaOperation(
  operations: readonly GrimoireMcpOperation[],
): boolean {
  return operations.length === 1 && operations[0]?.action === "prepare-anyspell";
}

export function computeCharacterGrimoireStateHash(params: {
  build: CharacterBuild;
  contextType: "global" | "gm_hero";
  heroRevision: number | null;
  vitals: HeroVitals | null;
  sessionSnapshot: GrimoireSessionStateSnapshot | null;
  policySnapshotHash: string;
  mesaAnyspellPartySnapshot?: MesaAnyspellSessionSnapshotForHash | null;
}): string {
  const {
    build,
    contextType,
    heroRevision,
    vitals,
    sessionSnapshot,
    policySnapshotHash,
    mesaAnyspellPartySnapshot,
  } = params;

  const instances = build.inventoryInstances
    ? build.inventoryInstances
    : hydrateLegacyInventory(build, build.rulesVersion ?? COMPENDIUM_RULES_VERSION);

  const relevantInventory = instances
    .filter((inst) => {
      if (inst.boundSlot) return true;
      if (parseScrollItemId(inst.itemId)) return true;
      return (
        inst.itemId === "blessed-book" ||
        inst.itemId === "spellbook-wizards-blank" ||
        inst.itemId.includes("spellbook")
      );
    })
    .map((inst) => ({
      instanceId: inst.instanceId,
      itemId: inst.itemId,
      boundSlot: inst.boundSlot ?? null,
      quantity: inst.quantity,
      charges: inst.charges ?? null,
      maxCharges: inst.maxCharges ?? null,
      identified: inst.identified !== false,
    }));

  const canonicalGear: Record<string, string | null> = {};
  if (build.gear) {
    for (const k of Object.keys(build.gear).sort()) {
      const v = build.gear[k as keyof typeof build.gear];
      if (v) canonicalGear[k] = v;
    }
  }

  const payload = {
    contextType,
    id: build.id,
    ownerId: build.ownerId ?? null,
    raceId: build.raceId,
    classId: build.classId,
    level: build.level,
    classes: build.classes ?? null,
    alignment: build.alignment,
    deityId: build.deityId ?? null,
    domains: [...(build.domains ?? [])].sort(),
    baseScores: build.baseScores,
    levelScores: build.levelScores ?? null,
    feats: [...build.feats].sort(),
    divineMetamagicFeatId: build.divineMetamagicFeatId ?? null,
    spellFocusSchool: build.spellFocusSchool ?? null,
    wizardSpecialtySchool: build.wizardSpecialtySchool ?? null,
    wizardProhibitedSchools: [...(build.wizardProhibitedSchools ?? [])].sort(),
    skillRanks: build.skillRanks,
    gmApprovedRituals: [...(build.gmApprovedRituals ?? [])].sort(),
    rulesVersion: build.rulesVersion ?? COMPENDIUM_RULES_VERSION,
    compendiumRulesVersion: COMPENDIUM_RULES_VERSION,
    spellRuntimeContractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
    // Equipamento que altera atributos, carga ou ASF
    weaponId: build.weaponId ?? null,
    secondaryWeaponId: build.secondaryWeaponId ?? null,
    armorId: build.armorId ?? null,
    shieldId: build.shieldId ?? null,
    gear: canonicalGear,
    slotlessGear: [...(build.slotlessGear ?? [])].sort(),
    // Grimório integral + fontes escritas + ouro (para inscrição)
    spells: [...(build.spells ?? [])],
    grimoire: build.grimoire ?? null,
    goldCp: build.goldCp ?? 0,
    shopRevision: build.shopRevision ?? 0,
    bagWrittenSources: (build.bag ?? []).filter(
      (id) =>
        Boolean(parseScrollItemId(id)) ||
        id === "blessed-book" ||
        id === "spellbook-wizards-blank",
    ),
    writtenInventory: relevantInventory,
    // Estado de campanha / vitals gastos / sessão & relógio
    heroRevision,
    vitalsGrimoire: vitals
      ? {
          spentPreparedEntryIds: [...(vitals.spentPreparedEntryIds ?? [])].sort(),
          anyspellPreparations: vitals.anyspellPreparations ?? null,
          spentSpontaneousSlots: vitals.spentSpontaneousSlots ?? null,
          dailyClassResources: vitals.dailyClassResources ?? null,
          spellRestEpoch: vitals.spellRestEpoch ?? null,
          abilityDamage: vitals.abilityDamage ?? null,
          abilityDrain: vitals.abilityDrain ?? null,
          negativeLevels: vitals.negativeLevels ?? 0,
          drainedLevels: vitals.drainedLevels ?? 0,
        }
      : null,
    sessionSnapshot,
    policySnapshotHash,
    ...(mesaAnyspellPartySnapshot ? { mesaAnyspellPartySnapshot } : {}),
  };

  return hashPayload(payload);
}

/**
 * Inspeciona elegibilidade estrita (fail-closed) para executar `prepare-anyspell` via MCP
 * em uma sessão aberta da Mesa GM (etapa A2):
 * - Exatamente 1 sessão aberta (`closedAt IS NULL` ou `phase IN ('scene','combat','paused')`)
 * - Sessão em exploração ativa (`phase === 'scene'`, `closedAt === null`, `pausedReason === null`, `activeRunId === null`)
 * - Zero encontros `active`/`paused`, zero Arena persistente ativa, zero lobby `open`/`running`, zero `gm_pc_control_lease` ativa
 * - Valida opcionalmente `requestedSessionId`, `requestedSessionRevision` e `expectedClockSeconds`
 * - Computa `partyImpact` com privacidade (nomes só para o conjurador; outros heróis só contagens agregadas)
 *   e `partyStateSnapshot` determinístico para detectar drift de efeitos/relógio antes do commit.
 */
export async function inspectMesaAnyspellSessionEligibilityTx(
  tx: CopilotDbTx,
  params: {
    campaignId: string;
    heroId: string;
    requestedSessionId?: string;
    requestedSessionRevision?: number;
    expectedClockSeconds?: number;
  },
): Promise<MesaAnyspellSessionEligibilityResult> {
  const now = new Date();
  const openSessions = await tx
    .select({
      id: gmSession.id,
      title: gmSession.title,
      phase: gmSession.phase,
      revision: gmSession.revision,
      closedAt: gmSession.closedAt,
      pausedReason: gmSession.pausedReason,
      activeRunId: gmSession.activeRunId,
      scene: gmSession.scene,
    })
    .from(gmSession)
    .where(
      and(
        eq(gmSession.campaignId, params.campaignId),
        or(
          isNull(gmSession.closedAt),
          inArray(gmSession.phase, ["scene", "combat", "paused"]),
        ),
      ),
    )
    .orderBy(asc(gmSession.id));

  if (openSessions.length === 0) {
    return {
      eligible: false,
      code: "NO_OPEN_MESA_SESSION",
      reason:
        "Anyspell via MCP na Mesa exige uma sessão aberta em exploração ativa (fora de combate e pausa) para contabilizar +15 minutos (+900s) no relógio compartilhado do grupo.",
    };
  }

  if (openSessions.length > 1) {
    return {
      eligible: false,
      code: "AMBIGUOUS_OPEN_SESSIONS",
      reason:
        "Há múltiplas sessões abertas simultaneamente nesta campanha; encerre sessões redundantes antes de executar Anyspell via MCP (bloqueio fail-closed contra relógio ambíguo).",
    };
  }

  const sess = openSessions[0]!;
  if (params.requestedSessionId && params.requestedSessionId !== sess.id) {
    return {
      eligible: false,
      code: "SESSION_ID_MISMATCH",
      reason: `sessionId informado (${params.requestedSessionId}) não corresponde à sessão aberta atual (${sess.id}).`,
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
    };
  }

  if (
    sess.phase !== "scene" ||
    sess.closedAt !== null ||
    sess.pausedReason !== null ||
    sess.activeRunId !== null
  ) {
    return {
      eligible: false,
      code: "SESSION_NOT_IN_EXPLORATION",
      reason:
        "A sessão atual não está em exploração ativa (está em combate, pausada ou encerrada). Anyspell exige 15 minutos em exploração ativa na Mesa.",
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
    };
  }

  const [blockingRun] = await tx
    .select({ id: gmEncounterRun.id, status: gmEncounterRun.status })
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.campaignId, params.campaignId),
        inArray(gmEncounterRun.status, ["active", "paused"]),
      ),
    )
    .limit(1);
  if (blockingRun) {
    return {
      eligible: false,
      code: "ACTIVE_ENCOUNTER_BLOCKED",
      reason:
        "Existe um encontro de combate ativo ou pausado nesta campanha. Conclua o encontro antes de preparar Anyspell (+15 min).",
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
    };
  }

  const [blockingArena] = await tx
    .select({ arenaId: arena.id })
    .from(arenaParticipant)
    .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
    .where(
      and(
        eq(arena.status, "active"),
        ne(arena.progressionPolicy, "sandbox"),
        eq(arenaParticipant.sourceCampaignId, params.campaignId),
        eq(arenaParticipant.sourceGmHeroId, params.heroId),
      ),
    )
    .limit(1);
  if (blockingArena) {
    return {
      eligible: false,
      code: "ACTIVE_ARENA_BLOCKED",
      reason:
        "Este herói possui uma Arena persistente ativa em andamento. Conclua a Arena antes de preparar Anyspell via MCP.",
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
    };
  }

  const [blockingLobby] = await tx
    .select({ lobbyId: lobby.id })
    .from(lobbyPlayer)
    .innerJoin(lobby, eq(lobby.id, lobbyPlayer.lobbyId))
    .where(
      and(
        eq(lobbyPlayer.gmCampaignId, params.campaignId),
        eq(lobbyPlayer.gmHeroId, params.heroId),
        inArray(lobby.status, ["open", "running"]),
      ),
    )
    .limit(1);
  if (blockingLobby) {
    return {
      eligible: false,
      code: "ACTIVE_LOBBY_BLOCKED",
      reason:
        "Este herói está vinculado a um lobby ativo ou em execução. Saia do lobby antes de preparar Anyspell via MCP.",
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
    };
  }

  const [blockingLease] = await tx
    .select({ id: gmPcControlLease.id })
    .from(gmPcControlLease)
    .where(
      and(
        eq(gmPcControlLease.campaignId, params.campaignId),
        eq(gmPcControlLease.gmHeroId, params.heroId),
        eq(gmPcControlLease.status, "active"),
        isNull(gmPcControlLease.revokedAt),
        gt(gmPcControlLease.expiresAt, now),
      ),
    )
    .limit(1);
  if (blockingLease) {
    return {
      eligible: false,
      code: "ACTIVE_PC_CONTROL_LEASE_BLOCKED",
      reason:
        "Este herói possui delegação ativa de controle de combate (lease). Encerre ou revogue a lease antes de executar Anyspell via MCP.",
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
    };
  }

  const clockBeforeSeconds = computeSessionClockSeconds(sess.scene?.explorationClock);

  if (
    params.requestedSessionRevision !== undefined &&
    sess.revision !== params.requestedSessionRevision
  ) {
    return {
      eligible: false,
      code: "SESSION_REVISION_CONFLICT",
      reason: `Revisão da sessão desatualizada: sessão está na revisão ${sess.revision}, mas foi informado expectedSessionRevision=${params.requestedSessionRevision}.`,
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
      currentClockSeconds: clockBeforeSeconds,
    };
  }

  if (
    params.expectedClockSeconds !== undefined &&
    clockBeforeSeconds !== params.expectedClockSeconds
  ) {
    return {
      eligible: false,
      code: "SESSION_CLOCK_DRIFT",
      reason: `O relógio da sessão avançou (${clockBeforeSeconds}s atual vs ${params.expectedClockSeconds}s esperado). Gere uma nova prévia.`,
      currentSessionId: sess.id,
      currentSessionRevision: sess.revision,
      currentClockSeconds: clockBeforeSeconds,
    };
  }

  const activeHeroes = await tx
    .select({
      id: gmHero.id,
      ownerId: gmHero.ownerId,
      revision: gmHero.revision,
      vitals: gmHero.vitals,
    })
    .from(gmHero)
    .where(
      and(
        eq(gmHero.campaignId, params.campaignId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    )
    .orderBy(asc(gmHero.id));

  const activeMembers = await tx
    .select({ userId: gmMember.userId })
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, params.campaignId),
        eq(gmMember.status, "active"),
      ),
    );
  const activeMemberIds = new Set(activeMembers.map((m) => m.userId));
  const activePartyHeroes = activeHeroes.filter((h) => activeMemberIds.has(h.ownerId));

  const partyImpact = previewSessionAnyspellPartyImpact({
    clockBeforeSeconds,
    casterHeroId: params.heroId,
    activeHeroes: activePartyHeroes.map((h) => ({ heroId: h.id, vitals: h.vitals })),
    elapsedSeconds: ANYSPELL_PREPARATION_SECONDS,
  });

  const partyVitalsHash = hashPayload(
    activePartyHeroes.map((h) => ({
      id: h.id,
      ownerId: h.ownerId,
      revision: h.revision,
      spellRestEpoch: h.vitals.spellRestEpoch ?? 1,
      spentPreparedEntryIds: [...(h.vitals.spentPreparedEntryIds ?? [])].sort(),
      anyspellPreparations: h.vitals.anyspellPreparations ?? null,
      activeEffects: h.vitals.activeEffects ?? [],
      activeTransformation: h.vitals.activeTransformation ?? null,
    })),
  );

  return {
    eligible: true,
    sessionId: sess.id,
    sessionTitle: sess.title,
    sessionRevision: sess.revision,
    clockBeforeSeconds,
    clockAfterSeconds: clockBeforeSeconds + ANYSPELL_PREPARATION_SECONDS,
    partyImpact,
    partyStateSnapshot: {
      sessionId: sess.id,
      sessionRevision: sess.revision,
      phase: sess.phase,
      clockBeforeSeconds,
      partyVitalsHash,
    },
  };
}

// =========================================================================
// Verificação de estado ativo / bloqueio de combate, sessão e lobby
// =========================================================================

export interface GrimoireActiveStateCheckResult {
  canModifyNow: boolean;
  hasActiveCombat: boolean;
  hasActiveSession: boolean;
  hasActiveLobby: boolean;
  blockedCode?:
    | "ACTIVE_COMBAT_BLOCKED"
    | "ACTIVE_SESSION_BLOCKED"
    | "ACTIVE_LOBBY_BLOCKED";
  blockedReason?: string;
  nextEntryNotice: string;
  sessionSnapshot: GrimoireSessionStateSnapshot | null;
}

export async function checkActiveStateForGrimoireTx(
  tx: CopilotDbTx,
  params:
    | { contextType: "global"; characterId: string }
    | { contextType: "gm_hero"; campaignId: string; heroId: string },
): Promise<GrimoireActiveStateCheckResult> {
  if (params.contextType === "global") {
    // 1. Arenas persistentes ativas (legacy-persistent ou qualquer arena ativa não-sandbox)
    const [blockingArena] = await tx
      .select({ arenaId: arena.id, mode: arena.mode })
      .from(arenaParticipant)
      .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
      .where(
        and(
          eq(arena.status, "active"),
          ne(arena.progressionPolicy, "sandbox"),
          or(
            eq(arenaParticipant.characterId, params.characterId),
            eq(arenaParticipant.sourceCharacterId, params.characterId),
          ),
        ),
      )
      .limit(1);

    if (blockingArena) {
      return {
        canModifyNow: false,
        hasActiveCombat: true,
        hasActiveSession: false,
        hasActiveLobby: false,
        blockedCode: "ACTIVE_COMBAT_BLOCKED",
        blockedReason:
          "Este personagem global possui uma Arena ativa em andamento. Conclua a partida antes de editar o grimório via MCP; snapshots ativos não são modificados retroativamente.",
        nextEntryNotice:
          "Alterações no grimório global só entram em vigor na próxima instância (Arena/História); saves locais não observáveis e snapshots em andamento permanecem intactos.",
        sessionSnapshot: null,
      };
    }

    // 2. Lobby multiplayer aberto ou em execução vinculado ao personagem global
    const [blockingLobby] = await tx
      .select({ lobbyId: lobby.id, status: lobby.status })
      .from(lobbyPlayer)
      .innerJoin(lobby, eq(lobby.id, lobbyPlayer.lobbyId))
      .where(
        and(
          eq(lobbyPlayer.characterId, params.characterId),
          inArray(lobby.status, ["open", "running"]),
        ),
      )
      .limit(1);

    if (blockingLobby) {
      return {
        canModifyNow: false,
        hasActiveCombat: blockingLobby.status === "running",
        hasActiveSession: false,
        hasActiveLobby: true,
        blockedCode: "ACTIVE_LOBBY_BLOCKED",
        blockedReason:
          "Este personagem global está vinculado a um lobby ativo/em execução. Saia do lobby ou conclua a partida antes de editar o grimório via MCP.",
        nextEntryNotice:
          "Alterações no grimório global só entram em vigor na próxima entrada; lobbies/arenas em andamento não são modificados retroativamente.",
        sessionSnapshot: null,
      };
    }

    // 3. Combate ou sessão aberta no Modo História Coop
    const coopCharacterMatchSql = sql`(
      (${campaignMember.hero}->>'id' = ${params.characterId})
      OR EXISTS (
        SELECT 1
        FROM jsonb_each_text(COALESCE(${campaign.snapshot}->'companionSources', '{}'::jsonb)) AS kv(hero_id, source_char_id)
        WHERE kv.source_char_id = ${params.characterId}
      )
      OR EXISTS (
        SELECT 1
        FROM ${campaignEvent} ce
        WHERE ce.campaign_id = ${campaign.id}
          AND (
            ce.command->>'characterId' = ${params.characterId}
            OR ce.command->'action'->>'characterId' = ${params.characterId}
          )
      )
    )`;

    const [activeCoopCombat] = await tx
      .select({ campaignId: campaign.id })
      .from(campaign)
      .leftJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
      .where(
        and(
          sql`${campaign.snapshot}->>'phase' = 'combat'`,
          sql`${campaign.snapshot}->'activeCombat'->>'status' = 'active'`,
          coopCharacterMatchSql,
        ),
      )
      .limit(1);

    if (activeCoopCombat) {
      return {
        canModifyNow: false,
        hasActiveCombat: true,
        hasActiveSession: true,
        hasActiveLobby: false,
        blockedCode: "ACTIVE_COMBAT_BLOCKED",
        blockedReason:
          "Este personagem global está em combate ativo no Modo História Coop. Conclua o combate e feche a sessão antes de editar o grimório via MCP.",
        nextEntryNotice:
          "Alterações no grimório global só entram em vigor na próxima entrada; saves/combates em andamento permanecem intactos.",
        sessionSnapshot: null,
      };
    }

    const [openCoopSession] = await tx
      .select({ sessionId: campaignSession.id })
      .from(campaignSession)
      .innerJoin(campaign, eq(campaign.id, campaignSession.campaignId))
      .leftJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
      .where(and(isNull(campaignSession.closedAt), coopCharacterMatchSql))
      .limit(1);

    if (openCoopSession) {
      return {
        canModifyNow: false,
        hasActiveCombat: false,
        hasActiveSession: true,
        hasActiveLobby: false,
        blockedCode: "ACTIVE_SESSION_BLOCKED",
        blockedReason:
          "Este personagem global possui uma sessão aberta no Modo História Coop. Feche a sessão antes de editar o grimório via MCP.",
        nextEntryNotice:
          "Alterações no grimório global valem apenas para novas instâncias; saves/sandbox existentes não recebem escrita retroativa.",
        sessionSnapshot: null,
      };
    }

    return {
      canModifyNow: true,
      hasActiveCombat: false,
      hasActiveSession: false,
      hasActiveLobby: false,
      nextEntryNotice:
        "Alterações atualizam exclusivamente a ficha global para novas instâncias (Arena/História); saves locais do navegador (não observáveis pelo servidor), Arena Sandbox, PvP e campanhas da Mesa permanecem 100% isolados e inalterados.",
      sessionSnapshot: null,
    };
  }

  // Contexto GM_HERO
  const openSessions = await tx
    .select({
      id: gmSession.id,
      phase: gmSession.phase,
      revision: gmSession.revision,
      scene: gmSession.scene,
    })
    .from(gmSession)
    .where(
      and(
        eq(gmSession.campaignId, params.campaignId),
        or(
          isNull(gmSession.closedAt),
          inArray(gmSession.phase, ["scene", "combat", "paused"]),
        ),
      ),
    );

  const sessionSnapshot: GrimoireSessionStateSnapshot = {
    openSessionIds: openSessions.map((s) => s.id).sort(),
    phases: openSessions.map((s) => s.phase).sort(),
    revisions: openSessions.map((s) => s.revision),
    clockSeconds: openSessions.map(
      (s) =>
        s.scene?.explorationClock?.elapsedSeconds ??
        Math.round((s.scene?.explorationClock?.elapsedMinutes ?? 0) * 60),
    ),
  };

  const [activeRun] = await tx
    .select({ id: gmEncounterRun.id })
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.campaignId, params.campaignId),
        eq(gmEncounterRun.status, "active"),
      ),
    )
    .limit(1);

  const [blockingHeroArena] = await tx
    .select({ arenaId: arena.id })
    .from(arenaParticipant)
    .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
    .where(
      and(
        eq(arena.status, "active"),
        ne(arena.progressionPolicy, "sandbox"),
        eq(arenaParticipant.sourceCampaignId, params.campaignId),
        eq(arenaParticipant.sourceGmHeroId, params.heroId),
      ),
    )
    .limit(1);

  const [blockingHeroLobby] = await tx
    .select({ lobbyId: lobby.id, status: lobby.status })
    .from(lobbyPlayer)
    .innerJoin(lobby, eq(lobby.id, lobbyPlayer.lobbyId))
    .where(
      and(
        eq(lobbyPlayer.gmCampaignId, params.campaignId),
        eq(lobbyPlayer.gmHeroId, params.heroId),
        inArray(lobby.status, ["open", "running"]),
      ),
    )
    .limit(1);

  const hasCombat =
    Boolean(activeRun) ||
    Boolean(blockingHeroArena) ||
    openSessions.some((s) => s.phase === "combat");

  if (hasCombat) {
    return {
      canModifyNow: false,
      hasActiveCombat: true,
      hasActiveSession: true,
      hasActiveLobby: Boolean(blockingHeroLobby),
      blockedCode: "ACTIVE_COMBAT_BLOCKED",
      blockedReason:
        "A campanha possui combate ativo em andamento. Encerre o combate e feche a sessão (checkpoint seguro) antes de editar o grimório via MCP.",
      nextEntryNotice:
        "Alterações de grimório em gm_hero exigem checkpoint seguro fora de sessão/combate e preservam integralmente os espaços já gastos no dia.",
      sessionSnapshot,
    };
  }

  if (openSessions.length > 0) {
    return {
      canModifyNow: false,
      hasActiveCombat: false,
      hasActiveSession: true,
      hasActiveLobby: Boolean(blockingHeroLobby),
      blockedCode: "ACTIVE_SESSION_BLOCKED",
      blockedReason:
        "A campanha possui uma sessão ao vivo aberta. Feche a sessão (checkpoint seguro) antes de editar o grimório via MCP; nenhuma escrita ocorre durante sessão ao vivo.",
      nextEntryNotice:
        "Alterações de grimório em gm_hero exigem checkpoint seguro fora de sessão ao vivo e preservam os espaços gastos no dia até descanso longo na Mesa.",
      sessionSnapshot,
    };
  }

  if (blockingHeroLobby) {
    return {
      canModifyNow: false,
      hasActiveCombat: false,
      hasActiveSession: false,
      hasActiveLobby: true,
      blockedCode: "ACTIVE_LOBBY_BLOCKED",
      blockedReason:
        "Este herói de campanha está em um lobby ativo/em execução. Saia do lobby antes de editar o grimório via MCP.",
      nextEntryNotice:
        "Alterações em gm_hero ficam isoladas desta campanha e não afetam fichas globais nem lobbies ativos.",
      sessionSnapshot,
    };
  }

  return {
    canModifyNow: true,
    hasActiveCombat: false,
    hasActiveSession: false,
    hasActiveLobby: false,
    nextEntryNotice:
      "Alterações atualizam exclusivamente o grimório deste gm_hero nesta campanha para a próxima sessão, preservando integralmente os espaços já gastos no dia (sem conceder descanso); a ficha global e outras campanhas permanecem 100% isoladas.",
    sessionSnapshot,
  };
}

// =========================================================================
// Projeção estruturada canônica do grimório (P0 — get_character_grimoire)
// =========================================================================

export function buildRuntimeSnapshotFromVitals(
  build: CharacterBuild,
  vitals: HeroVitals | null,
): GrimoireRuntimeSnapshot | null {
  if (!vitals) return null;
  const progressions = effectiveCasterProgressions(build);
  const defaultListId = defaultGrimoireListId(build, progressions);
  const spentSet = new Set(vitals.spentPreparedEntryIds ?? []);
  const preparedEntries: CombatPreparedSpellEntry[] = [];

  for (const prog of progressions) {
    if (prog.casting !== "prepared") continue;
    for (let circle = 0; circle <= 9; circle += 1) {
      const normals = collectPreparedForProgressionCircle(
        build.grimoire?.preparedSpells,
        prog.listId,
        circle,
        defaultListId,
      );
      for (const ref of normals) {
        const canonical = canonicalizeSpellId(ref.spellId);
        const entryId = `prep:${prog.listId}:${circle}:${ref.occurrenceIndex}:${canonical}`;
        const tag = build.grimoire?.preparedMetamagic?.[ref.storageKey]?.[ref.occurrenceIndex];
        preparedEntries.push({
          entryId,
          spellId: canonical,
          progressionId: prog.listId,
          circle,
          domainRestricted: false,
          spent: spentSet.has(entryId),
          executable: isSpellRuntimeExecutable(canonical),
          ...(tag && canonicalizeSpellId(tag.spellId) === canonical
            ? { preparedMetamagic: tag }
            : {}),
        });
      }
      const dom = findDomainPreparedForProgressionCircle(
        build.grimoire?.domainPreparedSpells,
        prog.listId,
        circle,
        defaultListId,
      );
      if (dom) {
        const canonical = canonicalizeSpellId(dom.spellId);
        const entryId = `prep:${prog.listId}:${circle}:dom:${canonical}`;
        const tag = build.grimoire?.domainPreparedMetamagic?.[dom.storageKey];
        const anyspellPrep =
          vitals.anyspellPreparations?.[entryId] ??
          build.grimoire?.anyspellPreparations?.[entryId];
        preparedEntries.push({
          entryId,
          spellId: anyspellPrep ? anyspellPrep.arcaneSpellId : canonical,
          progressionId: prog.listId,
          circle,
          domainRestricted: true,
          spent: spentSet.has(entryId),
          executable: anyspellPrep
            ? !anyspellPrep.requiresManualAdjudication
            : isSpellRuntimeExecutable(canonical),
          ...(tag && canonicalizeSpellId(tag.spellId) === canonical
            ? { preparedMetamagic: tag, nativeDomainCircle: tag.nativeCircle }
            : {}),
          ...(anyspellPrep ? { viaAnyspell: anyspellPrep } : {}),
        });
      }
    }
  }

  const summary = summarizeBuild(build);
  const turnMax = summary.turnUndeadPerDay ?? 0;
  const turnSpent = vitals.dailyClassResources?.turnUndeadSpent ?? 0;
  const greaterMax = summary.greaterTurningPerDay ?? 0;
  const greaterSpent = vitals.dailyClassResources?.greaterTurningSpent ?? 0;

  return {
    source: "session",
    preparedEntries,
    activeEffects: vitals.activeEffects ?? [],
    turnUndeadMax: turnMax,
    turnUndeadRemaining: Math.max(0, turnMax - turnSpent),
    greaterTurningMax: greaterMax,
    greaterTurningRemaining: Math.max(0, greaterMax - greaterSpent),
  };
}

export function canonicalPreparedEntryId(
  listId: string,
  circle: number,
  slotKind: "normal" | "domain",
  spellId: string,
  occurrenceIndex?: number,
): string {
  const canonical = canonicalizeSpellId(spellId);
  if (slotKind === "domain") {
    return `prep:${listId}:${circle}:dom:${canonical}`;
  }
  return `prep:${listId}:${circle}:${occurrenceIndex ?? 0}:${canonical}`;
}

export function buildMcpGrimoireViewPayload(params: {
  build: CharacterBuild;
  contextType: "global" | "gm_hero";
  vitals: HeroVitals | null;
}) {
  const { build, contextType, vitals } = params;
  const runtime =
    contextType === "gm_hero" ? buildRuntimeSnapshotFromVitals(build, vitals) : null;
  const view: GrimoireView = buildGrimoireView(build, runtime);
  const ambiguities = inspectGrimoireAmbiguities(build);
  const writtenSources = inspectCharacterArcaneWrittenSources(build);
  const mergedAnyspell: Record<string, AnyspellPreparationMeta> = {
    ...(build.grimoire?.anyspellPreparations ?? {}),
    ...(vitals?.anyspellPreparations ?? {}),
  };

  const progressions = view.progressions.map((prog) => ({
    listId: prog.listId,
    labelPt: prog.labelPt,
    sourceClassId: prog.sourceClassId,
    caster: prog.caster,
    casting: prog.casting,
    spellAbility: prog.spellAbility,
    spellAbilityScore: prog.spellAbilityScore,
    spellAbilityMod: prog.spellAbilityMod,
    casterLevel: prog.casterLevel,
    effectiveTableLevel: prog.effectiveTableLevel,
    maxUnlockedCircle: prog.maxUnlockedCircle,
    hasDomainSlots: prog.hasDomainSlots,
    canAccessDomainSpells: prog.canAccessDomainSpells,
    activeDomains: prog.activeDomains,
    usesSpellbook: prog.usesSpellbook,
    ...(prog.listId === "wizard" && build.wizardSpecialtySchool
      ? {
          wizardSpecialtySchool: build.wizardSpecialtySchool,
          wizardProhibitedSchools: build.wizardProhibitedSchools ?? [],
        }
      : {}),
    totals: {
      normalCap: prog.totalNormalCap,
      normalPrepared: prog.totalNormalPrepared,
      domainCap: prog.totalDomainCap,
      domainPrepared: prog.totalDomainPrepared,
      totalCap: prog.totalCap,
      totalPrepared: prog.totalPrepared,
      totalFree: prog.totalFree,
      overbookedCircles: prog.totalOverbookedCircles,
      knownCount: prog.totalKnownCount,
      knownCap: prog.totalKnownCap,
      spellbookCount: prog.totalSpellbookCount,
      runtimeRemaining: prog.totalRuntimeRemaining,
      runtimeSpent: prog.totalRuntimeSpent,
    },
    circles: prog.circles
      .filter(
        (c) =>
          c.capacity.totalCap > 0 ||
          c.totalPrepared > 0 ||
          c.knownCount > 0 ||
          c.knownCap > 0 ||
          c.spellbookSpells.length > 0,
      )
      .map((c) => ({
        circle: c.circle,
        dc: c.dc,
        occupancyState: c.occupancyState,
        overbooked: c.overbooked,
        capacity: c.capacity,
        normal: {
          cap: c.capacity.normalCap,
          prepared: c.normalPrepared,
          free: c.normalFree,
          spent: c.normalSpent,
          remaining: c.normalRemaining,
          occurrences: c.normalOccurrences.map((occ) => ({
            entryId:
              occ.combatEntryId ??
              canonicalPreparedEntryId(
                prog.listId,
                c.circle,
                "normal",
                occ.spellId,
                occ.occurrenceIndex,
              ),
            storageKey: occ.storageKey,
            occurrenceIndex: occ.occurrenceIndex,
            spellId: occ.spellId,
            namePt: occ.namePt,
            nameEn: occ.nameEn ?? null,
            school: occ.school ?? null,
            nativeCircle: occ.nativeCircle,
            slotCircle: occ.slotCircle,
            upcastSlot: occ.upcastSlot,
            support: occ.support,
            runtimeExecutable: isSpellRuntimeExecutable(occ.spellId),
            spent: occ.spent,
            metamagic: occ.metamagic ?? null,
          })),
        },
        domain: {
          cap: c.capacity.domainCap,
          prepared: c.domainPrepared,
          free: c.domainFree,
          spent: c.domainSpent,
          remaining: c.domainRemaining,
          occurrence: c.domainOccurrence
            ? (() => {
                const occ = c.domainOccurrence;
                const entryId =
                  occ.combatEntryId ??
                  canonicalPreparedEntryId(prog.listId, c.circle, "domain", occ.spellId);
                return {
                  entryId,
                  storageKey: occ.storageKey,
                  occurrenceIndex: 0,
                  spellId: occ.spellId,
                  namePt: occ.namePt,
                  nameEn: occ.nameEn ?? null,
                  school: occ.school ?? null,
                  nativeCircle: occ.nativeCircle,
                  slotCircle: occ.slotCircle,
                  upcastSlot: occ.upcastSlot,
                  support: occ.support,
                  runtimeExecutable: isSpellRuntimeExecutable(occ.spellId),
                  spent: occ.spent,
                  metamagic: occ.metamagic ?? null,
                  anyspellActive: mergedAnyspell[entryId] ?? null,
                };
              })()
            : null,
        },
        known: {
          cap: c.knownCap,
          count: c.knownCount,
          free: c.knownFree,
          spells: c.knownSpells.map((k) => ({
            spellId: k.spellId,
            namePt: k.namePt,
            nameEn: k.nameEn ?? null,
            school: k.school ?? null,
            circle: k.circle,
            support: k.support,
            runtimeExecutable: isSpellRuntimeExecutable(k.spellId),
          })),
        },
        spellbook: c.spellbookSpells.map((s) => ({
          spellId: s.spellId,
          namePt: s.namePt,
          nameEn: s.nameEn ?? null,
          school: s.school ?? null,
          circle: s.circle,
          support: s.support,
          runtimeExecutable: isSpellRuntimeExecutable(s.spellId),
        })),
      })),
  }));

  const anyspellOptions3 = listEligibleOwnWrittenAnyspellOptions(build, 3);
  const anyspellOptions6 = listEligibleOwnWrittenAnyspellOptions(build, 6);

  // Privacidade / anti-spoiler: jamais expor spellId, itemId ou tradição (arcana/divina)
  // de pergaminhos não identificados; contabiliza apenas quantidade genérica indisponível.
  const hydratedSources = build.inventoryInstances
    ? build.inventoryInstances
    : hydrateLegacyInventory(build, build.rulesVersion ?? COMPENDIUM_RULES_VERSION);
  let unidentifiedWrittenSourcesCount = 0;
  const identifiedDivineScrollSpellIds = new Set<string>();
  const instanceItemIds = new Set<string>();
  for (const inst of hydratedSources) {
    const parsed = parseScrollItemId(inst.itemId);
    if (!parsed) continue;
    instanceItemIds.add(inst.itemId);
    const charges = typeof inst.charges === "number" ? inst.charges : 1;
    const qty = typeof inst.quantity === "number" ? inst.quantity : 1;
    if (charges <= 0 || qty <= 0) continue;
    if (inst.identified === false) {
      unidentifiedWrittenSourcesCount += qty;
      continue;
    }
    if (parsed.tradition === "divine") {
      identifiedDivineScrollSpellIds.add(parsed.spellId);
    }
  }
  for (const bagItemId of build.bag ?? []) {
    if (instanceItemIds.has(bagItemId)) continue;
    const parsed = parseScrollItemId(bagItemId);
    if (parsed && parsed.tradition === "divine") {
      identifiedDivineScrollSpellIds.add(parsed.spellId);
    }
  }

  return {
    grimoireRevision: view.revision,
    isCaster: view.isCaster,
    activeDomains: view.activeDomains,
    selectableDomainLimit: view.selectableDomainLimit,
    progressions,
    anyspell: {
      activePreparations: Object.values(mergedAnyspell),
      eligibleOwnWrittenOptions: {
        circle3: anyspellOptions3,
        circle6: anyspellOptions6,
      },
      contextNotePt:
        contextType === "gm_hero"
          ? "Em campanha, preparar Anyspell/Anyspell Maior exige 15 minutos no relógio autorizado da sessão aberta (fluxo dedicado na Mesa; no MCP é apenas prévia/orientação sem cotação executável)."
          : "Anyspell/Anyspell Maior exige 15 minutos de preparo em relógio confiável. A ficha global não possui relógio de sessão; no MCP é apenas prévia informativa (use o fluxo dedicado da Arena Local ou a sessão da Mesa em campanha).",
    },
    writtenSources: {
      ownedArcaneSources: writtenSources.sources,
      divineScrollSpellIds: [...identifiedDivineScrollSpellIds],
      unidentifiedWrittenSourcesCount,
      unidentifiedSourcesNoticePt:
        unidentifiedWrittenSourcesCount > 0
          ? `Há ${unidentifiedWrittenSourcesCount} fonte(s) escrita(s) não identificada(s) no inventário; identifique-as em jogo antes de consultar ou usar.`
          : null,
    },
    metamagic: {
      ...view.metamagic,
      normalPreparationSupported: true,
      supportedFeats: ["extend-spell", "persistent-spell"],
      dmmNotePt:
        "Metamagia Divina (DMM) consome tentativas válidas de Expulsar/Repreender no momento do lançamento autorizado (não cria espaços extras, não consome tentativas no preparo/prévia, duração Persistente = 24h e não permanente; Nightstick segue regras atuais sem stacking inventado).",
    },
    separateResources: view.separateResources,
    ambiguities,
    runtimeState:
      contextType === "global"
        ? {
            mode: "global_snapshot_only" as const,
            hasDailyConsumptionClock: false,
            notePt:
              "Ficha global não possui relógio de sessão nem registro de consumo diário em andamento; os espaços refletem a preparação base para novas instâncias.",
          }
        : {
            mode: "campaign_hero_vitals" as const,
            hasDailyConsumptionClock: true,
            spellRestEpoch: vitals?.spellRestEpoch ?? 1,
            spentPreparedEntryIds: [...(vitals?.spentPreparedEntryIds ?? [])],
            spentSpontaneousSlots: vitals?.spentSpontaneousSlots ?? {},
            notePt:
              "Consumo diário real carregado de HeroVitals. Espaços já gastos não podem ser removidos, reordenados ou recuperados pela edição do grimório — somente pelo descanso longo na Mesa.",
          },
  };
}

// =========================================================================
// Listagem canônica de opções de magia por personagem (P0)
// =========================================================================

export const listSpellOptionsFilterSchema = z
  .object({
    listId: z.string().trim().min(1).max(60).optional(),
    circle: z.number().int().min(0).max(9).optional(),
    minCircle: z.number().int().min(0).max(9).optional(),
    maxCircle: z.number().int().min(0).max(9).optional(),
    query: z.string().trim().max(120).optional(),
    school: z.string().trim().max(40).optional(),
    support: z.array(SupportLevelSchema).max(4).optional(),
    slotKind: z.enum(["all", "normal", "domain", "anyspell"]).default("all"),
    onlyEligible: z.boolean().default(false),
    onlyInSpellbook: z.boolean().default(false),
    onlyRuntimeExecutable: z.boolean().default(false),
    page: z.number().int().min(1).max(200).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListSpellOptionsFilter = z.infer<typeof listSpellOptionsFilterSchema>;

export interface CharacterSpellOptionItem {
  spellId: string;
  namePt: string;
  nameEn: string;
  school: string;
  descriptors: string[];
  nativeCircle: number;
  listId: string;
  viaDomain: boolean;
  domainId: string | null;
  inSpellbook: boolean;
  alreadyKnown: boolean;
  preparedNormalCount: number;
  preparedDomain: boolean;
  eligibleToPrepareNormal: boolean;
  eligibleToPrepareDomain: boolean;
  eligibleToLearnSpontaneous: boolean;
  ineligibleReasons: string[];
  metamagicEligibility: {
    extendSpell: { eligible: boolean; adjustedCircle: number | null; reason: string | null };
    persistentSpell: { eligible: boolean; adjustedCircle: number | null; reason: string | null };
  };
  support: SupportLevel;
  supportDescription: string;
  runtimeExecutable: boolean;
  runtimeWarningPt: string | null;
  castingTimePt: string;
  rangeTextPt: string;
  durationTextPt: string;
  saveTextPt: string;
  srTextPt: string;
  summaryPt: string;
}

function spellMatchesQuery(spell: SpellEntry, query: string): number {
  const foldedQuery = foldSearchText(query);
  if (!foldedQuery) return 1;
  const idFolded = foldSearchText(spell.id);
  const ptFolded = foldSearchText(spell.namePt);
  const enFolded = foldSearchText(spell.nameEn);
  const aliasesFolded = spell.aliases.map(foldSearchText);
  if (idFolded === foldedQuery || ptFolded === foldedQuery || enFolded === foldedQuery) return 100;
  if (aliasesFolded.includes(foldedQuery)) return 90;
  if (ptFolded.startsWith(foldedQuery) || enFolded.startsWith(foldedQuery)) return 80;
  const hay = [
    idFolded,
    ptFolded,
    enFolded,
    ...aliasesFolded,
    foldSearchText(spell.school),
    foldSearchText(spell.summaryPt),
  ].join(" ");
  if (hay.includes(foldedQuery)) return 60;
  const tokens = normalizeSearchTokens(query);
  const hayTokens = new Set(normalizeSearchTokens(hay));
  return tokens.every((t) => hayTokens.has(t) || [...hayTokens].some((ht) => ht.includes(t)))
    ? 40
    : 0;
}

export type ListCharacterSpellOptionsResult =
  | {
      ok: true;
      progression: {
        listId: string;
        labelPt: string;
        caster: "arcane" | "divine";
        casting: "prepared" | "spontaneous";
        casterLevel: number;
        maxUnlockedCircle: number;
        spellAbility: string;
        spellAbilityScore: number;
        hasDomainSlots: boolean;
        activeDomains: string[];
        usesSpellbook: boolean;
      };
      items: CharacterSpellOptionItem[];
      anyspellOptions?: {
        circle3: ReturnType<typeof listEligibleOwnWrittenAnyspellOptions>;
        circle6: ReturnType<typeof listEligibleOwnWrittenAnyspellOptions>;
      };
      total: number;
      page: number;
      pageSize: number;
      rulesVersion: string;
      ambiguities: GrimoireAmbiguity[];
      catalogRuntimeNoticePt: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
      availableProgressions?: Array<{ listId: string; labelPt: string; casting: string }>;
    };

export function listCharacterSpellOptions(
  build: CharacterBuild,
  filter: ListSpellOptionsFilter,
): ListCharacterSpellOptionsResult {
  const progressions = effectiveCasterProgressions(build);
  if (progressions.length === 0) {
    return {
      ok: false,
      code: "NOT_A_CASTER",
      message: "Este personagem não possui classes conjuradoras ativas.",
    };
  }

  let prog: ActiveCasterProgression | undefined;
  if (filter.listId) {
    prog = progressions.find((p) => p.listId === filter.listId);
    if (!prog) {
      return {
        ok: false,
        code: "INVALID_PROGRESSION",
        message: `Progressão "${filter.listId}" não pertence a este personagem.`,
        availableProgressions: progressions.map((p) => ({
          listId: p.listId,
          labelPt: p.labelPt,
          casting: p.casting,
        })),
      };
    }
  } else if (progressions.length > 1) {
    return {
      ok: false,
      code: "AMBIGUOUS_PROGRESSION",
      message:
        "Personagem possui múltiplas progressões conjuradoras. Informe listId explicitamente para listar opções sem ambiguidade.",
      availableProgressions: progressions.map((p) => ({
        listId: p.listId,
        labelPt: p.labelPt,
        casting: p.casting,
      })),
    };
  } else {
    prog = progressions[0]!;
  }

  const summary = summarizeBuild(build);
  const abilityScore = summary.scores[prog.spellAbility];
  const hasDomainSlot = hasDomainSlotForProgression(build, prog);
  const canAccessDomains = canAccessDomainSpellsForProgression(build, prog);
  const activeDomains = canAccessDomains ? effectiveDomains(build) : [];
  const defaultListId = defaultGrimoireListId(build, progressions);
  const spellbookSet = new Set(build.grimoire?.spellbook ?? []);
  const legacySpellsSet = new Set(build.spells ?? []);
  const knownSet = new Set(build.grimoire?.knownSpells ?? []);
  const ambiguities = inspectGrimoireAmbiguities(build);
  const hasSpontaneousAmbiguity = ambiguities.some(
    (a) =>
      a.code === "AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN" ||
      a.code === "AMBIGUOUS_KNOWN_SPELL_ORIGIN",
  );

  // Atalho específico para slotKind === "anyspell"
  if (filter.slotKind === "anyspell") {
    const opts3 = listEligibleOwnWrittenAnyspellOptions(build, 3);
    const opts6 = listEligibleOwnWrittenAnyspellOptions(build, 6);
    return {
      ok: true,
      progression: {
        listId: prog.listId,
        labelPt: prog.labelPt,
        caster: prog.caster,
        casting: prog.casting,
        casterLevel: prog.casterLevel,
        maxUnlockedCircle: prog.maxUnlockedCircle,
        spellAbility: prog.spellAbility,
        spellAbilityScore: abilityScore,
        hasDomainSlots: hasDomainSlot,
        activeDomains,
        usesSpellbook: prog.listId === "wizard",
      },
      items: [],
      anyspellOptions: { circle3: opts3, circle6: opts6 },
      total: opts3.length + opts6.length,
      page: 1,
      pageSize: filter.pageSize,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      ambiguities,
      catalogRuntimeNoticePt:
        "Anyspell exibe exclusivamente fontes escritas arcanas reais possuídas (pergaminho arcano identificado ou grimório inscrito). Status do catálogo não garante execução automática em combate.",
    };
  }

  const allSpells = getShardByKind("spell") as SpellEntry[];
  const schoolFilter = filter.school?.trim().toLowerCase() || null;
  const supportFilter = filter.support?.length ? new Set(filter.support) : null;

  // Pré-calcula contagem de conhecidas por círculo para espontâneos
  const knownCountByCircle = new Map<number, number>();
  if (prog.casting === "spontaneous" && !hasSpontaneousAmbiguity) {
    for (const id of build.grimoire?.knownSpells ?? []) {
      const entry = findCompendiumEntry(id, "spell") as SpellEntry | null;
      const hit = entry ? resolveSpellForProgression(entry, prog, build) : null;
      if (hit) {
        knownCountByCircle.set(hit.circle, (knownCountByCircle.get(hit.circle) ?? 0) + 1);
      }
    }
  }

  const scored: Array<{ score: number; item: CharacterSpellOptionItem }> = [];

  for (const spell of allSpells) {
    if (isNonPlayableSpellGlossaryId(spell.id)) continue;

    const normalHit = resolveSpellForProgression(spell, prog, build, {
      forbidDomainOnly: true,
    });
    const domainHit = canAccessDomains
      ? filter.slotKind === "domain" && filter.circle !== undefined
        ? (() => {
            const exact = findDomainSpellCircle(spell, activeDomains, filter.circle);
            return exact
              ? { circle: exact.circle, viaDomain: true, domainId: exact.domainId }
              : null;
          })()
        : resolveSpellForProgression(spell, prog, build, { requireDomain: true })
      : null;

    if (filter.slotKind === "domain" && !domainHit) continue;
    if (filter.slotKind === "normal" && !normalHit) continue;
    if (filter.slotKind === "all" && !normalHit && !domainHit) continue;

    const chosenHit =
      filter.slotKind === "domain"
        ? domainHit!
        : filter.slotKind === "normal"
          ? normalHit!
          : (normalHit ?? domainHit!);

    const nativeCircle = chosenHit.circle;
    if (filter.circle !== undefined && nativeCircle !== filter.circle) continue;
    if (filter.minCircle !== undefined && nativeCircle < filter.minCircle) continue;
    if (filter.maxCircle !== undefined && nativeCircle > filter.maxCircle) continue;
    if (schoolFilter && spell.school.toLowerCase() !== schoolFilter) continue;

    const catalogSupport = spell.support ?? getHonestCatalogSupportForSpell(spell.id);
    if (supportFilter && !supportFilter.has(catalogSupport)) continue;

    const runtimeExecutable = isSpellRuntimeExecutable(spell.id);
    if (filter.onlyRuntimeExecutable && !runtimeExecutable) continue;

    const inSpellbook =
      prog.listId === "wizard"
        ? nativeCircle === 0 || spellbookSet.has(spell.id) || legacySpellsSet.has(spell.id)
        : false;
    if (filter.onlyInSpellbook && !inSpellbook) continue;

    const queryScore = filter.query ? spellMatchesQuery(spell, filter.query) : 1;
    if (queryScore <= 0) continue;

    const cap = computeCircleSlotCapacity(prog, abilityScore, hasDomainSlot, nativeCircle);
    const alignErr = validateSpellAlignmentRestrictions(build, spell, prog);
    const schoolErr = validateWizardProhibitedSchool(build, spell, prog);

    const ineligibleReasons: string[] = [];
    if (cap.blockedReasonPt) ineligibleReasons.push(cap.blockedReasonPt);
    if (alignErr) ineligibleReasons.push(alignErr);
    if (schoolErr) ineligibleReasons.push(schoolErr);

    const preparedNormals =
      prog.casting === "prepared"
        ? collectPreparedForProgressionCircle(
            build.grimoire?.preparedSpells,
            prog.listId,
            nativeCircle,
            defaultListId,
          )
        : [];
    const preparedNormalCount = preparedNormals.filter((r) => r.spellId === spell.id).length;
    const domPrepared =
      prog.casting === "prepared"
        ? findDomainPreparedForProgressionCircle(
            build.grimoire?.domainPreparedSpells,
            prog.listId,
            nativeCircle,
            defaultListId,
          )
        : null;
    const preparedDomain = domPrepared?.spellId === spell.id;

    let eligibleToPrepareNormal = false;
    let eligibleToPrepareDomain = false;
    let eligibleToLearnSpontaneous = false;

    if (prog.casting === "prepared") {
      const wizardNeedsBook = prog.listId === "wizard" && nativeCircle > 0 && !inSpellbook;
      if (wizardNeedsBook) {
        ineligibleReasons.push("Não inscrita no grimório do Mago (exige inscrição legítima).");
      }
      eligibleToPrepareNormal =
        Boolean(normalHit) &&
        !alignErr &&
        !schoolErr &&
        !wizardNeedsBook &&
        cap.abilityEligible &&
        cap.normalCap > 0 &&
        preparedNormals.length < cap.normalCap;
      if (
        Boolean(normalHit) &&
        !alignErr &&
        !schoolErr &&
        !wizardNeedsBook &&
        cap.normalCap > 0 &&
        preparedNormals.length >= cap.normalCap
      ) {
        ineligibleReasons.push(
          `Sem espaço normal livre no ${nativeCircle}º círculo (${preparedNormals.length}/${cap.normalCap}).`,
        );
      }

      eligibleToPrepareDomain =
        Boolean(domainHit) &&
        hasDomainSlot &&
        !alignErr &&
        !schoolErr &&
        cap.abilityEligible &&
        cap.domainCap > 0 &&
        !domPrepared;
      if (
        Boolean(domainHit) &&
        hasDomainSlot &&
        !alignErr &&
        !schoolErr &&
        cap.domainCap > 0 &&
        Boolean(domPrepared)
      ) {
        ineligibleReasons.push(
          `Espaço de domínio do ${nativeCircle}º círculo já ocupado por "${domPrepared!.spellId}".`,
        );
      }
    } else {
      const alreadyKnown = knownSet.has(spell.id);
      const currentKnown = knownCountByCircle.get(nativeCircle) ?? 0;
      if (hasSpontaneousAmbiguity) {
        ineligibleReasons.push(
          "knownSpells legado ambíguo em multiclasse espontânea — bloqueado para learn.",
        );
      } else if (alreadyKnown) {
        ineligibleReasons.push("Magia já conhecida.");
      } else if (cap.knownCap <= 0) {
        ineligibleReasons.push(`Sem vagas de conhecidas no ${nativeCircle}º círculo.`);
      } else if (currentKnown >= cap.knownCap) {
        ineligibleReasons.push(
          `Limite de magias conhecidas atingido no ${nativeCircle}º círculo (${currentKnown}/${cap.knownCap}).`,
        );
      }
      eligibleToLearnSpontaneous =
        !hasSpontaneousAmbiguity &&
        !alreadyKnown &&
        !alignErr &&
        !schoolErr &&
        cap.abilityEligible &&
        cap.knownCap > 0 &&
        currentKnown < cap.knownCap;
    }

    const isEligibleAny =
      eligibleToPrepareNormal || eligibleToPrepareDomain || eligibleToLearnSpontaneous;
    if (filter.onlyEligible && !isEligibleAny) continue;

    // Elegibilidade metamágica (Estender +1, Persistente +6)
    const evalMeta = (featId: DurationMetamagicFeat) => {
      const reason = validateDurationMetamagic(build.feats, spell.id, featId);
      if (reason) {
        return { eligible: false, adjustedCircle: null, reason };
      }
      const adjustedCircle = nativeCircle + metamagicSlotAdjustment(featId);
      if (adjustedCircle > 9) {
        return {
          eligible: false,
          adjustedCircle,
          reason: `Círculo ajustado (${adjustedCircle}º) excede o 9º círculo.`,
        };
      }
      const adjCap = computeCircleSlotCapacity(prog!, abilityScore, hasDomainSlot, adjustedCircle);
      if (adjCap.totalCap <= 0) {
        return {
          eligible: false,
          adjustedCircle,
          reason:
            adjCap.blockedReasonPt ??
            `Sem espaços disponíveis no ${adjustedCircle}º círculo.`,
        };
      }
      return { eligible: true, adjustedCircle, reason: null };
    };

    const mandatoryBlock = spellMandatoryResourceBlockReason(spell.id);
    const runtimeWarningPt = mandatoryBlock
      ? mandatoryBlock
      : !runtimeExecutable
        ? `Status de catálogo "${catalogSupport}" não possui execução automática em combate (uso como referência/adjudicação manual).`
        : catalogSupport === "reference" || catalogSupport === "partial"
          ? `Catálogo marcado como "${catalogSupport}" (contrato de runtime não promove o selo automaticamente).`
          : null;

    scored.push({
      score: queryScore,
      item: {
        spellId: spell.id,
        namePt: spell.namePt,
        nameEn: spell.nameEn,
        school: spell.school,
        descriptors: [...spell.descriptors],
        nativeCircle,
        listId: prog.listId,
        viaDomain: Boolean(domainHit && (!normalHit || filter.slotKind === "domain")),
        domainId: domainHit?.domainId ?? null,
        inSpellbook,
        alreadyKnown: knownSet.has(spell.id),
        preparedNormalCount,
        preparedDomain,
        eligibleToPrepareNormal,
        eligibleToPrepareDomain,
        eligibleToLearnSpontaneous,
        ineligibleReasons,
        metamagicEligibility: {
          extendSpell: evalMeta("extend-spell"),
          persistentSpell: evalMeta("persistent-spell"),
        },
        support: catalogSupport,
        supportDescription: GRIMOIRE_SUPPORT_DESCRIPTIONS[catalogSupport],
        runtimeExecutable,
        runtimeWarningPt,
        castingTimePt: spell.castingTimePt,
        rangeTextPt: spell.range.textPt,
        durationTextPt: spell.duration.textPt,
        saveTextPt: spell.savingThrow.textPt,
        srTextPt: spell.spellResistance.textPt,
        summaryPt: spell.summaryPt,
      },
    });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.item.nativeCircle - b.item.nativeCircle ||
      a.item.namePt.localeCompare(b.item.namePt, "pt-BR"),
  );

  const start = (filter.page - 1) * filter.pageSize;
  const pageItems = scored.slice(start, start + filter.pageSize).map((r) => r.item);

  return {
    ok: true,
    progression: {
      listId: prog.listId,
      labelPt: prog.labelPt,
      caster: prog.caster,
      casting: prog.casting,
      casterLevel: prog.casterLevel,
      maxUnlockedCircle: prog.maxUnlockedCircle,
      spellAbility: prog.spellAbility,
      spellAbilityScore: abilityScore,
      hasDomainSlots: hasDomainSlot,
      activeDomains,
      usesSpellbook: prog.listId === "wizard",
    },
    items: pageItems,
    total: scored.length,
    page: filter.page,
    pageSize: filter.pageSize,
    rulesVersion: COMPENDIUM_RULES_VERSION,
    ambiguities,
    catalogRuntimeNoticePt:
      "Status do catálogo (automated/partial/manual/reference) não é promovido automaticamente e não garante por si só automação completa no motor de combate; confira runtimeExecutable e runtimeWarningPt.",
  };
}

// =========================================================================
// Simulação pura e determinística de lote de grimório (P0 preview + P1/P2)
// =========================================================================

export interface GrimoireOperationOutcome {
  index: number;
  action: GrimoireMcpOperation["action"];
  ok: boolean;
  labelPt: string;
  listId: string | null;
  slotCircle: number | null;
  slotKind: "normal" | "domain" | "known" | "spellbook" | "anyspell" | null;
  spellId: string;
  removedSpellId?: string;
  storageKey?: string;
  occurrenceIndex?: number;
  entryId?: string;
  quantity?: number;
  metamagic?: {
    featId: DurationMetamagicFeat;
    slotAdjustment: number;
    projectedDurationPt: string;
    dmmTurnCostIfCastWithDmm: number;
  } | null;
  support: SupportLevel;
  runtimeExecutable: boolean;
  executableViaMcp: boolean;
  costCp?: number;
  timeTextPt?: string | null;
  errorCode?: string;
  error?: string;
}

export interface GrimoireCircleDiff {
  listId: string;
  labelPt: string;
  circle: number;
  normalBefore: string[];
  normalAfter: string[];
  normalCap: number;
  domainBefore: string | null;
  domainAfter: string | null;
  domainCap: number;
  knownBefore: string[];
  knownAfter: string[];
  knownCap: number;
  spellbookBefore: string[];
  spellbookAfter: string[];
}

export interface GrimoireAnyspellDiff {
  entryId: string;
  domainSlotCircle: 3 | 6;
  anyspellSpellId: "anyspell" | "anyspell-greater";
  arcaneSpellId: string;
  arcaneSpellNamePt: string;
  arcaneListId: string;
  arcaneCircle: number;
  casterLevel: number;
  expectedDc: number;
  sourceKind: "scroll" | "spellbook";
  sourceLabel: string;
  sourceInstanceId?: string;
  consumesSource: false;
  preparationMinutes: 15;
  hasSomaticComponent: boolean;
  arcaneSpellFailurePercent: number;
  runtimeExecutable: boolean;
  executableViaMcp: boolean;
  requiresGmTimeApproval?: boolean;
  sessionId?: string;
  sessionRevision?: number;
  clockBeforeSeconds?: number;
  clockAfterSeconds?: number;
  partyImpact?: SessionAnyspellPartyImpactPreview;
  dedicatedSessionFlowGuidancePt?: string;
}

export interface GrimoireConsumedResourceSummary {
  operationIndex: number;
  kind: "scroll_inscription";
  spellId: string;
  spellNamePt: string;
  sourceInstanceId: string;
  sourceItemId: string;
  sourceLabelPt: string;
  pagesRequired: number;
  usesBlessedBook: boolean;
  inkCostCp: number;
  studyHours: number;
  spellcraftDc: number;
  take10Total: number;
}

export interface GrimoireSimulationResult {
  valid: boolean;
  executableViaMcp: boolean;
  errors: Array<{ operationIndex: number | null; code: string; message: string }>;
  warnings: string[];
  ambiguities: GrimoireAmbiguity[];
  operations: GrimoireOperationOutcome[];
  circleDiffs: GrimoireCircleDiff[];
  anyspellDiffs: GrimoireAnyspellDiff[];
  consumedResources: GrimoireConsumedResourceSummary[];
  totalCostCp: number;
  estimatedTimeNotes: string[];
  grimoireRevisionBefore: number;
  grimoireRevisionAfter: number;
  finalBuild: CharacterBuild;
}

function resolveUniqueListIdForOp(
  build: CharacterBuild,
  requestedListId: string | undefined,
  requiredCasting?: "prepared" | "spontaneous",
): { ok: true; prog: ActiveCasterProgression } | { ok: false; code: string; message: string } {
  const progs = effectiveCasterProgressions(build);
  const filtered = requiredCasting
    ? progs.filter((p) => p.casting === requiredCasting)
    : progs;

  if (filtered.length === 0) {
    return {
      ok: false,
      code: "NO_COMPATIBLE_PROGRESSION",
      message:
        requiredCasting === "prepared"
          ? "Este personagem não possui lista conjuradora preparada."
          : requiredCasting === "spontaneous"
            ? "Este personagem não possui lista conjuradora espontânea."
            : "Este personagem não possui classes conjuradoras.",
    };
  }

  if (requestedListId) {
    const match = filtered.find((p) => p.listId === requestedListId);
    if (!match) {
      return {
        ok: false,
        code: "INVALID_PROGRESSION",
        message: `Lista conjuradora "${requestedListId}" inválida ou incompatível com esta operação.`,
      };
    }
    return { ok: true, prog: match };
  }

  if (progs.length > 1) {
    return {
      ok: false,
      code: "AMBIGUOUS_PROGRESSION",
      message:
        `Personagem multiclasse (${progs.map((p) => p.listId).join(", ")}): informe listId explicitamente na operação.`,
    };
  }

  return { ok: true, prog: filtered[0]! };
}

function computeCircleDiffs(before: CharacterBuild, after: CharacterBuild): GrimoireCircleDiff[] {
  const beforeView = buildGrimoireView(before);
  const afterView = buildGrimoireView(after);
  const diffs: GrimoireCircleDiff[] = [];

  for (const afterProg of afterView.progressions) {
    const beforeProg = beforeView.progressions.find((p) => p.listId === afterProg.listId);
    for (let circle = 0; circle <= 9; circle += 1) {
      const bc = beforeProg?.circles[circle];
      const ac = afterProg.circles[circle]!;
      const normalBefore = (bc?.normalOccurrences ?? []).map((o) =>
        o.metamagic ? `${o.spellId}[${o.metamagic.kind}]` : o.spellId,
      );
      const normalAfter = ac.normalOccurrences.map((o) =>
        o.metamagic ? `${o.spellId}[${o.metamagic.kind}]` : o.spellId,
      );
      const domainBefore = bc?.domainOccurrence
        ? bc.domainOccurrence.metamagic
          ? `${bc.domainOccurrence.spellId}[${bc.domainOccurrence.metamagic.kind}]`
          : bc.domainOccurrence.spellId
        : null;
      const domainAfter = ac.domainOccurrence
        ? ac.domainOccurrence.metamagic
          ? `${ac.domainOccurrence.spellId}[${ac.domainOccurrence.metamagic.kind}]`
          : ac.domainOccurrence.spellId
        : null;
      const knownBefore = (bc?.knownSpells ?? []).map((k) => k.spellId);
      const knownAfter = ac.knownSpells.map((k) => k.spellId);
      const spellbookBefore = (bc?.spellbookSpells ?? []).map((s) => s.spellId);
      const spellbookAfter = ac.spellbookSpells.map((s) => s.spellId);

      const changed =
        JSON.stringify(normalBefore) !== JSON.stringify(normalAfter) ||
        domainBefore !== domainAfter ||
        JSON.stringify(knownBefore) !== JSON.stringify(knownAfter) ||
        JSON.stringify(spellbookBefore) !== JSON.stringify(spellbookAfter);

      if (changed) {
        diffs.push({
          listId: afterProg.listId,
          labelPt: afterProg.labelPt,
          circle,
          normalBefore,
          normalAfter,
          normalCap: ac.capacity.normalCap,
          domainBefore,
          domainAfter,
          domainCap: ac.capacity.domainCap,
          knownBefore,
          knownAfter,
          knownCap: ac.knownCap,
          spellbookBefore,
          spellbookAfter,
        });
      }
    }
  }
  return diffs;
}

/**
 * Simula deterministicamente um lote de operações de grimório sobre um clone profundo da ficha,
 * reutilizando as funções puras canônicas (`applyGrimoireCommand`, `validateSpentPreparationMutation`).
 * Nunca persiste em banco, nunca muta `initialBuild`, nunca altera RNG/relógio/descanso/combate.
 */
export function simulateCharacterGrimoireChanges(
  initialBuild: CharacterBuild,
  operations: readonly GrimoireMcpOperation[],
  options: {
    contextType: "global" | "gm_hero";
    vitals?: HeroVitals | null;
    nowIso?: string;
    mesaAnyspellSession?:
      | {
          enabled: true;
          sessionId: string;
          sessionRevision: number;
          clockBeforeSeconds: number;
          partyImpact: SessionAnyspellPartyImpactPreview;
        }
      | {
          enabled: false;
          blockedCode?: string;
          blockedReason?: string;
        };
  },
): GrimoireSimulationResult {
  const grimoireRevisionBefore = initialBuild.grimoire?.revision ?? 0;
  const ambiguities = inspectGrimoireAmbiguities(initialBuild);
  const spentPreparedEntryIds = options.vitals?.spentPreparedEntryIds ?? [];
  const activeVitalsAnyspell = options.vitals?.anyspellPreparations ?? {};
  let working: CharacterBuild = structuredClone(initialBuild);

  const errors: Array<{ operationIndex: number | null; code: string; message: string }> = [];
  const warnings: string[] = [];
  const outcomes: GrimoireOperationOutcome[] = [];
  const anyspellDiffs: GrimoireAnyspellDiff[] = [];
  const consumedResources: GrimoireConsumedResourceSummary[] = [];
  const estimatedTimeNotes: string[] = [];
  const totalCostCp = 0;
  let executableViaMcp = true;
  let isMesaAnyspellOnlyExecution = false;

  // Regra A2: `prepare-anyspell` NUNCA pode ser misturado com prepare/unprepare/replace/learn/inscribe,
  // e em `gm_hero` exige operação única isolada (1 ritual de +15 min por proposta).
  const hasAnyspellOp = operations.some((op) => op.action === "prepare-anyspell");
  const hasNonAnyspellOp = operations.some((op) => op.action !== "prepare-anyspell");
  if (
    hasAnyspellOp &&
    (hasNonAnyspellOp || (options.contextType === "gm_hero" && operations.length > 1))
  ) {
    return {
      valid: false,
      executableViaMcp: false,
      errors: [
        {
          operationIndex: null,
          code: "ANYSPELL_MUST_BE_EXCLUSIVE",
          message:
            "prepare-anyspell deve ser enviado como operação única e isolada (sem misturar com preparação, remoção, substituição, aprendizado ou inscrição de outras magias).",
        },
      ],
      warnings: [],
      ambiguities,
      operations: [],
      circleDiffs: [],
      anyspellDiffs: [],
      consumedResources: [],
      totalCostCp: 0,
      estimatedTimeNotes: [],
      grimoireRevisionBefore,
      grimoireRevisionAfter: grimoireRevisionBefore,
      finalBuild: working,
    };
  }

  const isUnidentifiedInstance = (build: CharacterBuild, sourceInstanceId?: string): boolean => {
    if (!sourceInstanceId) return false;
    const instances = build.inventoryInstances
      ? build.inventoryInstances
      : hydrateLegacyInventory(build, build.rulesVersion ?? COMPENDIUM_RULES_VERSION);
    const hit = instances.find((entry) => entry.instanceId === sourceInstanceId);
    return Boolean(hit && hit.identified === false);
  };

  const GENERIC_UNIDENTIFIED_SOURCE_ERR =
    "Fonte escrita indisponível ou ainda não identificada (identifique o item em jogo antes de consultar ou usar).";

  for (let i = 0; i < operations.length; i += 1) {
    const op = operations[i]!;

    if (op.action === "learn") {
      const spellEntry = findCompendiumEntry(op.spellId, "spell") as SpellEntry | null;
      if (!spellEntry) {
        const msg = `Magia desconhecida no compêndio: ${op.spellId}`;
        errors.push({ operationIndex: i, code: "SPELL_NOT_FOUND", message: msg });
        outcomes.push({
          index: i,
          action: "learn",
          ok: false,
          labelPt: op.spellId,
          listId: op.listId ?? null,
          slotCircle: null,
          slotKind: "known",
          spellId: op.spellId,
          support: "reference",
          runtimeExecutable: false,
          executableViaMcp: false,
          errorCode: "SPELL_NOT_FOUND",
          error: msg,
        });
        continue;
      }

      const progs = effectiveCasterProgressions(working);
      const requestedProg = op.listId
        ? progs.find((p) => p.listId === op.listId)
        : progs.length === 1
          ? progs[0]
          : undefined;

      // Bloqueia explicitamente learn gratuito para Mago (exige inscrição legítima em P2!)
      if (requestedProg?.listId === "wizard") {
        const msg =
          "Mago não pode usar learn gratuito via MCP. Aprender novas magias no grimório do Mago exige inscrição legítima a partir de fonte escrita real (pergaminho arcano possuído) com custo de tinta/páginas e teste/Tomar 10 de Identificar Mágica.";
        errors.push({
          operationIndex: i,
          code: "WIZARD_LEARN_REQUIRES_INSCRIPTION",
          message: msg,
        });
        outcomes.push({
          index: i,
          action: "learn",
          ok: false,
          labelPt: `Aprender ${spellEntry.namePt}`,
          listId: "wizard",
          slotCircle: spellEntry.levelsByList.wizard ?? null,
          slotKind: "spellbook",
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: "WIZARD_LEARN_REQUIRES_INSCRIPTION",
          error: msg,
        });
        continue;
      }

      if (requestedProg && requestedProg.casting === "prepared") {
        const msg = `${requestedProg.labelPt} é conjurador preparado com acesso direto à lista; use "prepare" em vez de "learn".`;
        errors.push({ operationIndex: i, code: "PREPARED_CLASS_NO_LEARN", message: msg });
        outcomes.push({
          index: i,
          action: "learn",
          ok: false,
          labelPt: `Aprender ${spellEntry.namePt}`,
          listId: requestedProg.listId,
          slotCircle: null,
          slotKind: "known",
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: "PREPARED_CLASS_NO_LEARN",
          error: msg,
        });
        continue;
      }

      // Bloqueia se houver ambiguidade multiclasse espontânea ou knownSpells corrompido
      const blockingKnownAmb = ambiguities.find(
        (a) =>
          a.code === "AMBIGUOUS_MULTI_SPONTANEOUS_KNOWN" ||
          a.code === "AMBIGUOUS_KNOWN_SPELL_ORIGIN",
      );
      if (blockingKnownAmb) {
        errors.push({
          operationIndex: i,
          code: blockingKnownAmb.code,
          message: blockingKnownAmb.messagePt,
        });
        outcomes.push({
          index: i,
          action: "learn",
          ok: false,
          labelPt: `Aprender ${spellEntry.namePt}`,
          listId: op.listId ?? null,
          slotCircle: null,
          slotKind: "known",
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: blockingKnownAmb.code,
          error: blockingKnownAmb.messagePt,
        });
        continue;
      }

      const progRes = resolveUniqueListIdForOp(working, op.listId, "spontaneous");
      if (!progRes.ok) {
        errors.push({ operationIndex: i, code: progRes.code, message: progRes.message });
        outcomes.push({
          index: i,
          action: "learn",
          ok: false,
          labelPt: `Aprender ${spellEntry.namePt}`,
          listId: op.listId ?? null,
          slotCircle: null,
          slotKind: "known",
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: progRes.code,
          error: progRes.message,
        });
        continue;
      }

      const applied = applyGrimoireCommand(working, {
        action: "learn",
        spellId: spellEntry.id,
        listId: progRes.prog.listId,
      });
      if (!applied.ok) {
        errors.push({
          operationIndex: i,
          code: "LEARN_VALIDATION_FAILED",
          message: applied.error,
        });
        outcomes.push({
          index: i,
          action: "learn",
          ok: false,
          labelPt: `Aprender ${spellEntry.namePt}`,
          listId: progRes.prog.listId,
          slotCircle: spellEntry.levelsByList[progRes.prog.listId] ?? null,
          slotKind: "known",
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: "LEARN_VALIDATION_FAILED",
          error: applied.error,
        });
        continue;
      }

      working = applied.build;
      const circle = spellEntry.levelsByList[progRes.prog.listId] ?? 0;
      const runtimeExec = isSpellRuntimeExecutable(spellEntry.id);
      if (spellEntry.support === "reference" || spellEntry.support === "manual" || !runtimeExec) {
        warnings.push(
          `${spellEntry.namePt} possui suporte "${spellEntry.support}"${runtimeExec ? "" : " (sem execução automática em combate)"}.`,
        );
      }
      outcomes.push({
        index: i,
        action: "learn",
        ok: true,
        labelPt: `Aprender conhecida (${progRes.prog.labelPt} ${circle}º): ${spellEntry.namePt}`,
        listId: progRes.prog.listId,
        slotCircle: circle,
        slotKind: "known",
        spellId: spellEntry.id,
        support: spellEntry.support,
        runtimeExecutable: runtimeExec,
        executableViaMcp: true,
      });
      continue;
    }

    if (op.action === "prepare") {
      const spellEntry = findCompendiumEntry(op.spellId, "spell") as SpellEntry | null;
      if (!spellEntry) {
        const msg = `Magia desconhecida no compêndio: ${op.spellId}`;
        errors.push({ operationIndex: i, code: "SPELL_NOT_FOUND", message: msg });
        outcomes.push({
          index: i,
          action: "prepare",
          ok: false,
          labelPt: op.spellId,
          listId: op.listId ?? null,
          slotCircle: op.slotCircle ?? null,
          slotKind: op.slotKind,
          spellId: op.spellId,
          support: "reference",
          runtimeExecutable: false,
          executableViaMcp: false,
          errorCode: "SPELL_NOT_FOUND",
          error: msg,
        });
        continue;
      }

      const progRes = resolveUniqueListIdForOp(working, op.listId, "prepared");
      if (!progRes.ok) {
        errors.push({ operationIndex: i, code: progRes.code, message: progRes.message });
        outcomes.push({
          index: i,
          action: "prepare",
          ok: false,
          labelPt: `Preparar ${spellEntry.namePt}`,
          listId: op.listId ?? null,
          slotCircle: op.slotCircle ?? null,
          slotKind: op.slotKind,
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: progRes.code,
          error: progRes.message,
        });
        continue;
      }

      const applied = applyGrimoireCommand(
        working,
        {
          action: "prepare",
          spellId: spellEntry.id,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          domainSlot: op.slotKind === "domain",
          quantity: op.quantity,
          ...(op.metamagicFeatId ? { metamagicFeatId: op.metamagicFeatId } : {}),
        },
        { spentPreparedEntryIds, strictExactDomainCircle: true },
      );

      if (!applied.ok) {
        errors.push({
          operationIndex: i,
          code: "PREPARE_VALIDATION_FAILED",
          message: applied.error,
        });
        outcomes.push({
          index: i,
          action: "prepare",
          ok: false,
          labelPt: `Preparar ${spellEntry.namePt}`,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle ?? null,
          slotKind: op.slotKind,
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: "PREPARE_VALIDATION_FAILED",
          error: applied.error,
        });
        continue;
      }

      // Garante que nenhuma entrada gasta foi violada
      const spentErr = validateSpentPreparationMutation(
        working,
        applied.build,
        spentPreparedEntryIds,
      );
      if (spentErr) {
        errors.push({
          operationIndex: i,
          code: "SPENT_SLOT_MUTATION_BLOCKED",
          message: spentErr,
        });
        outcomes.push({
          index: i,
          action: "prepare",
          ok: false,
          labelPt: `Preparar ${spellEntry.namePt}`,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle ?? null,
          slotKind: op.slotKind,
          spellId: spellEntry.id,
          support: spellEntry.support,
          runtimeExecutable: isSpellRuntimeExecutable(spellEntry.id),
          executableViaMcp: false,
          errorCode: "SPENT_SLOT_MUTATION_BLOCKED",
          error: spentErr,
        });
        continue;
      }

      working = applied.build;
      const resolvedCircle =
        op.slotCircle ??
        resolveSpellForProgression(spellEntry, progRes.prog, working, {
          preferDomain: op.slotKind === "domain",
          requireDomain: op.slotKind === "domain",
          forbidDomainOnly: op.slotKind === "normal",
        })?.circle ??
        0;
      const runtimeExec = isSpellRuntimeExecutable(spellEntry.id);
      if (spellEntry.support === "reference" || spellEntry.support === "manual" || !runtimeExec) {
        warnings.push(
          `${spellEntry.namePt} (${resolvedCircle}º) possui suporte "${spellEntry.support}"${runtimeExec ? "" : " (sem automação de efeito em combate)"}.`,
        );
      }
      if (op.metamagicFeatId === "persistent-spell") {
        warnings.push(
          `${spellEntry.namePt} com Magia Persistente ocupa espaço +6 e dura 24h (não é permanente); DMM consome tentativas de Expulsar/Repreender somente na conjuração autorizada, não no preparo.`,
        );
      }
      outcomes.push({
        index: i,
        action: "prepare",
        ok: true,
        labelPt:
          `Preparar ${op.quantity > 1 ? `${op.quantity}× ` : ""}${spellEntry.namePt}` +
          `${op.metamagicFeatId ? ` [${op.metamagicFeatId === "persistent-spell" ? "Persistente +6" : "Estendida +1"}]` : ""}` +
          ` (${progRes.prog.labelPt} ${resolvedCircle}º · ${op.slotKind === "domain" ? "domínio" : "normal"})`,
        listId: progRes.prog.listId,
        slotCircle: resolvedCircle,
        slotKind: op.slotKind,
        spellId: spellEntry.id,
        quantity: op.quantity,
        metamagic: op.metamagicFeatId
          ? {
              featId: op.metamagicFeatId,
              slotAdjustment: metamagicSlotAdjustment(op.metamagicFeatId),
              projectedDurationPt: op.metamagicFeatId === "persistent-spell" ? "24h" : "×2",
              dmmTurnCostIfCastWithDmm: metamagicCost(op.metamagicFeatId),
            }
          : null,
        support: spellEntry.support,
        runtimeExecutable: runtimeExec,
        executableViaMcp: true,
      });
      continue;
    }

    if (op.action === "unprepare" || op.action === "replace") {
      const targetSpellId = op.action === "replace" ? op.removeSpellId : op.spellId;
      const removeEntry = findCompendiumEntry(targetSpellId, "spell") as SpellEntry | null;
      const addEntry =
        op.action === "replace"
          ? (findCompendiumEntry(op.addSpellId, "spell") as SpellEntry | null)
          : null;

      if (!removeEntry || (op.action === "replace" && !addEntry)) {
        const missingId =
          !removeEntry ? targetSpellId : op.action === "replace" ? op.addSpellId : op.spellId;
        const msg = `Magia desconhecida no compêndio: ${missingId}`;
        errors.push({ operationIndex: i, code: "SPELL_NOT_FOUND", message: msg });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt: missingId,
          listId: op.listId ?? null,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          spellId: op.action === "replace" ? op.addSpellId : op.spellId,
          ...(op.action === "replace" ? { removedSpellId: op.removeSpellId } : {}),
          storageKey: op.storageKey,
          occurrenceIndex: op.occurrenceIndex,
          support: "reference",
          runtimeExecutable: false,
          executableViaMcp: false,
          errorCode: "SPELL_NOT_FOUND",
          error: msg,
        });
        continue;
      }

      const progRes = resolveUniqueListIdForOp(working, op.listId, "prepared");
      if (!progRes.ok) {
        errors.push({ operationIndex: i, code: progRes.code, message: progRes.message });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt:
            op.action === "replace"
              ? `Substituir ${removeEntry.namePt} → ${addEntry!.namePt}`
              : `Remover preparo ${removeEntry.namePt}`,
          listId: op.listId ?? null,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          spellId: op.action === "replace" ? addEntry!.id : removeEntry.id,
          ...(op.action === "replace" ? { removedSpellId: removeEntry.id } : {}),
          storageKey: op.storageKey,
          occurrenceIndex: op.occurrenceIndex,
          support: (addEntry ?? removeEntry).support,
          runtimeExecutable: isSpellRuntimeExecutable((addEntry ?? removeEntry).id),
          executableViaMcp: false,
          errorCode: progRes.code,
          error: progRes.message,
        });
        continue;
      }

      // Valida entryId explícito quando fornecido
      const expectedEntryId = canonicalPreparedEntryId(
        progRes.prog.listId,
        op.slotCircle,
        op.slotKind,
        removeEntry.id,
        op.occurrenceIndex,
      );
      if (op.entryId && op.entryId !== expectedEntryId) {
        const msg = `entryId informado ("${op.entryId}") não confere com a ocorrência alvo ("${expectedEntryId}").`;
        errors.push({ operationIndex: i, code: "ENTRY_ID_MISMATCH", message: msg });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt: removeEntry.namePt,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          spellId: op.action === "replace" ? addEntry!.id : removeEntry.id,
          storageKey: op.storageKey,
          occurrenceIndex: op.occurrenceIndex,
          entryId: expectedEntryId,
          support: (addEntry ?? removeEntry).support,
          runtimeExecutable: isSpellRuntimeExecutable((addEntry ?? removeEntry).id),
          executableViaMcp: false,
          errorCode: "ENTRY_ID_MISMATCH",
          error: msg,
        });
        continue;
      }

      // Valida que storageKey pertence à progressão e círculo informados
      const defaultListId = defaultGrimoireListId(working, effectiveCasterProgressions(working));
      const parsedStorage = parseGrimoireCircleKey(op.storageKey, defaultListId);
      if (
        !parsedStorage ||
        parsedStorage.listId !== progRes.prog.listId ||
        parsedStorage.circle !== op.slotCircle
      ) {
        const msg = `storageKey "${op.storageKey}" não corresponde a (${progRes.prog.listId}, ${op.slotCircle}º círculo).`;
        errors.push({ operationIndex: i, code: "STORAGE_KEY_MISMATCH", message: msg });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt: removeEntry.namePt,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          spellId: op.action === "replace" ? addEntry!.id : removeEntry.id,
          storageKey: op.storageKey,
          occurrenceIndex: op.occurrenceIndex,
          entryId: expectedEntryId,
          support: (addEntry ?? removeEntry).support,
          runtimeExecutable: isSpellRuntimeExecutable((addEntry ?? removeEntry).id),
          executableViaMcp: false,
          errorCode: "STORAGE_KEY_MISMATCH",
          error: msg,
        });
        continue;
      }

      // Proteção do espaço de domínio Anyspell (nunca limpar/trocar Anyspell já preparado ou gasto!)
      if (
        (op.slotKind === "domain" || isAnyspellSpellId(removeEntry.id)) &&
        (op.slotCircle === 3 || op.slotCircle === 6)
      ) {
        const spec = anyspellSpecForCircle(op.slotCircle)!;
        const anyspellId = anyspellDomainEntryId(progRes.prog.listId, spec.id);
        const hasActiveAnyspell =
          Boolean(activeVitalsAnyspell[anyspellId]) ||
          Boolean(working.grimoire?.anyspellPreparations?.[anyspellId]);
        const isSpentAnyspell = spentPreparedEntryIds.includes(anyspellId);
        if (hasActiveAnyspell || isSpentAnyspell) {
          const msg =
            "O espaço de domínio reservado a Anyspell já possui preparo arcano ativo ou foi gasto hoje; não é permitido remover ou substituir via MCP (aguarde descanso longo).";
          errors.push({ operationIndex: i, code: "ANYSPELL_SLOT_LOCKED", message: msg });
          outcomes.push({
            index: i,
            action: op.action,
            ok: false,
            labelPt: removeEntry.namePt,
            listId: progRes.prog.listId,
            slotCircle: op.slotCircle,
            slotKind: op.slotKind,
            spellId: op.action === "replace" ? addEntry!.id : removeEntry.id,
            storageKey: op.storageKey,
            occurrenceIndex: op.occurrenceIndex,
            entryId: expectedEntryId,
            support: (addEntry ?? removeEntry).support,
            runtimeExecutable: isSpellRuntimeExecutable((addEntry ?? removeEntry).id),
            executableViaMcp: false,
            errorCode: "ANYSPELL_SLOT_LOCKED",
            error: msg,
          });
          continue;
        }
      }

      const applied =
        op.action === "unprepare"
          ? applyGrimoireCommand(
              working,
              {
                action: "unprepare",
                spellId: removeEntry.id,
                slotCircle: op.slotCircle,
                listId: progRes.prog.listId,
                slotKind: op.slotKind,
                domainSlot: op.slotKind === "domain",
                storageKey: op.storageKey,
                ...(op.slotKind === "normal" ? { occurrenceIndex: op.occurrenceIndex } : {}),
                quantity: 1,
              },
              { spentPreparedEntryIds },
            )
          : applyGrimoireCommand(
              working,
              {
                action: "replace",
                removeSpellId: removeEntry.id,
                addSpellId: addEntry!.id,
                slotCircle: op.slotCircle,
                listId: progRes.prog.listId,
                slotKind: op.slotKind,
                domainSlot: op.slotKind === "domain",
                storageKey: op.storageKey,
                ...(op.slotKind === "normal" ? { occurrenceIndex: op.occurrenceIndex } : {}),
                ...(op.metamagicFeatId ? { metamagicFeatId: op.metamagicFeatId } : {}),
              },
              { spentPreparedEntryIds, strictExactDomainCircle: true },
            );

      if (!applied.ok) {
        const errCode =
          applied.status === 409 && /já foi gasto/i.test(applied.error)
            ? "SPENT_SLOT_MUTATION_BLOCKED"
            : op.action === "replace"
              ? "REPLACE_VALIDATION_FAILED"
              : "UNPREPARE_VALIDATION_FAILED";
        errors.push({
          operationIndex: i,
          code: errCode,
          message: applied.error,
        });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt:
            op.action === "replace"
              ? `Substituir ${removeEntry.namePt} → ${addEntry!.namePt}`
              : `Remover preparo ${removeEntry.namePt}`,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          spellId: op.action === "replace" ? addEntry!.id : removeEntry.id,
          ...(op.action === "replace" ? { removedSpellId: removeEntry.id } : {}),
          storageKey: op.storageKey,
          occurrenceIndex: op.occurrenceIndex,
          entryId: expectedEntryId,
          support: (addEntry ?? removeEntry).support,
          runtimeExecutable: isSpellRuntimeExecutable((addEntry ?? removeEntry).id),
          executableViaMcp: false,
          errorCode: errCode,
          error: applied.error,
        });
        continue;
      }

      // Valida integridade de entradas gastas contra o build ANTERIOR ao comando
      const spentErr = validateSpentPreparationMutation(
        working,
        applied.build,
        spentPreparedEntryIds,
      );
      if (spentErr) {
        errors.push({
          operationIndex: i,
          code: "SPENT_SLOT_MUTATION_BLOCKED",
          message: spentErr,
        });
        outcomes.push({
          index: i,
          action: op.action,
          ok: false,
          labelPt:
            op.action === "replace"
              ? `Substituir ${removeEntry.namePt} → ${addEntry!.namePt}`
              : `Remover preparo ${removeEntry.namePt}`,
          listId: progRes.prog.listId,
          slotCircle: op.slotCircle,
          slotKind: op.slotKind,
          spellId: op.action === "replace" ? addEntry!.id : removeEntry.id,
          ...(op.action === "replace" ? { removedSpellId: removeEntry.id } : {}),
          storageKey: op.storageKey,
          occurrenceIndex: op.occurrenceIndex,
          entryId: expectedEntryId,
          support: (addEntry ?? removeEntry).support,
          runtimeExecutable: isSpellRuntimeExecutable((addEntry ?? removeEntry).id),
          executableViaMcp: false,
          errorCode: "SPENT_SLOT_MUTATION_BLOCKED",
          error: spentErr,
        });
        continue;
      }

      working = applied.build;
      const displayEntry = addEntry ?? removeEntry;
      const runtimeExec = isSpellRuntimeExecutable(displayEntry.id);
      if (
        op.action === "replace" &&
        (displayEntry.support === "reference" || displayEntry.support === "manual" || !runtimeExec)
      ) {
        warnings.push(
          `${displayEntry.namePt} (${op.slotCircle}º) possui suporte "${displayEntry.support}"${runtimeExec ? "" : " (sem automação de efeito em combate)"}.`,
        );
      }

      outcomes.push({
        index: i,
        action: op.action,
        ok: true,
        labelPt:
          op.action === "replace"
            ? `Substituir ${removeEntry.namePt} → ${addEntry!.namePt}` +
              `${op.metamagicFeatId ? ` [${op.metamagicFeatId === "persistent-spell" ? "Persistente +6" : "Estendida +1"}]` : ""}` +
              ` (${progRes.prog.labelPt} ${op.slotCircle}º · ${op.slotKind === "domain" ? "domínio" : `normal #${op.occurrenceIndex}`})`
            : `Remover preparo ${removeEntry.namePt} (${progRes.prog.labelPt} ${op.slotCircle}º · ${op.slotKind === "domain" ? "domínio" : `normal #${op.occurrenceIndex}`})`,
        listId: progRes.prog.listId,
        slotCircle: op.slotCircle,
        slotKind: op.slotKind,
        spellId: displayEntry.id,
        ...(op.action === "replace" ? { removedSpellId: removeEntry.id } : {}),
        storageKey: op.storageKey,
        occurrenceIndex: op.occurrenceIndex,
        entryId: expectedEntryId,
        metamagic:
          op.action === "replace" && op.metamagicFeatId
            ? {
                featId: op.metamagicFeatId,
                slotAdjustment: metamagicSlotAdjustment(op.metamagicFeatId),
                projectedDurationPt: op.metamagicFeatId === "persistent-spell" ? "24h" : "×2",
                dmmTurnCostIfCastWithDmm: metamagicCost(op.metamagicFeatId),
              }
            : null,
        support: displayEntry.support,
        runtimeExecutable: runtimeExec,
        executableViaMcp: true,
      });
      continue;
    }

    if (op.action === "inscribe") {
      // Anti-oráculo de privacidade: checa `identified === false` ANTES de inspecionar magia/tradição
      if (isUnidentifiedInstance(working, op.sourceInstanceId)) {
        executableViaMcp = false;
        errors.push({
          operationIndex: i,
          code: "SCROLL_UNIDENTIFIED",
          message: GENERIC_UNIDENTIFIED_SOURCE_ERR,
        });
        outcomes.push({
          index: i,
          action: "inscribe",
          ok: false,
          labelPt: "Inscrever magia no grimório (fonte indisponível)",
          listId: "wizard",
          slotCircle: null,
          slotKind: "spellbook",
          spellId: op.spellId,
          support: "manual",
          runtimeExecutable: false,
          executableViaMcp: false,
          errorCode: "SCROLL_UNIDENTIFIED",
          error: GENERIC_UNIDENTIFIED_SOURCE_ERR,
        });
        continue;
      }

      const res = inscribeWizardSpellOnBuild(
        working,
        { spellId: op.spellId, sourceInstanceId: op.sourceInstanceId },
        { nowIso: options.nowIso },
      );
      if (!res.ok) {
        executableViaMcp = false;
        const spellMeta = findCompendiumEntry(op.spellId, "spell") as SpellEntry | null;
        if (res.manualRequired && res.assessment) {
          estimatedTimeNotes.push(
            `Inscrição de ${res.assessment.spellNamePt}: ${res.assessment.studyHours}h (${res.assessment.pagesRequired} pág., ${res.assessment.inkCostCp / 100} PO, CD Identificar Mágica ${res.assessment.spellcraftDc} — requer rolagem manual).`,
          );
          warnings.push(res.error);
        }
        errors.push({
          operationIndex: i,
          code: res.code,
          message: res.error,
        });
        outcomes.push({
          index: i,
          action: "inscribe",
          ok: false,
          labelPt: `Inscrever ${spellMeta?.namePt ?? op.spellId} no grimório`,
          listId: "wizard",
          slotCircle: res.assessment?.circle ?? spellMeta?.levelsByList.wizard ?? null,
          slotKind: "spellbook",
          spellId: spellMeta?.id ?? op.spellId,
          support: res.manualRequired ? "manual" : (spellMeta?.support ?? "reference"),
          runtimeExecutable: spellMeta ? isSpellRuntimeExecutable(spellMeta.id) : false,
          executableViaMcp: false,
          ...(res.assessment ? { costCp: res.assessment.inkCostCp, timeTextPt: `${res.assessment.studyHours}h` } : {}),
          errorCode: res.code,
          error: res.error,
        });
        continue;
      }

      // P2 honesto sem relógio de downtime / capacidade real de páginas:
      // prévia puramente informativa — NÃO muta working, NÃO debita PO, NÃO consome pergaminho,
      // NÃO grava spellbook e NÃO emite cotação executável via MCP (global nem gm_hero).
      executableViaMcp = false;
      const spellEntry = findCompendiumEntry(res.assessment.spellId, "spell") as SpellEntry;
      const runtimeExec = isSpellRuntimeExecutable(spellEntry.id);
      estimatedTimeNotes.push(
        `Inscrição de ${res.assessment.spellNamePt} (prévia informativa): exige ${res.assessment.studyHours}h de downtime em relógio confiável, ${res.assessment.pagesRequired} página(s) livres no livro de magias e ${res.assessment.usesBlessedBook ? "0 PO (Grimório Abençoado)" : `${res.assessment.inkCostCp / 100} PO em tinta`} (consumiria pergaminho ${res.assessment.sourceInstanceId}).`,
      );
      warnings.push(
        `Inscrição no grimório (${res.assessment.spellNamePt}) exige 24h de downtime em relógio confiável e controle real de capacidade de páginas do livro de magias (100 pág. padrão / 1.000 pág. Grimório Abençoado), ainda não modelados no servidor. O MCP gera apenas prévia informativa — nenhuma cotação executável, débito de PO, consumo de pergaminho ou gravação no grimório foi aplicada.`,
      );
      if (spellEntry.support === "reference" || spellEntry.support === "manual" || !runtimeExec) {
        warnings.push(
          `${spellEntry.namePt} possui suporte "${spellEntry.support}"${runtimeExec ? "" : " (sem automação de efeito em combate)"}.`,
        );
      }
      consumedResources.push({
        operationIndex: i,
        kind: "scroll_inscription",
        spellId: res.assessment.spellId,
        spellNamePt: res.assessment.spellNamePt,
        sourceInstanceId: res.assessment.sourceInstanceId,
        sourceItemId: res.assessment.sourceItemId,
        sourceLabelPt: res.assessment.sourceLabelPt,
        pagesRequired: res.assessment.pagesRequired,
        usesBlessedBook: res.assessment.usesBlessedBook,
        inkCostCp: res.assessment.inkCostCp,
        studyHours: res.assessment.studyHours,
        spellcraftDc: res.assessment.spellcraftDc,
        take10Total: res.assessment.take10Total,
      });
      outcomes.push({
        index: i,
        action: "inscribe",
        ok: true,
        labelPt:
          `[Prévia manual — sem execução MCP] Inscrever ${res.assessment.spellNamePt} (${res.assessment.circle}º Mago) via ${res.assessment.sourceLabelPt}` +
          ` · estimado ${res.assessment.usesBlessedBook ? "0 PO (Grimório Abençoado)" : `${res.assessment.inkCostCp / 100} PO tinta`} · ` +
          `${res.assessment.pagesRequired} pág. · 24h · Tomar 10 = ${res.assessment.take10Total} (CD ${res.assessment.spellcraftDc})`,
        listId: "wizard",
        slotCircle: res.assessment.circle,
        slotKind: "spellbook",
        spellId: spellEntry.id,
        support: "manual",
        runtimeExecutable: runtimeExec,
        executableViaMcp: false,
        costCp: res.assessment.inkCostCp,
        timeTextPt: `${res.assessment.studyHours}h (requer relógio de downtime e capacidade de páginas)`,
      });
      continue;
    }

    if (op.action === "prepare-anyspell") {
      // Anti-oráculo de privacidade para pergaminhos não identificados (tanto por instanceId quanto por tentativa sem instanceId)
      if (op.sourceKind === "scroll") {
        if (op.sourceInstanceId && isUnidentifiedInstance(working, op.sourceInstanceId)) {
          executableViaMcp = false;
          errors.push({
            operationIndex: i,
            code: "ANYSPELL_SOURCE_UNAVAILABLE",
            message: GENERIC_UNIDENTIFIED_SOURCE_ERR,
          });
          outcomes.push({
            index: i,
            action: "prepare-anyspell",
            ok: false,
            labelPt: `Preparar Anyspell (${op.domainSlotCircle}º domínio): fonte indisponível`,
            listId: op.progressionId ?? "cleric",
            slotCircle: op.domainSlotCircle,
            slotKind: "anyspell",
            spellId: op.spellId,
            support: "manual",
            runtimeExecutable: false,
            executableViaMcp: false,
            errorCode: "ANYSPELL_SOURCE_UNAVAILABLE",
            error: GENERIC_UNIDENTIFIED_SOURCE_ERR,
          });
          continue;
        }
        if (!op.sourceInstanceId) {
          const inspectedSources = inspectCharacterArcaneWrittenSources(working);
          const hasIdentifiedMatchingScroll = inspectedSources.sources.some(
            (s) => s.sourceKind === "scroll" && s.spellId === op.spellId,
          );
          if (!hasIdentifiedMatchingScroll) {
            const uniformMsg =
              "Nenhuma fonte escrita arcana identificada disponível para esta magia no inventário (se houver itens não identificados, identifique-os em jogo antes de usar).";
            executableViaMcp = false;
            errors.push({
              operationIndex: i,
              code: "ANYSPELL_SOURCE_UNAVAILABLE",
              message: uniformMsg,
            });
            outcomes.push({
              index: i,
              action: "prepare-anyspell",
              ok: false,
              labelPt: `Preparar Anyspell (${op.domainSlotCircle}º domínio): fonte indisponível`,
              listId: op.progressionId ?? "cleric",
              slotCircle: op.domainSlotCircle,
              slotKind: "anyspell",
              spellId: op.spellId,
              support: "manual",
              runtimeExecutable: false,
              executableViaMcp: false,
              errorCode: "ANYSPELL_SOURCE_UNAVAILABLE",
              error: uniformMsg,
            });
            continue;
          }
        }
      }

      const mergedExisting: Record<string, AnyspellPreparationMeta> = {
        ...(working.grimoire?.anyspellPreparations ?? {}),
        ...activeVitalsAnyspell,
      };
      const res = prepareAnyspellOnBuild(
        working,
        {
          domainSlotCircle: op.domainSlotCircle,
          spellId: op.spellId,
          progressionId: op.progressionId,
          arcaneListId: op.arcaneListId,
          sourceKind: op.sourceKind,
          sourceInstanceId: op.sourceInstanceId,
        },
        {
          allowGmGrantedSource: false,
          inCombat: false,
          spentPreparedEntryIds,
          existingPreparations: mergedExisting,
          restEpoch: options.vitals?.spellRestEpoch ?? 1,
          nowIso: options.nowIso,
        },
      );

      if (!res.ok) {
        executableViaMcp = false;
        const spellMeta = findCompendiumEntry(op.spellId, "spell") as SpellEntry | null;
        errors.push({
          operationIndex: i,
          code: res.code ? `ANYSPELL_${res.code.toUpperCase().replace(/-/g, "_")}` : "ANYSPELL_VALIDATION_FAILED",
          message: res.error,
        });
        outcomes.push({
          index: i,
          action: "prepare-anyspell",
          ok: false,
          labelPt: `Preparar Anyspell (${op.domainSlotCircle}º domínio): ${spellMeta?.namePt ?? op.spellId}`,
          listId: op.progressionId ?? "cleric",
          slotCircle: op.domainSlotCircle,
          slotKind: "anyspell",
          spellId: spellMeta?.id ?? op.spellId,
          support: spellMeta?.support ?? "reference",
          runtimeExecutable: spellMeta ? isSpellRuntimeExecutable(spellMeta.id) : false,
          executableViaMcp: false,
          errorCode: res.code ?? "ANYSPELL_VALIDATION_FAILED",
          error: res.error,
        });
        continue;
      }

      // A2: Anyspell via MCP só é executável quando `contextType === "gm_hero"`, operação única isolada,
      // feature flag habilitada e sessão Mesa em exploração ativa elegível com dupla aprovação + relógio real (+900s).
      // Em ficha global ou sem sessão elegível, permanece estritamente preview/fluxo dedicado.
      const prep = res.preparation;
      const spellMeta = findCompendiumEntry(prep.arcaneSpellId, "spell") as SpellEntry | null;
      const honestSupport: SupportLevel = prep.requiresManualAdjudication
        ? spellMeta?.support === "reference"
          ? "reference"
          : "manual"
        : (spellMeta?.support ?? "manual");
      const loadoutAsf = resolveLoadout(working).arcaneSpellFailure;
      const isCampaignHero = options.contextType === "gm_hero";
      const mesaSession = options.mesaAnyspellSession;
      const canExecuteOnMesa =
        isCampaignHero &&
        operations.length === 1 &&
        Boolean(mesaSession && mesaSession.enabled);

      if (canExecuteOnMesa && mesaSession && mesaSession.enabled) {
        isMesaAnyspellOnlyExecution = true;
        const clockBeforeMin = Math.round((mesaSession.clockBeforeSeconds / 60) * 100) / 100;
        const clockAfterSeconds = mesaSession.clockBeforeSeconds + ANYSPELL_PREPARATION_SECONDS;
        const clockAfterMin = Math.round((clockAfterSeconds / 60) * 100) / 100;

        if (prep.hasSomaticComponent && loadoutAsf > 0) {
          warnings.push(
            `${prep.arcaneSpellNamePt} via Anyspell possui componente gestual e sofrerá ${loadoutAsf}% de Falha Arcana (ASF) na conjuração com a armadura/escudo atual.`,
          );
        }
        if (prep.requiresManualAdjudication) {
          warnings.push(
            `${prep.arcaneSpellNamePt} preparada via Anyspell requer adjudicação manual do Mestre na conjuração (sem automação de efeito no motor).`,
          );
        }
        warnings.push(
          `Este ritual avança o relógio compartilhado da sessão da Mesa em +15 minutos (+900s: ${clockBeforeMin} min → ${clockAfterMin} min) e aplica passagem de tempo em TODOS os heróis ativos do grupo. Exige aprovação humana da ficha e autorização explícita do Mestre para o avanço do relógio.`,
        );

        estimatedTimeNotes.push(
          `Anyspell na Mesa (${prep.domainSlotCircle}º domínio → ${prep.arcaneSpellNamePt} ${prep.arcaneCircle}º arcano): avança o relógio da sessão em +15 minutos (+900s: ${clockBeforeMin} min → ${clockAfterMin} min), sem consumir a fonte escrita (${prep.sourceLabel}), sem aprender permanentemente e sem conceder descanso.`,
        );

        anyspellDiffs.push({
          entryId: prep.entryId,
          domainSlotCircle: prep.domainSlotCircle,
          anyspellSpellId: prep.anyspellSpellId,
          arcaneSpellId: prep.arcaneSpellId,
          arcaneSpellNamePt: prep.arcaneSpellNamePt,
          arcaneListId: prep.arcaneListId,
          arcaneCircle: prep.arcaneCircle,
          casterLevel: prep.casterLevel,
          expectedDc: res.expectedDc,
          sourceKind: op.sourceKind,
          sourceLabel: prep.sourceLabel,
          ...(prep.sourceInstanceId ? { sourceInstanceId: prep.sourceInstanceId } : {}),
          consumesSource: false,
          preparationMinutes: 15,
          hasSomaticComponent: prep.hasSomaticComponent,
          arcaneSpellFailurePercent: prep.hasSomaticComponent ? loadoutAsf : 0,
          runtimeExecutable: res.executable,
          executableViaMcp: true,
          requiresGmTimeApproval: true,
          sessionId: mesaSession.sessionId,
          sessionRevision: mesaSession.sessionRevision,
          clockBeforeSeconds: mesaSession.clockBeforeSeconds,
          clockAfterSeconds,
          partyImpact: mesaSession.partyImpact,
          dedicatedSessionFlowGuidancePt:
            "Após aprovação da ficha e autorização explícita do Mestre para avançar o relógio da sessão em +15 min (+900s), o comando canônico da Mesa é aplicado atomicamente (sem alterar gm_hero.build nem consumir o pergaminho/grimório).",
        });

        outcomes.push({
          index: i,
          action: "prepare-anyspell",
          ok: true,
          labelPt:
            `Preparar via ${prep.domainSlotCircle === 6 ? "Anyspell Maior" : "Anyspell"} na Mesa (+15 min · ${prep.domainSlotCircle}º domínio): ` +
            `${prep.arcaneSpellNamePt} (${prep.arcaneCircle}º ${prep.arcaneListId}, NC ${prep.casterLevel}, CD ${res.expectedDc} SAB)` +
            ` · fonte ${prep.sourceLabel} (não consumida)`,
          listId: prep.progressionId,
          slotCircle: prep.domainSlotCircle,
          slotKind: "anyspell",
          spellId: prep.arcaneSpellId,
          entryId: prep.entryId,
          support: honestSupport,
          runtimeExecutable: res.executable,
          executableViaMcp: true,
          costCp: 0,
          timeTextPt: "+15 minutos (+900s) no relógio compartilhado da sessão da Mesa",
        });
        continue;
      }

      executableViaMcp = false;
      const blockedByMesaReason =
        isCampaignHero && mesaSession && !mesaSession.enabled && mesaSession.blockedReason
          ? mesaSession.blockedReason
          : null;

      const dedicatedGuidancePt = blockedByMesaReason
        ? blockedByMesaReason
        : isCampaignHero
          ? "Abra a sessão ativa na Mesa (fora de combate) e use o fluxo dedicado Anyspell na ficha para contabilizar os 15 minutos no relógio da exploração."
          : "A ficha global não possui relógio confiável de 15 minutos; use o fluxo dedicado da Arena Local ou a sessão aberta da Mesa em campanha.";

      warnings.push(
        blockedByMesaReason
          ? `Anyspell (${prep.arcaneSpellNamePt}) em prévia somente leitura: ${blockedByMesaReason}`
          : isCampaignHero
            ? `Anyspell (${prep.arcaneSpellNamePt}) em campanha (gm_hero) exige 15 minutos no relógio autorizado da sessão aberta (e habilitação de Anyspell na Mesa via MCP). Use o comando dedicado na sessão da Mesa.`
            : `Anyspell (${prep.arcaneSpellNamePt}) exige 15 minutos de preparo em relógio confiável, ausente na ficha global. O MCP gera apenas prévia informativa — use o fluxo dedicado da Arena Local ou da sessão Mesa.`,
      );

      if (prep.hasSomaticComponent && loadoutAsf > 0) {
        warnings.push(
          `${prep.arcaneSpellNamePt} via Anyspell possui componente gestual e sofrerá ${loadoutAsf}% de Falha Arcana (ASF) na conjuração com a armadura/escudo atual.`,
        );
      }
      if (prep.requiresManualAdjudication) {
        warnings.push(
          `${prep.arcaneSpellNamePt} preparada via Anyspell requer adjudicação manual na conjuração (sem automação de efeito no motor).`,
        );
      }

      estimatedTimeNotes.push(
        `Anyspell (${prep.domainSlotCircle}º domínio → ${prep.arcaneSpellNamePt} ${prep.arcaneCircle}º arcano): 15 minutos de preparo no fluxo dedicado, sem consumir a fonte escrita (${prep.sourceLabel}).`,
      );

      anyspellDiffs.push({
        entryId: prep.entryId,
        domainSlotCircle: prep.domainSlotCircle,
        anyspellSpellId: prep.anyspellSpellId,
        arcaneSpellId: prep.arcaneSpellId,
        arcaneSpellNamePt: prep.arcaneSpellNamePt,
        arcaneListId: prep.arcaneListId,
        arcaneCircle: prep.arcaneCircle,
        casterLevel: prep.casterLevel,
        expectedDc: res.expectedDc,
        sourceKind: op.sourceKind,
        sourceLabel: prep.sourceLabel,
        ...(prep.sourceInstanceId ? { sourceInstanceId: prep.sourceInstanceId } : {}),
        consumesSource: false,
        preparationMinutes: 15,
        hasSomaticComponent: prep.hasSomaticComponent,
        arcaneSpellFailurePercent: prep.hasSomaticComponent ? loadoutAsf : 0,
        runtimeExecutable: res.executable,
        executableViaMcp: false,
        dedicatedSessionFlowGuidancePt: dedicatedGuidancePt,
      });

      outcomes.push({
        index: i,
        action: "prepare-anyspell",
        ok: true,
        labelPt:
          `[Fluxo dedicado 15 min — sem execução MCP] Preparar via ${prep.domainSlotCircle === 6 ? "Anyspell Maior" : "Anyspell"} (${prep.domainSlotCircle}º domínio): ` +
          `${prep.arcaneSpellNamePt} (${prep.arcaneCircle}º ${prep.arcaneListId}, NC ${prep.casterLevel}, CD ${res.expectedDc} SAB)` +
          ` · fonte ${prep.sourceLabel} (não consumida)`,
        listId: prep.progressionId,
        slotCircle: prep.domainSlotCircle,
        slotKind: "anyspell",
        spellId: prep.arcaneSpellId,
        entryId: prep.entryId,
        support: honestSupport,
        runtimeExecutable: res.executable,
        executableViaMcp: false,
        costCp: 0,
        timeTextPt: "15 minutos (fluxo dedicado na Mesa / Arena Local)",
      });
    }
  }

  // Validação global final: nenhum encadeamento de comandos no lote pode violar entradas gastas!
  if (errors.length === 0 && spentPreparedEntryIds.length > 0) {
    const batchSpentErr = validateSpentPreparationMutation(
      initialBuild,
      working,
      spentPreparedEntryIds,
    );
    if (batchSpentErr) {
      errors.push({
        operationIndex: null,
        code: "SPENT_SLOT_MUTATION_BLOCKED",
        message: batchSpentErr,
      });
    }
  }

  // Revisão única final por lote (+1 sobre a revisão inicial somente quando há mutação executável no build.grimoire).
  // Em Anyspell na Mesa (A2), a gravação ocorre em `gm_hero.vitals.anyspellPreparations` + `gm_session.revision`,
  // mantendo `gm_hero.build` e `grimoire.revision` intactos!
  const valid = errors.length === 0;
  if (!valid) executableViaMcp = false;

  const circleDiffs = computeCircleDiffs(initialBuild, working);
  const grimoireRevisionAfter =
    valid && executableViaMcp && !isMesaAnyspellOnlyExecution
      ? grimoireRevisionBefore + 1
      : grimoireRevisionBefore;
  if (working.grimoire && valid && executableViaMcp && !isMesaAnyspellOnlyExecution) {
    working = {
      ...working,
      grimoire: {
        ...working.grimoire,
        revision: grimoireRevisionAfter,
      },
    };
  }

  return {
    valid,
    executableViaMcp,
    errors,
    warnings: Array.from(new Set(warnings)),
    ambiguities,
    operations: outcomes,
    circleDiffs,
    anyspellDiffs,
    consumedResources,
    totalCostCp,
    estimatedTimeNotes,
    grimoireRevisionBefore,
    grimoireRevisionAfter,
    finalBuild: working,
  };
}
