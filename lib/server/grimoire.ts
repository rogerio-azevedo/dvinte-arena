import { randomUUID } from "node:crypto";
import { findDomainSpellCircle } from "@/lib/game/domain-spells";
import { z } from "zod";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import { metamagicSlotAdjustment, validateDurationMetamagic } from "@/lib/rules/spells/metamagic";
import {
  CLERIC_CORE_DOMAINS,
  RADIANT_BONUS_DOMAINS,
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import type { EconomyLedgerEntry, SpellEntry } from "@/lib/data/compendium/schema";
import { summarizeBuild } from "@/lib/game/build-character";
import { withoutOne } from "@/lib/game/inventory";
import {
  canAccessDomainSpellsForProgression,
  canonicalGrimoireCircleKey,
  collectPreparedForProgressionCircle,
  computeCircleSlotCapacity,
  dailySlotsForProgression,
  defaultGrimoireListId,
  findDomainPreparedForProgressionCircle,
  hasDomainSlotForProgression,
  parseGrimoireCircleKey,
} from "@/lib/game/grimoire-view";
import {
  clericDomainDeityError,
  domainAlignmentError,
  getDeity,
  isPrestigeClassId,
} from "@/lib/data/srd";
import {
  checkPrestigeRequirements,
  classLevelOf,
  effectiveCasterProgressions,
  effectiveDomains,
  maxSelectableDomains,
  normalizedClasses,
  type ActiveCasterProgression,
} from "@/lib/game/multiclass";
import {
  anyspellDomainEntryId,
  anyspellSpecForCircle,
  isAnyspellSpellId,
  parseScrollItemId,
} from "@/lib/rules/anyspell";
import type {
  CharacterBuild,
  CharacterGrimoire,
  GrimoireSpellSnapshot,
} from "@/lib/rules/types";
import { clearAnyspellOnBuild, prepareAnyspellOnBuild } from "./anyspell";
import { validateSpentPreparationMutation } from "./gm-campaign/spent-preparations";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export const CLERIC_DOMAINS = CLERIC_CORE_DOMAINS;
export { RADIANT_BONUS_DOMAINS };

export { VARIANT_DOMAIN_SPELLS } from "@/lib/game/domain-spells";

const VALID_DOMAINS = new Set<string>(CLERIC_DOMAINS);
const VALID_RADIANT_BONUS_DOMAINS = new Set<string>(RADIANT_BONUS_DOMAINS);
const VALID_GM_SPELL_DOMAINS = new Set<string>(SPELL_COMPENDIUM_GM_DOMAINS);

const SlotKindSchema = z.enum(["normal", "domain"]);

export const GrimoireCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("learn"),
    spellId: z.string().min(1),
    listId: z.string().min(1).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("forget"),
    spellId: z.string().min(1),
    listId: z.string().min(1).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("prepare"),
    spellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9).optional(),
    listId: z.string().min(1).optional(),
    domainSlot: z.boolean().optional(),
    slotKind: SlotKindSchema.optional(),
    quantity: z.number().int().min(1).max(20).optional(),
    metamagicFeatId: z.enum(["extend-spell", "persistent-spell"]).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("unprepare"),
    spellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9),
    listId: z.string().min(1).optional(),
    domainSlot: z.boolean().optional(),
    slotKind: SlotKindSchema.optional(),
    storageKey: z.string().min(1).optional(),
    occurrenceIndex: z.number().int().min(0).optional(),
    quantity: z.number().int().min(1).max(20).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("replace"),
    removeSpellId: z.string().min(1),
    addSpellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9),
    listId: z.string().min(1).optional(),
    domainSlot: z.boolean().optional(),
    slotKind: SlotKindSchema.optional(),
    storageKey: z.string().min(1).optional(),
    occurrenceIndex: z.number().int().min(0).optional(),
    metamagicFeatId: z.enum(["extend-spell", "persistent-spell"]).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("set-domains"),
    domains: z.array(z.string().min(1)).max(5),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("rest"),
    clearPrepared: z.boolean().default(false),
    listId: z.string().min(1).optional(),
    circle: z.number().int().min(0).max(9).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("prepare-anyspell"),
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    spellId: z.string().min(1),
    entryId: z.string().min(1).optional(),
    progressionId: z.string().min(1).optional(),
    arcaneListId: z.string().min(1).optional(),
    sourceKind: z.enum(["scroll", "spellbook", "gm-granted"]),
    sourceInstanceId: z.string().min(1).optional(),
    gmAuditNote: z.string().trim().max(240).optional(),
    idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
  z.object({
    action: z.literal("clear-anyspell"),
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    entryId: z.string().min(1).optional(),
    progressionId: z.string().min(1).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  }),
]);
export type GrimoireCommand = z.infer<typeof GrimoireCommandSchema>;

export interface ApplyGrimoireOptions {
  /** Somente true quando o Mestre autoriza fonte escrita externa em campanha. */
  allowGmGrantedSource?: boolean;
  /** True quando o personagem está em combate ativo (bloqueia preparo Anyspell de 15 min). */
  inCombat?: boolean;
  /** Entradas já gastas no dia atual (ex.: HeroVitals.spentPreparedEntryIds). */
  spentPreparedEntryIds?: readonly string[];
  /** Exige círculo exato de domínio quando não há metamagia ajustada (usado pelo MCP). */
  strictExactDomainCircle?: boolean;
  /** Timestamp ISO determinístico opcional para testes. */
  nowIso?: string;
}

export type GrimoireResult =
  | { ok: true; build: CharacterBuild }
  | { ok: false; error: string; status?: number };

function snapshotSpell(spell: SpellEntry, circle: number): GrimoireSpellSnapshot {
  return {
    id: spell.id,
    namePt: spell.namePt,
    nameEn: spell.nameEn,
    school: spell.school,
    circle,
    support: spell.support,
    summaryPt: spell.summaryPt,
    castingTimePt: spell.castingTimePt,
    rangeTextPt: spell.range.textPt,
    saveTextPt: spell.savingThrow.textPt,
    srTextPt: spell.spellResistance.textPt,
  };
}

/**
 * Calcula espaços diários totais por círculo para uma lista ativa do personagem
 * (suporta monoclasse, multiclasse, Teurgo Místico, Cavaleiro Arcano, Assassino, Algoz e Domínios).
 * Delega diretamente ao modelo canônico compartilhado em `lib/game/grimoire-view.ts`.
 */
export function dailyGrimoireSlots(build: CharacterBuild, listId?: string): number[] {
  const progressions = effectiveCasterProgressions(build);
  const prog = listId
    ? progressions.find((p) => p.listId === listId)
    : progressions.find((p) => p.listId === build.classId) ?? progressions[0];
  if (!prog) return [];
  const summary = summarizeBuild(build);
  const score = summary.scores[prog.spellAbility];
  return dailySlotsForProgression(build, prog, score);
}

const findLowestDomainCircle = findDomainSpellCircle;

export function resolveSpellForProgression(
  spell: SpellEntry,
  prog: ActiveCasterProgression,
  build: CharacterBuild,
  opts: { preferDomain?: boolean; requireDomain?: boolean; forbidDomainOnly?: boolean } = {},
): { circle: number; viaDomain: boolean; domainId?: string } | null {
  const findDomainHit = (): { circle: number; viaDomain: boolean; domainId?: string } | null => {
    if (!canAccessDomainSpellsForProgression(build, prog)) return null;
    const hit = findLowestDomainCircle(spell, effectiveDomains(build));
    if (!hit) return null;
    return { circle: hit.circle, viaDomain: true, domainId: hit.domainId };
  };

  if (opts.requireDomain) {
    return findDomainHit();
  }
  if (opts.preferDomain) {
    const domainHit = findDomainHit();
    if (domainHit) return domainHit;
  }
  if (spell.levelsByList[prog.listId] !== undefined) {
    return { circle: spell.levelsByList[prog.listId]!, viaDomain: false };
  }
  if (opts.forbidDomainOnly && hasDomainSlotForProgression(build, prog)) {
    return null;
  }
  return findDomainHit();
}

