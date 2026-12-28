import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { equipItemByInstance } from "@/lib/game/inventory";
import { applyEconomyCommand } from "@/lib/server/economy";
import { startArenaCombat, applyPlayerAction } from "@/lib/game/arena-session";
import { getLegalActions } from "@/lib/rules/combat/engine";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import type { ArenaRecord } from "../models";
import { arenaPayload } from "../arena-payload";
import { buildSandboxSnapshot } from "./snapshot";
import { advanceSandboxMajorCloakContext, createSandboxMajorCloakContext, validSandboxMajorCloakEncounter } from "./major-cloak";

const arenaId = "arena-cloak-synthetic";
function makeWearer(ownerId: string): CharacterBuild {
  const base = {...generateCharacter({ classId: "cleric", level: 13, seed: 4404 }), goldCp: 15_000_000 };
  const purchase = applyEconomyCommand(base, { action: "buy", itemId: "cloak-of-displacement-major", quantity: 1 });
  if (!purchase.ok || !purchase.ledgerEntry?.instanceId) throw new Error("Não comprou manto na fixture.");
  const equipped = equipItemByInstance(purchase.build, { instanceId: purchase.ledgerEntry.instanceId, slot: "shoulders" });
  if (!equipped.ok) throw new Error(equipped.error);
  return buildSandboxSnapshot({sourceBuild: equipped.build, ownerId});
}
const cloakId = (build: CharacterBuild) => build.inventoryInstances!.find(i => i.boundSlot === "shoulders")!.instanceId;
const host = (combat: CombatState, action: CombatAction, stage: number) => validSandboxMajorCloakEncounter({
  combat, action, arenaId, stage, sandbox: true, multiplayer: true,
});
function start(builds: CharacterBuild[], roundItemContext: CombatState["roundItemContext"], stage: number) {
  return startArenaCombat({builds, stage, seed: 4404, autoMonsters: false, roundItemContext}).combat;
}
function commandFor(state: CombatState, actorId: string, actionId: string): CombatAction {
  // Pick the exact current initiative slot in this isolated fixture, not a synthetic direct item debit.
  state.turnIndex = state.initiative.findIndex(i => i.id === actorId);
  const legal = getLegalActions(state, actorId).find(a => a.type === "major-cloak-command");
  if (!legal) throw new Error("Comando não está legal.");
  return {...legal, actionId, roundItemEncounterId: state.roundItemContext!.encounterId};
}

describe("Reserva diária do manto em Arena Coop Sandbox", () => {
  test("comando de motor real, CAS snapshot JSON, próxima etapa preserva uso e rejeita retry antigo", () => {
    const wearer = makeWearer("owner-a");
    const other = makeWearer("owner-b");
    const builds = [wearer, other];
    const id = cloakId(wearer);
    const context = createSandboxMajorCloakContext(arenaId, builds)!;
    expect(Object.keys(context.ledgers)).toHaveLength(2);
    const one = start(builds, context, 1);
    const action = commandFor(one, wearer.id, "activate-stage-one");
    expect(host(one, action, 1)).toBe(true);
    const activated = applyPlayerAction(one, action, {autoMonsters: false});
    expect(activated.roundItemContext!.ledgers[id]!.active).toBe(true);
    expect(activated.roundItemContext!.ledgers[id]!.chargedRoundIds).toHaveLength(1);
    expect(activated.roundItemContext!.ledgers[cloakId(other)]!.chargedRoundIds).toEqual([]);
    expect(context.ledgers[id]!.chargedRoundIds).toEqual([]);
    const stored = JSON.parse(JSON.stringify(activated)) as CombatState;
    const carried = advanceSandboxMajorCloakContext(stored.roundItemContext, arenaId, 2)!;
    expect(carried.ledgers[id]!.chargedRoundIds).toHaveLength(1);
    expect(carried.ledgers[id]!.active).toBe(false);
    expect(stored.roundItemContext!.ledgers[id]!.active).toBe(true);
    const two = start(builds, carried, 2);
    expect(host(two, action, 2)).toBe(false);
    const next = commandFor(two, wearer.id, "activate-stage-two");
    expect(host(two, next, 2)).toBe(true);
    expect(host(two, {...next, actionId: undefined}, 2)).toBe(false);
    const activatedTwo = applyPlayerAction(two, next, {autoMonsters: false});
    expect(activatedTwo.roundItemContext!.ledgers[id]!.chargedRoundIds).toHaveLength(2);
    expect(activatedTwo.roundItemContext!.ledgers[id]!.chargedRoundIds[0]).toBe(carried.ledgers[id]!.chargedRoundIds[0]);
    expect(() => advanceSandboxMajorCloakContext(carried, arenaId, 2)).toThrow();
    expect(() => advanceSandboxMajorCloakContext(stored.roundItemContext, "other-arena", 2)).toThrow();
  });

  test("não cria orçamento para ficha global, presença duplicada ou continuação de partida sem recibo", () => {
    const wearer = makeWearer("owner-a");
    const duplicate = {...wearer, id: makeWearer("owner-b").id, ownerId: "owner-b"};
    expect(createSandboxMajorCloakContext(arenaId, [wearer, duplicate])).toBeUndefined();
    expect(createSandboxMajorCloakContext(arenaId, [{...wearer, id: "global-char"}])).toBeUndefined();
    expect(advanceSandboxMajorCloakContext(undefined, arenaId, 2)).toBeUndefined();
  });

  test("payload real expõe só recibo do dono e não devolve saldo no log dos aliados", () => {
    const first = makeWearer("owner-a");
    const second = makeWearer("owner-b");
    const builds = [first, second];
    const one = start(builds, createSandboxMajorCloakContext(arenaId, builds), 1);
    const action = commandFor(one, first.id, "cloak-owner-a");
    const active = applyPlayerAction(one, action, {autoMonsters: false});
    const record = { id: arenaId, mode: "multiplayer", progressionPolicy: "sandbox", stage: 1,
      title: "Treino", builds, combat: active, damageHistory: {}, trades: [] } as unknown as ArenaRecord;
    const ownerView = arenaPayload(record, "owner-a");
    const allyView = arenaPayload(record, "owner-b");
    expect(Object.keys(ownerView.combat.roundItemContext!.ledgers)).toEqual([cloakId(first)]);
    expect(Object.keys(allyView.combat.roundItemContext!.ledgers)).toEqual([cloakId(second)]);
    expect(ownerView.combat.log.find(e => e.tag === "major-cloak-command")?.message).toContain("restam 14");
    expect(allyView.combat.log.find(e => e.tag === "major-cloak-command")?.message).not.toContain("restam 14");
    expect(arenaPayload(record, "outsider").combat.roundItemContext).toBeUndefined();
    expect(arenaPayload({...record, mode: "pvp"}, "owner-a").combat.roundItemContext).toBeUndefined();
    expect(active.roundItemContext!.ledgers[cloakId(first)]!.chargedRoundIds).toHaveLength(1);
  });
});
