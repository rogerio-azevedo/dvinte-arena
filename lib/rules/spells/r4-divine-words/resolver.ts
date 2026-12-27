import { computeDeterministicFingerprint, deepFreeze, planDivineWordCast } from "./planner";
import { DIVINE_WORD_EFFECT_DEFINITIONS } from "./sources";
import {
  R4_DIVINE_WORDS_CONTRACT_VERSION,
  type DiceExpression,
  type DivineWordCanonicalEvent,
  type DivineWordCastRequest,
  type DivineWordProposal,
  type DivineWordResolution,
  type DivineWordResolutionInput,
  type ExactResolvedDuration,
  type ResolutionStatus,
  type ResolvedBanishmentOutcome,
  type ResolvedEffectOutcome,
  type ResolvedTargetOutcome,
  type VariableRollOutcomeInput,
} from "./types";

const DICE_BOUNDS: Readonly<
  Record<DiceExpression, { readonly count: number; readonly sides: number; readonly min: number; readonly max: number }>
> = Object.freeze({
  "1d4": Object.freeze({ count: 1, sides: 4, min: 1, max: 4 }),
  "2d4": Object.freeze({ count: 2, sides: 4, min: 2, max: 8 }),
  "1d10": Object.freeze({ count: 1, sides: 10, min: 1, max: 10 }),
  "2d6": Object.freeze({ count: 2, sides: 6, min: 2, max: 12 }),
});

function validateVariableRoll(
  rollId: string,
  dice: DiceExpression,
  input: VariableRollOutcomeInput,
): string | null {
  const bounds = DICE_BOUNDS[dice];
  if (!Number.isInteger(input.total) || input.total < bounds.min || input.total > bounds.max) {
    return `Rolagem '${rollId}' (${dice}) fora dos limites válidos [${bounds.min}..${bounds.max}]: recebido ${String(input.total)}.`;
  }
  if (input.diceBreakdown !== undefined) {
    if (input.diceBreakdown.length !== bounds.count) {
      return `Rolagem '${rollId}' (${dice}) exige ${bounds.count} dado(s) em diceBreakdown, recebido ${input.diceBreakdown.length}.`;
    }
    let sum = 0;
    for (const face of input.diceBreakdown) {
      if (!Number.isInteger(face) || face < 1 || face > bounds.sides) {
        return `Rolagem '${rollId}' (${dice}) contém face inválida ${String(face)} (esperado 1..${bounds.sides}).`;
      }
      sum += face;
    }
    if (sum !== input.total) {
      return `Rolagem '${rollId}' (${dice}) divergente: soma de diceBreakdown (${sum}) != total (${input.total}).`;
    }
  }
  return null;
}

function buildResolvedDuration(
  unit: "instantaneous" | "rounds" | "minutes" | "hours",
  kind: "instantaneous" | "fixed" | "rolled",
  value: number | null,
  sourceDice?: DiceExpression,
): ExactResolvedDuration {
  if (kind === "instantaneous" || value === null) {
    return {
      kind: "instantaneous",
      unit: "instantaneous",
      value: null,
      roundsEquivalent: null,
      secondsEquivalent: null,
    };
  }
  if (unit === "rounds") {
    return {
      kind,
      unit,
      value,
      roundsEquivalent: value,
      secondsEquivalent: value * 6,
      sourceDice,
    };
  }
  if (unit === "minutes") {
    return {
      kind,
      unit,
      value,
      roundsEquivalent: value * 10,
      secondsEquivalent: value * 60,
      sourceDice,
    };
  }
  return {
    kind,
    unit: "hours",
    value,
    roundsEquivalent: value * 600,
    secondsEquivalent: value * 3600,
    sourceDice,
  };
}

/**
 * Resolve uma `DivineWordProposal` de forma 100% pura e determinística usando apenas
 * resultados de RM, Vontade (-4) e rolagens de duração/magnitude fornecidos pelo host.
 *
 * - Nunca chama `Math.random`, nunca muta engine, nunca persiste, nunca gasta slot.
 * - RM segue SRD 3.5: teste de NC (1 natural NÃO é falha automática; 20 natural NÃO é sucesso automático).
 * - Vontade (-4) do banimento segue SRD 3.5: 1 natural falha sempre; 20 natural passa sempre;
 *   sucesso anula SOMENTE o banimento, nunca os efeitos principais de DV.
 */
