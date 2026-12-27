import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls/core";
import type { PendingRollRequest } from "@/lib/rules/interactive-rolls/types";
import { getSpell } from "@/lib/rules/spells/catalog";
import { combatantAcFast } from "@/lib/rules/stat-breakdowns";
import type {
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  Condition,
  SaveType,
} from "@/lib/rules/types";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import {
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  type GmPcResourcePermissions,
} from "./pc-control";
import {
  authorizePeerDelegatedRollResolution,
  filterLegalActionsForPeerDelegation,
  isPeerDelegationLeaseCurrentlyValid,
  normalizePeerResourcePermissions,
  toPublicPeerDelegationLeaseView,
  type PeerDelegationInviteRecord,
  type PeerDelegationLeaseRecord,
  type PublicPeerDelegationLeaseView,
} from "./peer-delegation";
import {
  projectEncounterRunForPlayer,
  type ProjectedPlayerEncounterResult,
} from "./projection";
import type {
  GmCampaignSettings,
  GmEncounterRunData,
  PublicEnemyVitality,
} from "./types";

// =========================================================================
// Tipos do Seletor de Ator Efetivo e Ficha de Sessão Restrita
// =========================================================================

export type ControllableActorKind = "own" | "delegated";

export interface ControllableActorOption {
  kind: ControllableActorKind;
  actorId: string;
  heroName: string;
  /** Rótulo exibido no seletor: ex. "Meu personagem · Ramza" ou "Delegado · Summit". */
  label: string;
  ownerUserId: string;
  ownerAlias: string;
  /** Verdadeiro quando é o próprio herói do jogador mas atualmente está delegado a outro colega. */
  isDelegatedAway: boolean;
  delegatedAwayToAlias: string | null;
  /** Lease pública ativa quando `kind === "delegated"`. */
  lease: PublicPeerDelegationLeaseView | null;
  /** Recursos efetivos permitidos ao agir com este ator. */
  allowedResources: GmPcResourcePermissions;
  /** Indica se é a vez deste ator na ordem de iniciativa canônica. */
  isCurrentTurn: boolean;
  /** Indica se há reação pendente (AoO ou Escudo Infernal) para este ator. */
  hasPendingReaction: boolean;
  /** Indica se há rolagem interativa pendente autorizada para este ator. */
  hasPendingRoll: boolean;
  /** Indica se o jogador atual pode enviar ações/reações/rolagens para este ator agora. */
  canActNow: boolean;
}

export interface OtherActorUrgencyNotice {
  actorId: string;
  actorName: string;
  kind: ControllableActorKind;
  reason: "turn" | "aoo" | "pending_roll";
  /** Texto canônico do destaque: ex. "Ir para o turno de Summit". */
  label: string;
}

export interface ControllableActorsResolution {
  ownHeroId: string | null;
  /** Lista ordenada de atores selecionáveis (próprio herói primeiro, depois delegados ativos). */
  options: ControllableActorOption[];
  /** Mostrar o seletor apenas quando o colega tiver >= 1 delegação aceita e válida. */
  shouldShowSelector: boolean;
  /** Ator efetivamente selecionado (mantém escolha manual; volta ao próprio se a delegação terminar). */
  selectedActorId: string | null;
  selectedOption: ControllableActorOption | null;
  /** Verdadeiro se a seleção anterior caiu em fallback (ex.: delegação encerrada/expirada). */
  fellBackToOwnHero: boolean;
  /** Destaque para outro ator controlável com turno/reação/rolagem pendente (sem troca forçada). */
  otherActorUrgency: OtherActorUrgencyNotice | null;
}

export interface DelegatedActorSpellSlotSummary {
  level: number;
  remaining: number;
  max: number;
}

export interface DelegatedActorReadySpellSummary {
  id: string;
  name: string;
  level: number;
  count: number;
}

export interface DelegatedActorConsumableSummary {
  id: string;
  label: string;
  charges: number;
}

