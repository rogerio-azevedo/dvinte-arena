import { describe, expect, it } from "vitest";
import {
  buildDelegatedPerceptionProjection,
  computeLegalActionKey,
  delegatedCombatActionSchema,
  delegationDirectiveSchema,
  evaluateDelegationStopConditions,
  filterLegalActionsByPerception,
  matchActionAgainstLegal,
  validateDelegatedCombatants,
} from "@/lib/game/gm-copilot/delegation";
import type { GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
} from "@/lib/game/gm-copilot/scopes";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";

function makeCombatant(overrides: Partial<Combatant>): Combatant {
  return {
    id: overrides.id ?? "c-1",
    name: overrides.name ?? "Combatente",
    team: overrides.team ?? "monsters",
    ownerId: overrides.ownerId,
    kind: overrides.kind ?? "monster",
    size: "medium",
    reachFeet: 5,
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: overrides.hp ?? 30,
    maxHp: overrides.maxHp ?? 30,
    armorBonus: 2,
    shieldBonus: 0,
    naturalArmor: 1,
    deflection: 0,
    dodge: 0,
    maxDex: null,
    bab: 3,
    initiativeBonus: 1,
    saves: { fort: 4, ref: 2, will: 2 },
    speed: 30,
    attacks: [],
    position: overrides.position ?? { x: 2, y: 2 },
    conditions: overrides.conditions ?? [],
    feats: [],
    sneakAttackDice: 0,
    spells: [],
    spellSlots: [],
    casterLevel: 0,
    spellcasting: "none",
    spellAbility: "int",
    level: 3,
    rageRemaining: 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: 0,
    smiteArmed: false,
    layOnHands: 0,
    uncannyDodge: false,
    intelligence: 10,
    cr: 2,
    damageReduction: 0,
    undead: false,
    construct: false,
    aooRemaining: 1,
    usedStandard: false,
    usedMove: false,
    usedFullRound: false,
    fiveFootStepUsed: false,
    movedThisTurn: false,
    movedFeet: 0,
    flatFooted: false,
    ...overrides,
  };
}

