import { describe, expect, test } from "vitest";
import { createStoryCompanionSnapshot } from "@/lib/campaign/companions";
import { advanceJourneyGameTime, computeUnbuffedBaseMaxHp } from "@/lib/campaign/journey-resources";
import {
  buildPartyResourceStatusViews,
  executeOutOfCombatAction,
  listHeroOutOfCombatOptions,
} from "@/lib/campaign/out-of-combat";
import { applyCompletedJourneyRest } from "@/lib/campaign/rest";
import { beginPostCombatExploration } from "@/lib/campaign/post-combat";
import {
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { advanceJourneyScene, startJourneyEncounter } from "@/lib/campaign/journey";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { generateCharacter } from "@/lib/game/generate-character";
import { immunityReasonForSave } from "@/lib/rules/checks";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import { initialSave, restore, snapshot, transition } from "@/lib/server/campaign/rules";

const T0 = "2026-12-26T10:00:00.000Z";
const T1 = "2026-12-26T10:02:00.000Z";

function makeParty() {
  const gBase = generateCharacter({ level: 13, classId: "fighter", seed: 1301 });
  const gunther: CharacterBuild = {
    ...gBase,
    id: "hero-gunther",
    ownerId: "u1",
    name: "Gunther",
    bag: ["potion-cure-light", "alchemists-fire"],
    inventoryInstances: [
      {
        instanceId: "inst-pot-1",
        itemId: "potion-cure-light",
        quantity: 1,
        identified: true,
        origin: "starting",
        rulesVersion: "1",
      },
      {
        instanceId: "inst-wand-1",
        itemId: "wand-cure-light-wounds",
        quantity: 1,
        charges: 5,
        maxCharges: 50,
        identified: true,
        origin: "starting",
        rulesVersion: "1",
      },
    ],
  };

  const rBase = generateCharacter({ level: 13, classId: "cleric", seed: 1302 });
  const ramza: CharacterBuild = {
    ...rBase,
    id: "hero-ramza",
    ownerId: "u2",
    name: "Ramza",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    spells: ["bless", "cure-light-wounds", "aid", "shield-of-faith", "stoneskin", "restoration"],
    grimoire: {
      preparedSpells: {
        "1": ["bless", "shield-of-faith"],
        "2": ["aid"],
        "4": ["restoration"],
      },
      revision: 1,
    },
  };

  const sBase = generateCharacter({ level: 13, classId: "druid", seed: 1303 });
  const summit: CharacterBuild = {
    ...sBase,
    id: "hero-summit",
    ownerId: "u3",
    name: "Summit",
    alignment: "NB",
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    feats: ["natural-spell", "toughness", "iron-will", "combat-casting", "dodge"],
    spells: ["cure-light-wounds", "barkskin"],
    grimoire: {
      preparedSpells: {
        "1": ["cure-light-wounds"],
        "2": ["barkskin"],
      },
      revision: 1,
    },
  };

  const draft = {
    speciesId: "deinonychus",
    knownTricks: ["attack", "defend", "heel"] as AnimalCompanionRecord["knownTricks"],
    bonusTricks: ["come"] as AnimalCompanionRecord["bonusTricks"],
    feats: [] as string[],
    skillRanks: {} as Record<string, number>,
  };
  const sheet = computeAnimalCompanionSheet(summit, draft);
  const sourceDino: AnimalCompanionRecord = {
    id: "comp-dino-ooc",
    ownerContext: "character",
    ownerEntityId: summit.id,
    ownerUserId: "u3",
    kind: "animal-companion",
    name: "Dino",
    speciesId: "deinonychus",
    miniId: sheet.species.companionMiniId,
    status: "active",
    knownTricks: draft.knownTricks,
    bonusTricks: draft.bonusTricks,
    feats: [],
    skillRanks: {},
    vitals: {
      currentHp: Math.max(1, sheet.maxHp - 20),
      maxHp: sheet.maxHp,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: T0,
    },
    revision: 1,
    createdAt: T0,
    updatedAt: T0,
  };
  const storyDino = createStoryCompanionSnapshot({
    sourceCompanion: sourceDino,
    ownerHero: summit,
    ownerUserId: "u3",
    timestamp: T0,
  })!;

  return { gunther, ramza, summit, storyDino };
}

describe("Fatia B/P1 — Ações fora de combate (curas, buffs, consumíveis, Forma Selvagem, Dino e Co-op ACL)", () => {
  test("Ramza spontaneous cure conversion, Gunther potion/wand, Summit Wild Shape + healing Dino all spend real resources once and persist into next combat", () => {
    const { gunther, ramza, summit, storyDino } = makeParty();
    let save = createInitialCampaignSave([gunther, ramza, summit], T0);
    save = {
      ...save,
      companions: [storyDino],
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: [],
          updatedAt: T0,
        },
        [ramza.id]: {
          currentHp: computeUnbuffedBaseMaxHp(ramza),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          updatedAt: T0,
        },
        [summit.id]: {
          currentHp: computeUnbuffedBaseMaxHp(summit) - 10,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(summit),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    // Abre Cap. 1 introdução para preparar antes ou depois da luta
    save = { ...save, phase: "chapter_intro" };

    // 1) Ramza lista opções: tem cura espontânea (convertendo Bless/Shield of Faith) e Restoration bloqueada por pó de diamante
    const ramzaOpts = listHeroOutOfCombatOptions(save, ramza.id)!;
    expect(ramzaOpts.canActNow).toBe(true);
    expect(ramzaOpts.blockedSpells.some((b) => b.spellId === "restoration")).toBe(true);
    const conv = ramzaOpts.cureConversions.find((c) => c.cureSpellId === "cure-light-wounds")!;
    expect(conv).toBeDefined();
    expect(conv.eligibleTargetIds).toContain(gunther.id);

    // Ramza converte um slot preparado para curar Gunther (2 PV -> > 2 PV)
    const afterCure = executeOutOfCombatAction(
      save,
      {
        kind: "convert-cleric-cure",
        actorId: ramza.id,
        spellId: conv.cureSpellId,
        preparedEntryId: conv.sacrificedEntryId,
        targetId: gunther.id,
      },
      T1,
    );
    save = afterCure.save;
    const guntherHpAfterCure = save.partyVitals![gunther.id]!.currentHp;
    expect(guntherHpAfterCure).toBeGreaterThan(2);
    expect(save.partyVitals![ramza.id]!.spentPreparedEntryIds).toContain(conv.sacrificedEntryId);
    expect(save.journeyClock?.elapsedSeconds).toBe(6);
    expect(save.journeyResources?.recentCasts).toHaveLength(1);

    // 2) Gunther bebe 1 poção de cura (consome 1 vez, rejeita fogo alquímico fora de combate)
    const guntherOpts = listHeroOutOfCombatOptions(save, gunther.id)!;
    expect(guntherOpts.consumables.some((c) => c.itemId === "alchemists-fire")).toBe(false);
    expect(guntherOpts.consumables.some((c) => c.itemId === "potion-cure-light")).toBe(true);
    expect(() =>
      executeOutOfCombatAction(
        save,
        { kind: "use-item", actorId: gunther.id, itemId: "alchemists-fire", targetId: gunther.id },
        T1,
      ),
    ).toThrow(/não pode ser usado/i);

    const afterPotion = executeOutOfCombatAction(
      save,
      { kind: "use-item", actorId: gunther.id, itemId: "potion-cure-light", targetId: gunther.id },
      T1,
    );
    expect(afterPotion.summaryPt).not.toMatch(/Nenhum adversário ativo no tabuleiro/i);
    save = afterPotion.save;
    expect(save.partyVitals![gunther.id]!.currentHp).toBeGreaterThan(guntherHpAfterCure);
    expect(save.party.find((h) => h.id === gunther.id)!.bag).not.toContain("potion-cure-light");
    expect(
      save.party
        .find((h) => h.id === gunther.id)!
        .inventoryInstances?.find((i) => i.instanceId === "inst-pot-1"),
    ).toBeUndefined();

    // 3) Summit cura o Dino e assume Forma Selvagem (gasta uso real e persiste na troca de cena/combate)
    const summitOpts = listHeroOutOfCombatOptions(save, summit.id)!;
    const dinoTarget = summitOpts.targets.find((t) => t.isCompanion)!;
    expect(dinoTarget).toBeDefined();
    const dinoHpBefore = dinoTarget.hp;
    const clwOpt = summitOpts.spells.find((s) => s.spellId === "cure-light-wounds")!;
    save = executeOutOfCombatAction(
      save,
      {
        kind: "cast",
        actorId: summit.id,
        spellId: clwOpt.spellId,
        preparedEntryId: clwOpt.preparedEntryId,
        targetId: dinoTarget.id,
      },
      T1,
    ).save;
    expect(save.companions![0]!.vitals.currentHp).toBeGreaterThan(dinoHpBefore);

    const wsOpt = summitOpts.abilities.find((a) => a.kind === "transform" && a.formId)!;
    expect(wsOpt).toBeDefined();
    save = executeOutOfCombatAction(
      save,
      {
        kind: "transform",
        actorId: summit.id,
        formId: wsOpt.formId!,
        transformationSource: "wild-shape",
      },
      T1,
    ).save;
    expect(save.partyVitals![summit.id]!.wildShapeUsesSpent).toBe(1);
    expect(save.partyVitals![summit.id]!.activeTransformation?.formId).toBe(wsOpt.formId);

    // Reload + entrada em combate preserva tudo sem restaurar slots, poções ou Forma Selvagem
    const reloaded = parseCampaignSave(JSON.stringify(save)).save;
    const inCombat = startChapterCombat(reloaded, FIRST_CHAPTER_ID, T1);
    const summitUnit = inCombat.activeCombat!.combatants.find((c) => c.id === summit.id)!;
    const ramzaUnit = inCombat.activeCombat!.combatants.find((c) => c.id === ramza.id)!;
    expect(summitUnit.activeTransformation?.formId).toBe(wsOpt.formId);
    expect(summitUnit.wildShapeUsesRemaining).toBe((summitUnit.wildShapeUsesMax ?? 3) - 1);
    expect(
      ramzaUnit.preparedEntries?.find((e) => e.entryId === conv.sacrificedEntryId)?.spent,
    ).toBe(true);
    expect(inCombat.party.find((h) => h.id === gunther.id)!.bag).not.toContain("potion-cure-light");
  });

  test("post-combat victory exploration allows healing/potions and syncs activeCombat + next chapter", () => {
    const { gunther, ramza } = makeParty();
    let save = createInitialCampaignSave([gunther, ramza], T0);
    save = startChapterCombat(save, FIRST_CHAPTER_ID, T0);
    const wonCombat = structuredClone(save.activeCombat!);
    wonCombat.status = "party_won";
    wonCombat.combatants.find((c) => c.id === gunther.id)!.hp = 2;
    wonCombat.combatants = wonCombat.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    );
    save = updateActiveCombat(save, wonCombat, T1);
    save = beginPostCombatExploration(save, T1);

    // Durante exploração livre pós-combate, Gunther bebe sua poção
    const afterPot = executeOutOfCombatAction(
      save,
      { kind: "use-item", actorId: gunther.id, itemId: "potion-cure-light", targetId: gunther.id },
      T1,
    );
    save = afterPot.save;
    expect(save.partyVitals![gunther.id]!.currentHp).toBeGreaterThan(2);
    expect(save.activeCombat!.combatants.find((c) => c.id === gunther.id)!.hp).toBe(
      save.partyVitals![gunther.id]!.currentHp,
    );

    // Avança para Cap. 2 com os novos PV e sem a poção gasta
    save = finishChapterScreen(save, T1);
    save = openChapterIntro(save, "ch02-moinho-abandonado", T1);
    save = advanceJourneyScene(save, T1);
    save = startJourneyEncounter(save, T1);
    expect(save.activeCombat!.combatants.find((c) => c.id === gunther.id)!.hp).toBe(
      save.partyVitals![gunther.id]!.currentHp,
    );
    expect(buildPartyResourceStatusViews(save).find((v) => v.heroId === gunther.id)?.hp).toBe(
      save.partyVitals![gunther.id]!.currentHp,
    );
  });

  test("Co-op prepare-action enforces strict hero ownership (player A cannot spend player B's slots/potions) and blocks during active combat", () => {
    const { gunther, ramza } = makeParty();
    let save: CampaignSaveV1 = {
      ...initialSave(
        gunther,
        { version: 1, difficulty: "adventurer", startingLevel: 13 },
        T0,
        { allowAnyLevel: true },
      ),
      party: [gunther, ramza],
      phase: "chapter_intro",
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: [],
          updatedAt: T0,
        },
      },
    };

    const opts = listHeroOutOfCombatOptions(save, ramza.id)!;
    const bless = opts.spells.find((s) => s.spellId === "bless")!;

    // u1 (dono de Gunther, mesmo sendo host!) NÃO pode gastar slot de Ramza (u2)
    expect(() =>
      transition(
        save,
        "u1",
        true,
        {
          type: "prepare-action",
          action: {
            kind: "cast",
            actorId: ramza.id,
            spellId: bless.spellId,
            preparedEntryId: bless.preparedEntryId,
            targetId: ramza.id,
          },
        },
        T1,
      ),
    ).toThrow("denied");

    // u2 (dono de Ramza) pode conjurar Bênção em si/grupo normalmente
    save = transition(
      save,
      "u2",
      false,
      {
        type: "prepare-action",
        action: {
          kind: "cast",
          actorId: ramza.id,
          spellId: bless.spellId,
          preparedEntryId: bless.preparedEntryId,
          targetId: ramza.id,
        },
      },
      T1,
    );
    expect(save.partyVitals![ramza.id]!.spentPreparedEntryIds).toContain(bless.preparedEntryId);
    expect(save.partyVitals![gunther.id]!.activeEffects?.some((e) => e.effectSpecId === "spell:bless")).toBe(true);

    // Sobrevive a snapshot/restore estrito do Co-op
    const restored = restore(JSON.parse(JSON.stringify(snapshot(save))), save.revision, [
      { userId: "u1", classId: "fighter", hero: save.party[0]! },
      { userId: "u2", classId: "cleric", hero: save.party[1]! },
    ]);
    expect(restored.partyVitals![ramza.id]!.spentPreparedEntryIds).toContain(bless.preparedEntryId);

    // Durante combate ativo, prepare-action é rejeitado com conflict
    const fighting = transition(restored, "u1", true, { type: "start" }, T1);
    expect(() =>
      transition(
        fighting,
        "u1",
        true,
        {
          type: "prepare-action",
          action: {
            kind: "use-item",
            actorId: gunther.id,
            itemId: "potion-cure-light",
            targetId: gunther.id,
          },
        },
        T1,
      ),
    ).toThrow("conflict");
  });
});

