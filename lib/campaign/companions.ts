import {
  cloneCompanionEquipmentState,
  validateCompanionInventoryIsolation,
  type CompanionEquipmentState,
} from "@/lib/rules/companion-equipment";
import {
  ANIMAL_COMPANION_TRICKS,
  computeAnimalCompanionSheet,
  extractCompanionVitals,
  getAnimalCompanionSpecies,
  isCompanionOfficiallyDead,
  reconcileCompanionVitalsForMaxHp,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
  type AnimalCompanionTrickId,
  type CompanionKind,
  type CompanionLifecycleStatus,
  type CompanionVitals,
} from "@/lib/rules/companions";
import { hasCondition } from "@/lib/rules/conditions";
import type {
  AbilityScores,
  CharacterBuild,
  CombatState,
  Combatant,
  Condition,
} from "@/lib/rules/types";
import type { CampaignSaveV1 } from "./types";
import {parseStoryCompanionPoisonWard,type StoryCompanionRecord} from "./companion-poison-ward";

export const STORY_COMPANION_PREFIX = "story_comp_" as const;
const SANDBOX_COMPANION_PREFIX = "sbx_comp_" as const;
const VALID_TOKEN_RE = /^[a-zA-Z0-9_:-]{1,128}$/;

const VALID_KINDS: ReadonlySet<CompanionKind> = new Set([
  "animal-companion",
]);

const VALID_STATUSES: ReadonlySet<CompanionLifecycleStatus> = new Set([
  "active",
  "dead",
  "dismissed",
  "bonding",
]);

const VALID_TRICKS: ReadonlySet<string> = new Set(
  ANIMAL_COMPANION_TRICKS.map((t) => t.id),
);

/**
 * Condições transitórias puramente posicionais de combate que não persistem entre encontros.
 * Todas as condições vitais/debilitantes reais (incluindo `dead`, `unconscious`, `stable`,
 * `disabled`, `blinded`, `fatigued`, `poisoned`, `shaken`, `paralyzed`, etc.) são preservadas.
 */
const TRANSIENT_COMBAT_ONLY_CONDITIONS: ReadonlySet<Condition> = new Set([
  "flat-footed",
  "prone",
  "grappled",
  "pinned",
  "charging",
  "total-defense",
  "withdrawing",
  "raging",
  "engulfed",
]);

const ALLOWED_STORED_COMPANION_CONDITIONS: ReadonlySet<Condition> = new Set([
  "dead",
  "dying",
  "stable",
  "disabled",
  "staggered",
  "unconscious",
  "helpless",
  "sleeping",
  "blinded",
  "dazed",
  "stunned",
  "rebuked",
  "paralyzed",
  "petrified",
  "shaken",
  "frightened",
  "panicked",
  "fatigued",
  "exhausted",
  "entangled",
]);

const RECOVERABLE_REST_CONDITIONS: ReadonlySet<Condition> = new Set([
  "fatigued",
  "shaken",
  "frightened",
  "panicked",
  "dazed",
  "stunned",
  "rebuked",
  "entangled",
  "sleeping",
]);

export interface StoryAuthorizedCompanionSource {
  sourceCharacterId: string;
  speciesLabelPt?: string;
  companion: AnimalCompanionRecord;
}

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

/**
 * Hash determinístico 64-bit (dois FNV-1a de 32 bits) sem dependências de Node,
 * produzindo 16 caracteres hexadecimais estáveis para identidade do companion no save.
 */
function deterministicHexHash16(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + ((i + 1) * 31);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")
  );
}

/**
 * Gera um ID isolado, determinístico e compatível com `token` (`^[a-zA-Z0-9_:-]{1,128}$`)
 * para o snapshot do companheiro dentro de um save/aventura do Modo História.
 */
export function storyCompanionSnapshotId(
  ownerHeroId: string,
  sourceCompanionId: string,
): string {
  return `${STORY_COMPANION_PREFIX}${deterministicHexHash16(`${ownerHeroId}:${sourceCompanionId}`)}`;
}

export function isStoryCompanionId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(STORY_COMPANION_PREFIX);
}

/**
 * Extrai o ID original da ficha global `character` a partir do ID de cópia local da História.
 */
