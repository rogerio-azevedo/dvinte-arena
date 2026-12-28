import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { heroCompanion, type HeroCompanionConfigJson } from "@/lib/db/schema";
import {
  cloneCompanionEquipmentState,
  type CompanionEquipmentEffects,
  type CompanionEquipmentState,
} from "@/lib/rules/companion-equipment";
import {
  authorizeCompanionMutation,
  canStartNewCompanionBond,
  computeAnimalCompanionSheet,
  dismissAnimalCompanion,
  extractCompanionVitals,
  getAnimalCompanionSpecies,
  isCompanionOfficiallyDead,
  reconcileCompanionVitalsForMaxHp,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
  type AnimalCompanionTrickId,
  type CompanionKind,
  type CompanionLegacyAudit,
  type CompanionLifecycleStatus,
  type CompanionOwnerContext,
  type ComputedAnimalCompanionSheet,
} from "@/lib/rules/companions";
import type { CharacterBuild, Combatant, Size } from "@/lib/rules/types";
import { isAnimalCompanionsAllowedForUser, isAnimalCompanionsEnabled } from "./flag";

export class CompanionServiceError extends Error {
  readonly code:
    | "FEATURE_DISABLED"
    | "FORBIDDEN"
    | "GM_ONLY"
    | "CAMPAIGN_POLICY_BLOCKED"
    | "INELIGIBLE"
    | "BOND_CONFLICT"
    | "FREE_BARDING_FORBIDDEN"
    | "REVISION_CONFLICT"
    | "NOT_FOUND";
  readonly status: number;

  constructor(
    code: CompanionServiceError["code"],
    message: string,
    status = 400,
  ) {
    super(message);
    this.name = "CompanionServiceError";
    this.code = code;
    this.status = status;
  }
}

export interface CompanionActorContext {
  userId: string;
  email?: string | null;
  role: "gm" | "player";
  allowCompanionsInCampaign?: boolean;
}

export interface ProjectedCompanionView {
  id: string;
  ownerContext: CompanionOwnerContext;
  ownerEntityId: string;
  ownerUserId: string;
  kind: CompanionKind;
  name: string;
  speciesId: string;
  speciesLabelPt: string;
  size: Size;
  miniId: string;
  status: CompanionLifecycleStatus;
  revision: number;
  effectiveDruidLevel: number;
  totalHd: number;
  maxHp: number;
  canonicalMaxHp: number;
  currentHp: number;
  nonlethalDamage: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  bab: number;
  saves: { fort: number; ref: number; will: number };
  abilities: ComputedAnimalCompanionSheet["abilities"];
  naturalArmor: number;
  speed: number;
  flySpeed?: number;
  reachFeet: number;
  feats: string[];
  maxFeats: number;
  skillRanks: Record<string, number>;
  skillPointsBudget: number;
  knownTricks: AnimalCompanionTrickId[];
  bonusTricks: AnimalCompanionTrickId[];
  maxBaseTricks: number;
  maxBonusTricks: number;
  specialAbilities: ComputedAnimalCompanionSheet["specialAbilities"];
  attacks: Array<{
    id: string;
    name: string;
    damage: string;
    naturalRole?: string;
    baseAttackBonus?: number;
    effectiveAttackBonus?: number;
  }>;
  bardingArmorId?: string | null;
  equipment?: CompanionEquipmentState;
  equipmentEffects: CompanionEquipmentEffects;
  warningsPt: string[];
  /** Visível apenas para o Mestre (jamais vaza para projeção do jogador). */
  gmPrivateNotes?: string;
}

function assertFeatureEnabled(actor?: Pick<CompanionActorContext, "userId" | "email">): void {
  if (!isAnimalCompanionsEnabled()) {
    throw new CompanionServiceError(
      "FEATURE_DISABLED",
      "Sistema de companheiros animais ainda não está habilitado neste ambiente (fail-closed).",
      503,
    );
  }
  if (actor && !isAnimalCompanionsAllowedForUser(actor.userId, actor.email)) {
    throw new CompanionServiceError(
      "FEATURE_DISABLED",
      "Companheiros animais em homologação restrita (conta fora da allowlist).",
      403,
    );
  }
}

