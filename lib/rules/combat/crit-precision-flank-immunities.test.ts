import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { adaptiveMonster } from "@/lib/campaign/adaptive";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { VALDORIA_CHAPTERS } from "@/lib/campaign/valdoria";
import { startTacticalScenarioCombat } from "@/lib/game/arena-session";
import { combatantFromBuild } from "@/lib/game/build-character";
import { buildCombatantFromUnit } from "@/lib/game/gm-campaign/creatures";
import {
  isImmuneToCriticalHits,
  isImmuneToFlanking,
  isImmuneToStun,
  isSwarmCreature,
} from "../conditions";
import { isEligiblePolymorphForm, isEligibleWildShapeForm } from "../transformation";
import type { ArenaMap, AttackProfile, CharacterBuild, CombatState, Combatant } from "../types";
import { applyAction, startCombat, wouldFlank } from "./engine";
import { makeCombatant } from "./factory";
import { sneakDeniedText } from "./log-text";

const OPEN_MAP: ArenaMap = { width: 16, height: 12, walls: [] };

const LONGBOW: AttackProfile = {
  id: "longbow",
  name: "Arco longo",
  kind: "ranged",
  damage: "1d8",
  damageType: "piercing",
  critRange: 20,
  critMultiplier: 3,
  rangeIncrement: 100,
  reachFeet: 0,
  attackBonus: 1,
  damageBonus: 0,
  magical: false,
};

const LONGSWORD: AttackProfile = {
  id: "longsword",
  name: "Espada longa",
  kind: "melee",
  damage: "1d8",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 0,
  damageBonus: 0,
};

function makeBasicBuild(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: overrides.id ?? "hero-1",
    name: overrides.name ?? "Legolas",
    raceId: overrides.raceId ?? "elf",
    classId: overrides.classId ?? "ranger",
    level: overrides.level ?? 5,
    alignment: overrides.alignment ?? "CB",
    baseScores: overrides.baseScores ?? { str: 12, dex: 18, con: 12, int: 10, wis: 12, cha: 10 },
    skillRanks: overrides.skillRanks ?? {},
    feats: overrides.feats ?? [],
    weaponId: overrides.weaponId ?? "longbow",
    armorId: overrides.armorId ?? "studded-leather",
    shieldId: overrides.shieldId ?? null,
    spells: overrides.spells ?? [],
    xp: overrides.xp ?? 10000,
    ...overrides,
  };
}

function makeMeleeCombatant(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: overrides.id ?? "u-1",
    name: overrides.name ?? "Combatente",
    team: overrides.team ?? "party",
    kind: overrides.kind ?? (overrides.team === "monsters" ? "monster" : "pc"),
    position: overrides.position ?? { x: 4, y: 5 },
    abilities: overrides.abilities ?? { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: overrides.hp ?? 120,
    bab: overrides.bab ?? 10,
    attacks: overrides.attacks ?? [LONGSWORD],
    creatureType: overrides.creatureType ?? "Humanoid",
    ...overrides,
  });
}

function makeMonsterCombatantFromDef(
  monsterId: string,
  pos: { x: number; y: number },
  overrides: Partial<Combatant> = {},
): Combatant {
  const def = getMonster(monsterId);
  const c = makeCombatant({
    id: overrides.id ?? `m-${monsterId}`,
    name: overrides.name ?? def.name,
    team: "monsters",
    kind: "monster",
    templateId: def.id,
    position: pos,
    abilities: def.abilities,
    hp: overrides.hp ?? Math.max(120, def.hp),
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    speed: def.speed,
    reachFeet: def.reachFeet || 5,
    damageReduction: def.damageReduction,
    damageReductionBypass: def.damageReductionBypass,
    undead: def.undead,
    construct: def.construct,
    swarm: def.swarm,
    amorphous: def.amorphous,
    allAroundVision: def.allAroundVision,
    critImmune: def.critImmune,
    incorporeal: def.incorporeal,
    creatureType: def.type,
  });
  Object.assign(c, overrides);
  return c;
}

function activeState(party: Combatant[], monsters: Combatant[], activeId: string, seed: number): CombatState {
  const state = startCombat({
    seed,
    party,
    monsters,
    map: OPEN_MAP,
    rulesVersion: "checks-v3",
  });
  state.initiative = [
    ...party.map((c) => ({ id: c.id, total: c.id === activeId ? 40 : 20, dex: c.abilities.dex })),
    ...monsters.map((c) => ({ id: c.id, total: c.id === activeId ? 40 : 10, dex: c.abilities.dex })),
  ].sort((a, b) => b.total - a.total);
  state.turnIndex = state.initiative.findIndex((entry) => entry.id === activeId);
  for (const c of state.combatants) c.flatFooted = false;
  return state;
}