export function sourceCharacterIdFromStoryHeroId(heroId: string): string | null {
  if (!heroId.startsWith("valdoria-copy-")) return null;
  const raw = heroId.slice("valdoria-copy-".length).trim();
  return raw.length > 0 ? raw : null;
}

/** Retém apenas o override mecânico já autorizado; nunca IDs, notas ou referências privadas. */
export function storyMechanicalLegacyAudit(
  audit: AnimalCompanionRecord["legacyAudit"],
): AnimalCompanionRecord["legacyAudit"] {
  if (!audit?.authorizedByUserId || !Number.isFinite(audit.historicalMaxHp) || (audit.historicalMaxHp ?? 0) < 1) return undefined;
  return {
    authorizedByUserId: "verified-story-snapshot",
    authorizedAt: audit.authorizedAt,
    historicalMaxHp: Math.floor(audit.historicalMaxHp!),
    pendingReviewNotesPt: [],
  };
}

export function sanitizeStoryCompanionProjection(record: StoryCompanionRecord): AnimalCompanionRecord {
  const { notes: _notes, campaignId: _campaignId, allowedGearNotes: _gear, storyPoisonWard: _ward, legacyAudit, ...safe } = record;
  void _notes; void _campaignId; void _gear; void _ward;
  const audit = storyMechanicalLegacyAudit(legacyAudit);
  return { ...structuredClone(safe), ...(audit ? { legacyAudit: audit } : {}) };
}

/**
 * Cria um snapshot isolado de companheiro animal para uma aventura do Modo História:
 * - Aceita apenas `ownerContext === "character"` ativo e vivo.
 * - Valida elegibilidade mecânica via `computeAnimalCompanionSheet`.
 * - Remove `campaignId` e `notes` (nunca carrega dados de campanha GM).
 * - Vincula `ownerEntityId` ao ID do herói na aventura (nunca à ficha global).
 */
export function createStoryCompanionSnapshot(input: {
  sourceCompanion: AnimalCompanionRecord;
  ownerHero: CharacterBuild;
  ownerUserId: string;
  timestamp?: string;
}): AnimalCompanionRecord | null {
  const { sourceCompanion, ownerHero, ownerUserId } = input;
  if (sourceCompanion.ownerContext !== "character" || sourceCompanion.kind !== "animal-companion" ||
      sourceCompanion.ownerUserId !== ownerUserId || (ownerHero.ownerId && ownerHero.ownerId !== ownerUserId)) return null;
  if (sourceCompanion.status !== "active") return null;
  if (isCompanionOfficiallyDead(sourceCompanion.vitals)) return null;

  let sheet: ReturnType<typeof computeAnimalCompanionSheet>;
  try {
    sheet = computeAnimalCompanionSheet(ownerHero, sourceCompanion);
  } catch {
    return null;
  }

  const ts = nowIso(input.timestamp);
  const sourceVitals = parseCompanionVitals(sourceCompanion.vitals, sheet.maxHp, true);
  if (!sourceVitals || isCompanionOfficiallyDead(sourceVitals)) return null;
  const audit = storyMechanicalLegacyAudit(sourceCompanion.legacyAudit);
  return {
    id: storyCompanionSnapshotId(ownerHero.id, sourceCompanion.id),
    ownerContext: "character",
    ownerEntityId: ownerHero.id,
    ownerUserId,
    kind: sourceCompanion.kind,
    name: sourceCompanion.name.trim() || sheet.species.labelPt,
    speciesId: sourceCompanion.speciesId,
    miniId: sourceCompanion.miniId || sheet.species.companionMiniId,
    status: "active",
    knownTricks: [...sourceCompanion.knownTricks],
    bonusTricks: [...sourceCompanion.bonusTricks],
    feats: [...sourceCompanion.feats],
    skillRanks: { ...sourceCompanion.skillRanks },
    ...(sourceCompanion.bardingArmorId !== undefined
      ? { bardingArmorId: sourceCompanion.bardingArmorId }
      : {}),
    ...(sourceCompanion.equipment
      ? {
          equipment: (() => {
            const snapId = storyCompanionSnapshotId(ownerHero.id, sourceCompanion.id);
            const cloned = cloneCompanionEquipmentState(sourceCompanion.equipment);
            cloned.instances = cloned.instances.map((inst) => ({
              ...inst,
              companionId: snapId,
              ownerContext: "character",
            }));
            cloned.ledger = [];
            cloned.processedIdempotencyKeys = [];
            return cloned;
          })(),
        }
      : {}),
    ...(audit ? { legacyAudit: audit } : {}),
    // Esta é uma cópia persistente de História, não uma nova Arena com PV cheios:
    // reconcilia delta de progressão (ex.: Vínculo Natural 39/39 → 52/52 ou 30/39 → 43/52)
    // preservando integralmente o dano real (39/52 permanece 39/52).
    vitals: reconcileCompanionVitalsForMaxHp(sourceVitals, sheet.maxHp, ts).vitals,
    revision: 1,
    createdAt: ts,
    updatedAt: ts,
  };
}