test("Preparar Grupo: DMM Persistente real de Ramza, custo exato, reload, descanso e ACL Coop",()=>{
  const {ramza:base}=makeParty();
  const wanted=["extend-spell","persistent-spell","divine-metamagic","extra-turning"];
  const ramza:CharacterBuild={...base,feats:[...wanted,...base.feats.filter(f=>!wanted.includes(f))].slice(0,base.feats.length),
    divineMetamagicFeatId:"persistent-spell",bag:[...(base.bag??[]),"nightstick"],
    spells:["divine-favor","bless","shield-of-faith","restoration"],
    grimoire:{preparedSpells:{"1":["divine-favor","bless","shield-of-faith"],"4":["restoration"]},revision:1},
  };
  const save={...createInitialCampaignSave([ramza],T0),phase:"chapter_intro" as const};
  const opts=listHeroOutOfCombatOptions(save,ramza.id)!;
  const normal=opts.spells.find(s=>s.spellId==="divine-favor"&&!s.metamagic)!;
  const dmm=opts.spells.find(s=>s.spellId==="divine-favor"&&s.metamagic)!;
  expect(dmm.preparedEntryId).toBe(normal.preparedEntryId);
  expect(dmm.costLabel).toContain("7 expulsões");
  expect(opts.spells.some(s=>s.spellId==="shield-of-faith"&&s.metamagic)).toBe(false);
  expect(opts.spells.some(s=>s.spellId==="restoration"&&s.metamagic)).toBe(false);
  const action={kind:"cast" as const,actorId:ramza.id,targetId:ramza.id,spellId:dmm.spellId,
    preparedEntryId:dmm.preparedEntryId!,metamagic:dmm.metamagic!};
  const before=structuredClone(save);
  const after=executeOutOfCombatAction(save,action,T1).save;
  expect(save).toEqual(before);
  const vitals=after.partyVitals![ramza.id]!;
  expect(vitals.dailyClassResources?.turnUndeadSpent).toBe(7);
  expect(vitals.spentPreparedEntryIds).toContain(dmm.preparedEntryId);
  expect(vitals.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")).toMatchObject({
    durationKind:"hours-24",durationRounds:14400,remainingRounds:14400,
    metamagic:{featId:"persistent-spell",paidWithDmm:true,turnUndeadSpent:7},
  });
  const restored=parseCampaignSave(JSON.stringify(after)).save;
  expect(restored.partyVitals![ramza.id]!.dailyClassResources?.turnUndeadSpent).toBe(7);
  expect(listHeroOutOfCombatOptions(restored,ramza.id)!.spells.some(s=>s.preparedEntryId===dmm.preparedEntryId)).toBe(false);
  expect(()=>executeOutOfCombatAction(restored,action,T1)).toThrow();
  const noLegacy={...save,journeyResourcesVersion:undefined};
  expect(listHeroOutOfCombatOptions(noLegacy,ramza.id)!.spells.some(s=>s.metamagic)).toBe(false);
  expect(()=>executeOutOfCombatAction(noLegacy,action,T1)).toThrow();
  expect(()=>executeOutOfCombatAction(save,{...action,preparedEntryId:undefined},T1)).toThrow();
  expect(()=>executeOutOfCombatAction(save,{...action,spellId:"shield-of-faith"},T1)).toThrow();
  expect(()=>executeOutOfCombatAction(save,{...action,metamagic:{featId:"extend-spell",paidWithDmm:true}},T1)).toThrow();
  const insufficient={...save,partyVitals:{[ramza.id]:{...vitals,spentPreparedEntryIds:[],activeEffects:[],dailyClassResources:{turnUndeadSpent:99}}}};
  expect(listHeroOutOfCombatOptions(insufficient,ramza.id)!.spells.some(s=>s.metamagic)).toBe(false);
  expect(()=>executeOutOfCombatAction(insufficient,action,T1)).toThrow();
  // Strict online host ACL and same actual resource mutation.
  expect(()=>transition(save,"unauthorized",false,{type:"prepare-action",action},T1)).toThrow("denied");
  const coop=transition(save,ramza.ownerId!,true,{type:"prepare-action",action},T1);
  expect(coop.partyVitals![ramza.id]!.dailyClassResources?.turnUndeadSpent).toBe(7);
  expect(()=>transition(coop,ramza.ownerId!,true,{type:"prepare-action",action},T1)).toThrow();
  const later=advanceJourneyGameTime(restored,3600,T1);
  expect(later.partyVitals![ramza.id]!.activeEffects?.find(e=>e.effectSpecId==="spell:divine-favor")?.remainingSeconds).toBe(23*3600);
  const rest=applyCompletedJourneyRest(restored,{mode:"bed-rest-24h",includeSpellPreparation:true,ledgerKey:"dmm-rest-qa"},T1).save;
  expect(rest.partyVitals![ramza.id]!.activeEffects?.some(e=>e.effectSpecId==="spell:divine-favor")??false).toBe(false);
  expect(rest.partyVitals![ramza.id]!.dailyClassResources?.turnUndeadSpent??0).toBe(0);
  const twice=applyCompletedJourneyRest(rest,{mode:"bed-rest-24h",includeSpellPreparation:true,ledgerKey:"dmm-rest-qa"},T1).save;
  expect(twice).toEqual(rest);
});

