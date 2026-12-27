import { abilityModifier } from "../../character";
import {
  SAVE_LABEL,
  effectiveSaveBreakdownDetailed,
  immunityReasonForSave,
  type SaveContext,
} from "../../checks";
import { effectiveAbilityScore } from "../../combat/maneuvers";
import { penetrationBonus, spellFocusBonus } from "../../combat/feats";
import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import { combatantElevationFeet, isCombatThreatenedBy } from "../../terrain";
import { canCastSpellInCurrentForm } from "../../transformation";
import type {
  Ability,
  CombatRuleVersion,
  CombatState,
  Combatant,
  DamageType,
  DieRoll,
  RollModifier,
  SaveType,
} from "../../types";
import {
  ENERGY_PROTECTION_LABEL_PT,
  effectiveEnergyResistanceForType,
  hasSpellImmunityAgainst,
} from "../p1a-rules";
import { activeNegativeLevels, effectiveSpellResistance } from "../p1b-rules";
import { canonicalizeR2SpellId, getR2SpellSpec, isR2InflictMassSpellId, isR2SpellId } from "./specs";
import type {
  R2AooAndAntimagicContract,
  R2AuthoritativeD20Roll,
  R2AuthoritativeDiceRoll,
  R2AuthoritativeSaveRoll,
  R2CastOriginRequest,
  R2EnergyAbsorptionDelta,
  R2PlannedEvent,
  R2SaveResolutionRecord,
  R2SpellSpec,
  R2SrResolutionRecord,
  R2ValidatedOrigin,
  R2ValidationErrorCode,
  R2ValidationFailure,
} from "./types";

export function r2Failure(
  code: R2ValidationErrorCode,
  error: string,
  aooContract?: R2AooAndAntimagicContract,
): R2ValidationFailure {
  return {
    ok: false,
    status: code === "CASTER_IN_ANTIMAGIC" || code === "FORM_BLOCKS_CASTING" ? "blocked" : "invalid",
    code,
    error,
    shouldSpendSlot: false,
    shouldSpendAction: false,
    events: [],
    ...(aooContract ? { aooContract } : {}),
  };
}

export function hasIdInCollection(
  collection: ReadonlySet<string> | readonly string[] | undefined,
  id: string,
): boolean {
  if (!collection) return false;
  if (collection instanceof Set) return collection.has(id);
  return (collection as readonly string[]).includes(id);
}

/**
 * Proteção pura de idempotência contra duplo clique/retry antes de qualquer efeito ou gasto de slot.
 */
export function checkR2Idempotency(
  actionId: string | undefined,
  processedActionIds: ReadonlySet<string> | readonly string[] | undefined,
): R2ValidationFailure | null {
  if (!actionId || !processedActionIds) return null;
  if (hasIdInCollection(processedActionIds, actionId)) {
    return r2Failure(
      "DUPLICATE_ACTION",
      `Ação ${actionId} já foi processada; tentativa repetida ignorada sem duplicar dano ou gastar espaço novamente.`,
    );
  }
  return null;
}

export function isCasterAbleToCast(actor: Combatant): string | null {
  if (hasCondition(actor, "dead") || actor.hp <= -10) {
    return `${actor.name} está morto e não pode conjurar magias.`;
  }
  if (
    hasCondition(actor, "unconscious") ||
    hasCondition(actor, "paralyzed") ||
    hasCondition(actor, "petrified") ||
    hasCondition(actor, "stunned") ||
    hasCondition(actor, "dazed") ||
    hasCondition(actor, "sleeping") ||
    hasCondition(actor, "dying")
  ) {
    return `${actor.name} está incapacitado e não pode conjurar magias.`;
  }
  return null;
}

/**
 * Avalia o contrato de Campo Antimagia e Ataques de Oportunidade / Conjuração Defensiva
 * sem duplicar o loop de AoO do motor canônico.
 */
export function evaluateR2AooAndAntimagicContract(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  spellCircle: number,
  defensive = false,
): R2AooAndAntimagicContract {
  const casterInAntimagic = hasAntimagicSuppressionAt(state, actor);
  const threatenedByIds: string[] = [];
  for (const enemy of state.combatants) {
    if (enemy.team === actor.team) continue;
    if (hasCondition(enemy, "dead") || enemy.hp <= 0) continue;
    if (
      hasCondition(enemy, "unconscious") ||
      hasCondition(enemy, "paralyzed") ||
      hasCondition(enemy, "stunned") ||
      hasCondition(enemy, "dazed") ||
      hasCondition(enemy, "petrified") ||
      hasCondition(enemy, "sleeping")
    ) {
      continue;
    }
    const meleeReach = Math.max(
      enemy.reachFeet ?? 5,
      ...enemy.attacks
        .filter((a) => a.kind === "melee" || a.kind === "natural")
        .map((a) => a.reachFeet ?? 5),
    );
    if (
      meleeReach > 0 &&
      isCombatThreatenedBy(
        state,
        actor.position,
        actor.size,
        enemy.position,
        enemy.size,
        meleeReach,
        combatantElevationFeet(state.map, actor),
        combatantElevationFeet(state.map, enemy),
      )
    ) {
      threatenedByIds.push(enemy.id);
    }
  }
  const threatened = threatenedByIds.length > 0;
  return {
    casterInAntimagic,
    threatenedByIds,
    provokesAoo: threatened && !defensive,
    defensiveRequested: defensive,
    defensiveConcentrationDc: 15 + Math.max(0, Math.floor(spellCircle)),
    requiresDefensiveConcentrationCheck: threatened && defensive,
    handledByCanonicalEngineGate: true,
  };
}