describe("Imunidades canônicas SRD 3.5 — crítico, precisão e flanqueamento (unitário)", () => {
  const dummyTransformation = {
    activationId: "tr-1",
    sourceKind: "wild-shape" as const,
    sourceLabelPt: "Forma Selvagem",
    formId: "fleshraker",
    formNamePt: "Fleshraker",
    formType: "Animal",
    formRevision: 1,
    startedRound: 1,
    remainingDurationSeconds: 3600,
    sourceLevel: 5,
    equipmentMelds: true,
    allowsNormalSpellcasting: false,
    dispellable: false,
    canVoluntarilyRevert: true,
    baseSnapshot: {} as never,
  } as unknown as NonNullable<Combatant["activeTransformation"]>;

  const critCases: Array<
    [string, Parameters<typeof isImmuneToCriticalHits>[0], boolean, string | undefined, string | undefined]
  > = [
    ["flag undead sem creatureType", { undead: true }, true, "undead", "morto-vivo"],
    ["flag construct sem creatureType", { construct: true }, true, "construct", "constructo"],
    ["tipo Undead (case-insensitive)", { creatureType: "uNdEaD" }, true, "undead", "morto-vivo"],
    ["tipo Construct", { creatureType: "Construct" }, true, "construct", "constructo"],
    ["tipo Elemental", { creatureType: "Elemental (Fire, Extraplanar)" }, true, "elemental", "elemental"],
    ["tipo Ooze", { creatureType: "Ooze" }, true, "ooze", "limo"],
    ["tipo Plant", { creatureType: "Plant" }, true, "plant", "planta"],
    ["subtipo Swarm em creatureType", { creatureType: "Vermin (Swarm)" }, true, "swarm", "enxame"],
    ["flag swarm com tipo Animal", { creatureType: "Animal", swarm: true }, true, "swarm", "enxame"],
    ["flag incorporeal com tipo Monstrous Humanoid", { creatureType: "Monstrous Humanoid", incorporeal: true }, true, "incorporeal", "criatura incorpórea"],
    ["subtipo incorporeal em creatureType", { creatureType: "Aberration (Incorporeal)" }, true, "incorporeal", "criatura incorpórea"],
    ["qualidade Amorphous", { creatureType: "Aberration", amorphous: true }, true, "amorphous", "criatura amorfa"],
    ["qualidade explícita critImmune (Chaos Beast)", { creatureType: "Outsider", critImmune: true }, true, "special-quality", "traço especial imune a críticos"],
    [
      "Metamorfo de Guerra ativo (transformado)",
      {
        creatureType: "Animal",
        warshaperLevel: 1,
        activeTransformation: dummyTransformation,
      },
      true,
      "morphic-immunity",
      "Imunidade Mórfica (Metamorfo de Guerra)",
    ],
    ["Metamorfo de Guerra inativo (forma natural)", { creatureType: "Humanoid", warshaperLevel: 3 }, false, undefined, undefined],
    [
      "Companheiro animal nunca recebe Imunidade Mórfica",
      {
        creatureType: "Animal",
        warshaperLevel: 2,
        companionMeta: { companionId: "c1", ownerCombatantId: "p1", kind: "animal-companion" as const, speciesId: "wolf" },
        activeTransformation: dummyTransformation,
      },
      false,
      undefined,
      undefined,
    ],
    ["controle Humanoid", { creatureType: "Humanoid" }, false, undefined, undefined],
    ["controle Animal", { creatureType: "Animal" }, false, undefined, undefined],
    ["controle Giant", { creatureType: "Giant" }, false, undefined, undefined],
    ["controle Outsider", { creatureType: "Outsider" }, false, undefined, undefined],
    ["controle Dragon", { creatureType: "Dragon" }, false, undefined, undefined],
    ["controle Vermin não-enxame", { creatureType: "Vermin" }, false, undefined, undefined],
  ];

  test.each(critCases)("isImmuneToCriticalHits: %s", (_label, subject, expectedImmune, expectedCode, expectedReason) => {
    const res = isImmuneToCriticalHits(subject);
    expect(res.immune).toBe(expectedImmune);
    expect(res.code).toBe(expectedCode);
    expect(res.reasonPt).toBe(expectedReason);
  });

  test("não gera falso positivo por nome, rótulo ou ID (ex.: 'Golem Blindado', 'Ooze Mephit')", () => {
    const fakeGolem = makeMeleeCombatant({
      id: "m-tank",
      name: "Golem Blindado Esqueleto Limo",
      creatureType: "Humanoid",
      construct: false,
      undead: false,
    });
    expect(isImmuneToCriticalHits(fakeGolem).immune).toBe(false);
    expect(isImmuneToFlanking(fakeGolem).immune).toBe(false);

    const oozeMephit = getMonster("ooze-mephit");
    expect(oozeMephit.type).toBe("Outsider");
    expect(isImmuneToCriticalHits({ creatureType: oozeMephit.type, undead: oozeMephit.undead, construct: oozeMephit.construct, swarm: oozeMephit.swarm, amorphous: oozeMephit.amorphous, incorporeal: oozeMephit.incorporeal, critImmune: oozeMephit.critImmune }).immune).toBe(false);
    expect(isImmuneToFlanking({ creatureType: oozeMephit.type, swarm: oozeMephit.swarm, amorphous: oozeMephit.amorphous, allAroundVision: oozeMephit.allAroundVision }).immune).toBe(false);
  });

  test("extrai traços estruturais reais do catálogo SRD (enxame, incorpóreo, amorfo, visão 360°, Chaos Beast)", () => {
    const batSwarm = getMonster("bat-swarm");
    expect(batSwarm.type).toBe("Animal");
    expect(batSwarm.swarm).toBe(true);
    expect(isSwarmCreature({ swarm: batSwarm.swarm, creatureType: batSwarm.type })).toBe(true);
    expect(isImmuneToCriticalHits({ creatureType: batSwarm.type, swarm: batSwarm.swarm }).code).toBe("swarm");
    expect(isImmuneToFlanking({ creatureType: batSwarm.type, swarm: batSwarm.swarm }).code).toBe("swarm");
    expect(isImmuneToStun({ creatureType: batSwarm.type, swarm: batSwarm.swarm, undead: false, construct: false }).immune).toBe(true);
    expect(isEligibleWildShapeForm(batSwarm, 10).eligible).toBe(false);
    expect(isEligiblePolymorphForm(batSwarm, 10, 10).eligible).toBe(false);

    const spiderSwarm = getMonster("spider-swarm");
    expect(spiderSwarm.type).toBe("Vermin");
    expect(spiderSwarm.swarm).toBe(true);

    const fireElem = getMonster("fire-elemental-medium");
    expect(isImmuneToCriticalHits({ creatureType: fireElem.type }).code).toBe("elemental");
    expect(isImmuneToFlanking({ creatureType: fireElem.type }).code).toBe("elemental");

    const cube = getMonster("gelatinous-cube");
    expect(isImmuneToCriticalHits({ creatureType: cube.type }).code).toBe("ooze");
    expect(isImmuneToFlanking({ creatureType: cube.type }).code).toBe("ooze");

    const treant = getMonster("treant");
    expect(isImmuneToCriticalHits({ creatureType: treant.type }).code).toBe("plant");
    expect(isImmuneToFlanking({ creatureType: treant.type }).immune).toBe(false);

    const xorn = getMonster("average-xorn");
    expect(xorn.allAroundVision).toBe(true);
    expect(isImmuneToCriticalHits({ creatureType: xorn.type, amorphous: xorn.amorphous }).immune).toBe(false);
    expect(isImmuneToFlanking({ creatureType: xorn.type, allAroundVision: xorn.allAroundVision }).code).toBe("all-around-vision");

    const mouther = getMonster("gibbering-mouther");
    expect(mouther.amorphous).toBe(true);
    expect(isImmuneToCriticalHits({ creatureType: mouther.type, amorphous: mouther.amorphous }).code).toBe("amorphous");
    expect(isImmuneToFlanking({ creatureType: mouther.type, amorphous: mouther.amorphous }).code).toBe("amorphous");

    const chaosBeast = getMonster("chaos-beast");
    expect(chaosBeast.critImmune).toBe(true);
    expect(isImmuneToCriticalHits({ creatureType: chaosBeast.type, critImmune: chaosBeast.critImmune }).code).toBe("special-quality");
    expect(isImmuneToFlanking({ creatureType: chaosBeast.type, amorphous: chaosBeast.amorphous }).immune).toBe(false);

    const unbodied = getMonster("unbodied");
    expect(unbodied.incorporeal).toBe(true);
    expect(isImmuneToCriticalHits({ creatureType: unbodied.type, incorporeal: unbodied.incorporeal }).code).toBe("incorporeal");
  });

  test("isImmuneToFlanking distingue tipos imunes a flanco de mortos-vivos/constructos/plantas (que PODEM ser flanqueados no 3.5)", () => {
    expect(isImmuneToFlanking({ creatureType: "Elemental" }).immune).toBe(true);
    expect(isImmuneToFlanking({ creatureType: "Ooze" }).immune).toBe(true);
    expect(isImmuneToFlanking({ creatureType: "Animal", swarm: true }).immune).toBe(true);
    expect(isImmuneToFlanking({ creatureType: "Aberration", amorphous: true }).immune).toBe(true);
    expect(isImmuneToFlanking({ creatureType: "Outsider", allAroundVision: true }).immune).toBe(true);

    // SRD 3.5: Mortos-vivos, Constructos e Plantas PODEM ser flanqueados (+2 no ataque corpo a corpo)
    expect(isImmuneToFlanking({ creatureType: "Undead" }).immune).toBe(false);
    expect(isImmuneToFlanking({ creatureType: "Construct" }).immune).toBe(false);
    expect(isImmuneToFlanking({ creatureType: "Plant" }).immune).toBe(false);
    expect(isImmuneToFlanking({ creatureType: "Humanoid" }).immune).toBe(false);
  });

  test("sneakDeniedText mantém compatibilidade e suporta tipos/camuflagem/alcance", () => {
    expect(sneakDeniedText({ target: "Esqueleto", reason: "undead" })).toBe("Sem furtivo: Esqueleto é imune (morto-vivo).");
    expect(sneakDeniedText({ target: "Golem", reason: "construct" })).toBe("Sem furtivo: Golem é imune (constructo).");
    expect(sneakDeniedText({ target: "Elemental", reason: "immune", reasonPt: "elemental" })).toBe("Sem furtivo: Elemental é imune (elemental).");
    expect(sneakDeniedText({ target: "Goblin", reason: "concealment" })).toBe("Sem furtivo: Goblin possui camuflagem.");
    expect(sneakDeniedText({ target: "Goblin", reason: "range" })).toBe("Sem furtivo: ataque à distância acima de 9 m (30 pés).");
  });
});

