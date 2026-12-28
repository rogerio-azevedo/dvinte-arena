import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { canAct, hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import { canCastSpellInCurrentForm } from "../../transformation";
import type {
  CombatCasterProgressionSnapshot,
  CombatPreparedSpellEntry,
  CombatState,
  Combatant,
} from "../../types";
import {
  metamagicCost,
  metamagicSlotAdjustment,
  type DurationMetamagic,
  type DurationMetamagicFeat,
} from "../metamagic";
import { activeNegativeLevels } from "../p1b-rules";
import { isCombatantSilenced } from "../p2-rules";
import { canonicalizeP6MassBuffSpellId } from "./specs";
import type {
  P6CastOriginRequest,
  P6MetamagicValidationResult,
  P6RejectionCode,
  P6SlotOriginValidationResult,
  P6SpellListId,
  P6SpellSpec,
} from "./types";

const P6_LIST_IDS = new Set<P6SpellListId>([
  "bard",
  "cleric",
  "druid",
  "paladin",
  "sorcerer",
  "wizard",
]);

function asP6ListId(listId: string): P6SpellListId | null {
  return P6_LIST_IDS.has(listId as P6SpellListId) ? (listId as P6SpellListId) : null;
}

/**
 * Valida elegibilidade metamágica de duração SRD 3.5 + contrato DVinte (`metamagic.ts`)
 * para qualquer uma das 11 magias P6-BUFFS:
 * - `extend-spell`: permitido em 10/11; BLOQUEADO em `rage` (Concentração não é extensível no SRD 3.5).
 * - `persistent-spell`: FALHA FECHADA nas 11 (Toque/Curto/Médio/Concentração/Cone ofensivo).
 */
export function validateP6Metamagic(
  feats: readonly string[],
  spec: P6SpellSpec,
  featId: DurationMetamagicFeat,
): P6MetamagicValidationResult {
  if (featId !== "extend-spell" && featId !== "persistent-spell") {
    return {
      ok: false,
      featId,
      slotAdjustment: 0,
      turnUndeadCost: 0,
      reasonPt: "Talento metamágico de duração não suportado.",
    };
  }
  if (!feats.includes(featId)) {
    return {
      ok: false,
      featId,
      slotAdjustment: metamagicSlotAdjustment(featId),
      turnUndeadCost: metamagicCost(featId),
      reasonPt: "Talento metamágico não possuído.",
    };
  }
  if (featId === "persistent-spell") {
    if (!feats.includes("extend-spell")) {
      return {
        ok: false,
        featId,
        slotAdjustment: 6,
        turnUndeadCost: 7,
        reasonPt: "Magia Persistente exige Estender Magia.",
      };
    }
    return {
      ok: false,
      featId,
      slotAdjustment: 6,
      turnUndeadCost: 7,
      reasonPt: spec.metamagic.persistentBlockReasonPt,
    };
  }

  if (!spec.metamagic.extendEligible) {
    return {
      ok: false,
      featId,
      slotAdjustment: 1,
      turnUndeadCost: 2,
      reasonPt:
        spec.metamagic.extendBlockReasonPt ??
        "A duração dessa magia não é elegível para Estender Magia.",
    };
  }

  return {
    ok: true,
    featId,
    slotAdjustment: 1,
    turnUndeadCost: 2,
  };
}

/**
 * Valida Metamagia Divina (DMM) estritamente alinhada a `validateDivineMetamagic`:
 * - Exige preparo divino disponível (`cleric`/`druid`/`paladin`), nunca arcano, nunca Anyspell,
 *   nunca combinado com `preparedMetamagic`.
 * - Exige talento `divine-metamagic` vinculado ao `featId` e tentativas suficientes no pool
 *   de Expulsar/Repreender (2 para Estender; 7 para Persistente, que já falha fechado).
 */
export function validateP6DivineMetamagic(
  actor: Combatant,
  spec: P6SpellSpec,
  entry: CombatPreparedSpellEntry | undefined,
  progression: CombatCasterProgressionSnapshot | undefined,
  meta: DurationMetamagic,
): { ok: true; turnUndeadCost: number } | { ok: false; code: P6RejectionCode; errorPt: string } {
  if (meta.paidWithDmm !== true) {
    return {
      ok: false,
      code: "METAMAGIC_INELIGIBLE",
      errorPt: "Metamagia Divina exige pagamento explícito via pool de Expulsar/Repreender.",
    };
  }
  if (
    !actor.feats.includes("divine-metamagic") ||
    actor.divineMetamagicFeatId !== meta.featId
  ) {
    return {
      ok: false,
      code: "METAMAGIC_INELIGIBLE",
      errorPt: "Talento de Metamagia Divina não escolhido para este talento metamágico.",
    };
  }
  if (!entry || entry.spent || entry.viaAnyspell || entry.preparedMetamagic) {
    return {
      ok: false,
      code: "METAMAGIC_INELIGIBLE",
      errorPt:
        "Metamagia Divina exige espaço divino preparado disponível, sem Anyspell nem metamagia prévia.",
    };
  }
  if (!progression || progression.caster !== "divine" || progression.casting !== "prepared") {
    return {
      ok: false,
      code: "METAMAGIC_INELIGIBLE",
      errorPt: "Metamagia Divina exige magia preparada de progressão divina.",
    };
  }
  const listId = asP6ListId(progression.listId);
  if (!listId || !spec.metamagic.dmmExtendEligibleLists.includes(listId)) {
    return {
      ok: false,
      code: "METAMAGIC_INELIGIBLE",
      errorPt: `${spec.namePt} não é elegível para Metamagia Divina nesta lista conjuradora.`,
    };
  }

  const baseCheck = validateP6Metamagic(actor.feats, spec, meta.featId);
  if (!baseCheck.ok) {
    return {
      ok: false,
      code: "METAMAGIC_INELIGIBLE",
      errorPt: baseCheck.reasonPt ?? "Metamagia não elegível.",
    };
  }

  const cost = metamagicCost(meta.featId);
  const remainingTu = Math.max(0, Math.floor(actor.turnUndeadRemaining ?? 0));
  if (remainingTu < cost) {
    return {
      ok: false,
      code: "INSUFFICIENT_TURN_UNDEAD",
      errorPt: `Tentativas de Expulsar/Repreender insuficientes (${remainingTu}/${cost}).`,
    };
  }

  return { ok: true, turnUndeadCost: cost };
}

/** Calcula NC efetivo da progressão respeitando níveis negativos SRD 3.5 (−1 NC/nível negativo, mín. 1). */
export function resolveP6CasterLevel(
  actor: Combatant,
  progression: CombatCasterProgressionSnapshot,
  hostOverride?: number,
): number {
  const baseCl =
    typeof hostOverride === "number" && Number.isFinite(hostOverride) && hostOverride >= 1
      ? Math.floor(hostOverride)
      : Math.max(1, Math.floor(progression.casterLevel));
  const negLevels = activeNegativeLevels(actor);
  return Math.max(1, baseCl - negLevels);
}

/**
 * Calcula CD autoritativa SRD 3.5:
 * `10 + círculo efetivo (nativo, sem inflar por Estender Magia) + mod atributo conjurador + Foco em Magia`.
 */
export function computeP6SpellSaveDc(
  actor: Combatant,
  progression: CombatCasterProgressionSnapshot,
  effectiveSpellLevelForDc: number,
  school: P6SpellSpec["school"],
): number {
  const ab = effectiveAbilityBreakdown(actor, progression.spellAbility);
  const focusBonus = actor.spellFocusSchool === school ? 1 : 0;
  return 10 + effectiveSpellLevelForDc + ab.modifier + focusBonus;
}

/** Verifica se o ator está impedido de conjurar por fúria bárbara ou magia Fúria ativa. */
export function isCasterBlockedByRage(actor: Combatant, state?: CombatState): boolean {
  if (hasCondition(actor, "raging")) return true;
  if (state && hasAntimagicSuppressionAt(state, actor)) return false;
  return (actor.activeEffects ?? []).some((e) => e.effectSpecId === "spell:rage");
}

/**
 * Valida impedimentos de conjuração SRD 3.5 antes de consumir qualquer recurso:
 * - Estado ativo/turno e economia de ação (padrão ou rodada completa para metamagia espontânea)
 * - Silêncio (todas as 11 magias P6-BUFFS têm componente Verbal)
 * - Campo Antimagia sobre o conjurador
 * - Forma transformada sem Magia Natural
 * - Fúria (bárbara ou magia Fúria) bloqueia conjuração
 * - Surdez: não bloqueia, mas exige gate de 20% de falha verbal (`d100`, jamais pré-rolado)
 */
export function validateP6CastingImpediments(
  state: CombatState,
  actor: Combatant,
  spec: P6SpellSpec,
  castingTimeKind: "standard" | "full-round",
  opts: { allowOutOfTurnPreview?: boolean } = {},
):
  | { ok: true; requiresDeafnessCheck: boolean }
  | { ok: false; code: P6RejectionCode; errorPt: string } {
  if (!opts.allowOutOfTurnPreview) {
    if (state.status !== "active") {
      return { ok: false, code: "ILLEGAL_ACTION_STATE", errorPt: "Combate não está ativo." };
    }
    const activeTurn = state.initiative[state.turnIndex];
    if (!activeTurn || activeTurn.id !== actor.id) {
      return { ok: false, code: "ILLEGAL_ACTION_STATE", errorPt: "Não é o turno deste combatente." };
    }
    if (!canAct(actor) || actor.pendingSpellCast) {
      return {
        ok: false,
        code: "ILLEGAL_ACTION_STATE",
        errorPt: "Combatente incapacitado ou já canalizando outra magia.",
      };
    }
    if (castingTimeKind === "full-round") {
      if (actor.usedStandard || actor.usedMove || actor.usedFullRound) {
        return {
          ok: false,
          code: "ILLEGAL_ACTION_STATE",
          errorPt:
            "Conjuração espontânea com metamagia exige ação de rodada completa disponível.",
        };
      }
    } else if (actor.usedStandard || actor.usedFullRound) {
      return {
        ok: false,
        code: "ILLEGAL_ACTION_STATE",
        errorPt: "Ação padrão já utilizada neste turno.",
      };
    }
  }

  if (isCasterBlockedByRage(actor, state)) {
    return {
      ok: false,
      code: "BLOCKED_BY_RAGE",
      errorPt: "Não é possível conjurar magias sob efeito de Fúria.",
    };
  }

  if (hasAntimagicSuppressionAt(state, actor)) {
    return {
      ok: false,
      code: "BLOCKED_BY_ANTIMAGIC",
      errorPt: "Campo Antimagia impede a conjuração nesta posição.",
    };
  }

  if (spec.components.verbal && isCombatantSilenced(state, actor)) {
    return {
      ok: false,
      code: "BLOCKED_BY_SILENCE",
      errorPt: `${spec.namePt} possui componente Verbal e não pode ser conjurada sob Silêncio.`,
    };
  }

  const formCheck = canCastSpellInCurrentForm(actor);
  if (!formCheck.allowed) {
    return {
      ok: false,
      code: "BLOCKED_BY_FORM",
      errorPt: formCheck.reason ?? "Forma atual impede a conjuração desta magia.",
    };
  }

  const requiresDeafnessCheck = Boolean(spec.components.verbal && hasCondition(actor, "deafened"));
  return { ok: true, requiresDeafnessCheck };
}

/**
 * Valida a origem exata do espaço de magia (ZERO fallback para `actor.spells` legado em preparados):
 * - Preparados (`cleric`, `druid`, `wizard`, `paladin`): exige `preparedEntryId` exato em
 *   `actor.preparedEntries`, lista compatível com `spec.levelsByList`, círculo exato (incluindo
 *   `preparedMetamagic` ou `viaAnyspell`), não gasto e atributo de conjuração >= 10 + círculo.
 * - Espontâneos (`bard`, `sorcerer`): exige magia conhecida, progressão espontânea compatível,
 *   espaço disponível em `actor.spellSlots` no círculo >= nativo (+1 se `extend-spell`),
 *   atributo >= 10 + círculo, e ajusta tempo para rodada completa quando usa metamagia espontânea.
 */
export function validateP6ExactSlotOrigin(
  actor: Combatant,
  spec: P6SpellSpec,
  origin: P6CastOriginRequest,
  opts: { requireRuntimeExecutableEntry?: boolean } = {},
): P6SlotOriginValidationResult {
  const progressions = actor.casterProgressions ?? [];

  // Caminho 1: Conjurador preparado (preparedEntryId explícito obrigatório)
  if (origin.preparedEntryId !== undefined) {
    const entries = actor.preparedEntries;
    if (!entries || entries.length === 0) {
      return {
        ok: false,
        code: "INVALID_SLOT_ORIGIN",
        errorPt:
          "Espaço preparado exato ausente: entradas preparadas não estão presentes (sem fallback legado).",
      };
    }
    const entry = entries.find((e) => e.entryId === origin.preparedEntryId);
    if (!entry) {
      return {
        ok: false,
        code: "INVALID_SLOT_ORIGIN",
        errorPt: `Entrada preparada '${origin.preparedEntryId}' não encontrada.`,
      };
    }
    if (entry.spent) {
      return {
        ok: false,
        code: "SLOT_ALREADY_SPENT",
        errorPt: `O espaço preparado '${entry.entryId}' já foi consumido.`,
      };
    }
    if (opts.requireRuntimeExecutableEntry && !entry.executable) {
      return {
        ok: false,
        code: "INVALID_SLOT_ORIGIN",
        errorPt: `Entrada preparada '${entry.entryId}' não está habilitada como executável no runtime.`,
      };
    }
    if (canonicalizeP6MassBuffSpellId(entry.spellId) !== spec.id) {
      return {
        ok: false,
        code: "INVALID_SLOT_ORIGIN",
        errorPt: `A entrada '${entry.entryId}' prepara '${entry.spellId}', não '${spec.id}'.`,
      };
    }

    const progression = progressions.find((p) => p.listId === entry.progressionId);
    if (!progression || progression.casting !== "prepared") {
      return {
        ok: false,
        code: "CLASS_LIST_INELIGIBLE",
        errorPt: `Progressão preparada '${entry.progressionId}' não encontrada para este combatente.`,
      };
    }

    // Subcaminho 1A: Anyspell / Anyspell Maior (magia arcana em espaço de domínio)
    if (entry.viaAnyspell) {
      const meta = entry.viaAnyspell;
      if (origin.metamagic) {
        return {
          ok: false,
          code: "METAMAGIC_INELIGIBLE",
          errorPt: "Metamagia em tempo de conjuração/DMM não se aplica a preparo via Anyspell.",
        };
      }
      const maxArcaneCircle = meta.anyspellSpellId === "anyspell-greater" ? 5 : 2;
      const arcaneList = asP6ListId(meta.arcaneListId);
      const nativeArcaneCircle = arcaneList ? spec.levelsByList[arcaneList] : undefined;
      if (
        !arcaneList ||
        nativeArcaneCircle === undefined ||
        canonicalizeP6MassBuffSpellId(meta.arcaneSpellId) !== spec.id ||
        meta.arcaneCircle !== nativeArcaneCircle ||
        meta.arcaneCircle > maxArcaneCircle ||
        entry.circle < meta.domainSlotCircle
      ) {
        return {
          ok: false,
          code: "INVALID_SLOT_ORIGIN",
          errorPt: `${spec.namePt} não é elegível neste espaço de ${meta.anyspellSpellId} (círculo arcano máximo ${maxArcaneCircle}º).`,
        };
      }

      const abilityInfo = effectiveAbilityBreakdown(actor, progression.spellAbility);
      const abilityScore = abilityInfo.score ?? 0;
      if (abilityScore < 10 + entry.circle) {
        return {
          ok: false,
          code: "ABILITY_SCORE_TOO_LOW",
          errorPt: `Atributo de conjuração (${abilityScore}) insuficiente para círculo ${entry.circle}º (exige ${10 + entry.circle}).`,
        };
      }

      const cl = resolveP6CasterLevel(actor, progression, origin.hostCasterLevelOverride);
      const dc = computeP6SpellSaveDc(actor, progression, nativeArcaneCircle, spec.school);

      return {
        ok: true,
        origin: {
          castingMode: "prepared",
          progressionId: progression.listId,
          listId: arcaneList,
          casterKind: "arcane",
          spellAbility: progression.spellAbility,
          nativeCircle: nativeArcaneCircle,
          slotCircle: entry.circle,
          effectiveSpellLevelForDc: nativeArcaneCircle,
          casterLevel: cl,
          spellSaveDc: dc,
          preparedEntryId: entry.entryId,
          viaAnyspell: true,
          turnUndeadCost: 0,
          castingTimeKind: "standard",
        },
      };
    }

    // Subcaminho 1B: Preparo padrão (lista de classe ou domínio verificado pelo host)
    const listId = asP6ListId(progression.listId);
    let nativeCircle: number | undefined = listId ? spec.levelsByList[listId] : undefined;

    if (entry.domainRestricted) {
      const grant = origin.hostVerifiedDomainGrant;
      if (
        !grant ||
        grant.verifiedByHost !== true ||
        (entry.nativeDomainCircle !== undefined &&
          entry.nativeDomainCircle !== grant.nativeDomainCircle)
      ) {
        return {
          ok: false,
          code: "CLASS_LIST_INELIGIBLE",
          errorPt: `${spec.namePt} não pertence a domínio SRD core sem concessão verificada pelo host.`,
        };
      }
      nativeCircle = grant.nativeDomainCircle;
    }

    if (!listId || nativeCircle === undefined) {
      return {
        ok: false,
        code: "CLASS_LIST_INELIGIBLE",
        errorPt: `${spec.namePt} não pertence à lista da classe '${progression.listId}'.`,
      };
    }

    let effectiveMetamagic: DurationMetamagic | undefined;
    let requiredSlotCircle = nativeCircle;
    let turnUndeadCost = 0;

    if (entry.preparedMetamagic) {
      if (origin.metamagic) {
        return {
          ok: false,
          code: "METAMAGIC_INELIGIBLE",
          errorPt: "Não é permitido acumular metamagia de conjuração sobre entrada já preparada com metamagia.",
        };
      }
      const prepMeta = validateP6Metamagic(actor.feats, spec, entry.preparedMetamagic.featId);
      if (!prepMeta.ok) {
        return {
          ok: false,
          code: "METAMAGIC_INELIGIBLE",
          errorPt: prepMeta.reasonPt ?? "Metamagia preparada inválida para esta magia.",
        };
      }
      requiredSlotCircle = nativeCircle + prepMeta.slotAdjustment;
      effectiveMetamagic = { featId: entry.preparedMetamagic.featId, paidWithDmm: false };
    } else if (origin.metamagic) {
      if (!origin.metamagic.paidWithDmm) {
        return {
          ok: false,
          code: "METAMAGIC_INELIGIBLE",
          errorPt:
            "Conjurador preparado só pode aplicar metamagia no momento da conjuração via Metamagia Divina (DMM) ou preparo prévio em espaço ajustado.",
        };
      }
      const dmmCheck = validateP6DivineMetamagic(actor, spec, entry, progression, origin.metamagic);
      if (!dmmCheck.ok) {
        return { ok: false, code: dmmCheck.code, errorPt: dmmCheck.errorPt };
      }
      effectiveMetamagic = origin.metamagic;
      turnUndeadCost = dmmCheck.turnUndeadCost;
    }

    if (entry.circle < requiredSlotCircle) {
      return {
        ok: false,
        code: "INVALID_SLOT_ORIGIN",
        errorPt: `Círculo do espaço (${entry.circle}º) inferior ao exigido (${requiredSlotCircle}º) para ${spec.namePt}.`,
      };
    }
    if (entry.circle > progression.maxUnlockedCircle) {
      return {
        ok: false,
        code: "CLASS_LIST_INELIGIBLE",
        errorPt: `Círculo ${entry.circle}º excede o máximo desbloqueado (${progression.maxUnlockedCircle}º) em ${progression.labelPt}.`,
      };
    }

    const abilityInfo = effectiveAbilityBreakdown(actor, progression.spellAbility);
    const abilityScore = abilityInfo.score ?? 0;
    if (abilityScore < 10 + entry.circle) {
      return {
        ok: false,
        code: "ABILITY_SCORE_TOO_LOW",
        errorPt: `Atributo de conjuração (${abilityScore}) insuficiente para círculo ${entry.circle}º (exige ${10 + entry.circle}).`,
      };
    }

    const cl = resolveP6CasterLevel(actor, progression, origin.hostCasterLevelOverride);
    const dc = computeP6SpellSaveDc(actor, progression, nativeCircle, spec.school);

    return {
      ok: true,
      origin: {
        castingMode: "prepared",
        progressionId: progression.listId,
        listId,
        casterKind: progression.caster,
        spellAbility: progression.spellAbility,
        nativeCircle,
        slotCircle: entry.circle,
        effectiveSpellLevelForDc: nativeCircle,
        casterLevel: cl,
        spellSaveDc: dc,
        preparedEntryId: entry.entryId,
        viaAnyspell: false,
        ...(effectiveMetamagic ? { effectiveMetamagic } : {}),
        turnUndeadCost,
        castingTimeKind: "standard",
      },
    };
  }

  // Caminho 2: Conjurador espontâneo (`bard`, `sorcerer`)
  const requestedList = origin.spontaneousListId;
  const spontaneousProg = requestedList
    ? progressions.find((p) => p.listId === requestedList && p.casting === "spontaneous")
    : progressions.find(
        (p) => p.casting === "spontaneous" && asP6ListId(p.listId) !== null && spec.levelsByList[asP6ListId(p.listId)!] !== undefined,
      );

  if (!spontaneousProg) {
    return {
      ok: false,
      code: "INVALID_SLOT_ORIGIN",
      errorPt:
        "Origem de conjuração inválida: conjuradores preparados exigem `preparedEntryId` explícito (sem fallback legado), e conjuradores espontâneos exigem progressão compatível.",
    };
  }

  const listId = asP6ListId(spontaneousProg.listId);
  const nativeCircle = listId ? spec.levelsByList[listId] : undefined;
  if (!listId || nativeCircle === undefined) {
    return {
      ok: false,
      code: "CLASS_LIST_INELIGIBLE",
      errorPt: `${spec.namePt} não pertence à lista de ${spontaneousProg.labelPt}.`,
    };
  }

  const knowsSpell = (actor.spells ?? []).some(
    (s) => canonicalizeP6MassBuffSpellId(s.id) === spec.id,
  );
  if (!knowsSpell) {
    return {
      ok: false,
      code: "INVALID_SLOT_ORIGIN",
      errorPt: `${actor.name} não conhece a magia ${spec.namePt} no repertório espontâneo.`,
    };
  }

  let effectiveMetamagic: DurationMetamagic | undefined;
  let slotAdjustment = 0;
  let castingTimeKind: "standard" | "full-round" = "standard";

  if (origin.metamagic) {
    if (origin.metamagic.paidWithDmm) {
      return {
        ok: false,
        code: "METAMAGIC_INELIGIBLE",
        errorPt: "Metamagia Divina (DMM) não se aplica a conjuração espontânea arcana.",
      };
    }
    const metaCheck = validateP6Metamagic(actor.feats, spec, origin.metamagic.featId);
    if (!metaCheck.ok) {
      return {
        ok: false,
        code: "METAMAGIC_INELIGIBLE",
        errorPt: metaCheck.reasonPt ?? "Metamagia não elegível.",
      };
    }
    effectiveMetamagic = origin.metamagic;
    slotAdjustment = metaCheck.slotAdjustment;
    // SRD 3.5: conjurador espontâneo aplicando metamagia aumenta tempo de 1 ação padrão para rodada completa.
    castingTimeKind = "full-round";
  }

  const requiredCircle = nativeCircle + slotAdjustment;
  const chosenSlotCircle = origin.spontaneousSlotCircle ?? requiredCircle;
  if (chosenSlotCircle < requiredCircle) {
    return {
      ok: false,
      code: "INVALID_SLOT_ORIGIN",
      errorPt: `Espaço espontâneo escolhido (${chosenSlotCircle}º) inferior ao mínimo exigido (${requiredCircle}º).`,
    };
  }
  if (chosenSlotCircle > spontaneousProg.maxUnlockedCircle) {
    return {
      ok: false,
      code: "CLASS_LIST_INELIGIBLE",
      errorPt: `Espaço ${chosenSlotCircle}º excede o máximo desbloqueado (${spontaneousProg.maxUnlockedCircle}º).`,
    };
  }

  const slotEntry = (actor.spellSlots ?? []).find((s) => s.level === chosenSlotCircle);
  if (!slotEntry || slotEntry.remaining <= 0) {
    return {
      ok: false,
      code: "SLOT_ALREADY_SPENT",
      errorPt: `Sem espaços espontâneos disponíveis no ${chosenSlotCircle}º círculo.`,
    };
  }

  const abilityInfo = effectiveAbilityBreakdown(actor, spontaneousProg.spellAbility);
  const abilityScore = abilityInfo.score ?? 0;
  if (abilityScore < 10 + chosenSlotCircle) {
    return {
      ok: false,
      code: "ABILITY_SCORE_TOO_LOW",
      errorPt: `Atributo de conjuração (${abilityScore}) insuficiente para círculo ${chosenSlotCircle}º (exige ${10 + chosenSlotCircle}).`,
    };
  }

  const cl = resolveP6CasterLevel(actor, spontaneousProg, origin.hostCasterLevelOverride);
  const dc = computeP6SpellSaveDc(actor, spontaneousProg, nativeCircle, spec.school);

  return {
    ok: true,
    origin: {
      castingMode: "spontaneous",
      progressionId: spontaneousProg.listId,
      listId,
      casterKind: spontaneousProg.caster,
      spellAbility: spontaneousProg.spellAbility,
      nativeCircle,
      slotCircle: chosenSlotCircle,
      effectiveSpellLevelForDc: nativeCircle,
      casterLevel: cl,
      spellSaveDc: dc,
      viaAnyspell: false,
      ...(effectiveMetamagic ? { effectiveMetamagic } : {}),
      turnUndeadCost: 0,
      castingTimeKind,
    },
  };
}