/**
 * Valida origem completa da conjuração (lista, círculo, slot exato, domínio, Anyspell,
 * conversão espontânea de Inflict somente quando autorizada, atributo mínimo, forma e NC efetivo).
 */
export function validateR2CastOrigin(
  state: Pick<CombatState, "map" | "combatants">,
  actor: Combatant,
  rawSpellId: string,
  originReq: R2CastOriginRequest = {},
  defensive = false,
): { ok: true; origin: R2ValidatedOrigin; aooContract: R2AooAndAntimagicContract } | R2ValidationFailure {
  const canonical = canonicalizeR2SpellId(rawSpellId);
  if (!isR2SpellId(canonical)) {
    return r2Failure("UNKNOWN_R2_SPELL", `Magia não pertence ao lote R2: ${rawSpellId}.`);
  }
  const spec = getR2SpellSpec(canonical);

  const incapacitationErr = isCasterAbleToCast(actor);
  if (incapacitationErr) {
    return r2Failure("CASTER_INCAPACITATED", incapacitationErr);
  }

  const formCheck = canCastSpellInCurrentForm(actor);
  if (!formCheck.allowed) {
    return r2Failure(
      "FORM_BLOCKS_CASTING",
      formCheck.reason ?? `A forma atual de ${actor.name} impede conjurar ${spec.namePt}.`,
    );
  }

  const castMode =
    originReq.castMode ??
    (actor.spellcasting === "spontaneous" && !originReq.preparedEntryId
      ? "spontaneous-slot"
      : "prepared");

  // --- Caso 1: Conversão espontânea clerical para Inflict Wounds, Mass ---
  if (castMode === "spontaneous-inflict-conversion") {
    if (!isR2InflictMassSpellId(spec.id)) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        `${spec.namePt} não é elegível para conversão espontânea de Infligir Ferimentos.`,
      );
    }
    const channelsNegative =
      actor.turnUndeadMode === "rebuke" && originReq.allowSpontaneousInflictConversion !== false;
    if (!channelsNegative) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        `${actor.name} não canaliza energia negativa (repreensão de mortos-vivos) e não pode converter magias espontaneamente em ${spec.namePt}.`,
      );
    }
    if (actor.alignment?.endsWith("B")) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        `Clérigo de tendência Bondosa (${actor.alignment}) não pode converter magias espontaneamente em ${spec.namePt}.`,
      );
    }
    const clericProg = actor.casterProgressions?.find(
      (p) => p.listId === "cleric" && p.caster === "divine" && p.casting === "prepared",
    );
    if (!clericProg) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${actor.name} não possui progressão divina preparada de Clérigo para conversão espontânea de ${spec.namePt}.`,
      );
    }
    if (!originReq.preparedEntryId) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `Conversão espontânea para ${spec.namePt} exige identificar exatamente o espaço preparado sacrificado.`,
      );
    }
    const sacrificed = actor.preparedEntries?.find((e) => e.entryId === originReq.preparedEntryId);
    if (!sacrificed || sacrificed.spent) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `Espaço preparado ${originReq.preparedEntryId} indisponível ou já gasto.`,
      );
    }
    if (sacrificed.progressionId !== "cleric") {
      return r2Failure(
        "INVALID_ORIGIN",
        `Conversão espontânea de Clérigo não pode sacrificar preparo da lista ${sacrificed.progressionId}.`,
      );
    }
    if (sacrificed.domainRestricted || sacrificed.viaAnyspell || sacrificed.preparedMetamagic) {
      return r2Failure(
        "SPONTANEOUS_CONVERSION_FORBIDDEN",
        "Conversão espontânea clerical não pode sacrificar espaço de domínio, Anyspell ou preparo metamágico.",
      );
    }
    const nativeCircle = spec.levelsByList.cleric;
    if (nativeCircle === undefined || sacrificed.circle < nativeCircle) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} requer sacrificar um espaço normal de Clérigo de ${nativeCircle}º círculo ou superior (recebido: ${sacrificed.circle}º).`,
      );
    }
    if (sacrificed.circle > clericProg.maxUnlockedCircle || nativeCircle > clericProg.maxUnlockedCircle) {
      return r2Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Círculo ${nativeCircle}º não desbloqueado na progressão de Clérigo (máx. ${clericProg.maxUnlockedCircle}º).`,
      );
    }
    const abilityScore = effectiveAbilityScore(actor, clericProg.spellAbility);
    if (abilityScore < 10 + nativeCircle) {
      return r2Failure(
        "ABILITY_TOO_LOW",
        `Atributo de conjuração insuficiente (${clericProg.spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}) para ${spec.namePt}.`,
      );
    }
    const rawCl = originReq.casterLevelOverride ?? clericProg.casterLevel;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, Math.floor(rawCl) - neg);
    const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return r2Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        aooContract,
      );
    }
    const abMod = abilityModifier(abilityScore);
    const focus = spellFocusBonus(actor, spec.school);
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "spontaneous-inflict-conversion",
        listId: "cleric",
        effectiveCircle: nativeCircle,
        slotCircleSpent: sacrificed.circle,
        spellAbility: clericProg.spellAbility,
        rawCasterLevel: Math.floor(rawCl),
        negativeLevelPenalty: neg,
        effectiveCasterLevel: effectiveCl,
        saveDc: 10 + nativeCircle + abMod + focus,
        dcBreakdown: {
          base: 10,
          spellCircle: nativeCircle,
          abilityModifier: abMod,
          spellFocusBonus: focus,
        },
        preparedEntryId: sacrificed.entryId,
        sacrificedSpellId: sacrificed.spellId,
        domainRestricted: false,
        viaAnyspell: false,
        dmmEligible: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // --- Caso 2: Conjurador Espontâneo (Feiticeiro / Bardo) ---
  if (castMode === "spontaneous-slot") {
    const prog =
      (originReq.progressionListId
        ? actor.casterProgressions?.find((p) => p.listId === originReq.progressionListId)
        : actor.casterProgressions?.find((p) => p.casting === "spontaneous")) ?? undefined;
    const listId = originReq.progressionListId ?? prog?.listId ?? actor.classId;
    if (!listId) {
      return r2Failure("INVALID_ORIGIN", `Progressão espontânea não informada para ${spec.namePt}.`);
    }
    const nativeCircle = spec.levelsByList[listId];
    if (nativeCircle === undefined) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} não pertence à lista conjuradora ${listId}.`,
      );
    }
    const knowsSpell = actor.spells.some((s) => canonicalizeR2SpellId(s.id) === spec.id);
    if (!knowsSpell) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `${actor.name} não conhece ${spec.namePt} na lista espontânea.`,
      );
    }
    const slotCircle = originReq.spontaneousSlotCircle ?? nativeCircle;
    if (slotCircle < nativeCircle) {
      return r2Failure(
        "INVALID_ORIGIN",
        `Espaço de ${slotCircle}º círculo é inferior ao círculo mínimo (${nativeCircle}º) de ${spec.namePt} para ${listId}.`,
      );
    }
    const slot = actor.spellSlots.find((s) => s.level === slotCircle && s.remaining > 0);
    if (!slot) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `${actor.name} não possui espaço livre de ${slotCircle}º círculo para ${spec.namePt}.`,
      );
    }
    if (prog && slotCircle > prog.maxUnlockedCircle) {
      return r2Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Círculo ${slotCircle}º acima do máximo desbloqueado (${prog.maxUnlockedCircle}º) para ${listId}.`,
      );
    }
    const spellAbility: Ability = prog?.spellAbility ?? actor.spellAbility;
    const abilityScore = effectiveAbilityScore(actor, spellAbility);
    if (abilityScore < 10 + nativeCircle) {
      return r2Failure(
        "ABILITY_TOO_LOW",
        `Atributo de conjuração insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}) para ${spec.namePt}.`,
      );
    }
    const rawCl = originReq.casterLevelOverride ?? prog?.casterLevel ?? actor.casterLevel;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, Math.floor(rawCl) - neg);
    const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return r2Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        aooContract,
      );
    }
    const abMod = abilityModifier(abilityScore);
    const focus = spellFocusBonus(actor, spec.school);
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "spontaneous-slot",
        listId,
        effectiveCircle: nativeCircle,
        slotCircleSpent: slotCircle,
        spellAbility,
        rawCasterLevel: Math.floor(rawCl),
        negativeLevelPenalty: neg,
        effectiveCasterLevel: effectiveCl,
        saveDc: 10 + nativeCircle + abMod + focus,
        dcBreakdown: {
          base: 10,
          spellCircle: nativeCircle,
          abilityModifier: abMod,
          spellFocusBonus: focus,
        },
        domainRestricted: false,
        viaAnyspell: false,
        dmmEligible: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // --- Caso 3: Conjurador Preparado (Clérigo, Druida, Mago, Algoz, Anyspell) ---
  const hasAuthEntries = Array.isArray(actor.preparedEntries) && actor.preparedEntries.length > 0;
  const entry = originReq.preparedEntryId
    ? actor.preparedEntries?.find((e) => e.entryId === originReq.preparedEntryId)
    : hasAuthEntries
      ? actor.preparedEntries?.find(
          (e) =>
            canonicalizeR2SpellId(e.spellId) === spec.id &&
            !e.spent &&
            !e.viaAnyspell &&
            !e.preparedMetamagic &&
            !e.domainRestricted,
        ) ??
        actor.preparedEntries?.find(
          (e) =>
            canonicalizeR2SpellId(e.spellId) === spec.id &&
            !e.spent &&
            !e.viaAnyspell &&
            !e.preparedMetamagic,
        )
      : undefined;

  if (originReq.preparedEntryId && !entry) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `Preparação ${originReq.preparedEntryId} não encontrada para ${actor.name}.`,
    );
  }
  if ((hasAuthEntries || originReq.requireExactPreparedEntry) && !entry) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `${actor.name} não possui preparação disponível de ${spec.namePt}.`,
    );
  }

  if (entry) {
    if (entry.spent) {
      return r2Failure(
        "PREPARED_ENTRY_UNAVAILABLE",
        `Preparação ${entry.entryId} de ${spec.namePt} já foi gasta.`,
      );
    }
    const entryCanonical = canonicalizeR2SpellId(entry.spellId);
    if (entryCanonical !== spec.id) {
      return r2Failure(
        "INVALID_ORIGIN",
        `Preparação ${entry.entryId} contém ${entry.spellId}, não ${spec.id}.`,
      );
    }

    if (entry.viaAnyspell) {
      const anyMeta = entry.viaAnyspell;
      const arcaneCircle = spec.levelsByList[anyMeta.arcaneListId];
      if (arcaneCircle === undefined) {
        return r2Failure(
          "INVALID_ORIGIN",
          `${spec.namePt} não pertence à lista arcana ${anyMeta.arcaneListId} (Anyspell).`,
        );
      }
      if (anyMeta.arcaneCircle !== arcaneCircle) {
        return r2Failure(
          "INVALID_ORIGIN",
          `Círculo arcano incompatível em Anyspell (${anyMeta.arcaneCircle}º vs ${arcaneCircle}º esperado).`,
        );
      }
      const spellAbility: Ability = anyMeta.spellAbility;
      const abilityScore = effectiveAbilityScore(actor, spellAbility);
      if (abilityScore < 10 + arcaneCircle) {
        return r2Failure(
          "ABILITY_TOO_LOW",
          `Atributo insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + arcaneCircle}) para conjurar ${spec.namePt} via Anyspell.`,
        );
      }
      const rawCl = originReq.casterLevelOverride ?? anyMeta.casterLevel;
      const neg = activeNegativeLevels(actor);
      const effectiveCl = Math.max(1, Math.floor(rawCl) - neg);
      const aooContract = evaluateR2AooAndAntimagicContract(state, actor, arcaneCircle, defensive);
      if (aooContract.casterInAntimagic) {
        return r2Failure(
          "CASTER_IN_ANTIMAGIC",
          `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
          aooContract,
        );
      }
      const abMod = abilityModifier(abilityScore);
      const focus = spellFocusBonus(actor, spec.school);
      return {
        ok: true,
        origin: {
          spellId: spec.id,
          castMode: "prepared",
          listId: anyMeta.arcaneListId,
          effectiveCircle: arcaneCircle,
          slotCircleSpent: entry.circle,
          spellAbility,
          rawCasterLevel: Math.floor(rawCl),
          negativeLevelPenalty: neg,
          effectiveCasterLevel: effectiveCl,
          saveDc: 10 + arcaneCircle + abMod + focus,
          dcBreakdown: {
            base: 10,
            spellCircle: arcaneCircle,
            abilityModifier: abMod,
            spellFocusBonus: focus,
          },
          preparedEntryId: entry.entryId,
          domainRestricted: true,
          viaAnyspell: true,
          anyspellArcaneSpellFailurePercent: anyMeta.hasSomaticComponent
            ? (actor.arcaneSpellFailurePercent ?? 0)
            : 0,
          dmmEligible: false,
          snapshotPolicy: "encounter-frozen-snapshot",
        },
        aooContract,
      };
    }

    const prog = actor.casterProgressions?.find((p) => p.listId === entry!.progressionId);
    if (actor.casterProgressions?.length && !prog) {
      return r2Failure(
        "INVALID_ORIGIN",
        `Progressão ${entry.progressionId} não existe na ficha de ${actor.name}.`,
      );
    }

    let nativeCircle: number | undefined;
    let resolvedListId = entry.progressionId;
    if (entry.domainRestricted) {
      const explicitDomain = originReq.domainId;
      if (explicitDomain) {
        nativeCircle = spec.levelsByList[explicitDomain];
        resolvedListId = explicitDomain;
      } else {
        // Verifica se existe ao menos um domínio no SRD onde esta magia existe no círculo nativo/slot.
        const domainMatches = Object.entries(spec.levelsByList).filter(([k, lvl]) =>
          k.startsWith("domain:") &&
          (entry!.nativeDomainCircle !== undefined ? lvl === entry!.nativeDomainCircle : lvl <= entry!.circle),
        );
        if (domainMatches.length > 0) {
          resolvedListId = domainMatches[0]![0];
          nativeCircle = domainMatches[0]![1];
        }
      }
      if (nativeCircle === undefined) {
        return r2Failure(
          "INVALID_ORIGIN",
          `${spec.namePt} não é elegível para espaço de domínio${originReq.domainId ? ` (${originReq.domainId})` : ""}.`,
        );
      }
    } else {
      nativeCircle = spec.levelsByList[entry.progressionId];
      if (nativeCircle === undefined) {
        return r2Failure(
          "INVALID_ORIGIN",
          `${spec.namePt} não pertence à lista ${entry.progressionId}.`,
        );
      }
    }

    if (entry.circle < nativeCircle) {
      return r2Failure(
        "INVALID_ORIGIN",
        `${spec.namePt} exige espaço de ${nativeCircle}º círculo ou superior em ${resolvedListId} (preparo em ${entry.circle}º).`,
      );
    }
    if (prog && entry.circle > prog.maxUnlockedCircle) {
      return r2Failure(
        "CIRCLE_NOT_UNLOCKED",
        `Espaço de ${entry.circle}º círculo excede o máximo desbloqueado (${prog.maxUnlockedCircle}º) em ${prog.listId}.`,
      );
    }

    const spellAbility: Ability = prog?.spellAbility ?? actor.spellAbility;
    const abilityScore = effectiveAbilityScore(actor, spellAbility);
    if (abilityScore < 10 + nativeCircle) {
      return r2Failure(
        "ABILITY_TOO_LOW",
        `Atributo insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}) para conjurar ${spec.namePt}.`,
      );
    }

    const rawCl = originReq.casterLevelOverride ?? prog?.casterLevel ?? actor.casterLevel;
    const neg = activeNegativeLevels(actor);
    const effectiveCl = Math.max(1, Math.floor(rawCl) - neg);
    const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
    if (aooContract.casterInAntimagic) {
      return r2Failure(
        "CASTER_IN_ANTIMAGIC",
        `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
        aooContract,
      );
    }
    const abMod = abilityModifier(abilityScore);
    const focus = spellFocusBonus(actor, spec.school);
    return {
      ok: true,
      origin: {
        spellId: spec.id,
        castMode: "prepared",
        listId: resolvedListId,
        effectiveCircle: nativeCircle,
        slotCircleSpent: entry.circle,
        spellAbility,
        rawCasterLevel: Math.floor(rawCl),
        negativeLevelPenalty: neg,
        effectiveCasterLevel: effectiveCl,
        saveDc: 10 + nativeCircle + abMod + focus,
        dcBreakdown: {
          base: 10,
          spellCircle: nativeCircle,
          abilityModifier: abMod,
          spellFocusBonus: focus,
        },
        preparedEntryId: entry.entryId,
        domainRestricted: entry.domainRestricted,
        viaAnyspell: false,
        dmmEligible: false,
        snapshotPolicy: "encounter-frozen-snapshot",
      },
      aooContract,
    };
  }

  // Fallback somente para combatentes legados/sintéticos sem `preparedEntries`
  const listId = originReq.progressionListId ?? actor.casterProgressions?.[0]?.listId ?? actor.classId;
  if (!listId) {
    return r2Failure("INVALID_ORIGIN", `Lista conjuradora não identificada para ${actor.name}.`);
  }
  const nativeCircle = spec.levelsByList[listId];
  if (nativeCircle === undefined) {
    return r2Failure(
      "INVALID_ORIGIN",
      `${spec.namePt} não pertence à lista ${listId}.`,
    );
  }
  const legacySpell = actor.spells.find((s) => canonicalizeR2SpellId(s.id) === spec.id && s.remaining > 0);
  if (!legacySpell) {
    return r2Failure(
      "PREPARED_ENTRY_UNAVAILABLE",
      `${actor.name} não possui usos disponíveis de ${spec.namePt}.`,
    );
  }
  const prog = actor.casterProgressions?.find((p) => p.listId === listId);
  if (prog && nativeCircle > prog.maxUnlockedCircle) {
    return r2Failure(
      "CIRCLE_NOT_UNLOCKED",
      `Círculo ${nativeCircle}º não desbloqueado (${prog.maxUnlockedCircle}º máx.) em ${listId}.`,
    );
  }
  const spellAbility: Ability = prog?.spellAbility ?? actor.spellAbility;
  const abilityScore = effectiveAbilityScore(actor, spellAbility);
  if (abilityScore < 10 + nativeCircle) {
    return r2Failure(
      "ABILITY_TOO_LOW",
      `Atributo insuficiente (${spellAbility.toUpperCase()} ${abilityScore} < ${10 + nativeCircle}) para conjurar ${spec.namePt}.`,
    );
  }
  const rawCl = originReq.casterLevelOverride ?? prog?.casterLevel ?? actor.casterLevel;
  const neg = activeNegativeLevels(actor);
  const effectiveCl = Math.max(1, Math.floor(rawCl) - neg);
  const aooContract = evaluateR2AooAndAntimagicContract(state, actor, nativeCircle, defensive);
  if (aooContract.casterInAntimagic) {
    return r2Failure(
      "CASTER_IN_ANTIMAGIC",
      `${actor.name} está dentro de um Campo Antimagia e não pode conjurar ${spec.namePt}.`,
      aooContract,
    );
  }
  const abMod = abilityModifier(abilityScore);
  const focus = spellFocusBonus(actor, spec.school);
  return {
    ok: true,
    origin: {
      spellId: spec.id,
      castMode: "prepared",
      listId,
      effectiveCircle: nativeCircle,
      slotCircleSpent: nativeCircle,
      spellAbility,
      rawCasterLevel: Math.floor(rawCl),
      negativeLevelPenalty: neg,
      effectiveCasterLevel: effectiveCl,
      saveDc: 10 + nativeCircle + abMod + focus,
      dcBreakdown: {
        base: 10,
        spellCircle: nativeCircle,
        abilityModifier: abMod,
        spellFocusBonus: focus,
      },
      domainRestricted: false,
      viaAnyspell: false,
      dmmEligible: false,
      snapshotPolicy: "encounter-frozen-snapshot",
    },
    aooContract,
  };
}

/**
 * Valida uma rolagem autoritativa de dados de dano/cura sem jamais usar `Math.random`.
 */
export function validateAuthoritativeDiceRoll(
  roll: R2AuthoritativeDiceRoll,
  expectedCount: number,
  expectedSides: number,
  label: string,
): { ok: true; dice: DieRoll[]; total: number } | R2ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Rolagem autoritativa de ${label} exige rollSourceId não vazio.`,
    );
  }
  if (roll.dieSides !== expectedSides) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Tipo de dado inválido em ${label}: esperado d${expectedSides}, recebido d${roll.dieSides}.`,
    );
  }
  if (!Array.isArray(roll.rolls) || roll.rolls.length !== expectedCount) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Quantidade de dados inválida em ${label}: esperado ${expectedCount}d${expectedSides}, recebido ${roll.rolls?.length ?? 0}.`,
    );
  }
  const dice: DieRoll[] = [];
  let total = 0;
  for (const val of roll.rolls) {
    if (!Number.isInteger(val) || val < 1 || val > expectedSides) {
      return r2Failure(
        "INVALID_ROLL_PAYLOAD",
        `Valor de dado fora da faixa [1..${expectedSides}] em ${label}: ${String(val)}.`,
      );
    }
    dice.push({ sides: expectedSides, value: val });
    total += val;
  }
  return { ok: true, dice, total };
}

