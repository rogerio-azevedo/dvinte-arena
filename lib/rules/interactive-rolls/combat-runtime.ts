import {liveRemoveParalysisRetry,settleRemoveParalysisRetry} from "../spells/remove-paralysis-retry";
import { FLESHRAKER_POUNCE_TRIP_SOURCE,isFleshrakerTripEnabled, logPounceGrappleAdjudication } from "../combat/fleshraker-pounce-trip";
import { FLESHRAKER_POUNCE_ID } from "../combat/fleshraker";
import { resolveEssenceSave } from "../combat/warlock-essence-save";
import {canResolveDisruption,resolveDisruption} from "../equipment-property-runtime/weapon-v8-riders";
import { applyThunderingDeafness } from "../equipment-property-runtime/weapon-v7-riders";
import {weaponAlignmentNegativeLevels} from "../negative-levels";
import {enlargeCarryInitiativeStats} from "../spells/enlarge-person/carry";
import { applySingleConditionSpell } from "../spells/single-condition-spells";
import {canResolveInstantDeathSave,resolveInstantDeathSave} from "../spells/instant-death";
import {liveEnervationHost,resolveEnervationHostRoll} from "../spells/p7-control/enervation-host";
import {liveIdiocyHost,resolveIdiocyHostRoll,idiocyCastAbilityAllowed} from "../spells/p7-control/touch-idiocy-host";
import { liveRayHost,resolveRayHostRoll } from "../spells/p7-control/ray-exhaustion-host";
import { resolveHideWardObserverRoll } from "@/lib/rules/spells/hide-from-undead/runtime";
import { resolveEnlargeSelfConcentration,enqueueNextEnlargeSelfConcentration,completeArcaneEnlargeSelf,arcaneEnlargeSelfInterrupted } from "../spells/enlarge-person/arcane-self";
import {reconcileR4Runtime,resolveR4RuntimePhase,afterR4RuntimePhase,type R4RuntimeHostContext} from "@/lib/rules/spells/r4-host-runtime";
import { hasAntimagicSuppressionAt } from "@/lib/rules/flight";
import { makeCasterAnchoredConditionEffect } from "@/lib/rules/condition-clock";
import { abilityModifier } from "@/lib/rules/character";
import {
  SAVE_LABEL,
  applyReflexDamageWithEvasion,
  effectiveSaveBreakdown,
  immunityReasonForSave,
  resolveDyingStabilizeCheck,
  resolveSavingThrow,
  type SaveContext,
} from "@/lib/rules/checks";
import {
  addCondition,
  applyActiveEffect,
  canAct,
  hasCondition,
  heal,
  removeCondition,
  syncVitalConditions,
  type DamageOptions,
} from "@/lib/rules/conditions";
import { parseDice, restoreRng, rollD20, rollDice, type Rng } from "@/lib/rules/dice";
import { clearTemporaryHp } from "@/lib/rules/temporary-hp";
import { syncLegacyCombatantBuffFields } from "@/lib/rules/stat-breakdowns";
import {
  activeEffectFastHealing,
  applyAbilityDamage,
  findFreeAdjacentSquare,
  magicCircleEvilBonus,
} from "@/lib/rules/combat/monster-specials";
import {
  effectiveRulesVersion,
  findConstrictAbility,
  isChecksV3,
  resolveOpposedCheck,
  resolveOpposedFromRolls,
  syncGrappledConditions,
} from "@/lib/rules/combat/maneuvers";
import {
  bleedText,
  damageText,
  formatOpposedCheck,
} from "@/lib/rules/combat/log-text";
import { penetrationBonus } from "@/lib/rules/combat/feats";
import { hasFreedomOfMovement } from "@/lib/rules/spells/p1a-rules";
import { canAttemptHoldRepeatedSave } from "@/lib/rules/spells/p2-rules";
import {
  applyP2BlindnessDeafnessEffect,
  applyP2CharmPersonEffect,
  applyP2DominatePersonEffect,
  applyP2GlitterdustBlindnessOnEffect,
  applyP2HoldMonsterEffect,
  applyP7LaughterEffect,
  createP2SilenceZone,
} from "@/lib/rules/spells/p2-combat";
import {
  applyHarmLivingClampedDamage,
  applyHarmUndeadHealAndCleanse,
  applyP6ShoutOutcomeToTarget,
  applyP6SunburstOutcomeToTarget,
} from "@/lib/rules/spells/p6-damage/runtime-adapter";
import { applyP6CrushingDespairOutcome } from "@/lib/rules/spells/p6-mass-buffs/engine-adapter";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import type {
  ActiveEffect,
  CombatAction,
  CombatEvent,
  CombatState,
  Combatant,
  DieRoll,
  Hold,
  Position,
  OpposedCheckSummary,
  RollModifier,
  SaveType,
} from "@/lib/rules/types";
import {
  archiveResolvedRoll,
  createInteractiveRollsState,
  enqueuePendingRoll,
  findExpiredPendingRollIds,
  findRollRequest,
  formatFallbackNoticePt,
  hasBlockingPendingRolls,
  resolveRollControllerForCombatant,
  shouldPromptInteractiveRollForCombatant,
  sortInitiativeEntriesSrd,
} from "./core";
import type {
  CanonicalRollResult,
  InitiativeRollEntry,
  InteractiveRollConfig,
  PendingRollRequest,
  PendingSpellSrBatch,
  RollContinuation,
  RollResolutionSource,
} from "./types";

export interface InteractiveCombatHooks {
  canResolvePrivateSpellStorageSr?:()=>boolean;
  r4HostContext?:()=>R4RuntimeHostContext|undefined;
  log: (state: CombatState, event: CombatEvent) => void;
  hurt: (state: CombatState, target: Combatant, amount: number, opts?: DamageOptions | CombatEvent["type"]) => number;
  hurtFlameStrikeSplit: (
    state: CombatState,
    target: Combatant,
    postSaveAmount: number,
  ) => { dealt: number; fireFinal: number; divineFinal: number };
  listedHp: (c: Combatant) => number | undefined;
  checkEnd: (state: CombatState) => void;
  stepTurnIndex: (state: CombatState) => void;
  skipInactive: (state: CombatState, rng: Rng) => void;
  advanceTurn: (state: CombatState, rng: Rng, endedByPlayer: boolean) => void;
  killInstantDeath: (state:CombatState,target:Combatant,casterId:string,spellName:string)=>void;
  revertTransformationIfDead: (state: CombatState, target: Combatant) => void;
  nextHoldId: (state: CombatState) => string;
  applyConstrictDamage: (
    state: CombatState,
    attacker: Combatant,
    target: Combatant,
    constrict: NonNullable<ReturnType<typeof findConstrictAbility>>,
    rng: Rng,
  ) => void;
  executeDeferredCombatActionCheck: (
    state: CombatState,
    actor: Combatant,
    continuation: Extract<RollContinuation, { kind: "combat-action-check" }>,
    rng: Rng,
  ) => { dice: DieRoll[]; bonus: number; total: number; dc?: number; passed?: boolean; summaryPt: string; opposed?: CombatEvent["opposed"] };
  executeSpellAfterSrSuccess: (
    state: CombatState,
    caster: Combatant,
    batch: PendingSpellSrBatch,
    rng: Rng,
  ) => void;
  executeDualHumanOpposedOutcome: (
    state: CombatState,
    attacker: Combatant,
    defender: Combatant,
    continuation: Extract<RollContinuation, { kind: "opposed-dual-human-responder" }>,
    check: OpposedCheckSummary,
    rng: Rng,
  ) => { summaryPt: string };
  continueWarlockEssence: (state: CombatState, continuation: Extract<RollContinuation, {kind:"warlock-essence-save"}>, rng: Rng) => void;
  resolveFlightStallFailure: (
    state: CombatState,
    actor: Combatant,
    rng: Rng,
  ) => void;
  collectBurstCells: (state: CombatState, center: Position, radiusFeet: number) => string[];
  onP2EffectsRemoved: (
    state: CombatState,
    target: Combatant,
    removed: readonly ActiveEffect[],
    rng: Rng,
  ) => void;
  finishParalyzedTurnAfterRepeatedSave: (
    state: CombatState,
    actor: Combatant,
    broken: boolean,
    rng: Rng,
  ) => void;
  reconcileAfterStateChange: (state: CombatState, rng: Rng) => void;
  currentActor: (state: CombatState) => Combatant;
}

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: DieRoll[]): number {
  return dice.reduce((sum, d) => sum + d.value, 0);
}

export function buildInitiativeModifiers(c: Combatant): RollModifier[] {
  const stats=enlargeCarryInitiativeStats(c);
  const dexMod = abilityModifier(stats.dex);
  const modifiers: RollModifier[] = [{ label: "Destreza", value: dexMod }];
  const weaponPenalty=-weaponAlignmentNegativeLevels(c);
  const diff = stats.bonus - dexMod - weaponPenalty;
  if (diff !== 0) {
    if (c.feats.includes("improved-initiative") && diff === 4) {
      modifiers.push({ label: "Iniciativa Aprimorada", value: 4 });
    } else if (c.feats.includes("improved-initiative") && diff > 4) {
      modifiers.push({ label: "Iniciativa Aprimorada", value: 4 });
      modifiers.push({ label: "outros bônus", value: diff - 4 });
    } else {
      modifiers.push({ label: "outros bônus", value: diff });
    }
  }
  if(weaponPenalty)modifiers.push({label:"Tendência da arma empunhada",value:weaponPenalty});
  return modifiers;
}

export function saveBannerText(
  saveType: SaveType,
  sourceLabel: string,
  kind: "spell" | "trap" | "poison" | "ability" | "disease" = "ability",
): { title: string; narrative: string; tooltip: string } {
  const label = SAVE_LABEL[saveType];
  if (kind === "trap") {
    return {
      title: `${label} — Esquivar da armadilha!`,
      narrative: `Armadilha disparada (${sourceLabel}). Role 1d20 + ${label}!`,
      tooltip: `Teste de Resistência de ${label} (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente.`,
    };
  }
  if (saveType === "ref") {
    return {
      title: `Reflexos — Esquivar de ${sourceLabel}!`,
      narrative: `Role Reflexos para desviar ou reduzir o impacto de ${sourceLabel}.`,
      tooltip: "Teste de Reflexos (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente. Evasão aplica automaticamente.",
    };
  }
  if (saveType === "will") {
    return {
      title: `Vontade — Resistir a ${sourceLabel}!`,
      narrative: `Role Vontade para resistir ao efeito de ${sourceLabel}.`,
      tooltip: "Teste de Vontade (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente.",
    };
  }
  return {
    title: `Fortitude — Resistir a ${sourceLabel}!`,
    narrative: `Role Fortitude para resistir a ${sourceLabel}.`,
    tooltip: "Teste de Fortitude (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente.",
  };
}

/**
 * P1 — Inicializa a fase de iniciativa interativa sem pré-rolar dados dos jogadores/companheiros.
 * Monstros e PCs delegados para IA resolvem conforme política; jogadores rolam no clique (ou fallback 10s).
 */
export function initializeInteractiveInitiative(
  state: CombatState,
  rng: Rng,
  config: InteractiveRollConfig,
  hooks: InteractiveCombatHooks,
): void {
  const ir = createInteractiveRollsState(config, "initiative");
  ir.resumeAfterPending = { kind: "start-combat" };
  state.interactiveRolls = ir;

  const nowMs = config.nowMs ?? Date.now();
  const availableAtMs = config.availableAtMs ?? nowMs;
  const entries: Record<string, InitiativeRollEntry> = {};

  for (const c of state.combatants) {
    const controller = resolveRollControllerForCombatant(c, ir);
    const modifiers = buildInitiativeModifiers(c);
    const stats=enlargeCarryInitiativeStats(c);
    if (controller === "ai") {
      const roll = rollD20(rng);
      const total = roll + stats.bonus;
      entries[c.id] = {
        combatantId: c.id,
        name: c.name,
        team: c.team,
        ...(c.ownerId ? { ownerId: c.ownerId } : {}),
        ...(c.companionMeta ? { isCompanion: true } : {}),
        bonus: stats.bonus,
        dexScore: stats.dex,
        status: "rolled",
        natural: roll,
        total,
        resolutionSource: "auto-ai",
        resolvedAtMs: nowMs,
      };
      hooks.log(state, {
        type: "initiative",
        actorId: c.id,
        dice: [{ sides: 20, value: roll }],
        bonus: stats.bonus,
        total,
        modifiers,
        resolutionSource: "auto-ai",
        message: `${c.name} iniciativa ${total} (d20 ${roll} ${stats.bonus >= 0 ? `+ ${stats.bonus}` : `− ${Math.abs(stats.bonus)}`})`,
      });
    } else {
      const req = enqueuePendingRoll(ir, {
        id: `roll:init:${c.id}:r${state.round}`,
        groupId: `initiative:r${state.round}`,
        kind: "initiative",
        subkind: "combat-start",
        actor: c,
        authorizedController: controller,
        dieSides: 20,
        dieCount: 1,
        bonus: stats.bonus,
        modifiers,
        dcVisibility: "hidden",
        title: "Role sua iniciativa",
        narrative: c.companionMeta
          ? `${c.name} (companheiro) — Role 1d20 para definir sua ordem no combate!`
          : `${c.name} — Role 1d20 para definir a ordem do combate!`,
        tooltip:
          "Iniciativa D&D 3.5: 1d20 + Destreza e bônus. 20 natural é comemorado e 1 natural é sentido, mas não garantem vitória ou derrota automática na ordem.",
        nowMs,
        availableAtMs,
        visibility: "public",
        blocksTurnProgression: true,
        continuation: {
          kind: "initiative-entry",
          combatantId: c.id,
          initiativeBonus: stats.bonus,
          dexScore: stats.dex,
        },
      });
      entries[c.id] = {
        combatantId: c.id,
        name: c.name,
        team: c.team,
        ...(c.ownerId ? { ownerId: c.ownerId } : {}),
        ...(c.companionMeta ? { isCompanion: true } : {}),
        bonus: stats.bonus,
        dexScore: stats.dex,
        status: "pending",
        rollRequestId: req.id,
      };
    }
  }

  ir.initiativeRolls = entries;

  const hasPendingInit = ir.pending.some(
    (req) => req.status === "pending" && req.kind === "initiative",
  );
  if (!hasPendingInit) {
    finalizeInitiativePhase(state, rng, hooks);
  }
}

