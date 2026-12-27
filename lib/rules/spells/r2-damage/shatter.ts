import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  combatDistanceFeet,
  combatantElevationFeet,
  elevationAt,
  hasCombatLineOfEffect,
  hasCombatLineOfSight,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
  terrainDistanceFeet,
} from "../../terrain";
import type { Combatant } from "../../types";
import { computeSpellRangeFeet } from "../runtime-contract";
import { getR2SpellSpec } from "./specs";
import {
  GENERIC_UNPERCEIVED_OBJECT_ERROR,
  assertDirectCombatantPerceived,
  assertDirectObjectPerceived,
  buildR2FrozenRollPlan,
  evaluateAuthoritativeSave,
  evaluateAuthoritativeSrCheck,
  hasIdInCollection,
  previewPureEnergyMitigation,
  r2Failure,
  validateAuthoritativeDiceRoll,
  validateAuthoritativePerception,
  validateR2CastOrigin,
  validateR2ExecutionContext,
  verifyFrozenPlanAndRollSources,
} from "./shared";
import type {
  R2AuthoritativeD20Roll,
  R2AuthoritativeSaveRoll,
  R2HostPrivatePlannedEvent,
  R2HostPrivateRollRequirement,
  ShatterBrittleMaterial,
  ShatterCrystallineOutcome,
  ShatterMaterialKind,
  ShatterObjectDescriptor,
  ShatterObjectOutcome,
  ShatterRequest,
  ShatterResolutionResult,
} from "./types";

const SHATTER_BRITTLE_MATERIALS = new Set<ShatterBrittleMaterial>([
  "crystal",
  "glass",
  "ceramic",
  "porcelain",
]);

/** Verifica estritamente o material explícito modelado — NUNCA infere por nome ou token. */
export function isShatterBrittleMaterial(
  material: ShatterMaterialKind | undefined,
): material is ShatterBrittleMaterial {
  return material !== undefined && SHATTER_BRITTLE_MATERIALS.has(material as ShatterBrittleMaterial);
}

/** SRD 3.5: modo área afeta objetos frágeis não-mágicos de até 1 lb por nível de conjurador. */
export function computeShatterAreaWeightLimitLb(casterLevel: number): number {
  return Math.max(1, Math.floor(casterLevel));
}

/** SRD 3.5: modo objeto único afeta 1 objeto sólido não-mágico de até 10 lb por nível de conjurador. */
export function computeShatterSingleObjectWeightLimitLb(casterLevel: number): number {
  return Math.max(1, Math.floor(casterLevel)) * 10;
}

/** SRD 3.5: modo criatura cristalina causa 1d6/NC sônico (máx. 10d6). */
export function computeShatterCrystallineDiceCount(casterLevel: number): number {
  return Math.min(10, Math.max(1, Math.floor(casterLevel)));
}

function findSrRoll(
  srChecks: readonly R2AuthoritativeD20Roll[] | undefined,
  primaryKey: string,
  fallbackKey?: string,
): R2AuthoritativeD20Roll | undefined {
  if (!srChecks) return undefined;
  return (
    srChecks.find((r) => r.targetId === primaryKey) ??
    (fallbackKey ? srChecks.find((r) => r.targetId === fallbackKey) : undefined)
  );
}

function findSaveRoll(
  saves: readonly R2AuthoritativeSaveRoll[] | undefined,
  primaryKey: string,
  fallbackKey?: string,
): R2AuthoritativeSaveRoll | undefined {
  if (!saves) return undefined;
  return (
    saves.find((r) => r.targetId === primaryKey) ??
    (fallbackKey ? saves.find((r) => r.targetId === fallbackKey) : undefined)
  );
}

function isObjectInAntimagic(
  state: ShatterRequest["state"],
  obj: ShatterObjectDescriptor,
  holder?: Combatant,
): boolean {
  if (holder) {
    return hasAntimagicSuppressionAt(state, holder);
  }
  const elev = obj.elevationFeet ?? elevationAt(state.map, obj.position);
  return hasAntimagicSuppressionAt(
    state,
    { position: obj.position, size: "medium" },
    obj.position,
    elev,
  );
}

/**
 * Resolver puro (PRIVADO DO HOST) de **Despedaçar (`shatter`)**.
 *
 * - Exige `execution` (trava `actionId`/`stateRevision`/`frozenPlan`) e `perception` autoritativa.
 * - Seleção direta (`crystalline-creature` e `single-solid-object`) falha fechado com erro genérico se alvo não percebido.
 * - Zero `Math.random`, zero eventos em `needs-rolls`, zero inferência por nome/token.
 */