test("Story cura fora de combate liquida sacrifício no mesmo tick e gasta slot uma vez",()=>{
 const {gunther,ramza}=makeParty();
 const save={...createInitialCampaignSave([gunther,ramza],T0),phase:"chapter_intro" as const,partyVitals:{
   [gunther.id]:{currentHp:2,maxHpSnapshot:computeUnbuffedBaseMaxHp(gunther),conditions:[],updatedAt:T0,activeEffects:[]},
   [ramza.id]:{currentHp:computeUnbuffedBaseMaxHp(ramza),maxHpSnapshot:computeUnbuffedBaseMaxHp(ramza),conditions:[],updatedAt:T0,activeEffects:[]},
 } as Record<string,import("@/lib/rules/types").HeroVitals>};
 const guntherVitals=save.partyVitals[gunther.id]!;
 guntherVitals.currentHp=2;
 guntherVitals.activeEffects=[{id:"luminous-last-round",sourceActorId:ramza.id,effectSpecId:"spell:luminous-armor-greater",appliedRound:1,conditions:[],durationKind:"hours",remainingSeconds:6,sacrificeOnEnd:{ability:"str",dice:"1d3"}}];
 const option=listHeroOutOfCombatOptions(save,ramza.id)?.cureConversions.find(c=>c.cureSpellId==="cure-light-wounds");
 if(!option)throw Error("fixture cure");
 const before=structuredClone(save);
 const healed=executeOutOfCombatAction(save,{kind:"convert-cleric-cure",actorId:ramza.id,spellId:option.cureSpellId,preparedEntryId:option.sacrificedEntryId,targetId:gunther.id},T1).save;
 expect(save).toEqual(before);
 expect(healed.partyVitals?.[gunther.id]?.currentHp).toBeGreaterThan(2);
 expect(healed.partyVitals?.[ramza.id]?.spentPreparedEntryIds).toContain(option.sacrificedEntryId);
 expect(healed.partyVitals?.[ramza.id]?.abilityDamage?.str).toBeGreaterThanOrEqual(1);
 expect(healed.partyVitals?.[gunther.id]?.activeEffects).toEqual([]);
 expect(healed.journeyResources?.ledger.filter(e=>e.key.startsWith("sanctified:"))).toHaveLength(1);
});