export function finalizeInitiativePhase(
  state: CombatState,
  rng: Rng,
  hooks: InteractiveCombatHooks,
): void {
  const ir = state.interactiveRolls;
  if (!ir || ir.phase !== "initiative") return;
  const allEntries = Object.values(ir.initiativeRolls ?? {});
  const sorted = sortInitiativeEntriesSrd(allEntries, rng);

  // Atualiza registros auditáveis de desempate
  if (ir.initiativeRolls) {
    for (const entry of sorted.ordered) {
      ir.initiativeRolls[entry.combatantId] = entry;
    }
  }

  state.initiative = sorted.initiative;
  state.turnIndex = 0;
  ir.phase = "combat";
  ir.resumeAfterPending = undefined;
  ir.revision += 1;

  const orderSummary = sorted.ordered
    .map((entry) => {
      const tieNote =
        entry.tieBreakerRoll !== undefined ? ` [desempate d20 ${entry.tieBreakerRoll}]` : "";
      return `${entry.name} (${entry.total ?? 0}${tieNote})`;
    })
    .join(" → ");

  hooks.log(state, {
    type: "info",
    tag: "initiative-order",
    message: `Ordem de iniciativa definida: ${orderSummary}.`,
  });

  hooks.skipInactive(state, rng);
}

let defaultCombatHooksProvider: (() => InteractiveCombatHooks) | null = null;

/**
 * Registra o construtor canônico de hooks de combate do motor (`engine.ts`) para permitir
 * que `reconcilePendingRollsOnState` conclua lotes de RM prontos (ex.: quando o último alvo
 * com RM morre sob adjudicação do Mestre, mantendo a magia válida nos alvos vivos sem RM).
 */
export function registerDefaultInteractiveCombatHooks(
  provider: () => InteractiveCombatHooks,
): void {
  defaultCombatHooksProvider = provider;
}

export function hasReadyPendingSpellSrBatches(state: CombatState): boolean {
  const batches = state.interactiveRolls?.pendingSpellSrBatches;
  if (!batches) return false;
  return Object.values(batches).some((batch) => batch.pendingTargetIds.length === 0);
}

/**
 * Conclui de forma idempotente (exatamente uma vez) quaisquer lotes de RM que não possuem mais
 * `pendingTargetIds`, executando a magia nos alvos válidos restantes (incluindo alvos sem RM).
 */
export function settleReadyPendingSpellSrBatches(
  state: CombatState,
  rng: Rng,
  hooks: InteractiveCombatHooks,
): number {
  const ir = state.interactiveRolls;
  const batches = ir?.pendingSpellSrBatches;
  if (!ir?.enabled || !batches) return 0;

  let settled = 0;
  for (const [groupId, batch] of Object.entries(batches)) {
    if (batch.pendingTargetIds.length > 0) continue;
    // Remove e registra no ledger ANTES de executar para garantir idempotência estrita (nunca duplica dano/slot/save)
    delete batches[groupId];
    if (ir.settledSpellSrBatchIds?.includes(groupId)) continue;
    ir.settledSpellSrBatchIds = [...(ir.settledSpellSrBatchIds ?? []).slice(-63), groupId];
    const caster = state.combatants.find((c) => c.id === batch.casterId);
    if (!caster || hasCondition(caster, "dead") || caster.hp <= -10) continue;
    hooks.executeSpellAfterSrSuccess(state, caster, batch, rng);
    settled += 1;
  }
  return settled;
}

/**
 * Reconcilia pedidos pendentes de forma atômica antes de qualquer resolução ou após mutação de estado:
 * - Se personagem morrendo foi curado, estabilizado, ganhou cura acelerada ou morreu, cancela pedido de d% sem rolar!
 * - Se alvo de save/oposto/RM já morreu, cancela apenas o pedido inválido atomicamente.
 * - Se apenas um alvo de RM morreu mas há alvos válidos restantes (com ou sem RM), NÃO descarta o lote:
 *   conclui o lote de RM canonicamente exatamente uma vez quando `pendingTargetIds` zera.
 * - Se o conjurador morreu durante a espera de RM, cancela todos os pedidos do lote e descarta o lote.
 */
export function reconcilePendingRollsOnState(
  state: CombatState,
  nowMs?: number,
  settleCtx?: { rng: Rng; hooks: InteractiveCombatHooks },
): number {
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return 0;

  let cancelled = settleCtx ? reconcileR4Runtime(state,settleCtx.hooks.r4HostContext?.(),nowMs??Date.now(),settleCtx.hooks.log) : 0;
  const toCancel: { req: PendingRollRequest; reason: string }[] = [];
  const deadCasterGroups = new Set<string>();

  for (const req of ir.pending) {
    if (req.status !== "pending") continue;
    const actor = state.combatants.find((c) => c.id === req.actorId);
    if (!actor) {
      toCancel.push({ req, reason: "actor-missing" });
      if (req.continuation.kind === "spell-resistance-check") {
        deadCasterGroups.add(req.continuation.groupId);
      }
      continue;
    }

    if(req.continuation.kind==="remove-paralysis-retry"&&!liveRemoveParalysisRetry(state,req.continuation)){toCancel.push({req,reason:"remove-paralysis-effect-no-longer-valid"});continue;}
    if(req.continuation.kind==="weapon-disruption-save"&&!canResolveDisruption(state,req.continuation)){toCancel.push({req,reason:"weapon-target-no-longer-valid"});continue;}
    if(req.continuation.kind==="spell-instant-death-save"&&!canResolveInstantDeathSave(state,req.continuation)){toCancel.push({req,reason:"spell-target-no-longer-valid"});continue;}
    if(req.continuation.kind==="combat-action-check"&&(req.continuation.checkType==="defensive-cast"||req.continuation.checkType==="post-aoo-prepared-concentration")){
      const cont=req.continuation,entry=actor.preparedEntries?.find(e=>e.entryId===(cont.preparedEntryId??cont.action.preparedEntryId));
      if(!idiocyCastAbilityAllowed(actor,entry,cont.effectiveSpellLevel??entry?.circle??-1,cont.action.type==="convert-cleric-cure"||cont.action.type==="convert-cleric-inflict")){
        toCancel.push({req,reason:"spell-ability-no-longer-sufficient"});continue;
      }
    }
    if(req.continuation.kind==="p7-enervation"&&!liveEnervationHost(state,req.continuation)){toCancel.push({req,reason:"enervation-cast-no-longer-valid"});continue;}
    if(req.continuation.kind==="p7-touch-idiocy"&&!liveIdiocyHost(state,req.continuation)){
      toCancel.push({req,reason:"idiocy-cast-no-longer-valid"});continue;
    }
    if(req.continuation.kind==="p7-ray-exhaustion"&&!liveRayHost(state,req.continuation)){
      toCancel.push({req,reason:"ray-cast-no-longer-valid"});continue;
    }

    if(req.continuation.kind==="enlarge-self-concentration"){
      const pending=actor.pendingSpellCast, cast=pending?.arcaneEnlargeSelf;
      if(arcaneEnlargeSelfInterrupted(state,actor)||!cast||actor.ownerId!==cast.ownerUserId||cast.actionId!==req.continuation.castId||cast.pendingRollId!==req.id){
        toCancel.push({req,reason:"enlarge-self-interrupted"});
        if(cast?.actionId===req.continuation.castId)actor.pendingSpellCast=undefined;
      }
      continue;
    }
    if (req.continuation.kind === "dying-stabilize") {
      const hasFastHeal =
        !actor.construct && !actor.undead && actor.hp > -10 && activeEffectFastHealing(actor,hasAntimagicSuppressionAt(state,actor)) > 0;
      if (
        !hasCondition(actor, "dying") ||
        hasCondition(actor, "stable") ||
        hasCondition(actor, "dead") ||
        actor.hp >= 0 ||
        actor.hp <= -10 ||
        hasFastHeal
      ) {
        toCancel.push({ req, reason: "no-longer-dying" });
      }
      continue;
    }

    if (req.continuation.kind === "p2-hold-repeated-save") {
      const holdCont = req.continuation;
      const eff = (actor.activeEffects ?? []).find((e) => e.id === holdCont.effectId);
      if (
        !eff ||
        !eff.repeatedSave ||
        eff.repeatedSave.lastAttemptedTurnKey === holdCont.turnKey ||
        !hasCondition(actor, "paralyzed") ||
        hasFreedomOfMovement(actor) ||
        visionMagicSuppressedAt(state, actor) ||
        !canAttemptHoldRepeatedSave(actor)
      ) {
        toCancel.push({ req, reason: "hold-save-ineligible" });
      }
      continue;
    }

    if (req.continuation.kind === "p2-dominate-against-nature-save") {
      const domCont = req.continuation;
      const eff = (actor.activeEffects ?? []).find((e) => e.id === domCont.effectId);
      if (!eff || hasCondition(actor, "dead") || actor.hp <= -10) {
        toCancel.push({ req, reason: "dominate-effect-gone" });
      }
      continue;
    }

    if (req.kind !== "initiative") {
      if (hasCondition(actor, "dead") || actor.hp <= -10) {
        toCancel.push({ req, reason: "actor-dead" });
        if (req.continuation.kind === "spell-resistance-check") {
          deadCasterGroups.add(req.continuation.groupId);
        }
        continue;
      }
      if (req.continuation.kind === "spell-resistance-check") {
        const srTarget = state.combatants.find(
          (c) =>
            req.continuation.kind === "spell-resistance-check" &&
            c.id === req.continuation.targetId,
        );
        if (!srTarget || hasCondition(srTarget, "dead") || srTarget.hp <= -10) {
          toCancel.push({ req, reason: "target-dead" });
          continue;
        }
      }
      if (
        req.continuation.kind === "opposed-dual-human-initiator" ||
        req.continuation.kind === "opposed-dual-human-responder"
      ) {
        const otherId =
          req.actorId === req.continuation.attackerId
            ? req.continuation.defenderId
            : req.continuation.attackerId;
        const other = state.combatants.find((c) => c.id === otherId);
        if (!other || hasCondition(other, "dead") || other.hp <= -10) {
          toCancel.push({ req, reason: "opponent-dead" });
          continue;
        }
      }
    }
  }

  // Se o conjurador de um lote de RM morreu, garante cancelamento atômico de TODOS os pedidos restantes do mesmo lote
  if (deadCasterGroups.size > 0) {
    const alreadyQueuedIds = new Set(toCancel.map((i) => i.req.id));
    for (const req of ir.pending) {
      if (
        req.status === "pending" &&
        !alreadyQueuedIds.has(req.id) &&
        req.continuation.kind === "spell-resistance-check" &&
        deadCasterGroups.has(req.continuation.groupId)
      ) {
        toCancel.push({ req, reason: "caster-dead" });
      }
    }
  }

  // Também limpa lotes órfãos cujo conjurador morreu
  if (ir.pendingSpellSrBatches) {
    for (const [groupId, batch] of Object.entries(ir.pendingSpellSrBatches)) {
      const caster = state.combatants.find((c) => c.id === batch.casterId);
      if (!caster || hasCondition(caster, "dead") || caster.hp <= -10) {
        delete ir.pendingSpellSrBatches[groupId];
      }
    }
  }

  for (const item of toCancel) {
    const updated: PendingRollRequest = {
      ...item.req,
      status: "cancelled",
      cancelReason: item.reason,
      resolvedAtMs: nowMs ?? Date.now(),
      version: item.req.version + 1,
    };
    archiveResolvedRoll(ir, updated);
    if (
      item.req.continuation.kind === "spell-resistance-check" &&
      ir.pendingSpellSrBatches?.[item.req.continuation.groupId]
    ) {
      const srCont = item.req.continuation;
      const batch = ir.pendingSpellSrBatches[srCont.groupId]!;
      if (
        item.reason === "actor-dead" ||
        item.reason === "actor-missing" ||
        item.reason === "caster-dead"
      ) {
        delete ir.pendingSpellSrBatches[srCont.groupId];
      } else {
        // Cancela apenas o alvo inválido/morto; NÃO apaga o lote — conclui para os demais alvos válidos!
        batch.srOutcomes[srCont.targetId] = "resisted";
        batch.pendingTargetIds = batch.pendingTargetIds.filter(
          (id) => id !== srCont.targetId,
        );
      }
    }
    cancelled += 1;
  }

  // Conclui canonicamente qualquer lote de RM cujo último alvo pendente foi cancelado (ex.: foco morreu, outros alvos vivos/sem RM continuam válidos!)
  if (hasReadyPendingSpellSrBatches(state)) {
    if (settleCtx) {
      settleReadyPendingSpellSrBatches(state, settleCtx.rng, settleCtx.hooks);
    } else if (defaultCombatHooksProvider) {
      const localRng = restoreRng(state.rngState);
      settleReadyPendingSpellSrBatches(state, localRng, defaultCombatHooksProvider());
      state.rngState = localRng.state();
    }
  }

  return cancelled;
}

/**
 * P2 — Enfileira teste de estabilização D&D 3.5 (d%, 10% de chance: 01–10 estabiliza; 11–00 perde 1 PV).
 * Nunca importa death saving throw de 5e. Nunca cria pedido se já estabilizado, morto ou com cura acelerada.
 */
export function enqueueDyingStabilizeRoll(
  state: CombatState,
  actor: Combatant,
  nowMs?: number,
): PendingRollRequest | null {
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return null;
  if (!shouldPromptInteractiveRollForCombatant(state, actor)) return null;
  if (
    !hasCondition(actor, "dying") ||
    hasCondition(actor, "stable") ||
    hasCondition(actor, "dead") ||
    actor.hp >= 0 ||
    actor.hp <= -10
  ) {
    return null;
  }
  const hasFastHeal = !actor.construct && !actor.undead && activeEffectFastHealing(actor,hasAntimagicSuppressionAt(state,actor)) > 0;
  if (hasFastHeal) return null;

  const stableId = `roll:dying:${actor.id}:r${state.round}:t${state.turnIndex}`;
  const existing = findRollRequest(ir, stableId);
  if (existing) {
    return existing.isPending ? existing.request : null;
  }

  const req = enqueuePendingRoll(ir, {
    id: stableId,
    kind: "dying-stabilize",
    subkind: "dying-stabilize-d100",
    actor,
    dieSides: 100,
    dieCount: 1,
    bonus: 0,
    modifiers: [],
    dc: 10,
    dcVisibility: "public",
    chancePercent: 10,
    title: "Você está morrendo. Role para estabilizar!",
    narrative: `${actor.name} está morrendo (${actor.hp} PV). Role d% (01–10 estabiliza; 11–00 perde 1 PV).`,
    tooltip:
      "D&D 3.5 (PHB p.119): moribundo (−1 a −9 PV) rola d% por rodada com 10% de chance (01–10) de estabilizar. Falhar perde 1 PV e morre em −10 PV.",
    nowMs,
    visibility: "public",
    blocksTurnProgression: true,
    continuation: {
      kind: "dying-stabilize",
      actorId: actor.id,
      round: state.round,
      turnIndex: state.turnIndex,
      usesChecksV3: true,
    },
  });

  ir.resumeAfterPending = { kind: "skip-inactive" };
  return req;
}