export function resolveDivineWordProposal(
  proposal: DivineWordProposal,
  resolutions: DivineWordResolutionInput = {},
): DivineWordResolution {
  const events: DivineWordCanonicalEvent[] = [];
  const validationErrors: string[] = [];
  const targets: ResolvedTargetOutcome[] = [];

  const pushEvent = (
    kind: DivineWordCanonicalEvent["kind"],
    summaryPt: string,
    extra?: { targetActorId?: string; effectKind?: DivineWordCanonicalEvent["effectKind"] },
  ): void => {
    events.push({
      sequence: events.length + 1,
      kind,
      targetActorId: extra?.targetActorId,
      effectKind: extra?.effectKind,
      summaryPt,
    });
  };

  const { replayFingerprint, ...proposalBody } = proposal;
  if (computeDeterministicFingerprint(proposalBody) !== replayFingerprint) {
    const reason = "Proposta não corresponde ao fingerprint planejado; resolução rejeitada.";
    const body = {
      contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
      proposalId: proposal.proposalId, spellId: proposal.spellId,
      proposalFingerprint: replayFingerprint,
      status: "invalid-resolution-input" as const,
      mutatesEngineState: false as const, spendsResourcesNow: false as const,
      targets: [], events: [], validationErrors: [reason],
    };
    return deepFreeze({ ...body, replayFingerprint: computeDeterministicFingerprint(body) });
  }

  if (proposal.status === "blocked" || proposal.status === "requires-adjudication") {
    pushEvent(
      proposal.status === "blocked" ? "cast-blocked" : "cast-requires-adjudication",
      proposal.status === "blocked"
        ? `Conjuração bloqueada (${proposal.spellId}): nenhum efeito resolvido e nenhum recurso gasto.`
        : `Conjuração pendente de adjudicação (${proposal.spellId}): nenhum dado rolado e nenhum recurso gasto.`,
    );
    const body = {
      contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
      proposalId: proposal.proposalId,
      spellId: proposal.spellId,
      proposalFingerprint: proposal.replayFingerprint,
      status: proposal.status as ResolutionStatus,
      mutatesEngineState: false as const,
      spendsResourcesNow: false as const,
      targets,
      events,
      validationErrors,
    };
    return deepFreeze({
      ...body,
      replayFingerprint: computeDeterministicFingerprint(body),
    });
  }

  const srPlanByTarget = new Map(
    proposal.phasePlan.phase1SpellResistance.map((item) => [item.targetActorId, item]),
  );
  const savePlanByTarget = new Map(
    proposal.phasePlan.phase2BanishmentWillSaves.map((item) => [item.targetActorId, item]),
  );

  for (const target of proposal.targets) {
    if (target.status === "unaffected") {
      pushEvent("target-unaffected", `${target.labelPt}: ${target.unaffectedReasonPt ?? "Não afetado."}`, {
        targetActorId: target.actorId,
      });
      targets.push({
        actorId: target.actorId,
        labelPt: target.labelPt,
        team: target.team,
        isAllyOfCaster: target.isAllyOfCaster,
        isCasterSelf: target.isCasterSelf,
        perception: target.perception,
        status: "unaffected",
        srResult: { required: false, status: "not-needed" },
        mainEffects: target.mainEffects.map((e) => ({
          kind: e.kind,
          status: e.status === "immune" ? "immune" : "requires-adjudication",
          mindAffecting: e.mindAffecting,
          enchantmentSubEffect: e.enchantmentSubEffect,
          reasonPt: e.reasonPt,
        })),
        banishment: {
          status:
            target.banishment.status === "immune"
              ? "immune"
              : target.banishment.status === "blocked-by-dimensional-anchor"
                ? "blocked-by-dimensional-anchor"
                : "not-applicable",
          returnLockoutHours: 24,
          returnLockoutRounds: 14400,
          returnLockoutSeconds: 86400,
          countsAsDeath: false,
          dropsLoot: false,
          reasonPt: target.banishment.reasonPt,
        },
        notesPt: target.unaffectedReasonPt ? [target.unaffectedReasonPt] : [],
      });
      continue;
    }

    if (target.spellResistance.status === "auto-resisted-spell-immunity") {
      pushEvent("sr-resolved", `${target.labelPt}: ${target.spellResistance.reasonPt}`, {
        targetActorId: target.actorId,
      });
      targets.push({
        actorId: target.actorId,
        labelPt: target.labelPt,
        team: target.team,
        isAllyOfCaster: target.isAllyOfCaster,
        isCasterSelf: target.isCasterSelf,
        perception: target.perception,
        status: "resisted-by-sr",
        srResult: { required: false, status: "auto-resisted-spell-immunity" },
        mainEffects: target.mainEffects.map((e) => ({
          kind: e.kind,
          status: e.status === "immune" ? "immune" : "resisted-by-sr",
          mindAffecting: e.mindAffecting,
          enchantmentSubEffect: e.enchantmentSubEffect,
          reasonPt: "Bloqueado por Imunidade à Magia.",
        })),
        banishment: {
          status: target.banishment.status === "applicable" ? "resisted-by-sr" : "not-applicable",
          returnLockoutHours: 24,
          returnLockoutRounds: 14400,
          returnLockoutSeconds: 86400,
          countsAsDeath: false,
          dropsLoot: false,
          reasonPt:
            target.banishment.status === "applicable"
              ? "Banimento bloqueado por Imunidade à Magia."
              : target.banishment.reasonPt,
        },
        notesPt: [target.spellResistance.reasonPt],
      });
      continue;
    }

    // Fase 1 — RM compartilhada por alvo/cast
    let srResult: ResolvedTargetOutcome["srResult"] = { required: false, status: "not-needed" };
    let srPassed = true;
    let srPending = false;
    let srInvalid = false;

    const srPlan = srPlanByTarget.get(target.actorId);
    if (srPlan) {
      const srInput = resolutions.srRolls?.[srPlan.rollId];
      if (!srInput) {
        srPassed = false;
        srPending = true;
        srResult = {
          required: true,
          status: "awaiting-sr",
          bonus: srPlan.totalBonus,
          targetSr: srPlan.targetSr,
        };
        pushEvent(
          "sr-awaiting",
          `${target.labelPt}: aguardando teste único de RM (1d20 + ${srPlan.totalBonus} vs RM ${srPlan.targetSr}).`,
          { targetActorId: target.actorId },
        );
      } else if (
        !Number.isInteger(srInput.naturalD20) ||
        srInput.naturalD20 < 1 ||
        srInput.naturalD20 > 20
      ) {
        srPassed = false;
        srInvalid = true;
        const msg = `Rolagem de RM '${srPlan.rollId}' inválida: naturalD20=${String(srInput.naturalD20)} (esperado inteiro 1..20).`;
        validationErrors.push(msg);
        srResult = {
          required: true,
          status: "invalid-roll",
          bonus: srPlan.totalBonus,
          targetSr: srPlan.targetSr,
        };
        pushEvent("invalid-roll-rejected", msg, { targetActorId: target.actorId });
      } else {
        // SRD 3.5: teste de NC contra RM NÃO tem falha automática no 1 nem sucesso automático no 20
        const total = srInput.naturalD20 + srPlan.totalBonus;
        const overcome = total >= srPlan.targetSr;
        srPassed = overcome;
        srResult = {
          required: true,
          status: overcome ? "overcome" : "resisted",
          naturalD20: srInput.naturalD20,
          bonus: srPlan.totalBonus,
          total,
          targetSr: srPlan.targetSr,
        };
        pushEvent(
          "sr-resolved",
          `${target.labelPt}: RM ${overcome ? "superada" : "resistiu"} (${srInput.naturalD20} + ${srPlan.totalBonus} = ${total} vs RM ${srPlan.targetSr}).`,
          { targetActorId: target.actorId },
        );
      }
    }

    if (srInvalid) {
      targets.push({
        actorId: target.actorId,
        labelPt: target.labelPt,
        team: target.team,
        isAllyOfCaster: target.isAllyOfCaster,
        isCasterSelf: target.isCasterSelf,
        perception: target.perception,
        status: "invalid-roll-input",
        srResult,
        mainEffects: target.mainEffects.map((e) => ({
          kind: e.kind,
          status: "invalid-roll",
          mindAffecting: e.mindAffecting,
          enchantmentSubEffect: e.enchantmentSubEffect,
          reasonPt: "Entrada de RM inválida.",
        })),
        banishment: {
          status: target.banishment.status === "applicable" ? "invalid-roll" : "not-applicable",
          returnLockoutHours: 24,
          returnLockoutRounds: 14400,
          returnLockoutSeconds: 86400,
          countsAsDeath: false,
          dropsLoot: false,
          reasonPt: "Entrada de RM inválida.",
        },
        notesPt: ["Rolagem de RM rejeitada por validação estrita."],
      });
      continue;
    }

    if (srPending) {
      targets.push({
        actorId: target.actorId,
        labelPt: target.labelPt,
        team: target.team,
        isAllyOfCaster: target.isAllyOfCaster,
        isCasterSelf: target.isCasterSelf,
        perception: target.perception,
        status: "partially-pending-rolls",
        srResult,
        mainEffects: target.mainEffects.map((e) => ({
          kind: e.kind,
          status: e.status === "immune" ? "immune" : "awaiting-sr",
          mindAffecting: e.mindAffecting,
          enchantmentSubEffect: e.enchantmentSubEffect,
          reasonPt: e.status === "immune" ? e.reasonPt : "Aguardando resultado da RM compartilhada.",
        })),
        banishment: {
          status: target.banishment.status === "applicable" ? "awaiting-sr" : "not-applicable",
          returnLockoutHours: 24,
          returnLockoutRounds: 14400,
          returnLockoutSeconds: 86400,
          countsAsDeath: false,
          dropsLoot: false,
          reasonPt:
            target.banishment.status === "applicable"
              ? "Aguardando resultado da RM compartilhada antes do teste de Vontade (-4)."
              : target.banishment.reasonPt,
        },
        notesPt: ["RM compartilhada ainda não resolvida."],
      });
      continue;
    }

    if (!srPassed) {
      targets.push({
        actorId: target.actorId,
        labelPt: target.labelPt,
        team: target.team,
        isAllyOfCaster: target.isAllyOfCaster,
        isCasterSelf: target.isCasterSelf,
        perception: target.perception,
        status: "resisted-by-sr",
        srResult,
        mainEffects: target.mainEffects.map((e) => ({
          kind: e.kind,
          status: e.status === "immune" ? "immune" : "resisted-by-sr",
          mindAffecting: e.mindAffecting,
          enchantmentSubEffect: e.enchantmentSubEffect,
          reasonPt: e.status === "immune" ? e.reasonPt : "Resistido pela RM compartilhada.",
        })),
        banishment: {
          status: target.banishment.status === "applicable" ? "resisted-by-sr" : "not-applicable",
          returnLockoutHours: 24,
          returnLockoutRounds: 14400,
          returnLockoutSeconds: 86400,
          countsAsDeath: false,
          dropsLoot: false,
          reasonPt:
            target.banishment.status === "applicable"
              ? "Resistido pela RM compartilhada (Vontade -4 não rolado)."
              : target.banishment.reasonPt,
        },
        notesPt: ["RM resistiu à magia inteira (efeitos principais e banimento)."],
      });
      continue;
    }

    // RM superada ou desnecessária -> Resolver efeitos principais (SEM save) + banimento (Vontade -4 separado)
    const resolvedEffects: ResolvedEffectOutcome[] = [];
    let targetHasPending = false;
    let targetHasInvalid = false;

    for (const eff of target.mainEffects) {
      if (eff.status === "immune") {
        pushEvent("main-effect-immune", `${target.labelPt}: imune a ${eff.kind} (${eff.reasonPt}).`, {
          targetActorId: target.actorId,
          effectKind: eff.kind,
        });
        resolvedEffects.push({
          kind: eff.kind,
          status: "immune",
          mindAffecting: eff.mindAffecting,
          enchantmentSubEffect: eff.enchantmentSubEffect,
          reasonPt: eff.reasonPt,
        });
        continue;
      }

      const def = DIVINE_WORD_EFFECT_DEFINITIONS[eff.kind];
      let resolvedDuration: ExactResolvedDuration | undefined;
      let strengthPenaltyPoints: number | undefined;

      if (def.duration.kind === "instantaneous") {
        resolvedDuration = buildResolvedDuration("instantaneous", "instantaneous", null);
      } else if (def.duration.kind === "fixed") {
        resolvedDuration = buildResolvedDuration(
          def.duration.unit,
          "fixed",
          def.duration.fixedValue ?? 1,
        );
      } else if (def.duration.kind === "rolled" && eff.durationRollId && def.duration.dice) {
        const rollIn = resolutions.variableRolls?.[eff.durationRollId];
        if (!rollIn) {
          targetHasPending = true;
          pushEvent(
            "main-effect-awaiting-roll",
            `${target.labelPt}: aguardando rolagem de duração ${def.duration.dice} ${def.duration.unit} (${eff.durationRollId}).`,
            { targetActorId: target.actorId, effectKind: eff.kind },
          );
          resolvedEffects.push({
            kind: eff.kind,
            status: "awaiting-roll",
            appliesHelpless: eff.appliesHelpless,
            mindAffecting: eff.mindAffecting,
            enchantmentSubEffect: eff.enchantmentSubEffect,
            killedDisposition: eff.killedDisposition,
            reasonPt: `Aguardando rolagem de duração '${eff.durationRollId}' (${def.duration.dice} ${def.duration.unit}).`,
          });
          continue;
        }
        const err = validateVariableRoll(eff.durationRollId, def.duration.dice, rollIn);
        if (err) {
          targetHasInvalid = true;
          validationErrors.push(err);
          pushEvent("invalid-roll-rejected", err, {
            targetActorId: target.actorId,
            effectKind: eff.kind,
          });
          resolvedEffects.push({
            kind: eff.kind,
            status: "invalid-roll",
            appliesHelpless: eff.appliesHelpless,
            mindAffecting: eff.mindAffecting,
            enchantmentSubEffect: eff.enchantmentSubEffect,
            reasonPt: err,
          });
          continue;
        }
        resolvedDuration = buildResolvedDuration(
          def.duration.unit,
          "rolled",
          rollIn.total,
          def.duration.dice,
        );
      }

      if (eff.magnitudeRollId && def.magnitudeDice) {
        const magIn = resolutions.variableRolls?.[eff.magnitudeRollId];
        if (!magIn) {
          targetHasPending = true;
          pushEvent(
            "main-effect-awaiting-roll",
            `${target.labelPt}: aguardando rolagem de redução de Força ${def.magnitudeDice} (${eff.magnitudeRollId}).`,
            { targetActorId: target.actorId, effectKind: eff.kind },
          );
          resolvedEffects.push({
            kind: eff.kind,
            status: "awaiting-roll",
            duration: resolvedDuration,
            appliesHelpless: eff.appliesHelpless,
            mindAffecting: eff.mindAffecting,
            enchantmentSubEffect: eff.enchantmentSubEffect,
            reasonPt: `Aguardando rolagem de magnitude '${eff.magnitudeRollId}' (${def.magnitudeDice} Força).`,
          });
          continue;
        }
        const err = validateVariableRoll(eff.magnitudeRollId, def.magnitudeDice, magIn);
        if (err) {
          targetHasInvalid = true;
          validationErrors.push(err);
          pushEvent("invalid-roll-rejected", err, {
            targetActorId: target.actorId,
            effectKind: eff.kind,
          });
          resolvedEffects.push({
            kind: eff.kind,
            status: "invalid-roll",
            duration: resolvedDuration,
            appliesHelpless: eff.appliesHelpless,
            mindAffecting: eff.mindAffecting,
            enchantmentSubEffect: eff.enchantmentSubEffect,
            reasonPt: err,
          });
          continue;
        }
        strengthPenaltyPoints = magIn.total;
      }

      pushEvent(
        "main-effect-proposed",
        `${target.labelPt}: efeito proposto '${eff.kind}'${resolvedDuration?.value !== null && resolvedDuration ? ` (${resolvedDuration.value} ${resolvedDuration.unit})` : ""}${strengthPenaltyPoints !== undefined ? ` (-${strengthPenaltyPoints} FOR)` : ""}${eff.killedDisposition ? ` [${eff.killedDisposition}]` : ""}.`,
        { targetActorId: target.actorId, effectKind: eff.kind },
      );

      resolvedEffects.push({
        kind: eff.kind,
        status: "applied-in-proposal",
        duration: resolvedDuration,
        strengthPenaltyPoints,
        appliesHelpless: eff.appliesHelpless,
        mindAffecting: eff.mindAffecting,
        enchantmentSubEffect: eff.enchantmentSubEffect,
        killedDisposition: eff.killedDisposition,
        reasonPt: eff.reasonPt,
      });
    }

    // Fase 2 — Banimento Extraplanar (Vontade -4 anula SOMENTE banimento)
    let resolvedBanishment: ResolvedBanishmentOutcome;
    const savePlan = savePlanByTarget.get(target.actorId);

    if (target.banishment.status !== "applicable" || !savePlan) {
      resolvedBanishment = {
        status:
          target.banishment.status === "immune"
            ? "immune"
            : target.banishment.status === "blocked-by-dimensional-anchor"
              ? "blocked-by-dimensional-anchor"
              : "not-applicable",
        returnLockoutHours: 24,
        returnLockoutRounds: 14400,
        returnLockoutSeconds: 86400,
        countsAsDeath: false,
        dropsLoot: false,
        reasonPt: target.banishment.reasonPt,
      };
    } else {
      const saveIn = resolutions.banishmentWillSaves?.[savePlan.rollId];
      if (!saveIn) {
        targetHasPending = true;
        pushEvent(
          "banishment-awaiting-save",
          `${target.labelPt}: aguardando teste de Vontade (-4) contra CD ${savePlan.spellSaveDc} somente para banimento.`,
          { targetActorId: target.actorId },
        );
        resolvedBanishment = {
          status: "awaiting-will-save",
          returnLockoutHours: 24,
          returnLockoutRounds: 14400,
          returnLockoutSeconds: 86400,
          countsAsDeath: false,
          dropsLoot: false,
          reasonPt: `Aguardando teste de Vontade (-4) '${savePlan.rollId}' contra CD ${savePlan.spellSaveDc}.`,
        };
      } else {
        const willBonus = savePlan.targetWillBonus;
        if (
          "willBonusOverride" in saveIn ||
          !Number.isInteger(saveIn.naturalD20) ||
          saveIn.naturalD20 < 1 ||
          saveIn.naturalD20 > 20 ||
          willBonus === undefined ||
          !Number.isFinite(willBonus) ||
          !Number.isInteger(willBonus)
        ) {
          targetHasInvalid = true;
          const msg = `Rolagem de Vontade (-4) '${savePlan.rollId}' inválida: naturalD20=${String(saveIn.naturalD20)}, willBonus=${String(willBonus)}.`;
          validationErrors.push(msg);
          pushEvent("invalid-roll-rejected", msg, { targetActorId: target.actorId });
          resolvedBanishment = {
            status: "invalid-roll",
            returnLockoutHours: 24,
            returnLockoutRounds: 14400,
            returnLockoutSeconds: 86400,
            countsAsDeath: false,
            dropsLoot: false,
            reasonPt: msg,
          };
        } else {
          const total = saveIn.naturalD20 + willBonus + savePlan.savePenalty;
          const natural1AutoFail = saveIn.naturalD20 === 1;
          const natural20AutoSuccess = saveIn.naturalD20 === 20;
          const succeeded = natural20AutoSuccess
            ? true
            : natural1AutoFail
              ? false
              : total >= savePlan.spellSaveDc;

          pushEvent(
            "banishment-save-resolved",
            `${target.labelPt}: Vontade (-4) ${succeeded ? "passou" : "falhou"} (${saveIn.naturalD20} + ${willBonus} - 4 = ${total} vs CD ${savePlan.spellSaveDc}).`,
            { targetActorId: target.actorId },
          );

          if (succeeded) {
            pushEvent(
              "banishment-negated",
              `${target.labelPt}: banimento anulado por Vontade (-4); efeitos principais de DV permanecem inalterados.`,
              { targetActorId: target.actorId },
            );
            resolvedBanishment = {
              status: "negated-by-will-save",
              willSaveResult: {
                naturalD20: saveIn.naturalD20,
                willBonus,
                penalty: -4,
                total,
                dc: savePlan.spellSaveDc,
                natural1AutoFail,
                natural20AutoSuccess,
                succeeded: true,
              },
              returnLockoutHours: 24,
              returnLockoutRounds: 14400,
              returnLockoutSeconds: 86400,
              countsAsDeath: false,
              dropsLoot: false,
              reasonPt:
                "Vontade (-4) bem-sucedida: anula somente o banimento extraplanar (efeitos de DV mantidos).",
            };
          } else {
            pushEvent(
              "banishment-proposed",
              `${target.labelPt}: banido instantaneamente para o plano natal (sem retorno por 24h; não conta como morte nem gera loot).`,
              { targetActorId: target.actorId },
            );
            resolvedBanishment = {
              status: "banished-in-proposal",
              willSaveResult: {
                naturalD20: saveIn.naturalD20,
                willBonus,
                penalty: -4,
                total,
                dc: savePlan.spellSaveDc,
                natural1AutoFail,
                natural20AutoSuccess,
                succeeded: false,
              },
              returnLockoutHours: 24,
              returnLockoutRounds: 14400,
              returnLockoutSeconds: 86400,
              countsAsDeath: false,
              dropsLoot: false,
              reasonPt:
                "Falha em Vontade (-4): banido ao plano natal sem retorno por no mínimo 24h (não é morte nem loot).",
            };
          }
        }
      }
    }

    const targetStatus: ResolvedTargetOutcome["status"] = targetHasInvalid
      ? "invalid-roll-input"
      : targetHasPending
        ? "partially-pending-rolls"
        : "resolved-in-proposal";

    targets.push({
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf: target.isCasterSelf,
      perception: target.perception,
      status: targetStatus,
      srResult,
      mainEffects: resolvedEffects,
      banishment: resolvedBanishment,
      notesPt: [target.mainPackageReasonPt],
    });
  }

  const anyInvalid = validationErrors.length > 0;
  const anyPending = targets.some((t) => t.status === "partially-pending-rolls");

  const status: ResolutionStatus = anyInvalid
    ? "invalid-resolution-input"
    : anyPending
      ? "awaiting-rolls"
      : "resolved-proposal";

  const body = {
    contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
    proposalId: proposal.proposalId,
    spellId: proposal.spellId,
    proposalFingerprint: proposal.replayFingerprint,
    status,
    mutatesEngineState: false as const,
    spendsResourcesNow: false as const,
    targets,
    events,
    validationErrors,
  };

  return deepFreeze({
    ...body,
    replayFingerprint: computeDeterministicFingerprint(body),
  });
}

export interface DivineWordReplayVerification {
  readonly proposal: DivineWordProposal;
  readonly resolution: DivineWordResolution;
  readonly matchesExpectedProposal: boolean;
  readonly matchesExpectedResolution: boolean;
}

/**
 * Reexecuta proposta + resolução do zero para auditar determinismo e replay idempotente.
 */
export function replayDivineWordCast(
  request: DivineWordCastRequest,
  resolutions: DivineWordResolutionInput = {},
  expected?: {
    readonly proposalFingerprint?: string;
    readonly resolutionFingerprint?: string;
  },
): DivineWordReplayVerification {
  const proposal = planDivineWordCast(request);
  const resolution = resolveDivineWordProposal(proposal, resolutions);
  return deepFreeze({
    proposal,
    resolution,
    matchesExpectedProposal:
      expected?.proposalFingerprint === undefined ||
      proposal.replayFingerprint === expected.proposalFingerprint,
    matchesExpectedResolution:
      expected?.resolutionFingerprint === undefined ||
      resolution.replayFingerprint === expected.resolutionFingerprint,
  });
}