describe("Fatia 3C — Condução Delegada de Encontros (regras puras e invariantes)", () => {
  it("registra o escopo session:combat:delegate e aplica defaults travados pelo Mestre", () => {
    expect(GM_COPILOT_SCOPES).toContain("session:combat:delegate");
    expect(GM_COPILOT_OAUTH_SCOPES).toContain("session:combat:delegate");

    const parsed = delegationDirectiveSchema.parse({
      globalGoal: "A criatura de fogo protege o altar; Tharion segura a linha.",
    });
    expect(parsed.aooPolicy).toBe("auto_engine");
    expect(parsed.visibilityPolicy).toBe("combatant_perception");
    expect(parsed.maxActionsPerTurn).toBe(6);
    expect(parsed.stopConditions.pauseIfAnyHeroDown.pauseSessionOnTrigger).toBe(false);
    expect(parsed.stopConditions.pauseOnLastEnemy.pauseSessionOnTrigger).toBe(false);
  });

  it("permite NPC aliado sem ownerId + inimigo e bloqueia categoricamente herói de jogador", () => {
    const tharion = makeCombatant({
      id: "npc-tharion",
      name: "Tharion",
      team: "party",
      ownerId: undefined,
    });
    const fireCreature = makeCombatant({
      id: "enemy-fire",
      name: "Criatura de Fogo",
      team: "monsters",
      ownerId: undefined,
    });
    const playerHero = makeCombatant({
      id: "hero-kael",
      name: "Kael",
      team: "party",
      kind: "pc",
      ownerId: "user-player-1",
    });

    const ok = validateDelegatedCombatants(
      [tharion, fireCreature, playerHero],
      ["npc-tharion", "enemy-fire"],
    );
    expect(ok.ok).toBe(true);

    const blocked = validateDelegatedCombatants(
      [tharion, fireCreature, playerHero],
      ["npc-tharion", "hero-kael"],
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe("PLAYER_HERO_DELEGATION_FORBIDDEN");
    }
  });

  it("rejeita campos fabricados (dano/rolagem/acerto) e exige casamento estrito contra legalActions", () => {
    const fabricated = delegatedCombatActionSchema.safeParse({
      type: "attack",
      actorId: "enemy-fire",
      targetId: "npc-tharion",
      damage: 99,
      roll: 20,
    });
    expect(fabricated.success).toBe(false);

    const forbiddenType = delegatedCombatActionSchema.safeParse({
      type: "gm_intervene",
      actorId: "enemy-fire",
    });
    expect(forbiddenType.success).toBe(false);

    const legal: CombatAction[] = [
      { type: "attack", actorId: "enemy-fire", targetId: "npc-tharion", attackId: "slam" },
      { type: "end-turn", actorId: "enemy-fire" },
    ];
    const key = computeLegalActionKey(legal[0]!);
    expect(matchActionAgainstLegal(legal, { actionKey: key })?.matched).toEqual(legal[0]);
    expect(
      matchActionAgainstLegal(legal, {
        action: { type: "attack", actorId: "enemy-fire", targetId: "hero-out-of-range" },
      }),
    ).toBeNull();
  });

  it("respeita visibilityPolicy combatant_perception ocultando furtivos e células sem LOS", () => {
    const fireCreature = makeCombatant({
      id: "enemy-fire",
      name: "Criatura de Fogo",
      team: "monsters",
      position: { x: 2, y: 2 },
    });
    const visibleTharion = makeCombatant({
      id: "npc-tharion",
      name: "Tharion",
      team: "party",
      position: { x: 3, y: 2 },
    });
    const stealthedHero = makeCombatant({
      id: "hero-lira",
      name: "Lira",
      team: "party",
      ownerId: "u-lira",
      position: { x: 5, y: 2 },
    });
    const behindWallHero = makeCombatant({
      id: "hero-kael",
      name: "Kael",
      team: "party",
      ownerId: "u-kael",
      position: { x: 7, y: 2 },
    });

    const combat: CombatState = {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [
        { id: "enemy-fire", total: 18, dex: 12 },
        { id: "npc-tharion", total: 15, dex: 12 },
      ],
      combatants: [fireCreature, visibleTharion, stealthedHero, behindWallHero],
      map: {
        width: 10,
        height: 6,
        walls: ["6,0", "6,1", "6,2", "6,3", "6,4", "6,5"],
      },
      log: [],
      status: "active",
      actionLog: [],
    };
    const run = {
      combat,
      vision: {
        schemaVersion: 1,
        enabled: true,
        mode: "individual",
        ambientLight: "bright",
        lightSources: [],
        exploredByKey: {},
        gmOverride: { forcedVisible: [], forcedHidden: [] },
        stealthedUnits: {
          "hero-lira": { hideTotal: 22, spottedByHeroIds: [] },
        },
      },
    } as unknown as GmEncounterRunData;

    const perc = buildDelegatedPerceptionProjection({
      run,
      actor: fireCreature,
      visibilityPolicy: "combatant_perception",
    });
    expect(perc.perceivedCombatantIds.has("npc-tharion")).toBe(true);
    expect(perc.perceivedCombatantIds.has("hero-lira")).toBe(false);
    expect(perc.perceivedCombatantIds.has("hero-kael")).toBe(false);
    expect(perc.asciiBoard).toContain("?");

    const rawLegal: CombatAction[] = [
      { type: "attack", actorId: "enemy-fire", targetId: "npc-tharion" },
      { type: "attack", actorId: "enemy-fire", targetId: "hero-lira" },
      { type: "turn-undead", actorId: "enemy-fire" },
      { type: "greater-turn-undead", actorId: "enemy-fire" },
      { type: "cast", actorId:"enemy-fire", targetId:"npc-tharion", spellId:"enervation", preparedEntryId:"secret-slot" },
      { type: "end-turn", actorId: "enemy-fire" },
    ];
    const filtered = filterLegalActionsByPerception(rawLegal, "enemy-fire", perc);
    expect(filtered.map((a) => a.targetId ?? a.type)).toEqual(["npc-tharion", "end-turn"]);

    // Em gm_tactical (autorização explícita do Mestre), todos ficam visíveis
    const gmView = buildDelegatedPerceptionProjection({
      run,
      actor: fireCreature,
      visibilityPolicy: "gm_tactical",
    });
    expect(gmView.perceivedCombatantIds.has("hero-lira")).toBe(true);
    expect(gmView.perceivedCombatantIds.has("hero-kael")).toBe(true);
    expect(filterLegalActionsByPerception(rawLegal, "enemy-fire", gmView)).toContainEqual({ type: "turn-undead", actorId: "enemy-fire" });
    expect(filterLegalActionsByPerception(rawLegal, "enemy-fire", gmView)).toContainEqual({ type: "greater-turn-undead", actorId: "enemy-fire" });
    expect(filterLegalActionsByPerception(rawLegal,"enemy-fire",gmView).some(a=>a.spellId==="enervation")).toBe(false);
    // Mesmo se todos os alvos forem percebidos, o contrato de percepção limitada
    // não pode expor a ação parcial sem alvo.
    expect(filterLegalActionsByPerception(rawLegal, "enemy-fire", { ...gmView, visibilityPolicy: "combatant_perception" }))
      .not.toContainEqual({ type: "turn-undead", actorId: "enemy-fire" });
    expect(filterLegalActionsByPerception(rawLegal, "enemy-fire", { ...gmView, visibilityPolicy: "combatant_perception" }))
      .not.toContainEqual({ type: "greater-turn-undead", actorId: "enemy-fire" });
  });

  it("avalia stopConditions pós-ação pausando delegação por padrão e pausando sessão só quando opt-in", () => {
    const tharion = makeCombatant({
      id: "npc-tharion",
      name: "Tharion",
      team: "party",
      hp: 8,
      maxHp: 40, // 20%
    });
    const heroDown = makeCombatant({
      id: "hero-kael",
      name: "Kael",
      team: "party",
      ownerId: "user-1",
      hp: 0,
      maxHp: 35,
      conditions: ["unconscious"],
    });
    const combat = {
      status: "active",
      round: 2,
      combatants: [tharion, heroDown],
    } as unknown as CombatState;

    const directiveDefault = delegationDirectiveSchema.parse({
      globalGoal: "Luta real com risco para todos.",
      stopConditions: {
        pauseIfCombatantHpPercentBelow: [
          { combatantId: "npc-tharion", thresholdPercent: 25 },
        ],
        pauseIfAnyHeroDown: true,
      },
    });

    const eval1 = evaluateDelegationStopConditions({
      combat,
      directive: directiveDefault,
    });
    expect(eval1.triggered).toBe(true);
    expect(eval1.pauseSession).toBe(false);
    expect(eval1.reasons.length).toBe(2);

    // Após o Mestre retomar, os mesmos gatilhos reconhecidos não bloqueiam novamente
    const evalAck = evaluateDelegationStopConditions({
      combat,
      directive: directiveDefault,
      acknowledgedTriggers: eval1.newlyTriggeredKeys,
    });
    expect(evalAck.triggered).toBe(false);

    // Com pauseSessionOnTrigger: true em gatilho crítico, sinaliza pausa da sessão inteira
    const directiveCritical = delegationDirectiveSchema.parse({
      globalGoal: "Gatilho crítico pausa sessão.",
      stopConditions: {
        pauseIfCombatantHpPercentBelow: [
          {
            combatantId: "npc-tharion",
            thresholdPercent: 25,
            pauseSessionOnTrigger: true,
          },
        ],
      },
    });
    const eval2 = evaluateDelegationStopConditions({
      combat,
      directive: directiveCritical,
    });
    expect(eval2.triggered).toBe(true);
    expect(eval2.pauseSession).toBe(true);
  });
});