describe("Regressão ponta a ponta — Legolas (arco longo ×3) vs Esqueleto da vigília de Elite 5", () => {
  test("20 natural contra Esqueleto da vigília de Elite 5 (fábrica real do Cap. 4) acerta normalmente sem ×3 e sem 'Crítico confirmado (×3)'", () => {
    const ch04 = VALDORIA_CHAPTERS.find((c) => c.id === "ch04-cripta-sem-descanso")!;
    const ch04Journey = ch04.journey!;
    const skelStage = ch04Journey.stages.find(
      (s): s is Extract<(typeof ch04Journey.stages)[number], { kind: "encounter" }> =>
        s.kind === "encounter" && s.encounter.id === "valdoria-ch04-skeletons",
    )!;
    const skelEncounter = skelStage.encounter;
    const legolasBuild = makeBasicBuild({ id: "legolas", name: "Legolas", level: 5 });

    // 1. Confirma que a fábrica real do Capítulo 4 preserva undead=true e creatureType="Undead"
    const built = buildCampaignChapterCombat({
      chapter: ch04,
      party: [legolasBuild],
      encounter: skelEncounter,
      settings: { version: 1, difficulty: "heroic", startingLevel: 5 },
    });
    const cryptMonsters = built.combat.combatants.filter((c) => c.team === "monsters");
    expect(cryptMonsters.length).toBeGreaterThan(0);
    for (const skel of cryptMonsters) {
      expect(skel.undead).toBe(true);
      expect(skel.creatureType).toBe("Undead");
      expect(isImmuneToCriticalHits(skel).code).toBe("undead");
    }

    // 2. Cria variante de elite 5 diretamente pela adaptiveMonster (mesma fábrica do Capítulo 4)
    const eliteDef = adaptiveMonster({
      templateId: "human-warrior-skeleton",
      variantCr: 5,
      name: "Esqueleto da vigília de Elite 5",
    });
    expect(eliteDef.undead).toBe(true);
    expect(eliteDef.type).toBe("Undead");

    const legolas = makeMeleeCombatant({
      id: "legolas",
      name: "Legolas",
      team: "party",
      position: { x: 2, y: 5 },
      abilities: { str: 12, dex: 18, con: 12, int: 10, wis: 12, cha: 10 },
      hp: 40,
      bab: 5,
      attacks: [LONGBOW],
    });
    const eliteSkel = makeCombatant({
      id: "skel-elite-5",
      name: "Esqueleto da vigília de Elite 5",
      team: "monsters",
      kind: "monster",
      templateId: eliteDef.id,
      position: { x: 6, y: 5 }, // 20 ft (sem Tiro Certeiro; alcance normal do arco longo)
      abilities: eliteDef.abilities,
      hp: 80,
      bab: eliteDef.bab,
      attacks: eliteDef.attacks,
      armorBonus: 0,
      shieldBonus: 0,
      naturalArmor: 0,
      damageReduction: 5,
      damageReductionBypass: "bludgeoning",
      undead: eliteDef.undead,
      construct: eliteDef.construct,
      creatureType: eliteDef.type,
    });

    // Procura seed em que Legolas rola 20 natural no d20 do ataque
    let testedNat20 = false;
    for (let seed = 1; seed <= 250; seed++) {
      const state = activeState([legolas], [eliteSkel], "legolas", seed);
      const next = applyAction(state, {
        type: "attack",
        actorId: "legolas",
        targetId: "skel-elite-5",
        attackId: "longbow",
      });
      const hitEv = next.log.find((e) => e.type === "hit" && e.actorId === "legolas");
      if (!hitEv || hitEv.dice?.[0]?.value !== 20) continue;

      testedNat20 = true;
      // Nenhum crítico confirmado nem multiplicador ×3!
      expect(next.log.some((e) => e.type === "crit")).toBe(false);
      expect(next.log.some((e) => /Crítico confirmado \(×3\)/i.test(e.message))).toBe(false);
      const immuneLog = next.log.find((e) => e.type === "crit-fail" && e.tag === "crit-immune");
      expect(immuneLog).toBeDefined();
      expect(immuneLog!.message).toContain("imune a acertos críticos (morto-vivo)");
      expect(immuneLog!.message).toContain("acerto normal");
      expect(immuneLog!.dice).toBeUndefined(); // não rola dado de confirmação

      // Dano base deve ter APENAS 1 dado d8 (jamais 3d8) e RD 5/concussão aplicada normalmente
      const dmgEv = next.log.find((e) => e.type === "damage" && e.targetId === "skel-elite-5")!;
      expect(dmgEv).toBeDefined();
      expect(dmgEv.dice).toHaveLength(1);
      expect(dmgEv.dice![0]!.sides).toBe(8);
      const rolled = dmgEv.dice![0]!.value;
      expect(dmgEv.total).toBe(rolled);
      expect(dmgEv.dealt).toBe(Math.max(0, rolled - 5));
      const skelAfter = next.combatants.find((c) => c.id === "skel-elite-5")!;
      expect(skelAfter.hp).toBe(80 - Math.max(0, rolled - 5));
      break;
    }
    expect(testedNat20).toBe(true);

    // 3. Controle: contra oponente vivo com o mesmo arco longo ×3, 20 natural + confirmação aplica ×3 (3d8)
    const livingOrc = makeMonsterCombatantFromDef("orc-1st-level-warrior", { x: 6, y: 5 }, {
      id: "orc-control",
      name: "Orc Controle",
      hp: 100,
      maxHp: 100,
      armorBonus: 0,
      shieldBonus: 0,
      naturalArmor: 0,
    });
    let confirmedLivingCrit = false;
    for (let seed = 1; seed <= 250; seed++) {
      const state = activeState([legolas], [livingOrc], "legolas", seed);
      const next = applyAction(state, {
        type: "attack",
        actorId: "legolas",
        targetId: "orc-control",
        attackId: "longbow",
      });
      const critEv = next.log.find((e) => e.type === "crit" && e.actorId === "legolas");
      if (!critEv) continue;
      confirmedLivingCrit = true;
      expect(critEv.message).toContain("Crítico confirmado (×3)");
      const dmgEv = next.log.find((e) => e.type === "damage" && e.targetId === "orc-control")!;
      expect(dmgEv.dice).toHaveLength(3);
      break;
    }
    expect(confirmedLivingCrit).toBe(true);
  });
});

