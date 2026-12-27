import { combatantFromBuild } from "@/lib/game/build-character";
import { isCompanionOfficiallyDead } from "@/lib/rules/companions";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { canonicalizeSpellId } from "@/lib/rules/spells/canonical-id";
import { applyStoryHeroVitalsToCombatant, JOURNEY_RESOURCES_VERSION } from "@/lib/campaign/journey-resources";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import {
  evaluateResurrectionMaterialComponents,
  listDivineResurrectionScrolls,
} from "./components";
import { evaluateCompanionResurrectionPenalty } from "./penalties";
import { P5_RESURRECTION_SPECS } from "./specs";
import type {
  ClericResurrectionEvaluationInput,
  ClericResurrectionEvaluationResult,
  ClericResurrectionExecutionPlan,
  CorpseBodyState,
  DeathCause,
  DeathMetadataRecord,
  LegacyDeathAssessment,
  LegacyDeathField,
  LegacyDeathValidationInput,
  MaterialConsumptionStep,
  P5ResurrectionSpellId,
  PreparedResurrectionOption,
  ResurrectionBlockReason,
  ResurrectionDeadlineSummary,
} from "./types";

const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;

const VALID_CONFIRMED_DEATH_CAUSES: ReadonlySet<string> = new Set<Exclude<DeathCause, "unknown">>([
  "hp-damage",
  "death-effect",
  "disintegrate",
  "turned-undead",
  "old-age",
]);

const VALID_DEATH_CAUSES: ReadonlySet<DeathCause> = new Set([
  "hp-damage",
  "death-effect",
  "disintegrate",
  "turned-undead",
  "old-age",
  "unknown",
]);

const VALID_BODY_STATES: ReadonlySet<CorpseBodyState> = new Set([
  "whole",
  "partial",
  "destroyed",
  "left-behind",
]);

/**
 * Avalia se os metadados de morte estão completos ou se é uma morte legada não validada (Decisão D4).
 * NUNCA atribui causa, corpo ou tempo de morte silenciosamente.
 */
export function assessDeathMetadata(
  isDead: boolean,
  metadata?: DeathMetadataRecord | null,
): LegacyDeathAssessment {
  if (!isDead) {
    return {
      status: "tracked",
      missingFields: [],
      requiresExplicitValidation: false,
      summaryPt: "Criatura viva (sem pendência de validação de morte).",
    };
  }

  const missingFields: LegacyDeathField[] = [];
  if (
    typeof metadata?.deathAtElapsedSeconds !== "number" ||
    !Number.isFinite(metadata.deathAtElapsedSeconds) ||
    metadata.deathAtElapsedSeconds < 0
  ) {
    missingFields.push("deathAtElapsedSeconds");
  }
  if (
    !metadata?.deathCause ||
    !VALID_DEATH_CAUSES.has(metadata.deathCause) ||
    metadata.deathCause === "unknown"
  ) {
    missingFields.push("deathCause");
  }
  if (!metadata?.bodyState || !VALID_BODY_STATES.has(metadata.bodyState)) {
    missingFields.push("bodyState");
  }

  if (missingFields.length > 0) {
    return {
      status: "unverified-legacy",
      missingFields,
      requiresExplicitValidation: true,
      summaryPt:
        "Morte registrada em save legado sem causa, estado do corpo ou instante no relógio de jogo. Confirme explicitamente estes metadados antes de executar ressurreição ou serviço de templo; nenhuma alteração é aplicada silenciosamente.",
    };
  }

  if (metadata?.legacyValidation) {
    return {
      status: "validated-legacy",
      missingFields: [],
      requiresExplicitValidation: false,
      summaryPt: `Metadados de morte legada confirmados explicitamente (${metadata.legacyValidation.validatedBy === "gm" ? "Mestre" : "Dono"}).`,
    };
  }

  return {
    status: "tracked",
    missingFields: [],
    requiresExplicitValidation: false,
    summaryPt: "Metadados de morte rastreados pelo motor (causa, corpo e relógio de jogo).",
  };
}