function sanitizeAbilityDamage(
  raw: unknown,
): Partial<AbilityScores> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Partial<AbilityScores> = {};
  for (const key of ["str", "dex", "con", "int", "wis", "cha"] as const) {
    const val = src[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      out[key] = Math.floor(val);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseCompanionVitals(
  raw: unknown,
  fallbackMaxHp: number,
  strict: boolean,
): CompanionVitals | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return strict
      ? null
      : {
          currentHp: fallbackMaxHp,
          maxHp: fallbackMaxHp,
          nonlethalDamage: 0,
          conditions: [],
          updatedAt: nowIso(),
        };
  }
  const v = raw as Partial<CompanionVitals>;
  if (
    typeof v.currentHp !== "number" ||
    !Number.isFinite(v.currentHp) ||
    typeof v.maxHp !== "number" ||
    !Number.isFinite(v.maxHp) ||
    v.maxHp < 1
  ) {
    return null;
  }
  const maxHp = Math.max(1, Math.floor(v.maxHp));
  const currentHp = Math.min(maxHp, Math.floor(v.currentHp));
  const nonlethalDamage =
    typeof v.nonlethalDamage === "number" && Number.isFinite(v.nonlethalDamage)
      ? Math.max(0, Math.floor(v.nonlethalDamage))
      : 0;
  const conditions = Array.isArray(v.conditions)
    ? [
        ...new Set(
          v.conditions.filter(
            (c): c is Condition =>
              typeof c === "string" &&
              ALLOWED_STORED_COMPANION_CONDITIONS.has(c as Condition),
          ),
        ),
      ]
    : [];
  const abilityDamage = sanitizeAbilityDamage(v.abilityDamage);
  const isDead = currentHp <= -10 || conditions.includes("dead") || Boolean(v.deathRecordedAt);
  if (isDead && !conditions.includes("dead")) {
    conditions.push("dead");
  }
  return {
    currentHp,
    maxHp,
    nonlethalDamage,
    conditions,
    ...(abilityDamage ? { abilityDamage } : {}),
    ...(isDead
      ? {
          deathRecordedAt:
            typeof v.deathRecordedAt === "string" ? v.deathRecordedAt : nowIso(),
        }
      : {}),
    ...(typeof v.bondingHoursRemaining === "number" &&
    Number.isFinite(v.bondingHoursRemaining) &&
    v.bondingHoursRemaining >= 0
      ? { bondingHoursRemaining: Math.floor(v.bondingHoursRemaining) }
      : {}),
    updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : nowIso(),
  };
}

/**
 * Valida e sanitiza uma lista de snapshots de companheiros do Modo História.
 * - `strict: false` (Solo local): descarta entradas corrompidas ou ilegíveis sem quebrar o save.
 * - `strict: true` (Co-op online): retorna `null` se qualquer entrada violar o contrato ou ownership.
 */