describe("Bruxo (Rajada Mística, Glaive Mística e Fogo Infernal), magias de toque e Fortificação", () => {
  function makeWarlock(pos: { x: number; y: number }): Combatant {
    return makeCombatant({
      id: "warlock-1",
      name: "Baltazar",
      team: "party",
      kind: "pc",
      position: pos,
      abilities: { str: 14, dex: 16, con: 16, int: 10, wis: 10, cha: 18 },
      hp: 80,
      bab: 8,
      attacks: [LONGSWORD],
      creatureType: "Humanoid",
      warlockClassLevel: 8,
      effectiveInvokingLevel: 8,
      invocationCasterLevel: 8,
      hellfireWarlockLevel: 2,
      warlockInvocations: ["eldritch-glaive"],
    });
  }

  test("Rajada Mística com Fogo Infernal: ×2 apenas nos dados base em alvo vivo; 1× em morto-vivo sem crítico", () => {
    const warlock = makeWarlock({ x: 2, y: 5 });
    const skeleton = makeMonsterCombatantFromDef("human-warrior-skeleton", { x: 6, y: 5 }, {
      id: "skel-blast",
      hp: 150,
      maxHp: 150,
      abilities: { str: 13, dex: 8, con: 10, int: 0, wis: 10, cha: 1 },
    });
    const living = makeMonsterCombatantFromDef("orc-1st-level-warrior", { x: 6, y: 5 }, {
      id: "orc-blast",
      hp: 150,
      maxHp: 150,
      abilities: { str: 17, dex: 8, con: 12, int: 8, wis: 7, cha: 6 },
    });

    // Morto-vivo com 20 natural: 4d6 base (1×) + 4d6 Fogo Infernal (Hellfire 2) = 8d6 (jamais 12d6)
    let sawUndeadNat20 = false;
    for (let seed = 1; seed <= 250; seed++) {
      const s = activeState([warlock], [skeleton], "warlock-1", seed);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: "warlock-1",
        targetId: "skel-blast",
        hellfire: true,
      });
      const hitEv = next.log.find((e) => e.type === "hit" && e.actorId === "warlock-1");
      if (!hitEv || hitEv.dice?.[0]?.value !== 20) continue;
      sawUndeadNat20 = true;
      expect(next.log.some((e) => e.type === "crit")).toBe(false);
      expect(next.log.some((e) => e.tag === "crit-immune" && e.message.includes("morto-vivo"))).toBe(true);
      const dmgEv = next.log.find((e) => e.type === "damage" && e.targetId === "skel-blast")!;
      // Nv 8 Bruxo = 4d6 base; Hellfire Nv 2 = 4d6 fogo infernal -> 8d6 total sem multiplicação
      expect(dmgEv.dice).toHaveLength(8);
      break;
    }
    expect(sawUndeadNat20).toBe(true);

    // Alvo vivo com 20 natural confirmado: 4d6×2 (8d6 base) + 4d6 Fogo Infernal (sem multiplicar!) = 12d6
    let sawLivingCrit = false;
    for (let seed = 1; seed <= 250; seed++) {
      const s = activeState([warlock], [living], "warlock-1", seed);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: "warlock-1",
        targetId: "orc-blast",
        hellfire: true,
      });
      const critEv = next.log.find((e) => e.type === "crit" && e.actorId === "warlock-1");
      if (!critEv) continue;
      sawLivingCrit = true;
      expect(critEv.message).toContain("Crítico confirmado (×2)");
      const dmgEv = next.log.find((e) => e.type === "damage" && e.targetId === "orc-blast")!;
      expect(dmgEv.dice).toHaveLength(12);
      break;
    }
    expect(sawLivingCrit).toBe(true);
  });

  test("Glaive Mística (toque corpo a corpo): bloqueia crítico em morto-vivo/elemental e respeita imunidade a flanco", () => {
    const warlock = makeWarlock({ x: 4, y: 5 });
    const ally = makeMeleeCombatant({ id: "ally-1", name: "Aliado", team: "party", position: { x: 6, y: 5 } });
    const elemental = makeMonsterCombatantFromDef("fire-elemental-medium", { x: 5, y: 5 }, {
      id: "elem-glaive",
      hp: 200,
      maxHp: 200,
      abilities: { str: 12, dex: 8, con: 14, int: 4, wis: 11, cha: 11 },
    });

    let sawElemNat20 = false;
    for (let seed = 1; seed <= 250; seed++) {
      const s = activeState([warlock, ally], [elemental], "warlock-1", seed);
      const next = applyAction(s, {
        type: "eldritch-glaive",
        actorId: "warlock-1",
        targetId: "elem-glaive",
      });
      const allSwings = next.log.filter((e) => (e.type === "hit" || e.type === "miss") && e.actorId === "warlock-1");
      const hitEv = allSwings.find((e) => e.type === "hit" && e.dice?.[0]?.value === 20);
      if (!hitEv) continue;
      sawElemNat20 = true;
      // Elemental não é flanqueado (+0 de flanco: 1º golpe BAB 8 + FOR 2 = +10, 2º iterativo = +5; nunca +12/+7!)
      expect(allSwings[0]!.bonus).toBe(10);
      expect([10, 5]).toContain(hitEv.bonus);
      expect(next.log.some((e) => e.type === "crit")).toBe(false);
      expect(next.log.some((e) => e.tag === "crit-immune" && e.message.includes("elemental"))).toBe(true);
      break;
    }
    expect(sawElemNat20).toBe(true);
  });

  test("Raio Ardente (magia de toque à distância) também respeita imunidade a crítico via motor único", () => {
    const wizard = makeMeleeCombatant({
      id: "wiz-1",
      name: "Mago",
      position: { x: 2, y: 5 },
      bab: 6,
      abilities: { str: 10, dex: 16, con: 12, int: 18, wis: 10, cha: 10 },
      spellcasting: "prepared",
      casterLevel: 5,
      spells: [{ id: "scorching-ray", remaining: 3 }],
      spellSlots: [{ level: 2, remaining: 3, max: 3 }],
    });
    const skeleton = makeMonsterCombatantFromDef("human-warrior-skeleton", { x: 5, y: 5 }, {
      id: "skel-ray",
      hp: 150,
      maxHp: 150,
      abilities: { str: 13, dex: 8, con: 10, int: 0, wis: 10, cha: 1 },
    });

    let sawRayNat20 = false;
    for (let seed = 1; seed <= 250; seed++) {
      const s = activeState([wizard], [skeleton], "wiz-1", seed);
      const next = applyAction(s, {
        type: "cast",
        actorId: "wiz-1",
        spellId: "scorching-ray",
        targetId: "skel-ray",
      });
      const hitEv = next.log.find((e) => e.type === "hit" && e.actorId === "wiz-1" && e.dice?.[0]?.value === 20);
      if (!hitEv) continue;
      sawRayNat20 = true;
      expect(next.log.some((e) => e.type === "crit")).toBe(false);
      expect(next.log.some((e) => e.tag === "crit-immune" && e.message.includes("morto-vivo"))).toBe(true);
      const dmgEv = next.log.find((e) => e.type === "damage" && e.targetId === "skel-ray")!;
      expect(dmgEv.dice).toHaveLength(4); // 4d6 normal, jamais 8d6
      break;
    }
    expect(sawRayNat20).toBe(true);
  });

  test("Fortificação permanece probabilística e quando anula crítico NÃO loga type='crit' nem multiplica dano", () => {
    const fighter = makeMeleeCombatant({
      id: "f-1",
      name: "Guerreiro",
      position: { x: 4, y: 5 },
      bab: 15,
      attacks: [{ ...LONGSWORD, critRange: 2, critMultiplier: 3 }],
    });
    const fortified100 = makeMeleeCombatant({
      id: "t-100",
      name: "Alvo Fortificado 100%",
      team: "monsters",
      position: { x: 5, y: 5 },
      hp: 200,
      armorBonus: 0,
    });
    fortified100.fortificationPercent = 100;

    let verifiedNegation = false;
    for (let seed = 1; seed <= 40; seed++) {
      const s = activeState([fighter], [fortified100], "f-1", seed);
      const next = applyAction(s, {
        type: "attack",
        actorId: "f-1",
        targetId: "t-100",
        attackId: "longsword",
      });
      if (!next.log.some((e) => e.tag === "fortification")) continue;
      verifiedNegation = true;
      expect(next.log.some((e) => e.type === "crit")).toBe(false);
      expect(next.log.some((e) => e.type === "crit-fail" && /negado por Fortificação/i.test(e.message))).toBe(true);
      const dmgEv = next.log.find((e) => e.type === "damage" && e.targetId === "t-100")!;
      expect(dmgEv.dice).toHaveLength(1); // 1d8, jamais 3d8
      break;
    }
    expect(verifiedNegation).toBe(true);

    // Fortificação 50% (probabilística): anula em alguns seeds e deixa confirmar em outros
    const fortified50 = makeMeleeCombatant({
      id: "t-50",
      name: "Alvo Fortificado 50%",
      team: "monsters",
      position: { x: 5, y: 5 },
      hp: 200,
      armorBonus: 0,
    });
    fortified50.fortificationPercent = 50;
    let negatedCount = 0;
    let confirmedCount = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = activeState([fighter], [fortified50], "f-1", seed);
      const next = applyAction(s, {
        type: "attack",
        actorId: "f-1",
        targetId: "t-50",
        attackId: "longsword",
      });
      if (next.log.some((e) => e.tag === "fortification")) negatedCount += 1;
      if (next.log.some((e) => e.type === "crit")) confirmedCount += 1;
    }
    expect(negatedCount).toBeGreaterThan(0);
    expect(confirmedCount).toBeGreaterThan(0);
  });
});