function pickProgression(
  build: CharacterBuild,
  spell: SpellEntry | null,
  requestedListId?: string,
  requiredCasting?: "prepared" | "spontaneous",
): ActiveCasterProgression | null {
  const progressions = effectiveCasterProgressions(build);
  if (requestedListId) {
    const exact = progressions.find((p) => p.listId === requestedListId) ?? null;
    if (!exact) return null;
    if (requiredCasting && exact.casting !== requiredCasting) return null;
    return exact;
  }
  if (spell) {
    for (const prog of progressions) {
      if (requiredCasting && prog.casting !== requiredCasting) continue;
      if (resolveSpellForProgression(spell, prog, build)) return prog;
    }
  }
  const fallback = progressions.find((p) => p.listId === build.classId) ?? progressions[0] ?? null;
  if (fallback && requiredCasting && fallback.casting !== requiredCasting) {
    return progressions.find((p) => p.casting === requiredCasting) ?? null;
  }
  return fallback;
}

function resolveRequestedSlotKind(cmd: {
  domainSlot?: boolean;
  slotKind?: "normal" | "domain";
}): "normal" | "domain" | "auto" {
  if (cmd.slotKind === "domain" || cmd.domainSlot === true) return "domain";
  if (cmd.slotKind === "normal" || cmd.domainSlot === false) return "normal";
  return "auto";
}

function checkRevision(current: CharacterBuild, expectedRevision?: number): GrimoireResult | null {
  if (expectedRevision === undefined) return null;
  const actual = current.grimoire?.revision ?? 0;
  if (expectedRevision !== actual) {
    return {
      ok: false,
      error: "O grimório foi atualizado em outra sessão ou aba. Recarregue os espaços antes de continuar.",
      status: 409,
    };
  }
  return null;
}

function validateSanctified(current: CharacterBuild, spellEntry: SpellEntry): GrimoireResult | null {
  if (!spellEntry.tags.includes("sanctified")) return null;
  if (!current.alignment.endsWith("B")) {
    return {
      ok: false,
      error: `${spellEntry.namePt} é uma magia Santificada e exige personagem de tendência Bondosa (LB, NB ou CB).`,
      status: 400,
    };
  }
  return null;
}

/**
 * Valida descritores de tendência (SRD 3.5) para Clérigos (tendência própria e da divindade)
 * e Druidas (tendência própria), além de magias Santificadas.
 */
export function validateSpellAlignmentRestrictions(
  current: CharacterBuild,
  spellEntry: SpellEntry,
  prog: ActiveCasterProgression,
): string | null {
  const sanctErr = validateSanctified(current, spellEntry);
  if (sanctErr && !sanctErr.ok) return sanctErr.error;

  if (prog.listId !== "cleric" && prog.listId !== "druid") return null;
  const descriptors = new Set(spellEntry.descriptors.map((d) => d.toLowerCase()));
  if (
    !descriptors.has("evil") &&
    !descriptors.has("good") &&
    !descriptors.has("chaotic") &&
    !descriptors.has("lawful")
  ) {
    return null;
  }

  const checkAxis = (align: string, sourceLabel: string): string | null => {
    if (descriptors.has("evil") && align.endsWith("B")) {
      return `${spellEntry.namePt} possui descritor [Mau] e é proibida pela tendência Bondosa (${sourceLabel}).`;
    }
    if (descriptors.has("good") && align.endsWith("M")) {
      return `${spellEntry.namePt} possui descritor [Bem] e é proibida pela tendência Maligna (${sourceLabel}).`;
    }
    if (descriptors.has("chaotic") && align.startsWith("L")) {
      return `${spellEntry.namePt} possui descritor [Caótico] e é proibida pela tendência Leal (${sourceLabel}).`;
    }
    if (descriptors.has("lawful") && align.startsWith("C")) {
      return `${spellEntry.namePt} possui descritor [Ordeiro] e é proibida pela tendência Caótica (${sourceLabel}).`;
    }
    return null;
  };

  const ownErr = checkAxis(current.alignment, `personagem ${current.alignment}`);
  if (ownErr) return ownErr;

  if (prog.listId === "cleric" && current.deityId && current.deityId !== "cause") {
    const deity = getDeity(current.deityId);
    if (deity) {
      const deityErr = checkAxis(deity.alignment, `divindade ${deity.name} (${deity.alignment})`);
      if (deityErr) return deityErr;
    }
  }
  return null;
}

/**
 * Valida escolas proibidas de Mago especialista (SRD 3.5).
 */
export function validateWizardProhibitedSchool(
  current: CharacterBuild,
  spellEntry: SpellEntry,
  prog: ActiveCasterProgression,
): string | null {
  if (prog.listId !== "wizard") return null;
  const prohibited = current.wizardProhibitedSchools;
  if (!prohibited || prohibited.length === 0) return null;
  const spellSchool = spellEntry.school.toLowerCase();
  if (prohibited.some((s) => s.trim().toLowerCase() === spellSchool)) {
    return `${spellEntry.namePt} pertence à escola proibida (${spellEntry.school}) deste Mago especialista.`;
  }
  return null;
}

function cloneGrimoire(current: CharacterBuild): CharacterGrimoire {
  return {
    spellbook: [...(current.grimoire?.spellbook ?? [])],
    knownSpells: [...(current.grimoire?.knownSpells ?? [])],
    preparedSpells: Object.fromEntries(
      Object.entries(current.grimoire?.preparedSpells ?? {}).map(([k, v]) => [k, [...v]]),
    ),
    ...(current.grimoire?.preparedMetamagic ? {preparedMetamagic: structuredClone(current.grimoire.preparedMetamagic)} : {}),
    ...(current.grimoire?.domainPreparedMetamagic ? {domainPreparedMetamagic:structuredClone(current.grimoire.domainPreparedMetamagic)} : {}),
    ...(current.grimoire?.domainPreparedSpells
      ? { domainPreparedSpells: { ...current.grimoire.domainPreparedSpells } }
      : {}),
    ...(current.grimoire?.anyspellPreparations ? { anyspellPreparations: structuredClone(current.grimoire.anyspellPreparations) } : {}),
    spellSnapshots: { ...(current.grimoire?.spellSnapshots ?? {}) },
    revision: (current.grimoire?.revision ?? 0) + 1,
  };
}

export interface WizardInscriptionAssessment {
  spellId: string;
  spellNamePt: string;
  circle: number;
  pagesRequired: number;
  usesBlessedBook: boolean;
  inkCostCp: number;
  studyHours: number;
  spellcraftDc: number;
  spellcraftRanks: number;
  spellcraftBonus: number;
  take10Total: number;
  take10Passes: boolean;
  sourceInstanceId: string;
  sourceItemId: string;
  sourceLabelPt: string;
  consumesScroll: true;
}