export function parseStoryCompanions(
  raw: unknown,
  allowedHeroes: readonly CharacterBuild[],
  options?: { strict?: boolean; requireOwnerUserMatch?: boolean },
): StoryCompanionRecord[] | null | undefined {
  const strict = Boolean(options?.strict);
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) return strict ? null : undefined;

  const heroById = new Map(allowedHeroes.map((h) => [h.id, h]));
  const seenIds = new Set<string>();
  /** Espelha o índice parcial SQL `WHERE status IN ('active', 'bonding')`: múltiplos mortos/dispensados são preservados no histórico. */
  const seenActiveOrBondingOwnerKind = new Set<string>();
  const output: StoryCompanionRecord[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      if (strict) return null;
      continue;
    }
    const rec = item as Partial<StoryCompanionRecord>;
    if (
      typeof rec.id !== "string" ||
      !VALID_TOKEN_RE.test(rec.id) ||
      rec.id.startsWith(SANDBOX_COMPANION_PREFIX) ||
      rec.ownerContext !== "character" ||
      typeof rec.ownerEntityId !== "string" ||
      typeof rec.ownerUserId !== "string" ||
      !rec.ownerUserId.trim() ||
      typeof rec.name !== "string" ||
      !rec.name.trim() ||
      typeof rec.speciesId !== "string" ||
      !getAnimalCompanionSpecies(rec.speciesId) ||
      typeof rec.miniId !== "string" ||
      !rec.miniId.trim() ||
      !VALID_KINDS.has(rec.kind as CompanionKind) ||
      !VALID_STATUSES.has(rec.status as CompanionLifecycleStatus)
    ) {
      if (strict) return null;
      continue;
    }
    if (strict && (rec.campaignId !== undefined || rec.notes !== undefined)) {
      return null;
    }
    const ownerHero = heroById.get(rec.ownerEntityId);
    if (!ownerHero) {
      if (strict) return null;
      continue;
    }
    if (options?.requireOwnerUserMatch && ownerHero.ownerId !== rec.ownerUserId) {
      if (strict) return null;
      continue;
    }
    const pairKey = `${rec.ownerEntityId}:${rec.kind}`;
    if (seenIds.has(rec.id)) {
      if (strict) return null;
      continue;
    }

    const knownTricks = Array.isArray(rec.knownTricks)
      ? [
          ...new Set(
            rec.knownTricks.filter(
              (t): t is AnimalCompanionTrickId =>
                typeof t === "string" && VALID_TRICKS.has(t),
            ),
          ),
        ]
      : [];
    const bonusTricks = Array.isArray(rec.bonusTricks)
      ? [
          ...new Set(
            rec.bonusTricks.filter(
              (t): t is AnimalCompanionTrickId =>
                typeof t === "string" && VALID_TRICKS.has(t),
            ),
          ),
        ]
      : [];
    const feats = Array.isArray(rec.feats)
      ? rec.feats.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
      : [];
    const skillRanks: Record<string, number> = {};
    if (rec.skillRanks && typeof rec.skillRanks === "object" && !Array.isArray(rec.skillRanks)) {
      for (const [skillId, rank] of Object.entries(rec.skillRanks)) {
        if (typeof rank === "number" && Number.isFinite(rank) && rank >= 0) {
          skillRanks[skillId] = Math.floor(rank);
        }
      }
    }

    let parsedEquipment: CompanionEquipmentState | undefined;
    if (rec.equipment !== undefined) {
      if (!rec.equipment || typeof rec.equipment !== "object" || Array.isArray(rec.equipment)) {
        if (strict) return null;
      } else {
        const clonedEq = cloneCompanionEquipmentState(rec.equipment as CompanionEquipmentState);
        const iso = validateCompanionInventoryIsolation({
          companionId: rec.id,
          state: clonedEq,
          allowSandboxIds: false,
        });
        if (!iso.ok) {
          if (strict) return null;
        } else {
          parsedEquipment = clonedEq;
        }
      }
    }

    const candidateForSheet = {
      speciesId: rec.speciesId,
      knownTricks,
      bonusTricks,
      feats,
      skillRanks,
      ...(rec.bardingArmorId !== undefined ? { bardingArmorId: rec.bardingArmorId } : {}),
      ...(parsedEquipment ? { equipment: parsedEquipment } : {}),
      ...(storyMechanicalLegacyAudit(rec.legacyAudit) ? { legacyAudit: storyMechanicalLegacyAudit(rec.legacyAudit) } : {}),
    };

    let maxHpFromSheet = 1;
    try {
      maxHpFromSheet = computeAnimalCompanionSheet(ownerHero, candidateForSheet).maxHp;
    } catch {
      if (strict) return null;
      continue;
    }

    const vitals = parseCompanionVitals(rec.vitals, maxHpFromSheet, strict);
    if (!vitals) {
      if (strict) return null;
      continue;
    }

    const status: CompanionLifecycleStatus =
      rec.status === "dead" || isCompanionOfficiallyDead(vitals)
        ? "dead"
        : rec.status!;
    if (status === "dead" && !vitals.conditions.includes("dead")) {
      vitals.conditions.push("dead");
    }
    if (status === "dead" && !vitals.deathRecordedAt) {
      vitals.deathRecordedAt = vitals.updatedAt;
    }

    const isLiveOrBonding = status === "active" || status === "bonding";
    if (isLiveOrBonding && seenActiveOrBondingOwnerKind.has(pairKey)) {
      if (strict) return null;
      continue;
    }

    seenIds.add(rec.id);
    if (isLiveOrBonding) {
      seenActiveOrBondingOwnerKind.add(pairKey);
    }
    const storyPoisonWard=parseStoryCompanionPoisonWard({...rec,status,vitals} as StoryCompanionRecord,allowedHeroes);
    output.push({
      id: rec.id,
      ownerContext: "character",
      ownerEntityId: rec.ownerEntityId,
      ownerUserId: rec.ownerUserId,
      kind: rec.kind!,
      name: rec.name.trim(),
      speciesId: rec.speciesId,
      miniId: rec.miniId.trim(),
      status,
      knownTricks,
      bonusTricks,
      feats,
      skillRanks,
      ...(rec.bardingArmorId !== undefined ? { bardingArmorId: rec.bardingArmorId } : {}),
      ...(parsedEquipment ? { equipment: parsedEquipment } : {}),
      ...(storyMechanicalLegacyAudit(rec.legacyAudit) ? { legacyAudit: storyMechanicalLegacyAudit(rec.legacyAudit) } : {}),
      vitals,
      ...(storyPoisonWard?{storyPoisonWard}:{}),
      revision:
        typeof rec.revision === "number" && Number.isFinite(rec.revision) && rec.revision >= 1
          ? Math.floor(rec.revision)
          : 1,
      createdAt: typeof rec.createdAt === "string" ? rec.createdAt : nowIso(),
      updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : nowIso(),
    });
  }

  return output.length > 0 ? output : strict ? [] : undefined;
}