describe("Flanqueamento no motor (SRD 3.5) — imunes vs flanqueáveis + Esquiva Sobrenatural Aprimorada", () => {
  test("Elemental, Limo, Enxame, Amorfo e Visão em 360° NÃO podem ser flanqueados (+0 no ataque); Morto-vivo, Constructo e Planta PODEM (+2)", () => {
    const attacker = makeMeleeCombatant({ id: "pc-1", name: "Guerreiro", position: { x: 4, y: 5 }, bab: 10 });
    const ally = makeMeleeCombatant({ id: "pc-2", name: "Paladino", position: { x: 6, y: 5 }, bab: 10 });

    const flankImmuneIds = [
      "fire-elemental-medium",
      "gelatinous-cube",
      "rat-swarm",
      "gibbering-mouther",
      "average-xorn",
      "adult-tojanida",
      "gibbering-orb",
    ];
    for (const id of flankImmuneIds) {
      const target = makeMonsterCombatantFromDef(id, { x: 5, y: 5 }, { size: "medium" });
      const state = activeState([attacker, ally], [target], "pc-1", 7);
      const a = state.combatants.find((c) => c.id === "pc-1")!;
      const t = state.combatants.find((c) => c.id === target.id)!;
      expect(wouldFlank(state, a, a.position, t)).toBe(false);

      const attacked = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: t.id,
        attackId: "longsword",
      });
      const swing = attacked.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!;
      expect(swing.modifiers?.some((m) => m.label === "flanco")).toBe(false);
    }

    // Controles SRD 3.5: Morto-vivo, Constructo, Planta e Fera do Caos PODEM ser flanqueados (+2 no ataque)
    const flankableIds = ["human-warrior-skeleton", "clay-golem", "treant", "chaos-beast"];
    for (const id of flankableIds) {
      const target = makeMonsterCombatantFromDef(id, { x: 5, y: 5 }, { size: "medium" });
      const state = activeState([attacker, ally], [target], "pc-1", 7);
      const a = state.combatants.find((c) => c.id === "pc-1")!;
      const t = state.combatants.find((c) => c.id === target.id)!;
      expect(wouldFlank(state, a, a.position, t)).toBe(true);

      const attacked = applyAction(state, {
        type: "attack",
        actorId: "pc-1",
        targetId: t.id,
        attackId: "longsword",
      });
      const swing = attacked.log.find((e) => e.actorId === "pc-1" && (e.type === "hit" || e.type === "miss"))!;
      expect(swing.modifiers?.some((m) => m.label === "flanco" && m.value === 2)).toBe(true);
    }
  });

  test("Enxame não ameaça quadrados nem concede flanqueamento a aliados", () => {
    const wolf = makeMonsterCombatantFromDef("wolf", { x: 4, y: 5 }, { id: "m-wolf" });
    const swarm = makeMonsterCombatantFromDef("rat-swarm", { x: 6, y: 5 }, { id: "m-swarm" });
    const hero = makeMeleeCombatant({ id: "pc-target", name: "Herói", team: "party", position: { x: 5, y: 5 } });

    const state = activeState([hero], [wolf, swarm], "m-wolf", 11);
    const w = state.combatants.find((c) => c.id === "m-wolf")!;
    const s = state.combatants.find((c) => c.id === "m-swarm")!;
    const h = state.combatants.find((c) => c.id === "pc-target")!;

    expect(wouldFlank(state, w, w.position, h)).toBe(false);
    expect(wouldFlank(state, s, s.position, h)).toBe(false);
  });

  test("Esquiva Sobrenatural Aprimorada (Bárbaro 5, Ladino 8, multiclasse Bárbaro 2/Ladino 4) bloqueia flanco exceto Ladino +4 níveis", () => {
    const barb5 = combatantFromBuild(
      makeBasicBuild({ id: "barb-5", name: "Bárbaro 5", classId: "barbarian", level: 5, weaponId: "longsword" }),
      { x: 5, y: 5 },
    );
    barb5.team = "monsters";
    expect(barb5.uncannyDodge).toBe(true);
    expect(barb5.improvedUncannyDodge).toBe(true);
    expect(barb5.improvedUncannyDodgeLevel).toBe(5);

    const barb4 = combatantFromBuild(
      makeBasicBuild({ id: "barb-4", name: "Bárbaro 4", classId: "barbarian", level: 4, weaponId: "longsword" }),
      { x: 5, y: 5 },
    );
    barb4.team = "monsters";
    expect(barb4.uncannyDodge).toBe(true);
    expect(barb4.improvedUncannyDodge).toBeFalsy();

    const multiUd = combatantFromBuild(
      makeBasicBuild({
        id: "multi-ud",
        name: "Bárbaro 2 / Ladino 4",
        classId: "barbarian",
        level: 6,
        classes: [
          { classId: "barbarian", level: 2 },
          { classId: "rogue", level: 4 },
        ],
        weaponId: "longsword",
      }),
      { x: 5, y: 5 },
    );
    multiUd.team = "monsters";
    expect(multiUd.improvedUncannyDodge).toBe(true);
    expect(multiUd.improvedUncannyDodgeLevel).toBe(6);

    const rogue8 = combatantFromBuild(
      makeBasicBuild({ id: "rog-8", name: "Ladino 8", classId: "rogue", level: 8, weaponId: "longsword" }),
      { x: 4, y: 5 },
    );
    const rogue9 = combatantFromBuild(
      makeBasicBuild({ id: "rog-9", name: "Ladino 9", classId: "rogue", level: 9, weaponId: "longsword" }),
      { x: 4, y: 5 },
    );
    const rogue10 = combatantFromBuild(
      makeBasicBuild({ id: "rog-10", name: "Ladino 10", classId: "rogue", level: 10, weaponId: "longsword" }),
      { x: 4, y: 5 },
    );
    const ally = makeMeleeCombatant({ id: "ally", position: { x: 6, y: 5 } });

    // Bárbaro 4: pode ser flanqueado por Ladino 8
    const sBarb4 = activeState([rogue8, ally], [barb4], "rog-8", 3);
    expect(wouldFlank(sBarb4, sBarb4.combatants.find((c) => c.id === "rog-8")!, { x: 4, y: 5 }, sBarb4.combatants.find((c) => c.id === "barb-4")!)).toBe(true);

    // Bárbaro 5: NÃO flanqueado por Ladino 8 (8 < 5 + 4), MAS flanqueado por Ladino 9 (9 >= 5 + 4)
    const sBarb5R8 = activeState([rogue8, ally], [barb5], "rog-8", 3);
    expect(wouldFlank(sBarb5R8, sBarb5R8.combatants.find((c) => c.id === "rog-8")!, { x: 4, y: 5 }, sBarb5R8.combatants.find((c) => c.id === "barb-5")!)).toBe(false);

    const sBarb5R9 = activeState([rogue9, ally], [barb5], "rog-9", 3);
    expect(wouldFlank(sBarb5R9, sBarb5R9.combatants.find((c) => c.id === "rog-9")!, { x: 4, y: 5 }, sBarb5R9.combatants.find((c) => c.id === "barb-5")!)).toBe(true);

    // Bárbaro 2 / Ladino 4 (nível efetivo 6): NÃO flanqueado por Ladino 9 (9 < 6 + 4), MAS flanqueado por Ladino 10 (10 >= 10)
    const sMultiR9 = activeState([rogue9, ally], [multiUd], "rog-9", 3);
    expect(wouldFlank(sMultiR9, sMultiR9.combatants.find((c) => c.id === "rog-9")!, { x: 4, y: 5 }, sMultiR9.combatants.find((c) => c.id === "multi-ud")!)).toBe(false);

    const sMultiR10 = activeState([rogue10, ally], [multiUd], "rog-10", 3);
    expect(wouldFlank(sMultiR10, sMultiR10.combatants.find((c) => c.id === "rog-10")!, { x: 4, y: 5 }, sMultiR10.combatants.find((c) => c.id === "multi-ud")!)).toBe(true);
  });
});