export type InscribeWizardSpellResult =
  | {
      ok: true;
      build: CharacterBuild;
      assessment: WizardInscriptionAssessment;
      ledgerEntry: EconomyLedgerEntry;
    }
  | {
      ok: false;
      code:
        | "NO_WIZARD_PROGRESSION"
        | "SPELL_NOT_FOUND"
        | "SPELL_NOT_ON_WIZARD_LIST"
        | "ALIGNMENT_FORBIDDEN"
        | "PROHIBITED_SCHOOL"
        | "ALREADY_IN_SPELLBOOK"
        | "SCROLL_NOT_FOUND"
        | "SCROLL_DIVINE"
        | "SCROLL_UNIDENTIFIED"
        | "SCROLL_DEPLETED"
        | "SCROLL_SPELL_MISMATCH"
        | "SPELLCRAFT_UNTRAINED"
        | "INSCRIPTION_REQUIRES_ROLL_MANUAL"
        | "INSUFFICIENT_GOLD";
      error: string;
      status: number;
      manualRequired?: boolean;
      assessment?: WizardInscriptionAssessment;
    };

/**
 * Inscrição legítima de magia no grimório do Mago (SRD 3.5 PHB p. 179):
 * - Exige progressão ativa de Mago, magia na lista de Mago, escola permitida e tendência válida;
 * - Exige fonte escrita arcana REAL no inventário identificada por `sourceInstanceId` (pergaminho arcano
 *   identificado com cargas > 0 contendo exatamente a magia alvo; nunca divino nem catálogo gratuito);
 * - Calcula páginas (1 para 0º círculo, `circle` para 1º–9º), tinta (100 PO/página, ou 0 PO se possuir
 *   Grimório Abençoado `blessed-book` identificado), tempo (24h) e CD de Identificar Mágica (15 + círculo);
 * - Política determinística sem RNG: exige treinamento em Identificar Mágica e Tomar 10 >= CD (10 + bônus >= 15 + círculo);
 *   quando Tomar 10 não atinge a CD, falha fechado (`INSCRIPTION_REQUIRES_ROLL_MANUAL`) sem gastar ouro nem pergaminho;
 * - No sucesso atômico: debita tinta em PC (nunca negativo), consome 1 carga/unidade do pergaminho exato,
 *   inscreve a magia em `grimoire.spellbook`, registra `economyLog` e incrementa `grimoire.revision` e `shopRevision`.
 */
export function inscribeWizardSpellOnBuild(
  current: CharacterBuild,
  input: {
    spellId: string;
    sourceInstanceId: string;
  },
  options: { nowIso?: string } = {},
): InscribeWizardSpellResult {
  const progressions = effectiveCasterProgressions(current);
  const wizardProg = progressions.find((p) => p.listId === "wizard");
  if (!wizardProg || wizardProg.casterLevel <= 0) {
    return {
      ok: false,
      code: "NO_WIZARD_PROGRESSION",
      error: "Inscrição em grimório exige progressão conjuradora ativa de Mago.",
      status: 400,
    };
  }

  const spellEntry = findCompendiumEntry(input.spellId, "spell") as SpellEntry | null;
  if (!spellEntry) {
    return {
      ok: false,
      code: "SPELL_NOT_FOUND",
      error: `Magia desconhecida no compêndio: ${input.spellId}`,
      status: 400,
    };
  }

  const circle = spellEntry.levelsByList.wizard;
  if (circle === undefined) {
    return {
      ok: false,
      code: "SPELL_NOT_ON_WIZARD_LIST",
      error: `${spellEntry.namePt} não pertence à lista arcana de Mago.`,
      status: 400,
    };
  }

  const alignErr = validateSpellAlignmentRestrictions(current, spellEntry, wizardProg);
  if (alignErr) {
    return {
      ok: false,
      code: "ALIGNMENT_FORBIDDEN",
      error: alignErr,
      status: 400,
    };
  }

  const schoolErr = validateWizardProhibitedSchool(current, spellEntry, wizardProg);
  if (schoolErr) {
    return {
      ok: false,
      code: "PROHIBITED_SCHOOL",
      error: schoolErr,
      status: 400,
    };
  }

  if (current.grimoire?.spellbook?.includes(spellEntry.id)) {
    return {
      ok: false,
      code: "ALREADY_IN_SPELLBOOK",
      error: `${spellEntry.namePt} já está inscrita no grimório do Mago.`,
      status: 400,
    };
  }

  const hydratedInstances = current.inventoryInstances
    ? structuredClone(current.inventoryInstances)
    : hydrateLegacyInventory(current, current.rulesVersion ?? COMPENDIUM_RULES_VERSION);

  const instIdx = hydratedInstances.findIndex(
    (entry) => entry.instanceId === input.sourceInstanceId,
  );
  if (instIdx < 0) {
    return {
      ok: false,
      code: "SCROLL_NOT_FOUND",
      error: `Fonte escrita (${input.sourceInstanceId}) não encontrada no inventário do personagem.`,
      status: 400,
    };
  }
  const inst = hydratedInstances[instIdx]!;
  // PRIVACIDADE / ANTI-ORÁCULO: checa `identified === false` ANTES de inspecionar itemId,
  // tradição arcana/divina ou spellId para jamais revelar identidade de pergaminho não identificado.
  if (inst.identified === false) {
    return {
      ok: false,
      code: "SCROLL_UNIDENTIFIED",
      error:
        "Fonte escrita indisponível ou ainda não identificada (identifique o item em jogo antes de consultar ou usar).",
      status: 400,
    };
  }
  const parsedScroll = parseScrollItemId(inst.itemId);
  if (!parsedScroll) {
    return {
      ok: false,
      code: "SCROLL_NOT_FOUND",
      error: "O item informado não é um pergaminho de magia válido para inscrição.",
      status: 400,
    };
  }
  if (parsedScroll.tradition !== "arcane") {
    return {
      ok: false,
      code: "SCROLL_DIVINE",
      error: "Pergaminho divino não pode ser copiado para o grimório arcano de Mago.",
      status: 400,
    };
  }
  const currentQty = typeof inst.quantity === "number" ? inst.quantity : 1;
  const currentCharges = typeof inst.charges === "number" ? inst.charges : 1;
  if (currentQty <= 0 || currentCharges <= 0) {
    return {
      ok: false,
      code: "SCROLL_DEPLETED",
      error: "Este pergaminho arcano não possui cargas disponíveis.",
      status: 400,
    };
  }
  if (parsedScroll.spellId !== spellEntry.id) {
    return {
      ok: false,
      code: "SCROLL_SPELL_MISMATCH",
      error: `O pergaminho "${inst.instanceId}" contém "${parsedScroll.spellId}", e não "${spellEntry.namePt}" (${spellEntry.id}).`,
      status: 400,
    };
  }

  const pagesRequired = circle === 0 ? 1 : circle;
  const usesBlessedBook =
    hydratedInstances.some(
      (i) => i.itemId === "blessed-book" && i.identified !== false && i.quantity > 0,
    ) ||
    (!current.inventoryInstances && Boolean(current.bag?.includes("blessed-book")));
  const inkCostCp = usesBlessedBook ? 0 : pagesRequired * 10_000; // 100 PO = 10.000 PC por página
  const studyHours = 24;
  const spellcraftDc = 15 + circle;
  const spellcraftRanks = current.skillRanks?.spellcraft ?? 0;
  const summary = summarizeBuild(current);
  const spellcraftBonus =
    summary.skills.find((s) => s.id === "spellcraft")?.total ?? 0;
  const take10Total = 10 + spellcraftBonus;
  const take10Passes = spellcraftRanks >= 1 && take10Total >= spellcraftDc;

  const sourceLabelPt =
    inst.resolved?.namePt ??
    `Pergaminho arcano de ${spellEntry.namePt} (NC ${parsedScroll.casterLevel})`;

  const assessment: WizardInscriptionAssessment = {
    spellId: spellEntry.id,
    spellNamePt: spellEntry.namePt,
    circle,
    pagesRequired,
    usesBlessedBook,
    inkCostCp,
    studyHours,
    spellcraftDc,
    spellcraftRanks,
    spellcraftBonus,
    take10Total,
    take10Passes,
    sourceInstanceId: inst.instanceId,
    sourceItemId: inst.itemId,
    sourceLabelPt,
    consumesScroll: true,
  };

  if (spellcraftRanks < 1) {
    return {
      ok: false,
      code: "SPELLCRAFT_UNTRAINED",
      error:
        `Identificar Mágica exige treinamento (ao menos 1 graduação) para decifrar e inscrever ${spellEntry.namePt} (CD ${spellcraftDc}).`,
      status: 400,
      assessment,
    };
  }

  if (!take10Passes) {
    return {
      ok: false,
      code: "INSCRIPTION_REQUIRES_ROLL_MANUAL",
      error:
        `Tomar 10 em Identificar Mágica (${take10Total} = 10 + ${spellcraftBonus}) não atinge a CD ${spellcraftDc} para inscrever ${spellEntry.namePt}. ` +
        `Rolagens de dados pertencem ao motor próprio de jogo (nunca ao MCP); realize o teste manualmente na mesa (${pagesRequired} pág., ${inkCostCp / 100} PO, ${studyHours}h).`,
      status: 422,
      manualRequired: true,
      assessment,
    };
  }

  const currentGoldCp = current.goldCp ?? 0;
  if (currentGoldCp < inkCostCp) {
    return {
      ok: false,
      code: "INSUFFICIENT_GOLD",
      error:
        `Ouro insuficiente para materiais/tinta de inscrição de ${spellEntry.namePt}: requer ${inkCostCp / 100} PO (${pagesRequired} página(s)), saldo atual ${Math.floor(currentGoldCp / 100)} PO.`,
      status: 400,
      assessment,
    };
  }

  // Consome 1 carga/unidade do pergaminho exato (SRD 3.5: copiar de pergaminho apaga a escrita)
  let nextBag = [...(current.bag ?? [])];
  if (typeof inst.charges === "number" && inst.charges > 1) {
    hydratedInstances[instIdx] = { ...inst, charges: inst.charges - 1 };
  } else if (currentQty > 1) {
    hydratedInstances[instIdx] = { ...inst, quantity: currentQty - 1 };
    if (nextBag.includes(inst.itemId)) nextBag = withoutOne(nextBag, inst.itemId);
  } else {
    hydratedInstances.splice(instIdx, 1);
    if (nextBag.includes(inst.itemId)) nextBag = withoutOne(nextBag, inst.itemId);
  }

  const nextGoldCp = currentGoldCp - inkCostCp;
  const nowIso = options.nowIso ?? new Date().toISOString();
  const ledgerEntry: EconomyLedgerEntry = {
    txId: randomUUID(),
    at: nowIso,
    kind: "consume",
    itemId: inst.itemId,
    instanceId: inst.instanceId,
    labelPt: `Inscrição no grimório: ${spellEntry.namePt} (${circle}º círculo)`,
    quantity: 1,
    deltaCp: -inkCostCp,
    balanceAfterCp: nextGoldCp,
    notePt:
      `Copiada de ${sourceLabelPt} · ${pagesRequired} pág. · ` +
      `${usesBlessedBook ? "Grimório Abençoado (0 PO)" : `${inkCostCp / 100} PO tinta`} · ` +
      `${studyHours}h · Identificar Mágica Tomar 10 = ${take10Total} (CD ${spellcraftDc}).`,
  };

  const grimoire = cloneGrimoire(current);
  grimoire.spellbook!.push(spellEntry.id);
  grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, circle);

  const nextBuild: CharacterBuild = {
    ...current,
    goldCp: nextGoldCp,
    bag: nextBag,
    inventoryInstances: hydratedInstances,
    shopRevision: (current.shopRevision ?? 0) + 1,
    economyLog: [...(current.economyLog ?? []), ledgerEntry].slice(-200),
    grimoire,
  };

  return {
    ok: true,
    build: nextBuild,
    assessment,
    ledgerEntry,
  };
}