export function parseCompanionSources(
  raw: unknown,
  allowedHeroIds: ReadonlySet<string>,
  strict = false,
): Record<string, string> | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return strict ? null : undefined;
  const output: Record<string, string> = {};
  for (const [heroId, sourceId] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof sourceId !== "string" || !sourceId.trim() || sourceId.length > 160) {
      if (strict) return null;
      continue;
    }
    if (!allowedHeroIds.has(heroId)) {
      if (strict) return null;
      continue;
    }
    output[heroId] = sourceId;
  }
  return Object.keys(output).length > 0 ? output : strict ? {} : undefined;
}

/**
 * Filtra os companheiros ativos e vivos pertencentes aos heróis em `party`,
 * garantindo deduplicação por ID e por par `(dono, tipo)`.
 */
export function getActiveStoryCompanionsForParty(
  companions: readonly AnimalCompanionRecord[] | undefined,
  party: readonly CharacterBuild[],
): AnimalCompanionRecord[] {
  if (!companions || companions.length === 0) return [];
  const partyIds = new Set(party.map((h) => h.id));
  const seenIds = new Set<string>();
  const seenOwnerKind = new Set<string>();
  const active: AnimalCompanionRecord[] = [];

  for (const comp of companions) {
    if (comp.ownerContext !== "character") continue;
    if (comp.status !== "active" || isCompanionOfficiallyDead(comp.vitals)) continue;
    if (!partyIds.has(comp.ownerEntityId)) continue;
    const pairKey = `${comp.ownerEntityId}:${comp.kind}`;
    if (seenIds.has(comp.id) || seenOwnerKind.has(pairKey)) continue;
    seenIds.add(comp.id);
    seenOwnerKind.add(pairKey);
    active.push(comp);
  }
  return active;
}

/**
 * Sincroniza PV, condições persistentes, morte e eventual subida de nível do dono
 * a partir do combate encerrado para os snapshots isolados do save.
 * Nunca altera fichas globais e nunca ressuscita companheiros mortos.
 */
/** Ephemeral evidence of actual Story combat output. Not serialized, never
 * copied into a DTO or global record; a server settlement must still verify
 * the prior receipt against its committed event and ledger. */