test("Story Coop pré-buff simples preserva duração fresca e liquida sacrifício existente com dono/slot exatos",()=>{
 const {gunther,ramza}=makeParty();
 const save={...createInitialCampaignSave([gunther,ramza],T0),phase:"chapter_intro" as const,partyVitals:{
   [gunther.id]:{currentHp:2,maxHpSnapshot:computeUnbuffedBaseMaxHp(gunther),conditions:[],updatedAt:T0,activeEffects:[]},
   [ramza.id]:{currentHp:computeUnbuffedBaseMaxHp(ramza),maxHpSnapshot:computeUnbuffedBaseMaxHp(ramza),conditions:[],updatedAt:T0,activeEffects:[]},
 } as Record<string,import("@/lib/rules/types").HeroVitals>};
 save.partyVitals[gunther.id].activeEffects=[{id:"luminous-last-round",sourceActorId:ramza.id,effectSpecId:"spell:luminous-armor-greater",appliedRound:1,conditions:[],durationKind:"hours",remainingSeconds:6,sacrificeOnEnd:{ability:"str",dice:"1d3"}}];
 const option=listHeroOutOfCombatOptions(save,ramza.id)?.spells.find(c=>c.spellId==="shield-of-faith");
 if(!option)throw Error("fixture buff");
 const action={kind:"cast" as const,actorId:ramza.id,spellId:option.spellId,preparedEntryId:option.preparedEntryId,targetId:gunther.id};
 const before=structuredClone(save);
 expect(()=>transition(save,"unauthorized",false,{type:"prepare-action",action},T1)).toThrow("denied");
 const result=transition(save,ramza.ownerId!,true,{type:"prepare-action",action},T1);
 expect(save).toEqual(before);
 expect(result.partyVitals?.[ramza.id]?.spentPreparedEntryIds).toContain(option.preparedEntryId);
 expect(result.partyVitals?.[gunther.id]?.activeEffects?.find(e=>e.effectSpecId==="spell:shield-of-faith")).toMatchObject({durationRounds:130,remainingSeconds:780});
 expect(result.partyVitals?.[gunther.id]?.activeEffects?.some(e=>e.id==="luminous-last-round")).toBe(false);
 expect(result.journeyResources?.ledger.filter(e=>e.key.startsWith("sanctified:"))).toHaveLength(1);
 const restored=parseCampaignSave(JSON.stringify(result)).save;
 expect(restored.partyVitals?.[ramza.id]?.abilityDamage?.str).toBe(result.partyVitals?.[ramza.id]?.abilityDamage?.str);
 expect(()=>transition(restored,ramza.ownerId!,true,{type:"prepare-action",action},T1)).toThrow();
});