/**
 * Executa a validação explícita de metadados de morte legada (Decisão D4).
 * Fail-closed: recusa se `explicitUserConfirmed !== true`, se o instante for futuro ou se campos forem inválidos.
 */
export function validateLegacyDeathMetadata(
  existing: DeathMetadataRecord | null | undefined,
  input: LegacyDeathValidationInput,
): { ok: true; metadata: DeathMetadataRecord; summaryPt: string } | { ok: false; errorPt: string } {
  if (!input.explicitUserConfirmed) {
    return {
      ok: false,
      errorPt:
        "A validação de morte legada exige confirmação explícita do usuário; nenhum save real é alterado automaticamente.",
    };
  }
  if (
    !Number.isFinite(input.deathAtElapsedSeconds) ||
    input.deathAtElapsedSeconds < 0 ||
    input.deathAtElapsedSeconds > Math.max(0, Math.floor(input.currentElapsedSeconds))
  ) {
    return {
      ok: false,
      errorPt:
        "O instante da morte no relógio de jogo precisa estar entre 0 e o relógio atual da jornada.",
    };
  }
  if (!VALID_CONFIRMED_DEATH_CAUSES.has(input.deathCause)) {
    return {
      ok: false,
      errorPt: "Selecione uma causa de morte SRD válida para confirmar o registro legado.",
    };
  }
  if (!VALID_BODY_STATES.has(input.bodyState)) {
    return {
      ok: false,
      errorPt: "Selecione o estado físico real do corpo para confirmar o registro legado.",
    };
  }

  const nowIso = input.nowIso ?? new Date().toISOString();
  const metadata: DeathMetadataRecord = {
    ...(existing ? structuredClone(existing) : {}),
    deathAtElapsedSeconds: Math.floor(input.deathAtElapsedSeconds),
    deathCause: input.deathCause,
    bodyState: input.bodyState,
    legacyValidation: {
      validatedAtIso: nowIso,
      validatedBy: input.validatedBy,
      ...(input.validatedByUserId ? { validatedByUserId: input.validatedByUserId } : {}),
      ...(input.notePt?.trim() ? { notePt: input.notePt.trim() } : {}),
    },
  };

  return {
    ok: true,
    metadata,
    summaryPt: `Metadados de morte legada confirmados explicitamente (${input.deathCause}, corpo: ${input.bodyState}, relógio: ${Math.floor(input.deathAtElapsedSeconds / 60)} min).`,
  };
}

function formatDurationCompactPt(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe >= SECONDS_PER_DAY) {
    const days = Math.floor(safe / SECONDS_PER_DAY);
    const remHours = Math.floor((safe % SECONDS_PER_DAY) / SECONDS_PER_HOUR);
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }
  if (safe >= SECONDS_PER_HOUR) {
    const hours = Math.floor(safe / SECONDS_PER_HOUR);
    const remMin = Math.floor((safe % SECONDS_PER_HOUR) / 60);
    return remMin > 0 ? `${hours}h ${remMin}min` : `${hours}h`;
  }
  return `${Math.max(1, Math.ceil(safe / 60))} min`;
}

/**
 * Calcula elegibilidade temporal de uma magia de ressurreição considerando o relógio de jogo
 * e eventual tempo pausado por *Gentle Repose* (nunca tempo de parede).
 */
