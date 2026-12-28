// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionBar } from "@/components/arena/ActionBar";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  applyAction,
  getLegalActions,
  startCombat,
} from "@/lib/rules/combat/engine";
import { restoreRng, rollD20 } from "@/lib/rules/dice";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { grantTemporaryHp } from "@/lib/rules/temporary-hp";
import type { ArenaMap, CharacterBuild, CombatState, Combatant } from "@/lib/rules/types";
import { getSpell } from "../catalog";
import { P6_DAMAGE_SPELL_COVERAGE_MATRIX, getSpellCoverage } from "../coverage-matrix";
import {
  P6_DAMAGE_RUNTIME_SPELL_IDS,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
} from "../runtime-contract";
import { P6_BLOCKED_SPECIAL_SPELL_IDS } from "./types";

const OPEN_MAP: ArenaMap = { width: 24, height: 16, walls: [] };
const HIGH_STATS = { str: 14, dex: 16, con: 16, int: 22, wis: 22, cha: 22 };
const BASE_UNIT_ABILITIES = { str: 12, dex: 10, con: 12, int: 10, wis: 10, cha: 10 };

function makeUnit(input: {
  id: string;
  name: string;
  team: "party" | "monsters";
  position: { x: number; y: number };
  maxHp: number;
  hp?: number;
  ac?: number;
  saves?: { fort: number; ref: number; will: number };
  undead?: boolean;
  construct?: boolean;
  creatureType?: string;
  damageResistances?: Combatant["damageResistances"];
  damageImmunities?: Combatant["damageImmunities"];
  spellResistance?: number;
  ownerId?: string;
  conditions?: Combatant["conditions"];
  activeEffects?: Combatant["activeEffects"];
  abilityDamage?: Combatant["abilityDamage"];
}): Combatant {
  const unit = makeCombatant({
    id: input.id,
    name: input.name,
    team: input.team,
    position: input.position,
    hp: input.maxHp,
    armorBonus: Math.max(0, (input.ac ?? 12) - 10),
    abilities: BASE_UNIT_ABILITIES,
    bab: 5,
    attacks: [],
    speed: 30,
    ...(input.undead !== undefined ? { undead: input.undead } : {}),
    ...(input.construct !== undefined ? { construct: input.construct } : {}),
    ...(input.creatureType !== undefined ? { creatureType: input.creatureType } : {}),
    ...(input.damageResistances ? { damageResistances: input.damageResistances } : {}),
    ...(input.damageImmunities ? { damageImmunities: input.damageImmunities } : {}),
    ...(input.spellResistance !== undefined ? { spellResistance: input.spellResistance } : {}),
    ...(input.ownerId ? { ownerId: input.ownerId } : {}),
  });
  unit.saves = input.saves ?? { fort: 2, ref: 2, will: 2 };
  if (input.hp !== undefined) unit.hp = input.hp;
  if (input.conditions) unit.conditions = [...input.conditions];
  if (input.activeEffects) unit.activeEffects = [...input.activeEffects];
  if (input.abilityDamage) unit.abilityDamage = { ...input.abilityDamage };
  return unit;
}

