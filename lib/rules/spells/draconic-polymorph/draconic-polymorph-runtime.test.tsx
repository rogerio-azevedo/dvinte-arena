// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionBar, readySpells } from "@/components/arena/ActionBar";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import {
  JOURNEY_RESOURCES_VERSION,
  extractCanonicalStoryHeroVitals,
} from "@/lib/campaign/journey-resources";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { startArenaCombat } from "@/lib/game/arena-session";
import { combatantFromBuild } from "@/lib/game/build-character";
import { advanceHeroVitalsGameTime } from "@/lib/game/gm-campaign/engine";
import { equipItem, equipItemByInstance } from "@/lib/game/inventory";
import { effectiveAbilityBreakdown } from "@/lib/rules/ability-breakdown";
import {
  applyAction,
  getLegalActions,
  startCombat,
  swapCost,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import {
  hydrateActiveTransformationOnCombatant,
  isEligibleDraconicPolymorphForm,
} from "@/lib/rules/transformation";
import { getWildShapeEquipmentState } from "@/lib/rules/wild-shape-equipment";
import type {
  ActiveTransformation,
  ArenaMap,
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
} from "@/lib/rules/types";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";
import { arenaPayload } from "@/lib/server/arena-payload";
import {
  buildSandboxSnapshot,
  sanitizeOfficialPlayableBuild,
} from "@/lib/server/arena-sandbox/snapshot";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import type { ArenaRecord } from "@/lib/server/models";
import { getMonster } from "@/lib/data/srd/monsters";

const OPEN_MAP: ArenaMap = { width: 18, height: 12, walls: [] };
const DOM6_ENTRY_ID = "prep:cleric:6:dom:anyspell-greater";

function makeTargetEnemy(id: string, x: number, y: number, overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id,
    name: `Alvo ${id}`,
    team: "monsters",
    position: { x, y },
    abilities: { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 180,
    maxHp: 180,
    armorBonus: 0,
    naturalArmor: 0,
    bab: 6,
    saves: { fort: 2, ref: 2, will: 2 },
    speed: 30,
    reachFeet: 5,
    attacks: [
      {
        id: "slam",
        name: "Pancada",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  return { ...base, ...overrides };
}

function advanceTo(state: CombatState, actorId: string): CombatState {
  let cur = state;
  for (let i = 0; i < 40; i++) {
    const active = cur.initiative[cur.turnIndex];
    if (active?.id === actorId) return cur;
    if (!active) break;
    cur = applyAction(cur, { type: "end-turn", actorId: active.id });
  }
  throw new Error(`Não foi possível avançar até o turno de ${actorId}`);
}

function buildRamzaComboCleric13(opts?: {
  level?: number;
  withScrollAndPrep?: boolean;
  withNormalPolymorphScroll?: boolean;
  armorId?: string | null;
  shieldId?: string | null;
}): {
  build: CharacterBuild;
  clubInstanceId: string;
  draconicScrollInstanceId?: string;
} {
  const level = opts?.level ?? 13;
  let build: CharacterBuild = {
    id: "qa-ramza-draconic-cleric",
    name: "Clérigo QA (Combo Dracônico)",
    raceId: "human",
    classId: "cleric",
    level,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    levelScores: { wis: Math.min(3, Math.floor(level / 4)) },
    skillRanks: { concentration: level + 3, spellcraft: level + 3 },
    feats: ["improved-initiative", "power-attack", "toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: opts?.armorId === undefined ? "full-plate" : opts.armorId,
    shieldId: opts?.shieldId === undefined ? "heavy-steel" : opts.shieldId,
    spells: ["bless", "cure-light-wounds"],
    xp: 78_000,
    goldCp: 10_000_000,
    ownerId: "owner-ramza-qa",
    grimoire: {
      preparedSpells: {
        "1": ["bless"],
        "2": ["bears-endurance"],
        "4": ["luminous-armor-greater"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
  };

  // Clava Média encantada +1 Flamejante por instância real
  const clubBuy = applyEconomyCommand(build, {
    action: "compose-buy",
    baseId: "club",
    masterwork: true,
    enhancement: 1,
    specialAbilityIds: ["ability-weap-flaming"],
    idempotencyKey: "qa-club-flaming-1",
  });
  if (!clubBuy.ok || !clubBuy.ledgerEntry?.instanceId) throw new Error("Falha ao forjar clava +1");
  const clubInstanceId = clubBuy.ledgerEntry.instanceId;
  const equipClub = equipItemByInstance(clubBuy.build, { instanceId: clubInstanceId, slot: "weapon" });
  if (!equipClub.ok) throw new Error(equipClub.error);
  build = equipClub.build;

  // Manto de Resistência +2 (shoulders) + Botas de Passos Largos (feet) + Periapto SAB +4 (neck)
  for (const [itemId, slot] of [
    ["cloak-resistance-2", "shoulders"],
    ["boots-striding", "feet"],
    ["periapt-wisdom-4", "neck"],
  ] as const) {
    const buy = applyEconomyCommand(build, { action: "buy", itemId, quantity: 1, idempotencyKey: `qa-buy-${itemId}` });
    if (!buy.ok) throw new Error(buy.error);
    const eq = equipItem(buy.build, itemId, slot);
    if (!eq.ok) throw new Error(eq.error);
    build = eq.build;
  }

  // Aprovação GM do Domínio do Feitiço + preparo de Anyspell (3º) e Anyspell Maior (6º)
  const approved = applyClassLevelCommand(
    build,
    { action: "set-ritual-approval", ritualId: SPELL_DOMAIN_GM_APPROVAL_ID, approved: true },
    { allowGmRitualApproval: true },
  );
  if (!approved.ok) throw new Error(approved.error);
  const withDomains = applyGrimoireCommand(approved.build, {
    action: "set-domains",
    domains: ["domain:sun", "domain:spell"],
  });
  if (!withDomains.ok) throw new Error(withDomains.error);
  build = withDomains.build;

  if (level >= 5) {
    const prep3 = applyGrimoireCommand(build, {
      action: "prepare",
      spellId: "anyspell",
      slotCircle: 3,
      domainSlot: true,
    });
    if (!prep3.ok) throw new Error(prep3.error);
    build = prep3.build;
  }
  if (level >= 11) {
    const prep6 = applyGrimoireCommand(build, {
      action: "prepare",
      spellId: "anyspell-greater",
      slotCircle: 6,
      domainSlot: true,
    });
    if (!prep6.ok) throw new Error(prep6.error);
    build = prep6.build;
  }

  let draconicScrollInstanceId: string | undefined;
  if (opts?.withScrollAndPrep !== false && level >= 11) {
    const scrollBuy = applyEconomyCommand(build, {
      action: "scroll-buy",
      spellId: "draconic-polymorph",
      tradition: "arcane",
      spellLevel: 5,
      idempotencyKey: "qa-buy-draconic-scroll",
    });
    if (!scrollBuy.ok) throw new Error(scrollBuy.error);
    const inst = scrollBuy.build.inventoryInstances?.find((i) =>
      i.itemId.startsWith("scroll-arcane-draconic-polymorph-cl"),
    );
    if (!inst) throw new Error("Pergaminho de Metamorfose Dracônica não encontrado");
    draconicScrollInstanceId = inst.instanceId;
    const prepped = prepareAnyspellOnBuild(scrollBuy.build, {
      domainSlotCircle: 6,
      spellId: "draconic-polymorph",
      sourceKind: "scroll",
      sourceInstanceId: draconicScrollInstanceId,
    });
    if (!prepped.ok) throw new Error(prepped.error);
    build = prepped.build;
  }

  if (opts?.withNormalPolymorphScroll) {
    const polyScroll = applyEconomyCommand(build, {
      action: "scroll-buy",
      spellId: "polymorph",
      tradition: "arcane",
      spellLevel: 4,
      idempotencyKey: "qa-buy-poly-scroll",
    });
    if (!polyScroll.ok) throw new Error(polyScroll.error);
    build = polyScroll.build;
  }

  return { build, clubInstanceId, draconicScrollInstanceId };
}

describe("Metamorfose Dracônica + Troll de Guerra + Equipamento Compatível (Fase B)", () => {
  test("V-only sem ASF (mesmo 50% de armadura+escudo), FOR 39/DES 16/CON 31, 780s CL13, máscara War Troll e reversão fiel", () => {
    const { build, clubInstanceId, draconicScrollInstanceId } = buildRamzaComboCleric13();

    // Pergaminho não consumido pelo ritual de Anyspell Maior
    expect(build.inventoryInstances?.find((i) => i.instanceId === draconicScrollInstanceId)?.charges).toBe(1);

    // 25 seeds diferentes com 50% ASF: 0 falhas e 0 rolagens de ASF
    for (let seed = 1; seed <= 25; seed++) {
      const hero = combatantFromBuild(build, { x: 3, y: 5 });
      expect(hero.arcaneSpellFailurePercent).toBe(50);
      let state = startCombat({
        seed,
        party: [hero],
        monsters: [makeTargetEnemy("orc", 12, 5)],
        map: OPEN_MAP,
      });
      state = advanceTo(state, hero.id);
      const legal = getLegalActions(state, hero.id);
      const draconicAction = legal.find(
        (a) =>
          a.type === "transform" &&
          a.transformationSource === "draconic-polymorph" &&
          a.formId === "war-troll" &&
          a.preparedEntryId === DOM6_ENTRY_ID,
      );
      expect(draconicAction).toBeDefined();
      const after = applyAction(state, draconicAction!);
      expect(after.log.some((e) => e.tag === "asf")).toBe(false);
      const wt = after.combatants.find((c) => c.id === hero.id)!;
      expect(wt.activeTransformation).toMatchObject({
        sourceKind: "draconic-polymorph",
        sourceLabelPt: "Metamorfose Dracônica",
        formId: "war-troll",
        remainingDurationSeconds: 780,
        totalDurationSeconds: 780,
        dispellable: true,
        canVoluntarilyRevert: true,
      });
      expect(wt.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
    }

    // Verificação detalhada de equipamento, breakdown, swap fail-closed, ausência de Ex SQ e reversão
    const hero = combatantFromBuild(build, { x: 3, y: 5 });
    hero.spareWeapons = [
      { itemId: "spare-dagger", attack: { ...hero.attacks[0]!, id: "spare-dagger" }, twoHanded: false, ready: true },
    ];
    const baseHero = structuredClone(hero);
    let state = startCombat({
      seed: 7,
      party: [hero],
      monsters: [makeTargetEnemy("orc", 12, 5)],
      map: OPEN_MAP,
    });
    state = advanceTo(state, hero.id);
    const after = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "war-troll",
      transformationSource: "draconic-polymorph",
      preparedEntryId: DOM6_ENTRY_ID,
    });
    const wt = after.combatants.find((c) => c.id === hero.id)!;

    // Stats, tamanho, alcance, deslocamento (40 base War Troll + 10 Botas de Passos Largos = 50!)
    expect(wt.size).toBe("large");
    expect(wt.reachFeet).toBe(10);
    expect(wt.speed).toBe(50);
    expect(wt.naturalArmor).toBe(14);
    expect(wt.maxHp).toBe(baseHero.maxHp); // CON da forma NÃO infla maxHp

    // Breakdown de Ficha Viva distingue Forma (31) + Metamorfose Dracônica (+8) = 39 FOR e 29+2 = 31 CON
    const strBd = effectiveAbilityBreakdown(wt, "str");
    expect(strBd.score).toBe(39);
    expect(strBd.contributions.some((c) => c.label === "Metamorfose Dracônica" && c.value === 8)).toBe(true);
    const conBd = effectiveAbilityBreakdown(wt, "con");
    expect(conBd.score).toBe(31);
    expect(conBd.contributions.some((c) => c.label === "Metamorfose Dracônica" && c.value === 2)).toBe(true);

    // Máscara curada War Troll: clava Média -2 leve (dados/encantamento preservados), armadura fundida,
    // escudo indisponível, manto +2 e botas continuam equipados, nenhuma arma/armadura do monstro!
    const mask = getWildShapeEquipmentState(wt)!;
    expect(mask.polymorphCaveTrollFit).toMatchObject({
      weaponInstanceId: clubInstanceId,
      sizeAttackPenalty: -2,
      effort: "light",
      occupiedHands: ["right"],
    });
    expect(mask.polymorphTrollGearMask).toMatchObject({ formId: "war-troll", armorMelded: true, shieldUnavailable: true });
    expect(mask.items.find((i) => i.slot === "armor")?.status).toBe("melded");
    expect(mask.items.find((i) => i.slot === "shield")?.status).toBe("unavailable");
    expect(mask.items.find((i) => i.slot === "shoulders")?.status).toBe("compatible");
    expect(mask.items.find((i) => i.slot === "feet")?.status).toBe("compatible");
    expect(mask.preservedResistance).toBe(2);
    expect(mask.preservedSpeedBonus).toBe(10);
    expect(wt.wornArmorBonus).toBe(0);
    expect(wt.wornShieldBonus).toBe(0);
    expect(wt.armorCheckPenalty).toBe(0);
    expect(wt.maxDex).toBeNull();
    expect(wt.arcaneSpellFailurePercent).toBe(0);

    const clubAtk = wt.attacks.find((a) => a.id === baseHero.weaponItemId)!;
    expect(clubAtk).toBeDefined();
    expect(clubAtk.damage).toBe(baseHero.attacks[0]!.damage);
    expect(clubAtk.damageBonus).toBe(baseHero.attacks[0]!.damageBonus);
    expect(clubAtk.attackBonus).toBe(baseHero.attacks[0]!.attackBonus - 2);
    expect(clubAtk.light).toBe(true);
    expect(clubAtk.twoHanded).toBe(false);
    expect(clubAtk.reachFeet).toBe(10);
    expect(clubAtk.extraDamage).toEqual(baseHero.attacks[0]!.extraDamage);
    expect(wt.naturalSlots?.map((s) => s.id)).toEqual(["claw-left", "bite"]);
    expect(wt.attacks.some((a) => a.id === "claw-right")).toBe(false);
    expect(wt.attacks.some((a) => /greatsword|longbow|espada grande|arco longo/i.test(`${a.id} ${a.name}`))).toBe(false);
    expect(swapCost(wt, "spare-dagger").allowed).toBe(false);

    // ZERO qualidades especiais Ex do Troll de Guerra (RD 5/adamantina, RM 20, Regeneração 9)
    expect(wt.damageReduction ?? 0).toBe(baseHero.damageReduction ?? 0);
    expect(wt.spellResistance ?? 0).toBe(baseHero.spellResistance ?? 0);
    expect(wt.abilitiesSpec?.some((s) => s.effect.kind === "regeneration" || s.effect.kind === "fast-healing")).toBe(false);

    // Ficha Viva reflete armadura fundida e escudo suspenso honestamente
    const sheet = projectEffectiveSheetView({
      build,
      combatant: wt,
      combat: after,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.equipmentStatus?.items.find((i) => i.slot === "armor")?.status).toBe("melded");
    expect(sheet.equipmentStatus?.items.find((i) => i.slot === "shoulders")?.status).toBe("compatible");
    expect(sheet.equipmentStatus?.items.find((i) => i.slot === "feet")?.status).toBe("compatible");

    // Reversão preserva slot Dom 6 gasto e dano real, restaurando equipamento/ASF/atributos sem drift
    wt.hp -= 12;
    const hpDamaged = wt.hp;
    const nextTurn = advanceTo(applyAction(after, { type: "end-turn", actorId: hero.id }), hero.id);
    const revertedState = applyAction(nextTurn, { type: "revert-form", actorId: hero.id });
    const restored = revertedState.combatants.find((c) => c.id === hero.id)!;
    expect(restored.activeTransformation).toBeUndefined();
    expect(restored.size).toBe("medium");
    expect(restored.abilities).toEqual(baseHero.abilities);
    expect(restored.wornArmorBonus).toBe(baseHero.wornArmorBonus);
    expect(restored.wornShieldBonus).toBe(baseHero.wornShieldBonus);
    expect(restored.arcaneSpellFailurePercent).toBe(50);
    expect(restored.attacks).toEqual(baseHero.attacks);
    expect(restored.hp).toBe(hpDamaged);
    expect(restored.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);
  });

  test("slot exato, alvo Pessoal, falha/retry sem queimar slot (Silêncio, AMF, ameaça não defensiva, DV>limite) e conjuração defensiva", () => {
    const { build } = buildRamzaComboCleric13();
    const hero = combatantFromBuild(build, { x: 4, y: 5 });
    const ally = makeCombatant({
      id: "ally-qa",
      name: "Aliado QA",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 40,
      maxHp: 40,
      armorBonus: 0,
      naturalArmor: 0,
      bab: 4,
      saves: { fort: 3, ref: 3, will: 3 },
      speed: 30,
      reachFeet: 5,
      attacks: [],
    });
    const enemy = makeTargetEnemy("foe", 14, 5);
    let state = startCombat({ seed: 11, party: [hero, ally], monsters: [enemy], map: OPEN_MAP });
    state = advanceTo(state, hero.id);

    // 1. Generic cast bloqueado sem gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: hero.id,
        targetId: hero.id,
        spellId: "draconic-polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      }),
    ).toThrow(/Transformar|Ação ilegal/);
    expect(state.combatants.find((c) => c.id === hero.id)!.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(false);

    // 2. Alvo não-self rejeitado sem gastar slot
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: hero.id,
        targetId: ally.id,
        formId: "war-troll",
        transformationSource: "draconic-polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      }),
    ).toThrow(/Pessoal/);

    // 3. Slot errado (sem preparedEntryId ou tentando usar slot de Draconic como Polymorph normal) rejeitado sem gastar slot
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: hero.id,
        formId: "war-troll",
        transformationSource: "draconic-polymorph",
      }),
    ).toThrow(/espaço autorizado/);
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: hero.id,
        formId: "war-troll",
        transformationSource: "polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      }),
    ).toThrow(/Metamorfose exige/);

    // 4. Silêncio mágico bloqueia componente verbal sem gastar slot; saindo do Silêncio o retry funciona!
    const silencedState = structuredClone(state);
    silencedState.zones = [
      {
        id: "zone-silence-qa",
        kind: "silence",
        spellId: "silence",
        sourceActorId: enemy.id,
        center: { x: 4, y: 5 },
        radiusFeet: 20,
        cells: ["3,4", "4,4", "5,4", "3,5", "4,5", "5,5", "3,6", "4,6", "5,6"],
        expiresRound: 10,
        casterLevel: 5,
      },
    ];
    expect(getLegalActions(silencedState, hero.id).some((a) => a.transformationSource === "draconic-polymorph")).toBe(false);
    expect(() =>
      applyAction(silencedState, {
        type: "transform",
        actorId: hero.id,
        formId: "war-troll",
        transformationSource: "draconic-polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      }),
    ).toThrow(/Silêncio/);
    expect(silencedState.combatants.find((c) => c.id === hero.id)!.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(false);

    // 5. Campo Antimagia bloqueia sem gastar slot
    const amfState = structuredClone(state);
    amfState.combatants.find((c) => c.id === ally.id)!.activeEffects = [
      {
        id: "eff-amf",
        effectSpecId: "spell:antimagic-field",
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        antimagicFieldRadiusFeet: 10,
        label: "Campo Antimagia",
      },
    ];
    expect(getLegalActions(amfState, hero.id).some((a) => a.transformationSource === "draconic-polymorph")).toBe(false);
    expect(() =>
      applyAction(amfState, {
        type: "transform",
        actorId: hero.id,
        formId: "war-troll",
        transformationSource: "draconic-polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      }),
    ).toThrow(/Antimagia/);

    // 6. Ameaça corpo a corpo: sem defensiva rejeita sem gastar slot; com defensiva rola Concentração CD 20 (15+5)!
    const threatened = structuredClone(state);
    threatened.combatants.find((c) => c.id === enemy.id)!.position = { x: 4, y: 6 };
    expect(() =>
      applyAction(threatened, {
        type: "transform",
        actorId: hero.id,
        formId: "war-troll",
        transformationSource: "draconic-polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      }),
    ).toThrow(/defensiva/);
    const defLegal = getLegalActions(threatened, hero.id).find(
      (a) =>
        a.type === "transform" &&
        a.transformationSource === "draconic-polymorph" &&
        a.formId === "war-troll" &&
        a.defensive === true,
    );
    expect(defLegal).toBeDefined();
    const afterDef = applyAction(threatened, defLegal!);
    const concLog = afterDef.log.find((e) => e.type === "concentration" && e.actorId === hero.id);
    expect(concLog?.dc).toBe(20);
    expect(afterDef.combatants.find((c) => c.id === hero.id)!.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);

    // 7. Limites de DV: 12 DV War Troll bloqueado para HD 11 ou CL 11; criatura >20 DV bloqueada mesmo em HD/CL 25!
    const warTroll = getMonster("war-troll");
    expect(isEligibleDraconicPolymorphForm(warTroll, 13, 13)).toMatchObject({ eligible: true, hd: 12 });
    expect(isEligibleDraconicPolymorphForm(warTroll, 11, 13).eligible).toBe(false);
    expect(isEligibleDraconicPolymorphForm(warTroll, 13, 11).eligible).toBe(false);
    const over20 = { ...warTroll, id: "synth-21hd-dragon", name: "Dragão 21 DV", hitDice: "21d12+120 (256 hp)" };
    expect(isEligibleDraconicPolymorphForm(over20, 25, 25).eligible).toBe(false);

    // Retry limpo após falhas prévias: ainda no `state` original, slot segue intacto e executa com sucesso
    const retryOk = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "war-troll",
      transformationSource: "draconic-polymorph",
      preparedEntryId: DOM6_ENTRY_ID,
    });
    expect(retryOk.combatants.find((c) => c.id === hero.id)!.activeTransformation?.formId).toBe("war-troll");
  });

  test("troca Metamorfose normal -> Metamorfose Dracônica não empilha duas formas, não soma +8/+2 duas vezes nem dá cura extra", () => {
    const { build } = buildRamzaComboCleric13();
    const hero = combatantFromBuild(build, { x: 3, y: 5 });
    // Adiciona 1 ocorrência de Polymorph normal para testar substituição normal -> dracônica
    hero.preparedEntries = [
      ...(hero.preparedEntries ?? []),
      {
        entryId: "prep:wizard:4:0",
        progressionId: "wizard",
        circle: 4,
        spellId: "polymorph",
        domainRestricted: false,
        executable: true,
        spent: false,
      },
    ];
    hero.spells = [...hero.spells, { id: "polymorph", remaining: 1, max: 1 }];
    hero.hp -= 20;

    let state = startCombat({ seed: 9, party: [hero], monsters: [makeTargetEnemy("orc", 12, 5)], map: OPEN_MAP });
    state = advanceTo(state, hero.id);

    // 1. Metamorfose normal em Troll de Guerra -> FOR 31, DES 16, CON 29 (+ cura natural de 1ª entrada)
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "war-troll",
      transformationSource: "polymorph",
      preparedEntryId: "prep:wizard:4:0",
    });
    const afterNormal = state.combatants.find((c) => c.id === hero.id)!;
    expect(afterNormal.abilities).toMatchObject({ str: 31, dex: 16, con: 29 });
    afterNormal.hp -= 5;
    const hpBeforeUpgrade = afterNormal.hp;
    const maxHpBeforeUpgrade = afterNormal.maxHp;

    // 2. Próximo turno: lança Metamorfose Dracônica na MESMA forma War Troll -> substitui limpo para FOR 39/CON 31
    state = advanceTo(applyAction(state, { type: "end-turn", actorId: hero.id }), hero.id);
    const legalUpgrade = getLegalActions(state, hero.id).find(
      (a) =>
        a.type === "transform" &&
        a.transformationSource === "draconic-polymorph" &&
        a.formId === "war-troll" &&
        a.preparedEntryId === DOM6_ENTRY_ID,
    );
    expect(legalUpgrade).toBeDefined();
    state = applyAction(state, legalUpgrade!);
    const afterDraconic = state.combatants.find((c) => c.id === hero.id)!;
    expect(afterDraconic.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
    expect(afterDraconic.hp).toBe(hpBeforeUpgrade); // Sem cura grátis ao substituir forma ativa!
    expect(afterDraconic.maxHp).toBe(maxHpBeforeUpgrade);
    expect(afterDraconic.activeTransformation?.baseSnapshot.size).toBe("medium"); // Snapshot original preservado!
  });

  test("Golpe Pasmante (Ext): dispara em clava e garra esquerda com CD 26 (28 com Vigor do Urso), nunca em mordida, suporta P3 interativo e imunidade de mortos-vivos", () => {
    const { build } = buildRamzaComboCleric13();
    const hero = combatantFromBuild(build, { x: 3, y: 5 });
    const livingFoe = makeTargetEnemy("bandit", 5, 5, {
      hp: 300,
      maxHp: 300,
      saves: { fort: -5, ref: 0, will: 0 }, // garante falha no TR Fort CD 26
    });
    const undeadFoe = makeTargetEnemy("skeleton", 5, 7, {
      hp: 300,
      maxHp: 300,
      undead: true,
      creatureType: "Undead",
      saves: { fort: -5, ref: 0, will: 0 },
    });

    let state = startCombat({ seed: 13, party: [hero], monsters: [livingFoe, undeadFoe], map: OPEN_MAP });
    state = advanceTo(state, hero.id);
    // Condição manual P3 + buff independente antes da transformação
    state.combatants.find((c) => c.id === hero.id)!.conditions.push("shaken");

    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "war-troll",
      transformationSource: "draconic-polymorph",
      preparedEntryId: DOM6_ENTRY_ID,
    });
    const wt = state.combatants.find((c) => c.id === hero.id)!;
    expect(wt.conditions).toContain("shaken"); // Condição manual P3 preservada!

    // Verifica spec de Golpe Pasmante: CD 26 (10 + floor(13/2) + mod CON 31=+10), vinculada à clava e garra esquerda, SEM mordida!
    const dazeSpec = wt.abilitiesSpec?.find((s) => s.id === "war-troll-dazing-blow");
    expect(dazeSpec).toBeDefined();
    expect(dazeSpec?.effect.saveDc).toBe(26);
    expect(dazeSpec?.attackIds).toContain(wt.weaponItemId);
    expect(dazeSpec?.attackIds).toContain("claw-left");
    expect(dazeSpec?.attackIds).not.toContain("bite");

    // 1. Ataque com CLAVA encantada -> garante acerto (evitando 1 natural da semente) e dispara Golpe Pasmante CD 26!
    let turnState = advanceTo(applyAction(state, { type: "end-turn", actorId: hero.id }), hero.id);
    const clubId = turnState.combatants.find((c) => c.id === hero.id)!.weaponItemId!;
    let afterClub: CombatState | null = null;
    for (let s = 1; s <= 15; s++) {
      const attemptState = structuredClone(turnState);
      attemptState.rngState = s * 9973;
      const attempt = applyAction(attemptState, {
        type: "attack",
        actorId: hero.id,
        targetId: livingFoe.id,
        attackId: clubId,
      });
      if (attempt.log.some((e) => e.type === "hit" && e.actorId === hero.id && e.attackId === clubId)) {
        afterClub = attempt;
        break;
      }
    }
    expect(afterClub).not.toBeNull();
    const clubSaveLog = afterClub!.log.find(
      (e) => e.type === "save" && e.sourceAbilityId === "war-troll-dazing-blow" && e.targetId === livingFoe.id,
    );
    expect(clubSaveLog?.dc).toBe(26);
    expect(afterClub!.combatants.find((c) => c.id === livingFoe.id)!.conditions).toContain("dazed");
    expect(afterClub!.log.some((e) => e.type === "condition" && e.tag === "dazed" && e.message.includes("pasmo"))).toBe(true);

    // Avança rodada completa -> alvo perde o turno pasmo e recupera limpo no início do próximo turno do War Troll!
    const afterRound = advanceTo(applyAction(afterClub!, { type: "end-turn", actorId: hero.id }), hero.id);
    expect(afterRound.log.some((e) => e.type === "daze" && e.actorId === livingFoe.id)).toBe(true);
    expect(afterRound.combatants.find((c) => c.id === livingFoe.id)!.conditions).not.toContain("dazed");

    // 2. Ataque com MORDIDA -> mesmo acertando, NÃO dispara Golpe Pasmante!
    let afterBite: CombatState | null = null;
    for (let s = 1; s <= 15; s++) {
      const biteState = structuredClone(turnState);
      biteState.rngState = s * 9973;
      const prevLogLen = biteState.log.length;
      const attempt = applyAction(biteState, {
        type: "attack",
        actorId: hero.id,
        targetId: livingFoe.id,
        attackId: "bite",
      });
      if (attempt.log.slice(prevLogLen).some((e) => e.type === "hit" && e.actorId === hero.id && e.attackId === "bite")) {
        expect(attempt.log.slice(prevLogLen).some((e) => e.sourceAbilityId === "war-troll-dazing-blow")).toBe(false);
        afterBite = attempt;
        break;
      }
    }
    expect(afterBite).not.toBeNull();

    // 3. Morto-vivo é imune ao Golpe Pasmante (Fortitude)!
    let afterUndead: CombatState | null = null;
    for (let s = 1; s <= 15; s++) {
      const undeadState = structuredClone(turnState);
      undeadState.rngState = s * 9973;
      undeadState.combatants.find((c) => c.id === undeadFoe.id)!.position = { x: 5, y: 6 };
      const attempt = applyAction(undeadState, {
        type: "attack",
        actorId: hero.id,
        targetId: undeadFoe.id,
        attackId: "claw-left",
      });
      if (attempt.log.some((e) => e.type === "hit" && e.actorId === hero.id && e.targetId === undeadFoe.id)) {
        afterUndead = attempt;
        break;
      }
    }
    expect(afterUndead).not.toBeNull();
    expect(afterUndead!.combatants.find((c) => c.id === undeadFoe.id)!.conditions).not.toContain("dazed");
    expect(afterUndead!.log.some((e) => e.sourceAbilityId === "war-troll-dazing-blow" && e.message.includes("imune"))).toBe(true);

    // 4. Dinâmica de CON no gatilho: Vigor do Urso (+4 CON -> CON 35 / +12) eleva CD para 28!
    let afterBuffed: CombatState | null = null;
    for (let s = 1; s <= 15; s++) {
      const buffedState = structuredClone(turnState);
      buffedState.rngState = s * 9973;
      buffedState.combatants.find((c) => c.id === hero.id)!.activeEffects = [
        {
          id: "eff-bears",
          effectSpecId: "spell:bears-endurance",
          appliedRound: 1,
          durationRounds: 100,
          remainingRounds: 100,
          conditions: [],
          abilityBonus: { con: 4 },
          label: "Vigor do Urso",
        },
      ];
      const attempt = applyAction(buffedState, {
        type: "attack",
        actorId: hero.id,
        targetId: livingFoe.id,
        attackId: "claw-left",
      });
      if (attempt.log.some((e) => e.type === "hit" && e.actorId === hero.id && e.attackId === "claw-left")) {
        afterBuffed = attempt;
        break;
      }
    }
    expect(afterBuffed).not.toBeNull();
    const buffedSave = afterBuffed!.log.find(
      (e) => e.type === "save" && e.sourceAbilityId === "war-troll-dazing-blow" && e.targetId === livingFoe.id,
    );
    expect(buffedSave?.dc).toBe(28);

    // 5. P3 Interativo: alvo controlado por humano recebe prompt pendente `monster-on-hit-save` CD 26!
    let afterP3Hit: CombatState | null = null;
    for (let s = 1; s <= 15; s++) {
      const p3State = structuredClone(turnState);
      p3State.rngState = s * 9973;
      p3State.combatants.find((c) => c.id === livingFoe.id)!.ownerId = "player-defender";
      p3State.interactiveRolls = {
        enabled: true,
        version: 1,
        nextSeq: 1,
        pending: [],
        recentResolved: [],
        mode: "players-only",
        timeoutMs: 30_000,
      };
      const attempt = applyAction(p3State, {
        type: "attack",
        actorId: hero.id,
        targetId: livingFoe.id,
        attackId: clubId,
      });
      if (attempt.log.some((e) => e.type === "hit" && e.actorId === hero.id && e.attackId === clubId)) {
        afterP3Hit = attempt;
        break;
      }
    }
    expect(afterP3Hit).not.toBeNull();
    const pendingSave = afterP3Hit!.interactiveRolls?.pending.find(
      (r) => r.status === "pending" && r.continuation.kind === "monster-on-hit-save" && r.continuation.abilityId === "war-troll-dazing-blow",
    );
    expect(pendingSave).toBeDefined();
    expect(pendingSave?.dc).toBe(26);
    const resolvedP3 = applyAction(afterP3Hit!, {
      type: "resolve-roll",
      actorId: livingFoe.id,
      rollRequestId: pendingSave!.id,
      expectedRollVersion: afterP3Hit!.interactiveRolls!.version,
    });
    expect(resolvedP3.combatants.find((c) => c.id === livingFoe.id)!.conditions).toContain("dazed");
  });

  test("multi-host (Local, Online projeção/privacidade, Story Solo/Co-op reload+expiração, Sandbox isolamento) e ActionBar UI", () => {
    const { build } = buildRamzaComboCleric13();
    const chapter = getCampaignChapter(FIRST_CHAPTER_ID)!;

    // 1. Arena Local + ActionBar UI render
    const localSession = startArenaCombat({ builds: [build], stage: 1, seed: 42, autoMonsters: false });
    let localCombat = localSession.combat;
    localCombat.combatants.filter((c) => c.team === "monsters").forEach((m, idx) => {
      m.position = { x: Math.min(localCombat.map.width - 1, 10 + idx), y: 5 };
    });
    localCombat.combatants.find((c) => c.id === build.id)!.position = { x: 3, y: 5 };
    localCombat = advanceTo(localCombat, build.id);
    const localActor = localCombat.combatants.find((c) => c.id === build.id)!;
    expect(readySpells(localActor).some((s) => s.id === "draconic-polymorph")).toBe(true);

    const legalLocal = getLegalActions(localCombat, build.id);
    const dispatched: CombatAction[] = [];
    render(
      <ActionBar
        actor={localActor}
        legal={legalLocal}
        mode="move"
        onMode={() => {}}
        attackId={null}
        onAttack={() => {}}
        spellId={null}
        onSpell={() => {}}
        onAction={(act) => dispatched.push(act)}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Transformar/i }));
    const warTrollBtn = screen.getByTestId("transform-option-draconic-polymorph-war-troll");
    expect(warTrollBtn.textContent).toContain("Troll de Guerra");
    expect(warTrollBtn.textContent).toContain("FOR 39");
    expect(warTrollBtn.textContent).toContain("CON 31");
    expect(warTrollBtn.textContent).toContain("sem ASF");
    fireEvent.click(warTrollBtn);
    expect(dispatched).toHaveLength(1);
    localCombat = applyAction(localCombat, dispatched[0]!);
    expect(localCombat.combatants.find((c) => c.id === build.id)!.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });

    // 2. Arena Online: owner vê War Troll completo; oponente não recebe preparo privado de Anyspell
    const onlineBuild = sanitizeOfficialPlayableBuild(build, build.ownerId!);
    const pvpCombat = structuredClone(localCombat);
    const rivalUnit = pvpCombat.combatants.find((c) => c.team === "monsters")!;
    rivalUnit.ownerId = "other-user-qa";
    const record = {
      id: "qa-arena-draconic",
      mode: "pvp",
      stage: 1,
      seed: 42,
      builds: [onlineBuild],
      combat: pvpCombat,
      title: "QA Draconic",
      log: [],
      version: 1,
      reward: null,
      damageHistory: {},
      trades: [],
      updatedAt: new Date(),
    } as unknown as ArenaRecord;
    const ownerView = arenaPayload(record, build.ownerId!);
    const rivalView = arenaPayload(record, "other-user-qa");
    expect(ownerView.combat.combatants.find((c) => c.id === build.id)!.activeTransformation?.formId).toBe("war-troll");
    expect(rivalView.builds[0]?.grimoire?.anyspellPreparations).toBeUndefined();

    // 3. Story Solo & Co-op: persistência em HeroVitals, avanço de tempo, reload e expiração limpa após 780s
    for (const storyMode of ["story-solo", "story-coop"] as const) {
      let storyCombat = buildCampaignChapterCombat({
        chapter,
        party: [build],
        storyMode,
        journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      }).combat;
      storyCombat.combatants.filter((c) => c.team === "monsters").forEach((m, idx) => {
        m.position = { x: Math.min(storyCombat.map.width - 1, 10 + idx), y: 5 };
      });
      storyCombat.combatants.find((c) => c.id === build.id)!.position = { x: 3, y: 5 };
      storyCombat = advanceTo(storyCombat, build.id);
      storyCombat = applyAction(storyCombat, {
        type: "transform",
        actorId: build.id,
        formId: "war-troll",
        transformationSource: "draconic-polymorph",
        preparedEntryId: DOM6_ENTRY_ID,
      });
      const activeActor = storyCombat.combatants.find((c) => c.id === build.id)!;
      const vitals = extractCanonicalStoryHeroVitals(activeActor, build, "2026-12-27T00:00:00Z");

      // Avança 300s (5 min) -> recarrega próximo combate mantendo War Troll FOR 39/CON 31 e 480s restantes
      const after5Min = advanceHeroVitalsGameTime(vitals, 300, "2026-12-27T00:05:00Z");
      const reloaded = buildCampaignChapterCombat({
        chapter,
        party: [build],
        storyMode,
        journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
        partyVitals: { [build.id]: JSON.parse(JSON.stringify(after5Min)) },
      }).combat;
      const reloadedActor = reloaded.combatants.find((c) => c.id === build.id)!;
      expect(reloadedActor.activeTransformation).toMatchObject({
        sourceKind: "draconic-polymorph",
        formId: "war-troll",
        remainingDurationSeconds: 480,
      });
      expect(reloadedActor.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
      expect(reloadedActor.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);
      expect(getWildShapeEquipmentState(reloadedActor)?.polymorphCaveTrollFit?.sizeAttackPenalty).toBe(-2);

      // Avança mais 600s (total 900s > 780s) -> expira completamente, volta à forma natural Medium e mantém Dom 6 gasto!
      const afterExpiry = advanceHeroVitalsGameTime(after5Min, 600, "2026-12-27T00:15:00Z");
      const expiredCombat = buildCampaignChapterCombat({
        chapter,
        party: [build],
        storyMode,
        journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
        partyVitals: { [build.id]: JSON.parse(JSON.stringify(afterExpiry)) },
      }).combat;
      const expiredActor = expiredCombat.combatants.find((c) => c.id === build.id)!;
      expect(expiredActor.activeTransformation).toBeUndefined();
      expect(expiredActor.size).toBe("medium");
      expect(expiredActor.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);
    }

    // 4. Arena Sandbox snapshot: isola completamente o preparo sem mutar o build original
    const cleanBase = buildRamzaComboCleric13({ withScrollAndPrep: false });
    const scrollBuy = applyEconomyCommand(cleanBase.build, {
      action: "scroll-buy",
      spellId: "draconic-polymorph",
      tradition: "arcane",
      spellLevel: 5,
      idempotencyKey: "qa-sbx-scroll",
    });
    if (!scrollBuy.ok) throw new Error(scrollBuy.error);
    const sbx = buildSandboxSnapshot({
      sourceBuild: scrollBuy.build,
      ownerId: scrollBuy.build.ownerId!,
      instanceId: "sbx_draconic_qa",
    });
    const sbxScroll = sbx.inventoryInstances!.find((i) => i.itemId === "scroll-arcane-draconic-polymorph-cl9")!;
    const sbxPrepped = prepareAnyspellOnBuild(sbx, {
      domainSlotCircle: 6,
      spellId: "draconic-polymorph",
      sourceKind: "scroll",
      sourceInstanceId: sbxScroll.instanceId,
    });
    expect(sbxPrepped.ok).toBe(true);
    expect(scrollBuy.build.grimoire?.anyspellPreparations).toBeUndefined();
    const copyTr = JSON.parse(JSON.stringify(localCombat.combatants.find((c) => c.id === build.id)!.activeTransformation)) as ActiveTransformation;
    const hydrated = combatantFromBuild(build, { x: 2, y: 2 });
    hydrateActiveTransformationOnCombatant(hydrated, copyTr);
    expect(hydrated.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
  });
});