export interface DelegatedActorDailyUseSummary {
  id: string;
  label: string;
  remaining: number;
  max?: number;
}

/**
 * Projeção restrita da ficha de sessão necessária apenas para jogar em combate.
 * Nunca expõe notas privadas, edição de ficha, loja, transferências nem preferências do dono.
 */
export interface DelegatedActorSheetView {
  actorId: string;
  heroName: string;
  kind: ControllableActorKind;
  ownerAlias: string;
  level: number;
  hp: number;
  maxHp: number;
  tempHp: number;
  nonlethalDamage: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  speed: number;
  initiativeBonus: number;
  saves: Record<SaveType, number>;
  conditions: Condition[];
  attacks: Array<{
    name: string;
    attackBonus: number;
    damage: string;
    rangeFeet?: number;
  }>;
  spellSlots: DelegatedActorSpellSlotSummary[];
  readySpells: DelegatedActorReadySpellSummary[];
  consumables: DelegatedActorConsumableSummary[];
  dailyUses: DelegatedActorDailyUseSummary[];
  allowedResources: GmPcResourcePermissions;
  /** Permissões explicitamente travadas em false para atores delegados. */
  capabilities: {
    canEditSheet: boolean;
    canAccessShop: boolean;
    canTransferItems: boolean;
    canViewPrivateNotes: boolean;
  };
}

export interface ProjectedPeerActorEncounterView {
  selectedActorId: string | null;
  selectedOption: ControllableActorOption | null;
  shouldShowSelector: boolean;
  fellBackToOwnHero: boolean;
  options: ControllableActorOption[];
  otherActorUrgency: OtherActorUrgencyNotice | null;
  /** Ficha restrita do ator selecionado. */
  actorSheet: DelegatedActorSheetView | null;
  /** Combate projetado estritamente sob a percepção do ator selecionado. */
  combat: CombatState | null;
  enemyVitality: Record<string, PublicEnemyVitality>;
  vision?: ViewerVisionProjection;
  currentActorHidden?: boolean;
  /** Ações legais filtradas estritamente para o ator selecionado e permissões da delegação. */
  legalActions: CombatAction[];
  /** Conjunto estrito de IDs de alvos legais para o ator selecionado (nunca fundido entre atores). */
  legalTargetIds: string[];
  /** Pedidos de rolagem pendentes que pertencem e estão autorizados ao ator selecionado. */
  pendingRollsForSelectedActor: PendingRollRequest[];
  /** Ordem de iniciativa canônica preservada integralmente. */
  initiativeOrder: Array<{ id: string; total: number; dex: number }>;
  /** Identificadores de unidades ocultas da percepção deste ator (útil para auditoria/testes). */
  hiddenIds: ReadonlySet<string>;
}

// =========================================================================
// Resolução de Atores Controláveis e Destaque de Turno/Reação
// =========================================================================

export interface ResolveControllableActorsInput {
  viewerUserId: string;
  viewerAlias: string;
  ownHero: { heroId: string; heroName: string } | null;
  activePeerLeases: readonly PeerDelegationLeaseRecord[];
  nowMs: number;
  encounterRunId: string | null;
  combat: CombatState | null;
  paused: boolean;
  featureEnabled: boolean;
  /** Escolha manual atual do usuário (preservada enquanto válida). */
  preferredSelectedActorId?: string | null;
  /** Combatentes sob outro tipo de controle temporário ativo (ex.: Mestre/IA por ausência). */
  otherControlledCombatantIds?: ReadonlySet<string>;
}

function getPendingRollsForActor(
  combat: CombatState | null,
  actorId: string,
): PendingRollRequest[] {
  const ir = combat?.interactiveRolls;
  if (!ir?.enabled || ir.pending.length === 0) return [];
  return ir.pending.filter(
    (req) => req.status === "pending" && req.actorId === actorId,
  );
}