const storyWardCombatObservations=new WeakMap<AnimalCompanionRecord,{unit:Combatant;status:CombatState["status"]}>();
export function storyWardCombatObservation(record:AnimalCompanionRecord) {
  return storyWardCombatObservations.get(record);
}
function observeStoryWardCombat(prior:StoryCompanionRecord,next:AnimalCompanionRecord,unit:Combatant,combat:CombatState):AnimalCompanionRecord {
  if(prior.storyPoisonWard)storyWardCombatObservations.set(next,{unit:structuredClone(unit),status:combat.status});
  return next;
}

export function syncStoryCompanionsFromCombat(
  companions: readonly AnimalCompanionRecord[] | undefined,
  party: readonly CharacterBuild[],
  combat: CombatState,
  timestamp?: string,
): AnimalCompanionRecord[] | undefined {
  if (!companions || companions.length === 0) return companions ? [...companions] : undefined;
  const ts = nowIso(timestamp);
  const heroById = new Map(party.map((h) => [h.id, h]));
  const combatantByCompanionId = new Map(
    combat.combatants
      .filter((c) => c.team === "party" && Boolean(c.companionMeta))
      .map((c) => [c.companionMeta!.companionId, c]),
  );

  return companions.map((prev) => {
    const unit = combatantByCompanionId.get(prev.id);
    if (!unit) {
      // Companheiro não participou deste combate (ex.: reserva em co-op ou já morto antes).
      return structuredClone(prev);
    }
    if (prev.status === "dead" || isCompanionOfficiallyDead(prev.vitals)) {
      return structuredClone(prev);
    }

    const extracted = extractCompanionVitals(unit, ts, prev.vitals);
    if (extracted.deathRecordedAt || unit.hp <= -10 || hasCondition(unit, "dead")) {
      // A permanent casualty cannot carry a dormant protection into a
      // resurrection or replacement. Preserve the real terminal observation
      // for the private settlement verifier, not the old receipt.
      const {storyPoisonWard: _expiredWard, ...withoutWard} = prev as StoryCompanionRecord;
      void _expiredWard;
      return observeStoryWardCombat(prev,recordAnimalCompanionDeath({ ...withoutWard, vitals: extracted }, ts),unit,combat);
    }

    // Remove condições meramente posicionais de combate e estabiliza quem terminou a luta sangrando.
    const persistentConditions = extracted.conditions.filter(
      (cond) =>
        !TRANSIENT_COMBAT_ONLY_CONDITIONS.has(cond) &&
        ALLOWED_STORED_COMPANION_CONDITIONS.has(cond),
    );
    if (extracted.currentHp < 0) {
      const filtered = persistentConditions.filter((c) => c !== "dying");
      if (!filtered.includes("stable")) filtered.push("stable");
      if (!filtered.includes("unconscious")) filtered.push("unconscious");
      extracted.conditions = filtered;
    } else {
      extracted.conditions = persistentConditions;
    }

    let nextVitals: CompanionVitals = {
      ...extracted,
      updatedAt: ts,
    };

    // Se o dono subiu de nível ou alterou progressão (ex.: Vínculo Natural), reconcilia o novo teto preservando dano real.
    const updatedOwner = heroById.get(prev.ownerEntityId);
    if (updatedOwner) {
      try {
        const sheet = computeAnimalCompanionSheet(updatedOwner, prev);
        const reconciled = reconcileCompanionVitalsForMaxHp(nextVitals, sheet.maxHp, ts);
        if (reconciled.changed) {
          nextVitals = reconciled.vitals;
        }
      } catch {
        // Mantém vitais extraídos caso o cálculo falhe.
      }
    }

    return observeStoryWardCombat(prev,{
      ...structuredClone(prev),
      vitals: nextVitals,
      revision: prev.revision + 1,
      updatedAt: ts,
    },unit,combat);
  });
}

/**
 * Aplica descanso D&D 3.5 aos companheiros vivos do save (entre capítulos ou em descanso explícito).
 * Companheiros mortos/dispensados NUNCA são curados ou ressuscitados.
 */
