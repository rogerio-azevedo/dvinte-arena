import { describe, expect, test } from "vitest";
import { arenaPayload } from "@/lib/server/arena-payload";
import { resolveCombatActionWithFogBump } from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import type { ArenaMap, AttackProfile, CombatState, Combatant } from "@/lib/rules/types";

const OPEN_MAP: ArenaMap = {
  width: 12,
  height: 12,
  walls: [],
};

const LONGSWORD: AttackProfile = {
  id: "longsword",
  name: "Espada longa +2",
  kind: "melee",
  damage: "1d8",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 2,
  damageBonus: 2,
};

const GLAIVE_REACH: AttackProfile = {
  id: "glaive",
  name: "Glaive +1",
  kind: "melee",
  damage: "1d10",
  damageType: "slashing",
  critRange: 20,
  critMultiplier: 3,
  rangeIncrement: 0,
  reachFeet: 10,
  attackBonus: 1,
  damageBonus: 1,
  twoHanded: true,
};

function makeGunther(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: "gunther",
    name: "Gunther Valorin",
    team: "party",
    position: { x: 5, y: 5 },
    abilities: { str: 20, dex: 14, con: 16, int: 13, wis: 10, cha: 10 },
    hp: 120,
    bab: 13,
    level: 13,
    feats: ["dodge", "mobility", "spring-attack", "combat-expertise", "whirlwind-attack"],
    attacks: [LONGSWORD],
    ...overrides,
  });
}