export function resolveControllableActorsForPlayer(
  input: ResolveControllableActorsInput,
): ControllableActorsResolution {
  const {
    viewerUserId,
    viewerAlias,
    ownHero,
    activePeerLeases,
    nowMs,
    encounterRunId,
    combat,
    paused,
    featureEnabled,
    preferredSelectedActorId,
    otherControlledCombatantIds,
  } = input;

  const validLeases = featureEnabled
    ? activePeerLeases.filter((lease) =>
        isPeerDelegationLeaseCurrentlyValid(lease, nowMs, encounterRunId),
      )
    : [];

  const myOwnDelegatedAwayLease = ownHero
    ? validLeases.find(
        (l) =>
          l.ownerUserId === viewerUserId &&
          l.combatantId === ownHero.heroId &&
          l.recipientUserId !== viewerUserId,
      ) ?? null
    : null;

  const myReceivedLeases = validLeases.filter(
    (l) =>
      l.recipientUserId === viewerUserId &&
      l.ownerUserId !== viewerUserId &&
      !otherControlledCombatantIds?.has(l.combatantId),
  );

  const blockingRolls = combat ? hasBlockingPendingRolls(combat) : false;
  const activeTurnActor =
    combat && combat.status === "active" && combat.initiative.length > 0
      ? currentActor(combat)
      : null;
  const pendingAooReactorId = combat?.pendingAoo?.reactorId ?? null;
  const pendingShieldDefenderId = combat?.pendingHellfireShield?.defenderId ?? null;

  const options: ControllableActorOption[] = [];

  // 1) Próprio personagem do jogador
  if (ownHero) {
    const isDelegatedAway = Boolean(myOwnDelegatedAwayLease);
    const hasOtherCtrl = Boolean(otherControlledCombatantIds?.has(ownHero.heroId));
    const isCurrentTurn = Boolean(
      combat &&
        combat.status === "active" &&
        !paused &&
        !blockingRolls &&
        !pendingAooReactorId &&
        !pendingShieldDefenderId &&
        activeTurnActor?.id === ownHero.heroId,
    );
    const hasPendingReaction = Boolean(
      combat &&
        combat.status === "active" &&
        !paused &&
        (pendingAooReactorId === ownHero.heroId ||
          pendingShieldDefenderId === ownHero.heroId),
    );
    const ownPendingRolls = getPendingRollsForActor(combat, ownHero.heroId).filter(
      (req) =>
        !paused &&
        authorizePeerDelegatedRollResolution({
          featureEnabled,
          request: req,
          actorCombatant:
            combat?.combatants.find((c) => c.id === ownHero.heroId) ?? null,
          requesterRole: "player",
          requesterUserId: viewerUserId,
          nowMs,
          encounterRunId: encounterRunId ?? "",
          activePeerLease: myOwnDelegatedAwayLease,
          hasOtherActiveTemporaryController: hasOtherCtrl,
        }).ok,
    );
    const hasPendingRoll = ownPendingRolls.length > 0;
    const canActNow =
      !isDelegatedAway &&
      !hasOtherCtrl &&
      (isCurrentTurn || hasPendingReaction || hasPendingRoll);

    options.push({
      kind: "own",
      actorId: ownHero.heroId,
      heroName: ownHero.heroName,
      label: `Meu personagem · ${ownHero.heroName}`,
      ownerUserId: viewerUserId,
      ownerAlias: viewerAlias,
      isDelegatedAway,
      delegatedAwayToAlias: myOwnDelegatedAwayLease?.recipientAlias ?? null,
      lease: null,
      allowedResources: {
        allowConsumables: true,
        allowSpellSlots: true,
        allowDailyAbilities: true,
        allowArtifactPowers: true,
      },
      isCurrentTurn,
      hasPendingReaction,
      hasPendingRoll,
      canActNow,
    });
  }

  // 2) Personagens delegados aceitos e válidos
  for (const lease of myReceivedLeases) {
    const isCurrentTurn = Boolean(
      combat &&
        combat.status === "active" &&
        !paused &&
        !blockingRolls &&
        !pendingAooReactorId &&
        !pendingShieldDefenderId &&
        activeTurnActor?.id === lease.combatantId,
    );
    const hasPendingReaction = Boolean(
      combat &&
        combat.status === "active" &&
        !paused &&
        (pendingAooReactorId === lease.combatantId ||
          pendingShieldDefenderId === lease.combatantId),
    );
    const delegatedPendingRolls = getPendingRollsForActor(
      combat,
      lease.combatantId,
    ).filter(
      (req) =>
        !paused &&
        authorizePeerDelegatedRollResolution({
          featureEnabled,
          request: req,
          actorCombatant:
            combat?.combatants.find((c) => c.id === lease.combatantId) ?? null,
          requesterRole: "player",
          requesterUserId: viewerUserId,
          nowMs,
          encounterRunId: encounterRunId ?? "",
          activePeerLease: lease,
          hasOtherActiveTemporaryController: false,
        }).ok,
    );
    const hasPendingRoll = delegatedPendingRolls.length > 0;

    options.push({
      kind: "delegated",
      actorId: lease.combatantId,
      heroName: lease.heroName,
      label: `Delegado · ${lease.heroName}`,
      ownerUserId: lease.ownerUserId,
      ownerAlias: lease.ownerAlias,
      isDelegatedAway: false,
      delegatedAwayToAlias: null,
      lease: toPublicPeerDelegationLeaseView(lease),
      allowedResources: normalizePeerResourcePermissions(lease.allowedResources),
      isCurrentTurn,
      hasPendingReaction,
      hasPendingRoll,
      canActNow: isCurrentTurn || hasPendingReaction || hasPendingRoll,
    });
  }

  const shouldShowSelector = myReceivedLeases.length > 0;
  const ownHeroId = ownHero?.heroId ?? null;

  // Escolha manual preservada; fallback ao personagem próprio se a seleção anterior deixou de ser válida
  const validIds = new Set(options.map((o) => o.actorId));
  let selectedActorId: string | null = null;
  let fellBackToOwnHero = false;

  if (preferredSelectedActorId && validIds.has(preferredSelectedActorId)) {
    selectedActorId = preferredSelectedActorId;
  } else {
    selectedActorId = ownHeroId ?? options[0]?.actorId ?? null;
    if (
      preferredSelectedActorId &&
      preferredSelectedActorId !== selectedActorId &&
      selectedActorId !== null &&
      selectedActorId === ownHeroId
    ) {
      fellBackToOwnHero = true;
    }
  }

  const selectedOption =
    options.find((o) => o.actorId === selectedActorId) ?? null;

  // Destaque "Ir para o turno de [personagem]" sem jamais forçar troca automática
  let otherActorUrgency: OtherActorUrgencyNotice | null = null;
  if (shouldShowSelector && selectedActorId) {
    const others = options.filter(
      (o) => o.actorId !== selectedActorId && o.canActNow,
    );
    const reactionActor = others.find((o) => o.hasPendingReaction);
    const rollActor = others.find((o) => o.hasPendingRoll);
    const turnActor = others.find((o) => o.isCurrentTurn);

    if (reactionActor) {
      otherActorUrgency = {
        actorId: reactionActor.actorId,
        actorName: reactionActor.heroName,
        kind: reactionActor.kind,
        reason: "aoo",
        label: `Ir para a reação de ${reactionActor.heroName}`,
      };
    } else if (rollActor) {
      otherActorUrgency = {
        actorId: rollActor.actorId,
        actorName: rollActor.heroName,
        kind: rollActor.kind,
        reason: "pending_roll",
        label: `Ir para a rolagem de ${rollActor.heroName}`,
      };
    } else if (turnActor) {
      otherActorUrgency = {
        actorId: turnActor.actorId,
        actorName: turnActor.heroName,
        kind: turnActor.kind,
        reason: "turn",
        label: `Ir para o turno de ${turnActor.heroName}`,
      };
    }
  }

  return {
    ownHeroId,
    options,
    shouldShowSelector,
    selectedActorId,
    selectedOption,
    fellBackToOwnHero,
    otherActorUrgency,
  };
}