function rowToRecord(row: typeof heroCompanion.$inferSelect): AnimalCompanionRecord {
  const cfg = row.config;
  return {
    id: row.id,
    ownerContext: row.ownerContext,
    ownerEntityId: row.ownerEntityId,
    ownerUserId: row.ownerUserId,
    ...(row.campaignId ? { campaignId: row.campaignId } : {}),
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
    ...(cfg.notes ? { notes: cfg.notes } : {}),
    ...(cfg.legacyAudit ? { legacyAudit: structuredClone(cfg.legacyAudit) } : {}),
    vitals: structuredClone(row.vitals),
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function recordToConfigJson(record: AnimalCompanionRecord): HeroCompanionConfigJson {
  return {
    knownTricks: [...record.knownTricks],
    bonusTricks: [...record.bonusTricks],
    feats: [...record.feats],
    skillRanks: { ...record.skillRanks },
    ...(record.bardingArmorId !== undefined ? { bardingArmorId: record.bardingArmorId } : {}),
    ...(record.equipment ? { equipment: cloneCompanionEquipmentState(record.equipment) } : {}),
    ...(record.allowedGearNotes ? { allowedGearNotes: [...record.allowedGearNotes] } : {}),
    ...(record.notes ? { notes: record.notes } : {}),
    ...(record.legacyAudit ? { legacyAudit: structuredClone(record.legacyAudit) } : {}),
  };
}

/**
 * Projeção segura por papel (Mestre vs Jogador):
 * - Nunca revela notas privadas do Mestre (`record.notes`) nem detalhes confidenciais para jogadores.
 * - Mantém ficha mecânica completa, PV, CA, truques, `miniId` e avisos de regra.
 */
export function projectCompanionForViewer(
  record: AnimalCompanionRecord,
  sheet: ComputedAnimalCompanionSheet,
  viewerRole: "gm" | "player",
): ProjectedCompanionView {
  const equipmentEffects = sheet.equipmentEffects;
  const attackById = new Map(equipmentEffects.attacks.map((a) => [a.id, a]));
  const combinedWarnings = Array.from(new Set(sheet.warningsPt));
  const reconciledVitals = reconcileCompanionVitalsForMaxHp(record.vitals, sheet.maxHp);

  return {
    id: record.id,
    ownerContext: record.ownerContext,
    ownerEntityId: record.ownerEntityId,
    ownerUserId: record.ownerUserId,
    kind: record.kind,
    name: record.name,
    speciesId: record.speciesId,
    speciesLabelPt: sheet.species.labelPt,
    size: sheet.size,
    miniId: record.miniId,
    status: record.status,
    revision: record.revision,
    effectiveDruidLevel: sheet.levelSummary.effectiveDruidLevel,
    totalHd: sheet.totalHd,
    maxHp: sheet.maxHp,
    canonicalMaxHp: sheet.canonicalMaxHp,
    currentHp: reconciledVitals.nextCurrentHp,
    nonlethalDamage: record.vitals.nonlethalDamage,
    ac: equipmentEffects.ac.totalAc,
    touchAc: equipmentEffects.ac.touchAc,
    flatFootedAc: equipmentEffects.ac.flatFootedAc,
    bab: sheet.bab,
    saves: { ...sheet.saves },
    abilities: { ...sheet.abilities },
    naturalArmor: sheet.naturalArmor,
    speed: equipmentEffects.effectiveSpeed,
    ...(equipmentEffects.baseFlySpeed > 0 ? { flySpeed: equipmentEffects.effectiveFlySpeed } : {}),
    reachFeet: sheet.reachFeet,
    feats: [...record.feats],
    maxFeats: sheet.maxFeats,
    skillRanks: { ...record.skillRanks },
    skillPointsBudget: sheet.skillPointsBudget,
    knownTricks: [...record.knownTricks],
    bonusTricks: [...record.bonusTricks],
    maxBaseTricks: sheet.maxBaseTricks,
    maxBonusTricks: sheet.maxBonusTricks,
    specialAbilities: [...sheet.specialAbilities],
    attacks: sheet.attacks.map((a) => {
      const projected = attackById.get(a.id);
      return {
        id: a.id,
        name: a.name,
        damage: a.damage,
        ...(a.naturalRole ? { naturalRole: a.naturalRole } : {}),
        ...(projected
          ? {
              baseAttackBonus: projected.baseAttackBonus,
              effectiveAttackBonus: projected.effectiveAttackBonus,
            }
          : {}),
      };
    }),
    ...(record.bardingArmorId !== undefined ? { bardingArmorId: record.bardingArmorId } : {}),
    ...(record.equipment ? { equipment: cloneCompanionEquipmentState(record.equipment) } : {}),
    equipmentEffects,
    warningsPt: combinedWarnings,
    ...(viewerRole === "gm" && record.notes ? { gmPrivateNotes: record.notes } : {}),
  };
}

/**
 * Validação de Arena PvP / Sala (Requisito B):
 * - Companheiro animal acompanha seu dono como parte do personagem, SEM contar como slot extra de jogador
 *   nem como convite extra.
 * - Bloqueia companheiro órfão (dono ausente da equipe), duplicado ou morto.
 */
export function validateArenaCompanionRoster(input: {
  playerHeroIds: readonly string[];
  companions: readonly Pick<AnimalCompanionRecord, "id" | "ownerEntityId" | "kind" | "status">[];
}): { ok: true; playerSlotsUsed: number } | { ok: false; errorPt: string } {
  const heroSet = new Set(input.playerHeroIds);
  const seenOwnerKind = new Set<string>();

  for (const comp of input.companions) {
    if (!heroSet.has(comp.ownerEntityId)) {
      return {
        ok: false,
        errorPt: "Companheiro animal não pode entrar na Arena sem seu dono na mesma equipe (não ocupa slot extra de jogador).",
      };
    }
    if (comp.status !== "active") {
      return {
        ok: false,
        errorPt: "Companheiro animal morto ou dispensado não pode ser trazido à Arena.",
      };
    }
    const key = `${comp.ownerEntityId}:${comp.kind}`;
    if (seenOwnerKind.has(key)) {
      return {
        ok: false,
        errorPt: "Cada personagem pode trazer no máximo um companheiro animal ativo.",
      };
    }
    seenOwnerKind.add(key);
  }

  return { ok: true, playerSlotsUsed: input.playerHeroIds.length };
}

export async function listCompanionsForOwner(
  ownerContext: CompanionOwnerContext,
  ownerEntityId: string,
): Promise<AnimalCompanionRecord[]> {
  if (!isAnimalCompanionsEnabled()) return [];
  const rows = await db
    .select()
    .from(heroCompanion)
    .where(
      and(
        eq(heroCompanion.ownerContext, ownerContext),
        eq(heroCompanion.ownerEntityId, ownerEntityId),
      ),
    )
    .orderBy(desc(heroCompanion.updatedAt));
  return rows.map(rowToRecord);
}

export async function getActiveCompanionForOwner(
  ownerContext: CompanionOwnerContext,
  ownerEntityId: string,
): Promise<AnimalCompanionRecord | null> {
  const all = await listCompanionsForOwner(ownerContext, ownerEntityId);
  return all.find((c) => c.status === "active") ?? null;
}

export async function createCompanionForOwner(input: {
  actor: CompanionActorContext;
  ownerContext: CompanionOwnerContext;
  ownerEntityId: string;
  ownerUserId: string;
  campaignId?: string;
  ownerBuild: CharacterBuild;
  name: string;
  speciesId: string;
  knownTricks?: AnimalCompanionTrickId[];
  bonusTricks?: AnimalCompanionTrickId[];
  feats?: string[];
  skillRanks?: Record<string, number>;
  bardingArmorId?: string | null;
  notes?: string;
  legacyAudit?: CompanionLegacyAudit;
  elapsedGameHoursSinceLastLoss?: number;
}): Promise<{ record: AnimalCompanionRecord; sheet: ComputedAnimalCompanionSheet }> {
  assertFeatureEnabled(input.actor);

  const auth = authorizeCompanionMutation({
    actorUserId: input.actor.userId,
    actorRole: input.actor.role,
    ownerUserId: input.ownerUserId,
    requiresGmOverride: Boolean(input.legacyAudit),
    allowCompanionsInCampaign: input.actor.allowCompanionsInCampaign,
  });
  if (!auth.allowed) {
    throw new CompanionServiceError(
      auth.code ?? "FORBIDDEN",
      auth.reasonPt ?? "Operação não autorizada.",
      auth.code === "FORBIDDEN" || auth.code === "GM_ONLY" ? 403 : 400,
    );
  }

  const hasFreeBardingAttempt =
    typeof input.bardingArmorId === "string" &&
    input.bardingArmorId.trim().length > 0 &&
    input.bardingArmorId.trim().toLowerCase() !== "none";
  if (hasFreeBardingAttempt && !(input.actor.role === "gm" && Boolean(input.legacyAudit))) {
    throw new CompanionServiceError(
      "FREE_BARDING_FORBIDDEN",
      "Barda não pode ser criada gratuitamente via bardingArmorId; compre pela loja do companheiro com saldo do dono.",
      400,
    );
  }

  const species = getAnimalCompanionSpecies(input.speciesId);
  if (!species) {
    throw new CompanionServiceError(
      "INELIGIBLE",
      `Espécie de companheiro inválida: "${input.speciesId}".`,
      400,
    );
  }

  const existing = await listCompanionsForOwner(input.ownerContext, input.ownerEntityId);
  const bondCheck = canStartNewCompanionBond(
    existing,
    input.elapsedGameHoursSinceLastLoss ?? 24,
  );
  if (!bondCheck.allowed) {
    throw new CompanionServiceError(
      "BOND_CONFLICT",
      bondCheck.reasonPt ?? "Vínculo de companheiro animal bloqueado pelas regras.",
      409,
    );
  }

  const nowIso = new Date().toISOString();
  const draft: AnimalCompanionRecord = {
    id: `comp_${randomUUID().slice(0, 12)}`,
    ownerContext: input.ownerContext,
    ownerEntityId: input.ownerEntityId,
    ownerUserId: input.ownerUserId,
    ...(input.campaignId ? { campaignId: input.campaignId } : {}),
    kind: "animal-companion",
    name: input.name.trim() || species.labelPt,
    speciesId: species.id,
    miniId: species.companionMiniId,
    status: "active",
    knownTricks: input.knownTricks ? [...input.knownTricks] : ["attack", "defend", "heel"],
    bonusTricks: input.bonusTricks ? [...input.bonusTricks] : [],
    feats: input.feats ? [...input.feats] : [],
    skillRanks: input.skillRanks ? { ...input.skillRanks } : {},
    ...(input.bardingArmorId !== undefined ? { bardingArmorId: input.bardingArmorId } : {}),
    ...(input.actor.role === "gm" && input.notes ? { notes: input.notes } : {}),
    ...(input.actor.role === "gm" && input.legacyAudit
      ? { legacyAudit: structuredClone(input.legacyAudit) }
      : {}),
    vitals: {
      currentHp: 1,
      maxHp: 1,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: nowIso,
    },
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  let sheet: ComputedAnimalCompanionSheet;
  try {
    sheet = computeAnimalCompanionSheet(input.ownerBuild, draft);
  } catch (err) {
    throw new CompanionServiceError(
      "INELIGIBLE",
      err instanceof Error ? err.message : "Companheiro inelegível.",
      400,
    );
  }
  draft.vitals.currentHp = sheet.maxHp;
  draft.vitals.maxHp = sheet.maxHp;

  await db.insert(heroCompanion).values({
    id: draft.id,
    ownerContext: draft.ownerContext,
    ownerEntityId: draft.ownerEntityId,
    ownerUserId: draft.ownerUserId,
    campaignId: draft.campaignId ?? null,
    kind: draft.kind,
    name: draft.name,
    speciesId: draft.speciesId,
    miniId: draft.miniId,
    status: draft.status,
    config: recordToConfigJson(draft),
    vitals: draft.vitals,
    revision: draft.revision,
    createdAt: new Date(nowIso),
    updatedAt: new Date(nowIso),
  });

  return { record: draft, sheet };
}

export async function dismissCompanionForOwner(input: {
  actor: CompanionActorContext;
  companionId: string;
}): Promise<AnimalCompanionRecord> {
  assertFeatureEnabled(input.actor);
  const rows = await db
    .select()
    .from(heroCompanion)
    .where(eq(heroCompanion.id, input.companionId))
    .limit(1);
  if (!rows[0]) {
    throw new CompanionServiceError("NOT_FOUND", "Companheiro animal não encontrado.", 404);
  }
  const current = rowToRecord(rows[0]);
  const auth = authorizeCompanionMutation({
    actorUserId: input.actor.userId,
    actorRole: input.actor.role,
    ownerUserId: current.ownerUserId,
  });
  if (!auth.allowed) {
    throw new CompanionServiceError(auth.code ?? "FORBIDDEN", auth.reasonPt ?? "Sem permissão.", 403);
  }

  const nowIso = new Date().toISOString();
  const next = dismissAnimalCompanion(current, nowIso);
  await db
    .update(heroCompanion)
    .set({
      status: next.status,
      vitals: next.vitals,
      revision: next.revision,
      updatedAt: new Date(nowIso),
    })
    .where(eq(heroCompanion.id, next.id));
  return next;
}

export async function syncCompanionAfterCombat(input: {
  companionId: string;
  combatant: Combatant;
}): Promise<AnimalCompanionRecord | null> {
  if (!isAnimalCompanionsEnabled()) return null;
  const rows = await db
    .select()
    .from(heroCompanion)
    .where(eq(heroCompanion.id, input.companionId))
    .limit(1);
  if (!rows[0]) return null;
  const current = rowToRecord(rows[0]);
  const nowIso = new Date().toISOString();
  const vitals = extractCompanionVitals(input.combatant, nowIso, current.vitals);
  const next =
    vitals.deathRecordedAt
      ? recordAnimalCompanionDeath({ ...current, vitals }, nowIso)
      : {
          ...current,
          vitals,
          revision: current.revision + 1,
          updatedAt: nowIso,
        };

  await db
    .update(heroCompanion)
    .set({
      status: next.status,
      vitals: next.vitals,
      revision: next.revision,
      updatedAt: new Date(nowIso),
    })
    .where(eq(heroCompanion.id, next.id));
  return next;
}

type CompanionTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Reconcilia os vitais persistidos dos companheiros ativos do dono dentro de uma transação
 * quando a ficha do dono muda talentos (ex.: `natural-bond`) ou níveis de classe:
 * - Preserva dano real sofrido (ex.: `30/39` → `43/52`; `39/52` já registrado permanece `39/52`).
 * - Aplica o delta de progressão (`39/39` → `52/52`) sem jamais curar companheiro morto.
 */
export async function reconcileActiveCompanionsVitalsInTx(
  tx: CompanionTx,
  input: {
    ownerContext: CompanionOwnerContext;
    ownerEntityId: string;
    ownerBuild: CharacterBuild;
    now?: Date;
  },
): Promise<number> {
  if (!isAnimalCompanionsEnabled()) return 0;
  const rows = await tx
    .select()
    .from(heroCompanion)
    .where(
      and(
        eq(heroCompanion.ownerContext, input.ownerContext),
        eq(heroCompanion.ownerEntityId, input.ownerEntityId),
        eq(heroCompanion.status, "active"),
      ),
    );
  if (rows.length === 0) return 0;

  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  let updatedCount = 0;

  for (const row of rows) {
    if (isCompanionOfficiallyDead(row.vitals)) continue;
    const record = rowToRecord(row);
    let sheet: ComputedAnimalCompanionSheet;
    try {
      sheet = computeAnimalCompanionSheet(input.ownerBuild, record);
    } catch {
      continue;
    }
    const reconciled = reconcileCompanionVitalsForMaxHp(row.vitals, sheet.maxHp, nowIso);
    if (!reconciled.changed) continue;
    await tx
      .update(heroCompanion)
      .set({
        vitals: reconciled.vitals,
        revision: row.revision + 1,
        updatedAt: now,
      })
      .where(
        and(
          eq(heroCompanion.id, row.id),
          eq(heroCompanion.status, "active"),
        ),
      );
    updatedCount += 1;
  }

  return updatedCount;
}