export function resolveShatterPlan(request: ShatterRequest): ShatterResolutionResult {
  const execCheck = validateR2ExecutionContext(request.execution);
  if (!execCheck.ok) return execCheck;

  const perceptionCheck = validateAuthoritativePerception(request.perception, request.actor);
  if (!perceptionCheck.ok) return perceptionCheck;

  const { execution } = execCheck;
  const { perception } = perceptionCheck;

  const spec = getR2SpellSpec("shatter");
  const originCheck = validateR2CastOrigin(
    request.state,
    request.actor,
    "shatter",
    request.origin,
    Boolean(request.defensive),
    request.hostOrigin,
  );
  if (!originCheck.ok) return originCheck;

  const { origin, aooContract } = originCheck;
  const cl = origin.effectiveCasterLevel;
  const rangeFeet = computeSpellRangeFeet(spec.rangeSpec, 25, cl);
  const { state, actor } = request;

  if (
    request.mode !== "area-brittle-objects" &&
    request.mode !== "single-solid-object" &&
    request.mode !== "crystalline-creature"
  ) {
    return r2Failure("INVALID_SHATTER_MODE", `Modo de Despedaçar inválido: ${String(request.mode)}.`);
  }

  // ==========================================================================
  // CASO 3: CRIATURA CRISTALINA (1d6/NC máx. 10d6 sônico, Fortitude metade, RM)
  // ==========================================================================
  if (request.mode === "crystalline-creature") {
    if (!request.targetCreatureId) {
      return r2Failure("TARGET_NOT_FOUND", "Selecione uma criatura alvo para Despedaçar.");
    }
    // Gate de percepção ANTES de consultar o estado do alvo (zero vazamento de nome/ID/existência).
    const directPermErr = assertDirectCombatantPerceived(perception, request.targetCreatureId);
    if (directPermErr) return directPermErr;

    const target = state.combatants.find((c) => c.id === request.targetCreatureId);
    if (!target) {
      return r2Failure("TARGET_NOT_FOUND", "Alvo selecionado indisponível.");
    }
    if (
      hasCondition(target, "dead") ||
      target.hp <= -10 ||
      ((target.undead || target.construct) && target.hp <= 0)
    ) {
      return r2Failure("TARGET_DEAD", `${target.name} já está destruído/morto e não é alvo válido.`);
    }
    if (combatDistanceFeet(state, actor, target) > rangeFeet) {
      return r2Failure(
        "OUT_OF_RANGE",
        `${target.name} está fora do alcance Curto (${rangeFeet} pés) de Despedaçar.`,
      );
    }
    if (!hasCombatantLineOfSight(state, actor, target)) {
      return r2Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${target.name}.`);
    }
    if (!hasCombatantLineOfEffect(state, actor, target)) {
      return r2Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até ${target.name}.`);
    }

    const currentPlanBase = buildR2FrozenRollPlan({
      execution,
      origin,
      casterId: actor.id,
      targetSnapshotIds: [target.id],
      requiredRollKeys: [],
      contextTag: `shatter:crystalline:${target.id}`,
    });

    // Metadado explícito obrigatório — NUNCA inferir por `target.name` ou `templateId`.
    const crystalMeta = request.crystallineByCombatantId?.[target.id];
    if (!crystalMeta) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan: currentPlanBase,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;

      const reason = `${target.name} não possui metadado estruturado de composição cristalina (nunca inferido por nome/token); adjudicação do Mestre necessária sem aplicar dano automático.`;
      const outcome: ShatterCrystallineOutcome = {
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        verdict: "gm-adjudication-missing-metadata",
        diceCount: computeShatterCrystallineDiceCount(cl),
        dieSides: 6,
        rolledDice: [],
        rawDamage: 0,
        postSaveDamage: 0,
        finalDamage: 0,
        damageType: "sonic",
        ignoreDr: true,
        energyAbsorptionDeltas: [],
        gmAdjudicationRequired: true,
        summaryPt: reason,
      };
      return {
        ok: true,
        visibility: "host-private",
        status: "gm-adjudication",
        spellId: "shatter",
        mode: "crystalline-creature",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: false,
        shouldSpendAction: false,
        crystallineOutcome: outcome,
        gmAdjudicationRequired: true,
        gmAdjudicationReasonsPt: [reason],
        events: [
          {
            visibility: "host-private",
            hiddenFromPlayers: false,
            type: "info",
            actorId: actor.id,
            targetId: target.id,
            manualAdjudication: true,
            message: `[Adjudicação GM — Despedaçar] ${reason}`,
            r2Meta: {
              spellId: "shatter",
              mode: "crystalline-creature",
              missingMetadataFields: ["isCrystalline"],
            },
          },
        ],
      };
    }

    if (!crystalMeta.isCrystalline) {
      return r2Failure(
        "TARGET_NOT_CRYSTALLINE",
        `${target.name} não é uma criatura cristalina e não pode receber dano de Despedaçar.`,
      );
    }

    const diceCount = computeShatterCrystallineDiceCount(cl);

    if (hasAntimagicSuppressionAt(state, target)) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan: currentPlanBase,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;

      const msg = `${target.name} está dentro de um Campo Antimagia; Despedaçar é suprimido (0 de dano).`;
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "shatter",
        mode: "crystalline-creature",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        crystallineOutcome: {
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          verdict: "suppressed-antimagic",
          diceCount,
          dieSides: 6,
          rolledDice: [],
          rawDamage: 0,
          postSaveDamage: 0,
          finalDamage: 0,
          damageType: "sonic",
          ignoreDr: true,
          energyAbsorptionDeltas: [],
          gmAdjudicationRequired: false,
          summaryPt: msg,
        },
        gmAdjudicationRequired: false,
        gmAdjudicationReasonsPt: [],
        events: [
          { visibility: "host-private", hiddenFromPlayers: false, type: "info", actorId: actor.id, targetId: target.id, message: msg },
        ],
      };
    }

    if (hasIdInCollection(request.silencedCombatantIds, target.id)) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan: currentPlanBase,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;

      const msg = `${target.name} está sob Silêncio mágico e é imune ao dano sônico de Despedaçar (0 de dano).`;
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "shatter",
        mode: "crystalline-creature",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        crystallineOutcome: {
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          verdict: "immune-silence",
          diceCount,
          dieSides: 6,
          rolledDice: [],
          rawDamage: 0,
          postSaveDamage: 0,
          finalDamage: 0,
          damageType: "sonic",
          ignoreDr: true,
          energyAbsorptionDeltas: [],
          gmAdjudicationRequired: false,
          summaryPt: msg,
        },
        gmAdjudicationRequired: false,
        gmAdjudicationReasonsPt: [],
        events: [
          { visibility: "host-private", hiddenFromPlayers: false, type: "info", actorId: actor.id, targetId: target.id, message: msg },
        ],
      };
    }

    const usedRollSourcesByKey: Record<string, string> = {};
    const srKey = `sr:${target.id}`;
    const srRoll = findSrRoll(request.rolls?.srChecks, target.id);
    const srEval = evaluateAuthoritativeSrCheck({
      state,
      actor,
      target,
      spec,
      effectiveCl: cl,
      perceivedByCaster: true,
      loweredVoluntarily: hasIdInCollection(request.loweredSrTargetIds, target.id),
      injectedRoll: srRoll,
    });
    if ("ok" in srEval) return srEval;

    if (srEval.status === "needs-roll") {
      const reqs: R2HostPrivateRollRequirement[] = [
        {
          visibility: "host-private",
          rollKey: srKey,
          kind: "spell-resistance",
          spellId: "shatter",
          casterId: actor.id,
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          casterLevel: cl,
          penetrationBonus: srEval.penetration,
          effectiveSr: srEval.effectiveSr,
          naturalAutoApplies: false,
          reasonPt: `Teste de nível de conjurador contra RM ${srEval.effectiveSr} de ${target.name} para Despedaçar.`,
        },
      ];
      const frozenPlan = buildR2FrozenRollPlan({
        execution,
        origin,
        casterId: actor.id,
        targetSnapshotIds: [target.id],
        requiredRollKeys: [srKey],
        contextTag: `shatter:crystalline:${target.id}`,
      });
      return {
        ok: true,
        visibility: "host-private",
        status: "needs-rolls",
        spellId: "shatter",
        origin,
        aooContract,
        frozenPlan,
        requiredRolls: reqs,
        events: [],
        shouldSpendSlot: false,
        shouldSpendAction: false,
        costCommitNotePt: "Aguardando rolagem autoritativa de RM antes de emitir eventos de dano.",
      };
    }

    if (srEval.status === "resolved" && srEval.record.rollSourceId) {
      usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
    }

    if (srEval.record.resisted) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan: currentPlanBase,
        rolls: request.rolls,
        usedRollSourcesByKey,
      });
      if (!lockCheck.ok) return lockCheck;

      const msg = `${target.name} resiste a Despedaçar via RM (0 de dano).`;
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "shatter",
        mode: "crystalline-creature",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        crystallineOutcome: {
          targetId: target.id,
          targetName: target.name,
          perceivedByCaster: true,
          verdict: "resisted-sr",
          diceCount,
          dieSides: 6,
          rolledDice: [],
          rawDamage: 0,
          postSaveDamage: 0,
          finalDamage: 0,
          damageType: "sonic",
          ignoreDr: true,
          sr: srEval.record,
          energyAbsorptionDeltas: [],
          gmAdjudicationRequired: false,
          summaryPt: msg,
        },
        gmAdjudicationRequired: false,
        gmAdjudicationReasonsPt: [],
        events: srEval.status === "resolved" ? [srEval.event] : [],
      };
    }

    const dmgKey = "damage:shatter";
    const saveKey = `save:fort:${target.id}`;
    const requiredRolls: R2HostPrivateRollRequirement[] = [];
    if (!request.rolls?.damageRoll) {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: dmgKey,
        kind: "damage",
        spellId: "shatter",
        diceCount,
        dieSides: 6,
        flatBonus: 0,
        formula: `${diceCount}d6`,
        damageCategory: "sonic",
        allowsCritical: false,
        reasonPt: `Dano sônico de Despedaçar contra criatura cristalina (${diceCount}d6, NC ${cl}, máx. 10d6).`,
      });
    }

    const saveEval = evaluateAuthoritativeSave({
      state,
      actor,
      target,
      saveType: "fort",
      dc: origin.saveDc,
      saveCtx: {
        source: "spell",
        school: spec.school,
        sourceLabel: spec.namePt,
        halfOnSave: true,
        evasionEligible: false,
      },
      perceivedByCaster: true,
      injectedRoll: findSaveRoll(request.rolls?.saves, target.id),
      affectsObjects: true,
    });
    if ("ok" in saveEval) return saveEval;
    if (saveEval.status === "needs-roll") {
      requiredRolls.push({
        visibility: "host-private",
        rollKey: saveKey,
        kind: "save",
        spellId: "shatter",
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        saveType: "fort",
        dc: origin.saveDc,
        bonus: saveEval.bonus,
        modifiers: saveEval.modifiers,
        effect: "half",
        evasionEligible: false,
        naturalAutoApplies: saveEval.naturalAuto,
        reasonPt: `Fortitude metade (CD ${origin.saveDc}) de ${target.name} contra Despedaçar.`,
      });
    }

    if (requiredRolls.length > 0) {
      const frozenPlan = buildR2FrozenRollPlan({
        execution,
        origin,
        casterId: actor.id,
        targetSnapshotIds: [target.id],
        requiredRollKeys: requiredRolls.map((r) => r.rollKey),
        contextTag: `shatter:crystalline:${target.id}`,
      });
      return {
        ok: true,
        visibility: "host-private",
        status: "needs-rolls",
        spellId: "shatter",
        origin,
        aooContract,
        frozenPlan,
        requiredRolls,
        events: [],
        shouldSpendSlot: false,
        shouldSpendAction: false,
        costCommitNotePt: "Aguardando rolagem autoritativa de dano sônico e/ou Fortitude antes de emitir eventos.",
      };
    }

    const validDamage = validateAuthoritativeDiceRoll(
      request.rolls!.damageRoll!,
      diceCount,
      6,
      "dano sônico de Despedaçar",
    );
    if (!validDamage.ok) return validDamage;

    const saveResolved = saveEval as Extract<typeof saveEval, { status: "resolved" }>;
    usedRollSourcesByKey[dmgKey] = request.rolls!.damageRoll!.rollSourceId;
    if (saveResolved.record.rollSourceId) {
      usedRollSourcesByKey[saveKey] = saveResolved.record.rollSourceId;
    }

    const lockCheck = verifyFrozenPlanAndRollSources({
      execution,
      currentPlan: currentPlanBase,
      rolls: request.rolls,
      usedRollSourcesByKey,
    });
    if (!lockCheck.ok) return lockCheck;

    const rawDamage = validDamage.total;
    const postSaveDamage = saveResolved.record.passed ? Math.floor(rawDamage / 2) : rawDamage;
    const sonicMit = previewPureEnergyMitigation(target, postSaveDamage, "sonic");

    const events: R2HostPrivatePlannedEvent[] = [];
    if (srEval.status === "resolved") events.push(srEval.event);
    events.push(saveResolved.event);

    const verdict = sonicMit.immune ? "immune-sonic" : "damaged";
    const mitSuffix = sonicMit.notes.length > 0 ? ` (${sonicMit.notes.join("; ")})` : "";
    const msg = sonicMit.immune
      ? `${target.name} é imune a dano sônico (${spec.namePt}: 0 de dano).`
      : `${target.name} sofre ${sonicMit.finalAmount} de dano sônico (${spec.namePt}${saveResolved.record.passed ? ", Fortitude reduziu à metade" : ""}${mitSuffix}).`;

    events.push({
      visibility: "host-private",
      hiddenFromPlayers: false,
      type: sonicMit.immune ? "info" : "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: validDamage.dice,
      bonus: postSaveDamage - rawDamage,
      total: postSaveDamage,
      dealt: sonicMit.finalAmount,
      rollSourceId: request.rolls!.damageRoll!.rollSourceId,
      message: msg,
      r2Meta: {
        spellId: "shatter",
        mode: "crystalline-creature",
        damageType: "sonic",
        rawDamage,
        postSaveDamage,
        finalDamage: sonicMit.finalAmount,
        ignoreDr: true,
        criticalHitAllowed: false,
      },
    });

    return {
      ok: true,
      visibility: "host-private",
      status: "resolved",
      spellId: "shatter",
      mode: "crystalline-creature",
      origin,
      aooContract,
      executionReceipt: lockCheck.receipt,
      rangeFeet,
      shouldSpendSlot: true,
      shouldSpendAction: true,
      crystallineOutcome: {
        targetId: target.id,
        targetName: target.name,
        perceivedByCaster: true,
        verdict,
        diceCount,
        dieSides: 6,
        rolledDice: validDamage.dice,
        rawDamage,
        postSaveDamage,
        finalDamage: sonicMit.finalAmount,
        damageType: "sonic",
        ignoreDr: true,
        sr: srEval.record,
        save: saveResolved.record,
        ...(sonicMit.notes.length > 0 ? { energyMitigationNote: sonicMit.notes.join("; ") } : {}),
        energyAbsorptionDeltas: sonicMit.absorptionDeltas,
        gmAdjudicationRequired: false,
        summaryPt: msg,
      },
      gmAdjudicationRequired: false,
      gmAdjudicationReasonsPt: [],
      events,
    };
  }

  // ==========================================================================
  // CASO 2: OBJETO SÓLIDO ÚNICO (<= 10 lb/NC, não-mágico, RM/Vontade se atendido)
  // ==========================================================================
  if (request.mode === "single-solid-object") {
    const weightLimitLb = computeShatterSingleObjectWeightLimitLb(cl);

    // Gate obrigatório de percepção explícita do OBJETO ANTES de consultar `request.objects`
    // (visibilidade do portador JAMAIS implica visibilidade do item; zero oráculo de existência).
    if (request.targetObjectId) {
      const objPermErr = assertDirectObjectPerceived(perception, request.targetObjectId);
      if (objPermErr) return objPermErr;
    }

    const obj = request.targetObjectId
      ? request.objects?.find((o) => o.objectId === request.targetObjectId)
      : undefined;

    if (!obj) {
      const currentPlan = buildR2FrozenRollPlan({
        execution,
        origin,
        casterId: actor.id,
        targetSnapshotIds: [],
        requiredRollKeys: [],
        contextTag: "shatter:single:unmodeled",
      });
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;

      const reason =
        "Objeto alvo não está modelado estruturalmente no estado de combate; adjudicação do Mestre necessária sem quebrar itens ou armas automaticamente.";
      return {
        ok: true,
        visibility: "host-private",
        status: "gm-adjudication",
        spellId: "shatter",
        mode: "single-solid-object",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: false,
        shouldSpendAction: false,
        objectOutcomes: [],
        gmAdjudicationRequired: true,
        gmAdjudicationReasonsPt: [reason],
        events: [
          {
            visibility: "host-private",
            hiddenFromPlayers: false,
            type: "info",
            actorId: actor.id,
            manualAdjudication: true,
            message: `[Adjudicação GM — Despedaçar (objeto único · limite ${weightLimitLb} lb no NC ${cl})] ${reason}`,
            r2Meta: {
              spellId: "shatter",
              mode: "single-solid-object",
              weightLimitLb,
              missingObjectModel: true,
            },
          },
        ],
      };
    }

    const holder = obj.holderCombatantId
      ? state.combatants.find((c) => c.id === obj.holderCombatantId && !hasCondition(c, "dead") && c.hp > -10)
      : undefined;

    // Se o objeto percebido é portado por um combatente ativo, o portador também deve estar percebido
    // (erro genérico de objeto sem revelar nome/ID do portador).
    if (holder) {
      const holderPermErr = assertDirectCombatantPerceived(perception, holder.id);
      if (holderPermErr) {
        return r2Failure("TARGET_NOT_PERCEIVED", GENERIC_UNPERCEIVED_OBJECT_ERROR);
      }
    }

    const objPos = holder ? holder.position : obj.position;
    const objElev = holder
      ? combatantElevationFeet(state.map, holder)
      : (obj.elevationFeet ?? elevationAt(state.map, obj.position));
    const actorElev = combatantElevationFeet(state.map, actor);
    const dist = holder
      ? combatDistanceFeet(state, actor, holder)
      : terrainDistanceFeet(state.map, actor.position, actor.size, objPos, "medium", actorElev, objElev);
    if (dist > rangeFeet) {
      return r2Failure(
        "OUT_OF_RANGE",
        `Objeto ${obj.name} está fora do alcance Curto (${rangeFeet} pés) de Despedaçar.`,
      );
    }
    const hasLos = holder
      ? hasCombatantLineOfSight(state, actor, holder)
      : hasCombatLineOfSight(state, actor.position, objPos, actor.size, "medium", actorElev, objElev);
    if (!hasLos) {
      return r2Failure("NO_LINE_OF_SIGHT", `Sem linha de visão até ${obj.name}.`);
    }
    const hasLoe = holder
      ? hasCombatantLineOfEffect(state, actor, holder)
      : hasCombatLineOfEffect(state, actor.position, objPos, actor.size, "medium", actorElev, objElev);
    if (!hasLoe) {
      return r2Failure("NO_LINE_OF_EFFECT", `Sem linha de efeito até ${obj.name}.`);
    }

    const currentPlan = buildR2FrozenRollPlan({
      execution,
      origin,
      casterId: actor.id,
      targetSnapshotIds: [obj.objectId],
      requiredRollKeys: [],
      contextTag: `shatter:single:${obj.objectId}`,
    });

    const missingFields: string[] = [];
    if (obj.isSolid === undefined) missingFields.push("isSolid");
    if (obj.weightLb === undefined) missingFields.push("weightLb");
    if (obj.isMagical === undefined) missingFields.push("isMagical");
    if (missingFields.length > 0) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;

      const reason = `Objeto "${obj.name}" sem metadado estruturado (${missingFields.join(", ")}); jamais inferido por nome — adjudicação do Mestre obrigatória.`;
      const outcome: ShatterObjectOutcome = {
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: true,
        verdict: "gm-adjudication-missing-metadata",
        weightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        missingMetadataFields: missingFields,
        applyDestroyMutation: false,
        gmAdjudicationRequired: true,
        summaryPt: reason,
      };
      return {
        ok: true,
        visibility: "host-private",
        status: "gm-adjudication",
        spellId: "shatter",
        mode: "single-solid-object",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: false,
        shouldSpendAction: false,
        objectOutcomes: [outcome],
        gmAdjudicationRequired: true,
        gmAdjudicationReasonsPt: [reason],
        events: [
          {
            visibility: "host-private",
            subjectObjectId: obj.objectId,
            hiddenFromPlayers: false,
            type: "info",
            actorId: actor.id,
            ...(holder ? { targetId: holder.id } : {}),
            manualAdjudication: true,
            message: `[Adjudicação GM — Despedaçar] ${reason}`,
            r2Meta: { spellId: "shatter", mode: "single-solid-object", objectId: obj.objectId, missingFields },
          },
        ],
      };
    }

    if (isObjectInAntimagic(state, obj, holder)) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;
      const msg = `${obj.name} está sob Campo Antimagia; Despedaçar é suprimido.`;
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "shatter",
        mode: "single-solid-object",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        objectOutcomes: [
          {
            objectId: obj.objectId,
            name: obj.name,
            attended: Boolean(holder),
            ...(holder ? { holderCombatantId: holder.id } : {}),
            perceivedByCaster: true,
            verdict: "suppressed-antimagic",
            weightLimitLb,
            weightLb: obj.weightLb,
            material: obj.material,
            applyDestroyMutation: false,
            gmAdjudicationRequired: false,
            summaryPt: msg,
          },
        ],
        gmAdjudicationRequired: false,
        gmAdjudicationReasonsPt: [],
        events: [
          {
            visibility: "host-private",
            subjectObjectId: obj.objectId,
            hiddenFromPlayers: false,
            type: "info",
            actorId: actor.id,
            ...(holder ? { targetId: holder.id } : {}),
            message: msg,
          },
        ],
      };
    }

    if (!obj.isSolid || obj.isMagical || obj.weightLb! > weightLimitLb) {
      const lockCheck = verifyFrozenPlanAndRollSources({
        execution,
        currentPlan,
        rolls: request.rolls,
        usedRollSourcesByKey: {},
      });
      if (!lockCheck.ok) return lockCheck;
      const verdict = !obj.isSolid
        ? "unaffected-non-solid"
        : obj.isMagical
          ? "unaffected-magical"
          : "unaffected-overweight";
      const msg =
        verdict === "unaffected-non-solid"
          ? `${obj.name} não é um objeto sólido e não é afetado por Despedaçar.`
          : verdict === "unaffected-magical"
            ? `${obj.name} é um objeto mágico e é imune a Despedaçar.`
            : `${obj.name} pesa ${obj.weightLb} lb, excedendo o limite de ${weightLimitLb} lb (10 lb/NC no NC ${cl}) de Despedaçar.`;
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "shatter",
        mode: "single-solid-object",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        objectOutcomes: [
          {
            objectId: obj.objectId,
            name: obj.name,
            attended: Boolean(holder),
            ...(holder ? { holderCombatantId: holder.id } : {}),
            perceivedByCaster: true,
            verdict,
            weightLimitLb,
            weightLb: obj.weightLb,
            material: obj.material,
            applyDestroyMutation: false,
            gmAdjudicationRequired: false,
            summaryPt: msg,
          },
        ],
        gmAdjudicationRequired: false,
        gmAdjudicationReasonsPt: [],
        events: [
          {
            visibility: "host-private",
            subjectObjectId: obj.objectId,
            hiddenFromPlayers: false,
            type: "info",
            actorId: actor.id,
            ...(holder ? { targetId: holder.id } : {}),
            message: msg,
          },
        ],
      };
    }

    const events: R2HostPrivatePlannedEvent[] = [];
    const usedRollSourcesByKey: Record<string, string> = {};
    let srRecord: ShatterObjectOutcome["sr"];
    let saveRecord: ShatterObjectOutcome["save"];

    if (holder) {
      const srKey = `sr:${holder.id}:${obj.objectId}`;
      const srEval = evaluateAuthoritativeSrCheck({
        state,
        actor,
        target: holder,
        spec,
        effectiveCl: cl,
        perceivedByCaster: true,
        subjectObjectId: obj.objectId,
        loweredVoluntarily: hasIdInCollection(request.loweredSrTargetIds, holder.id),
        injectedRoll: findSrRoll(request.rolls?.srChecks, `${holder.id}:${obj.objectId}`, holder.id),
      });
      if ("ok" in srEval) return srEval;
      if (srEval.status === "needs-roll") {
        const frozenPlan = buildR2FrozenRollPlan({
          execution,
          origin,
          casterId: actor.id,
          targetSnapshotIds: [obj.objectId],
          requiredRollKeys: [srKey],
          contextTag: `shatter:single:${obj.objectId}`,
        });
        return {
          ok: true,
          visibility: "host-private",
          status: "needs-rolls",
          spellId: "shatter",
          origin,
          aooContract,
          frozenPlan,
          requiredRolls: [
            {
              visibility: "host-private",
              rollKey: srKey,
              kind: "spell-resistance",
              spellId: "shatter",
              casterId: actor.id,
              targetId: holder.id,
              targetName: holder.name,
              perceivedByCaster: true,
              casterLevel: cl,
              penetrationBonus: srEval.penetration,
              effectiveSr: srEval.effectiveSr,
              naturalAutoApplies: false,
              subjectObjectId: obj.objectId,
              reasonPt: `RM de ${holder.name} protegendo objeto atendido "${obj.name}" contra Despedaçar.`,
            },
          ],
          events: [],
          shouldSpendSlot: false,
          shouldSpendAction: false,
          costCommitNotePt: "Aguardando teste de RM do portador antes de emitir eventos.",
        };
      }
      srRecord = srEval.record;
      if (srEval.status === "resolved") {
        events.push(srEval.event);
        if (srEval.record.rollSourceId) usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
      }
      if (srEval.record.resisted) {
        const lockCheck = verifyFrozenPlanAndRollSources({
          execution,
          currentPlan,
          rolls: request.rolls,
          usedRollSourcesByKey,
        });
        if (!lockCheck.ok) return lockCheck;
        const msg = `${holder.name} protege ${obj.name} com RM contra Despedaçar.`;
        return {
          ok: true,
          visibility: "host-private",
          status: "resolved",
          spellId: "shatter",
          mode: "single-solid-object",
          origin,
          aooContract,
          executionReceipt: lockCheck.receipt,
          rangeFeet,
          shouldSpendSlot: true,
          shouldSpendAction: true,
          objectOutcomes: [
            {
              objectId: obj.objectId,
              name: obj.name,
              attended: true,
              holderCombatantId: holder.id,
              perceivedByCaster: true,
              verdict: "resisted-sr",
              weightLimitLb,
              weightLb: obj.weightLb,
              material: obj.material,
              sr: srRecord,
              applyDestroyMutation: false,
              gmAdjudicationRequired: false,
              summaryPt: msg,
            },
          ],
          gmAdjudicationRequired: false,
          gmAdjudicationReasonsPt: [],
          events,
        };
      }

      const saveKey = `save:will:${holder.id}:${obj.objectId}`;
      const saveEval = evaluateAuthoritativeSave({
        state,
        actor,
        target: holder,
        saveType: "will",
        dc: origin.saveDc,
        saveCtx: {
          source: "spell",
          school: spec.school,
          sourceLabel: `${spec.namePt} (${obj.name})`,
          halfOnSave: false,
          evasionEligible: false,
        },
        perceivedByCaster: true,
        subjectObjectId: obj.objectId,
        injectedRoll: findSaveRoll(request.rolls?.saves, `${holder.id}:${obj.objectId}`, holder.id),
        affectsObjects: true,
      });
      if ("ok" in saveEval) return saveEval;
      if (saveEval.status === "needs-roll") {
        const frozenPlan = buildR2FrozenRollPlan({
          execution,
          origin,
          casterId: actor.id,
          targetSnapshotIds: [obj.objectId],
          requiredRollKeys: [saveKey],
          contextTag: `shatter:single:${obj.objectId}`,
        });
        return {
          ok: true,
          visibility: "host-private",
          status: "needs-rolls",
          spellId: "shatter",
          origin,
          aooContract,
          frozenPlan,
          requiredRolls: [
            {
              visibility: "host-private",
              rollKey: saveKey,
              kind: "save",
              spellId: "shatter",
              casterId: actor.id,
              targetId: holder.id,
              targetName: holder.name,
              perceivedByCaster: true,
              saveType: "will",
              dc: origin.saveDc,
              bonus: saveEval.bonus,
              modifiers: saveEval.modifiers,
              effect: "negates",
              evasionEligible: false,
              naturalAutoApplies: saveEval.naturalAuto,
              subjectObjectId: obj.objectId,
              reasonPt: `Vontade anula (objeto) de ${holder.name} (CD ${origin.saveDc}) para proteger "${obj.name}".`,
            },
          ],
          events: [],
          shouldSpendSlot: false,
          shouldSpendAction: false,
          costCommitNotePt: "Aguardando Vontade anula (objeto) do portador antes de emitir eventos.",
        };
      }
      saveRecord = saveEval.record;
      events.push(saveEval.event);
      if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
      if (saveEval.record.passed) {
        const lockCheck = verifyFrozenPlanAndRollSources({
          execution,
          currentPlan,
          rolls: request.rolls,
          usedRollSourcesByKey,
        });
        if (!lockCheck.ok) return lockCheck;
        const msg = `${holder.name} passa em Vontade e protege ${obj.name} de Despedaçar.`;
        return {
          ok: true,
          visibility: "host-private",
          status: "resolved",
          spellId: "shatter",
          mode: "single-solid-object",
          origin,
          aooContract,
          executionReceipt: lockCheck.receipt,
          rangeFeet,
          shouldSpendSlot: true,
          shouldSpendAction: true,
          objectOutcomes: [
            {
              objectId: obj.objectId,
              name: obj.name,
              attended: true,
              holderCombatantId: holder.id,
              perceivedByCaster: true,
              verdict: "saved",
              weightLimitLb,
              weightLb: obj.weightLb,
              material: obj.material,
              sr: srRecord,
              save: saveRecord,
              applyDestroyMutation: false,
              gmAdjudicationRequired: false,
              summaryPt: msg,
            },
          ],
          gmAdjudicationRequired: false,
          gmAdjudicationReasonsPt: [],
          events,
        };
      }
    }

    const lockCheck = verifyFrozenPlanAndRollSources({
      execution,
      currentPlan,
      rolls: request.rolls,
      usedRollSourcesByKey,
    });
    if (!lockCheck.ok) return lockCheck;

    const canMutate = Boolean(obj.durabilityModeled ?? request.objectDurabilitySupported);
    if (canMutate) {
      const msg = `${obj.name} (${obj.weightLb} lb ≤ ${weightLimitLb} lb) é despedaçado em fragmentos por Despedaçar.`;
      events.push({
        visibility: "host-private",
        subjectObjectId: obj.objectId,
        hiddenFromPlayers: false,
        type: "info",
        actorId: actor.id,
        ...(holder ? { targetId: holder.id } : {}),
        tag: "shatter-object-destroyed",
        message: msg,
        r2Meta: {
          spellId: "shatter",
          mode: "single-solid-object",
          objectId: obj.objectId,
          applyDestroyMutation: true,
        },
      });
      return {
        ok: true,
        visibility: "host-private",
        status: "resolved",
        spellId: "shatter",
        mode: "single-solid-object",
        origin,
        aooContract,
        executionReceipt: lockCheck.receipt,
        rangeFeet,
        shouldSpendSlot: true,
        shouldSpendAction: true,
        objectOutcomes: [
          {
            objectId: obj.objectId,
            name: obj.name,
            attended: Boolean(holder),
            ...(holder ? { holderCombatantId: holder.id } : {}),
            perceivedByCaster: true,
            verdict: "shattered",
            weightLimitLb,
            weightLb: obj.weightLb,
            material: obj.material,
            sr: srRecord,
            save: saveRecord,
            applyDestroyMutation: true,
            gmAdjudicationRequired: false,
            summaryPt: msg,
          },
        ],
        gmAdjudicationRequired: false,
        gmAdjudicationReasonsPt: [],
        events,
      };
    }

    const partialReason = `Resolução parcial: "${obj.name}" (${obj.weightLb} lb ≤ ${weightLimitLb} lb) seria despedaçado pela regra SRD 3.5, mas a durabilidade/quebra do item não está modelada no motor — Mestre deve aplicar/adjudicar a destruição sem mutação silenciosa.`;
    events.push({
      visibility: "host-private",
      subjectObjectId: obj.objectId,
      hiddenFromPlayers: false,
      type: "info",
      actorId: actor.id,
      ...(holder ? { targetId: holder.id } : {}),
      manualAdjudication: true,
      tag: "shatter-object-partial-gm",
      message: `[Adjudicação GM — Resolução parcial] ${partialReason}`,
      r2Meta: {
        spellId: "shatter",
        mode: "single-solid-object",
        objectId: obj.objectId,
        applyDestroyMutation: false,
        srdWouldShatter: true,
      },
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "partial",
      spellId: "shatter",
      mode: "single-solid-object",
      origin,
      aooContract,
      executionReceipt: lockCheck.receipt,
      rangeFeet,
      shouldSpendSlot: true,
      shouldSpendAction: true,
      objectOutcomes: [
        {
          objectId: obj.objectId,
          name: obj.name,
          attended: Boolean(holder),
          ...(holder ? { holderCombatantId: holder.id } : {}),
          perceivedByCaster: true,
          verdict: "partial-gm-adjudication",
          weightLimitLb,
          weightLb: obj.weightLb,
          material: obj.material,
          sr: srRecord,
          save: saveRecord,
          applyDestroyMutation: false,
          gmAdjudicationRequired: true,
          summaryPt: partialReason,
        },
      ],
      gmAdjudicationRequired: true,
      gmAdjudicationReasonsPt: [partialReason],
      events,
    };
  }

  // ==========================================================================
  // CASO 1: ÁREA (explosão 5 pés contra objetos frágeis não-mágicos <= 1 lb/NC)
  // ==========================================================================
  if (!request.originPosition) {
    return r2Failure("TARGET_NOT_FOUND", "Informe o ponto de origem da explosão de 5 pés de Despedaçar.");
  }
  const areaOrigin = request.originPosition;
  if (
    areaOrigin.x < 0 ||
    areaOrigin.y < 0 ||
    areaOrigin.x >= state.map.width ||
    areaOrigin.y >= state.map.height
  ) {
    return r2Failure(
      "OUT_OF_RANGE",
      `Ponto de origem (${areaOrigin.x},${areaOrigin.y}) fora dos limites do mapa (${state.map.width}×${state.map.height}).`,
    );
  }
  const areaElev = request.originElevationFeet ?? elevationAt(state.map, areaOrigin);
  const actorElev = combatantElevationFeet(state.map, actor);
  const originDist = terrainDistanceFeet(
    state.map,
    actor.position,
    actor.size,
    areaOrigin,
    "medium",
    actorElev,
    areaElev,
  );
  if (originDist > rangeFeet) {
    return r2Failure(
      "OUT_OF_RANGE",
      `Ponto de origem (${areaOrigin.x},${areaOrigin.y}) fora do alcance Curto (${rangeFeet} pés) de Despedaçar.`,
    );
  }
  if (!hasCombatLineOfEffect(state, actor.position, areaOrigin, actor.size, "medium", actorElev, areaElev)) {
    return r2Failure(
      "NO_LINE_OF_EFFECT",
      `Sem linha de efeito até o ponto de origem (${areaOrigin.x},${areaOrigin.y}) de Despedaçar.`,
    );
  }

  const areaWeightLimitLb = computeShatterAreaWeightLimitLb(cl);
  const objects = request.objects ?? [];
  const areaContextTag = `shatter:area:${areaOrigin.x},${areaOrigin.y},${areaElev}`;

  if (objects.length === 0) {
    const currentPlan = buildR2FrozenRollPlan({
      execution,
      origin,
      casterId: actor.id,
      targetSnapshotIds: [],
      requiredRollKeys: [],
      contextTag: areaContextTag,
    });
    const lockCheck = verifyFrozenPlanAndRollSources({
      execution,
      currentPlan,
      rolls: request.rolls,
      usedRollSourcesByKey: {},
    });
    if (!lockCheck.ok) return lockCheck;

    const reason = `Nenhum objeto frágil de cena/inventário modelado na explosão de 5 pés em (${areaOrigin.x},${areaOrigin.y}); adjudicação do Mestre necessária (limite ${areaWeightLimitLb} lb/objeto, materiais cristal/vidro/cerâmica/porcelana; não causa dano a criaturas neste modo).`;
    return {
      ok: true,
      visibility: "host-private",
      status: "gm-adjudication",
      spellId: "shatter",
      mode: "area-brittle-objects",
      origin,
      aooContract,
      executionReceipt: lockCheck.receipt,
      rangeFeet,
      // Consumo uniforme para qualquer conjuração válida de Despedaçar em área
      // (indistinguível de área com objeto oculto ou vazio — zero oráculo de slot/status).
      shouldSpendSlot: true,
      shouldSpendAction: true,
      objectOutcomes: [],
      gmAdjudicationRequired: true,
      gmAdjudicationReasonsPt: [reason],
      events: [
        {
          visibility: "host-private",
          // Adjudicação de cena sem objetos visíveis fica restrita ao GM; jogador recebe retorno neutro indistinguível.
          hiddenFromPlayers: true,
          type: "info",
          actorId: actor.id,
          manualAdjudication: true,
          message: `[Adjudicação GM — Despedaçar (área 5 pés)] ${reason}`,
          r2Meta: {
            spellId: "shatter",
            mode: "area-brittle-objects",
            areaWeightLimitLb,
            damagesCreaturesInAreaMode: false,
          },
        },
      ],
    };
  }

  const requiredRolls: R2HostPrivateRollRequirement[] = [];
  const outcomes: ShatterObjectOutcome[] = [];
  const events: R2HostPrivatePlannedEvent[] = [];
  const gmReasons: string[] = [];
  const usedRollSourcesByKey: Record<string, string> = {};
  const snapshotIds = objects.map((o) => o.objectId);
  let anyAutomatedResolution = false;

  for (const obj of objects) {
    const holder = obj.holderCombatantId
      ? state.combatants.find((c) => c.id === obj.holderCombatantId && !hasCondition(c, "dead") && c.hp > -10)
      : undefined;
    // Regra estrita de privacidade: ver o portador JAMAIS implica ver o item carregado;
    // o objeto precisa constar explicitamente em `perception.perceivedObjectIds`.
    const objectExplicitlyPerceived = hasIdInCollection(perception.perceivedObjectIds, obj.objectId);
    const perceivedObj = holder
      ? objectExplicitlyPerceived && hasIdInCollection(perception.perceivedCombatantIds, holder.id)
      : objectExplicitlyPerceived;
    const objPos = holder ? holder.position : obj.position;
    const objElev = holder
      ? combatantElevationFeet(state.map, holder)
      : (obj.elevationFeet ?? elevationAt(state.map, obj.position));
    const distFromOrigin = terrainDistanceFeet(
      state.map,
      areaOrigin,
      "medium",
      objPos,
      holder ? holder.size : "medium",
      areaElev,
      objElev,
    );
    const hasLoeFromOrigin = hasCombatLineOfEffect(
      state,
      areaOrigin,
      objPos,
      "medium",
      holder ? holder.size : "medium",
      areaElev,
      objElev,
    );
    if (distFromOrigin > 5 || !hasLoeFromOrigin) {
      outcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: perceivedObj,
        verdict: "unaffected-outside-area",
        weightLimitLb: areaWeightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        applyDestroyMutation: false,
        gmAdjudicationRequired: false,
        summaryPt: `${obj.name} está fora da explosão de 5 pés ou sem linha de efeito.`,
      });
      continue;
    }

    const missingFields: string[] = [];
    if (obj.material === undefined) missingFields.push("material");
    if (obj.weightLb === undefined) missingFields.push("weightLb");
    if (obj.isMagical === undefined) missingFields.push("isMagical");
    if (missingFields.length > 0) {
      const reason = `Objeto "${obj.name}" sem metadado (${missingFields.join(", ")}); sem inferência por nome — adjudicação GM necessária.`;
      gmReasons.push(reason);
      outcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: perceivedObj,
        verdict: "gm-adjudication-missing-metadata",
        weightLimitLb: areaWeightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        missingMetadataFields: missingFields,
        applyDestroyMutation: false,
        gmAdjudicationRequired: true,
        summaryPt: reason,
      });
      events.push({
        visibility: "host-private",
        subjectObjectId: obj.objectId,
        hiddenFromPlayers: !perceivedObj,
        type: "info",
        actorId: actor.id,
        ...(holder ? { targetId: holder.id } : {}),
        manualAdjudication: true,
        message: `[Adjudicação GM — Despedaçar] ${reason}`,
      });
      continue;
    }

    if (isObjectInAntimagic(state, obj, holder)) {
      anyAutomatedResolution = true;
      const msg = `${obj.name} está protegido por Campo Antimagia.`;
      outcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: perceivedObj,
        verdict: "suppressed-antimagic",
        weightLimitLb: areaWeightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        applyDestroyMutation: false,
        gmAdjudicationRequired: false,
        summaryPt: msg,
      });
      events.push({
        visibility: "host-private",
        subjectObjectId: obj.objectId,
        hiddenFromPlayers: !perceivedObj,
        type: "info",
        actorId: actor.id,
        ...(holder ? { targetId: holder.id } : {}),
        message: msg,
      });
      continue;
    }

    if (obj.isMagical || !isShatterBrittleMaterial(obj.material) || obj.weightLb! > areaWeightLimitLb) {
      anyAutomatedResolution = true;
      const verdict = obj.isMagical
        ? "unaffected-magical"
        : !isShatterBrittleMaterial(obj.material)
          ? "unaffected-non-brittle"
          : "unaffected-overweight";
      const msg =
        verdict === "unaffected-magical"
          ? `${obj.name} é mágico e imune à área de Despedaçar.`
          : verdict === "unaffected-non-brittle"
            ? `${obj.name} (material ${obj.material}) não é frágil e não é afetado na área de Despedaçar.`
            : `${obj.name} (${obj.weightLb} lb) excede o limite de área de ${areaWeightLimitLb} lb (1 lb/NC no NC ${cl}).`;
      outcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: perceivedObj,
        verdict,
        weightLimitLb: areaWeightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        applyDestroyMutation: false,
        gmAdjudicationRequired: false,
        summaryPt: msg,
      });
      continue;
    }

    let srRecord: ShatterObjectOutcome["sr"];
    let saveRecord: ShatterObjectOutcome["save"];

    if (holder) {
      const srKey = `sr:${holder.id}:${obj.objectId}`;
      const srEval = evaluateAuthoritativeSrCheck({
        state,
        actor,
        target: holder,
        spec,
        effectiveCl: cl,
        perceivedByCaster: perceivedObj,
        subjectObjectId: obj.objectId,
        loweredVoluntarily: hasIdInCollection(request.loweredSrTargetIds, holder.id),
        injectedRoll: findSrRoll(request.rolls?.srChecks, `${holder.id}:${obj.objectId}`, holder.id),
      });
      if ("ok" in srEval) return srEval;
      if (srEval.status === "needs-roll") {
        requiredRolls.push({
          visibility: "host-private",
          rollKey: srKey,
          kind: "spell-resistance",
          spellId: "shatter",
          casterId: actor.id,
          targetId: holder.id,
          targetName: holder.name,
          perceivedByCaster: perceivedObj,
          casterLevel: cl,
          penetrationBonus: srEval.penetration,
          effectiveSr: srEval.effectiveSr,
          naturalAutoApplies: false,
          subjectObjectId: obj.objectId,
          reasonPt: `RM de ${holder.name} protegendo "${obj.name}" na área de Despedaçar.`,
        });
        continue;
      }
      srRecord = srEval.record;
      if (srEval.status === "resolved") {
        events.push(srEval.event);
        if (srEval.record.rollSourceId) usedRollSourcesByKey[srKey] = srEval.record.rollSourceId;
      }
      if (srEval.record.resisted) {
        anyAutomatedResolution = true;
        outcomes.push({
          objectId: obj.objectId,
          name: obj.name,
          attended: true,
          holderCombatantId: holder.id,
          perceivedByCaster: perceivedObj,
          verdict: "resisted-sr",
          weightLimitLb: areaWeightLimitLb,
          weightLb: obj.weightLb,
          material: obj.material,
          sr: srRecord,
          applyDestroyMutation: false,
          gmAdjudicationRequired: false,
          summaryPt: `${holder.name} protege ${obj.name} com RM.`,
        });
        continue;
      }

      const saveKey = `save:will:${holder.id}:${obj.objectId}`;
      const saveEval = evaluateAuthoritativeSave({
        state,
        actor,
        target: holder,
        saveType: "will",
        dc: origin.saveDc,
        saveCtx: {
          source: "spell",
          school: spec.school,
          sourceLabel: `${spec.namePt} (${obj.name})`,
          halfOnSave: false,
          evasionEligible: false,
        },
        perceivedByCaster: perceivedObj,
        subjectObjectId: obj.objectId,
        injectedRoll: findSaveRoll(request.rolls?.saves, `${holder.id}:${obj.objectId}`, holder.id),
        affectsObjects: true,
      });
      if ("ok" in saveEval) return saveEval;
      if (saveEval.status === "needs-roll") {
        requiredRolls.push({
          visibility: "host-private",
          rollKey: saveKey,
          kind: "save",
          spellId: "shatter",
          casterId: actor.id,
          targetId: holder.id,
          targetName: holder.name,
          perceivedByCaster: perceivedObj,
          saveType: "will",
          dc: origin.saveDc,
          bonus: saveEval.bonus,
          modifiers: saveEval.modifiers,
          effect: "negates",
          evasionEligible: false,
          naturalAutoApplies: saveEval.naturalAuto,
          subjectObjectId: obj.objectId,
          reasonPt: `Vontade anula (objeto) de ${holder.name} (CD ${origin.saveDc}) para "${obj.name}".`,
        });
        continue;
      }
      saveRecord = saveEval.record;
      events.push(saveEval.event);
      if (saveEval.record.rollSourceId) usedRollSourcesByKey[saveKey] = saveEval.record.rollSourceId;
      if (saveEval.record.passed) {
        anyAutomatedResolution = true;
        outcomes.push({
          objectId: obj.objectId,
          name: obj.name,
          attended: true,
          holderCombatantId: holder.id,
          perceivedByCaster: perceivedObj,
          verdict: "saved",
          weightLimitLb: areaWeightLimitLb,
          weightLb: obj.weightLb,
          material: obj.material,
          sr: srRecord,
          save: saveRecord,
          applyDestroyMutation: false,
          gmAdjudicationRequired: false,
          summaryPt: `${holder.name} resiste em Vontade e protege ${obj.name}.`,
        });
        continue;
      }
    }

    const canMutate = Boolean(obj.durabilityModeled ?? request.objectDurabilitySupported);
    anyAutomatedResolution = true;
    if (canMutate) {
      const msg = `${obj.name} (${obj.material}, ${obj.weightLb} lb ≤ ${areaWeightLimitLb} lb) é estilhaçado na explosão de Despedaçar.`;
      outcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: perceivedObj,
        verdict: "shattered",
        weightLimitLb: areaWeightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        sr: srRecord,
        save: saveRecord,
        applyDestroyMutation: true,
        gmAdjudicationRequired: false,
        summaryPt: msg,
      });
      events.push({
        visibility: "host-private",
        subjectObjectId: obj.objectId,
        hiddenFromPlayers: !perceivedObj,
        type: "info",
        actorId: actor.id,
        ...(holder ? { targetId: holder.id } : {}),
        tag: "shatter-object-destroyed",
        message: msg,
        r2Meta: { spellId: "shatter", mode: "area-brittle-objects", objectId: obj.objectId, applyDestroyMutation: true },
      });
    } else {
      const reason = `Resolução parcial: "${obj.name}" (${obj.material}, ${obj.weightLb} lb) estilhaçaria pela regra SRD 3.5, mas a durabilidade não está modelada — adjudicação GM necessária.`;
      gmReasons.push(reason);
      outcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: Boolean(holder),
        ...(holder ? { holderCombatantId: holder.id } : {}),
        perceivedByCaster: perceivedObj,
        verdict: "partial-gm-adjudication",
        weightLimitLb: areaWeightLimitLb,
        weightLb: obj.weightLb,
        material: obj.material,
        sr: srRecord,
        save: saveRecord,
        applyDestroyMutation: false,
        gmAdjudicationRequired: true,
        summaryPt: reason,
      });
      events.push({
        visibility: "host-private",
        subjectObjectId: obj.objectId,
        hiddenFromPlayers: !perceivedObj,
        type: "info",
        actorId: actor.id,
        ...(holder ? { targetId: holder.id } : {}),
        manualAdjudication: true,
        tag: "shatter-object-partial-gm",
        message: `[Adjudicação GM — Resolução parcial] ${reason}`,
      });
    }
  }

  if (requiredRolls.length > 0) {
    const frozenPlan = buildR2FrozenRollPlan({
      execution,
      origin,
      casterId: actor.id,
      targetSnapshotIds: snapshotIds,
      requiredRollKeys: requiredRolls.map((r) => r.rollKey),
      contextTag: areaContextTag,
    });
    return {
      ok: true,
      visibility: "host-private",
      status: "needs-rolls",
      spellId: "shatter",
      origin,
      aooContract,
      frozenPlan,
      requiredRolls,
      events: [],
      shouldSpendSlot: false,
      shouldSpendAction: false,
      costCommitNotePt: "Aguardando testes de RM/Vontade dos portadores na área de Despedaçar antes de emitir eventos.",
    };
  }

  const currentPlan = buildR2FrozenRollPlan({
    execution,
    origin,
    casterId: actor.id,
    targetSnapshotIds: snapshotIds,
    requiredRollKeys: [],
    contextTag: areaContextTag,
  });
  const lockCheck = verifyFrozenPlanAndRollSources({
    execution,
    currentPlan,
    rolls: request.rolls,
    usedRollSourcesByKey,
  });
  if (!lockCheck.ok) return lockCheck;

  const gmRequired = gmReasons.length > 0;
  const status = !gmRequired ? "resolved" : anyAutomatedResolution ? "partial" : "gm-adjudication";
  // Regra SRD + anti-oráculo: toda conjuração válida de Despedaçar em área consome espaço e ação
  // de forma idêntica, independentemente de haver objetos percebidos, ocultos, sem metadado ou nenhum.
  return {
    ok: true,
    visibility: "host-private",
    status,
    spellId: "shatter",
    mode: "area-brittle-objects",
    origin,
    aooContract,
    executionReceipt: lockCheck.receipt,
    rangeFeet,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    objectOutcomes: outcomes,
    gmAdjudicationRequired: gmRequired,
    gmAdjudicationReasonsPt: gmReasons,
    events,
  };
}