// =========================================================================
// Ficha de Sessão Restrita do Ator Selecionado
// =========================================================================

export function buildDelegatedActorSheetView(params: {
  combatant: Combatant;
  combat: CombatState;
  option: ControllableActorOption;
}): DelegatedActorSheetView {
  const { combatant, combat, option } = params;
  const isDelegated = option.kind === "delegated";

  // Contagem de magias preparadas/prontas agrupadas por id
  const readyById = new Map<string, DelegatedActorReadySpellSummary>();
  for (const sp of combatant.spells ?? []) {
    if (sp.remaining <= 0) continue;
    let spellName = sp.id;
    let spellLevel = 0;
    try {
      const def = getSpell(sp.id);
      spellName = def.name;
      spellLevel = def.level;
    } catch {
      // Mantém id bruto se magia não constar no catálogo canônico
    }
    const prev = readyById.get(sp.id);
    if (prev) {
      prev.count += sp.remaining;
    } else {
      readyById.set(sp.id, {
        id: sp.id,
        name: spellName,
        level: spellLevel,
        count: sp.remaining,
      });
    }
  }

  // Slots de magia ordenados por nível
  const slotMap = new Map<number, DelegatedActorSpellSlotSummary>();
  for (const slot of combatant.spellSlots ?? []) {
    const prev = slotMap.get(slot.level);
    if (prev) {
      prev.remaining += slot.remaining;
      prev.max += slot.max;
    } else {
      slotMap.set(slot.level, {
        level: slot.level,
        remaining: slot.remaining,
        max: slot.max,
      });
    }
  }
  const spellSlots = Array.from(slotMap.values()).sort((a, b) => a.level - b.level);

  // Consumíveis disponíveis
  const consumables: DelegatedActorConsumableSummary[] = [];
  if (combatant.consumableInstances && combatant.consumableInstances.length > 0) {
    for (const ci of combatant.consumableInstances) {
      if (ci.charges <= 0) continue;
      consumables.push({
        id: ci.instanceId ?? ci.itemId,
        label: ci.itemId,
        charges: ci.charges,
      });
    }
  } else if (combatant.consumables && combatant.consumables.length > 0) {
    const usedCounts = new Map<string, number>();
    for (const u of combatant.usedItems ?? []) {
      usedCounts.set(u, (usedCounts.get(u) ?? 0) + 1);
    }
    const availableCounts = new Map<string, number>();
    for (const itemId of combatant.consumables) {
      const used = usedCounts.get(itemId) ?? 0;
      if (used > 0) {
        usedCounts.set(itemId, used - 1);
        continue;
      }
      availableCounts.set(itemId, (availableCounts.get(itemId) ?? 0) + 1);
    }
    for (const [itemId, charges] of availableCounts.entries()) {
      consumables.push({ id: itemId, label: itemId, charges });
    }
  }

  // Usos diários de classe
  const dailyUses: DelegatedActorDailyUseSummary[] = [];
  if (combatant.rageRemaining > 0) {
    dailyUses.push({
      id: "rage",
      label: "Fúria",
      remaining: combatant.rageRemaining,
    });
  }
  if ((combatant.turnUndeadRemaining ?? 0) > 0) {
    dailyUses.push({
      id: "turn-undead",
      label: "Expulsar Mortos-Vivos",
      remaining: combatant.turnUndeadRemaining ?? 0,
      ...(combatant.turnUndeadMax !== undefined
        ? { max: combatant.turnUndeadMax }
        : {}),
    });
  }
  if ((combatant.wildShapeUsesRemaining ?? 0) > 0) {
    dailyUses.push({
      id: "wild-shape",
      label: "Forma Selvagem",
      remaining: combatant.wildShapeUsesRemaining ?? 0,
      ...(combatant.wildShapeUsesMax !== undefined
        ? { max: combatant.wildShapeUsesMax }
        : {}),
    });
  }
  if ((combatant.divineWholenessRemaining ?? 0) > 0) {
    dailyUses.push({
      id: "divine-wholeness",
      label: "Plenitude Divina",
      remaining: combatant.divineWholenessRemaining ?? 0,
      ...(combatant.divineWholenessMax !== undefined
        ? { max: combatant.divineWholenessMax }
        : {}),
    });
  }

  return {
    actorId: combatant.id,
    heroName: combatant.name,
    kind: option.kind,
    ownerAlias: option.ownerAlias,
    level: combatant.level,
    hp: combatant.hp,
    maxHp: combatant.maxHp,
    tempHp: combatant.tempHp ?? 0,
    nonlethalDamage: combatant.nonlethalDamage ?? 0,
    ac: combatantAcFast(combatant, null, "normal", 0, { state: combat }),
    touchAc: combatantAcFast(combatant, null, "touch", 0, { state: combat }),
    flatFootedAc: combatantAcFast(combatant, null, "flat", 0, { state: combat }),
    speed: combatant.speed,
    initiativeBonus: combatant.initiativeBonus,
    saves: {
      fort: combatant.saves.fort,
      ref: combatant.saves.ref,
      will: combatant.saves.will,
    },
    conditions: [...combatant.conditions],
    attacks: (combatant.attacks ?? []).map((atk) => ({
      name: atk.name,
      attackBonus: atk.attackBonus,
      damage: atk.damage,
      ...(atk.rangeIncrement ? { rangeFeet: atk.rangeIncrement } : {}),
    })),
    spellSlots,
    readySpells: Array.from(readyById.values()).sort((a, b) => a.level - b.level),
    consumables,
    dailyUses,
    allowedResources: isDelegated
      ? normalizePeerResourcePermissions(option.allowedResources)
      : {
          allowConsumables: true,
          allowSpellSlots: true,
          allowDailyAbilities: true,
          allowArtifactPowers: true,
        },
    capabilities: {
      canEditSheet: false,
      canAccessShop: !isDelegated,
      canTransferItems: !isDelegated,
      canViewPrivateNotes: !isDelegated,
    },
  };
}

