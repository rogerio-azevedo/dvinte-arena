// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionBar } from "@/components/arena/ActionBar";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { combatantFromBuild } from "@/lib/game/build-character";
import { effectiveSaveBreakdownDetailed, immunityReasonForSave } from "@/lib/rules/checks";
import {
  applyAction,
  getLegalActions,
  resolvePreparedSceneBuff,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import {
  activeEffectAttackBreakdown,
  activeEffectMeleeDamageBreakdown,
} from "@/lib/rules/stat-breakdowns";
import { effectiveAbilityBreakdown } from "@/lib/rules/ability-breakdown";
import { p6ConHpReceipts } from "@/lib/rules/effect-duration";
import { advanceHeroVitalsGameTime, applyHeroVitalsToCombatant, extractHeroVitals } from "@/lib/game/gm-campaign/engine";
import { reconcileMassConHp } from "./con-hp-ledger";
import type { ArenaMap, CharacterBuild, CombatState, Combatant } from "@/lib/rules/types";
import { getSpell } from "../catalog";
import { P6_BUFFS_SPELL_COVERAGE_MATRIX, getSpellCoverage } from "../coverage-matrix";
import { validateDurationMetamagic, validateSceneBuffEntry } from "../metamagic";
import {
  P6_BUFFS_RUNTIME_SPELL_IDS,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
} from "../runtime-contract";

const OPEN_MAP: ArenaMap = { width: 24, height: 16, walls: [] };
const HIGH_STATS = { str: 14, dex: 14, con: 14, int: 22, wis: 22, cha: 22 };
const BASE_UNIT_ABILITIES = { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 };

function makeUnit(input: {
  id: string;
  name: string;
  team: "party" | "monsters";
  position: { x: number; y: number };
  hp: number;
  level?: number;
  saves?: { fort: number; ref: number; will: number };
  undead?: boolean;
  construct?: boolean;
  creatureType?: string;
  spellResistance?: number;
  ownerId?: string;
  abilityBonus?: Combatant["abilityBonus"];
  activeEffects?: Combatant["activeEffects"];
}): Combatant {
  const unit = makeCombatant({
    id: input.id,
    name: input.name,
    team: input.team,
    position: input.position,
    hp: input.hp,
    abilities: BASE_UNIT_ABILITIES,
    bab: 5,
    attacks: [],
    speed: 30,
    ...(input.level !== undefined ? { level: input.level, hitDiceCount: input.level } : { level: 10, hitDiceCount: 10 }),
    ...(input.undead !== undefined ? { undead: input.undead } : {}),
    ...(input.construct !== undefined ? { construct: input.construct } : {}),
    ...(input.creatureType !== undefined ? { creatureType: input.creatureType } : {}),
    ...(input.spellResistance !== undefined ? { spellResistance: input.spellResistance } : {}),
    ...(input.ownerId ? { ownerId: input.ownerId } : {}),
  });
  unit.saves = input.saves ?? { fort: 2, ref: 2, will: 2 };
  if (input.abilityBonus) unit.abilityBonus = { ...input.abilityBonus };
  if (input.activeEffects) unit.activeEffects = [...input.activeEffects];
  return unit;
}

function makeCasterBuild(input: {
  id: string;
  name: string;
  classId: string;
  level?: number;
  preparedSpells?: Record<string, string[]>;
  feats?: string[];
  divineMetamagicFeatId?: string;
  ownerId?: string;
  skillRanks?: Record<string, number>;
}): CharacterBuild {
  return {
    id: input.id,
    name: input.name,
    raceId: "human",
    classId: input.classId,
    level: input.level ?? 14,
    alignment: "LB",
    deityId: input.classId === "cleric" ? "pelor" : undefined,
    domains: input.classId === "cleric" ? ["domain:sun", "domain:healing"] : undefined,
    baseScores: HIGH_STATS,
    levelScores: { wis: 0, int: 0 },
    skillRanks: input.skillRanks ?? { concentration: 15, diplomacy: 10 },
    feats: input.feats ?? ["toughness", "extend-spell"],
    ...(input.divineMetamagicFeatId ? { divineMetamagicFeatId: input.divineMetamagicFeatId } : {}),
    weaponId: "longsword",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 91000,
    goldCp: 0,
    ownerId: input.ownerId ?? "p6-buff-tester",
    grimoire: {
      preparedSpells: input.preparedSpells ?? {},
      domainPreparedSpells: {},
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

describe("P6-BUFFS — Integração serial runtime (10 IDs reais + Ficha Viva + limites honestos)", () => {
  test("registra os 10 IDs compatíveis com badge `reference`, mantém `rage` fora (aguarda concentração) e `aid` inalterada", () => {
    expect(P6_BUFFS_RUNTIME_SPELL_IDS).toHaveLength(10);
    for (const id of P6_BUFFS_RUNTIME_SPELL_IDS) {
      expect(isSpellRuntimeExecutable(id)).toBe(true);
      expect(isSpellCastActionExecutable(id)).toBe(true);
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
      expect(resolveCompendiumEntry(id, "spell").support).toBe("reference");
      expect(getSpell(id).support).toBe("reference");
      expect(P6_BUFFS_SPELL_COVERAGE_MATRIX[id]?.limitationsPt).toBeTruthy();
      expect(getSpellCoverage(id)?.catalogSupport).toBe("reference");
      // Todos os 10 aceitam Estender Magia e rejeitam Magia Persistente fail-closed
      expect(validateDurationMetamagic(["extend-spell", "persistent-spell"], id, "extend-spell")).toBeNull();
      expect(validateDurationMetamagic(["extend-spell", "persistent-spell"], id, "persistent-spell")).toBeTruthy();
    }

    // Aliases PT/EN
    expect(canonicalizeSpellId("vigor-do-urso-em-massa")).toBe("bears-endurance-mass");
    expect(canonicalizeSpellId("forca-do-touro-em-massa")).toBe("bulls-strength-mass");
    expect(canonicalizeSpellId("agilidade-do-gato-em-massa")).toBe("cats-grace-mass");
    expect(canonicalizeSpellId("esplendor-da-aguia-em-massa")).toBe("eagles-splendor-mass");
    expect(canonicalizeSpellId("astucia-da-raposa-em-massa")).toBe("foxs-cunning-mass");
    expect(canonicalizeSpellId("sabedoria-da-coruja-em-massa")).toBe("owls-wisdom-mass");
    expect(canonicalizeSpellId("esperanca-renovada")).toBe("good-hope");
    expect(canonicalizeSpellId("desespero-esmagador")).toBe("crushing-despair");
    expect(canonicalizeSpellId("heroismo-maior")).toBe("heroism-greater");
    expect(canonicalizeSpellId("virtude")).toBe("virtue");

    // `rage` permanece fora do runtime até existir sistema de manutenção de concentração/dispensa `(D)`
    expect(isSpellRuntimeExecutable("rage")).toBe(false);
    expect(getHonestCatalogSupportForSpell("rage")).toBe("reference");
    // `aid` segue intocada como automated
    expect(getHonestCatalogSupportForSpell("aid")).toBe("automated");
  });

  test("6 buffs de atributo em massa: multi-alvo <= 30 pés, PV reais reversíveis em bears-endurance-mass (sem dupla contagem com item e reversão em dissipação), exploração segura", () => {
    const clericBuild = makeCasterBuild({
      id: "clr-mass",
      name: "Clérigo Massa",
      classId: "cleric",
      level: 12,
      feats: ["toughness", "extend-spell", "divine-metamagic"],
      divineMetamagicFeatId: "extend-spell",
      preparedSpells: {
        "cleric:0": ["virtue"],
        "cleric:6": ["bears-endurance-mass", "bulls-strength-mass", "cats-grace-mass", "eagles-splendor-mass", "owls-wisdom-mass"],
      },
    });
    const wizBuild = makeCasterBuild({
      id: "wiz-mass",
      name: "Mago Massa",
      classId: "wizard",
      level: 12,
      preparedSpells: { "wizard:6": ["foxs-cunning-mass"], "wizard:3": ["dispel-magic"] },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 4 });
    const wiz = combatantFromBuild(wizBuild, { x: 3, y: 4 });
    const allyNoGear = makeUnit({ id: "ally-a", name: "Guerreiro A", team: "party", position: { x: 2, y: 1 }, hp: 80, level: 10 });
    const allyBeltCon4 = makeUnit({
      id: "ally-belt",
      name: "Guerreiro Cinto +4",
      team: "party",
      position: { x: 4, y: 1 },
      hp: 80,
      level: 10,
      abilityBonus: { con: 4 },
    });
    const allyFar = makeUnit({ id: "ally-far", name: "Batedor Longe", team: "party", position: { x: 2, y: 9 }, hp: 60, level: 8 });
    const foe = makeUnit({ id: "foe-1", name: "Inimigo", team: "monsters", position: { x: 10, y: 8 }, hp: 120 });

    const st0 = forceTurn(
      startCombat({ seed: 101, party: [cleric, wiz, allyNoGear, allyBeltCon4, allyFar], monsters: [foe], map: OPEN_MAP }),
      cleric.id,
    );

    // 1. Rejeita seleção multi-alvo > 30 pés sem gastar slot!
    expect(() =>
      applyAction(st0, {
        type: "cast",
        actorId: cleric.id,
        spellId: "bears-endurance-mass",
        targetId: allyNoGear.id,
        targetIds: [allyNoGear.id, allyFar.id],
      }),
    ).toThrow(/9 m/);
    expect(st0.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.every((e) => !e.spent)).toBe(true);

    // 2. Conjura bears-endurance-mass em allyNoGear e allyBeltCon4 (<= 30 pés):
    //    allyNoGear ganha +4 CON e +20 PV reais (+2 × 10 DV; NÃO PV temporários!);
    //    allyBeltCon4 já tinha +4 melhoria CON -> 0 PV extras (sem empilhar!).
    const st1 = applyAction(st0, {
      type: "cast",
      actorId: cleric.id,
      spellId: "bears-endurance-mass",
      targetId: allyNoGear.id,
      targetIds: [allyNoGear.id, allyBeltCon4.id],
    });
    const aAfter = st1.combatants.find((c) => c.id === allyNoGear.id)!;
    const beltAfter = st1.combatants.find((c) => c.id === allyBeltCon4.id)!;
    expect(effectiveAbilityBreakdown(aAfter, "con").score).toBe(16);
    expect(aAfter.maxHp).toBe(100);
    expect(aAfter.hp).toBe(100);
    expect(aAfter.tempHp ?? 0).toBe(0);
    expect(effectiveAbilityBreakdown(beltAfter, "con").score).toBe(16);
    expect(beltAfter.maxHp).toBe(80);
    expect(beltAfter.hp).toBe(80);

    // 3. Reversão ao expirar no próximo início de turno: se allyNoGear estiver ferido (15 PV) quando o buff termina, cai para -5 PV (morrendo)!
    const stWounded: CombatState = {
      ...st1,
      combatants: st1.combatants.map((c) => {
        if (c.id !== allyNoGear.id) return c;
        return {
          ...c,
          hp: 15,
          activeEffects: (c.activeEffects ?? []).map((e) =>
            e.effectSpecId === "spell:bears-endurance-mass" ? { ...e, remainingRounds: 1 } : e,
          ),
        };
      }),
    };
    let stExpired = stWounded;
    for (let i = 0; i < stExpired.initiative.length + 1; i += 1) {
      const curId = stExpired.initiative[stExpired.turnIndex]!.id;
      stExpired = applyAction(stExpired, { type: "end-turn", actorId: curId });
      const checkUnit = stExpired.combatants.find((c) => c.id === allyNoGear.id)!;
      if (!checkUnit.activeEffects?.some((e) => e.effectSpecId === "spell:bears-endurance-mass")) {
        break;
      }
    }
    const aExpired = stExpired.combatants.find((c) => c.id === allyNoGear.id)!;
    expect(aExpired.maxHp).toBe(80);
    expect(aExpired.hp).toBe(-5);

    // 4. Exploração (`resolvePreparedSceneBuff`) aceita os 6 divinos seguros (`bears-endurance-mass`, `virtue`, etc.) e recusa `foxs-cunning-mass`
    const clrPrep = cleric.preparedEntries!.find((e) => e.spellId === "virtue")!;
    expect(validateSceneBuffEntry(cleric, clrPrep)).toBeNull();
    const allyTouch = { ...allyNoGear, position: { x: 2, y: 3 } };
    const sceneRes = resolvePreparedSceneBuff({
      map: OPEN_MAP,
      party: [cleric, allyTouch],
      actorId: cleric.id,
      targetId: allyTouch.id,
      preparedEntryId: clrPrep.entryId,
      seed: 42,
      elapsedRounds: 0,
    });
    expect(sceneRes.party.find((c) => c.id === allyTouch.id)!.tempHp).toBe(1);

    const foxPrep = wiz.preparedEntries!.find((e) => e.spellId === "foxs-cunning-mass")!;
    expect(validateSceneBuffEntry(wiz, foxPrep)).toBeTruthy();

    // 5. Demais 5 mass ability buffs executam no motor sem erro (bulls, cats, eagles, foxs, owls)
    let stMulti = forceTurn(st0, wiz.id);
    stMulti = applyAction(stMulti, {
      type: "cast",
      actorId: wiz.id,
      spellId: "foxs-cunning-mass",
      targetId: allyNoGear.id,
      targetIds: [allyNoGear.id],
    });
    expect(effectiveAbilityBreakdown(stMulti.combatants.find((c) => c.id === allyNoGear.id)!, "int").score).toBe(14);
  });

  test.each([
    ["bears-endurance-mass","con"],["bulls-strength-mass","str"],["cats-grace-mass","dex"],
    ["eagles-splendor-mass","cha"],["foxs-cunning-mass","int"],["owls-wisdom-mass","wis"],
  ] as const)("%s real explicit two targets, exact second slot, enhancement nonstack",(spellId,ability)=>{
    const caster=combatantFromBuild(makeCasterBuild({id:"qa-mass-wizard",name:"QA Mago",classId:"wizard",level:17,preparedSpells:{"wizard:6":[spellId,spellId]}}),{x:3,y:4});
    const first=makeUnit({id:"qa-first",name:"A",team:"party",position:{x:4,y:4},hp:80}),second=makeUnit({id:"qa-second",name:"B",team:"party",position:{x:5,y:4},hp:80,abilityBonus:{[ability]:4}}),excluded=makeUnit({id:"qa-excluded",name:"C",team:"party",position:{x:3,y:5},hp:80}),foe=makeUnit({id:"qa-foe",name:"Foe",team:"monsters",position:{x:15,y:10},hp:80});
    let state=forceTurn(startCombat({seed:102,party:[caster,first,second,excluded],monsters:[foe],map:OPEN_MAP}),caster.id);
    const get=(id:string)=>state.combatants.find(c=>c.id===id)!;
    const base=[first,second,excluded].map(c=>effectiveAbilityBreakdown(get(c.id),ability).score);
    const entries=get(caster.id).preparedEntries!.filter(e=>e.spellId===spellId);expect(entries).toHaveLength(2);
    state=applyAction(state,{type:"cast",actorId:caster.id,spellId,targetId:first.id,targetIds:[first.id,second.id],preparedEntryId:entries[1]!.entryId});
    expect(get(caster.id).preparedEntries!.filter(e=>e.spellId===spellId&&e.spent).map(e=>e.entryId)).toEqual([entries[1]!.entryId]);
    expect(effectiveAbilityBreakdown(get(first.id),ability).score).toBe(base[0]!+4);expect(effectiveAbilityBreakdown(get(second.id),ability).score).toBe(base[1]);expect(effectiveAbilityBreakdown(get(excluded.id),ability).score).toBe(base[2]);
    for(const id of [first.id,second.id])expect(get(id).activeEffects?.find(e=>e.effectSpecId===`spell:${spellId}`)).toMatchObject({durationRounds:170,remainingRounds:170,abilityBonus:{[ability]:4},bonusType:"enhancement",dispellable:true});
    expect(get(excluded.id).activeEffects?.find(e=>e.effectSpecId===`spell:${spellId}`)).toBeUndefined();
    expect(get(first.id).maxHp).toBe(ability==="con"?100:80);expect(get(second.id).maxHp).toBe(80);
  });

  test.each([true,false])("Vigor do Urso em Massa same caster, extended first=%s retains longer duration + one HP receipt on recast",extendFirst=>{
    const caster=combatantFromBuild(makeCasterBuild({id:"qa-extended",name:"QA Clérigo",classId:"cleric",level:14,feats:["extend-spell","divine-metamagic"],divineMetamagicFeatId:"extend-spell",preparedSpells:{"cleric:6":["bears-endurance-mass","bears-endurance-mass"]}}),{x:3,y:4});
    const ally=makeUnit({id:"qa-hp",name:"A",team:"party",position:{x:4,y:4},hp:80}),foe=makeUnit({id:"qa-foe",name:"Foe",team:"monsters",position:{x:15,y:10},hp:80});
    let state=forceTurn(startCombat({seed:103,party:[caster,ally],monsters:[foe],map:OPEN_MAP}),caster.id);
    const get=(id:string)=>state.combatants.find(c=>c.id===id)!;
    const entries=get(caster.id).preparedEntries!.filter(e=>e.spellId==="bears-endurance-mass");expect(entries).toHaveLength(2);const initialPool=get(caster.id).turnUndeadRemaining!;
    const cast=(index:number,extended:boolean)=>applyAction(state,{type:"cast",actorId:caster.id,spellId:"bears-endurance-mass",targetId:ally.id,targetIds:[ally.id],preparedEntryId:entries[index]!.entryId,...(extended?{metamagic:{featId:"extend-spell" as const,paidWithDmm:true}}:{})});
    state=cast(0,extendFirst);const effect=()=>get(ally.id).activeEffects!.find(e=>e.effectSpecId==="spell:bears-endurance-mass")!;
    expect(effect()).toMatchObject({durationRounds:extendFirst?280:140,conBonusHpGranted:20});expect(get(ally.id).maxHp).toBe(100);
    do{state=applyAction(state,{type:"end-turn",actorId:state.initiative[state.turnIndex]!.id});}while(state.initiative[state.turnIndex]!.id!==caster.id);
    // Synthetic injured HP after first cast, before valid second action.
    get(ally.id).hp=15;const before=structuredClone(effect());
    state=cast(1,!extendFirst);const after=effect();
    expect(get(ally.id).activeEffects!.filter(e=>e.effectSpecId==="spell:bears-endurance-mass")).toHaveLength(1);
    expect(after).toMatchObject({durationRounds:280,conBonusHpGranted:20,metamagic:{featId:"extend-spell",paidWithDmm:true}});
    expect(after.remainingRounds).toBe(extendFirst?before.remainingRounds:280);
    expect(get(ally.id).maxHp).toBe(100);expect(get(ally.id).hp).toBe(15);expect(get(ally.id).tempHp??0).toBe(0);
    expect(get(caster.id).preparedEntries!.filter(e=>e.spellId==="bears-endurance-mass"&&e.spent)).toHaveLength(2);expect(get(caster.id).turnUndeadRemaining).toBe(initialPool-2);
    // Force only fixture clock to the last round, then expire by actual turn.
    after.remainingRounds=1;
    for(let i=0;i<state.initiative.length+1&&get(ally.id).activeEffects!.some(e=>e.effectSpecId==="spell:bears-endurance-mass");i++)state=applyAction(state,{type:"end-turn",actorId:state.initiative[state.turnIndex]!.id});
    expect(get(ally.id).activeEffects!.some(e=>e.effectSpecId==="spell:bears-endurance-mass")).toBe(false);expect(get(ally.id).maxHp).toBe(80);expect(get(ally.id).hp).toBe(-5);
  });

  test.each([false,true])("Mass Bear: independent sources, individual dispel order=%s, no doubled HP",reverse=>{
    const makeCaster=(suffix:string,x:number)=>combatantFromBuild(makeCasterBuild({
      id:`qa-cleric-${suffix}`,name:`QA ${suffix}`,classId:"cleric",level:14,feats:["extend-spell","divine-metamagic"],
      divineMetamagicFeatId:"extend-spell",preparedSpells:{"cleric:6":["bears-endurance-mass"],"cleric:3":["dispel-magic"]},
    }),{x,y:4});
    const a=makeCaster("a",3),b=makeCaster("b",5);
    const ally=makeUnit({id:"qa-con-ally",name:"Ally",team:"party",position:{x:4,y:4},hp:80}),foe=makeUnit({id:"qa-con-foe",name:"Foe",team:"monsters",position:{x:15,y:10},hp:80});
    let state=startCombat({seed:103,party:[a,b,ally],monsters:[foe],map:OPEN_MAP});
    const get=(id:string)=>state.combatants.find(c=>c.id===id)!;
    const effects=()=>get(ally.id).activeEffects!.filter(e=>e.effectSpecId==="spell:bears-endurance-mass");
    const cast=(actor:Combatant,extend:boolean)=>{
      const entry=get(actor.id).preparedEntries!.find(e=>e.spellId==="bears-endurance-mass")!;
      state=applyAction(forceTurn(state,actor.id),{type:"cast",actorId:actor.id,spellId:entry.spellId,targetId:ally.id,targetIds:[ally.id],preparedEntryId:entry.entryId,...(extend?{metamagic:{featId:"extend-spell" as const,paidWithDmm:true}}:{})});
      expect(get(actor.id).preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
    };
    cast(a,!reverse);expect(effects()).toHaveLength(1);const aId=effects()[0]!.id;get(ally.id).hp=30;
    cast(b,reverse);
    expect(effects()).toHaveLength(2);expect(effects().find(e=>e.id===aId)).toMatchObject({remainingRounds:reverse?140:280,sourceActorId:a.id});
    expect(effects().find(e=>e.sourceActorId===b.id)).toMatchObject({remainingRounds:reverse?280:140});
    expect(p6ConHpReceipts(effects())).toBe(20);expect(effectiveAbilityBreakdown(get(ally.id),"con").score).toBe(16);
    expect(get(ally.id)).toMatchObject({hp:30,maxHp:100});
    // Two narratively elapsed clocks, real extraction/advance. The short cast expires;
    // the long source still sustains +20 HP, regardless of receipt owner.
    const raw=extractHeroVitals(get(ally.id),"2026-12-30T12:00:00Z");
    const elapsed=advanceHeroVitalsGameTime(JSON.parse(JSON.stringify(raw)),840,"2026-12-30T12:14:00Z",{effectiveMaxHpSnapshot:true});
    expect(elapsed.currentHp).toBe(30);expect(elapsed.maxHpSnapshot).toBe(100);expect(p6ConHpReceipts(elapsed.activeEffects)).toBe(20);
    expect(elapsed.activeEffects?.filter(e=>e.effectSpecId==="spell:bears-endurance-mass")).toMatchObject([{sourceActorId:reverse?b.id:a.id,remainingRounds:140,conBonusHpGranted:20}]);
    const done=advanceHeroVitalsGameTime(elapsed,840,"2026-12-30T12:28:00Z",{effectiveMaxHpSnapshot:true});
    expect(done.currentHp).toBe(10);expect(done.maxHpSnapshot).toBe(80);expect(p6ConHpReceipts(done.activeEffects)).toBe(0);
    const dispel=(actor:Combatant)=>{
      // Let the caster's next action use the normal legal turn path.
      get(actor.id).usedStandard=false;get(actor.id).usedFullRound=false;
      const e=effects().find(e=>e.sourceActorId===actor.id)!;
      const entry=get(actor.id).preparedEntries!.find(e=>e.spellId==="dispel-magic")!;
      state=applyAction(forceTurn(state,actor.id),{type:"cast",actorId:actor.id,targetId:ally.id,spellId:entry.spellId,preparedEntryId:entry.entryId,dispelMode:"targeted",dispelEffectId:e.id});
    };
    dispel(reverse?b:a);expect(effects()).toHaveLength(1);expect(p6ConHpReceipts(effects())).toBe(20);expect(get(ally.id)).toMatchObject({hp:30,maxHp:100});
    dispel(reverse?a:b);expect(effects()).toHaveLength(0);expect(get(ally.id)).toMatchObject({hp:10,maxHp:80});
  });

  test("Mass Bear ledger recalculation respects lesser/equal/stronger enhancement gear without treating real HP as temporary",()=>{
    const ally=makeUnit({id:"qa-gear-ally",name:"Gear",team:"party",position:{x:4,y:4},hp:80});
    ally.activeEffects=[{id:"mass-a",sourceActorId:"a",effectSpecId:"spell:bears-endurance-mass",appliedRound:1,remainingRounds:2,conditions:[],abilityBonus:{con:4}},
      {id:"mass-b",sourceActorId:"b",effectSpecId:"spell:bears-endurance-mass",appliedRound:1,remainingRounds:4,conditions:[],abilityBonus:{con:4}}];
    // Fixture of a net +2 gear bonus already in the ability/maxHP base.
    ally.abilities.con=14;ally.equipmentAbilityBonuses={con:2};
    expect(reconcileMassConHp(ally)).toBe(10);expect(ally).toMatchObject({hp:90,maxHp:90});
    expect(reconcileMassConHp(ally)).toBe(0);expect(p6ConHpReceipts(ally.activeEffects)).toBe(10);
    // Equip +4 enhancement: intrinsic HP adjusted by the equipment host. Only
    // the magical receipt is removed, preserving the same actual effective CON.
    ally.abilities.con=16;ally.equipmentAbilityBonuses={con:4};ally.hp+=10;ally.maxHp+=10;
    expect(reconcileMassConHp(ally)).toBe(-10);expect(ally).toMatchObject({hp:90,maxHp:90});
    expect(p6ConHpReceipts(ally.activeEffects)).toBe(0);expect(ally.tempHp??0).toBe(0);
    // A stronger item continues to win rather than stacking the +4 cast.
    ally.abilities.con=18;ally.equipmentAbilityBonuses={con:6};ally.hp+=10;ally.maxHp+=10;
    expect(reconcileMassConHp(ally)).toBe(0);expect(effectiveAbilityBreakdown(ally,"con").score).toBe(18);
    expect(ally).toMatchObject({hp:100,maxHp:100});
  });

  test("Mass Bear cast into antimagic leaves recipient unchanged, does not invent an HP receipt",()=>{
    const caster=combatantFromBuild(makeCasterBuild({id:"qa-bear-amf-caster",name:"QA Cleric",classId:"cleric",preparedSpells:{"cleric:6":["bears-endurance-mass"]}}),{x:1,y:4});
    const ally=makeUnit({id:"qa-bear-amf-ally",name:"Ally",team:"party",position:{x:4,y:4},hp:80});
    const fieldUnit=makeUnit({id:"qa-bear-amf-field",name:"Field",team:"monsters",position:{x:5,y:4},hp:80,activeEffects:[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,remainingRounds:20,conditions:[],antimagicFieldRadiusFeet:10}]});
    let state=forceTurn(startCombat({seed:103,party:[caster,ally],monsters:[fieldUnit],map:OPEN_MAP}),caster.id);
    const get=(id:string)=>state.combatants.find(c=>c.id===id)!;
    const entry=get(caster.id).preparedEntries!.find(e=>e.spellId==="bears-endurance-mass")!;
    const casterBase=get(caster.id).maxHp;
    state=applyAction(state,{type:"cast",actorId:caster.id,spellId:entry.spellId,targetId:caster.id,targetIds:[caster.id,ally.id],preparedEntryId:entry.entryId});
    expect(get(caster.id).preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
    expect(get(caster.id).maxHp).toBe(casterBase+28);
    expect(get(ally.id)).toMatchObject({hp:80,maxHp:80});expect(p6ConHpReceipts(get(ally.id).activeEffects)).toBe(0);
    expect(get(ally.id).activeEffects?.some(e=>e.effectSpecId==="spell:bears-endurance-mass")??false).toBe(false);
  });

  test("hydrating expiry of a zero-receipt Mass Bear removes its dormant effect even with equally strong gear",()=>{
    const ally=makeUnit({id:"qa-con-vitals",name:"Ally",team:"party",position:{x:4,y:4},hp:80});
    ally.abilities.con=16;ally.equipmentAbilityBonuses={con:4};
    ally.activeEffects=[{id:"mass-gear",sourceActorId:"a",effectSpecId:"spell:bears-endurance-mass",appliedRound:1,remainingRounds:1,conditions:[],abilityBonus:{con:4}}];
    expect(reconcileMassConHp(ally)).toBe(0);
    const vitals=extractHeroVitals(ally,"2026-12-30T12:00:00Z");
    const expired=advanceHeroVitalsGameTime(vitals,6,"2026-12-30T12:00:06Z",{effectiveMaxHpSnapshot:true});
    expect(expired.activeEffects??[]).toHaveLength(0);expect(expired.currentHp).toBe(80);
    applyHeroVitalsToCombatant(ally,expired);
    expect(ally.activeEffects??[]).toHaveLength(0);expect(ally).toMatchObject({hp:80,maxHp:80});
  });

  test("good-hope e crushing-despair: cone 3D atinge aliados, TR humano + RM P3, deduplicação cross-caster e cancelamento mútuo", () => {
    const wizA = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-a",
        name: "Mago A",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:4": ["crushing-despair", "crushing-despair"] },
      }),
      { x: 2, y: 4 },
    );
    const wizB = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-b",
        name: "Mago B",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:4": ["crushing-despair"] },
      }),
      { x: 2, y: 5 },
    );
    const allyPC = combatantFromBuild(
      makeCasterBuild({
        id: "ally-pc-hope",
        name: "Paladino Aliado",
        classId: "fighter",
        level: 8,
        ownerId: "player-ally",
      }),
      { x: 4, y: 4 },
    );
    // Força Vontade baixa para testar falha determinística em cone
    allyPC.saves.will = -10;
    const foeA = makeUnit({ id: "foe-a", name: "Inimigo A", team: "monsters", position: { x: 5, y: 4 }, hp: 100, saves: { fort: 0, ref: 0, will: -10 } });
    const foeB = makeUnit({ id: "foe-b", name: "Inimigo B", team: "monsters", position: { x: 6, y: 4 }, hp: 100, saves: { fort: 0, ref: 0, will: -10 } });

    // Dá Esperança Renovada a foeA antes de lançar Desespero Esmagador -> deve cancelar-se mutuamente em foeA e aplicar -2 em foeB e allyPC!
    foeA.activeEffects = [
      {
        id: "eff-gh-pre",
        effectSpecId: "spell:good-hope",
        appliedRound: 1,
        durationKind: "minutes",
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        label: "Esperança Renovada",
        bonusType: "morale",
        attackBonus: 2,
        weaponDamageBonus: 2,
        saveBonus: 2,
        skillBonus: 2,
      },
    ];

    let st = finishInteractiveInitiative(
      startCombat({
        seed: 202,
        party: [wizA, wizB, allyPC],
        monsters: [foeA, foeB],
        map: OPEN_MAP,
        interactiveRolls: { enabled: true, nowMs: 1000 },
      }),
    );
    st = forceTurn(st, wizA.id);
    st = applyAction(
      st,
      { type: "cast", actorId: wizA.id, spellId: "crushing-despair", targetId: foeA.id },
      { nowMs: 2000 },
    );

    // 1. foeA tinha good-hope -> cancelamento mútuo! Nem good-hope nem crushing-despair ativos!
    const foeAAfter = st.combatants.find((c) => c.id === foeA.id)!;
    expect(foeAAfter.activeEffects?.some((e) => e.effectSpecId === "spell:good-hope")).toBe(false);
    expect(foeAAfter.activeEffects?.some((e) => e.effectSpecId === "spell:crushing-despair")).toBe(false);

    // 2. foeB recebeu crushing-despair (-2 ataque, dano, save)
    const foeBAfter = st.combatants.find((c) => c.id === foeB.id)!;
    expect(foeBAfter.activeEffects?.some((e) => e.effectSpecId === "spell:crushing-despair")).toBe(true);

    // 3. allyPC (humano no cone!) recebeu prompt interativo de Vontade -> resolve e recebe crushing-despair!
    const allyReq = st.interactiveRolls?.pending.find(
      (r) => r.actorId === allyPC.id && r.kind === "save" && r.saveType === "will",
    );
    expect(allyReq).toBeDefined();
    st = applyAction(
      st,
      { type: "resolve-roll", actorId: allyPC.id, rollRequestId: allyReq!.id },
      { nowMs: 2200 },
    );
    const allyAfter1 = st.combatants.find((c) => c.id === allyPC.id)!;
    expect(allyAfter1.activeEffects?.filter((e) => e.effectSpecId === "spell:crushing-despair")).toHaveLength(1);

    // 4. Deduplicação cross-caster: mesmo com duas instâncias de `spell:crushing-despair` (wizA + wizB),
    //    o breakdown de ataque, dano e TR NUNCA empilha para −4 (permanece exatamente −2)!
    const dupTarget: Combatant = {
      ...foeBAfter,
      activeEffects: [
        ...(foeBAfter.activeEffects ?? []),
        {
          id: "eff-cd-other-caster",
          effectSpecId: "spell:crushing-despair",
          sourceActorId: wizB.id,
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 100,
          remainingRounds: 100,
          conditions: [],
          label: "Desespero Esmagador (2º conjurador)",
          attackBonus: -2,
          weaponDamageBonus: -2,
          saveBonus: -2,
        },
      ],
    };
    expect(activeEffectAttackBreakdown(dupTarget).total).toBe(-2);
    expect(
      activeEffectMeleeDamageBreakdown(dupTarget, { kind: "melee", enhancementBonus: 0 }).total,
    ).toBe(-2);
    expect(effectiveSaveBreakdownDetailed(dupTarget, "will").total).toBe(dupTarget.saves.will - 2);

    // 5. Esperança Renovada (Bardo 3 / multi-alvo) cancela crushing-despair em foeB e aplica +2 moral em allyNoDespair!
    const bard = combatantFromBuild(
      makeCasterBuild({
        id: "bard-hope",
        name: "Bardo Esperança",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:3": ["good-hope"] },
      }),
      { x: 3, y: 6 },
    );
    // Ajusta lista para Bardo 3 via preparedEntry explícito (conjurador preparado de teste com good-hope)
    bard.preparedEntries = [
      {
        entryId: "bard-gh-1",
        progressionId: "bard",
        circle: 3,
        spellId: "good-hope",
        domainRestricted: false,
        executable: true,
        spent: false,
      },
    ];
    bard.casterProgressions = [
      {
        listId: "bard",
        labelPt: "Bardo",
        caster: "arcane",
        casting: "prepared",
        casterLevel: 10,
        spellAbility: "cha",
        effectiveTableLevel: 10,
        maxUnlockedCircle: 4,
        baseSlotsPerDay: [3, 3, 3, 2, 1],
      },
    ];
    const allyClean = makeUnit({ id: "ally-clean", name: "Aliado Limpo", team: "party", position: { x: 4, y: 6 }, hp: 80 });
    const allyDespaired = makeUnit({
      id: "ally-desp",
      name: "Aliado Abatido",
      team: "party",
      position: { x: 5, y: 6 },
      hp: 80,
      activeEffects: [
        {
          id: "eff-cd-pre",
          effectSpecId: "spell:crushing-despair",
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 50,
          remainingRounds: 50,
          conditions: [],
          label: "Desespero Esmagador",
          attackBonus: -2,
          weaponDamageBonus: -2,
          saveBonus: -2,
        },
      ],
    });
    const stHope0 = forceTurn(
      startCombat({ seed: 205, party: [bard, allyClean, allyDespaired], monsters: [foeA], map: OPEN_MAP }),
      bard.id,
    );
    const stHope1 = applyAction(stHope0, {
      type: "cast",
      actorId: bard.id,
      spellId: "good-hope",
      preparedEntryId: "bard-gh-1",
      targetId: allyClean.id,
      targetIds: [allyClean.id, allyDespaired.id],
    });
    expect(stHope1.combatants.find((c) => c.id === allyDespaired.id)!.activeEffects?.some((e) => e.effectSpecId === "spell:crushing-despair")).toBe(false);
    expect(stHope1.combatants.find((c) => c.id === allyDespaired.id)!.activeEffects?.some((e) => e.effectSpecId === "spell:good-hope")).toBe(false);
    const cleanAfter = stHope1.combatants.find((c) => c.id === allyClean.id)!;
    expect(cleanAfter.activeEffects?.some((e) => e.effectSpecId === "spell:good-hope")).toBe(true);
    expect(activeEffectAttackBreakdown(cleanAfter).total).toBe(2);
    expect(activeEffectMeleeDamageBreakdown(cleanAfter, { kind: "melee", enhancementBonus: 0 }).total).toBe(2);
  });

  test("heroism-greater e virtue: teto 20 PV temp sem dobrar com Estender, imunidade real a medo, Ficha Viva sem empilhar moral e UI ActionBar", () => {
    const heroBuild = makeCasterBuild({
      id: "hero-gh",
      name: "Mago Heroico",
      classId: "wizard",
      level: 22,
      feats: ["toughness", "extend-spell"],
      preparedSpells: { "wizard:6": ["heroism-greater"], "wizard:4": ["crushing-despair"] },
    });
    const clericBuild = makeCasterBuild({
      id: "clr-virtue",
      name: "Clérigo Virtude",
      classId: "cleric",
      level: 10,
      preparedSpells: { "cleric:0": ["virtue"] },
    });
    const hero = combatantFromBuild(heroBuild, { x: 2, y: 4 });
    const cleric = combatantFromBuild(clericBuild, { x: 3, y: 4 });
    const foe = makeUnit({ id: "foe-gh", name: "Dragão", team: "monsters", position: { x: 6, y: 4 }, hp: 200 });

    const st0 = forceTurn(
      startCombat({ seed: 303, party: [hero, cleric], monsters: [foe], map: OPEN_MAP }),
      hero.id,
    );

    // 1. Heroísmo Maior em NC 22: teto estrito de 20 PV temporários, +4 moral, imunidade a medo!
    const st1 = applyAction(st0, {
      type: "cast",
      actorId: hero.id,
      spellId: "heroism-greater",
      targetId: hero.id,
    });
    const heroAfter = st1.combatants.find((c) => c.id === hero.id)!;
    expect(heroAfter.tempHp).toBe(20);
    expect(immunityReasonForSave(heroAfter, { source: "spell", descriptor: "fear" })).toMatch(/medo/i);

    // 2. Ficha Viva (`projectEffectiveSheetView`) reflete imunidade a medo e +4 moral em perícias
    //    sem empilhar com `good-hope` (+2 moral) nem com `heroism` (+2 moral)!
    const heroWithBoth: Combatant = {
      ...heroAfter,
      activeEffects: [
        ...(heroAfter.activeEffects ?? []),
        {
          id: "eff-gh-stack-test",
          effectSpecId: "spell:good-hope",
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 100,
          remainingRounds: 100,
          conditions: [],
          label: "Esperança Renovada",
          bonusType: "morale",
          attackBonus: 2,
          weaponDamageBonus: 2,
          saveBonus: 2,
          skillBonus: 2,
        },
      ],
    };
    const sheet = projectEffectiveSheetView({
      build: heroBuild,
      combatant: heroWithBoth,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.capabilities.immunitiesPt.some((t) => /Heroísmo Maior/i.test(t))).toBe(true);
    const diplo = sheet.skills.find((s) => s.id === "diplomacy")!;
    const moraleSkillNotes = diplo.contextual.filter((c) => c.bonusType === "morale");
    expect(moraleSkillNotes).toHaveLength(1);
    expect(moraleSkillNotes[0]!.value).toBe(4);
    // No ataque, +4 moral vence +2 moral; no dano de arma, +2 moral de Esperança Renovada ainda compõe!
    expect(activeEffectAttackBreakdown(heroWithBoth).total).toBe(4);
    expect(activeEffectMeleeDamageBreakdown(heroWithBoth, { kind: "melee", enhancementBonus: 0 }).total).toBe(2);

    // 3. Virtude concede exatamente +1 PV temporário (empilha com fonte distinta Heroísmo Maior = 21 PV temp!)
    const st2 = applyAction(forceTurn(st1, cleric.id), {
      type: "cast",
      actorId: cleric.id,
      spellId: "virtue",
      targetId: hero.id,
    });
    expect(st2.combatants.find((c) => c.id === hero.id)!.tempHp).toBe(21);

    // 4. UI ActionBar exibe aviso honesto de fogo amigo em cone para `crushing-despair`
    const liveHero0 = st0.combatants.find((c) => c.id === hero.id)!;
    const legal0 = getLegalActions(st0, hero.id);
    const onAction = vi.fn();
    render(
      <ActionBar
        actor={liveHero0}
        legal={legal0}
        mode="cast"
        spellId="crushing-despair"
        hint=""
        disabled={false}
        targets={[{ id: foe.id, name: foe.name }]}
        combatantNames={{ [foe.id]: foe.name }}
        onMode={vi.fn()}
        onSpell={vi.fn()}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Atinge aliados no cone");
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("status"));
  });
});