/**
 * Executa operações do Grimório SRD 3.5 (0º–9º círculo, 615 magias + listas de Assassino/Algoz + domínios)
 * com validação formal de multiclasse, capacidade normal/domínio independente e revisão otimista no servidor.
 */
export function applyGrimoireCommand(
  current: CharacterBuild,
  command: GrimoireCommand,
  options: ApplyGrimoireOptions = {},
): GrimoireResult {
  const revErr = checkRevision(current, command.expectedRevision);
  if (revErr) return revErr;

  if (command.action === "set-domains") {
    const maxDomains = maxSelectableDomains(current);
    if (maxDomains <= 0) {
      return {
        ok: false,
        error: "Apenas Clérigos ou Contemplativos escolhem domínios divinos.",
        status: 400,
      };
    }
    const unique = [...new Set(command.domains)];
    if (unique.length > maxDomains) {
      return {
        ok: false,
        error: `Você pode escolher no máximo ${maxDomains} domínios divinos.`,
        status: 400,
      };
    }
    const hasRadiantBonus = classLevelOf(current, "radiant-servant-of-pelor") >= 5;
    const hasGmSpellDomain = Boolean(
      current.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID),
    );
    for (const dom of unique) {
      const allowed =
        VALID_DOMAINS.has(dom) ||
        (hasRadiantBonus && VALID_RADIANT_BONUS_DOMAINS.has(dom)) ||
        (hasGmSpellDomain && VALID_GM_SPELL_DOMAINS.has(dom));
      if (!allowed) {
        if (VALID_GM_SPELL_DOMAINS.has(dom)) {
          return {
            ok: false,
            error:
              "Domínio do Feitiço (Spell) requer aprovação do Mestre na campanha (spell-domain-gm-approval).",
            status: 400,
          };
        }
        return { ok: false, error: `Domínio inválido: ${dom}`, status: 400 };
      }
      const domAlignErr = domainAlignmentError(dom, current.alignment);
      if (domAlignErr) {
        return { ok: false, error: domAlignErr, status: 400 };
      }
      const domDeityErr = clericDomainDeityError(
        dom,
        current.deityId,
        hasRadiantBonus,
        hasGmSpellDomain,
      );
      if (domDeityErr) {
        return { ok: false, error: domDeityErr, status: 400 };
      }
    }
    const candidate: CharacterBuild = { ...current, domains: unique };
    // Se Domínio do Feitiço foi removido, limpa Anyspell/Anyspell Maior e preparos arcanos órfãos
    if (!unique.includes("domain:spell") && candidate.grimoire) {
      const nextDom = candidate.grimoire.domainPreparedSpells
        ? { ...candidate.grimoire.domainPreparedSpells }
        : undefined;
      let cleaned = false;
      if (nextDom) {
        for (const [k, v] of Object.entries(nextDom)) {
          if (isAnyspellSpellId(v)) {
            delete nextDom[k];
            cleaned = true;
          }
        }
      }
      if (cleaned || candidate.grimoire.anyspellPreparations) {
        const nextGrimoire: CharacterGrimoire = {
          ...candidate.grimoire,
          ...(nextDom ? { domainPreparedSpells: nextDom } : {}),
          revision: (candidate.grimoire.revision ?? 0) + 1,
        };
        delete nextGrimoire.anyspellPreparations;
        candidate.grimoire = nextGrimoire;
      }
    }
    if (candidate.grimoire?.domainPreparedMetamagic) {
      const next = structuredClone(candidate.grimoire);
      const domains = effectiveDomains(candidate);
      let changed=false;
      for (const [key,tag] of Object.entries(next.domainPreparedMetamagic ?? {})) {
        if (!domains.includes(tag.domainId)) {
          if(next.domainPreparedSpells?.[key]===tag.spellId) delete next.domainPreparedSpells[key];
          delete next.domainPreparedMetamagic![key];
          changed=true;
        }
      }
      if(changed) candidate.grimoire={...next,revision:(current.grimoire?.revision??0)+1};
    }
    for (const entry of normalizedClasses(candidate)) {
      if (!isPrestigeClassId(entry.classId)) continue;
      const withoutThisPrestige: CharacterBuild = {
        ...candidate,
        classes: normalizedClasses(candidate).filter((e) => e.classId !== entry.classId),
      };
      const recheck = checkPrestigeRequirements(withoutThisPrestige, entry.classId);
      if (!recheck.eligible) {
        return {
          ok: false,
          error: `Alterar domínios quebraria pré-requisitos de ${entry.classId}: ${recheck.missing[0]}.`,
          status: 400,
        };
      }
    }
    return { ok: true, build: candidate };
  }

  const progressions = effectiveCasterProgressions(current);
  if (progressions.length === 0) {
    return { ok: false, error: "Este personagem não possui classes conjuradoras.", status: 400 };
  }

  if (command.action === "prepare-anyspell") {
    const res = prepareAnyspellOnBuild(current, command, {
      allowGmGrantedSource: options.allowGmGrantedSource,
      inCombat: options.inCombat,
      spentPreparedEntryIds: options.spentPreparedEntryIds,
      nowIso: options.nowIso,
    });
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    return { ok: true, build: res.build };
  }

  if (command.action === "clear-anyspell") {
    const spec = anyspellSpecForCircle(command.domainSlotCircle)!;
    const entryId = anyspellDomainEntryId(command.progressionId ?? "cleric", spec.id);
    if ((command.entryId && command.entryId !== entryId) || options.inCombat || options.spentPreparedEntryIds?.includes(entryId)) {
      return { ok: false, error: "Não é possível limpar um preparo Anyspell gasto, em combate ou de outro espaço.", status: 400 };
    }
    const res = clearAnyspellOnBuild(current, command);
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    return { ok: true, build: res.build };
  }

  if ((command as { action?: string } | null)?.action === "inscribe") {
    return {
      ok: false,
      error:
        "Inscrição de magias no grimório não está disponível neste comando (exige serviço dedicado com relógio de downtime de 24h, capacidade de páginas e bloqueio de instância ativa).",
      status: 400,
    };
  }

  const defaultListId = defaultGrimoireListId(current, progressions);
  const grimoire = cloneGrimoire(current);

  if (command.action === "rest") {
    // Long rest expires daily Anyspell preparations. Clearing a single circle
    // only removes a preparation tied to that exact circle/progression.
    if (command.circle === undefined) {
      delete grimoire.anyspellPreparations;
    } else if (command.clearPrepared && grimoire.anyspellPreparations) {
      for (const [id, prep] of Object.entries(grimoire.anyspellPreparations)) {
        if (prep.domainSlotCircle === command.circle && (!command.listId || prep.progressionId === command.listId)) {
          delete grimoire.anyspellPreparations[id];
        }
      }
      if (Object.keys(grimoire.anyspellPreparations).length === 0) delete grimoire.anyspellPreparations;
    }
    if (command.clearPrepared) {
      if (command.listId !== undefined || command.circle !== undefined) {
        const targetList = command.listId;
        const targetCircle = command.circle;
        for (const key of Object.keys(grimoire.preparedSpells!)) {
          const parsed = parseGrimoireCircleKey(key, defaultListId);
          if (!parsed) continue;
          if (targetList && parsed.listId !== targetList) continue;
          if (targetCircle !== undefined && parsed.circle !== targetCircle) continue;
          delete grimoire.preparedSpells![key];
          if (grimoire.preparedMetamagic) delete grimoire.preparedMetamagic[key];
        }
        if (grimoire.domainPreparedSpells) {
          for (const key of Object.keys(grimoire.domainPreparedSpells)) {
            const parsed = parseGrimoireCircleKey(key, defaultListId);
            if (!parsed) continue;
            if (targetList && parsed.listId !== targetList) continue;
            if (targetCircle !== undefined && parsed.circle !== targetCircle) continue;
            delete grimoire.domainPreparedSpells[key];
            if(grimoire.domainPreparedMetamagic) delete grimoire.domainPreparedMetamagic[key];
          }
        }
      } else {
        grimoire.preparedSpells = {};
        delete grimoire.preparedMetamagic;
        if (grimoire.domainPreparedSpells) grimoire.domainPreparedSpells = {};
        delete grimoire.domainPreparedMetamagic;
      }
    }
    return { ok: true, build: { ...current, grimoire } };
  }

  const summary = summarizeBuild(current);

  // Operação atômica de substituição (remover ocorrência/domínio + preparar nova magia na mesma transação)
  if (command.action === "replace") {
    const removeEntry = findCompendiumEntry(command.removeSpellId, "spell") as SpellEntry | null;
    const addEntry = findCompendiumEntry(command.addSpellId, "spell") as SpellEntry | null;
    if (!removeEntry) {
      return { ok: false, error: `Magia desconhecida no compêndio: ${command.removeSpellId}`, status: 400 };
    }
    if (!addEntry) {
      return { ok: false, error: `Magia desconhecida no compêndio: ${command.addSpellId}`, status: 400 };
    }
    const sanctErr = validateSanctified(current, addEntry);
    if (sanctErr) return sanctErr;

    const slotMode = resolveRequestedSlotKind(command);
    const unprepRes = applyGrimoireCommand(current, {
      action: "unprepare",
      spellId: command.removeSpellId,
      slotCircle: command.slotCircle,
      listId: command.listId,
      ...(slotMode === "domain"
        ? { slotKind: "domain" as const, domainSlot: true }
        : slotMode === "normal"
          ? { slotKind: "normal" as const, domainSlot: false }
          : {}),
      storageKey: command.storageKey,
      occurrenceIndex: command.occurrenceIndex,
    });
    if (!unprepRes.ok) return unprepRes;

    if (options.spentPreparedEntryIds && options.spentPreparedEntryIds.length > 0) {
      const spentErr = validateSpentPreparationMutation(
        current,
        unprepRes.build,
        options.spentPreparedEntryIds,
      );
      if (spentErr) return { ok: false, error: spentErr, status: 409 };
    }

    const prepRes = applyGrimoireCommand(
      unprepRes.build,
      {
        action: "prepare",
        spellId: command.addSpellId,
        ...(command.metamagicFeatId ? { metamagicFeatId: command.metamagicFeatId } : {}),
        slotCircle: command.slotCircle,
        listId: command.listId,
        ...(slotMode === "domain"
          ? { slotKind: "domain" as const, domainSlot: true }
          : slotMode === "normal"
            ? { slotKind: "normal" as const, domainSlot: false }
            : {}),
      },
      options,
    );
    if (!prepRes.ok) return prepRes;

    // Mantém incremento único de revisão para a operação atômica
    const nextGrimoire: CharacterGrimoire = {
      ...prepRes.build.grimoire!,
      revision: (current.grimoire?.revision ?? 0) + 1,
    };
    return { ok: true, build: { ...prepRes.build, grimoire: nextGrimoire } };
  }

  const spellEntry = findCompendiumEntry(command.spellId, "spell") as SpellEntry | null;
  if (!spellEntry) {
    return { ok: false, error: `Magia desconhecida no compêndio: ${command.spellId}`, status: 400 };
  }

  if (command.action === "learn" || command.action === "prepare") {
    const sanctErr = validateSanctified(current, spellEntry);
    if (sanctErr) return sanctErr;
  }

  if (command.action === "learn") {
    const prog = pickProgression(current, spellEntry, command.listId);
    if (!prog) {
      return { ok: false, error: "Nenhuma lista conjuradora compatível encontrada.", status: 400 };
    }
    const alignErr = validateSpellAlignmentRestrictions(current, spellEntry, prog);
    if (alignErr) return { ok: false, error: alignErr, status: 400 };
    const schoolErr = validateWizardProhibitedSchool(current, spellEntry, prog);
    if (schoolErr) return { ok: false, error: schoolErr, status: 400 };
    const circleHit = resolveSpellForProgression(spellEntry, prog, current);
    if (!circleHit) {
      return {
        ok: false,
        error: `${spellEntry.namePt} não pertence à lista de magias de ${prog.labelPt}.`,
        status: 400,
      };
    }
    const { circle } = circleHit;
    const score = summary.scores[prog.spellAbility];

    if (prog.casting === "spontaneous") {
      const cap = prog.spellsKnown?.[circle] ?? 0;
      if (cap <= 0) {
        return {
          ok: false,
          error: `Seu nível efetivo (${prog.effectiveTableLevel}º) como ${prog.labelPt} ainda não libera magias conhecidas de ${circle}º círculo.`,
          status: 400,
        };
      }
      if (score < 10 + circle) {
        return {
          ok: false,
          error: `Atributo de conjuração insuficiente (requer ${10 + circle} para o ${circle}º círculo).`,
          status: 400,
        };
      }
      if (grimoire.knownSpells!.includes(spellEntry.id)) {
        return { ok: false, error: `${spellEntry.namePt} já está nas suas magias conhecidas.`, status: 400 };
      }

      let knownAtCircle = 0;
      for (const id of grimoire.knownSpells!) {
        const existing = findCompendiumEntry(id, "spell") as SpellEntry | null;
        const existingCircle = existing
          ? resolveSpellForProgression(existing, prog, current)?.circle
          : undefined;
        if (existingCircle === circle) knownAtCircle += 1;
      }
      if (knownAtCircle >= cap) {
        return {
          ok: false,
          error: `Limite de magias conhecidas de ${circle}º círculo atingido (${knownAtCircle}/${cap}).`,
          status: 400,
        };
      }

      grimoire.knownSpells!.push(spellEntry.id);
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, circle);
      return { ok: true, build: { ...current, grimoire } };
    }

    if (prog.listId === "wizard") {
      if (grimoire.spellbook!.includes(spellEntry.id)) {
        return { ok: false, error: `${spellEntry.namePt} já está inscrita no grimório.`, status: 400 };
      }
      grimoire.spellbook!.push(spellEntry.id);
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, circle);
      return { ok: true, build: { ...current, grimoire } };
    }

    return {
      ok: false,
      error: `${prog.labelPt} tem acesso direto à lista divina completa; use Preparar em vez de Aprender.`,
      status: 400,
    };
  }

  if (command.action === "forget") {
    if (grimoire.knownSpells!.includes(spellEntry.id)) {
      grimoire.knownSpells = grimoire.knownSpells!.filter((id) => id !== spellEntry.id);
      return { ok: true, build: { ...current, grimoire } };
    }
    if (grimoire.spellbook!.includes(spellEntry.id)) {
      grimoire.spellbook = grimoire.spellbook!.filter((id) => id !== spellEntry.id);
      const targetListId = command.listId ?? "wizard";
      for (const key of Object.keys(grimoire.preparedSpells!)) {
        const parsed = parseGrimoireCircleKey(key, defaultListId);
        if (parsed && parsed.listId !== targetListId) continue;
        const previous = grimoire.preparedSpells![key]!;
        const previousMeta = grimoire.preparedMetamagic?.[key];
        if (previousMeta && grimoire.preparedMetamagic) {
          grimoire.preparedMetamagic[key] = previous.flatMap((id, i) => id === spellEntry.id ? [] : [previousMeta[i] ?? null]);
        }
        const nextList = previous.filter((id) => id !== spellEntry.id);
        if (nextList.length === 0) {
          delete grimoire.preparedSpells![key];
        } else {
          grimoire.preparedSpells![key] = nextList;
        }
      }
      return { ok: true, build: { ...current, grimoire } };
    }
    return { ok: false, error: "Magia não está registrada no grimório.", status: 400 };
  }

  if (command.action === "prepare") {
    const qty = command.quantity ?? 1;
    const slotMode = resolveRequestedSlotKind(command);
    const prog = pickProgression(current, spellEntry, command.listId, "prepared");
    if (!prog || prog.casting !== "prepared") {
      return {
        ok: false,
        error: "Este personagem não possui lista de conjuração preparada compatível.",
        status: 400,
      };
    }
    if (prog.casterLevel <= 0) {
      return {
        ok: false,
        error: `${prog.labelPt} só desbloqueia conjuração a partir do 4º nível.`,
        status: 400,
      };
    }
    const alignErr = validateSpellAlignmentRestrictions(current, spellEntry, prog);
    if (alignErr) return { ok: false, error: alignErr, status: 400 };
    const schoolErr = validateWizardProhibitedSchool(current, spellEntry, prog);
    if (schoolErr) return { ok: false, error: schoolErr, status: 400 };

    const hasDomainSlot = hasDomainSlotForProgression(current, prog);
    const circleHit = resolveSpellForProgression(spellEntry, prog, current, {
      preferDomain: slotMode === "domain",
      requireDomain: slotMode === "domain",
      forbidDomainOnly: slotMode === "normal",
    });
    if (!circleHit) {
      if (slotMode === "normal" && hasDomainSlot && findLowestDomainCircle(spellEntry, effectiveDomains(current))) {
        return {
          ok: false,
          error: `${spellEntry.namePt} é magia exclusiva de domínio e deve ser preparada no espaço de domínio.`,
          status: 400,
        };
      }
      if (slotMode === "domain") {
        return {
          ok: false,
          error: `${spellEntry.namePt} não pertence aos seus domínios divinos.`,
          status: 400,
        };
      }
      return {
        ok: false,
        error: `${spellEntry.namePt} não pertence à lista de ${prog.labelPt}${effectiveDomains(current).length > 0 ? " nem aos seus domínios" : ""}.`,
        status: 400,
      };
    }

    let spellCircle = circleHit.circle;
    const targetCircle = command.slotCircle ?? spellCircle;
    if (targetCircle < spellCircle) {
      return {
        ok: false,
        error: `${spellEntry.namePt} (${spellCircle}º círculo) não pode ser preparada em espaço de ${targetCircle}º círculo.`,
        status: 400,
      };
    }
    const score = summary.scores[prog.spellAbility];
    const cap = computeCircleSlotCapacity(prog, score, hasDomainSlot, targetCircle);

    if (!cap.abilityEligible) {
      return {
        ok: false,
        error: `Atributo de conjuração insuficiente (requer ${10 + targetCircle} para preparar no ${targetCircle}º círculo).`,
        status: 400,
      };
    }
    if (
      prog.listId === "wizard" &&
      spellCircle > 0 &&
      !grimoire.spellbook!.includes(spellEntry.id) &&
      !current.spells.includes(spellEntry.id)
    ) {
      return {
        ok: false,
        error: `Inscreva ${spellEntry.namePt} no grimório do Mago antes de prepará-la.`,
        status: 400,
      };
    }

    if (cap.totalCap <= 0) {
      return {
        ok: false,
        error: `Você não possui espaços diários disponíveis no ${targetCircle}º círculo.`,
        status: 400,
      };
    }

    const useDomainSlot =
      slotMode === "domain" ||
      (slotMode === "auto" && hasDomainSlot && circleHit.viaDomain);

    let domainMeta: import("@/lib/rules/types").PreparedDomainMetamagicTag | undefined;
    if (command.metamagicFeatId) {
      const reason = validateDurationMetamagic(current.feats, spellEntry.id, command.metamagicFeatId);
      if (reason) return {ok:false,error:reason,status:400};
      if (useDomainSlot) {
        const nativeCircle=targetCircle-metamagicSlotAdjustment(command.metamagicFeatId);
        const source=findDomainSpellCircle(spellEntry,effectiveDomains(current),nativeCircle);
        if (!source || prog.caster!=="divine" || !hasDomainSlot) return {ok:false,error:"Exige magia de domínio autorizado no círculo nativo e espaço ajustado exato",status:400};
        spellCircle=source.circle;
        domainMeta={spellId:spellEntry.id,featId:command.metamagicFeatId,nativeCircle,domainId:source.domainId};
      } else if (circleHit.viaDomain) {
        return {ok:false,error:"Preparo metamágico de domínio exige o espaço reservado",status:400};
      }
      if (targetCircle !== spellCircle + metamagicSlotAdjustment(command.metamagicFeatId)) {
        return {ok:false,error:"O preparo metamágico exige o círculo ajustado exato",status:400};
      }
    }
    const canonicalKey = canonicalGrimoireCircleKey(progressions.length, prog.listId, targetCircle);

    if (useDomainSlot) {
      if (cap.domainCap <= 0 || !hasDomainSlot || targetCircle < 1) {
        return {
          ok: false,
          error: "Espaços de domínio só estão disponíveis para Clérigos a partir do 1º círculo.",
          status: 400,
        };
      }
      if (qty > 1) {
        return {
          ok: false,
          error: "Cada círculo possui apenas 1 espaço reservado de domínio.",
          status: 400,
        };
      }
      if (!command.metamagicFeatId) {
        if (options.strictExactDomainCircle) {
          const exactDomainSource = findDomainSpellCircle(
            spellEntry,
            effectiveDomains(current),
            targetCircle,
          );
          if (!exactDomainSource) {
            const lowestDom = findLowestDomainCircle(spellEntry, effectiveDomains(current));
            return {
              ok: false,
              error: lowestDom
                ? `${spellEntry.namePt} é magia de domínio do ${lowestDom.circle}º círculo e só pode ser preparada no espaço de domínio do ${lowestDom.circle}º círculo (ou em círculo superior com metamagia compatível ajustada).`
                : `${spellEntry.namePt} não pertence aos seus domínios divinos no ${targetCircle}º círculo.`,
              status: 400,
            };
          }
          spellCircle = exactDomainSource.circle;
        } else if (!circleHit.viaDomain) {
          const inAnyDomain = findLowestDomainCircle(spellEntry, effectiveDomains(current));
          if (!inAnyDomain || inAnyDomain.circle > targetCircle) {
            return {
              ok: false,
              error: `${spellEntry.namePt} não pertence aos seus domínios divinos no ${targetCircle}º círculo.`,
              status: 400,
            };
          }
        }
      }
      grimoire.domainPreparedSpells = { ...(grimoire.domainPreparedSpells ?? {}) };
      const existingDomain = findDomainPreparedForProgressionCircle(
        grimoire.domainPreparedSpells,
        prog.listId,
        targetCircle,
        defaultListId,
      );
      if (existingDomain) {
        return {
          ok: false,
          error: `O espaço de domínio do ${targetCircle}º círculo já está preenchido.`,
          status: 400,
        };
      }
      // Fichas legadas podiam guardar a reserva de domínio no array normal.
      // Não crie uma segunda reserva antes de reorganizar a ocorrência antiga.
      const legacyNormals=collectPreparedForProgressionCircle(grimoire.preparedSpells,prog.listId,targetCircle,defaultListId);
      const legacyDomainUsed=legacyNormals.length>cap.normalCap || legacyNormals.some(ref=>{
        const definition=findCompendiumEntry(ref.spellId,"spell") as SpellEntry|null;
        return definition && definition.levelsByList[prog.listId]===undefined && findLowestDomainCircle(definition,effectiveDomains(current))!==null;
      });
      if(legacyDomainUsed) return {ok:false,error:"Há preparo legado de domínio no círculo. Remova/reorganize essa ocorrência antes de preparar a reserva explícita.",status:409};
      grimoire.domainPreparedSpells[canonicalKey] = spellEntry.id;
      if(domainMeta) {
        grimoire.domainPreparedMetamagic ??= {};
        grimoire.domainPreparedMetamagic[canonicalKey]=domainMeta;
      } else if(grimoire.domainPreparedMetamagic) {
        delete grimoire.domainPreparedMetamagic[canonicalKey];
      }
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, spellCircle);
      return { ok: true, build: { ...current, grimoire } };
    }

    // Capacidade normal estritamente independente do espaço reservado de domínio
    const existingNormals = collectPreparedForProgressionCircle(
      grimoire.preparedSpells,
      prog.listId,
      targetCircle,
      defaultListId,
    );
    const existingCount = existingNormals.length;

    if (existingCount > cap.normalCap) {
      return {
        ok: false,
        error: `O ${targetCircle}º círculo (${prog.labelPt}) está sobreocupado (${existingCount}/${cap.normalCap} espaços normais). Remova ${existingCount - cap.normalCap} magia(s) antes de preparar outra.`,
        status: 400,
      };
    }

    if (existingCount + qty > cap.normalCap) {
      const remainingFree = Math.max(0, cap.normalCap - existingCount);
      return {
        ok: false,
        error:
          remainingFree === 0
            ? `Todos os espaços normais do ${targetCircle}º círculo (${prog.labelPt}) já estão preenchidos (${existingCount}/${cap.normalCap}).`
            : `Apenas ${remainingFree} espaço(s) normal(is) livre(s) no ${targetCircle}º círculo (${prog.labelPt}); impossível preparar ${qty} cópias.`,
        status: 400,
      };
    }

    const writeKey =
      existingNormals[0]?.storageKey ?? canonicalKey;
    const currentList = grimoire.preparedSpells![writeKey] ?? [];
    if (command.metamagicFeatId || grimoire.preparedMetamagic?.[writeKey]) {
      grimoire.preparedMetamagic ??= {};
      const previousTags = grimoire.preparedMetamagic[writeKey] ?? [];
      grimoire.preparedMetamagic[writeKey] = [
        ...currentList.map((id, idx) => previousTags[idx]?.spellId === id ? previousTags[idx] : null),
        ...Array.from({length:qty}, () => command.metamagicFeatId ? {spellId: spellEntry.id, featId: command.metamagicFeatId, nativeCircle: spellCircle} : null),
      ];
    }
    grimoire.preparedSpells![writeKey] = [
      ...currentList,
      ...Array.from({ length: qty }, () => spellEntry.id),
    ];
    grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, spellCircle);
    return { ok: true, build: { ...current, grimoire } };
  }

  if (command.action === "unprepare") {
    const qty = command.quantity ?? 1;
    const slotMode = resolveRequestedSlotKind(command);

    // Resolve progressão alvo: explícita se informada; backcompat apenas se unívoco
    const targetListId: string | null = command.listId ?? null;
    if (targetListId) {
      const validProg = progressions.some((p) => p.listId === targetListId);
      if (!validProg) {
        return { ok: false, error: `Lista conjuradora não encontrada: ${targetListId}`, status: 400 };
      }
    }

    const tryRemoveDomain = (listFilter: string | null): boolean => {
      if (!grimoire.domainPreparedSpells) return false;
      const matches = Object.entries(grimoire.domainPreparedSpells).filter(([k, id]) => {
        if (id !== spellEntry.id) return false;
        const parsed = parseGrimoireCircleKey(k, defaultListId);
        if (!parsed || parsed.circle !== command.slotCircle) return false;
        if (listFilter && parsed.listId !== listFilter) return false;
        if (command.storageKey && k !== command.storageKey) return false;
        return true;
      });
      if (matches.length === 0) return false;
      const [hitKey] = matches[0]!;
      delete grimoire.domainPreparedSpells[hitKey];
      if(grimoire.domainPreparedMetamagic) delete grimoire.domainPreparedMetamagic[hitKey];
      if (isAnyspellSpellId(spellEntry.id) && grimoire.anyspellPreparations) {
        const parsed = parseGrimoireCircleKey(hitKey, defaultListId);
        if (parsed) delete grimoire.anyspellPreparations[anyspellDomainEntryId(parsed.listId, spellEntry.id)];
        if (Object.keys(grimoire.anyspellPreparations).length === 0) delete grimoire.anyspellPreparations;
      }
      return true;
    };

    if (slotMode === "domain") {
      if (qty > 1) {
        return { ok: false, error: "Espaço de domínio comporta apenas 1 magia.", status: 400 };
      }
      if (tryRemoveDomain(targetListId)) {
        return { ok: true, build: { ...current, grimoire } };
      }
      return { ok: false, error: "Magia não está preparada no espaço de domínio deste círculo.", status: 400 };
    }

    // Coleta todas as ocorrências normais compatíveis
    const matchingLists = new Set<string>();
    const allRefs: { listId: string; storageKey: string; occurrenceIndex: number; spellId: string }[] = [];

    for (const [storageKey, list] of Object.entries(grimoire.preparedSpells ?? {})) {
      const parsed = parseGrimoireCircleKey(storageKey, defaultListId);
      if (!parsed || parsed.circle !== command.slotCircle) continue;
      if (targetListId && parsed.listId !== targetListId) continue;
      if (command.storageKey && storageKey !== command.storageKey) continue;
      list.forEach((id, occurrenceIndex) => {
        if (id === spellEntry.id) {
          matchingLists.add(parsed.listId);
          allRefs.push({ listId: parsed.listId, storageKey, occurrenceIndex, spellId: id });
        }
      });
    }

    if (!targetListId && matchingLists.size > 1) {
      return {
        ok: false,
        error: `Magia preparada em múltiplas classes no ${command.slotCircle}º círculo. Informe a classe (listId) para remover sem ambiguidade.`,
        status: 400,
      };
    }

    if (allRefs.length === 0) {
      // Backcompat somente quando slotMode === "auto" (nunca quando slotKind === "normal" explícito)
      if (slotMode === "auto" && tryRemoveDomain(targetListId)) {
        return { ok: true, build: { ...current, grimoire } };
      }
      return { ok: false, error: "Magia não está preparada neste círculo.", status: 400 };
    }

    if (command.occurrenceIndex !== undefined) {
      if (qty > 1) {
        return { ok: false, error: "Remoção por ocorrência específica suporta quantidade 1.", status: 400 };
      }
      const exactRef = command.storageKey
        ? allRefs.find(
            (r) => r.storageKey === command.storageKey && r.occurrenceIndex === command.occurrenceIndex,
          )
        : (() => {
            const resolvedListId = targetListId ?? [...matchingLists][0]!;
            const fullCircleRefs = collectPreparedForProgressionCircle(
              grimoire.preparedSpells,
              resolvedListId,
              command.slotCircle,
              defaultListId,
            );
            const atPos = fullCircleRefs[command.occurrenceIndex];
            if (!atPos || atPos.spellId !== spellEntry.id) return undefined;
            return {
              listId: resolvedListId,
              storageKey: atPos.storageKey,
              occurrenceIndex: atPos.occurrenceIndex,
              spellId: atPos.spellId,
            };
          })();

      if (!exactRef) {
        return {
          ok: false,
          error: "A ocorrência selecionada não corresponde à magia informada.",
          status: 400,
        };
      }
      const list = grimoire.preparedSpells![exactRef.storageKey]!;
      grimoire.preparedMetamagic?.[exactRef.storageKey]?.splice(exactRef.occurrenceIndex, 1);
      const nextList = [
        ...list.slice(0, exactRef.occurrenceIndex),
        ...list.slice(exactRef.occurrenceIndex + 1),
      ];
      if (nextList.length === 0) {
        delete grimoire.preparedSpells![exactRef.storageKey];
      } else {
        grimoire.preparedSpells![exactRef.storageKey] = nextList;
      }
      return { ok: true, build: { ...current, grimoire } };
    }

    if (allRefs.length < qty) {
      return {
        ok: false,
        error: `Apenas ${allRefs.length} cópia(s) preparada(s) de ${spellEntry.namePt} neste círculo; impossível remover ${qty}.`,
        status: 400,
      };
    }

    // Remove as últimas `qty` ocorrências de forma atômica (ordem decrescente de índice preserva offsets)
    const toRemove = allRefs.slice(allRefs.length - qty).sort((a, b) => b.occurrenceIndex - a.occurrenceIndex);
    for (const ref of toRemove) {
      const list = grimoire.preparedSpells![ref.storageKey]!;
      list.splice(ref.occurrenceIndex, 1);
      grimoire.preparedMetamagic?.[ref.storageKey]?.splice(ref.occurrenceIndex, 1);
      if (list.length === 0) {
        delete grimoire.preparedSpells![ref.storageKey];
      }
    }
    return { ok: true, build: { ...current, grimoire } };
  }

  return { ok: false, error: "Ação de grimório desconhecida.", status: 400 };
}

export async function executeCharacterGrimoireCommand(
  userId: string,
  characterId: string,
  command: GrimoireCommand,
): Promise<OwnedBuildResult> {
  // Defesa em profundidade: bloqueia comando "inscribe" antes de chamar updateOwnedBuild/writeBuildAndSnapshot
  // (que também replica snapshots de Arena legacy ativa).
  if ((command as { action?: string } | null)?.action === "inscribe") {
    return {
      ok: false,
      error:
        "Inscrição de magias no grimório não está disponível na rota legada (exige serviço dedicado com relógio de downtime, capacidade de páginas e bloqueio de instância ativa).",
      status: 400,
    };
  }
  return updateOwnedBuild(userId, characterId, (current) =>
    applyGrimoireCommand(current, command),
  );
}
