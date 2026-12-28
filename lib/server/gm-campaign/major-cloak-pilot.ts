/** Private, explicit Mesa pilot, OFF by default. Finished run receipts are
 * durable campaign history; a later encounter never manufactures a new day.
 * No day rollover until a campaign-wide authoritative calendar exists. */
import type { CombatAction, CombatState } from "@/lib/rules/types";
import { getCombatantEquipmentProfile } from "@/lib/rules/wild-shape-equipment";
import { stopRoundItem, type RoundItemLedger } from "@/lib/rules/equipment-property-runtime/round-items";
import type { RoundItemCombatContext } from "@/lib/rules/equipment-property-runtime/major-cloak-runtime";

const pilotDay = "mesa-pilot-no-rollover-v1";
const contextId = (campaignId: string) => `mesa:${campaignId}`;
export function isMesaMajorCloakPilotEnabled(): boolean {
  return ["true", "1", "on"].includes(process.env.GM_MAJOR_CLOAK_PILOT_ENABLED?.trim().toLowerCase() ?? "");
}
type HistoricalRun = {id: string; status: "active" | "paused" | "finished"; data: {combat: CombatState}};
export function createMesaMajorCloakContext(input: {
  campaignId: string; runId: string; combat: CombatState; priorRuns: readonly HistoricalRun[];
}): RoundItemCombatContext | undefined {
  const { campaignId, runId, combat, priorRuns } = input;
  if (!campaignId || !runId) return;
  const context = contextId(campaignId);
  const history = new Map<string, RoundItemLedger>();
  for (const run of priorRuns) {
    const prior = run.data.combat.roundItemContext;
    if (!prior) continue;
    if (run.status !== "finished") throw new Error("Outro encontro do piloto do manto ainda está ativo; encerre-o antes.");
    if (prior.contextId !== context || prior.dayId !== pilotDay || prior.encounterId !== run.id)
      throw new Error("Identidade histórica do manto inválida.");
    for (const [id, ledger] of Object.entries(prior.ledgers)) {
      if (id !== ledger.instanceId || ledger.contextId !== context || ledger.dayId !== pilotDay ||
        ledger.itemId !== "cloak-of-displacement-major") throw new Error("Recibo histórico inválido.");
      const stopped = stopRoundItem(ledger, "authorized-command");
      if (!stopped) throw new Error("Recibo histórico inválido.");
      const existing = history.get(id);
      if (!existing) { history.set(id, stopped); continue; }
      // A valid lineage is monotonic. Reject forks/rewinds instead of choosing
      // a reset or silently charging twice.
      const a = existing.chargedRoundIds, b = stopped.chargedRoundIds;
      const short = a.length <= b.length ? a : b, long = a.length <= b.length ? b : a;
      if (!short.every((r, i) => long[i] === r)) throw new Error("Histórico divergente de uso do manto.");
      if (b.length > a.length) history.set(id, stopped);
    }
  }
  const profiles = combat.combatants.flatMap(c=> (getCombatantEquipmentProfile(c)?.items ?? []).map(item=>({actor:c,item})));
  const owned = profiles.filter(({actor,item}) => actor.team === "party" && actor.ownerId && !actor.companionMeta &&
    item.slot === "shoulders" && item.itemId === "cloak-of-displacement-major" &&
    item.roundItemEvidence === "cloak-of-displacement-major" && item.instanceId &&
    profiles.filter(p=>p.item.instanceId===item.instanceId).length===1);
  const ledgers = Object.fromEntries(owned.map(({item}) => {
    const instanceId = item.instanceId!;
    return [instanceId, history.get(instanceId) ?? {
      instanceId, contextId: context, dayId: pilotDay, itemId: "cloak-of-displacement-major",
      chargedRoundIds: [], active: false, activeWearerId: null,
    } satisfies RoundItemLedger];
  }));
  if (!Object.keys(ledgers).length) return;
  return {contextId:context, dayId:pilotDay, encounterId:runId, ledgers};
}

export function verifyMesaMajorCloakCommand(input: {
  combat: CombatState; campaignId: string; runId: string; action: CombatAction;
  requesterId: string; requesterIsGm: boolean;
}): {actorId:string;encounterId:string} | null {
  const { combat, campaignId, runId, action, requesterId, requesterIsGm }=input;
  const context = combat.roundItemContext;
  const actor = combat.combatants.find(c=>c.id===action.actorId);
  const allowedFields = new Set(["type","actorId","actionId","itemId","armed","roundItemEncounterId"]);
  if (!isMesaMajorCloakPilotEnabled() || !context || context.contextId!==contextId(campaignId) ||
    context.dayId!==pilotDay || context.encounterId!==runId || action.roundItemEncounterId!==runId ||
    action.type!=="major-cloak-command" || typeof action.itemId!=="string" || typeof action.armed!=="boolean" ||
    Object.keys(action).some(key=>!allowedFields.has(key)) ||
    requesterIsGm || !actor || actor.ownerId!==requesterId || actor.team!=="party" || actor.companionMeta) return null;
  return {actorId:actor.id,encounterId:runId};
}
