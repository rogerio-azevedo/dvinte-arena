/** Isolated multiplayer PvE only. The Arena row is the authoritative journal;
 * its combat and version CAS commit the exact spent intervals together.
 * New isolated sessions get a virtual day; advances never create another one. */
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import type { RoundItemCombatContext } from "@/lib/rules/equipment-property-runtime/major-cloak-runtime";
import { stopRoundItem, type RoundItemLedger } from "@/lib/rules/equipment-property-runtime/round-items";
import { getCombatantEquipmentProfile } from "@/lib/rules/wild-shape-equipment";

const dayId = "sandbox-day-1";
const encounter = (id: string, stage: number) => `${id}:stage:${stage}`;

export function createSandboxMajorCloakContext(arenaId: string, builds: readonly CharacterBuild[]): RoundItemCombatContext | undefined {
  if (!arenaId || !builds.length || !builds.every(b => isSandboxInstanceId(b.id) && b.ownerId)) return;
  const ids = builds.flatMap(build => {
    if (build.gear?.shoulders !== "cloak-of-displacement-major") return [];
    const equipped = (build.inventoryInstances ?? []).filter(i =>
      i.boundSlot === "shoulders" && i.itemId === "cloak-of-displacement-major" && i.quantity === 1);
    return equipped.length === 1 && equipped[0]?.instanceId ? [equipped[0].instanceId] : [];
  });
  // A shared or duplicated physical identifier cannot manufacture a second budget.
  const uniqueIds = ids.filter(id => ids.filter(candidate => candidate === id).length === 1 &&
    builds.flatMap(b => b.inventoryInstances ?? []).filter(i => i.instanceId === id).length === 1);
  if (!uniqueIds.length) return;
  const ledgers = Object.fromEntries(uniqueIds.map(instanceId => [instanceId, {
    instanceId, itemId: "cloak-of-displacement-major", contextId: arenaId, dayId,
    chargedRoundIds: [], active: false, activeWearerId: null,
  } satisfies RoundItemLedger]));
  return { contextId: arenaId, dayId, encounterId: encounter(arenaId, 1), ledgers };
}

function matchesStage(context: RoundItemCombatContext, arenaId: string, stage: number): boolean {
  return context.contextId === arenaId && context.dayId === dayId && context.encounterId === encounter(arenaId, stage);
}

/** No initialisation on a continuing run. A malformed legacy receipt fails closed. */
export function advanceSandboxMajorCloakContext(previous: RoundItemCombatContext | undefined,
  arenaId: string, stage: number): RoundItemCombatContext | undefined {
  if (!previous) return;
  if (!Number.isSafeInteger(stage) || stage < 2 || !matchesStage(previous, arenaId, stage - 1))
    throw new Error("Reserva diária do manto não corresponde à etapa anterior.");
  const ledgers: Record<string, RoundItemLedger> = {};
  for (const [id, ledger] of Object.entries(previous.ledgers)) {
    if (id !== ledger.instanceId || ledger.contextId !== arenaId || ledger.dayId !== dayId ||
      ledger.itemId !== "cloak-of-displacement-major")
      throw new Error("Recibo do manto inválido.");
    const stopped = stopRoundItem(ledger, "authorized-command");
    if (!stopped) throw new Error("Recibo do manto inválido.");
    ledgers[id] = stopped;
  }
  return { ...previous, encounterId: encounter(arenaId, stage), ledgers };
}

/** Check this before actionId dedupe and dispatch. Stage resets the action log,
 * so a late request from a prior encounter cannot use the next stage's turn. */
export function validSandboxMajorCloakEncounter(input: {
  action: CombatAction; combat: CombatState; arenaId: string; stage: number; sandbox: boolean; multiplayer: boolean;
}): boolean {
  if (input.action.type !== "major-cloak-command") return true;
  const { combat, action } = input;
  const allowedFields = new Set(["type", "actorId", "actionId", "itemId", "armed", "roundItemEncounterId"]);
  if (Object.keys(action).some(key => !allowedFields.has(key))) return false;
  const context = combat.roundItemContext;
  return Boolean(input.sandbox && input.multiplayer && context &&
    matchesStage(context, input.arenaId, input.stage) &&
    action.roundItemEncounterId === context.encounterId &&
    typeof action.itemId === "string" && typeof action.armed === "boolean" &&
    typeof action.actionId === "string" && action.actionId.length > 0);
}

/** The exact receipt is private to the current wearer, including its IDs and
 * count. Client-side legal actions use only this filtered owner projection. */
export function projectSandboxMajorCloakContext(combat: CombatState, viewerId: string | null): RoundItemCombatContext | undefined {
  const context = combat.roundItemContext;
  if (!context || !viewerId) return;
  const owners = new Set((combat.combatants ?? []).filter(c => c.ownerId === viewerId)
    .flatMap(c => (getCombatantEquipmentProfile(c)?.items ?? [])
      .filter(i => i.slot === "shoulders" && i.roundItemEvidence === "cloak-of-displacement-major")
      .map(i => i.instanceId).filter(Boolean)));
  const ledgers = Object.fromEntries(Object.entries(context.ledgers).filter(([id]) => owners.has(id)));
  if (!Object.keys(ledgers).length) return;
  return { ...context, ledgers: structuredClone(ledgers) };
}