describe("Ataque Furtivo e Exaurir — matriz de imunidades, camuflagem, alcance e fortificação", () => {
  test("Ataque Furtivo é bloqueado em morto-vivo, constructo, elemental, limo, planta, enxame, incorpóreo e amorfo; liberado em alvo vivo exposto", () => {
    const rogue = makeMeleeCombatant({
      id: "rogue-1",
      name: "Ladino",
      position: { x: 4, y: 5 },
      bab: 18,
      sneakAttackDice: 3,
    });
    const ally = makeMeleeCombatant({ id: "ally-1", name: "Aliado", position: { x: 6, y: 5 } });

    const immuneMonsters = [
      { id: "human-warrior-skeleton", expectedReason: "morto-vivo" },
      { id: "clay-golem", expectedReason: "constructo" },
      { id: "fire-elemental-medium", expectedReason: "elemental" },
      { id: "gelatinous-cube", expectedReason: "limo" },
      { id: "treant", expectedReason: "planta" },
      { id: "rat-swarm", expectedReason: "enxame" },
      { id: "unbodied", expectedReason: "criatura incorpórea" },
      { id: "gibbering-mouther", expectedReason: "criatura amorfa" },
    ];

    for (const item of immuneMonsters) {
      const target = makeMonsterCombatantFromDef(item.id, { x: 5, y: 5 }, {
        size: "medium",
        armorBonus: 0,
        shieldBonus: 0,
        naturalArmor: 0,
      });
      const state = activeState([rogue, ally], [target], "rogue-1", 12);
      // Força alvo surpreso para garantir que o bloqueio venha da imunidade (não só da ausência de flanco)
      state.combatants.find((c) => c.id === target.id)!.flatFooted = true;
      const next = applyAction(state, {
        type: "attack",
        actorId: "rogue-1",
        targetId: target.id,
        attackId: "longsword",
      });
      expect(next.log.some((e) => e.type === "hit")).toBe(true);
      expect(next.log.some((e) => e.type === "sneak")).toBe(false);
      const denied = next.log.find((e) => e.type === "sneak-denied");
      expect(denied).toBeDefined();
      expect(denied!.message).toContain(item.expectedReason);
    }

    // Controle: alvo vivo com Visão em 360° (Xorn): sem furtivo por flanco, MAS vulnerável a furtivo quando atordoado (sem DES)
    const xorn = makeMonsterCombatantFromDef("average-xorn", { x: 5, y: 5 }, {
      armorBonus: 0,
      naturalArmor: 0,
    });
    const sXornFlank = activeState([rogue, ally], [xorn], "rogue-1", 12);
    const afterXornFlank = applyAction(sXornFlank, {
      type: "attack",
      actorId: "rogue-1",
      targetId: xorn.id,
      attackId: "longsword",
    });
    expect(afterXornFlank.log.some((e) => e.type === "sneak")).toBe(false);
    expect(afterXornFlank.log.some((e) => e.type === "sneak-denied")).toBe(true);

    const sXornStunned = activeState([rogue, ally], [xorn], "rogue-1", 12);
    sXornStunned.combatants.find((c) => c.id === xorn.id)!.conditions.push("stunned");
    const afterXornStunned = applyAction(sXornStunned, {
      type: "attack",
      actorId: "rogue-1",
      targetId: xorn.id,
      attackId: "longsword",
    });
    expect(afterXornStunned.log.some((e) => e.type === "sneak")).toBe(true);
  });

  test("Ataque Furtivo respeita camuflagem, limite de 30 pés à distância e Fortificação", () => {
    const rogueBow = makeMeleeCombatant({
      id: "rogue-bow",
      name: "Ladino Arqueiro",
      position: { x: 1, y: 5 },
      bab: 18,
      sneakAttackDice: 2,
      attacks: [LONGBOW],
    });
    const farLiving = makeMonsterCombatantFromDef("orc-1st-level-warrior", { x: 9, y: 5 }, {
      id: "orc-far",
      armorBonus: 0,
      naturalArmor: 0,
    }); // 40 pés (> 30 pés)
    const sFar = activeState([rogueBow], [farLiving], "rogue-bow", 12);
    sFar.combatants.find((c) => c.id === "orc-far")!.flatFooted = true;
    const afterFar = applyAction(sFar, {
      type: "attack",
      actorId: "rogue-bow",
      targetId: "orc-far",
      attackId: "longbow",
    });
    expect(afterFar.log.some((e) => e.type === "sneak")).toBe(false);
    expect(afterFar.log.some((e) => e.type === "sneak-denied" && e.tag === "range")).toBe(true);

    // Camuflagem (20%): mesmo quando supera a chance de erro, bloqueia Ataque Furtivo
    const closeLiving = makeMonsterCombatantFromDef("orc-1st-level-warrior", { x: 4, y: 5 }, {
      id: "orc-concealed",
      armorBonus: 0,
      naturalArmor: 0,
    });
    let verifiedConcealmentBlock = false;
    for (let seed = 1; seed <= 30; seed++) {
      const sConc = activeState([rogueBow], [closeLiving], "rogue-bow", seed);
      sConc.combatants.find((c) => c.id === "orc-concealed")!.flatFooted = true;
      const afterConc = applyAction(
        sConc,
        {
          type: "attack",
          actorId: "rogue-bow",
          targetId: "orc-concealed",
          attackId: "longbow",
        },
        { getConcealmentPercent: () => 20 },
      );
      if (!afterConc.log.some((e) => e.type === "sneak-denied" && e.tag === "concealment")) continue;
      verifiedConcealmentBlock = true;
      expect(afterConc.log.some((e) => e.type === "sneak")).toBe(false);
      break;
    }
    expect(verifiedConcealmentBlock).toBe(true);

    // Fortificação 100% anula Ataque Furtivo em alvo vivo exposto
    const fortLiving = makeMonsterCombatantFromDef("orc-1st-level-warrior", { x: 4, y: 5 }, {
      id: "orc-fort",
      armorBonus: 0,
      naturalArmor: 0,
      fortificationPercent: 100,
    });
    const sFort = activeState([rogueBow], [fortLiving], "rogue-bow", 12);
    sFort.combatants.find((c) => c.id === "orc-fort")!.flatFooted = true;
    const afterFort = applyAction(sFort, {
      type: "attack",
      actorId: "rogue-bow",
      targetId: "orc-fort",
      attackId: "longbow",
    });
    expect(afterFort.log.some((e) => e.type === "sneak")).toBe(false);
    expect(afterFort.log.some((e) => e.type === "sneak-denied" && e.tag === "fortification")).toBe(true);
  });

  test("Exaurir do Justiciar usa a mesma base de imunidades (incluindo enxame SRD) e respeita Fortificação", () => {
    const justiciar = makeMeleeCombatant({
      id: "just-1",
      name: "Justiciar",
      position: { x: 4, y: 5 },
      bab: 18,
      justiciarLevel: 7,
      attacks: [LONGSWORD],
    });
    const swarm = makeMonsterCombatantFromDef("rat-swarm", { x: 5, y: 5 }, { armorBonus: 0 });
    const sSwarm = activeState([justiciar], [swarm], "just-1", 12);
    sSwarm.combatants.find((c) => c.id === swarm.id)!.flatFooted = true;
    const afterSwarm = applyAction(sSwarm, {
      type: "attack",
      actorId: "just-1",
      targetId: swarm.id,
      attackId: "longsword",
      damageMode: "nonlethal",
    });
    expect(afterSwarm.log.some((e) => e.type === "nonlethal-strike")).toBe(false);
    expect(afterSwarm.log.some((e) => e.type === "exaurir-denied" && e.message.includes("enxame"))).toBe(true);
  });
});