export function evaluateResurrectionDeadline(input: {
  spellId: P5ResurrectionSpellId;
  casterLevel: number;
  currentElapsedSeconds: number;
  metadata?: DeathMetadataRecord | null;
  additionalDelaySeconds?: number;
}): ResurrectionDeadlineSummary {
  const spec = P5_RESURRECTION_SPECS[input.spellId];
  const deathAt = input.metadata?.deathAtElapsedSeconds;
  if (typeof deathAt !== "number" || !Number.isFinite(deathAt) || deathAt < 0) {
    return {
      evaluated: false,
      elapsedSinceDeathSeconds: null,
      effectiveAgeSeconds: null,
      maxAllowedSeconds: null,
      withinLimit: false,
      remainingSeconds: null,
      summaryPt: "Prazo não avaliado: instante da morte no relógio de jogo ainda não foi validado.",
    };
  }

  const extra = Math.max(0, Math.floor(input.additionalDelaySeconds ?? 0));
  const targetClock = Math.max(0, Math.floor(input.currentElapsedSeconds)) + extra;
  const elapsedSinceDeathSeconds = Math.max(0, targetClock - Math.floor(deathAt));

  let pausedSeconds = Math.max(0, Math.floor(input.metadata?.gentleReposePausedSeconds ?? 0));
  if (
    typeof input.metadata?.gentleReposeUntilElapsedSeconds === "number" &&
    input.metadata.gentleReposeUntilElapsedSeconds > deathAt
  ) {
    const coveredUntil = Math.min(targetClock, input.metadata.gentleReposeUntilElapsedSeconds);
    if (coveredUntil > deathAt) {
      pausedSeconds = Math.max(pausedSeconds, coveredUntil - Math.floor(deathAt));
    }
  }

  const effectiveAgeSeconds = Math.max(0, elapsedSinceDeathSeconds - pausedSeconds);
  const cl = Math.max(1, Math.floor(input.casterLevel));
  const maxAllowedSeconds = cl * spec.maxDeadSecondsPerCl;
  const withinLimit = effectiveAgeSeconds <= maxAllowedSeconds;
  const remainingSeconds = Math.max(0, maxAllowedSeconds - effectiveAgeSeconds);

  return {
    evaluated: true,
    elapsedSinceDeathSeconds,
    effectiveAgeSeconds,
    maxAllowedSeconds,
    withinLimit,
    remainingSeconds,
    summaryPt: withinLimit
      ? `Dentro do prazo de ${spec.namePt} (${formatDurationCompactPt(effectiveAgeSeconds)} decorridos; limite ${formatDurationCompactPt(maxAllowedSeconds)} em NC ${cl}).`
      : `Prazo de ${spec.namePt} expirado (${formatDurationCompactPt(effectiveAgeSeconds)} > limite ${formatDurationCompactPt(maxAllowedSeconds)} em NC ${cl}).`,
  };
}

/**
 * Extrai informações de conjuração de Clérigo e ocorrências preparadas não gastas
 * para uma magia P5 específica (mesmo quando marcada `executable: false` no motor de combate).
 */
export function inspectClericResurrectionCapability(
  casterBuild: CharacterBuild,
  casterVitals: HeroVitals | null | undefined,
  spellId: P5ResurrectionSpellId,
): {
  canActNow: boolean;
  clericCasterLevel: number;
  effectiveWisdom: number;
  hasClericClassAccess: boolean;
  preparedOptions: PreparedResurrectionOption[];
} {
  const unit = combatantFromBuild(casterBuild, { x: 0, y: 0 });
  applyStoryHeroVitalsToCombatant(unit, casterVitals ?? undefined, {
    journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
  });

  const clericProg = (unit.casterProgressions ?? []).find((p) => p.listId === "cleric");
  const clericCasterLevel = clericProg?.casterLevel ?? 0;
  const hasClericClassAccess = Boolean(clericProg && clericCasterLevel >= 1);
  const effectiveWisdom = unit.abilities.wis;
  const canActNow = canAct(unit) && !hasCondition(unit, "sleeping") && unit.hp > 0;

  const preparedOptions: PreparedResurrectionOption[] = [];
  const spec = P5_RESURRECTION_SPECS[spellId];
  const spentSet = new Set(casterVitals?.spentPreparedEntryIds ?? []);

  for (const entry of unit.preparedEntries ?? []) {
    if (entry.spent || spentSet.has(entry.entryId)) continue;
    if (entry.progressionId !== "cleric") continue;
    if (canonicalizeSpellId(entry.spellId) !== spellId) continue;
    if (entry.circle < spec.clericCircle) continue;
    preparedOptions.push({
      entryId: entry.entryId,
      spellId,
      progressionId: entry.progressionId,
      circle: entry.circle,
      domainRestricted: entry.domainRestricted,
      labelPt: `${spec.namePt} (${entry.circle}º círculo${entry.domainRestricted ? " · Domínio" : ""})`,
    });
  }

  return {
    canActNow,
    clericCasterLevel,
    effectiveWisdom,
    hasClericClassAccess,
    preparedOptions,
  };
}