test("Story Neutralizar Veneno: preparo exato, proteção persistente no próximo combate, sem cura retroativa",()=>{
  const {ramza,gunther,summit,storyDino}=makeParty();
  const caster={...ramza,grimoire:{preparedSpells:{"cleric:4":["neutralize-poison","neutralize-poison"]},revision:1},
    bag:[...(ramza.bag??[]),"potion-neutralize-poison"]};
  const save={...createInitialCampaignSave([gunther,caster,summit],T0),phase:"chapter_intro" as const,companions:[storyDino],partyVitals:{
    [gunther.id]:{currentHp:10,maxHpSnapshot:computeUnbuffedBaseMaxHp(gunther),abilityDamage:{dex:2},conditions:["fatigued","shaken"],updatedAt:T0,activeEffects:[
      {id:"temporary-poison",effectSpecId:"poison:fixture",appliedRound:1,remainingRounds:100,conditions:["fatigued"]},
      {id:"unrelated-condition",effectSpecId:"spell:fixture",appliedRound:1,remainingRounds:100,conditions:["shaken"]},
    ]},
    [caster.id]:{currentHp:computeUnbuffedBaseMaxHp(caster),maxHpSnapshot:computeUnbuffedBaseMaxHp(caster),conditions:[],updatedAt:T0},
  } as Record<string,import("@/lib/rules/types").HeroVitals>};
  const opts=listHeroOutOfCombatOptions(save,caster.id)!;
  const spells=opts.spells.filter(s=>s.spellId==="neutralize-poison");
  expect(spells).toHaveLength(2);
  const option=spells[1]!;
  expect(option.category).toBe("cleanse");expect(option.circle).toBe(4);
  expect(option.eligibleTargetIds).toContain(gunther.id);
  expect(option.eligibleTargetIds).not.toContain(opts.targets.find(t=>t.isCompanion)!.id);
  expect(opts.consumables.some(c=>c.spellId==="neutralize-poison")).toBe(false);
  const action={kind:"cast" as const,actorId:caster.id,targetId:gunther.id,spellId:option.spellId,preparedEntryId:option.preparedEntryId};
  const before=structuredClone(save);
  expect(()=>transition(save,"unauthorized",false,{type:"prepare-action",action},T1)).toThrow("denied");
  expect(()=>executeOutOfCombatAction(save,{...action,preparedEntryId:undefined},T1)).toThrow();
  expect(()=>executeOutOfCombatAction(save,{...action,targetId:opts.targets.find(t=>t.isCompanion)!.id},T1)).toThrow();
  expect(()=>executeOutOfCombatAction(save,{kind:"use-item",actorId:caster.id,targetId:caster.id,itemId:"potion-neutralize-poison"},T1)).toThrow();
  const result=transition(save,caster.ownerId!,true,{type:"prepare-action",action},T1);
  expect(save).toEqual(before);
  expect(result.partyVitals![caster.id]!.spentPreparedEntryIds).toEqual([option.preparedEntryId]);
  expect(result.journeyClock!.elapsedSeconds).toBe(6);
  const v=result.partyVitals![gunther.id]!;
  expect(v.currentHp).toBe(10);expect(v.abilityDamage?.dex).toBe(2);
  expect(v.conditions).not.toContain("fatigued");expect(v.conditions).toContain("shaken");
  expect(v.activeEffects?.map(e=>e.id)).not.toContain("temporary-poison");
  const ward=v.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison");
  expect(ward).toMatchObject({casterLevel:13,remainingRounds:1300,remainingSeconds:7800,dispellable:true});
  const reloaded=parseCampaignSave(JSON.stringify(result)).save;
  expect(()=>transition(reloaded,caster.ownerId!,true,{type:"prepare-action",action},T1)).toThrow();
  const inCombat=startChapterCombat(reloaded,FIRST_CHAPTER_ID,T1);
  const protectedUnit=inCombat.activeCombat!.combatants.find(c=>c.id===gunther.id)!;
  expect(protectedUnit.activeEffects?.find(e=>e.effectSpecId==="spell:neutralize-poison")).toMatchObject({remainingRounds:1300,remainingSeconds:7800});
  expect(immunityReasonForSave(protectedUnit,{source:"poison",descriptor:"poison"})).toContain("Neutralizar Veneno");
  expect(immunityReasonForSave(protectedUnit,{source:"poison",descriptor:"poison",poisonWardSuppressed:true})).toBeNull();
  const expired=advanceJourneyGameTime(reloaded,7800,T1);
  expect(expired.partyVitals![gunther.id]!.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
  expect(expired.partyVitals![gunther.id]!.abilityDamage?.dex).toBe(2);
  expect(expired.partyVitals![caster.id]!.spentPreparedEntryIds).toEqual([option.preparedEntryId]);
});

test("Cura em massa na exploração pós-combate respeita pares, ACL, slots e board real",()=>{
  const {gunther,ramza:base,summit}=makeParty();
  const ramza:CharacterBuild={...base,baseScores:{str:14,dex:10,con:14,int:10,wis:24,cha:14},grimoire:{revision:1,preparedSpells:{"cleric:7":["cure-serious-wounds-mass"]}}};
  let save=startChapterCombat(createInitialCampaignSave([gunther,ramza,summit],T0),FIRST_CHAPTER_ID,T0);
  const combat=structuredClone(save.activeCombat!);
  combat.status="party_won";combat.map={width:20,height:20,walls:[]};
  for(const c of combat.combatants){
    if(c.team==="monsters"){c.hp=0;c.conditions=["dead"];continue;}
    c.hp=10;c.position={x:c.id===gunther.id?1:c.id===ramza.id?7:13,y:4};
  }
  save=beginPostCombatExploration(updateActiveCombat(save,combat,T1),T1);
  const spellId="cure-serious-wounds-mass";
  const opt=listHeroOutOfCombatOptions(save,ramza.id)!.spells.find(s=>s.spellId===spellId)!;
  expect(opt.eligibleTargetIds).toEqual(expect.arrayContaining([gunther.id,ramza.id,summit.id]));
  expect(opt.massSelection?.compatibleTargetIdsById[gunther.id]).toContain(ramza.id);
  expect(opt.massSelection?.compatibleTargetIdsById[gunther.id]).not.toContain(summit.id);
  const action={kind:"cast" as const,actorId:ramza.id,targetId:gunther.id,spellId,preparedEntryId:opt.preparedEntryId,targetIds:[gunther.id,ramza.id]};
  const before=JSON.stringify(save);
  for(const targetIds of [[gunther.id,summit.id],[gunther.id,gunther.id],[gunther.id,"not-in-party"]])expect(()=>executeOutOfCombatAction(save,{...action,targetIds},T1)).toThrow();
  expect(()=>transition(save,gunther.ownerId!,true,{type:"prepare-action",action},T1)).toThrow("denied");
  expect(JSON.stringify(save)).toBe(before);
  const after=transition(save,ramza.ownerId!,false,{type:"prepare-action",action},T1);
  for(const id of [gunther.id,ramza.id]){
    expect(after.partyVitals![id]!.currentHp).toBeGreaterThan(10);
    expect(after.activeCombat!.combatants.find(c=>c.id===id)!.hp).toBe(after.partyVitals![id]!.currentHp);
  }
  expect(after.partyVitals![summit.id]!.currentHp).toBe(10);
  expect(after.partyVitals![ramza.id]!.spentPreparedEntryIds).toContain(opt.preparedEntryId);
  expect(after.journeyResources!.recentCasts).toHaveLength(1);
  expect(after.journeyClock!.elapsedSeconds-save.journeyClock!.elapsedSeconds).toBe(6);
  expect(()=>executeOutOfCombatAction(after,action,T1)).toThrow();
});

test.each(["extend-spell","persistent-spell"] as const)("Escudo Entrópico na preparação Story: DMM %s, alvo pessoal, custo exato, Nightstick não acumula, reload/carry",async featId=>{
  const {combatantFromBuild}=await import("@/lib/game/build-character");
  const {ramza:base,gunther}=makeParty();
  const wanted=["extend-spell","persistent-spell","divine-metamagic","extra-turning"];
  const ramza:CharacterBuild={...base,feats:[...wanted,...base.feats.filter(f=>!wanted.includes(f))].slice(0,base.feats.length),
    divineMetamagicFeatId:featId,bag:["nightstick","nightstick"],spells:["entropic-shield"],
    grimoire:{revision:1,preparedSpells:{"cleric:1":["entropic-shield"]}}};
  const actor=combatantFromBuild(ramza,{x:3,y:3});
  const onlyOne=combatantFromBuild({...ramza,bag:["nightstick"]},{x:3,y:3});
  const zero=combatantFromBuild({...ramza,bag:[]},{x:3,y:3});
  expect(actor.turnUndeadMax).toBe(onlyOne.turnUndeadMax);
  expect(actor.turnUndeadMax!-zero.turnUndeadMax!).toBe(4);
  const save={...createInitialCampaignSave([ramza,gunther],T0),phase:"chapter_intro" as const};
  const opts=listHeroOutOfCombatOptions(save,ramza.id)!;
  const normal=opts.spells.find(s=>s.spellId==="entropic-shield"&&!s.metamagic)!;
  const option=opts.spells.find(s=>s.spellId==="entropic-shield"&&s.metamagic)!;
  const spent=featId==="persistent-spell"?7:2,rounds=featId==="persistent-spell"?14400:260;
  expect(option.preparedEntryId).toBe(normal.preparedEntryId);
  expect(option.eligibleTargetIds).toEqual([ramza.id]);
  expect(option.costLabel).toContain(`${spent} expulsões`);
  const action={kind:"cast" as const,actorId:ramza.id,targetId:ramza.id,spellId:option.spellId,preparedEntryId:option.preparedEntryId,metamagic:option.metamagic};
  const before=structuredClone(save);
  expect(()=>executeOutOfCombatAction(save,{...action,targetId:gunther.id},T1)).toThrow();
  expect(()=>transition(save,gunther.ownerId!,true,{type:"prepare-action",action},T1)).toThrow("denied");
  expect(save).toEqual(before);
  const after=transition(save,ramza.ownerId!,false,{type:"prepare-action",action},T1);
  const vitals=after.partyVitals![ramza.id]!;
  expect(vitals.dailyClassResources?.turnUndeadSpent).toBe(spent);
  expect(vitals.spentPreparedEntryIds).toEqual([option.preparedEntryId]);
  expect(vitals.activeEffects!.find(e=>e.effectSpecId==="spell:entropic-shield")).toMatchObject({durationRounds:rounds,remainingSeconds:rounds*6,rangedAttackRollMissChancePercent:20,metamagic:{featId,paidWithDmm:true,turnUndeadSpent:spent}});
  expect(after.partyVitals?.[gunther.id]?.activeEffects?.some(e=>e.effectSpecId==="spell:entropic-shield")??false).toBe(false);
  expect(after.journeyClock!.elapsedSeconds-save.journeyClock!.elapsedSeconds).toBe(6);
  expect(after.journeyResources!.recentCasts).toHaveLength(1);
  const restored=parseCampaignSave(JSON.stringify(after)).save;
  expect(restored.partyVitals![ramza.id]!.dailyClassResources?.turnUndeadSpent).toBe(spent);
  expect(()=>executeOutOfCombatAction(restored,action,T1)).toThrow();
  const later=advanceJourneyGameTime(restored,60,T1);
  expect(later.partyVitals![ramza.id]!.activeEffects!.find(e=>e.effectSpecId==="spell:entropic-shield")?.remainingSeconds).toBe(rounds*6-60);
  const next=startChapterCombat(later,FIRST_CHAPTER_ID,T1);
  const entered=next.activeCombat!.combatants.find(c=>c.id===ramza.id)!;
  expect(entered.turnUndeadSpent).toBe(spent);
  expect(entered.preparedEntries!.find(e=>e.entryId===option.preparedEntryId)?.spent).toBe(true);
  expect(entered.activeEffects!.find(e=>e.effectSpecId==="spell:entropic-shield")).toMatchObject({remainingSeconds:rounds*6-60,rangedAttackRollMissChancePercent:20});
});

test.each([false,true])("Espinhos Estendido no preparo Story: slot e vínculo físico (DMM=%s)",async dmm=>{
  const {combatantFromBuild}=await import("@/lib/game/build-character");
  const {applyGrimoireCommand}=await import("@/lib/server/grimoire");
  const {activeEffectAttackBonus,activeEffectMeleeDamageBonus,activeEffectCritRange}=await import("@/lib/rules/combat/monster-specials");
  const {projectEffectiveSheetView}=await import("@/lib/rules/effective-sheet");
  const {applyActiveEffect}=await import("@/lib/rules/conditions");
  const {ramza:base,gunther}=makeParty();
  const wanted=["extend-spell","persistent-spell","divine-metamagic","extra-turning"];
  const wood={instanceId:"qa-wood-a",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting" as const,rulesVersion:"1",boundSlot:"weapon" as const};
  let ramza:CharacterBuild={...base,weaponId:"quarterstaff",shieldId:null,inventoryInstances:[wood,{...wood,instanceId:"qa-wood-b",boundSlot:undefined}],feats:[...wanted,...base.feats.filter(f=>!wanted.includes(f))].slice(0,base.feats.length),divineMetamagicFeatId:"extend-spell",bag:["nightstick","nightstick"],spells:["spikes"],grimoire:{revision:1,preparedSpells:{"cleric:3":dmm?["spikes"]:[]}}};
  if(!dmm){const p=applyGrimoireCommand(ramza,{action:"prepare",spellId:"spikes",slotCircle:4,metamagicFeatId:"extend-spell"});expect(p.ok).toBe(true);if(!p.ok)throw Error(p.error);ramza=p.build;}
  const save={...createInitialCampaignSave([ramza,gunther],T0),phase:"chapter_intro" as const};
  const choice=listHeroOutOfCombatOptions(save,ramza.id)!.spells.find(s=>s.spellId==="spikes"&&(dmm?Boolean(s.metamagic):s.preparedMetamagic==="extend-spell"))!;
  expect(choice.eligibleTargetIds).toEqual([ramza.id]);expect(choice.circle).toBe(dmm?3:4);
  const action={kind:"cast" as const,actorId:ramza.id,targetId:ramza.id,spellId:"spikes",preparedEntryId:choice.preparedEntryId,metamagic:choice.metamagic};
  const before=structuredClone(save);
  expect(()=>executeOutOfCombatAction(save,{...action,targetId:gunther.id},T1)).toThrow();
  expect(()=>transition(save,gunther.ownerId!,true,{type:"prepare-action",action},T1)).toThrow();
  expect(save).toEqual(before);
  const after=transition(save,ramza.ownerId!,false,{type:"prepare-action",action},T1);
  const v=after.partyVitals![ramza.id]!,e=v.activeEffects!.find(e=>e.effectSpecId==="spell:spikes")!;
  expect(e).toMatchObject({spikesWeaponInstanceId:wood.instanceId,durationRounds:15600,remainingSeconds:93600,meleeAttackBonus:2,meleeDamageBonus:10});
  expect(v.spentPreparedEntryIds).toEqual([choice.preparedEntryId]);expect(v.dailyClassResources?.turnUndeadSpent??0).toBe(dmm?2:0);
  expect(after.journeyClock!.elapsedSeconds-save.journeyClock!.elapsedSeconds).toBe(6);
  const restored=parseCampaignSave(JSON.stringify(after)).save;
  expect(()=>executeOutOfCombatAction(restored,action,T1)).toThrow();
  const next=startChapterCombat(advanceJourneyGameTime(restored,60,T1),FIRST_CHAPTER_ID,T1,{enabled:true,defaultTimeoutMs:10000,nowMs:Date.parse(T1)});
  const c=next.activeCombat!.combatants.find(c=>c.id===ramza.id)!,atk=c.attacks[0]!;
  expect(c.activeEffects!.find(e=>e.effectSpecId==="spell:spikes")!.remainingSeconds).toBe(93540);
  expect(activeEffectAttackBonus(c,atk)).toBe(2);expect(activeEffectMeleeDamageBonus(c,atk)).toBe(10);expect(activeEffectCritRange(c,atk)).toBe(19);
  const copy=combatantFromBuild({...ramza,inventoryInstances:[{...wood,boundSlot:undefined},{...wood,instanceId:"qa-wood-b"}]},{x:1,y:1});copy.activeEffects=structuredClone(c.activeEffects);
  expect(activeEffectAttackBonus(copy,copy.attacks[0])).toBe(0);expect(activeEffectMeleeDamageBonus(copy,copy.attacks[0]!)).toBe(0);expect(activeEffectCritRange(copy,copy.attacks[0]!)).toBe(20);
  expect(activeEffectAttackBonus(c,{...atk,kind:"natural"})).toBe(0);expect(activeEffectMeleeDamageBonus(c,{...atk,kind:"natural"})).toBe(0);
  const legacy={...c,activeEffects:[{...e,spikesWeaponInstanceId:undefined}]};expect(activeEffectAttackBonus(legacy,atk)).toBe(0);
  const restoredActor=JSON.parse(JSON.stringify(c)) as typeof c;expect(activeEffectAttackBonus(restoredActor,restoredActor.attacks[0])).toBe(2);
  const field={...c,id:"qa-amf",position:{x:3,y:2},activeEffects:[{id:"field",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],remainingRounds:10,antimagicFieldRadiusFeet:10}]};c.position={x:1,y:2};
  const state={...next.activeCombat!,map:{width:12,height:12,walls:[] as string[]},combatants:[c,field]};
  expect(activeEffectAttackBonus(c,atk,state)).toBe(0);expect(activeEffectMeleeDamageBonus(c,atk,state)).toBe(0);expect(activeEffectCritRange(c,atk,state)).toBe(20);
  const live=projectEffectiveSheetView({combatant:c,combat:state,context:"arena-local",viewerRole:"owner"});expect(live.activeEffects.find(x=>x.effectSpecId==="spell:spikes")?.effectiveState).toBe("suppressed");
  state.map.walls=["2,2"];expect(activeEffectAttackBonus(c,atk,state)).toBe(2);expect(activeEffectCritRange(c,atk,state)).toBe(19);
  const original=c.activeEffects!.find(x=>x.effectSpecId==="spell:spikes")!;
  applyActiveEffect(c,{...original,id:"recast",remainingSeconds:600,remainingRounds:100,durationRounds:100});expect(c.activeEffects!.filter(x=>x.effectSpecId==="spell:spikes")).toHaveLength(2);expect(activeEffectMeleeDamageBonus(c,atk,state)).toBe(10);
  original.remainingSeconds=0;c.activeEffects!.find(x=>x.id==="recast")!.remainingSeconds=0;expect(activeEffectAttackBonus(c,atk,state)).toBe(0);
});