export function restStoryCompanions(
  companions: readonly AnimalCompanionRecord[] | undefined,
  party: readonly CharacterBuild[],
  options: { mode: "long-rest" | "natural-8h" } = { mode: "long-rest" },
  timestamp?: string,
): AnimalCompanionRecord[] | undefined {
  if (!companions || companions.length === 0) return companions ? [...companions] : undefined;
  const ts = nowIso(timestamp);
  const heroById = new Map(party.map((h) => [h.id, h]));

  return companions.map((prev) => {
    if (prev.status !== "active" || isCompanionOfficiallyDead(prev.vitals)) {
      return structuredClone(prev);
    }

    const owner = heroById.get(prev.ownerEntityId);
    let maxHp = prev.vitals.maxHp;
    let totalHd = 1;
    if (owner) {
      try {
        const sheet = computeAnimalCompanionSheet(owner, prev);
        maxHp = sheet.maxHp;
        totalHd = sheet.totalHd;
      } catch {
        // Mantém maxHp persistido se dono não estiver no party atual (ex.: reserva em co-op)
      }
    }

    const healedHp =
      options.mode === "long-rest"
        ? maxHp
        : Math.min(maxHp, prev.vitals.currentHp + Math.max(1, totalHd));

    let nextAbilityDamage: Partial<AbilityScores> | undefined;
    if (prev.vitals.abilityDamage) {
      const remaining: Partial<AbilityScores> = {};
      for (const [ab, val] of Object.entries(prev.vitals.abilityDamage)) {
        const nextVal = Math.max(0, (val ?? 0) - 1);
        if (nextVal > 0) remaining[ab as keyof AbilityScores] = nextVal;
      }
      if (Object.keys(remaining).length > 0) nextAbilityDamage = remaining;
    }

    const wasExhausted = prev.vitals.conditions.includes("exhausted");
    const nextConditions = prev.vitals.conditions.filter((cond) => {
      if (wasExhausted && (cond === "exhausted" || cond === "fatigued")) return false;
      if (cond === "dead") return true;
      if (
        healedHp > 0 &&
        (cond === "dying" || cond === "stable" || cond === "disabled" || cond === "unconscious")
      ) {
        return false;
      }
      if (options.mode === "long-rest" && RECOVERABLE_REST_CONDITIONS.has(cond)) {
        return false;
      }
      if (options.mode === "natural-8h" && (cond === "fatigued" || cond === "sleeping")) {
        return false;
      }
      return true;
    });
    if (wasExhausted) nextConditions.push("fatigued");

    return {
      ...structuredClone(prev),
      vitals: {
        ...structuredClone(prev.vitals),
        currentHp: healedHp,
        maxHp,
        nonlethalDamage: 0,
        conditions: nextConditions,
        abilityDamage: nextAbilityDamage,
        updatedAt: ts,
      },
      revision: prev.revision + 1,
      updatedAt: ts,
    };
  });
}

/**
 * Reconcilia companheiros autorizados em um save Solo (incluindo saves legados)
 * SOMENTE fora de combate ativo:
 * - Nunca injeta companheiro no meio de uma luta ativa (`phase === "combat" && activeCombat.status === "active"`).
 * - Nunca ressuscita companheiro morto nem duplica companheiro já registrado.
 */