// =========================================================================
// Projeção Isolada de Encontro para o Ator Selecionado
// =========================================================================

export interface ProjectEncounterForSelectedActorInput {
  runId: string;
  run: GmEncounterRunData;
  viewerUserId: string;
  viewerAlias: string;
  ownHero: { heroId: string; heroName: string } | null;
  partyBuilds: readonly CharacterBuild[];
  settings: GmCampaignSettings;
  paused: boolean;
  nowMs: number;
  featureEnabled: boolean;
  activePeerLeases: readonly PeerDelegationLeaseRecord[];
  preferredSelectedActorId?: string | null;
  otherControlledCombatantIds?: ReadonlySet<string>;
  /**
   * Quando true (padrão), isola a visão de Fog of War estritamente ao ator selecionado
   * sempre que o colega estiver com um personagem delegado ativo, evitando vazamento
   * da percepção do personagem próprio ou do Mestre.
   */
  strictActorPerception?: boolean;
}

export function projectEncounterForSelectedActor(
  input: ProjectEncounterForSelectedActorInput,
): ProjectedPeerActorEncounterView {
  const {
    runId,
    run,
    viewerUserId,
    viewerAlias,
    ownHero,
    partyBuilds,
    settings,
    paused,
    nowMs,
    featureEnabled,
    activePeerLeases,
    preferredSelectedActorId,
    otherControlledCombatantIds,
    strictActorPerception = true,
  } = input;

  const resolution = resolveControllableActorsForPlayer({
    viewerUserId,
    viewerAlias,
    ownHero,
    activePeerLeases,
    nowMs,
    encounterRunId: runId,
    combat: run.combat,
    paused,
    featureEnabled,
    preferredSelectedActorId,
    otherControlledCombatantIds,
  });

  const initiativeOrder = run.combat.initiative.map((entry) => ({
    id: entry.id,
    total: entry.total,
    dex: entry.dex,
  }));

  const selectedId = resolution.selectedActorId;
  const selectedOpt = resolution.selectedOption;

  if (!selectedId || !selectedOpt) {
    return {
      selectedActorId: null,
      selectedOption: null,
      shouldShowSelector: resolution.shouldShowSelector,
      fellBackToOwnHero: resolution.fellBackToOwnHero,
      options: resolution.options,
      otherActorUrgency: resolution.otherActorUrgency,
      actorSheet: null,
      combat: null,
      enemyVitality: {},
      legalActions: [],
      legalTargetIds: [],
      pendingRollsForSelectedActor: [],
      initiativeOrder,
      hiddenIds: new Set(),
    };
  }

  const activeLeaseForSelected =
    selectedOpt.kind === "delegated"
      ? activePeerLeases.find(
          (l) =>
            l.id === selectedOpt.lease?.id &&
            isPeerDelegationLeaseCurrentlyValid(l, nowMs, runId),
        ) ?? null
      : null;

  // Para delegação com Fog ativo, força percepção estritamente individual do ator efetivo
  const runForProjection: GmEncounterRunData =
    strictActorPerception &&
    run.vision?.enabled &&
    run.vision.mode !== "off" &&
    (selectedOpt.kind === "delegated" || resolution.shouldShowSelector)
      ? {
          ...run,
          vision: {
            ...run.vision,
            mode: "individual",
          },
        }
      : run;

  const canControlSelected =
    selectedOpt.kind === "own"
      ? !selectedOpt.isDelegatedAway &&
        !otherControlledCombatantIds?.has(selectedId)
      : Boolean(activeLeaseForSelected);

  // Projeção estritamente para [selectedId]: nunca mescla visão ou alvos entre atores!
  const projected: ProjectedPlayerEncounterResult = projectEncounterRunForPlayer({
    runId,
    run: runForProjection,
    viewerUserId,
    viewerHeroIds: [selectedId],
    partyBuilds,
    settings,
    paused,
    yourHeroId: selectedId,
    controllableActorIds: canControlSelected ? new Set([selectedId]) : new Set(),
  });

  let legalActions = projected.encounter.legalActions.filter(
    (action) => action.actorId === selectedId,
  );

  // Trata Escudo Infernal pendente para ator delegado (exige allowDailyAbilities para ativar; recusar sempre seguro)
  if (
    canControlSelected &&
    selectedOpt.kind === "delegated" &&
    activeLeaseForSelected &&
    !paused &&
    run.combat.status === "active" &&
    !hasBlockingPendingRolls(run.combat) &&
    run.combat.pendingHellfireShield?.defenderId === selectedId
  ) {
    const rawShieldActions = getLegalActions(run.combat, selectedId);
    legalActions = rawShieldActions;
  }

  // Aplica o filtro de recursos/ações da delegação (bloqueia slots/consumíveis/diários/artefatos não autorizados e swap-weapon)
  if (selectedOpt.kind === "delegated") {
    const selectedCombatant = run.combat.combatants.find((c) => c.id === selectedId);
    if (selectedCombatant && activeLeaseForSelected) {
      legalActions = filterLegalActionsForPeerDelegation(
        legalActions,
        selectedCombatant,
        activeLeaseForSelected,
      );
    } else {
      legalActions = [];
    }
  }

  // Lista estrita de alvos legais (nunca fundida com o outro personagem)
  const legalTargetIds = Array.from(
    new Set(
      legalActions
        .flatMap((a) => [
          ...(a.targetId ? [a.targetId] : []),
          ...(a.targetIds ?? []),
        ])
        .filter((id) => !projected.hiddenIds.has(id)),
    ),
  );

  // Rolagens pendentes exclusivamente do ator selecionado e autorizadas ao viewer
  const pendingRollsForSelectedActor = getPendingRollsForActor(
    projected.encounter.combat,
    selectedId,
  ).filter((req) => {
    if (paused) return false;
    const combatant = run.combat.combatants.find((c) => c.id === selectedId) ?? null;
    const ownerActivePeerLease =
      selectedOpt.kind === "own"
        ? activePeerLeases.find(
            (l) =>
              l.combatantId === selectedId &&
              isPeerDelegationLeaseCurrentlyValid(l, nowMs, runId),
          ) ?? null
        : activeLeaseForSelected;
    return authorizePeerDelegatedRollResolution({
      featureEnabled,
      request: req,
      actorCombatant: combatant,
      requesterRole: "player",
      requesterUserId: viewerUserId,
      nowMs,
      encounterRunId: runId,
      activePeerLease: ownerActivePeerLease,
      hasOtherActiveTemporaryController: Boolean(
        otherControlledCombatantIds?.has(selectedId),
      ),
    }).ok;
  });

  const projectedCombatant =
    projected.encounter.combat.combatants.find((c) => c.id === selectedId) ?? null;

  const actorSheet = projectedCombatant
    ? buildDelegatedActorSheetView({
        combatant: projectedCombatant,
        combat: projected.encounter.combat,
        option: selectedOpt,
      })
    : null;

  return {
    selectedActorId: selectedId,
    selectedOption: selectedOpt,
    shouldShowSelector: resolution.shouldShowSelector,
    fellBackToOwnHero: resolution.fellBackToOwnHero,
    options: resolution.options,
    otherActorUrgency: resolution.otherActorUrgency,
    actorSheet,
    combat: projected.encounter.combat,
    enemyVitality: projected.encounter.enemyVitality,
    ...(projected.encounter.vision ? { vision: projected.encounter.vision } : {}),
    ...(projected.encounter.currentActorHidden !== undefined
      ? { currentActorHidden: projected.encounter.currentActorHidden }
      : {}),
    legalActions,
    legalTargetIds,
    pendingRollsForSelectedActor,
    initiativeOrder,
    hiddenIds: projected.hiddenIds,
  };
}