/**
 * Avaliador canônico P5-A para conjuração de *Reviver os Mortos* (5º), *Ressurreição* (7º)
 * ou *Ressurreição Verdadeira* (9º) por um Clérigo do grupo sobre um Companheiro Animal morto.
 *
 * Acumula TODOS os motivos de bloqueio de forma explícita e fail-closed (D1, D4, D5).
 */
export function evaluateClericResurrection(
  input: ClericResurrectionEvaluationInput,
): ClericResurrectionEvaluationResult {
  const spec = P5_RESURRECTION_SPECS[input.spellId];
  const blocks: ResurrectionBlockReason[] = [];

  if (!input.outOfCombatAllowed) {
    blocks.push({
      code: "out-of-combat-blocked",
      messagePt:
        input.outOfCombatBlockReasonPt ??
        "Magias de ressurreição exigem 1–10 minutos e só podem ser conjuradas fora de combate ativo e sem incidentes pendentes.",
    });
  }

  const isDead =
    input.targetCompanion.status === "dead" ||
    isCompanionOfficiallyDead(input.targetCompanion.vitals);
  if (!isDead) {
    blocks.push({
      code: "target-not-dead",
      messagePt: `${input.targetCompanion.name} não está morto.`,
    });
  }

  const legacyAssessment = assessDeathMetadata(isDead, input.targetDeathMetadata);
  if (legacyAssessment.requiresExplicitValidation) {
    blocks.push({
      code: "legacy-death-metadata-unverified",
      messagePt: legacyAssessment.summaryPt,
    });
  }

  if (input.ownerHasOtherActiveCompanion) {
    blocks.push({
      code: "owner-already-has-active-companion",
      messagePt: `${input.targetOwnerBuild.name} já possui outro companheiro animal ativo. Libere o companheiro atual antes de reviver ${input.targetCompanion.name}.`,
    });
  }

  if (input.soulWilling === false) {
    blocks.push({
      code: "soul-unwilling",
      messagePt: `A alma de ${input.targetCompanion.name} não está livre ou disposta a retornar.`,
    });
  }

  if (input.attemptedSpontaneousCureConversion) {
    blocks.push({
      code: "spontaneous-cure-conversion-forbidden",
      messagePt: `${spec.namePt} não é magia de Cura e não pode ser conjurada por conversão espontânea de Clérigo (SRD 3.5).`,
    });
  }

  const capability = inspectClericResurrectionCapability(
    input.casterBuild,
    input.casterVitals,
    input.spellId,
  );

  if (!capability.canActNow) {
    blocks.push({
      code: "caster-incapacitated",
      messagePt: `${input.casterBuild.name} precisa estar vivo e consciente para conjurar ${spec.namePt}.`,
    });
  }

  if (!capability.hasClericClassAccess) {
    blocks.push({
      code: "caster-lacks-class-access",
      messagePt: `${input.casterBuild.name} não possui progressão de Clérigo para conjurar ${spec.namePt} (${spec.clericCircle}º círculo).`,
    });
  }

  const holderBuilds: CharacterBuild[] = [
    input.casterBuild,
    ...(input.componentDonorBuilds ?? []).filter((b) => b.id !== input.casterBuild.id),
  ];

  const scrollOptions = listDivineResurrectionScrolls(
    holderBuilds,
    input.spellId,
    capability.clericCasterLevel,
  );
  const componentCheck = evaluateResurrectionMaterialComponents(input.spellId, holderBuilds);

  // Co-op ownership & consentimento explícito do dono do companheiro
  let requiresCoopOwnerConsent = false;
  if (input.coopContext) {
    const casterOwnerId = input.casterBuild.ownerId;
    if (casterOwnerId && casterOwnerId !== input.coopContext.actingUserId) {
      blocks.push({
        code: "ownership-denied",
        messagePt: `Apenas o jogador dono de ${input.casterBuild.name} pode gastar espaços ou componentes deste Clérigo.`,
      });
    }
    const companionOwnerUserId =
      input.targetCompanion.ownerUserId || input.targetOwnerBuild.ownerId;
    if (
      companionOwnerUserId &&
      ((casterOwnerId && casterOwnerId !== companionOwnerUserId) ||
        companionOwnerUserId !== input.coopContext.actingUserId)
    ) {
      requiresCoopOwnerConsent = true;
      if (!input.coopContext.ownerConsentGranted) {
        blocks.push({
          code: "owner-consent-required",
          messagePt: `Aguarda consentimento explícito do jogador dono de ${input.targetOwnerBuild.name} para aplicar ${spec.namePt} (penalidade permanente SRD) em ${input.targetCompanion.name}.`,
        });
      }
    }
  }

  // Disponibilidade de preparo vs pergaminho
  const hasPrepared = capability.preparedOptions.length > 0;
  const usableScrolls = input.strictScrollMaterialIntegrity
    ? scrollOptions.filter((s) => s.materialPriceVerified)
    : scrollOptions;
  const hasScroll = usableScrolls.length > 0;

  if (capability.hasClericClassAccess) {
    if (capability.clericCasterLevel < spec.minCasterLevel && !hasScroll) {
      blocks.push({
        code: "caster-insufficient-level",
        messagePt: `${spec.namePt} (${spec.clericCircle}º círculo) exige NC ${spec.minCasterLevel}+ de Clérigo (${input.casterBuild.name} tem NC ${capability.clericCasterLevel}).`,
      });
    }
    if (capability.effectiveWisdom < spec.minWisdom) {
      blocks.push({
        code: "caster-insufficient-wisdom",
        messagePt: `${spec.namePt} (${spec.clericCircle}º círculo) exige Sabedoria ${spec.minWisdom}+ (${input.casterBuild.name} tem SAB ${capability.effectiveWisdom}).`,
      });
    }
    if (!hasPrepared && !hasScroll) {
      if (scrollOptions.length > 0 && input.strictScrollMaterialIntegrity) {
        blocks.push({
          code: "scroll-missing-material-integrity",
          messagePt: `O pergaminho encontrado não comprova o custo material SRD mínimo (${Math.floor(spec.canonicalScrollMinPriceCp / 100)} PO).`,
        });
      } else {
        blocks.push({
          code: "spell-not-prepared-or-scroll",
          messagePt: `${input.casterBuild.name} não possui ${spec.namePt} (${spec.clericCircle}º círculo) preparado nem pergaminho divino válido.`,
        });
      }
    }
  }

  // Se não há preparo pronto com componentes (ou usuário selecionou pergaminho), verifica uso via pergaminho
  const hasReadyPrepared =
    hasPrepared &&
    capability.clericCasterLevel >= spec.minCasterLevel &&
    capability.effectiveWisdom >= spec.minWisdom &&
    componentCheck.hasSufficientDiamonds &&
    componentCheck.hasHolyWater;
  const usingScroll =
    input.selectedSource?.kind === "scroll" || (!hasReadyPrepared && hasScroll);
  if (!usingScroll) {
    if (!componentCheck.hasSufficientDiamonds) {
      const availGp = Math.floor(componentCheck.availableDiamondCp / 100);
      const missGp = Math.ceil(componentCheck.shortfallDiamondCp / 100);
      blocks.push({
        code: "missing-physical-diamonds",
        messagePt: `${spec.namePt} exige diamantes físicos no valor total de ${spec.diamondCostGp.toLocaleString("pt-BR")} PO (inventário atual: ${availGp.toLocaleString("pt-BR")} PO · faltam ${missGp.toLocaleString("pt-BR")} PO). Ouro em moedas não substitui diamantes fora de um templo.`,
      });
    }
    if (componentCheck.requiresHolyWater && !componentCheck.hasHolyWater) {
      blocks.push({
        code: "missing-holy-water",
        messagePt: `${spec.namePt} exige água benta (aspersão) no inventário físico.`,
      });
    }
  }

  // Causa da morte e condição física do corpo (somente quando metadados já validados — Decisão D4)
  const meta = input.targetDeathMetadata;
  if (!legacyAssessment.requiresExplicitValidation && meta) {
    if (meta.deathCause === "old-age") {
      blocks.push({
        code: "cause-old-age",
        messagePt: `${spec.namePt} não pode restaurar uma criatura morta por velhice (SRD 3.5).`,
      });
    }
    if (meta.deathCause === "death-effect" && !spec.allowsDeathEffect) {
      blocks.push({
        code: "cause-death-effect",
        messagePt: `${spec.namePt} não funciona em criaturas mortas por efeito de morte — exige Ressurreição (7º) ou Ressurreição Verdadeira (9º).`,
      });
    }
    if (meta.deathCause === "turned-undead" && !spec.allowsDestroyedUndead) {
      blocks.push({
        code: "cause-turned-undead",
        messagePt: `${spec.namePt} não funciona em criaturas transformadas em morto-vivo — exige Ressurreição (7º) após destruição do morto-vivo.`,
      });
    }
    if (meta.deathCause === "disintegrate" && spec.bodyRequirement === "whole") {
      blocks.push({
        code: "body-not-whole",
        messagePt: `${spec.namePt} exige corpo inteiro; restos desintegrados exigem Ressurreição (7º) ou Ressurreição Verdadeira (9º).`,
      });
    }

    if (spec.bodyRequirement === "whole" && meta.bodyState !== "whole") {
      blocks.push({
        code: meta.bodyState === "left-behind" ? "body-left-behind" : "body-not-whole",
        messagePt:
          meta.bodyState === "left-behind"
            ? `O corpo de ${input.targetCompanion.name} não está junto ao grupo (alcance: Toque).`
            : `${spec.namePt} exige corpo inteiro (estado atual: ${meta.bodyState}). Use Ressurreição (7º) para restos parciais.`,
      });
    } else if (
      spec.bodyRequirement === "partial" &&
      (meta.bodyState === "destroyed" || meta.bodyState === "left-behind")
    ) {
      blocks.push({
        code: meta.bodyState === "left-behind" ? "body-left-behind" : "body-destroyed",
        messagePt:
          meta.bodyState === "left-behind"
            ? `Nenhuma porção do corpo de ${input.targetCompanion.name} está presente para toque.`
            : `${spec.namePt} exige ao menos uma pequena porção do corpo; corpo totalmente destruído exige Ressurreição Verdadeira (9º).`,
      });
    }
  }

  // Prazo temporal no relógio de jogo
  const effectiveClForDeadline = usingScroll
    ? usableScrolls[0]?.scrollCasterLevel ?? spec.minCasterLevel
    : Math.max(capability.clericCasterLevel, 1);
  const deadline = evaluateResurrectionDeadline({
    spellId: input.spellId,
    casterLevel: effectiveClForDeadline,
    currentElapsedSeconds: input.currentElapsedSeconds,
    metadata: meta,
    additionalDelaySeconds: spec.castingTimeSeconds,
  });
  if (deadline.evaluated && !deadline.withinLimit) {
    blocks.push({
      code: "time-limit-exceeded",
      messagePt: deadline.summaryPt,
    });
  }

  // Prévia e validação da penalidade permanente (Decisão D5)
  let penaltyPreview = null;
  try {
    penaltyPreview = evaluateCompanionResurrectionPenalty({
      ownerBuild: input.targetOwnerBuild,
      companion: input.targetCompanion,
      deathMetadata: meta,
      spellId: input.spellId,
    });
    if (!penaltyPreview.survivable && penaltyPreview.blockReason) {
      blocks.push(penaltyPreview.blockReason);
    }
  } catch (err) {
    blocks.push({
      code: "creature-type-ineligible",
      messagePt:
        err instanceof Error
          ? err.message
          : "Ficha do companheiro inelegível para cálculo de ressurreição.",
    });
  }

  const availableSources: ClericResurrectionEvaluationResult["availableSources"] = [
    ...capability.preparedOptions.map((option) => ({
      kind: "prepared" as const,
      option,
      ready:
        capability.clericCasterLevel >= spec.minCasterLevel &&
        capability.effectiveWisdom >= spec.minWisdom &&
        componentCheck.hasSufficientDiamonds &&
        componentCheck.hasHolyWater,
    })),
    ...usableScrolls.map((option) => ({
      kind: "scroll" as const,
      option,
      ready:
        capability.hasClericClassAccess &&
        capability.effectiveWisdom >= spec.minWisdom &&
        (!input.strictScrollMaterialIntegrity || option.materialPriceVerified),
    })),
  ];

  return {
    spellId: input.spellId,
    spec,
    eligible: blocks.length === 0,
    blocks,
    legacyAssessment,
    casterSummary: {
      heroId: input.casterBuild.id,
      heroName: input.casterBuild.name,
      clericCasterLevel: capability.clericCasterLevel,
      effectiveWisdom: capability.effectiveWisdom,
      hasClericClassAccess: capability.hasClericClassAccess,
      preparedOptions: capability.preparedOptions,
      scrollOptions,
    },
    componentCheck,
    deadline,
    penaltyPreview,
    castingTimeSeconds: spec.castingTimeSeconds,
    requiresCoopOwnerConsent,
    availableSources,
  };
}