function makeEnemy(
  id: string,
  name: string,
  position: { x: number; y: number },
  overrides: Partial<Parameters<typeof makeCombatant>[0]> & {
    hp?: number;
    armorBonus?: number;
    flightElevation?: number;
  } = {},
): Combatant {
  const { flightElevation, ...rest } = overrides;
  const foe = makeCombatant({
    id,
    name,
    team: "monsters",
    position,
    abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 8 },
    hp: rest.hp ?? 40,
    armorBonus: rest.armorBonus ?? 6,
    bab: 3,
    attacks: [
      {
        id: "claw",
        name: "Garra",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...rest,
  });
  if (flightElevation !== undefined && flightElevation > 0) {
    foe.flySpeed = 60;
    foe.flyManeuverability = "good";
    foe.flight = {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet: flightElevation,
      headingDeg: 0,
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 0,
    };
  }
  return foe;
}

function startOnGunther(
  party: Combatant[],
  monsters: Combatant[],
  seed = 101,
  map: ArenaMap = OPEN_MAP,
): CombatState {
  const state = startCombat({ seed, party, monsters, map });
  state.turnIndex = state.initiative.findIndex((e) => e.id === "gunther");
  for (const c of state.combatants) c.flatFooted = false;
  return state;
}

describe("Ataque Giratório (Whirlwind Attack — SRD 3.5)", () => {
  test("Gunther + 3 inimigos ao alcance: rolagens individuais (acerto, erro e crítico), BBA máximo sem iterativos e presentationGroup explícito", () => {
    const buildState = (seed: number) => {
      const gunther = makeGunther();
      gunther.facing = 90;
      const foes = [
        makeEnemy("foe-1", "Orc Norte", { x: 5, y: 4 }, { armorBonus: 18, hp: 50 }), // CA 28
        makeEnemy("foe-2", "Orc Leste", { x: 6, y: 5 }, { armorBonus: 18, hp: 50 }), // CA 28
        makeEnemy("foe-3", "Orc Sul", { x: 5, y: 6 }, { armorBonus: 18, hp: 50 }), // CA 28
      ];
      return startOnGunther([gunther], foes, seed);
    };

    // Encontra seed determinística que produza exatamente 1 acerto normal, 1 erro e 1 crítico confirmado
    let chosenState: CombatState | null = null;
    for (let seed = 1; seed <= 500; seed++) {
      const next = applyAction(buildState(seed), {
        type: "full-attack",
        actorId: "gunther",
        targetId: "foe-1",
        attackId: "longsword",
        style: "whirlwind",
      });
      const rolls = next.log.filter(
        (ev) => (ev.type === "hit" || ev.type === "miss") && ev.actorId === "gunther",
      );
      const crits = next.log.filter((ev) => ev.type === "crit" && ev.actorId === "gunther");
      const misses = rolls.filter((ev) => ev.type === "miss");
      const hits = rolls.filter((ev) => ev.type === "hit");
      if (rolls.length === 3 && misses.length === 1 && hits.length === 2 && crits.length === 1) {
        chosenState = next;
        break;
      }
    }

    expect(chosenState).not.toBeNull();
    const after = chosenState!;
    const rolls = after.log.filter(
      (ev) => (ev.type === "hit" || ev.type === "miss") && ev.actorId === "gunther",
    );
    const crits = after.log.filter((ev) => ev.type === "crit" && ev.actorId === "gunther");
    const damages = after.log.filter((ev) => ev.type === "damage" && ev.actorId === "gunther");

    // 1 ataque por inimigo (3 alvos distintos), BBA máximo sem penalidade iterativa
    expect(rolls).toHaveLength(3);
    expect(new Set(rolls.map((r) => r.targetId))).toEqual(new Set(["foe-1", "foe-2", "foe-3"]));
    for (const r of rolls) {
      expect(r.modifiers?.some((m) => m.label === "iterativo")).toBe(false);
      // BBA +13 + FOR +5 + Espada +2 = +20 em todos os ataques
      expect(r.bonus).toBe(20);
    }

    // Crítico confirmado + 2 rolagens de dano separadas (1 normal, 1 crítico)
    expect(crits).toHaveLength(1);
    expect(damages).toHaveLength(2);
    expect(damages[0]!.targetId).not.toBe(damages[1]!.targetId);

    // Todos os eventos do ataque carregam o MESMO presentationGroup explícito
    const groupId = rolls[0]!.presentationGroup?.id;
    expect(groupId).toMatch(/^whirlwind:/);
    for (const ev of [...rolls, ...crits, ...damages]) {
      expect(ev.presentationGroup).toEqual({
        id: groupId,
        kind: "whirlwind",
        actorId: "gunther",
        attackId: "longsword",
        reachFeet: 5,
      });
    }

    // Orientação original restaurada e rodada completa consumida
    const guntherAfter = after.combatants.find((c) => c.id === "gunther")!;
    expect(guntherAfter.facing).toBe(90);
    expect(guntherAfter.usedFullRound).toBe(true);
    expect(guntherAfter.attackSequence).toBeUndefined();
  });

  test("SRD 3.5: suprime completamente ataques extras de Velocidade (Haste), Trespassar (Cleave) e Trespassar Aprimorado (Great Cleave)", () => {
    const gunther = makeGunther({
      feats: ["power-attack", "cleave", "great-cleave", "whirlwind-attack"],
      attacks: [{ ...LONGSWORD, attackBonus: 30, damageBonus: 40 }],
    });
    gunther.activeEffects = [
      {
        id: "eff-haste",
        effectSpecId: "haste",
        label: "Velocidade",
        appliedRound: 1,
        remainingRounds: 5,
        conditions: [],
      },
    ];
    const state = startOnGunther(
      [gunther],
      [
        makeEnemy("foe-1", "Goblin A", { x: 6, y: 5 }, { hp: 1 }),
        makeEnemy("foe-2", "Goblin B", { x: 5, y: 6 }, { hp: 1 }),
        makeEnemy("foe-3", "Goblin C", { x: 4, y: 5 }, { hp: 80 }),
      ],
      42,
    );

    const after = applyAction(state, {
      type: "full-attack",
      actorId: "gunther",
      targetId: "foe-1",
      attackId: "longsword",
      style: "whirlwind",
    });

    const attackRolls = after.log.filter(
      (ev) => (ev.type === "hit" || ev.type === "miss") && ev.actorId === "gunther",
    );
    const cleaveEvents = after.log.filter((ev) => ev.type === "cleave");

    // Exatamente 3 ataques (1 por inimigo ao alcance) — ZERO Trespassar e ZERO ataque extra de Velocidade
    expect(cleaveEvents).toHaveLength(0);
    expect(attackRolls).toHaveLength(3);
    expect(new Set(attackRolls.map((r) => r.targetId))).toEqual(
      new Set(["foe-1", "foe-2", "foe-3"]),
    );
    // Evento down também recebe o mesmo presentationGroup para sincronizar queda na animação 360°
    const downs = after.log.filter((ev) => ev.type === "down");
    expect(downs).toHaveLength(2);
    for (const d of downs) {
      expect(d.presentationGroup?.kind).toBe("whirlwind");
      expect(d.presentationGroup?.id).toBe(attackRolls[0]!.presentationGroup?.id);
    }
  });

  test("respeita arma de alcance (3m / 10 pés), exclui fora de alcance, voador fora de alcance 3D, cobertura total e aliados", () => {
    const mapWithWall: ArenaMap = {
      width: 12,
      height: 12,
      walls: ["6,5"], // parede sólida entre Gunther (5,5) e foe-wall (7,5)
    };
    const gunther = makeGunther({
      attacks: [{ ...GLAIVE_REACH, attackBonus: 25 }],
    });
    const ally = makeCombatant({
      id: "ally-1",
      name: "Aliado",
      team: "party",
      position: { x: 5, y: 4 }, // 1,5m de Gunther — aliado NUNCA atacado
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 5,
      attacks: [LONGSWORD],
    });
    const state = startOnGunther(
      [gunther, ally],
      [
        makeEnemy("foe-near", "Bandido 1,5m", { x: 4, y: 5 }, { hp: 40 }),
        makeEnemy("foe-reach", "Bandido 3m", { x: 3, y: 5 }, { hp: 40 }),
        makeEnemy("foe-far", "Arqueiro 4,5m", { x: 2, y: 5 }, { hp: 40 }),
        makeEnemy("foe-fly-high", "Harpia 6m cima", { x: 5, y: 6 }, { hp: 40, flightElevation: 20 }),
        makeEnemy("foe-wall", "Atrás da Parede", { x: 7, y: 5 }, { hp: 40 }),
      ],
      77,
      mapWithWall,
    );

    const legal = getLegalActions(state, "gunther");
    const wwTargets = new Set(
      legal
        .filter((a) => a.type === "full-attack" && a.style === "whirlwind")
        .map((a) => a.targetId),
    );
    expect(wwTargets).toEqual(new Set(["foe-near", "foe-reach"]));
    expect(wwTargets.has("foe-wall")).toBe(false);
    expect(wwTargets.has("foe-far")).toBe(false);
    expect(wwTargets.has("foe-fly-high")).toBe(false);

    const after = applyAction(state, {
      type: "full-attack",
      actorId: "gunther",
      targetId: "foe-near",
      attackId: "glaive",
      style: "whirlwind",
    });

    const hitOrMiss = after.log.filter(
      (ev) => (ev.type === "hit" || ev.type === "miss") && ev.actorId === "gunther",
    );
    expect(new Set(hitOrMiss.map((e) => e.targetId))).toEqual(new Set(["foe-near", "foe-reach"]));
    expect(hitOrMiss.every((e) => e.presentationGroup?.reachFeet === 10)).toBe(true);
    expect(after.combatants.find((c) => c.id === "ally-1")!.hp).toBe(40);
    expect(after.combatants.find((c) => c.id === "foe-far")!.hp).toBe(40);
    expect(after.combatants.find((c) => c.id === "foe-fly-high")!.hp).toBe(40);
    expect(after.combatants.find((c) => c.id === "foe-wall")!.hp).toBe(40);
  });

  test("não abre Giratório no meio de sequência manual iterativa e preserva passo de 1,5m antes/depois", () => {
    const gunther = makeGunther();
    const state = startOnGunther(
      [gunther],
      [
        makeEnemy("foe-1", "Orc A", { x: 6, y: 5 }, { hp: 90 }),
        makeEnemy("foe-2", "Orc B", { x: 5, y: 6 }, { hp: 90 }),
      ],
      19,
    );

    // Após 1º golpe manual (sequência iterativa aberta), Giratório NÃO pode estar disponível
    const afterFirstManual = applyAction(state, {
      type: "attack",
      actorId: "gunther",
      targetId: "foe-1",
      attackId: "longsword",
    });
    expect(
      getLegalActions(afterFirstManual, "gunther").some(
        (a) => a.type === "full-attack" && a.style === "whirlwind",
      ),
    ).toBe(false);
    expect(() =>
      applyAction(afterFirstManual, {
        type: "full-attack",
        actorId: "gunther",
        targetId: "foe-1",
        attackId: "longsword",
        style: "whirlwind",
      }),
    ).toThrow();

    // Giratório direto sem mover ainda deixa passo de 1,5m legal depois
    const afterWhirlwind = applyAction(state, {
      type: "full-attack",
      actorId: "gunther",
      targetId: "foe-1",
      attackId: "longsword",
      style: "whirlwind",
    });
    expect(
      getLegalActions(afterWhirlwind, "gunther").some((a) => a.type === "five-foot-step"),
    ).toBe(true);
  });

  test("Giratório compartilhado não empresta Observar de aliado atrás de parede nem aceita targetId furtivo forjado", () => {
    const gunther = makeGunther({ attacks: [{ ...LONGSWORD, attackBonus: 30 }] });
    const observer = makeGunther({ id: "observer", position: { x: 1, y: 5 } });
    const visible = makeEnemy("vis", "Visível", { x: 6, y: 5 });
    const hidden = makeEnemy("hid", "Furtivo", { x: 4, y: 5 });
    const map = { ...OPEN_MAP, walls: Array.from({ length: 12 }, (_, y) => `2,${y}`) };
    const state = startOnGunther([gunther, observer], [visible, hidden], 42, map);
    const vision = createInitialSessionVisionState({ enabled: true, mode: "party", ambientLight: "bright" });
    vision.stealthedUnits = { hid: { hideTotal: 40, spottedByHeroIds: ["observer"] } };
    const action = { type: "full-attack" as const, actorId: "gunther", targetId: "vis", attackId: "longsword", style: "whirlwind" as const };
    const apply = (targetId: string) => resolveCombatActionWithFogBump({
      combat: state, action: { ...action, targetId }, vision, applyOpts: { aooMode: "auto" },
    });
    expect(() => apply("hid")).toThrow("Ação ilegal");
    expect(() => apply("unknown-id")).toThrow("Ação ilegal");
    const result = apply("vis").combat;
    expect(result.log.slice(state.log.length).some((entry) => entry.targetId === "hid")).toBe(false);
    expect(result.combatants.find((c) => c.id === "hid")?.hp).toBe(40);
    // Quando o próprio atacante realmente detecta, a varredura volta a alcançar ambos.
    vision.stealthedUnits!.hid!.spottedByHeroIds!.push("gunther");
    expect(apply("vis").combat.log.slice(state.log.length).some((entry) => entry.targetId === "hid")).toBe(true);
  });

  test("Fog of War e PvP: nunca atinge inimigo oculto na escuridão nem vaza PV ou nomes escondidos", () => {
    const gunther = makeGunther({
      attacks: [{ ...LONGSWORD, attackBonus: 30 }],
    });
    const visibleFoe = makeEnemy("foe-vis", "Goblin Visível", { x: 6, y: 5 }, { hp: 40 });
    const hiddenFoe = makeEnemy("foe-hid", "Assassino Furtivo", { x: 4, y: 5 }, { hp: 40 });
    const state = startOnGunther([gunther], [visibleFoe, hiddenFoe], 42);

    const vision = createInitialSessionVisionState({
      enabled: true,
      mode: "party",
      ambientLight: "bright",
    });
    vision.stealthedUnits = {
      "foe-hid": { hideTotal: 40, spottedByHeroIds: [] },
    };

    const applied = resolveCombatActionWithFogBump({
      combat: state,
      action: {
        type: "full-attack",
        actorId: "gunther",
        targetId: "foe-vis",
        attackId: "longsword",
        style: "whirlwind",
      },
      vision,
      applyOpts: { aooMode: "auto" },
    });

    // Inimigo furtivo não detectado não foi atingido nem citado nos novos eventos do Giratório
    const newLogs = applied.combat.log.slice(state.log.length);
    expect(applied.combat.combatants.find((c) => c.id === "foe-hid")!.hp).toBe(40);
    expect(newLogs.some((e) => e.targetId === "foe-hid")).toBe(false);
    expect(newLogs.some((e) => e.message.includes("Assassino Furtivo"))).toBe(false);

    // Projeção do jogador com hiddenUnitIds preserva presentationGroup sem vazar inimigo oculto
    const projected = projectCombatForPlayer(
      applied.combat,
      { ...DEFAULT_GM_CAMPAIGN_SETTINGS, showEnemyHpToPlayers: false },
      new Set(["foe-hid"]),
      ["gunther"],
    );
    const wwEvents = projected.combat.log.filter((e) => e.presentationGroup?.kind === "whirlwind");
    expect(wwEvents.length).toBeGreaterThan(0);
    expect(wwEvents.every((e) => e.targetId === "foe-vis")).toBe(true);

    // PvP arenaPayload mascara PV de inimigo preservando presentationGroup
    const pvp = arenaPayload(
      {
        id: "arena-pvp-ww",
        title: "PvP Giratório",
        mode: "pvp",
        stage: 1,
        settledStage: 0,
        seed: 33,
        builds: [],
        combat: {
          ...applied.combat,
          combatants: applied.combat.combatants.map((c) =>
            c.id === "gunther" ? { ...c, ownerId: "user-a" } : c,
          ),
        },
        version: 1,
        reward: null,
        damageHistory: {},
        trades: [],
        log: [],
        updatedAt: new Date("2026-12-25T00:00:00.000Z"),
      },
      "user-a",
    );
    const pvpDamage = pvp.combat.log.find((e) => e.type === "damage" && e.targetId === "foe-vis");
    expect(pvpDamage?.presentationGroup?.kind).toBe("whirlwind");
    expect(pvpDamage?.message).not.toMatch(/\(PV\s*-?\d+\)/);
  });
});