export function validateAuthoritativeD20(
  roll: R2AuthoritativeD20Roll,
  label: string,
): { ok: true; naturalRoll: number } | R2ValidationFailure {
  if (!roll.rollSourceId || typeof roll.rollSourceId !== "string" || roll.rollSourceId.trim().length === 0) {
    return r2Failure("INVALID_ROLL_PAYLOAD", `${label} exige rollSourceId autoritativo.`);
  }
  if (!Number.isInteger(roll.naturalRoll) || roll.naturalRoll < 1 || roll.naturalRoll > 20) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Valor de d20 inválido em ${label}: ${String(roll.naturalRoll)} (esperado inteiro 1..20).`,
    );
  }
  return { ok: true, naturalRoll: roll.naturalRoll };
}

/**
 * Avalia RM autoritativamente para um alvo usando uma rolagem d20 injetada (nunca rola RNG).
 * SRD 3.5: teste de NC contra RM NÃO tem sucesso/falha automática em 20/1 natural.
 */
export function evaluateAuthoritativeSrCheck(input: {
  state: Pick<CombatState, "map" | "combatants" | "rulesVersion">;
  actor: Combatant;
  target: Combatant;
  spec: R2SpellSpec;
  effectiveCl: number;
  loweredVoluntarily?: boolean;
  injectedRoll?: R2AuthoritativeD20Roll;
}):
  | { status: "skipped"; record: R2SrResolutionRecord }
  | { status: "needs-roll"; effectiveSr: number; penetration: number }
  | { status: "resolved"; record: R2SrResolutionRecord; event: R2PlannedEvent }
  | R2ValidationFailure {
  const { state, actor, target, spec, effectiveCl, loweredVoluntarily, injectedRoll } = input;
  const rulesVersion: CombatRuleVersion = state.rulesVersion ?? "checks-v3";

  if (!spec.spellResistance.applies || target.id === actor.id || loweredVoluntarily) {
    return {
      status: "skipped",
      record: {
        checked: false,
        immuneBySpellImmunity: false,
        effectiveSr: 0,
        resisted: false,
        ...(loweredVoluntarily ? { loweredVoluntarily: true } : {}),
      },
    };
  }

  if (hasSpellImmunityAgainst(target, spec.id)) {
    const record: R2SrResolutionRecord = {
      checked: true,
      immuneBySpellImmunity: true,
      effectiveSr: Number.POSITIVE_INFINITY,
      resisted: true,
    };
    const event: R2PlannedEvent = {
      type: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      check: {
        kind: "special",
        subkind: "spell-resistance",
        actorId: actor.id,
        targetId: target.id,
        sourceLabel: "Imunidade à Magia",
        dice: [],
        bonus: 0,
        modifiers: [],
        total: 0,
        status: "fail",
        appliedSummary: `Imunidade à Magia (${spec.namePt})`,
        rulesVersion,
      },
      message: `${target.name} é imune a ${spec.namePt} (Imunidade à Magia — RM imbatível).`,
    };
    return { status: "resolved", record, event };
  }

  const inAntimagic = hasAntimagicSuppressionAt(state, target);
  const sr = effectiveSpellResistance(target, { inAntimagic });
  if (sr <= 0) {
    return {
      status: "skipped",
      record: {
        checked: false,
        immuneBySpellImmunity: false,
        effectiveSr: 0,
        resisted: false,
      },
    };
  }

  const pen = penetrationBonus(actor);
  if (!injectedRoll) {
    return { status: "needs-roll", effectiveSr: sr, penetration: pen };
  }

  const valid = validateAuthoritativeD20(injectedRoll, `teste de RM contra ${target.name}`);
  if (!valid.ok) return valid;

  const bonus = Math.max(1, effectiveCl) + pen;
  const total = valid.naturalRoll + bonus;
  // SRD 3.5: teste de NC contra RM compara estritamente `total >= sr` (sem auto-pass/auto-fail em 20/1).
  const penetrated = total >= sr;
  const modifiers: RollModifier[] = [{ label: "nível de conjurador", value: Math.max(1, effectiveCl) }];
  if (pen !== 0) modifiers.push({ label: "penetração", value: pen });

  const record: R2SrResolutionRecord = {
    checked: true,
    immuneBySpellImmunity: false,
    effectiveSr: sr,
    rollSourceId: injectedRoll.rollSourceId,
    naturalRoll: valid.naturalRoll,
    bonus,
    total,
    resisted: !penetrated,
  };
  const event: R2PlannedEvent = {
    type: "spell-resistance",
    actorId: actor.id,
    targetId: target.id,
    dice: [{ sides: 20, value: valid.naturalRoll }],
    bonus,
    dc: sr,
    total,
    modifiers,
    rollSourceId: injectedRoll.rollSourceId,
    ...(injectedRoll.resolutionSource && injectedRoll.resolutionSource !== "deterministic-fixture"
      ? { resolutionSource: injectedRoll.resolutionSource }
      : {}),
    check: {
      kind: "special",
      subkind: "spell-resistance",
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: "Resistência à Magia",
      dice: [{ sides: 20, value: valid.naturalRoll }],
      bonus,
      modifiers,
      total,
      dc: sr,
      status: penetrated ? "success" : "fail",
      appliedSummary: penetrated ? "Venceu RM" : "Magia resistida",
      rulesVersion,
    },
    message: penetrated
      ? `${actor.name} vence a Resistência à Magia de ${target.name} (${total} contra ${sr}).`
      : `${target.name} resiste à magia (${total} contra Resistência ${sr}).`,
  };
  return { status: "resolved", record, event };
}

/**
 * Avalia um Teste de Resistência autoritativo a partir de uma rolagem d20 injetada (zero RNG).
 */
export function evaluateAuthoritativeSave(input: {
  state: Pick<CombatState, "rulesVersion">;
  actor: Combatant;
  target: Combatant;
  saveType: SaveType;
  dc: number;
  saveCtx: SaveContext;
  injectedRoll?: R2AuthoritativeSaveRoll;
  /** Quando `true` (ex.: Despedaçar em criatura cristalina), efeitos que afetam objetos não são ignorados por constructos/mortos-vivos em Fortitude. */
  affectsObjects?: boolean;
}):
  | { status: "needs-roll"; bonus: number; modifiers: readonly RollModifier[]; naturalAuto: boolean }
  | { status: "resolved"; record: R2SaveResolutionRecord; event: R2PlannedEvent }
  | R2ValidationFailure {
  const { state, actor, target, saveType, dc, saveCtx, injectedRoll, affectsObjects } = input;
  const rulesVersion: CombatRuleVersion = state.rulesVersion ?? "checks-v3";
  const naturalAuto = rulesVersion === "checks-v3";
  const label = SAVE_LABEL[saveType];

  const immuneReason = affectsObjects ? null : immunityReasonForSave(target, saveCtx);
  if (immuneReason) {
    const record: R2SaveResolutionRecord = {
      attempted: false,
      saveType,
      dc,
      passed: true,
      immuneReason,
    };
    const event: R2PlannedEvent = {
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType,
      dc,
      check: {
        kind: "save",
        saveType,
        actorId: actor.id,
        targetId: target.id,
        sourceLabel: saveCtx.sourceLabel ?? label,
        dice: [],
        bonus: 0,
        modifiers: [],
        total: 0,
        dc,
        status: "immune",
        appliedSummary: immuneReason,
        rulesVersion,
      },
      message: `${target.name} é imune (${immuneReason}).`,
    };
    return { status: "resolved", record, event };
  }

  const breakdown = effectiveSaveBreakdownDetailed(target, saveType, saveCtx);
  const bonus = injectedRoll?.bonusOverride ?? breakdown.total;
  const modifiers: readonly RollModifier[] = injectedRoll?.modifiersOverride ?? breakdown.modifiers;

  if (!injectedRoll) {
    return { status: "needs-roll", bonus, modifiers, naturalAuto };
  }
  if (injectedRoll.saveType !== saveType) {
    return r2Failure(
      "INVALID_ROLL_PAYLOAD",
      `Tipo de TR inválido para ${target.name}: esperado ${saveType}, recebido ${injectedRoll.saveType}.`,
    );
  }
  const valid = validateAuthoritativeD20(injectedRoll, `TR de ${label} de ${target.name}`);
  if (!valid.ok) return valid;

  const roll = valid.naturalRoll;
  const total = roll + bonus;
  const natural: 1 | 20 | undefined = naturalAuto ? (roll === 1 ? 1 : roll === 20 ? 20 : undefined) : undefined;
  const passed = naturalAuto ? roll !== 1 && (roll === 20 || total >= dc) : total >= dc;
  const natNote = natural === 20 ? " (20 natural)" : natural === 1 ? " (1 natural)" : "";

  const record: R2SaveResolutionRecord = {
    attempted: true,
    saveType,
    dc,
    rollSourceId: injectedRoll.rollSourceId,
    naturalRoll: roll,
    bonus,
    total,
    ...(natural ? { natural } : {}),
    passed,
    modifiers,
  };
  const event: R2PlannedEvent = {
    type: "save",
    actorId: actor.id,
    targetId: target.id,
    saveType,
    dice: [{ sides: 20, value: roll }],
    bonus,
    dc,
    total,
    modifiers: [...modifiers],
    ...(natural ? { natural } : {}),
    rollSourceId: injectedRoll.rollSourceId,
    ...(injectedRoll.resolutionSource && injectedRoll.resolutionSource !== "deterministic-fixture"
      ? { resolutionSource: injectedRoll.resolutionSource }
      : {}),
    check: {
      kind: "save",
      saveType,
      actorId: actor.id,
      targetId: target.id,
      sourceLabel: saveCtx.sourceLabel ?? label,
      dice: [{ sides: 20, value: roll }],
      bonus,
      modifiers: [...modifiers],
      total,
      dc,
      ...(natural ? { natural } : {}),
      status: passed ? "success" : "fail",
      rulesVersion,
    },
    message: passed
      ? `${target.name} resiste (${label} ${total} contra CD ${dc})${natNote}.`
      : `${target.name} falha em ${label} (${total} contra CD ${dc})${natNote}.`,
  };
  return { status: "resolved", record, event };
}

/**
 * Prévia PURA (zero mutação de `target.activeEffects`) da mitigação de dano elemental SRD 3.5:
 * 1. Imunidade elemental -> 0
 * 2. Proteção contra Energia (`energyAbsorption`) absorve PRIMEIRO (produz `absorptionDeltas`)
 * 3. Resistir a Energia + resistência inata (`Math.max`, nunca somam)
 * 4. Vulnerabilidade (+50% `Math.floor(rem / 2)`) somente se restar dano > 0.
 */
export function previewPureEnergyMitigation(
  target: Pick<Combatant, "id" | "damageImmunities" | "damageResistances" | "damageVulnerabilities" | "activeEffects">,
  rawAmount: number,
  energyType: "fire" | "sonic",
): {
  immune: boolean;
  absorbedByProtection: number;
  reducedByResistance: number;
  resistanceApplied: number;
  vulnerabilityAdded: number;
  finalAmount: number;
  notes: string[];
  absorptionDeltas: R2EnergyAbsorptionDelta[];
} {
  const amount = Math.max(0, Math.floor(rawAmount));
  if (amount <= 0) {
    return {
      immune: false,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: 0,
      notes: [],
      absorptionDeltas: [],
    };
  }
  const labelPt = ENERGY_PROTECTION_LABEL_PT[energyType].toLowerCase();

  if (target.damageImmunities?.includes(energyType as DamageType)) {
    return {
      immune: true,
      absorbedByProtection: 0,
      reducedByResistance: 0,
      resistanceApplied: 0,
      vulnerabilityAdded: 0,
      finalAmount: 0,
      notes: [`imune a ${labelPt}`],
      absorptionDeltas: [],
    };
  }

  let remaining = amount;
  let absorbedByProtection = 0;
  const absorptionDeltas: R2EnergyAbsorptionDelta[] = [];
  const notes: string[] = [];

  for (const eff of target.activeEffects ?? []) {
    if (
      remaining > 0 &&
      eff.energyAbsorption &&
      eff.energyAbsorption.type === energyType &&
      eff.energyAbsorption.remaining > 0
    ) {
      const absorbed = Math.min(remaining, eff.energyAbsorption.remaining);
      const remainingAfter = eff.energyAbsorption.remaining - absorbed;
      remaining -= absorbed;
      absorbedByProtection += absorbed;
      const label = eff.label ?? `Proteção contra Energia (${ENERGY_PROTECTION_LABEL_PT[energyType]})`;
      absorptionDeltas.push({
        targetId: target.id,
        effectId: eff.id,
        energyType,
        absorbed,
        remainingBefore: eff.energyAbsorption.remaining,
        remainingAfter,
        discharged: remainingAfter <= 0,
        label,
      });
    }
  }
  if (absorbedByProtection > 0) {
    notes.push(`Proteção contra Energia absorveu ${absorbedByProtection} de ${labelPt}`);
  }

  let resistanceApplied = 0;
  let reducedByResistance = 0;
  if (remaining > 0) {
    resistanceApplied = effectiveEnergyResistanceForType(target, energyType);
    if (resistanceApplied > 0) {
      reducedByResistance = Math.min(remaining, resistanceApplied);
      remaining = Math.max(0, remaining - resistanceApplied);
      notes.push(`resistência ${resistanceApplied} a ${labelPt} (−${reducedByResistance})`);
    }
  }

  let vulnerabilityAdded = 0;
  if (remaining > 0 && target.damageVulnerabilities?.includes(energyType)) {
    vulnerabilityAdded = Math.floor(remaining / 2);
    remaining += vulnerabilityAdded;
    notes.push(`vulnerável a ${labelPt} (+50%: +${vulnerabilityAdded})`);
  }

  return {
    immune: false,
    absorbedByProtection,
    reducedByResistance,
    resistanceApplied,
    vulnerabilityAdded,
    finalAmount: remaining,
    notes,
    absorptionDeltas,
  };
}