/**
 * Gera o plano determinístico e atômico de execução da ressurreição por Clérigo.
 * Fail-closed: lança erro detalhado se houver qualquer bloqueio ativo.
 */
export function planClericResurrection(
  input: ClericResurrectionEvaluationInput,
): ClericResurrectionExecutionPlan {
  const evalResult = evaluateClericResurrection(input);
  if (!evalResult.eligible || !evalResult.penaltyPreview || !evalResult.penaltyPreview.survivable) {
    const first = evalResult.blocks[0]?.messagePt ?? "Ressurreição bloqueada pelas regras SRD 3.5.";
    throw new Error(first);
  }

  const spec = evalResult.spec;
  let chosenSource: ClericResurrectionExecutionPlan["source"] | null = null;
  let materialConsumptions: MaterialConsumptionStep[] = [];
  let casterLevelUsed = evalResult.casterSummary.clericCasterLevel;

  if (input.selectedSource?.kind === "prepared") {
    const req = input.selectedSource;
    const prep = evalResult.casterSummary.preparedOptions.find(
      (opt) => opt.entryId === req.preparedEntryId,
    );
    if (!prep) {
      throw new Error("A ocorrência preparada escolhida não está disponível ou já foi gasta.");
    }
    if (!evalResult.componentCheck.hasSufficientDiamonds || !evalResult.componentCheck.hasHolyWater) {
      throw new Error("Componentes físicos obrigatórios insuficientes para conjuração preparada.");
    }
    chosenSource = {
      kind: "prepared",
      preparedEntryId: prep.entryId,
      circle: prep.circle,
      progressionId: prep.progressionId,
    };
    materialConsumptions = [
      ...evalResult.componentCheck.plannedDiamondConsumptions,
      ...(evalResult.componentCheck.plannedHolyWaterConsumption
        ? [evalResult.componentCheck.plannedHolyWaterConsumption]
        : []),
    ];
  } else if (input.selectedSource?.kind === "scroll") {
    const req = input.selectedSource;
    const scroll = evalResult.casterSummary.scrollOptions.find(
      (s) => s.instanceId === req.instanceId && s.ownerHeroId === req.ownerHeroId,
    );
    if (!scroll) {
      throw new Error("O pergaminho divino selecionado não foi encontrado no inventário.");
    }
    if (input.strictScrollMaterialIntegrity && !scroll.materialPriceVerified) {
      throw new Error("Pergaminho sem comprovação de custo material SRD.");
    }
    chosenSource = {
      kind: "scroll",
      instanceId: scroll.instanceId,
      ownerHeroId: scroll.ownerHeroId,
      scrollCasterLevel: scroll.scrollCasterLevel,
    };
    casterLevelUsed = scroll.scrollCasterLevel;
    materialConsumptions = [
      {
        ownerHeroId: scroll.ownerHeroId,
        instanceId: scroll.instanceId,
        itemId: scroll.itemId,
        labelPt: scroll.labelPt,
        kind: "scroll",
        unitsConsumed: 1,
        valueCpConsumed: spec.canonicalScrollMinPriceCp,
      },
    ];
  } else {
    // Escolha automática determinística: prefere preparo pronto com diamantes; senão pergaminho pronto.
    const readyPrep = evalResult.availableSources.find((s) => s.kind === "prepared" && s.ready);
    const readyScroll = evalResult.availableSources.find((s) => s.kind === "scroll" && s.ready);
    if (readyPrep && readyPrep.kind === "prepared") {
      chosenSource = {
        kind: "prepared",
        preparedEntryId: readyPrep.option.entryId,
        circle: readyPrep.option.circle,
        progressionId: readyPrep.option.progressionId,
      };
      materialConsumptions = [
        ...evalResult.componentCheck.plannedDiamondConsumptions,
        ...(evalResult.componentCheck.plannedHolyWaterConsumption
          ? [evalResult.componentCheck.plannedHolyWaterConsumption]
          : []),
      ];
    } else if (readyScroll && readyScroll.kind === "scroll") {
      chosenSource = {
        kind: "scroll",
        instanceId: readyScroll.option.instanceId,
        ownerHeroId: readyScroll.option.ownerHeroId,
        scrollCasterLevel: readyScroll.option.scrollCasterLevel,
      };
      casterLevelUsed = readyScroll.option.scrollCasterLevel;
      materialConsumptions = [
        {
          ownerHeroId: readyScroll.option.ownerHeroId,
          instanceId: readyScroll.option.instanceId,
          itemId: readyScroll.option.itemId,
          labelPt: readyScroll.option.labelPt,
          kind: "scroll",
          unitsConsumed: 1,
          valueCpConsumed: spec.canonicalScrollMinPriceCp,
        },
      ];
    }
  }

  if (!chosenSource) {
    throw new Error(`Nenhuma fonte pronta disponível para conjurar ${spec.namePt}.`);
  }

  const penalty = evalResult.penaltyPreview;
  const sourceDesc =
    chosenSource.kind === "prepared"
      ? `preparo de ${chosenSource.circle}º círculo (${spec.diamondCostGp.toLocaleString("pt-BR")} PO em diamantes${spec.requiresHolyWater ? " + água benta" : ""})`
      : `pergaminho divino (NC ${chosenSource.scrollCasterLevel})`;

  return {
    spellId: input.spellId,
    spec,
    casterHeroId: input.casterBuild.id,
    casterHeroName: input.casterBuild.name,
    casterLevelUsed,
    source: chosenSource,
    targetCompanionId: input.targetCompanion.id,
    targetCompanionName: input.targetCompanion.name,
    castingTimeSeconds: spec.castingTimeSeconds,
    materialConsumptions,
    penalty,
    nextCompanionHp: penalty.hpOnReturn,
    nextCompanionMaxHp: penalty.nextMaxHp,
    nextDeathLostHd: penalty.nextDeathLostHd,
    nextDeathLostCon: penalty.nextDeathLostCon,
    cleansedNormalPoisonAndDisease: spec.curesNormalPoisonAndDisease,
    summaryPt: `${input.casterBuild.name} conjurou ${spec.namePt} em ${input.targetCompanion.name} via ${sourceDesc} (+${spec.castingTimeLabelPt}). ${penalty.summaryPt}`,
  };
}