function makePreparedCasterBuild(input: {
  id: string;
  name: string;
  classId: string;
  level?: number;
  preparedSpells?: Record<string, string[]>;
  domainPreparedSpells?: Record<string, string>;
  domains?: string[];
  ownerId?: string;
}): CharacterBuild {
  return {
    id: input.id,
    name: input.name,
    raceId: "human",
    classId: input.classId,
    level: input.level ?? 17,
    alignment: "LB",
    deityId: input.classId === "cleric" ? "pelor" : undefined,
    domains: input.domains ?? (input.classId === "cleric" ? ["domain:sun", "domain:destruction"] : undefined),
    baseScores: HIGH_STATS,
    levelScores: { int: 0, wis: 0 },
    skillRanks: { concentration: 20 },
    feats: ["toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 136000,
    goldCp: 0,
    ownerId: input.ownerId ?? "p6-tester",
    grimoire: {
      preparedSpells: input.preparedSpells ?? {},
      domainPreparedSpells: input.domainPreparedSpells ?? {},
      revision: 1,
    },
  };
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((entry) => entry.id === actorId);
  if (idx < 0) throw new Error(`Ator ${actorId} fora da iniciativa`);
  return { ...state, turnIndex: idx };
}

function finishInteractiveInitiative(state: CombatState, nowMs = 1500): CombatState {
  let st = state;
  while (st.interactiveRolls?.phase === "initiative" && st.interactiveRolls.pending.length > 0) {
    const req = st.interactiveRolls.pending[0]!;
    st = applyAction(
      st,
      { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
      { nowMs },
    );
  }
  return st;
}

describe("P6-DANO — Integração serial runtime (11 IDs reais + limites honestos)", () => {
  test("registra exatamente os 11 IDs compatíveis preservando badge `reference` e mantém meteor-swarm e 5 especiais fora do runtime", () => {
    expect(P6_DAMAGE_RUNTIME_SPELL_IDS).toHaveLength(11);
    for (const id of P6_DAMAGE_RUNTIME_SPELL_IDS) {
      expect(isSpellRuntimeExecutable(id)).toBe(true);
      expect(isSpellCastActionExecutable(id)).toBe(true);
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
      expect(resolveCompendiumEntry(id, "spell").support).toBe("reference");
      expect(getSpell(id).support).toBe("reference");
      expect(P6_DAMAGE_SPELL_COVERAGE_MATRIX[id]?.limitationsPt).toBeTruthy();
      expect(getSpellCoverage(id)?.catalogSupport).toBe("reference");
    }

    // Aliases PT/EN canônicos dos 11 IDs
    expect(canonicalizeSpellId("raio-polar")).toBe("polar-ray");
    expect(canonicalizeSpellId("luz-abrasadora")).toBe("searing-light");
    expect(canonicalizeSpellId("grito")).toBe("shout");
    expect(canonicalizeSpellId("grito-maior")).toBe("shout-greater");
    expect(canonicalizeSpellId("explosao-solar")).toBe("sunburst");
    expect(canonicalizeSpellId("bola-de-fogo-controlavel")).toBe("delayed-blast-fireball");
    expect(canonicalizeSpellId("murchar-horrendo")).toBe("horrid-wilting");
    expect(canonicalizeSpellId("doenca-plena")).toBe("harm");
    expect(canonicalizeSpellId("infligir-ferimentos-minimos")).toBe("inflict-minor-wounds");
    expect(canonicalizeSpellId("esfera-congelante")).toBe("freezing-sphere");
    expect(canonicalizeSpellId("praga")).toBe("blight");

    // `meteor-swarm` (aguarda seletor de 4 esferas) e as 5 especiais bloqueadas permanecem fora do runtime
    for (const unintegratedId of ["meteor-swarm", ...P6_BLOCKED_SPECIAL_SPELL_IDS]) {
      expect(isSpellRuntimeExecutable(unintegratedId)).toBe(false);
      expect(isSpellCastActionExecutable(unintegratedId)).toBe(false);
      expect(getHonestCatalogSupportForSpell(unintegratedId)).toBe("reference");
    }
  });

  test("polar-ray e searing-light: débito exato de slot/domínio, dano mágico/frio, RM interativa P3 e imunidade elemental", () => {
    const wiz = combatantFromBuild(
      makePreparedCasterBuild({
        id: "wiz-p6",
        name: "Mago P6",
        classId: "wizard",
        level: 17,
        preparedSpells: { "wizard:8": ["polar-ray", "polar-ray"] },
      }),
      { x: 2, y: 4 },
    );
    const cleric = combatantFromBuild(
      makePreparedCasterBuild({
        id: "clr-p6",
        name: "Clérigo Sol",
        classId: "cleric",
        level: 12,
        domains: ["domain:sun", "domain:destruction"],
        preparedSpells: { "cleric:3": ["searing-light"] },
        domainPreparedSpells: { "cleric:3": "searing-light" },
      }),
      { x: 2, y: 6 },
    );
    const vampire = makeUnit({
      id: "vamp-1",
      name: "Vampiro",
      team: "monsters",
      position: { x: 6, y: 6 },
      maxHp: 200,
      ac: 10,
      undead: true,
      creatureType: "undead (vampire)",
      damageResistances: { fire: 30 },
      spellResistance: 18,
    });
    const frostTarget = makeUnit({
      id: "foe-cold",
      name: "Ogro",
      team: "monsters",
      position: { x: 6, y: 4 },
      maxHp: 220,
      ac: 10,
      damageImmunities: ["cold"],
    });

    let st = finishInteractiveInitiative(
      startCombat({
        seed: 77,
        party: [wiz, cleric],
        monsters: [vampire, frostTarget],
        map: OPEN_MAP,
        interactiveRolls: { enabled: true, nowMs: 1000 },
      }),
    );
    st = forceTurn(st, wiz.id);

    // 1. Raio Polar gasta EXATAMENTE o 2º preparo escolhido e respeita imunidade a frio
    const wizActor = st.combatants.find((c) => c.id === wiz.id)!;
    const polarEntries = wizActor.preparedEntries!.filter((e) => e.spellId === "polar-ray");
    expect(polarEntries).toHaveLength(2);
    st = applyAction(
      st,
      {
        type: "cast",
        actorId: wiz.id,
        spellId: "polar-ray",
        targetId: frostTarget.id,
        preparedEntryId: polarEntries[1]!.entryId,
      },
      { nowMs: 2000 },
    );
    const wizAfter = st.combatants.find((c) => c.id === wiz.id)!;
    expect(wizAfter.preparedEntries!.find((e) => e.entryId === polarEntries[0]!.entryId)!.spent).toBe(false);
    expect(wizAfter.preparedEntries!.find((e) => e.entryId === polarEntries[1]!.entryId)!.spent).toBe(true);
    expect(wizAfter.usedStandard).toBe(true);
    expect(st.combatants.find((c) => c.id === frostTarget.id)!.hp).toBe(220);

    // 2. Searing Light pelo slot de Domínio Sol contra Vampiro com RM 18 e Resistência a Fogo 30
    st = forceTurn(st, cleric.id);
    const clrActor = st.combatants.find((c) => c.id === cleric.id)!;
    const domainEntry = clrActor.preparedEntries!.find(
      (e) => e.spellId === "searing-light" && e.domainRestricted,
    )!;
    const normalEntry = clrActor.preparedEntries!.find(
      (e) => e.spellId === "searing-light" && !e.domainRestricted,
    )!;
    st = applyAction(
      st,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "searing-light",
        targetId: vampire.id,
        preparedEntryId: domainEntry.entryId,
      },
      { nowMs: 3000 },
    );
    const clrAfter = st.combatants.find((c) => c.id === cleric.id)!;
    expect(clrAfter.preparedEntries!.find((e) => e.entryId === domainEntry.entryId)!.spent).toBe(true);
    expect(clrAfter.preparedEntries!.find((e) => e.entryId === normalEntry.entryId)!.spent).toBe(false);
    const srPending = st.interactiveRolls?.pending.filter((r) => r.kind === "spell-resistance") ?? [];
    expect(srPending).toHaveLength(1);
    expect(srPending[0]!.actorId).toBe(cleric.id);
    st = applyAction(
      st,
      { type: "resolve-roll", actorId: cleric.id, rollRequestId: srPending[0]!.id },
      { nowMs: 3200 },
    );
    expect(st.interactiveRolls?.pending.filter((r) => r.status === "pending")).toHaveLength(0);
  });

  test.each([
    ["shadow","Vampiro Sombrio",true,false,10,6],
    ["bodak","QA Renomeado",true,false,10,8],
    ["orc","QA Vivo",false,false,5,8],
    ["iron-golem","QA Constructo",false,true,5,6],
  ] as const)("Searing Light real engine: origem %s e nome %s não mudam os dados",(templateId,name,undead,construct,count,sides)=>{
    const caster=combatantFromBuild(makePreparedCasterBuild({id:"qa-cleric",name:"QA Cleric",classId:"cleric",level:13,domains:["domain:sun","domain:protection"],preparedSpells:{"cleric:3":["searing-light"]},domainPreparedSpells:{"cleric:3":"searing-light"}}),{x:2,y:2});
    const foe=makeUnit({id:"qa-foe",name,team:"monsters",position:{x:5,y:2},maxHp:300,ac:30,undead,construct,creatureType:undead?"Undead":construct?"Construct":"Humanoid",damageResistances:{fire:100}});
    foe.templateId=templateId;
    let state=forceTurn(finishInteractiveInitiative(startCombat({seed:701,party:[caster],monsters:[foe],map:OPEN_MAP,interactiveRolls:{enabled:true,nowMs:1000}})),caster.id);
    // Reproducible real d20 from canonical PRNG, non-critical. High armor
    // does not block touch AC; no real target data or result injection.
    let seed=1;while(seed<250000&&rollD20(restoreRng(seed))!==14)seed++;
    expect(seed).toBeLessThan(250000);state.rngState=seed;
    const entry=state.combatants.find(c=>c.id===caster.id)!.preparedEntries!.find(e=>e.domainRestricted&&e.spellId==="searing-light")!;
    state=applyAction(state,{type:"cast",actorId:caster.id,targetId:foe.id,spellId:"searing-light",preparedEntryId:entry.entryId},{nowMs:2000});
    const damage=state.log.filter(e=>e.type==="damage"&&e.targetId===foe.id).at(-1);
    expect(damage?.dice).toHaveLength(count);expect(damage?.dice?.every(d=>d.sides===sides)).toBe(true);
    expect(state.combatants.find(c=>c.id===foe.id)!.hp).toBeLessThan(300);
    expect(state.log.filter(e=>e.type==="hit"&&e.targetId===foe.id).at(-1)?.attackKind).toBe("ranged-touch");
    expect(state.combatants.find(c=>c.id===caster.id)!.preparedEntries!.filter(e=>e.spellId==="searing-light"&&e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
  });

  test("shout e shout-greater: cone 3D atinge aliados, bloqueado por Silêncio no trajeto, mortos-vivos/construtos rolam Fortitude e TR humano aplica surdez/atordoamento", () => {
    const bard = combatantFromBuild(
      makePreparedCasterBuild({
        id: "wiz-shout",
        name: "Evocador",
        classId: "wizard",
        level: 15,
        preparedSpells: { "wizard:4": ["shout"], "wizard:8": ["shout-greater"] },
      }),
      { x: 2, y: 4 },
    );
    const allyHuman = combatantFromBuild(
      makePreparedCasterBuild({
        id: "ally-pc",
        name: "Aliado PC",
        classId: "fighter",
        level: 10,
        ownerId: "player-2",
      }),
      { x: 4, y: 4 },
    );
    const golem = makeUnit({
      id: "golem-1",
      name: "Golem de Ferro",
      team: "monsters",
      position: { x: 5, y: 4 },
      maxHp: 180,
      construct: true,
      creatureType: "construct",
      saves: { fort: 2, ref: 2, will: 2 },
    });
    const behindSilence = makeUnit({
      id: "foe-silenced",
      name: "Arqueiro Silenciado",
      team: "monsters",
      position: { x: 7, y: 4 },
      maxHp: 90,
    });

    let st = finishInteractiveInitiative(
      startCombat({
        seed: 19,
        party: [bard, allyHuman],
        monsters: [golem, behindSilence],
        map: OPEN_MAP,
        interactiveRolls: { enabled: true, nowMs: 1000 },
      }),
    );
    st = forceTurn(st, bard.id);
    // Zona de Silêncio em (6,4) bloqueia o trajeto do cone até behindSilence em (7,4), mas não até allyHuman/golem
    st.zones = [
      {
        id: "zone-silence-block",
        kind: "silence",
        cells: ["6,4"],
        expiresRound: st.round + 5,
        sourceActorId: "other",
        spellId: "silence",
        dispellable: true,
      },
    ];

    st = applyAction(
      st,
      { type: "cast", actorId: bard.id, spellId: "shout-greater", targetId: golem.id },
      { nowMs: 2000 },
    );

    // 1. Alvo atrás do Silêncio foi bloqueado pelo trajeto sônico
    expect(st.combatants.find((c) => c.id === behindSilence.id)!.hp).toBe(90);
    expect(st.log.some((e) => e.tag === "silence-blocked-sonic" && e.targetId === behindSilence.id)).toBe(true);

    // 2. Golem (construct) rolou Fortitude normalmente (affectsObjects: true), sofreu dano sônico,
    //    e sendo imune a atordoamento NÃO ficou atordoado!
    const golemAfter = st.combatants.find((c) => c.id === golem.id)!;
    expect(golemAfter.hp).toBeLessThan(180);
    expect(st.log.some((e) => e.type === "save" && e.targetId === golem.id && e.saveType === "fort")).toBe(true);
    expect(golemAfter.conditions).not.toContain("stunned");

    // 3. Aliado humano no cone recebeu prompt interativo de Fortitude (jamais poupado!)
    const allySaveReq = st.interactiveRolls?.pending.find(
      (r) => r.actorId === allyHuman.id && r.kind === "save" && r.saveType === "fort",
    );
    expect(allySaveReq).toBeDefined();
    st = applyAction(
      st,
      { type: "resolve-roll", actorId: allyHuman.id, rollRequestId: allySaveReq!.id },
      { nowMs: 2500 },
    );
    const allyAfter = st.combatants.find((c) => c.id === allyHuman.id)!;
    expect(allyAfter.hp).toBeLessThan(allyAfter.maxHp);
    expect(allyAfter.conditions).toContain("deafened");
  });

  test("sunburst: dissipa Escuridão < 9º, destrói vampiro na falha ignorando Death Ward, aplica cegueira permanente não dissipável e oculta alvo escondido sem vazar", () => {
    const druid = combatantFromBuild(
      makePreparedCasterBuild({
        id: "drd-sun",
        name: "Druida Solar",
        classId: "druid",
        level: 16,
        preparedSpells: { "druid:8": ["sunburst"] },
      }),
      { x: 2, y: 4 },
    );
    const vampireWard = makeUnit({
      id: "vamp-dw",
      name: "Vampiro Protegido",
      team: "monsters",
      position: { x: 8, y: 4 },
      maxHp: 220,
      undead: true,
      creatureType: "undead (vampire)",
      saves: { fort: 0, ref: -5, will: 0 },
      activeEffects: [
        {
          id: "eff-dw",
          effectSpecId: "spell:death-ward",
          appliedRound: 1,
          conditions: [],
          grantsDeathWard: true,
          label: "Proteção contra a Morte",
        },
        {
          id: "eff-dark",
          effectSpecId: "spell:darkness",
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 100,
          remainingRounds: 100,
          spellLevel: 2,
          conditions: [],
          label: "Escuridão",
          dispellable: true,
        },
      ],
    });
    const hiddenOgre = makeUnit({
      id: "ogre-hidden",
      name: "Ogro Escondido",
      team: "monsters",
      position: { x: 9, y: 4 },
      maxHp: 180,
      saves: { fort: 0, ref: -5, will: 0 },
      ownerId: "player-hidden",
    });

    let st = finishInteractiveInitiative(
      startCombat({
        seed: 41,
        party: [druid],
        monsters: [vampireWard, hiddenOgre],
        map: OPEN_MAP,
        interactiveRolls: { enabled: true, nowMs: 1000 },
      }),
    );
    st = forceTurn(st, druid.id);

    st = applyAction(
      st,
      { type: "cast", actorId: druid.id, spellId: "sunburst", destination: { x: 8, y: 4 } },
      {
        nowMs: 2000,
        isTargetDetectable: (_a, target) => target.id !== hiddenOgre.id,
      },
    );

    const vampAfter = st.combatants.find((c) => c.id === vampireWard.id)!;
    expect(vampAfter.activeEffects?.some((e) => e.effectSpecId === "spell:darkness")).toBe(false);
    expect(vampAfter.conditions).toContain("dead");
    expect(st.interactiveRolls?.pending.some((p) => p.actorId === hiddenOgre.id)).toBe(false);
    const ogreAfter = st.combatants.find((c) => c.id === hiddenOgre.id)!;
    expect(ogreAfter.hp).toBeLessThan(180);
    const blindEff = ogreAfter.activeEffects?.find((e) => e.effectSpecId === "spell:sunburst:blinded");
    expect(blindEff).toBeDefined();
    expect(blindEff!.durationKind).toBe("permanent");
    expect(blindEff!.dispellable).toBe(false);
  });

  test("delayed-blast-fireball e freezing-sphere: explosões imediatas queimam Névoa Obscurecente e escalam 1d8/NC em elemental da água", () => {
    const wiz = combatantFromBuild(
      makePreparedCasterBuild({
        id: "wiz-aoe",
        name: "Arquimago",
        classId: "wizard",
        level: 15,
        preparedSpells: {
          "wizard:7": ["delayed-blast-fireball"],
          "wizard:6": ["freezing-sphere"],
        },
      }),
      { x: 2, y: 4 },
    );
    const waterElem = makeUnit({
      id: "water-elem",
      name: "Elemental da Água",
      team: "monsters",
      position: { x: 6, y: 4 },
      maxHp: 250,
      creatureType: "elemental (water)",
      saves: { fort: 0, ref: -5, will: 0 },
    });

    let st = forceTurn(
      startCombat({ seed: 55, party: [wiz], monsters: [waterElem], map: OPEN_MAP }),
      wiz.id,
    );
    st.zones = [
      {
        id: "mist-1",
        kind: "obscuring-mist",
        cells: ["6,4", "6,5"],
        expiresRound: st.round + 5,
        sourceActorId: waterElem.id,
        spellId: "obscuring-mist",
        obscuresVision: true,
      },
    ];

    st = applyAction(st, {
      type: "cast",
      actorId: wiz.id,
      spellId: "delayed-blast-fireball",
      destination: { x: 6, y: 4 },
    });
    expect(st.zones?.some((z) => z.kind === "obscuring-mist" && z.cells.includes("6,4"))).toBe(false);
    expect(st.combatants.find((c) => c.id === waterElem.id)!.hp).toBeLessThan(250);

    st = forceTurn(
      {
        ...st,
        combatants: st.combatants.map((c) =>
          c.id === wiz.id ? { ...c, usedStandard: false, usedMove: false } : c,
        ),
      },
      wiz.id,
    );
    st = applyAction(st, {
      type: "cast",
      actorId: wiz.id,
      spellId: "freezing-sphere",
      destination: { x: 6, y: 4 },
    });
    const coldEvent = [...st.log].reverse().find((e) => e.type === "damage" && e.targetId === waterElem.id);
    expect(coldEvent).toBeDefined();
    expect(coldEvent!.dice).toHaveLength(15);
    expect(coldEvent!.dice!.every((d) => d.sides === 8)).toBe(true);
  });

  test("horrid-wilting: multi-alvo Longo até 60 pés (rejeita > 60 pés sem gastar slot), poupa aliados, ignora Death Ward e 1d8/NC em planta", () => {
    const wiz = combatantFromBuild(
      makePreparedCasterBuild({
        id: "wiz-hw",
        name: "Necromante",
        classId: "wizard",
        level: 16,
        preparedSpells: { "wizard:8": ["horrid-wilting"] },
      }),
      { x: 1, y: 4 },
    );
    const ally = makeUnit({
      id: "ally-safe",
      name: "Aliado Poupado",
      team: "party",
      position: { x: 5, y: 4 },
      maxHp: 120,
    });
    const plantFoe = makeUnit({
      id: "treant-foe",
      name: "Ente Hostil",
      team: "monsters",
      position: { x: 6, y: 4 },
      maxHp: 260,
      creatureType: "plant",
      saves: { fort: -5, ref: 0, will: 0 },
    });
    const wardedLiving = makeUnit({
      id: "living-dw",
      name: "Campeão Protegido",
      team: "monsters",
      position: { x: 14, y: 4 },
      maxHp: 260,
      saves: { fort: -5, ref: 0, will: 0 },
      activeEffects: [
        {
          id: "dw-2",
          effectSpecId: "spell:death-ward",
          appliedRound: 1,
          conditions: [],
          grantsDeathWard: true,
        },
      ],
    });
    const farFoe = makeUnit({
      id: "far-foe",
      name: "Alvo Distante",
      team: "monsters",
      position: { x: 20, y: 4 },
      maxHp: 200,
    });

    const st0 = forceTurn(
      startCombat({
        seed: 91,
        party: [wiz, ally],
        monsters: [plantFoe, wardedLiving, farFoe],
        map: OPEN_MAP,
      }),
      wiz.id,
    );

    expect(() =>
      applyAction(st0, {
        type: "cast",
        actorId: wiz.id,
        spellId: "horrid-wilting",
        targetId: plantFoe.id,
        targetIds: [plantFoe.id, farFoe.id],
      }),
    ).toThrow(/18 m/);
    expect(st0.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.every((e) => !e.spent)).toBe(true);

    const st1 = applyAction(st0, {
      type: "cast",
      actorId: wiz.id,
      spellId: "horrid-wilting",
      targetId: plantFoe.id,
      targetIds: [plantFoe.id, wardedLiving.id],
    });
    expect(st1.combatants.find((c) => c.id === ally.id)!.hp).toBe(120);
    const plantDmg = st1.log.find((e) => e.type === "damage" && e.targetId === plantFoe.id);
    const livingDmg = st1.log.find((e) => e.type === "damage" && e.targetId === wardedLiving.id);
    expect(plantDmg?.dice).toHaveLength(16);
    expect(plantDmg?.dice?.every((d) => d.sides === 8)).toBe(true);
    expect(livingDmg?.dice).toHaveLength(16);
    expect(livingDmg?.dice?.every((d) => d.sides === 6)).toBe(true);
    expect(st1.combatants.find((c) => c.id === wardedLiving.id)!.hp).toBeLessThan(260);
  });

  test("Harm NC13: real 17→1 with or without save; temp pools absorb before real floor, high HP takes 130/65",()=>{
    function castCase(hp:number,temp:boolean,will:number,manual:boolean,expectPass:boolean,domain:boolean){
      for(let seed=1;seed<=100;seed++){
        const cleric=combatantFromBuild(makePreparedCasterBuild({id:"harm-cleric",name:"Clérigo QA",classId:"cleric",level:13,
          domains:["domain:destruction","domain:sun"],preparedSpells:{"cleric:6":["harm"]},domainPreparedSpells:{"cleric:6":"harm"}}),{x:4,y:4});
        const foe=makeUnit({id:"harm-foe",name:"Alvo QA",team:"monsters",position:{x:5,y:4},maxHp:300,hp,ac:10,saves:{fort:0,ref:0,will},...(manual?{ownerId:"qa-target"}:{})});
        let st=forceTurn(finishInteractiveInitiative(startCombat({seed,party:[cleric],monsters:[foe],map:OPEN_MAP,interactiveRolls:{enabled:true,nowMs:1000}})),cleric.id);
        const actor=st.combatants.find(c=>c.id===cleric.id)!;const target=st.combatants.find(c=>c.id===foe.id)!;
        if(temp){grantTemporaryHp(target,"spell:aid",8,"qa-aid");grantTemporaryHp(target,"spell:false-life",12,"qa-false-life");}
        const exact=actor.preparedEntries!.find(e=>e.spellId==="harm"&&Boolean(e.domainRestricted)===domain)!;
        expect(exact.circle).toBe(6);
        const cast=getLegalActions(st,actor.id).find(a=>a.type==="cast"&&a.spellId==="harm"&&a.targetId===target.id&&(!a.preparedEntryId||a.preparedEntryId===exact.entryId)&&!a.defensive);
        if(!cast)throw Error("Missing exact legal Harm C6");
        const logStart=st.log.length;st=applyAction(st,{...cast,preparedEntryId:exact.entryId},{nowMs:2000});
        // Fixture picks deterministic natural rolls; genuine engine chooses the
        // touch result and save. Never bypass missed touch or nat 1/20 rules.
        const req=st.interactiveRolls?.pending.find(r=>r.actorId===target.id&&r.kind==="save"&&r.saveType==="will");
        if(manual){if(!req)continue;expect(req.continuation).toMatchObject({kind:"spell-damage-save",spellId:"harm",cl:13,baseDamage:130,minHpFloor:1});
          st=applyAction(st,{type:"resolve-roll",actorId:target.id,rollRequestId:req.id},{nowMs:2100});}
        const events=st.log.slice(logStart),save=events.find(e=>e.type==="save"&&e.targetId===target.id&&e.saveType==="will");
        if(!save||save.check?.status!==(expectPass?"success":"fail"))continue;
        const after=st.combatants.find(c=>c.id===target.id)!;
        const spent=st.combatants.find(c=>c.id===actor.id)!.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId);
        expect(spent).toEqual([exact.entryId]);
        const raw=expectPass?65:130,cap=Math.max(0,hp-1)+(temp?20:0),dealt=Math.min(raw,cap);
        expect(after.hp).toBe(hp-Math.max(0,dealt-(temp?20:0)));expect(after.tempHp??0).toBe(Math.max(0,(temp?20:0)-dealt));
        if(temp&&dealt>=20)expect(after.tempHpSources??[]).toEqual([]);
        const damage=events.find(e=>e.type==="damage"&&e.targetId===target.id);
        expect(damage).toMatchObject({dealt,total:manual?130:raw});expect(after.hp).toBeGreaterThanOrEqual(1);
        return;
      }
      throw Error("No fixed synthetic seed produced the requested touch+Will outcome");
    }
    castCase(17,false,-100,true,false,false);
    castCase(17,false,100,true,true,true);
    castCase(17,true,-100,true,false,true);
    castCase(17,true,100,false,true,false);
    castCase(200,false,-100,true,false,false);
    castCase(200,false,100,false,true,true);
    castCase(1,true,-100,false,false,false);
  });

  test("harm, inflict-minor-wounds e blight: piso 1 PV em Harm (inclusive TR humano), cura+limpeza em morto-vivo aliado, Vontade anula em Inflict Minor e bloqueio não-planta em Blight", () => {
    const cleric = combatantFromBuild(
      makePreparedCasterBuild({
        id: "clr-neg",
        name: "Clérigo Destruição",
        classId: "cleric",
        level: 15,
        domains: ["domain:destruction", "domain:sun"],
        preparedSpells: {
          "cleric:0": ["inflict-minor-wounds"],
          "cleric:6": ["harm"],
        },
        domainPreparedSpells: { "cleric:6": "harm" },
      }),
      { x: 4, y: 4 },
    );
    const druid = combatantFromBuild(
      makePreparedCasterBuild({
        id: "drd-blight",
        name: "Druida Praga",
        classId: "druid",
        level: 10,
        preparedSpells: { "druid:4": ["blight"] },
      }),
      { x: 4, y: 5 },
    );
    const allyUndead = makeUnit({
      id: "ally-undead",
      name: "Esqueleto Aliado",
      team: "party",
      position: { x: 4, y: 3 },
      maxHp: 120,
      hp: 30,
      undead: true,
      creatureType: "undead",
      conditions: ["blinded", "deafened"],
      abilityDamage: { str: 4 },
    });
    const livingPcFoe = makeUnit({
      id: "foe-low-hp",
      name: "Bandido Vivo",
      team: "monsters",
      position: { x: 5, y: 4 },
      maxHp: 80,
      hp: 25,
      ac: 5,
      saves: { fort: 0, ref: 0, will: -10 },
      ownerId: "player-foe",
    });
    const plantFoe = makeUnit({
      id: "plant-1",
      name: "Shambling Mound",
      team: "monsters",
      position: { x: 5, y: 5 },
      maxHp: 150,
      ac: 5,
      creatureType: "plant",
      saves: { fort: -5, ref: 0, will: 0 },
    });

    let st = finishInteractiveInitiative(
      startCombat({
        seed: 33,
        party: [cleric, druid, allyUndead],
        monsters: [livingPcFoe, plantFoe],
        map: OPEN_MAP,
        interactiveRolls: { enabled: true, nowMs: 1000 },
      }),
    );

    // 1. Harm em vivo com 25 PV (NC 15 = 150 dano!) com TR humano: JAMAIS reduz abaixo de 1 PV!
    st = forceTurn(st, cleric.id);
    const normalHarm = st.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "harm" && !e.domainRestricted)!;
    st = applyAction(
      st,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "harm",
        targetId: livingPcFoe.id,
        preparedEntryId: normalHarm.entryId,
      },
      { nowMs: 2000 },
    );
    const willReq = st.interactiveRolls?.pending.find(
      (r) => r.actorId === livingPcFoe.id && r.kind === "save" && r.saveType === "will",
    );
    expect(willReq).toBeDefined();
    st = applyAction(
      st,
      { type: "resolve-roll", actorId: livingPcFoe.id, rollRequestId: willReq!.id },
      { nowMs: 2200 },
    );
    const foeAfterHarm = st.combatants.find((c) => c.id === livingPcFoe.id)!;
    expect(foeAfterHarm.hp).toBe(1);
    expect(foeAfterHarm.conditions).not.toContain("dead");

    // 2. Harm (slot de domínio!) em morto-vivo aliado voluntário: cura até maxHp e limpa cegueira/surdez/dano de atributo
    st = forceTurn(
      {
        ...st,
        combatants: st.combatants.map((c) =>
          c.id === cleric.id ? { ...c, usedStandard: false, usedMove: false } : c,
        ),
      },
      cleric.id,
    );
    const domainHarm = st.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "harm" && e.domainRestricted)!;
    st = applyAction(
      st,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "harm",
        targetId: allyUndead.id,
        preparedEntryId: domainHarm.entryId,
      },
      { nowMs: 3000 },
    );
    const undeadAfter = st.combatants.find((c) => c.id === allyUndead.id)!;
    expect(undeadAfter.hp).toBe(120);
    expect(undeadAfter.conditions).not.toContain("blinded");
    expect(undeadAfter.conditions).not.toContain("deafened");
    expect(undeadAfter.abilityDamage).toBeUndefined();

    // 3. Inflict Minor Wounds em morto-vivo aliado ferido cura 1 PV
    st = forceTurn(
      {
        ...st,
        combatants: st.combatants.map((c) =>
          c.id === cleric.id
            ? { ...c, usedStandard: false, usedMove: false }
            : c.id === allyUndead.id
              ? { ...c, hp: 100 }
              : c,
        ),
      },
      cleric.id,
    );
    st = applyAction(
      st,
      { type: "cast", actorId: cleric.id, spellId: "inflict-minor-wounds", targetId: allyUndead.id },
      { nowMs: 3500 },
    );
    expect(st.combatants.find((c) => c.id === allyUndead.id)!.hp).toBe(101);

    // 4. Blight rejeita não-planta ANTES de gastar slot, mas aceita e fere criatura Planta!
    st = forceTurn(st, druid.id);
    const druidLegal = getLegalActions(st, druid.id).filter(
      (a) => a.type === "cast" && a.spellId === "blight",
    );
    expect(druidLegal.some((a) => a.targetId === livingPcFoe.id)).toBe(false);
    expect(druidLegal.some((a) => a.targetId === plantFoe.id)).toBe(true);
    expect(() =>
      applyAction(st, { type: "cast", actorId: druid.id, spellId: "blight", targetId: livingPcFoe.id }),
    ).toThrow(/Planta/);
    expect(st.combatants.find((c) => c.id === druid.id)!.preparedEntries!.every((e) => !e.spent)).toBe(true);

    st = applyAction(
      st,
      { type: "cast", actorId: druid.id, spellId: "blight", targetId: plantFoe.id },
      { nowMs: 4000 },
    );
    expect(st.combatants.find((c) => c.id === druid.id)!.preparedEntries![0]!.spent).toBe(true);
    expect(st.combatants.find((c) => c.id === plantFoe.id)!.hp).toBeLessThan(150);
  });

  test("UI ActionBar + IA tática: seletor multi-alvo 18 m em horrid-wilting, aviso honesto de fogo amigo em sunburst e pontuação IA consciente de aliados", () => {
    const wiz = combatantFromBuild(
      makePreparedCasterBuild({
        id: "wiz-ui",
        name: "Mago UI",
        classId: "wizard",
        level: 16,
        preparedSpells: { "wizard:8": ["horrid-wilting", "sunburst"] },
      }),
      { x: 2, y: 4 },
    );
    const ally = makeUnit({
      id: "ally-near",
      name: "Aliado Perto",
      team: "party",
      position: { x: 6, y: 4 },
      maxHp: 120,
    });
    const foeA = makeUnit({
      id: "foe-a",
      name: "Orc A",
      team: "monsters",
      position: { x: 7, y: 4 },
      maxHp: 100,
    });
    const foeB = makeUnit({
      id: "foe-b",
      name: "Orc B",
      team: "monsters",
      position: { x: 10, y: 4 },
      maxHp: 100,
    });

    const st = forceTurn(
      startCombat({ seed: 12, party: [wiz, ally], monsters: [foeA, foeB], map: OPEN_MAP }),
      wiz.id,
    );
    const liveWiz = st.combatants.find((c) => c.id === wiz.id)!;
    const legal = getLegalActions(st, wiz.id);
    const hwEntry = liveWiz.preparedEntries!.find((e) => e.spellId === "horrid-wilting")!;

    const onAction = vi.fn();
    const onSpellCastOptions = vi.fn();
    const { rerender } = render(
      <ActionBar
        actor={liveWiz}
        legal={legal}
        mode="cast"
        spellId="horrid-wilting"
        spellEntryId={hwEntry.entryId}
        spellCastOptions={{ targetIds: [foeA.id, foeB.id] }}
        onSpellCastOptions={onSpellCastOptions}
        hint=""
        disabled={false}
        targets={[
          { id: foeA.id, name: foeA.name },
          { id: foeB.id, name: foeB.name },
        ]}
        combatantNames={{ [foeA.id]: foeA.name, [foeB.id]: foeB.name }}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={onAction}
      />,
    );
    const castBtn = screen.getByRole("button", { name: /Conjurar \(2\)/i });
    expect(castBtn.getAttribute("title")).toContain("18 m (60 pés)");
    fireEvent.click(castBtn);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "cast",
        spellId: "horrid-wilting",
        preparedEntryId: hwEntry.entryId,
        targetIds: [foeA.id, foeB.id],
      }),
    );

    rerender(
      <ActionBar
        actor={liveWiz}
        legal={legal}
        mode="cast"
        spellId="sunburst"
        hint=""
        disabled={false}
        targets={[
          { id: foeA.id, name: foeA.name },
          { id: foeB.id, name: foeB.name },
        ]}
        combatantNames={{ [foeA.id]: foeA.name, [foeB.id]: foeB.name }}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Afeta TODOS na área");

    const aiChoice = chooseMonsterAction(st, { difficulty: "heroic" });
    expect(aiChoice.type).toBe("cast");
    if (aiChoice.type === "cast") {
      expect(aiChoice.spellId).toBe("horrid-wilting");
    }
  });
});