// =========================================================================
// Fingerprint SSE opaco (sincronização entre abas, dono, colega e recarga)
// =========================================================================

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    ((h1 >>> 0).toString(16).padStart(8, "0")) +
    ((h2 >>> 0).toString(16).padStart(8, "0"))
  ).slice(0, 12);
}

/**
 * Gera um fingerprint leve e opaco (sem PII ou segredos) para invalidação via SSE.
 * Muda imediatamente em oferta, aceite, recusa, devolução, revogação, retomada ou expiração.
 */
export function computePeerDelegationSseFingerprint(params: {
  viewerUserId: string;
  viewerRole: "gm" | "player";
  invites: readonly PeerDelegationInviteRecord[];
  leases: readonly PeerDelegationLeaseRecord[];
  nowMs: number;
}): string {
  const relevantInvites = params.invites
    .filter((inv) => {
      const visible =
        params.viewerRole === "gm" ||
        inv.ownerUserId === params.viewerUserId ||
        inv.recipientUserId === params.viewerUserId;
      if (!visible) return false;
      return inv.status === "pending" && inv.expiresAtMs > params.nowMs;
    })
    .map((inv) => `${inv.id}:${inv.status}:${inv.revision}`)
    .sort();

  const activeLeases = params.leases
    .filter((l) => l.status === "active" && l.expiresAtMs > params.nowMs)
    .map((l) => `${l.id}:${l.status}:${l.revision}`)
    .sort();

  const digest = fnv1aHex(JSON.stringify({ i: relevantInvites, l: activeLeases }));

  return `${relevantInvites.length}:${activeLeases.length}:${digest}`;
}

export const PEER_DELEGATION_EMPTY_RESOURCES: GmPcResourcePermissions = {
  ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
};