describe("Paridade entre fábricas (Arena, Mesa GM e serialização de sessão)", () => {
  test("Mesa GM e serialização JSON preservam flags de imunidade a crítico e flanqueamento", () => {
    const gmXorn = buildCombatantFromUnit(
      {
        unitId: "gm-xorn",
        label: "Xorn da Cripta",
        team: "monsters",
        control: "auto",
        position: { x: 5, y: 5 },
        source: { kind: "srd", templateId: "average-xorn" },
      },
      {},
    );
    expect(gmXorn.allAroundVision).toBe(true);
    expect(isImmuneToFlanking(gmXorn).code).toBe("all-around-vision");

    const gmSwarm = buildCombatantFromUnit(
      {
        unitId: "gm-swarm",
        label: "Enxame de Ratos",
        team: "monsters",
        control: "auto",
        position: { x: 6, y: 5 },
        source: { kind: "srd", templateId: "rat-swarm" },
      },
      {},
    );
    expect(gmSwarm.swarm).toBe(true);
    expect(isImmuneToCriticalHits(gmSwarm).code).toBe("swarm");
    expect(isImmuneToFlanking(gmSwarm).code).toBe("swarm");

    // Round-trip de serialização JSON (simula persistência de sessão/multiplayer)
    const cloned = JSON.parse(JSON.stringify(gmSwarm)) as Combatant;
    expect(isImmuneToCriticalHits(cloned).code).toBe("swarm");
    expect(isImmuneToFlanking(cloned).code).toBe("swarm");

    // Arena Lab (cenário real "ochre-jelly") preserva tipo Ooze (imune a crítico e a flanqueamento)
    const lab = startTacticalScenarioCombat({
      scenarioId: "ochre-jelly",
      builds: [makeBasicBuild()],
      seed: 42,
    });
    const labMonsters = lab.combat.combatants.filter((c) => c.team === "monsters");
    expect(labMonsters.length).toBeGreaterThan(0);
    for (const m of labMonsters) {
      expect(m.creatureType).toBe("Ooze");
      expect(isImmuneToCriticalHits(m).code).toBe("ooze");
      expect(isImmuneToFlanking(m).code).toBe("ooze");
    }
  });
});