function resolveSinglePendingRoll(
  state: CombatState,
  req: PendingRollRequest,
  rng: Rng,
  source: RollResolutionSource,
  resolvedByUserId: string | undefined,
  nowMs: number,
  hooks: InteractiveCombatHooks,
): void {
  const ir = state.interactiveRolls!;
  let autoDefenderFollowup: PendingRollRequest | undefined;
  const fallbackNoticePt =
    source === "timeout" ? formatFallbackNoticePt(req.timeoutMs) : undefined;
  const fallbackSuffix = fallbackNoticePt ? ` [${fallbackNoticePt}]` : "";
  const cont = req.continuation;

  let result: CanonicalRollResult;

  switch (cont.kind) {
    case "remove-paralysis-retry": {
      result=settleRemoveParalysisRetry(state,cont,rng,ev=>hooks.log(state,{...ev,rollRequestId:req.id,resolutionSource:source}), (target,e)=>hooks.onP2EffectsRemoved(state,target,[e],rng));
      if(fallbackNoticePt)result.fallbackLabelPt=fallbackNoticePt;
      break;
    }
    case "p7-enervation": {
      result=resolveEnervationHostRoll(state,cont,{bonus:req.bonus,dc:req.dc!,modifiers:req.modifiers},rng,ev=>hooks.log(state,{...ev,rollRequestId:req.id,resolutionSource:source}));
      if(fallbackNoticePt)result.fallbackLabelPt=fallbackNoticePt;
      break;
    }
    case "p7-touch-idiocy": {
      result=resolveIdiocyHostRoll(state,cont,{bonus:req.bonus,dc:req.dc!,modifiers:req.modifiers},rng,ev=>hooks.log(state,{...ev,rollRequestId:req.id,resolutionSource:source}));
      if(fallbackNoticePt)result.fallbackLabelPt=fallbackNoticePt;
      break;
    }
    case "p7-ray-exhaustion": {
      result=resolveRayHostRoll(state,cont,{bonus:req.bonus,dc:req.dc!,modifiers:req.modifiers},rng,ev=>hooks.log(state,{...ev,rollRequestId:req.id,resolutionSource:source}),nowMs);
      if(fallbackNoticePt)result.fallbackLabelPt=fallbackNoticePt;
      break;
    }
    case "hide-ward-will": { result=resolveHideWardObserverRoll(state,req,rng); break; }
    case "enlarge-self-concentration": {result=resolveEnlargeSelfConcentration(state,req,rng,ev=>hooks.log(state,ev));break;}
    case "r4-host-phase": {result=resolveR4RuntimePhase(state,req,hooks.r4HostContext?.(),rng,hooks.log);break;}
    case "initiative-entry": {
      const actor = state.combatants.find((c) => c.id === cont.combatantId);
      if (!actor) throw new Error("Combatente de iniciativa não encontrado");
      const natural = rollD20(rng);
      const total = natural + cont.initiativeBonus;
      const nat20 = natural === 20;
      const nat1 = natural === 1;
      const reactionPrefix = nat20
        ? "20 natural! "
        : nat1
          ? "1 natural! "
          : "";
      const summaryPt = `${reactionPrefix}${actor.name} iniciativa ${total} (d20 ${natural} ${cont.initiativeBonus >= 0 ? `+ ${cont.initiativeBonus}` : `− ${Math.abs(cont.initiativeBonus)}`})`;

      result = {
        naturalRolls: [natural],
        natural,
        bonus: cont.initiativeBonus,
        total,
        ...(nat20 ? { natural20: true } : {}),
        ...(nat1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };

      if (ir.initiativeRolls?.[actor.id]) {
        ir.initiativeRolls[actor.id] = {
          ...ir.initiativeRolls[actor.id]!,
          status: "rolled",
          natural,
          total,
          resolutionSource: source,
          resolvedAtMs: nowMs,
        };
      }

      hooks.log(state, {
        type: "initiative",
        actorId: actor.id,
        dice: [{ sides: 20, value: natural }],
        bonus: cont.initiativeBonus,
        total,
        modifiers: req.modifiers,
        ...(nat20 ? { natural: 20 as const } : nat1 ? { natural: 1 as const } : {}),
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      break;
    }

    case "dying-stabilize": {
      const actor = state.combatants.find((c) => c.id === cont.actorId);
      if (!actor) throw new Error("Combatente morrendo não encontrado");
      const res = resolveDyingStabilizeCheck(rng, actor, effectiveRulesVersion(state));
      const dPercentDisplay = res.roll === 100 ? "00 (100)" : String(res.roll).padStart(2, "0");

      if (res.stabilized) {
        removeCondition(actor, "dying");
        addCondition(actor, "stable");
        const summaryPt = `${actor.name} estabilizou (d% ${dPercentDisplay} ≤ 10%).`;
        result = {
          naturalRolls: [res.roll],
          natural: res.roll,
          bonus: 0,
          total: res.roll,
          dc: 10,
          passed: true,
          summaryPt,
          ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
        };
        hooks.log(state, {
          type: "stabilize",
          actorId: actor.id,
          targetId: actor.id,
          dice: res.outcome.dice,
          bonus: 0,
          dc: 10,
          total: res.roll,
          check: res.outcome,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${summaryPt}${fallbackSuffix}`,
        });
      } else {
        actor.hp -= 1;
        const summaryPt = `${actor.name} não estabilizou (d% ${dPercentDisplay} > 10%): ${bleedText({ name: actor.name, hp: hooks.listedHp(actor) })}`;
        result = {
          naturalRolls: [res.roll],
          natural: res.roll,
          bonus: 0,
          total: res.roll,
          dc: 10,
          passed: false,
          summaryPt,
          ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
        };
        hooks.log(state, {
          type: "dying",
          actorId: actor.id,
          targetId: actor.id,
          dice: res.outcome.dice,
          bonus: 0,
          dc: 10,
          total: res.roll,
          check: res.outcome,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${summaryPt}${fallbackSuffix}`,
        });
        if (actor.hp <= -10) {
          actor.conditions = ["dead"];
          actor.activeEffects = [];
          clearTemporaryHp(actor);
          hooks.revertTransformationIfDead(state, actor);
          hooks.log(state, {
            type: "dead",
            actorId: actor.id,
            message: `${actor.name} morreu.`,
          });
        }
      }
      hooks.checkEnd(state);
      if (state.status === "active") {
        hooks.stepTurnIndex(state);
      }
      break;
    }

    case "spell-area-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo da resistência não encontrado");
      const v3 = isChecksV3(state);
      const res = resolveSavingThrow(
        rng,
        target,
        cont.saveType,
        cont.dc,
        {
          source: "spell",
          school: cont.school,
          sourceLabel: cont.spellName,
          halfOnSave: cont.onSave === "half",
          evasionEligible: cont.evasionEligible,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        {
          actorId: cont.casterId,
          naturalAuto: v3 || true,
          dynamic: true,
          rulesVersion: cont.rulesVersion,
        },
      );
      const label = SAVE_LABEL[cont.saveType];
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const saveMsg = res.passed
        ? `${target.name} resiste (${label} ${res.total} contra CD ${cont.dc})${natNote}.`
        : `${target.name} falha em ${label} (${res.total} contra CD ${cont.dc})${natNote}.`;

      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });

      let primaryDmg = cont.primaryDamage;
      let secondaryDmg = cont.secondaryDamage;
      let evasionNote = "";
      if (cont.saveType === "ref" && cont.evasionEligible) {
        const ev = applyReflexDamageWithEvasion(primaryDmg, res.passed, target, true);
        primaryDmg = ev.damage;
        if (ev.evasionApplied === "evasion") evasionNote = " (Evasão)";
        else if (ev.evasionApplied === "improved-evasion") evasionNote = " (Evasão Aprimorada)";
      } else if (res.passed) {
        primaryDmg = cont.onSave === "negates" ? 0 : Math.floor(primaryDmg / 2);
        secondaryDmg = cont.onSave === "negates" ? 0 : Math.floor(secondaryDmg / 2);
      }

      if (cont.p6AreaMechanic === "shout" || cont.p6AreaMechanic === "shout-greater") {
        applyP6ShoutOutcomeToTarget({
          state,
          casterId: cont.casterId,
          target,
          spellId: cont.p6AreaMechanic,
          spellName: cont.spellName,
          cl: cont.cl,
          rulesVersion: cont.rulesVersion,
          saved: res.passed,
          baseDamage: cont.primaryDamage,
          rolledDice: cont.rolledDice,
          deafenedRounds: cont.p6DeafenedRounds ?? 2,
          logFn: (ev) => hooks.log(state, ev),
          hurtFn: (st, tgt, amt, opts) => hooks.hurt(st, tgt, amt, opts),
          listedHpFn: (tgt) => hooks.listedHp(tgt),
        });
      } else if (cont.p6AreaMechanic === "sunburst") {
        applyP6SunburstOutcomeToTarget({
          state,
          casterId: cont.casterId,
          target,
          spellName: cont.spellName,
          cl: cont.cl,
          rulesVersion: cont.rulesVersion,
          saved: res.passed,
          baseDamage: cont.primaryDamage,
          rolledDice: cont.rolledDice,
          destroySunlightUndead: Boolean(cont.p6DestroySunlightUndead),
          logFn: (ev) => hooks.log(state, ev),
          hurtFn: (st, tgt, amt, opts) => hooks.hurt(st, tgt, amt, opts),
          listedHpFn: (tgt) => hooks.listedHp(tgt),
        });
      } else if (cont.splitFireDivine) {
        const splitRes =
          primaryDmg > 0
            ? hooks.hurtFlameStrikeSplit(state, target, primaryDmg)
            : { dealt: 0, fireFinal: 0, divineFinal: 0 };
        hooks.log(state, {
          type: "damage",
          actorId: cont.casterId,
          targetId: target.id,
          attackKind: "ranged-touch",
          dice: cont.rolledDice.map((d) => ({ ...d })),
          bonus: primaryDmg - sumDice(cont.rolledDice),
          total: primaryDmg,
          dealt: splitRes.dealt,
          message:
            primaryDmg === 0 && evasionNote
              ? `${target.name} esquiva totalmente de ${cont.spellName}${evasionNote} (0 de dano).`
              : `${damageText({
                  name: target.name,
                  amount: splitRes.dealt,
                  source: `${cont.sourceLabelPt} (fogo ${splitRes.fireFinal} + divino ${splitRes.divineFinal})`,
                  hp: hooks.listedHp(target),
                })}${evasionNote}`,
        });
      } else {
        const dealtPrimary =
          primaryDmg > 0
            ? hooks.hurt(state, target, primaryDmg, { damageType: cont.damageType, ignoreDr: true })
            : 0;
        const dealtSecondary =
          secondaryDmg > 0 && cont.secondaryDamageType
            ? hooks.hurt(state, target, secondaryDmg, {
                damageType: cont.secondaryDamageType,
                ignoreDr: true,
              })
            : 0;
        const dealtTotal = dealtPrimary + dealtSecondary;
        const rawTotal = primaryDmg + secondaryDmg;

        hooks.log(state, {
          type: "damage",
          actorId: cont.casterId,
          targetId: target.id,
          attackKind: "ranged-touch",
          dice: cont.rolledDice.map((d) => ({ ...d })),
          bonus: rawTotal - sumDice(cont.rolledDice),
          total: rawTotal,
          dealt: dealtTotal,
          message:
            rawTotal === 0 && evasionNote
              ? `${target.name} esquiva totalmente de ${cont.spellName}${evasionNote} (0 de dano).`
              : `${damageText({ name: target.name, amount: dealtTotal, source: cont.sourceLabelPt, hp: hooks.listedHp(target) })}${evasionNote}`,
        });
      }

      if (cont.secondarySaveCondition && !hasCondition(target, "dead") && target.hp > 0) {
        const sec = cont.secondarySaveCondition;
        const secBanner = saveBannerText(sec.save, cont.spellName, "spell");
        const secBreakdown = effectiveSaveBreakdown(target, sec.save, {
          source: "spell",
          school: cont.school,
          sourceLabel: cont.spellName,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        });
        enqueuePendingRoll(ir, {
          groupId: req.groupId,
          kind: "save",
          subkind: sec.save,
          actor: target,
          dieSides: 20,
          bonus: secBreakdown.total,
          modifiers: secBreakdown.modifiers,
          dc: cont.dc,
          saveType: sec.save,
          sourceActorId: cont.casterId,
          sourceActorName: caster?.name,
          sourceRef: cont.spellId,
          title: secBanner.title,
          narrative: secBanner.narrative,
          tooltip: secBanner.tooltip,
          nowMs,
          continuation: {
            kind: "spell-area-secondary-save",
            casterId: cont.casterId,
            targetId: target.id,
            spellId: cont.spellId,
            spellName: cont.spellName,
            spellLevel: cont.spellLevel,
            school: cont.school,
            saveType: sec.save,
            dc: cont.dc,
            condition: sec.condition,
            rounds: sec.rounds,
            cl: cont.cl,
            rulesVersion: cont.rulesVersion,
          },
        });
      }

      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "spell-area-secondary-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo da resistência não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        cont.saveType,
        cont.dc,
        {
          source: "spell",
          school: cont.school,
          sourceLabel: cont.spellName,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const label = SAVE_LABEL[cont.saveType];
      const saveMsg = res.passed
        ? `${target.name} resiste (${label} ${res.total} contra CD ${cont.dc}).`
        : `${target.name} falha em ${label} (${res.total} contra CD ${cont.dc}).`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });
      if (!res.passed && !res.immune) {
        applyActiveEffect(target, {
          id: `eff-${cont.spellId}-sec-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId: `spell:${cont.spellId}:sec`,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: cont.rounds,
          remainingRounds: cont.rounds,
          conditions: [cont.condition],
          label: cont.spellName,
          casterLevel: cont.cl,
          dispellable: true,
        });
        hooks.log(state, {
          type: cont.condition === "stunned" ? "condition" : "daze",
          ...(cont.condition === "stunned" ? { tag: "stunned" } : {}),
          actorId: cont.casterId,
          targetId: target.id,
          message: `${target.name} fica atordoado por ${cont.spellName}.`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "weapon-disruption-save": {
      result=resolveDisruption(state,cont,rng,{log:ev=>hooks.log(state,{...ev,rollRequestId:req.id,resolutionSource:source}),
        kill:target=>hooks.killInstantDeath(state,target,cont.attackerId,"Disruption")});
      if(fallbackNoticePt)result.fallbackLabelPt=fallbackNoticePt;
      break;
    }
    case "spell-instant-death-save": {
      result=resolveInstantDeathSave(state,cont,rng,{log:ev=>hooks.log(state,{...ev,rollRequestId:req.id,resolutionSource:source}),
        hurt:(target,damage)=>hooks.hurt(state,target,damage,{damageType:"magic",ignoreDr:true}),
        kill:target=>hooks.killInstantDeath(state,target,cont.casterId,cont.spellName)});
      if(fallbackNoticePt)result.fallbackLabelPt=fallbackNoticePt;
      break;
    }
    case "spell-damage-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo da resistência não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        cont.saveType,
        cont.dc,
        {
          source: "spell",
          school: cont.school,
          sourceLabel: cont.spellName,
          halfOnSave: cont.onSave === "half",
          evasionEligible: cont.evasionEligible,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const label = SAVE_LABEL[cont.saveType];
      const saveMsg = res.passed
        ? `${target.name} resiste (${label} ${res.total} contra CD ${cont.dc}).`
        : `${target.name} falha em ${label} (${res.total} contra CD ${cont.dc}).`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });
      if (cont.negativeEnergyHealUndead) {
        if (!res.passed && cont.baseDamage > 0) {
          if (cont.harmUndeadCleanse) {
            applyHarmUndeadHealAndCleanse({
              casterId: cont.casterId,
              target,
              amount: cont.baseDamage,
              spellName: cont.spellName,
              logFn: (ev) => hooks.log(state, ev),
              listedHpFn: (tgt) => hooks.listedHp(tgt),
            });
          } else {
            const beforeHp = target.hp;
            heal(target, cont.baseDamage);
            const hpHealed = Math.max(0, target.hp - beforeHp);
            const hpLabel = hooks.listedHp(target);
            hooks.log(state, {
              type: "heal",
              actorId: cont.casterId,
              targetId: target.id,
              dice: cont.rolledDice.map((d) => ({ ...d })),
              bonus: cont.baseDamage - sumDice(cont.rolledDice),
              total: cont.baseDamage,
              hpHealed,
              message: `${target.name} (morto-vivo) recupera ${hpHealed} PV com energia negativa (${cont.spellName})${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
            });
          }
        }
      } else if (cont.baseDamage > 0) {
        const applied = res.passed
          ? cont.onSave === "negates"
            ? 0
            : Math.floor(cont.baseDamage / 2)
          : cont.baseDamage;
        const dealt =
          cont.minHpFloor !== undefined && cont.minHpFloor >= 1
            ? applyHarmLivingClampedDamage(state, target, applied, (st, tgt, amt, opts) =>
                hooks.hurt(st, tgt, amt, opts),
              )
            : applied > 0
              ? hooks.hurt(state, target, applied, cont.damageType)
              : 0;
        const hpLabel = hooks.listedHp(target);
        hooks.log(state, {
          type: "damage",
          actorId: cont.casterId,
          targetId: target.id,
          ...(cont.targetedNoTouch ? {} : { attackKind: "touch" as const }),
          dice: cont.rolledDice.map((d) => ({ ...d })),
          bonus: cont.baseDamage - sumDice(cont.rolledDice),
          total: cont.baseDamage,
          dealt,
          message:
            cont.minHpFloor !== undefined && applied > 0 && dealt < applied
              ? `${target.name} sofre ${dealt} de dano de ${cont.sourceLabelPt} (${cont.spellName}, piso mínimo de ${cont.minHpFloor} PV)${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`
              : damageText({
                  name: target.name,
                  amount: dealt,
                  source: cont.sourceLabelPt,
                  hp: hpLabel,
                }),
        });
      }
      if (!res.passed && !res.immune && cont.applyCondition && !hasCondition(target, "dead")) {
        applyActiveEffect(target, {
          id: `eff-${cont.spellId}-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId: `spell:${cont.spellId}`,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: cont.conditionRounds ?? null,
          remainingRounds: cont.conditionRounds ?? null,
          conditions: [cont.applyCondition],
          label: cont.spellName,
          casterLevel: cont.cl,
          dispellable: true,
          school: cont.school,
        });
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: target.id,
          tag: cont.applyCondition,
          message: `${target.name} fica ${cont.applyCondition === "fatigued" ? "fatigado" : cont.applyCondition} (${cont.spellName}).`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "spell-control-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo da resistência não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        cont.saveType,
        cont.dc,
        {
          source: "spell",
          school: cont.school,
          descriptor: cont.descriptor,
          sourceLabel: cont.spellName,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const label = SAVE_LABEL[cont.saveType];
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const saveMsg = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste (${label} ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em ${label} (${res.total} contra CD ${cont.dc})${natNote}.`;

      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });

      if (!res.immune) {
        if (cont.p6CrushingDespairRounds !== undefined) {
          applyP6CrushingDespairOutcome({
            state,
            casterId: cont.casterId,
            target,
            spellName: cont.spellName,
            cl: cont.cl,
            durationRounds: cont.p6CrushingDespairRounds,
            metamagic: cont.p6Metamagic,
            rulesVersion: cont.rulesVersion,
            saved: res.passed,
            logFn: (ev) => hooks.log(state, ev),
          });
        } else if (cont.sleepControl) {
          if (!res.passed) {
            const sleepDur = Math.max(1, cont.cl * 10);
            applyActiveEffect(target, {
              id: `eff-${cont.spellId}-${target.id}-${state.round}-${state.log.length}`,
              effectSpecId: cont.effectId,
              rulesVersion: cont.rulesVersion,
              sourceActorId: cont.casterId,
              appliedRound: state.round,
              durationRounds: sleepDur,
              remainingRounds: sleepDur,
              conditions: ["sleeping", "unconscious"],
              dc: cont.dc,
              label: cont.label,
              casterLevel: cont.cl,
              dispellable: true,
              school: cont.school,
            });
            hooks.log(state, { type: "sleep", actorId: cont.casterId, targetId: target.id, message: `${target.name} adormece.` });
            hooks.log(state, { type: "down", targetId: target.id, message: `${target.name} caiu, dormindo.` });
          }
        } else if (cont.colorSpray) {
          if (!res.passed) {
            const hd = cont.targetHd ?? 1;
            if (hd <= 2) {
              addCondition(target, "unconscious");
              hooks.log(state, { type: "daze", actorId: cont.casterId, targetId: target.id, message: `${target.name} cai inconsciente.` });
              hooks.log(state, { type: "down", targetId: target.id, message: `${target.name} caiu, inconsciente.` });
            } else if (hd <= 4) {
              addCondition(target, "dazed");
              hooks.log(state, { type: "daze", actorId: cont.casterId, targetId: target.id, message: `${target.name} fica atordoado.` });
            }
          }
        } else if (res.passed) {
          if (cont.onSaveCondition) {
            const dur = cont.onSaveRounds ?? 1;
            applyActiveEffect(target, {
              id: `eff-${cont.spellId}-partial-${target.id}-${state.round}-${state.log.length}`,
              effectSpecId: cont.effectId,
              rulesVersion: cont.rulesVersion,
              sourceActorId: cont.casterId,
              appliedRound: state.round,
              durationRounds: dur,
              remainingRounds: dur,
              conditions: [cont.onSaveCondition],
              label: cont.label,
              casterLevel: cont.cl,
              dispellable: true,
              school: cont.school,
            });
            hooks.log(state, {
              type: "condition",
              actorId: cont.casterId,
              targetId: target.id,
              tag: cont.onSaveCondition,
              message: `${target.name} resiste parcialmente a ${cont.spellName} e fica abalado por ${dur} rodada.`,
            });
          }
        } else {
          const dur = cont.onFailRoundsDice
            ? Math.max(1, rollDice(rng, cont.onFailRoundsDice).total)
            : cont.onFailRoundsPerCl
              ? Math.max(1, cont.onFailRoundsPerCl * cont.cl)
              : (cont.onFailFixedRounds ?? 1);
          if (cont.spellId === "daze-monster") {
            if(applySingleConditionSpell({state,casterId:cont.casterId,target,id:"daze-monster",label:cont.label,rounds:1,cl:cont.cl,rulesVersion:cont.rulesVersion??effectiveRulesVersion(state),settlingRequestId:req.id}))
              hooks.log(state,{type:"condition",actorId:cont.casterId,targetId:target.id,tag:"dazed",message:`${target.name} fica pasmo.`});
          } else if (cont.spellId === "daze") {
            addCondition(target, "dazed");
            hooks.log(state, { type: "daze", actorId: cont.casterId, targetId: target.id, message: `${target.name} fica pasmo.` });
          } else {
            applyActiveEffect(target, {
              id: `eff-${cont.spellId}-${target.id}-${state.round}-${state.log.length}`,
              effectSpecId: cont.effectId,
              rulesVersion: cont.rulesVersion,
              sourceActorId: cont.casterId,
              appliedRound: state.round,
              durationRounds: dur,
              remainingRounds: dur,
              conditions: cont.onFailCondition ? [cont.onFailCondition] : [],
              dc: cont.dc,
              label: cont.label,
              casterLevel: cont.cl,
              dispellable: true,
              school: cont.school,
              ...(cont.onFailAttackPenalty ? { attackBonus: cont.onFailAttackPenalty } : {}),
              ...(cont.onFailFearSavePenalty ? { fearSaveBonus: cont.onFailFearSavePenalty } : {}),
              ...(cont.onFailSlowed ? { slowed: true } : {}),
            });
            hooks.log(state, {
              type: "condition",
              actorId: cont.casterId,
              targetId: target.id,
              tag: cont.onFailCondition ?? (cont.onFailSlowed ? "slowed" : "debuff"),
              message: `${target.name} é afetado por ${cont.spellName} (${dur} rodada${dur > 1 ? "s" : ""}).`,
            });
          }
        }
      }

      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-breath-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const victim = state.combatants.find((c) => c.id === cont.targetId);
      if (!victim) throw new Error("Vítima de sopro não encontrada");
      const res = resolveSavingThrow(
        rng,
        victim,
        cont.saveType,
        cont.dc,
        {
          source: "ability",
          sourceLabel: `${caster?.name ?? "Inimigo"} · ${cont.abilityName}`,
          halfOnSave: cont.onSave === "half",
          evasionEligible: cont.saveType === "ref" && cont.onSave === "half",
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, victim, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const saveMsg = res.passed
        ? `${victim.name} resiste a ${cont.abilityName} (${SAVE_LABEL[cont.saveType]} ${res.total} vs CD ${cont.dc}).`
        : `${victim.name} falha contra ${cont.abilityName} (${SAVE_LABEL[cont.saveType]} ${res.total} vs CD ${cont.dc}).`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: victim.id,
        sourceAbilityId: cont.abilityId,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });
      if (cont.baseDamage > 0) {
        let dmg = cont.baseDamage;
        let evasionNote = "";
        if (cont.saveType === "ref" && cont.onSave === "half") {
          const ev = applyReflexDamageWithEvasion(cont.baseDamage, res.passed, victim, true);
          dmg = ev.damage;
          if (ev.evasionApplied === "evasion") evasionNote = " (Evasão)";
          else if (ev.evasionApplied === "improved-evasion") evasionNote = " (Evasão Aprimorada)";
        } else if (res.passed) {
          dmg = cont.onSave === "negates" ? 0 : Math.floor(cont.baseDamage / 2);
        }
        const dealt = dmg > 0 ? hooks.hurt(state, victim, dmg, cont.damageType) : 0;
        hooks.log(state, {
          type: "damage",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          dice: cont.baseDice.map((d) => ({ ...d })),
          bonus: dmg - sumDice(cont.baseDice),
          total: dmg,
          dealt,
          message:
            dmg === 0 && evasionNote
              ? `${victim.name} esquiva totalmente de ${cont.abilityName}${evasionNote} (0 de dano).`
              : `${damageText({ name: victim.name, amount: dealt, source: cont.abilityName.toLowerCase(), hp: hooks.listedHp(victim) })}${evasionNote}`,
        });
      }
      if (!res.passed && cont.onFailCondition && !hasCondition(victim, "dead")) {
        const dur = cont.onFailDurationDice
          ? Math.max(1, rollDice(rng, cont.onFailDurationDice).total)
          : null;
        applyActiveEffect(victim, {
          id: `eff-${cont.abilityId}-${victim.id}-${state.round}-${state.log.length}`,
          effectSpecId: cont.abilityId,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: dur,
          remainingRounds: dur,
          conditions: [cont.onFailCondition],
          dc: cont.dc,
          label: cont.abilityName,
        });
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          tag: cont.onFailCondition,
          message: `${victim.name} sofre ${cont.onFailCondition === "petrified" ? "petrificação" : cont.onFailCondition} por ${cont.abilityName}!`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-gaze-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo do olhar não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        cont.saveType,
        cont.dc,
        {
          source: "ability",
          sourceLabel: `${caster?.name ?? "Inimigo"} · ${cont.abilityName}`,
          immuneCreatureTypes: cont.immuneCreatureTypes,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const saveMsg = res.passed
        ? `${target.name} resiste ao ${cont.abilityName} (${SAVE_LABEL[cont.saveType]} ${res.total} vs CD ${cont.dc}).`
        : `${target.name} falha contra ${cont.abilityName} (${SAVE_LABEL[cont.saveType]} ${res.total} vs CD ${cont.dc})!`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        sourceAbilityId: cont.abilityId,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });
      if (!res.passed && !res.immune) {
        applyActiveEffect(target, {
          id: `eff-${cont.abilityId}-${target.id}-${state.round}-${state.log.length}`,
          effectSpecId: cont.abilityId,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: null,
          remainingRounds: null,
          conditions: [cont.condition],
          dc: cont.dc,
          label: cont.abilityName,
        });
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: target.id,
          sourceAbilityId: cont.abilityId,
          tag: cont.condition,
          message: `${target.name} vira pedra (${cont.abilityName})!`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-frightful-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const victim = state.combatants.find((c) => c.id === cont.targetId);
      if (!victim) throw new Error("Vítima de presença aterradora não encontrada");
      const res = resolveSavingThrow(
        rng,
        victim,
        "will",
        cont.dc,
        {
          source: "ability",
          descriptor: "fear",
          sourceLabel: `${caster?.name ?? "Inimigo"} · ${cont.abilityName}`,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, victim, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const saveMsg = res.passed
        ? `${victim.name} resiste a ${cont.abilityName} (Vontade ${res.total} vs CD ${cont.dc}).`
        : `${victim.name} falha contra ${cont.abilityName} (Vontade ${res.total} vs CD ${cont.dc}).`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: victim.id,
        sourceAbilityId: cont.abilityId,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${saveMsg}${fallbackSuffix}`,
      });
      if (!res.passed && !res.immune) {
        const dur = cont.durationDice
          ? Math.max(1, rollDice(rng, cont.durationDice).total)
          : (cont.durationRounds ?? 5);
        applyActiveEffect(victim, {
          id: `eff-${cont.abilityId}-${victim.id}-${state.round}-${state.log.length}`,
          effectSpecId: cont.abilityId,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: dur,
          remainingRounds: dur,
          conditions: [cont.fearCondition],
          dc: cont.dc,
          label: cont.abilityName,
        });
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          tag: cont.fearCondition,
          message: `${victim.name} fica ${cont.fearCondition === "frightened" ? "assustado" : cont.fearCondition === "panicked" ? "apavorado" : "abalado"} por ${dur} rodadas (${cont.abilityName}).`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt: saveMsg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-trample-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const victim = state.combatants.find((c) => c.id === cont.targetId);
      if (!victim) throw new Error("Vítima de atropelamento não encontrada");
      const res = resolveSavingThrow(
        rng,
        victim,
        "ref",
        cont.dc,
        {
          source: "ability",
          sourceLabel: `${caster?.name ?? "Inimigo"} · ${cont.abilityName}`,
          halfOnSave: true,
          evasionEligible: false,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, victim, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const raw = res.passed ? Math.floor(cont.baseDamage / 2) : cont.baseDamage;
      const dealt = hooks.hurt(state, victim, raw, "bludgeoning");
      const msg = `${caster?.name ?? "Inimigo"} atropela ${victim.name} (${res.passed ? "Reflexos metade" : "falha em Reflexos"} ${res.total} vs CD ${cont.dc}): ${dealt} de dano (${hooks.listedHp(victim)}).`;
      hooks.log(state, {
        type: "damage",
        actorId: cont.casterId,
        targetId: victim.id,
        sourceAbilityId: cont.abilityId,
        dice: cont.rolledDice.map((d) => ({ ...d })),
        bonus: raw - sumDice(cont.rolledDice),
        total: raw,
        dealt,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${msg}${fallbackSuffix}`,
      });
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt: msg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-engulf-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const victim = state.combatants.find((c) => c.id === cont.targetId);
      if (!victim) throw new Error("Vítima de engolfamento não encontrada");
      const res = resolveSavingThrow(
        rng,
        victim,
        "ref",
        cont.dc,
        {
          source: "ability",
          sourceLabel: `${caster?.name ?? "Inimigo"} · ${cont.abilityName}`,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, victim, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const escapeSq = res.passed ? findFreeAdjacentSquare(state, cont.dest, victim) : null;
      let summaryPt: string;
      if (res.passed && escapeSq) {
        victim.position = escapeSq;
        summaryPt = `${victim.name} desvia do engolfamento de ${caster?.name ?? "Inimigo"} (Reflexos ${res.total} vs CD ${cont.dc}).`;
        hooks.log(state, {
          type: "save",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          saveType: "ref",
          dice: res.outcome.dice,
          bonus: res.bonus,
          dc: cont.dc,
          total: res.total,
          check: res.outcome,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${summaryPt}${fallbackSuffix}`,
        });
      } else {
        victim.position = { ...cont.dest };
        victim.engulfedById = cont.casterId;
        addCondition(victim, "engulfed");
        summaryPt = `${caster?.name ?? "Inimigo"} engolfa ${victim.name} (Reflexos ${res.total} vs CD ${cont.dc})!`;
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          tag: "engulfed",
          check: res.outcome,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${summaryPt}${fallbackSuffix}`,
        });
        if (cont.engulfAcidDice) {
          const parsed = parseDice(cont.engulfAcidDice);
          const rolled = rollDice(rng, cont.engulfAcidDice);
          const dealt = hooks.hurt(state, victim, rolled.total, "acid");
          hooks.log(state, {
            type: "damage",
            actorId: cont.casterId,
            targetId: victim.id,
            sourceAbilityId: cont.abilityId,
            dice: diceFromRolls(parsed.sides, rolled.rolls),
            total: rolled.total,
            dealt,
            message: damageText({
              name: victim.name,
              amount: dealt,
              source: "ácido do engolfamento",
              hp: hooks.listedHp(victim),
            }),
          });
        }
        if (cont.engulfParalysisDc && !hasCondition(victim, "dead") && victim.hp > 0) {
          const pCtx: SaveContext = {
            source: "ability",
            descriptor: "paralysis",
            sourceLabel: `${caster?.name ?? "Inimigo"} · Paralisia`,
            immuneCreatureTypes: ["undead", "construct"],
            ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, victim, caster) } : {}),
          };
          const imm = immunityReasonForSave(victim, pCtx);
          if (!imm) {
            const bd = effectiveSaveBreakdown(victim, "fort", pCtx);
            const banner = saveBannerText("fort", "Paralisia do Engolfamento", "ability");
            enqueuePendingRoll(ir, {
              kind: "save",
              subkind: "fort",
              actor: victim,
              dieSides: 20,
              bonus: bd.total,
              modifiers: bd.modifiers,
              dc: cont.engulfParalysisDc,
              saveType: "fort",
              sourceActorId: cont.casterId,
              sourceActorName: caster?.name,
              sourceRef: cont.abilityId,
              title: banner.title,
              narrative: banner.narrative,
              tooltip: banner.tooltip,
              nowMs,
              continuation: {
                kind: "monster-engulf-paralysis-save",
                casterId: cont.casterId,
                targetId: victim.id,
                abilityId: cont.abilityId,
                abilityName: cont.abilityName,
                dc: cont.engulfParalysisDc,
                durationDice: cont.engulfParalysisDurationDice,
                rulesVersion: cont.rulesVersion,
              },
            });
          }
        }
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-engulf-paralysis-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const victim = state.combatants.find((c) => c.id === cont.targetId);
      if (!victim) throw new Error("Vítima de paralisia não encontrada");
      const pRes = resolveSavingThrow(
        rng,
        victim,
        "fort",
        cont.dc,
        {
          source: "ability",
          descriptor: "paralysis",
          sourceLabel: `${caster?.name ?? "Inimigo"} · Paralisia`,
          immuneCreatureTypes: ["undead", "construct"],
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, victim, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const summaryPt = pRes.passed
        ? `${victim.name} resiste à paralisia (Fortitude ${pRes.total} vs CD ${cont.dc}).`
        : `${victim.name} falha em Fortitude (${pRes.total} vs CD ${cont.dc}) e fica paralisado!`;
      if (!pRes.passed && !pRes.immune) {
        const dur = cont.durationDice ? Math.max(1, rollDice(rng, cont.durationDice).total) : 3;
        applyActiveEffect(victim, {
          id: `eff-${cont.abilityId}-para-${victim.id}-${state.round}-${state.log.length}`,
          effectSpecId: `${cont.abilityId}:paralysis`,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: dur,
          remainingRounds: dur,
          conditions: ["paralyzed"],
          dc: cont.dc,
          label: "Paralisia do Cubo",
        });
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          tag: "paralyzed",
          check: pRes.outcome,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${victim.name} falha em Fortitude (${pRes.total} vs CD ${cont.dc}) e fica paralisado por ${dur} rodadas!${fallbackSuffix}`,
        });
      } else {
        hooks.log(state, {
          type: "save",
          actorId: cont.casterId,
          targetId: victim.id,
          sourceAbilityId: cont.abilityId,
          saveType: "fort",
          dice: pRes.outcome.dice,
          bonus: pRes.bonus,
          dc: cont.dc,
          total: pRes.total,
          check: pRes.outcome,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${summaryPt}${fallbackSuffix}`,
        });
      }
      const natRoll = pRes.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: pRes.bonus,
        total: pRes.total,
        dc: cont.dc,
        passed: pRes.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "private-spell-storage-sr": {
      const caster=state.combatants.find(c=>c.id===cont.casterId),target=state.combatants.find(c=>c.id===cont.targetId);
      if(!hooks.canResolvePrivateSpellStorageSr?.()||!caster||!target||req.authorizedController!=="player"||req.authorizedOwnerUserId!==caster.ownerId||
         (source!=="timeout"&&(source!=="manual"||resolvedByUserId!==caster.ownerId))||
         req.bonus!==12||cont.cl!==12||req.dc!==cont.sr)throw Error("RM de arma armazenadora indisponível.");
      const roll=rollD20(rng),total=roll+cont.cl,passed=total>=cont.sr;
      const summaryPt=passed?"Arma armazenadora: superou a Resistência à Magia.":"Arma armazenadora: magia resistida.";
      hooks.log(state,{type:"spell-resistance",tag:"equipment-spell-storage-sr",actorId:caster.id,targetId:target.id,
        dice:[{sides:20,value:roll}],bonus:12,total,modifiers:req.modifiers,
        rollRequestId:req.id,resolutionSource:source,message:summaryPt+fallbackSuffix});
      result={naturalRolls:[roll],natural:roll,bonus:12,total,dc:cont.sr,passed,summaryPt,...(fallbackNoticePt?{fallbackLabelPt:fallbackNoticePt}:{})};
      break;
    }
    case "equipment-v7-thundering-save": {
      const target=state.combatants.find(c=>c.id===cont.targetId);
      if(!target)throw new Error("Alvo da resistência não encontrado");
      const res=resolveSavingThrow(rng,target,"fort",14,{source:"ability",sourceLabel:"Trovejante"},{actorId:cont.casterId,naturalAuto:true,rulesVersion:cont.rulesVersion,dynamic:true});
      const summaryPt=`Trovejante: Fortitude ${res.total} contra CD 14 — ${res.passed?"resiste":"falhou"}.`;
      hooks.log(state,{type:"save",tag:"equipment-v7-thundering-save",actorId:cont.casterId,targetId:target.id,saveType:"fort",dice:res.outcome.dice,bonus:res.bonus,dc:14,total:res.total,check:res.outcome,rollRequestId:req.id,resolutionSource:source,...(fallbackNoticePt?{fallbackNoticePt}:{}),message:summaryPt+fallbackSuffix});
      if(!res.passed&&!res.immune&&applyThunderingDeafness(state,target,cont.casterId))hooks.log(state,{type:"condition",tag:"deafened",targetId:target.id,message:`${target.name} sofre surdez permanente (Trovejante).`});
      result={naturalRolls:[res.roll??0],natural:res.roll??0,bonus:res.bonus,total:res.total,dc:14,passed:res.passed,summaryPt,...(fallbackNoticePt?{fallbackLabelPt:fallbackNoticePt}:{})};
      break;
    }
    case "monster-on-hit-save": {
      const attacker = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo da resistência não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        cont.saveType,
        cont.dc,
        {
          source: "ability",
          descriptor: cont.descriptor,
          sourceLabel: `${attacker?.name ?? "Inimigo"} · ${cont.abilityName}`,
          immuneCreatureTypes: cont.immuneCreatureTypes,
          immuneRaces: cont.immuneRaces,
          ...(attacker ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, attacker) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const label = SAVE_LABEL[cont.saveType];
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.passed
        ? `${target.name} resiste a ${cont.abilityName} (${label} ${res.total} contra CD ${cont.dc})${natNote}.`
        : `${target.name} falha contra ${cont.abilityName} (${label} ${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        sourceAbilityId: cont.abilityId,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.passed && !res.immune) {
        if (cont.onFailCondition) {
          const durationRounds = cont.onFailDurationDice
            ? Math.max(1, rollDice(rng, cont.onFailDurationDice).total)
            : null;
          if (cont.onFailCondition === "dazed" && durationRounds === 1) {
            const baseDazeEffect = {
              id: `eff-${cont.abilityId}-${state.round}-${state.log.length}`,
              effectSpecId: cont.abilityId,
              rulesVersion: cont.rulesVersion,
              sourceActorId: cont.casterId,
              appliedRound: state.round,
              durationKind: "rounds" as const,
              durationRounds: 1,
              remainingRounds: 1,
              durationSeconds: 6,
              remainingSeconds: 6,
              conditions: ["dazed" as const],
              dc: cont.dc,
              label: cont.abilityName,
            };
            const anchored = makeCasterAnchoredConditionEffect(
              state,
              target.id,
              baseDazeEffect,
              `onhit:${cont.abilityId}:${req.id}`,
            );
            if (anchored) {
              applyActiveEffect(target, anchored);
            } else {
              addCondition(target, "dazed");
            }
          } else {
            applyActiveEffect(target, {
              id: `eff-${cont.abilityId}-${state.round}-${state.log.length}`,
              effectSpecId: cont.abilityId,
              rulesVersion: cont.rulesVersion,
              sourceActorId: cont.casterId,
              appliedRound: state.round,
              durationRounds,
              remainingRounds: durationRounds,
              conditions: [cont.onFailCondition],
              dc: cont.dc,
              label: cont.abilityName,
            });
          }
          const condName =
            cont.onFailCondition === "dazed"
              ? "pasmo"
              : cont.onFailCondition === "paralyzed"
                ? "paralisado"
                : cont.onFailCondition;
          const durText =
            durationRounds !== null
              ? ` por ${durationRounds} rodada${durationRounds > 1 ? "s" : ""}`
              : "";
          hooks.log(state, {
            type: "condition",
            actorId: cont.casterId,
            targetId: target.id,
            sourceAbilityId: cont.abilityId,
            tag: cont.onFailCondition,
            message: `${target.name} fica ${condName}${durText} (${cont.abilityName}).`,
          });
        }
        if (cont.onFailDamage && target.hp > -10 && !hasCondition(target, "dead")) {
          const parsed = parseDice(cont.onFailDamage);
          const rolled = rollDice(rng, cont.onFailDamage);
          const dice = diceFromRolls(parsed.sides, rolled.rolls);
          const amt = Math.max(1, rolled.total);
          const dealt = hooks.hurt(state, target, amt, { ignoreDr: true });
          hooks.log(state, {
            type: "damage",
            actorId: cont.casterId,
            targetId: target.id,
            sourceAbilityId: cont.abilityId,
            dice,
            bonus: amt - sumDice(dice),
            total: amt,
            dealt,
            message: damageText({
              name: target.name,
              amount: amt,
              source: cont.abilityName.toLowerCase(),
              hp: hooks.listedHp(target),
            }),
          });
        }
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "monster-poison-save": {
      const attacker = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo do veneno não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        "fort",
        cont.dc,
        {
          source: "poison",
          descriptor: "poison",
          poisonWardSuppressed: hasAntimagicSuppressionAt(state,target),
          sourceLabel: `${attacker?.name ?? "Inimigo"} · ${cont.abilityName}`,
          immuneCreatureTypes: ["undead", "construct"],
          ...(attacker ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, attacker) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, rulesVersion: cont.rulesVersion, dynamic: true },
      );
      const natNote =
        res.natural === 20
          ? " (20 natural)"
          : res.natural === 1
            ? " (1 natural)"
            : "";
      const summaryPt = res.immune
        ? `${target.name} é imune ao ${cont.abilityName} (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste ao ${cont.abilityName} (Fortitude ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha contra ${cont.abilityName} (Fortitude ${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        sourceAbilityId: cont.abilityId,
        saveType: "fort",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.passed && !res.immune) {
        const parsedDmg = parseDice(cont.abilityDamageDice);
        const rolled = rollDice(rng, cont.abilityDamageDice);
        const amt = Math.max(1, rolled.total);
        const dmgDiceRolls = rolled.rolls.map((value) => ({ sides: parsedDmg.sides, value }));
        const diceSum = dmgDiceRolls.reduce((sum, d) => sum + d.value, 0);
        const outcome = applyAbilityDamage(target, cont.ability, amt);
        if (!cont.fleshrakerSecondary) applyActiveEffect(target, {
          id: `poison-${cont.abilityId}-${state.round}-${state.log.length}`,
          effectSpecId: `poison:${cont.abilityId}`,
          rulesVersion: cont.rulesVersion,
          sourceActorId: cont.casterId,
          appliedRound: state.round,
          durationRounds: 10,
          remainingRounds: 10,
          conditions: [],
          dc: cont.dc,
          label: cont.abilityName,
        });
        hooks.log(state, {
          type: "condition",
          actorId: cont.casterId,
          targetId: target.id,
          sourceAbilityId: cont.abilityId,
          tag: "poison",
          dice: dmgDiceRolls,
          bonus: amt - diceSum,
          total: amt,
          message: `${target.name} sofre ${amt} de dano de ${cont.ability.toUpperCase()} por ${cont.abilityName} (restante: ${outcome.remainingScore})${outcome.died ? " e sucumbe ao veneno" : outcome.paralyzed ? " e fica paralisado" : ""}.`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "slippery-mind-save": {
      const actor = state.combatants.find((c) => c.id === cont.actorId);
      if (!actor) throw new Error("Alvo de Mente Escorregadia não encontrado");
      const eff = (actor.activeEffects ?? []).find((e) => e.id === cont.effectId);
      if (eff) eff.slipperyMindUsed = true;
      const res = resolveSavingThrow(
        rng,
        actor,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "enchantment",
          sourceLabel: `${cont.effectLabel} (Mente Escorregadia)`,
        },
        { actorId: cont.sourceActorId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const summaryPt = res.passed
        ? `${actor.name} ativa Mente Escorregadia e se liberta de ${cont.effectLabel} (Vontade ${res.total} contra CD ${cont.dc}).`
        : `${actor.name} falha na tentativa extra de Mente Escorregadia contra ${cont.effectLabel} (Vontade ${res.total} contra CD ${cont.dc}).`;
      hooks.log(state, {
        type: "save",
        actorId: cont.sourceActorId,
        targetId: actor.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (res.passed && eff && actor.activeEffects) {
        actor.activeEffects = actor.activeEffects.filter((e) => e.id !== eff.id);
        const stillHeld = new Set<string>();
        for (const e of actor.activeEffects) {
          for (const c of e.conditions) stillHeld.add(c);
        }
        for (const c of eff.conditions) {
          if (!stillHeld.has(c)) removeCondition(actor, c);
        }
        hooks.log(state, {
          type: "condition-end",
          actorId: actor.id,
          targetId: actor.id,
          message: `${actor.name} encerra ${cont.effectLabel} via Mente Escorregadia.`,
        });
        syncLegacyCombatantBuffFields(actor);
        syncVitalConditions(actor);
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "flight-stall-save": {
      const actor = state.combatants.find((c) => c.id === cont.actorId);
      if (!actor) throw new Error("Voador não encontrado");
      const res = resolveSavingThrow(
        rng,
        actor,
        "ref",
        cont.dc,
        { source: "ability", sourceLabel: "Recuperação de estol aéreo" },
        { actorId: actor.id, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const summaryPt = res.passed
        ? `${actor.name} recupera o controle do voo (Reflexos ${res.total} vs CD ${cont.dc}).`
        : `${actor.name} não consegue recuperar o estol aéreo (Reflexos ${res.total} vs CD ${cont.dc})!`;
      hooks.log(state, {
        type: "save",
        actorId: actor.id,
        targetId: actor.id,
        saveType: "ref",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (actor.flight) {
        actor.flight.stalledPendingRecovery = false;
        if (res.passed) {
          actor.flight.mode = "flying";
        } else {
          hooks.resolveFlightStallFailure(state, actor, rng);
        }
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "fall-impact-save": {
      const victim = state.combatants.find((c) => c.id === cont.victimId);
      if (!victim) throw new Error("Vítima de impacto de queda não encontrada");
      const res = resolveSavingThrow(
        rng,
        victim,
        "ref",
        cont.dc,
        { source: "ability", sourceLabel: "Desviar de queda (impacto)" },
        { actorId: cont.fallingActorId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const summaryPt = res.passed
        ? `${victim.name} desvia da criatura em queda (Reflexos ${res.total} vs CD ${cont.dc}).`
        : `${victim.name} é atingido pelo impacto da queda (Reflexos ${res.total} vs CD ${cont.dc})!`;
      hooks.log(state, {
        type: "save",
        actorId: cont.fallingActorId,
        targetId: victim.id,
        saveType: "ref",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.passed) {
        const rolled = rollDice(rng, `${cont.impactDiceCount}d6`);
        const dealt = hooks.hurt(state, victim, rolled.total, "bludgeoning");
        hooks.log(state, {
          type: "fall-impact",
          actorId: cont.fallingActorId,
          targetId: victim.id,
          dice: diceFromRolls(6, rolled.rolls),
          total: rolled.total,
          dealt,
          message: `${victim.name} sofre ${dealt} de dano pelo impacto da queda (${hooks.listedHp(victim)}).`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "warlock-essence-save": {
      const target = state.combatants.find(c => c.id === cont.targetId);
      if (!target || target.id !== req.actorId) throw new Error("Alvo inválido para a essência mística.");
      result = resolveEssenceSave(state, target, cont, rng, (s, event) => hooks.log(s, {
        ...event, rollRequestId: req.id, resolutionSource: source,
        ...(fallbackNoticePt ? {fallbackNoticePt} : {}),
        message: `${event.message}${fallbackSuffix}`,
      }));
      if (fallbackNoticePt) result.fallbackLabelPt = fallbackNoticePt;
      break;
    }

    case "hellfire-shield-save": {
      const attacker = state.combatants.find((c) => c.id === cont.attackerId);
      if (!attacker) throw new Error("Alvo do Escudo Infernal não encontrado");
      const res = resolveSavingThrow(
        rng,
        attacker,
        "ref",
        cont.dc,
        {
          source: "ability",
          sourceLabel: "Escudo Infernal",
          halfOnSave: true,
          evasionEligible: true,
        },
        { actorId: cont.defenderId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const ev = applyReflexDamageWithEvasion(cont.baseDamage, res.passed, attacker, true);
      const dealt = ev.damage > 0 ? hooks.hurt(state, attacker, ev.damage, "hellfire") : 0;
      const summaryPt = res.passed
        ? `${attacker.name} resiste parcialmente ao Escudo Infernal (Reflexos ${res.total} vs CD ${cont.dc}): ${dealt} de dano.`
        : `${attacker.name} falha contra Escudo Infernal (Reflexos ${res.total} vs CD ${cont.dc}): ${dealt} de dano!`;
      hooks.log(state, {
        type: "save",
        actorId: cont.defenderId,
        targetId: attacker.id,
        saveType: "ref",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "opposed-trip-defend": {
      const attacker = state.combatants.find((c) => c.id === cont.attackerId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!attacker || !target) throw new Error("Combatentes de Derrubar não encontrados");
      const check = resolveOpposedCheck(rng, "trip", cont.attackerBonus, cont.targetBonus);
      const summary = formatOpposedCheck({
        actorName: attacker.name,
        targetName: target.name,
        actorRoll: check.actorRoll,
        actorBonus: check.actorBonus,
        actorTotal: check.actorTotal,
        targetRoll: check.targetRoll!,
        targetBonus: check.targetBonus!,
        targetTotal: check.targetTotal!,
        rerolls: check.rerolls,
      });
      const pounceTrip=isFleshrakerTripEnabled(state)&&cont.sourceLabel===FLESHRAKER_POUNCE_TRIP_SOURCE;
      const targetDefended = check.winner !== "actor";
      const msg = targetDefended
        ? `${target.name} resiste à tentativa de derrubar (${check.targetTotal} × ${check.actorTotal}). ${summary}.`
        : `${target.name} foi derrubado (${check.actorTotal} × ${check.targetTotal}). ${summary}.`;
      if (!targetDefended) {
        addCondition(target, "prone");
      }
      hooks.log(state, {
        type: targetDefended ? "trip-fail" : "trip",
        ...(pounceTrip?{tag:FLESHRAKER_POUNCE_TRIP_SOURCE,sourceAbilityId:FLESHRAKER_POUNCE_ID}:{}),
        actorId: attacker.id,
        targetId: target.id,
        dice: [{ sides: 20, value: check.targetRoll! }],
        bonus: check.targetBonus!,
        total: check.targetTotal!,
        opposed: check,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${msg}${fallbackSuffix}`,
      });
      if(pounceTrip&&!targetDefended)logPounceGrappleAdjudication(attacker,target,ev=>hooks.log(state,ev),state.fleshrakerPounceGrapplePractice===true);
      result = {
        naturalRolls: [check.targetRoll!],
        natural: check.targetRoll!,
        bonus: check.targetBonus!,
        total: check.targetTotal!,
        passed: targetDefended,
        opponentRoll: check.actorRoll,
        opponentBonus: check.actorBonus,
        opponentTotal: check.actorTotal,
        rerolls: check.rerolls,
        summaryPt: msg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "opposed-improved-grab-defend": {
      const attacker = state.combatants.find((c) => c.id === cont.attackerId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!attacker || !target) throw new Error("Combatentes de Agarrar não encontrados");
      const check = resolveOpposedCheck(rng, "grapple", cont.attackerBonus, cont.targetBonus);
      const summary = formatOpposedCheck({
        actorName: attacker.name,
        targetName: target.name,
        actorRoll: check.actorRoll,
        actorBonus: check.actorBonus,
        actorTotal: check.actorTotal,
        targetRoll: check.targetRoll!,
        targetBonus: check.targetBonus!,
        targetTotal: check.targetTotal!,
        rerolls: check.rerolls,
      });
      const targetDefended = check.winner !== "actor";
      let msg: string;
      if (!targetDefended) {
        const hold: Hold = {
          id: hooks.nextHoldId(state),
          grapplerId: attacker.id,
          targetId: target.id,
          mode: cont.mode,
          sourceAbilityId: cont.grabSpecId,
          memberId: cont.slotKey,
          initiatingAttackId: cont.attackId,
          anchor: { ...attacker.position },
          escapeSquare: { ...target.position },
          roundStarted: state.round,
        };
        state.holds = [...(state.holds ?? []), hold];
        target.position = { ...attacker.position };
        syncGrappledConditions(state);
        const modeNote = cont.mode === "member" ? " (mantido com o membro, −20)" : "";
        msg = `${cont.attackName} prendeu ${target.name} (${check.actorTotal} × ${check.targetTotal})${modeNote}. ${summary}.`;
        hooks.log(state, {
          type: "grapple-hold",
          actorId: attacker.id,
          targetId: target.id,
          holdId: hold.id,
          sourceAbilityId: cont.grabSpecId,
          dice: [{ sides: 20, value: check.targetRoll! }],
          bonus: check.targetBonus!,
          total: check.targetTotal!,
          opposed: check,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${msg}${fallbackSuffix}`,
        });
        const constrict = findConstrictAbility(attacker);
        if (constrict) {
          hooks.applyConstrictDamage(state, attacker, target, constrict, rng);
        }
      } else {
        msg = `${target.name} escapa do Agarrar Melhorado de ${attacker.name} (${check.targetTotal} × ${check.actorTotal}). ${summary}.`;
        hooks.log(state, {
          type: "grapple-fail",
          actorId: attacker.id,
          targetId: target.id,
          sourceAbilityId: cont.grabSpecId,
          dice: [{ sides: 20, value: check.targetRoll! }],
          bonus: check.targetBonus!,
          total: check.targetTotal!,
          opposed: check,
          rollRequestId: req.id,
          resolutionSource: source,
          ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
          message: `${msg}${fallbackSuffix}`,
        });
      }
      result = {
        naturalRolls: [check.targetRoll!],
        natural: check.targetRoll!,
        bonus: check.targetBonus!,
        total: check.targetTotal!,
        passed: targetDefended,
        opponentRoll: check.actorRoll,
        opponentBonus: check.actorBonus,
        opponentTotal: check.actorTotal,
        rerolls: check.rerolls,
        summaryPt: msg,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "combat-action-check": {
      const actor = state.combatants.find((c) => c.id === cont.action.actorId);
      if (!actor) throw new Error("Ator do teste não encontrado");
      const logStart = state.log.length;
      const out = hooks.executeDeferredCombatActionCheck(state, actor, cont, rng);
      // Anota os novos eventos emitidos pela ação com rastreio do pedido e fallback explícito
      for (let i = logStart; i < state.log.length; i += 1) {
        const ev = state.log[i]!;
        ev.rollRequestId = req.id;
        ev.resolutionSource = source;
        if (fallbackNoticePt) {
          ev.fallbackNoticePt = fallbackNoticePt;
          if (!ev.message.includes(fallbackNoticePt)) {
            ev.message = `${ev.message}${fallbackSuffix}`;
          }
        }
      }
      const nat = out.dice[0]?.value ?? 0;
      result = {
        naturalRolls: out.dice.map((d) => d.value),
        natural: nat,
        bonus: out.bonus,
        total: out.total,
        ...(out.dc !== undefined ? { dc: out.dc } : {}),
        ...(out.passed !== undefined ? { passed: out.passed } : {}),
        ...(out.opposed?.targetRoll !== undefined ? { opponentRoll: out.opposed.targetRoll } : {}),
        ...(out.opposed?.targetBonus !== undefined ? { opponentBonus: out.opposed.targetBonus } : {}),
        ...(out.opposed?.targetTotal !== undefined ? { opponentTotal: out.opposed.targetTotal } : {}),
        ...(out.opposed?.rerolls ? { rerolls: out.opposed.rerolls } : {}),
        summaryPt: out.summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "opposed-dual-human-initiator": {
      const attacker = state.combatants.find((c) => c.id === cont.attackerId);
      const defender = state.combatants.find((c) => c.id === cont.defenderId);
      if (!attacker || !defender) {
        throw new Error("Combatentes do teste oposto não encontrados");
      }
      // Rola EXCLUSIVAMENTE o dado do iniciador; o defensor humano ainda NÃO foi rolado!
      const attackerRoll = rollD20(rng);
      const attackerTotal = attackerRoll + cont.attackerBonus;
      const bonusStr =
        cont.attackerBonus >= 0
          ? `+ ${cont.attackerBonus}`
          : `− ${Math.abs(cont.attackerBonus)}`;
      const summaryPt = `${attacker.name} rolou ${cont.attackerSkillLabel} (${attackerRoll} ${bonusStr} = ${attackerTotal}); aguardando resposta de ${defender.name}.`;

      hooks.log(state, {
        type: "info",
        actorId: attacker.id,
        targetId: defender.id,
        dice: [{ sides: 20, value: attackerRoll }],
        bonus: cont.attackerBonus,
        total: attackerTotal,
        modifiers: req.modifiers,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });

      const defenderTitleByManeuver: Record<typeof cont.maneuverKind, string> = {
        "grapple-start": "Agarrar — Resistir ao agarrão!",
        "grapple-escape": `Agarrar — Impedir fuga de ${attacker.name}!`,
        "grapple-damage": `Agarrar — Resistir ao dano de ${attacker.name}!`,
        "grapple-pin": `Agarrar — Evitar imobilização de ${attacker.name}!`,
        "grapple-hog-tie": `Agarrar — Resistir a ser algemado por ${attacker.name}!`,
        trip: "Derrubar — Manter o equilíbrio!",
        "improved-grab": "Agarrar — Resistir ao Agarrar Melhorado!",
      };
      const defenderNarrativeByManeuver: Record<typeof cont.maneuverKind, string> = {
        "grapple-start": `${attacker.name} tenta prender ${defender.name} no agarrar! Role ${cont.defenderSkillLabel}.`,
        "grapple-escape": `${attacker.name} tenta se soltar do agarrão! Role ${cont.defenderSkillLabel} para manter o vínculo.`,
        "grapple-damage": `${attacker.name} pressiona no agarrar para causar dano! Role ${cont.defenderSkillLabel} para resistir.`,
        "grapple-pin": `${attacker.name} tenta imobilizar ${defender.name}! Role ${cont.defenderSkillLabel} para resistir.`,
        "grapple-hog-tie": `${attacker.name} tenta prender ${defender.name}! Role ${cont.defenderSkillLabel} para escapar.`,
        trip: `${attacker.name} tenta derrubar ${defender.name}! Role ${cont.defenderSkillLabel} para permanecer de pé.`,
        "improved-grab": `${attacker.name} tenta prender ${defender.name} com ${cont.attackName ?? "ataque"}! Role ${cont.defenderSkillLabel}.`,
      };

      const defenderRequest = enqueuePendingRoll(ir, {
        groupId: req.groupId,
        kind: "opposed",
        subkind: cont.opposedCheckKind,
        actor: defender,
        dieSides: 20,
        bonus: cont.defenderBonus,
        modifiers: cont.defenderModifiers,
        dcVisibility: "hidden",
        sourceActorId: attacker.id,
        sourceActorName: attacker.name,
        ...(cont.grabSpecId ? { sourceRef: cont.grabSpecId } : {}),
        title: defenderTitleByManeuver[cont.maneuverKind],
        narrative: defenderNarrativeByManeuver[cont.maneuverKind],
        tooltip:
          "Teste oposto D&D 3.5: cada jogador rola seu próprio d20 + bônus. Empate favorece maior modificador.",
        nowMs,
        continuation: {
          kind: "opposed-dual-human-responder",
          maneuverKind: cont.maneuverKind,
          opposedCheckKind: cont.opposedCheckKind,
          attackerId: cont.attackerId,
          defenderId: cont.defenderId,
          attackerRoll,
          attackerBonus: cont.attackerBonus,
          attackerTotal,
          defenderBonus: cont.defenderBonus,
          attackerSkillLabel: cont.attackerSkillLabel,
          defenderSkillLabel: cont.defenderSkillLabel,
          ...(cont.action ? { action: cont.action } : {}),
          ...(cont.grabSpecId ? { grabSpecId: cont.grabSpecId } : {}),
          ...(cont.attackId ? { attackId: cont.attackId } : {}),
          ...(cont.attackName ? { attackName: cont.attackName } : {}),
          ...(cont.slotKey ? { slotKey: cont.slotKey } : {}),
          ...(cont.mode ? { mode: cont.mode } : {}),
          ...(cont.memberPenalty !== undefined ? { memberPenalty: cont.memberPenalty } : {}),
          ...(cont.sourceLabel ? { sourceLabel: cont.sourceLabel } : {}),
          ...(cont.useRopeChosen !== undefined ? { useRopeChosen: cont.useRopeChosen } : {}),
          ...(cont.targetUsesEa !== undefined ? { targetUsesEa: cont.targetUsesEa } : {}),
          ...(cont.restraintKind ? { restraintKind: cont.restraintKind } : {}),
        },
      });

      if (cont.autoResolveDefender && resolveRollControllerForCombatant(defender, ir) === "ai") {
        autoDefenderFollowup = defenderRequest;
      }

      result = {
        naturalRolls: [attackerRoll],
        natural: attackerRoll,
        bonus: cont.attackerBonus,
        total: attackerTotal,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "opposed-dual-human-responder": {
      const attacker = state.combatants.find((c) => c.id === cont.attackerId);
      const defender = state.combatants.find((c) => c.id === cont.defenderId);
      if (!attacker || !defender) {
        throw new Error("Combatentes do teste oposto não encontrados");
      }
      // Rola EXCLUSIVAMENTE o dado do defensor e conclui o teste oposto com as regras SRD 3.5!
      const defenderRoll = rollD20(rng);
      const check = resolveOpposedFromRolls(
        rng,
        cont.opposedCheckKind,
        cont.attackerRoll,
        cont.attackerBonus,
        defenderRoll,
        cont.defenderBonus,
      );
      const logStart = state.log.length;
      const outcome = hooks.executeDualHumanOpposedOutcome(
        state,
        attacker,
        defender,
        cont,
        check,
        rng,
      );
      for (let i = logStart; i < state.log.length; i += 1) {
        const ev = state.log[i]!;
        ev.rollRequestId = req.id;
        ev.resolutionSource = source;
        if (fallbackNoticePt) {
          ev.fallbackNoticePt = fallbackNoticePt;
          if (!ev.message.includes(fallbackNoticePt)) {
            ev.message = `${ev.message}${fallbackSuffix}`;
          }
        }
      }
      const defenderDefended = check.winner !== "actor";
      result = {
        naturalRolls: [check.targetRoll!],
        natural: check.targetRoll!,
        bonus: check.targetBonus!,
        total: check.targetTotal!,
        passed: defenderDefended,
        opponentRoll: check.actorRoll,
        opponentBonus: check.actorBonus,
        opponentTotal: check.actorTotal,
        ...(check.rerolls ? { rerolls: check.rerolls } : {}),
        summaryPt: outcome.summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "spell-resistance-check": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!caster || !target) throw new Error("Combatentes de Resistência à Magia não encontrados");
      const roll = rollD20(rng);
      const cl = Math.max(1, cont.effectiveCl || caster.casterLevel);
      const pen = penetrationBonus(caster);
      const bonus = cl + pen;
      const total = roll + bonus;
      const ok = total >= cont.sr;
      const modifiers: RollModifier[] = [{ label: "nível de conjurador", value: cl }];
      if (pen > 0) modifiers.push({ label: "penetração", value: pen });
      const summaryPt = ok
        ? `${caster.name} vence a Resistência à Magia de ${target.name} (${total} contra ${cont.sr}).`
        : `${target.name} resiste à magia (${total} contra Resistência ${cont.sr}).`;
      hooks.log(state, {
        type: "spell-resistance",
        actorId: caster.id,
        targetId: target.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc: cont.sr,
        total,
        modifiers,
        check: {
          kind: "special",
          subkind: "spell-resistance",
          actorId: caster.id,
          targetId: target.id,
          sourceLabel: "Resistência à Magia",
          dice: [{ sides: 20, value: roll }],
          bonus,
          modifiers,
          total,
          dc: cont.sr,
          status: ok ? "success" : "fail",
          appliedSummary: ok ? "Venceu RM" : "Magia resistida",
          rulesVersion: effectiveRulesVersion(state),
        },
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });

      const batch = ir.pendingSpellSrBatches?.[cont.groupId];
      if (batch) {
        batch.srOutcomes[target.id] = ok ? "passed" : "resisted";
        batch.pendingTargetIds = batch.pendingTargetIds.filter((id) => id !== target.id);
        if (batch.pendingTargetIds.length === 0) {
          delete ir.pendingSpellSrBatches![cont.groupId];
          if (!ir.settledSpellSrBatchIds?.includes(cont.groupId)) {
            ir.settledSpellSrBatchIds = [...(ir.settledSpellSrBatchIds ?? []).slice(-63), cont.groupId];
            hooks.executeSpellAfterSrSuccess(state, caster, batch, rng);
          }
        }
      } else if (ok && !ir.settledSpellSrBatchIds?.includes(cont.groupId)) {
        // Fallback para continuações legadas sem batch explícito
        ir.settledSpellSrBatchIds = [...(ir.settledSpellSrBatchIds ?? []).slice(-63), cont.groupId];
        hooks.executeSpellAfterSrSuccess(
          state,
          caster,
          {
            groupId: cont.groupId,
            casterId: caster.id,
            spellId: cont.spellId,
            spellName: cont.spellName,
            effectiveCl: cl,
            ...(cont.effectiveSpellLevel !== undefined
              ? { effectiveSpellLevel: cont.effectiveSpellLevel }
              : {}),
            ...(cont.spellSchool ? { spellSchool: cont.spellSchool } : {}),
            ...(cont.spellAbilityOverride
              ? { spellAbilityOverride: cont.spellAbilityOverride }
              : {}),
            ...(cont.preparedEntryId ? { preparedEntryId: cont.preparedEntryId } : {}),
            ...(cont.originProgressionId ? { originProgressionId: cont.originProgressionId } : {}),
            ...(cont.originListId ? { originListId: cont.originListId } : {}),
            ...(cont.originKind ? { originKind: cont.originKind } : {}),
            ...(cont.domainRestricted ? { domainRestricted: true } : {}),
            ...(cont.slotCircle !== undefined ? { slotCircle: cont.slotCircle } : {}),
            ...(cont.viaAnyspell ? { viaAnyspell: structuredClone(cont.viaAnyspell) } : {}),
            ...(cont.effectiveMetamagic
              ? { effectiveMetamagic: { ...cont.effectiveMetamagic } }
              : {}),
            action: cont.action,
            hostileCast: target.team !== caster.team,
            srOutcomes: { [target.id]: "passed" },
            pendingTargetIds: [],
          },
          rng,
        );
      }

      result = {
        naturalRolls: [roll],
        natural: roll,
        bonus,
        total,
        dc: cont.sr,
        passed: ok,
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p7-laughter-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Gargalhada Histérica não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "enchantment",
          descriptor: "mind-affecting",
          sourceLabel: "Gargalhada Histérica",
          ...(cont.differentType ? {extraBonus: {label: "tipo de criatura diferente", value: 4}} : {}),
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste (Vontade ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Vontade (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed && !hasCondition(target, "dead") && target.hp > -10) {
        applyP7LaughterEffect({
          state,
          casterId: cont.casterId,
          target,
          dc: cont.dc,
          cl: cont.cl,
          spellLevel: cont.spellLevel,
          metamagic: cont.metamagic,
          rulesVersion: cont.rulesVersion,
          applyActiveEffectFn: (tgt, eff) => applyActiveEffect(tgt, eff),
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-hold-monster-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Imobilizar Monstro não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "enchantment",
          descriptor: "mind-affecting",
          sourceLabel: cont.spellId === "hold-animal" ? "Imobilizar Animal" : "Imobilizar Monstro",
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste (Vontade ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Vontade (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed && !hasCondition(target, "dead") && target.hp > -10) {
        applyP2HoldMonsterEffect({
          state,
          casterId: cont.casterId,
          target,
          dc: cont.dc,
          cl: cont.cl,
          spellLevel: cont.spellLevel,
          spellId: cont.spellId,
          metamagic: cont.metamagic,
          durationRounds: cont.durationRounds,
          rulesVersion: cont.rulesVersion,
          applyActiveEffectFn: (tgt, eff) => applyActiveEffect(tgt, eff),
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-hold-repeated-save": {
      const actor = state.combatants.find((c) => c.id === cont.actorId);
      if (!actor) throw new Error("Alvo de TR repetido de Imobilizar Monstro não encontrado");
      const eff = (actor.activeEffects ?? []).find((e) => e.id === cont.effectId);
      if (
        !eff ||
        !eff.repeatedSave ||
        eff.repeatedSave.lastAttemptedTurnKey === cont.turnKey ||
        !canAttemptHoldRepeatedSave(actor) ||
        visionMagicSuppressedAt(state, actor)
      ) {
        result = {
          naturalRolls: [],
          natural: 0,
          bonus: 0,
          total: 0,
          dc: cont.dc,
          passed: false,
          summaryPt: `${actor.name} não pôde tentar o novo TR contra ${cont.effectLabel}.`,
          ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
        };
        break;
      }
      eff.repeatedSave.lastAttemptedTurnKey = cont.turnKey;
      actor.usedFullRound = true;
      actor.usedStandard = true;
      actor.usedMove = true;

      const caster = cont.sourceActorId
        ? state.combatants.find((c) => c.id === cont.sourceActorId)
        : undefined;
      const res = resolveSavingThrow(
        rng,
        actor,
        cont.saveType,
        cont.dc,
        {
          source: "spell",
          school: cont.school,
          descriptor: cont.descriptor,
          sourceLabel: `${cont.effectLabel} (novo TR)`,
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, actor, caster) } : {}),
        },
        { actorId: cont.sourceActorId ?? actor.id, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const label = SAVE_LABEL[cont.saveType];
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.passed
        ? `${actor.name} tenta novo TR de ${label} contra ${cont.effectLabel}: ${res.total} vs CD ${cont.dc}${natNote} → sucesso (liberta-se, ação completa gasta).`
        : `${actor.name} tenta novo TR de ${label} contra ${cont.effectLabel}: ${res.total} vs CD ${cont.dc}${natNote} → falha (continua paralisado).`;
      hooks.log(state, {
        type: "save",
        actorId: actor.id,
        targetId: actor.id,
        saveType: cont.saveType,
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      let broken = false;
      if (res.passed) {
        broken = true;
        actor.activeEffects = (actor.activeEffects ?? []).filter((e) => e.id !== eff.id);
        const retained = new Set(actor.activeEffects.flatMap((e) => e.conditions));
        for (const cond of eff.conditions) {
          if (!retained.has(cond)) removeCondition(actor, cond);
        }
        syncLegacyCombatantBuffFields(actor);
        hooks.onP2EffectsRemoved(state, actor, [eff], rng);
        hooks.log(state, {
          type: "condition-end",
          actorId: actor.id,
          targetId: actor.id,
          message: `${actor.name} quebra ${cont.effectLabel} no teste repetido.`,
        });
      }
      // Conclui exatamente uma vez o turno de paralisia/ação completa (1 tick de efeitos + 1 stepTurnIndex).
      hooks.finishParalyzedTurnAfterRepeatedSave(state, actor, broken, rng);
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-glitterdust-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Poeira Ofuscante não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "conjuration",
          sourceLabel: "Poeira Ofuscante",
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste à cegueira de Poeira Ofuscante (Vontade ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Vontade contra Poeira Ofuscante (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed) {
        applyP2GlitterdustBlindnessOnEffect({
          casterId: cont.casterId,
          victim: target,
          effectId: cont.effectId,
          durationRounds: cont.durationRounds,
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-silence-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Silêncio não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "illusion",
          sourceLabel: "Silêncio",
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste a Silêncio (Vontade ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Vontade contra Silêncio (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed && !hasCondition(target, "dead") && target.hp > -10) {
        createP2SilenceZone({
          state,
          casterId: cont.casterId,
          casterName: caster?.name ?? "Conjurador",
          center: target.position,
          anchorTarget: target,
          dc: cont.dc,
          cl: cont.cl,
          radiusFeet: cont.radiusFeet,
          durationRounds: cont.durationRounds,
          collectBurstCellsFn: hooks.collectBurstCells,
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-blindness-deafness-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Cegueira/Surdez não encontrado");
      const res = resolveSavingThrow(
        rng,
        target,
        "fort",
        cont.dc,
        {
          source: "spell",
          school: "necromancy",
          sourceLabel: "Cegueira/Surdez",
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste (Fortitude ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Fortitude (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "fort",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed && !hasCondition(target, "dead") && target.hp > -10) {
        applyP2BlindnessDeafnessEffect({
          state,
          casterId: cont.casterId,
          target,
          chosenCondition: cont.chosenCondition,
          dc: cont.dc,
          cl: cont.cl,
          spellLevel: cont.spellLevel,
          rulesVersion: cont.rulesVersion,
          applyActiveEffectFn: (tgt, eff) => applyActiveEffect(tgt, eff),
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-charm-person-save": {
      const animal=cont.spellId==="charm-animal";
      const label=animal?"Enfeitiçar Animal":"Enfeitiçar Pessoa";
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Enfeitiçar Pessoa não encontrado");
      const isRealPc = Boolean(target.ownerId) || target.kind === "pc";
      if (isRealPc && !cont.gmAuthorizedPcControl) {
        throw new Error("Enfeitiçar Pessoa sobre PC real exige decisão e autorização explícita do Mestre.");
      }
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "enchantment",
          descriptor: "mind-affecting",
          sourceLabel: label,
          ...(cont.threatenedBonus
            ? { extraBonus: { label: "ameaçado/atacado (Enfeitiçar)", value: 5 } }
            : {}),
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste (Vontade ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Vontade (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed && !hasCondition(target, "dead") && target.hp > -10) {
        applyP2CharmPersonEffect({
          ...(animal?{spellId:"charm-animal" as const}:{}),
          state,
          casterId: cont.casterId,
          casterName: caster?.name ?? "Conjurador",
          casterTeam: caster?.team ?? "monsters",
          target,
          dc: cont.dc,
          cl: cont.cl,
          spellLevel: cont.spellLevel,
          durationRounds: cont.durationRounds,
          rulesVersion: cont.rulesVersion,
          applyActiveEffectFn: (tgt, eff) => applyActiveEffect(tgt, eff),
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-dominate-person-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Dominar Pessoa não encontrado");
      const isRealPc = Boolean(target.ownerId) || target.kind === "pc";
      if (isRealPc && !cont.gmAuthorizedPcControl) {
        throw new Error("Dominar Pessoa sobre PC real exige decisão e autorização explícita do Mestre.");
      }
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "enchantment",
          descriptor: "mind-affecting",
          sourceLabel: "Dominar Pessoa",
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const natNote =
        res.natural === 20 ? " (20 natural)" : res.natural === 1 ? " (1 natural)" : "";
      const summaryPt = res.immune
        ? `${target.name} é imune (${res.immuneReason}).`
        : res.passed
          ? `${target.name} resiste (Vontade ${res.total} contra CD ${cont.dc})${natNote}.`
          : `${target.name} falha em Vontade (${res.total} contra CD ${cont.dc})${natNote}.`;
      hooks.log(state, {
        type: "save",
        actorId: cont.casterId,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (!res.immune && !res.passed && !hasCondition(target, "dead") && target.hp > -10) {
        applyP2DominatePersonEffect({
          state,
          casterId: cont.casterId,
          casterName: caster?.name ?? "Conjurador",
          casterTeam: caster?.team ?? "monsters",
          target,
          dc: cont.dc,
          cl: cont.cl,
          spellLevel: cont.spellLevel,
          durationRounds: cont.durationRounds,
          rulesVersion: cont.rulesVersion,
          applyActiveEffectFn: (tgt, eff) => applyActiveEffect(tgt, eff),
          logFn: (ev) => hooks.log(state, ev),
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    case "p2-dominate-against-nature-save": {
      const caster = state.combatants.find((c) => c.id === cont.casterId);
      const target = state.combatants.find((c) => c.id === cont.targetId);
      if (!target) throw new Error("Alvo de Dominar Pessoa não encontrado");
      const eff = (target.activeEffects ?? []).find((e) => e.id === cont.effectId);
      const res = resolveSavingThrow(
        rng,
        target,
        "will",
        cont.dc,
        {
          source: "spell",
          school: "enchantment",
          descriptor: "mind-affecting",
          sourceLabel: "Dominar Pessoa (contra a natureza +2)",
          extraBonus: { label: "contra a natureza", value: 2 },
          ...(caster ? { magicCircleEvilBonus: magicCircleEvilBonus(state, target, caster) } : {}),
        },
        { actorId: cont.casterId, naturalAuto: true, dynamic: true, rulesVersion: cont.rulesVersion },
      );
      const summaryPt = res.passed
        ? `${target.name} resiste à ordem contrária à sua natureza (Vontade ${res.total} vs CD ${cont.dc} → dominação quebrada!).`
        : `${target.name} falha ao resistir à ordem contrária à sua natureza (Vontade ${res.total} vs CD ${cont.dc}).`;
      hooks.log(state, {
        type: "save",
        actorId: target.id,
        targetId: target.id,
        saveType: "will",
        dice: res.outcome.dice,
        bonus: res.bonus,
        dc: cont.dc,
        total: res.total,
        modifiers: res.modifiers,
        natural: res.natural,
        check: res.outcome,
        rollRequestId: req.id,
        resolutionSource: source,
        ...(fallbackNoticePt ? { fallbackNoticePt } : {}),
        message: `${summaryPt}${fallbackSuffix}`,
      });
      if (res.passed && eff) {
        target.activeEffects = (target.activeEffects ?? []).filter((e) => e.id !== eff.id);
        syncLegacyCombatantBuffFields(target);
        hooks.onP2EffectsRemoved(state, target, [eff], rng);
        hooks.log(state, {
          type: "condition-end",
          actorId: target.id,
          targetId: target.id,
          message: `${target.name} se liberta de Dominar Pessoa.`,
        });
      }
      const natRoll = res.roll ?? 0;
      result = {
        naturalRolls: [natRoll],
        natural: natRoll,
        bonus: res.bonus,
        total: res.total,
        dc: cont.dc,
        passed: res.passed,
        ...(res.natural === 20 ? { natural20: true } : res.natural === 1 ? { natural1: true } : {}),
        summaryPt,
        ...(fallbackNoticePt ? { fallbackLabelPt: fallbackNoticePt } : {}),
      };
      break;
    }

    default: {
      throw new Error(`Continuação de rolagem não suportada no motor de combate: ${cont.kind}`);
    }
  }

  const archived: PendingRollRequest = {
    ...req,
    status: source === "timeout" ? "expired" : "resolved",
    resolutionSource: source,
    resolvedAtMs: nowMs,
    ...(resolvedByUserId ? { resolvedByUserId } : {}),
    result,
    version: req.version + 1,
  };
  archiveResolvedRoll(ir, archived);
  if(cont.kind==="warlock-essence-save" && (cont.glaive?.penalties.length || cont.aooResume)) hooks.continueWarlockEssence(state,cont,rng);
  if(cont.kind==="r4-host-phase")afterR4RuntimePhase(state,hooks.r4HostContext?.(),rng,nowMs,hooks.log);
  if(cont.kind==="enlarge-self-concentration"){
    const actor=state.combatants.find(c=>c.id===req.actorId);
    const pending=actor?.pendingSpellCast;
    if(actor&&pending?.arcaneEnlargeSelf){
      enqueueNextEnlargeSelfConcentration(state,actor,nowMs,ev=>hooks.log(state,ev));
      if(actor.pendingSpellCast===pending&&!pending.pendingDamageChecks?.length&&
        state.initiative[state.turnIndex]?.id===actor.id&&state.round===pending.startedRound+1){
        actor.pendingSpellCast=undefined;
        completeArcaneEnlargeSelf(state,actor,pending,ev=>hooks.log(state,ev));
      }
    }
  }
  if (autoDefenderFollowup) {
    resolveSinglePendingRoll(state, autoDefenderFollowup, rng, "auto-ai", undefined, nowMs, hooks);
  }
}

/**
 * Resolve `resolve-roll` ou `resolve-rolls-batch` de forma idempotente (exatamente uma vez).
 * Clique manual, timeout de 10s e delegação passam por este MESMO caminho canônico.
 */
export function resolveInteractiveRollAction(
  state: CombatState,
  action: CombatAction,
  rng: Rng,
  options: {
    resolutionSource?: RollResolutionSource;
    resolvedByUserId?: string;
    nowMs?: number;
  },
  hooks: InteractiveCombatHooks,
): void {
  const ir = state.interactiveRolls;
  if (!ir?.enabled) {
    throw new Error("Rolagens interativas não estão ativas neste combate.");
  }

  const nowMs = options.nowMs ?? Date.now();
  const source: RollResolutionSource = options.resolutionSource ?? "manual";
  const reconciledBefore = reconcilePendingRollsOnState(state, nowMs, { rng, hooks });

  const ids: string[] =
    action.type === "resolve-rolls-batch"
      ? Array.from(new Set(action.rollRequestIds ?? []))
      : action.rollRequestId
        ? [action.rollRequestId]
        : [];

  if (ids.length === 0) {
    throw new Error("Identificador do pedido de rolagem não informado.");
  }

  const actorOwnerId = state.combatants.find((c) => c.id === action.actorId)?.ownerId;

  let resolvedAny = false;
  for (const rollId of ids) {
    const found = findRollRequest(ir, rollId);
    if (!found) {
      throw new Error(`Pedido de rolagem não encontrado: ${rollId}`);
    }
    if (!found.isPending) {
      // Idempotência estrita: clique duplicado ou corrida clique vs timeout não re-rola nem duplica efeito!
      continue;
    }
    const req = found.request;
    if (
      action.expectedRollVersion !== undefined &&
      req.version !== action.expectedRollVersion
    ) {
      throw new Error("Pedido de rolagem desatualizado.");
    }
    if (action.type === "resolve-roll" && req.actorId !== action.actorId) {
      throw new Error("O pedido de rolagem pertence a outro combatente.");
    }
    if (
      action.type === "resolve-rolls-batch" &&
      actorOwnerId &&
      req.authorizedOwnerUserId &&
      req.authorizedOwnerUserId !== actorOwnerId
    ) {
      throw new Error("Lote de rolagens contém personagem de outro jogador.");
    }
    if (source !== "timeout" && nowMs < req.availableAtMs) {
      throw new Error("A janela de rolagem ainda não está disponível.");
    }
    const isPastDeadline =
      !ir.timerPaused &&
      ir.timerMode === "timed-10s" &&
      req.deadlineAtMs !== null &&
      nowMs >= req.deadlineAtMs;
    const effectiveSource: RollResolutionSource = isPastDeadline ? "timeout" : source;
    if(req.continuation.kind==="enlarge-self-concentration"&&effectiveSource!=="timeout"&&
       (effectiveSource!=="manual"||req.authorizedController!=="player"||req.authorizedOwnerUserId!==options.resolvedByUserId))
      throw new Error("A concentração pertence ao jogador autorizado.");

    resolveSinglePendingRoll(
      state,
      req,
      rng,
      effectiveSource,
      effectiveSource === "timeout" ? undefined : options.resolvedByUserId,
      nowMs,
      hooks,
    );
    resolvedAny = true;
  }

  if (!resolvedAny) {
    if (reconciledBefore > 0) {
      hooks.reconcileAfterStateChange(state, rng);
      hooks.checkEnd(state);
    }
    return;
  }

  // Finaliza fase de iniciativa assim que todas as iniciativas estiverem resolvidas
  if (
    ir.phase === "initiative" &&
    !ir.pending.some((item) => item.status === "pending" && item.kind === "initiative")
  ) {
    finalizeInitiativePhase(state, rng, hooks);
  }

  hooks.reconcileAfterStateChange(state, rng);
  reconcilePendingRollsOnState(state, nowMs, { rng, hooks });
  hooks.checkEnd(state);

  if (
    state.status === "active" &&
    !hasBlockingPendingRolls(state) &&
    !state.pendingAoo &&
    !state.pendingHellfireShield
  ) {
    const resume = ir.resumeAfterPending;
    ir.resumeAfterPending = undefined;
    if (resume?.kind === "skip-inactive") {
      hooks.skipInactive(state, rng);
    } else if (resume?.kind === "advance-turn") {
      hooks.advanceTurn(state, rng, Boolean(resume.endTurnAfter));
    } else if (state.initiative.length > 0 && !canAct(hooks.currentActor(state))) {
      hooks.advanceTurn(state, rng, false);
    }
  }
}

export function listExpiredRollActions(
  state: CombatState,
  nowMs: number,
): CombatAction[] {
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return [];
  const expiredIds = findExpiredPendingRollIds(ir, nowMs);
  const actions: CombatAction[] = [];
  for (const id of expiredIds) {
    const req = ir.pending.find((item) => item.id === id);
    if (!req) continue;
    actions.push({
      type: "resolve-roll",
      actorId: req.actorId,
      rollRequestId: req.id,
    });
  }
  return actions;
}