export function reconcileStorySaveCompanions(
  save: CampaignSaveV1,
  authorizedSources: readonly StoryAuthorizedCompanionSource[],
  timestamp?: string,
): CampaignSaveV1 {
  // Regra explícita de compatibilidade: nunca injetar no meio de um combate ativo!
  if (save.activeCombat?.status === "active") {
    return save;
  }
  if (authorizedSources.length === 0) return save;

  const byCharId = new Map(
    authorizedSources.map((entry) => [entry.sourceCharacterId, entry.companion]),
  );
  const existing = save.companions ? save.companions.map((c) => structuredClone(c)) : [];
  const existingByOwnerKind = new Set(
    existing.map((c) => `${c.ownerEntityId}:${c.kind}`),
  );
  const nextSources: Record<string, string> = { ...(save.companionSources ?? {}) };
  let changed = false;
  const ts = nowIso(timestamp);

  for (const hero of save.party) {
    const sourceCharId =
      nextSources[hero.id] ?? sourceCharacterIdFromStoryHeroId(hero.id);
    if (!sourceCharId || sourceCharId === "none") continue;
    const sourceComp = byCharId.get(sourceCharId);
    if (!sourceComp) continue;
    const pairKey = `${hero.id}:${sourceComp.kind}`;
    if (existingByOwnerKind.has(pairKey)) continue;

    const snap = createStoryCompanionSnapshot({
      sourceCompanion: sourceComp,
      ownerHero: hero,
      ownerUserId: hero.ownerId ?? sourceComp.ownerUserId,
      timestamp: ts,
    });
    if (!snap) continue;
    existing.push(snap);
    existingByOwnerKind.add(pairKey);
    nextSources[hero.id] = sourceCharId;
    changed = true;
  }

  if (!changed) return save;
  return {
    ...save,
    companions: existing,
    companionSources: nextSources,
    revision: save.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Anexa ou remove snapshots de companheiros quando o jogador altera a formação do grupo
 * antes de iniciar a aventura Solo.
 */
export function selectStoryCompanionsForParty(input: {
  previousCompanions: readonly AnimalCompanionRecord[] | undefined;
  previousSources: Record<string, string> | undefined;
  nextParty: readonly CharacterBuild[];
  authorizedSources: readonly StoryAuthorizedCompanionSource[];
  timestamp?: string;
}): {
  companions: AnimalCompanionRecord[] | undefined;
  companionSources: Record<string, string> | undefined;
} {
  const byCharId = new Map(
    input.authorizedSources.map((entry) => [entry.sourceCharacterId, entry.companion]),
  );
  const prevByOwner = new Map<string, AnimalCompanionRecord[]>();
  for (const comp of input.previousCompanions ?? []) {
    const list = prevByOwner.get(comp.ownerEntityId) ?? [];
    list.push(comp);
    prevByOwner.set(comp.ownerEntityId, list);
  }

  const nextCompanions: AnimalCompanionRecord[] = [];
  const nextSources: Record<string, string> = {};
  const ts = nowIso(input.timestamp);

  for (const hero of input.nextParty) {
    const kept = prevByOwner.get(hero.id);
    const sourceCharId =
      input.previousSources?.[hero.id] ?? sourceCharacterIdFromStoryHeroId(hero.id);
    if (kept && kept.length > 0) {
      for (const comp of kept) nextCompanions.push(structuredClone(comp));
      if (sourceCharId) nextSources[hero.id] = sourceCharId;
      continue;
    }
    if (!sourceCharId) continue;
    const sourceComp = byCharId.get(sourceCharId);
    if (!sourceComp) continue;
    const snap = createStoryCompanionSnapshot({
      sourceCompanion: sourceComp,
      ownerHero: hero,
      ownerUserId: hero.ownerId ?? sourceComp.ownerUserId,
      timestamp: ts,
    });
    if (snap) {
      nextCompanions.push(snap);
      nextSources[hero.id] = sourceCharId;
    }
  }

  return {
    companions: nextCompanions.length > 0 ? nextCompanions : undefined,
    companionSources: Object.keys(nextSources).length > 0 ? nextSources : undefined,
  };
}

/**
 * Verifica controle autorizado (Solo e Co-op) de um combatente da party (herói ou companheiro).
 * Em Co-op (`viewerUserId` informado), somente o dono do herói pode controlar seu companheiro.
 */
export function isPlayerControlledStoryCombatant(
  combat: CombatState | null | undefined,
  party: readonly CharacterBuild[],
  actorId: string,
  viewerUserId?: string,
): boolean {
  if (viewerUserId !== undefined) {
    if (party.some((h) => h.id === actorId && h.ownerId === viewerUserId)) {
      return true;
    }
    if (!combat) return false;
    const unit = combat.combatants.find((c) => c.id === actorId);
    if (!unit || unit.team !== "party" || !unit.companionMeta) return false;
    if (unit.ownerId !== viewerUserId) return false;
    return party.some(
      (h) =>
        h.id === unit.companionMeta!.ownerCombatantId &&
        h.ownerId === viewerUserId,
    );
  }

  if (party.some((h) => h.id === actorId)) return true;
  if (!combat) return false;
  const unit = combat.combatants.find((c) => c.id === actorId);
  if (!unit || unit.team !== "party" || !unit.companionMeta) return false;
  return party.some((h) => h.id === unit.companionMeta!.ownerCombatantId);
}
