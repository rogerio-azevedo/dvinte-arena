import { describe, expect, test } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { createStoryCompanionSnapshot } from "@/lib/campaign/companions";
import {
  confirmDynamicCampNight,
  openDynamicCamp,
  resolveDynamicCampChoice,
  resumeDynamicCampRest,
  updateDynamicCampPlan,
} from "@/lib/campaign/dynamic-camp";
import {
  applyStoryGrimoirePrepSync,
  previewStoryGrimoirePrepSync,
} from "@/lib/campaign/grimoire-sync";
import {
  buildClockFromElapsed,
  computeUnbuffedBaseMaxHp,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
} from "@/lib/campaign/journey-resources";
import { executeOutOfCombatAction, executeStoryAnyspellRitual } from "@/lib/campaign/out-of-combat";
import { cloneCharacterForCampaign } from "@/lib/campaign/party";
import { applyCompletedJourneyRest } from "@/lib/campaign/rest";
import {
  createInitialCampaignSave,
  parseCampaignSave,
  startChapterCombat,
} from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import { combatantFromBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { anyspellDomainEntryId } from "@/lib/rules/anyspell";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import { HOURS_24_ROUNDS, HOURS_24_SECONDS } from "@/lib/rules/effect-duration";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  cloneHeroForCoop,
  initialSave,
  restore,
  selectRoster,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";

const T0 = "2026-12-26T22:00:00.000Z";
const T1 = "2026-12-26T22:15:00.000Z";

function makeGlobalRamza(): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "cleric", seed: 1302 });
  return {
    ...base,
    id: "char-ramza-global",
    ownerId: "user-ramza",
    name: "Ramza Beoulve (Sintético)",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    spells: ["bless", "shield-of-faith", "cure-light-wounds", "aid"],
    grimoire: {
      preparedSpells: {
        "1": ["bless", "shield-of-faith"],
      },
      domainPreparedSpells: {
        "1": "endure-elements",
      },
      revision: 1,
    },
    bag: ["potion-cure-light"],
    goldCp: 50_000,
    xp: 78_000,
  };
}

describe("Fronteira explícita de grimório — Atualizar preparo da ficha (Solo e Co-op)", () => {
  test("durante combate R1 ativo, edição global rev2 não muta combate/checkpoint/replay e exibe aviso explícito", () => {
    const globalV1 = makeGlobalRamza();
    const storyHero = cloneCharacterForCampaign(globalV1);
    const coopHero = cloneHeroForCoop(globalV1, "user-ramza", "coop-ramza-1");

    const baseSave: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_intro",
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(0, 8 * 60, 1),
      partyVitals: {
        [storyHero.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    const inCombat = startChapterCombat(baseSave, FIRST_CHAPTER_ID, T0);
    const oldCombatSpells =
      inCombat.activeCombat!.combatants
        .find((c) => c.id === storyHero.id)!
        .preparedEntries?.map((e) => e.spellId) ?? [];

    // Jogador edita ficha global para rev2 adicionando Curar Ferimentos Leves + item novo + ouro
    const globalV2: CharacterBuild = {
      ...globalV1,
      goldCp: 9_999_900,
      bag: ["potion-cure-light", "potion-cure-serious"],
      grimoire: {
        ...globalV1.grimoire,
        preparedSpells: {
          "1": ["bless", "shield-of-faith", "cure-light-wounds"],
        },
        revision: 2,
      },
    };

    // Prévia em combate ativo é bloqueada com aviso explícito de que entra após encontro e preparo permitido
    const previewInCombat = previewStoryGrimoirePrepSync(inCombat, {
      heroId: storyHero.id,
      sourceBuild: globalV2,
    });
    expect(previewInCombat.eligibility.allowed).toBe(false);
    expect(previewInCombat.eligibility.blockCode).toBe("combat-in-progress");
    expect(previewInCombat.combatNoticePt).toMatch(/após o encontro/i);

    // Tentativa de aplicar em combate ativo lança erro e deixa combate/checkpoint/reload intactos
    expect(() =>
      applyStoryGrimoirePrepSync(
        inCombat,
        { heroId: storyHero.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
        T1,
      ),
    ).toThrow(/Combate em andamento/i);

    const reloaded = parseCampaignSave(JSON.stringify(inCombat)).save;
    const unit = reloaded.activeCombat!.combatants.find((c) => c.id === storyHero.id)!;
    expect(unit.hp).toBe(2);
    expect(unit.preparedEntries?.map((e) => e.spellId)).toEqual(oldCombatSpells);
    expect(coopHero.grimoire?.revision).toBe(1);
  });

  test("entre encontros (janela limpa), sincroniza somente preparo mantendo PV/XP/loot/equip/buffs/consumíveis/daily/Dino e ficha global intactos", () => {
    const globalV1 = makeGlobalRamza();
    const storyHero = cloneCharacterForCampaign(globalV1);
    const summit = generateCharacter({ level: 13, classId: "druid", seed: 1303 });
    const draft = {
      speciesId: "deinonychus" as const,
      knownTricks: ["attack", "defend"] as AnimalCompanionRecord["knownTricks"],
      bonusTricks: [] as AnimalCompanionRecord["bonusTricks"],
      feats: [] as string[],
      skillRanks: {} as Record<string, number>,
    };
    const dinoSheet = computeAnimalCompanionSheet(summit, draft);
    const dino = createStoryCompanionSnapshot({
      sourceCompanion: {
        id: "comp-dino-sync",
        ownerContext: "character",
        ownerEntityId: summit.id,
        ownerUserId: "u-summit",
        kind: "animal-companion",
        name: "Dino",
        speciesId: "deinonychus",
        miniId: dinoSheet.species.companionMiniId,
        status: "active",
        knownTricks: draft.knownTricks,
        bonusTricks: draft.bonusTricks,
        feats: [],
        skillRanks: {},
        vitals: { currentHp: 17, maxHp: dinoSheet.maxHp, nonlethalDamage: 0, conditions: [], updatedAt: T0 },
        revision: 1,
        createdAt: T0,
        updatedAt: T0,
      },
      ownerHero: { ...summit, ownerId: "u-summit" },
      ownerUserId: "u-summit",
      timestamp: T0,
    })!;

    const baseMax = computeUnbuffedBaseMaxHp(storyHero);
    const save: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero, { ...summit, ownerId: "u-summit" }], T0),
      phase: "chapter_intro",
      companions: [dino],
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(0, 8 * 60, 1),
      partyVitals: {
        [storyHero.id]: {
          currentHp: 2,
          maxHpSnapshot: baseMax,
          tempHp: 9,
          conditions: ["fatigued"],
          dailyClassResources: { turnUndeadSpent: 2 },
          activeEffects: [
            {
              id: "eff-bless-24h",
              effectSpecId: "spell:bless",
              appliedRound: 1,
              durationRounds: HOURS_24_ROUNDS,
              remainingRounds: HOURS_24_ROUNDS,
              durationSeconds: HOURS_24_SECONDS,
              remainingSeconds: HOURS_24_SECONDS,
              durationKind: "hours-24",
              isPersistentSpell: true,
              conditions: [],
            },
          ],
          updatedAt: T0,
        },
      },
    };

    // Global rev2: adiciona Curar Ferimentos Leves + tenta alterar ouro, XP, bolsa e arma na ficha global
    const globalV2: CharacterBuild = {
      ...globalV1,
      goldCp: 5_000_000,
      xp: 999_999,
      weaponId: "greatsword",
      bag: ["potion-cure-light", "potion-cure-serious", "scroll-heal"],
      grimoire: {
        ...globalV1.grimoire,
        preparedSpells: {
          "1": ["bless", "shield-of-faith", "cure-light-wounds"],
        },
        revision: 2,
      },
    };
    const globalSnapshotBefore = JSON.stringify(globalV2);

    // Revisão stale deve ser rejeitada
    expect(() =>
      applyStoryGrimoirePrepSync(
        save,
        { heroId: storyHero.id, sourceBuild: globalV2, expectedSourceRevision: 1 },
        T1,
      ),
    ).toThrow(/desatualizada/i);

    // Fonte não autorizada / ambígua deve ser rejeitada
    const impostor: CharacterBuild = { ...globalV2, id: "char-other-impostor" };
    expect(() =>
      applyStoryGrimoirePrepSync(
        save,
        { heroId: storyHero.id, sourceBuild: impostor, expectedSourceRevision: 2 },
        T1,
      ),
    ).toThrow(/não autorizada|ambígua/i);

    // Aplicação legítima com revisão atual
    const applied = applyStoryGrimoirePrepSync(
      save,
      { heroId: storyHero.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
      T1,
    );
    expect(applied.applied).toBe(true);
    expect(applied.preview.windowMode).toBe("full-prep");
    expect(applied.preview.circles[0]?.added.map((s) => s.spellId)).toContain("cure-light-wounds");

    const updatedHero = applied.save.party.find((h) => h.id === storyHero.id)!;
    // Preparo atualizado e refletido no próximo combate
    const nextCombat = startChapterCombat(applied.save, FIRST_CHAPTER_ID, T1);
    const nextUnit = nextCombat.activeCombat!.combatants.find((c) => c.id === storyHero.id)!;
    expect(nextUnit.preparedEntries?.map((e) => e.spellId)).toContain("cure-light-wounds");
    expect(nextUnit.hp).toBe(2);

    // Nenhum outro campo da ficha global vazou para a cópia da campanha
    expect(updatedHero.goldCp).toBe(50_000);
    expect(updatedHero.xp).toBe(78_000);
    expect(updatedHero.weaponId).toBe(storyHero.weaponId);
    expect(updatedHero.bag).toEqual(["potion-cure-light"]);
    expect(applied.save.partyVitals?.[storyHero.id]?.currentHp).toBe(2);
    expect(applied.save.partyVitals?.[storyHero.id]?.tempHp).toBe(9);
    expect(applied.save.partyVitals?.[storyHero.id]?.dailyClassResources?.turnUndeadSpent).toBe(2);
    expect(applied.save.partyVitals?.[storyHero.id]?.activeEffects).toHaveLength(1);
    expect(applied.save.companions?.[0]?.vitals.currentHp).toBe(17);

    // Ficha global jamais modificada
    expect(JSON.stringify(globalV2)).toBe(globalSnapshotBefore);

    // Reload preserva exatamente o novo preparo e os 2 PV
    const reloaded = parseCampaignSave(JSON.stringify(applied.save)).save;
    const reloadedHero = reloaded.party.find((h) => h.id === storyHero.id)!;
    expect(combatantFromBuild(reloadedHero, { x: 1, y: 1 }).preparedEntries?.map((e) => e.spellId)).toContain(
      "cure-light-wounds",
    );
    expect(reloaded.partyVitals?.[storyHero.id]?.currentHp).toBe(2);
  });

  test("no meio do dia com espaço já gasto (open-slots-only), NUNCA recupera espaço gasto, preenche só espaços vazios (+15 min) e adia substituições", () => {
    const globalV1 = makeGlobalRamza();
    const storyHero = cloneCharacterForCampaign(globalV1);
    const spentBlessId = "prep:cleric:1:0:bless";

    const save: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_scene",
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(3600, 8 * 60, 1),
      journeyResources: {
        ...createInitialJourneyResources(),
        recentCasts: [{ heroId: storyHero.id, castAtSeconds: 3000, circle: 1, entryId: spentBlessId }],
      },
      partyVitals: {
        [storyHero.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          spentPreparedEntryIds: [spentBlessId],
          updatedAt: T0,
        },
      },
    };

    // Global rev2 tenta trocar o bless (gasto!) e adicionar Curar Ferimentos Leves nos espaços vazios
    const globalV2: CharacterBuild = {
      ...globalV1,
      grimoire: {
        ...globalV1.grimoire,
        preparedSpells: {
          "1": ["shield-of-faith", "cure-light-wounds", "cure-light-wounds"],
        },
        revision: 2,
      },
    };

    const res = applyStoryGrimoirePrepSync(
      save,
      { heroId: storyHero.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
      T1,
    );
    expect(res.applied).toBe(true);
    expect(res.preview.windowMode).toBe("open-slots-only");
    expect(res.preview.clockDeltaMinutes).toBe(15);
    expect(res.save.journeyClock?.elapsedSeconds).toBe(3600 + 15 * 60);

    // Espaço gasto continua estritamente gasto!
    const spentAfter = res.save.partyVitals?.[storyHero.id]?.spentPreparedEntryIds ?? [];
    expect(spentAfter).toHaveLength(1);
    expect(spentAfter).toContain(spentBlessId);

    // Novas Curas Leves preencheram espaços que estavam vazios (sem restaurar o espaço gasto!)
    const updatedHero = res.save.party.find((h) => h.id === storyHero.id)!;
    const combat = startChapterCombat(res.save, FIRST_CHAPTER_ID, T1).activeCombat!;
    const unit = combat.combatants.find((c) => c.id === updatedHero.id)!;
    const spentUnits = unit.preparedEntries?.filter((e) => e.spent) ?? [];
    const unspentCures =
      unit.preparedEntries?.filter((e) => e.spellId === "cure-light-wounds" && !e.spent) ?? [];
    expect(spentUnits).toHaveLength(1);
    expect(unspentCures.length).toBeGreaterThanOrEqual(2);
  });

  test("multiclasse, domínio e Anyspell: valida capacidade/domínio/ritual da cópia e rejeita entradas não autorizadas", () => {
    const base = generateCharacter({ level: 10, classId: "cleric", seed: 1405 });
    const multiGlobal: CharacterBuild = {
      ...base,
      id: "char-multi-anyspell",
      ownerId: "u-multi",
      name: "Teurgo Sintético",
      alignment: "NB",
      deityId: "boccob",
      baseScores: { ...base.baseScores, int: 16, wis: 16 },
      classes: [
        { classId: "cleric", level: 7 },
        { classId: "wizard", level: 3 },
      ],
      domains: ["domain:spell", "domain:magic"],
      gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
      spells: ["bless", "cure-light-wounds", "mage-armor", "magic-missile", "shield"],
      grimoire: {
        spellbook: ["mage-armor", "magic-missile", "shield"],
        preparedSpells: {
          "cleric:1": ["bless"],
          "wizard:1": ["mage-armor"],
        },
        domainPreparedSpells: {
          "cleric:3": "anyspell",
        },
        revision: 1,
      },
    };
    // Cópia na campanha SEM gmApprovedRituals (para testar rejeição de Anyspell não autorizado)
    const storyWithoutRitual: CharacterBuild = {
      ...cloneCharacterForCampaign(multiGlobal),
      gmApprovedRituals: undefined,
    };
    const storyWithRitual = cloneCharacterForCampaign(multiGlobal);

    const anyspellEntry = anyspellDomainEntryId("cleric", "anyspell");
    const globalV2: CharacterBuild = {
      ...multiGlobal,
      grimoire: {
        ...multiGlobal.grimoire,
        preparedSpells: {
          "cleric:1": ["bless", "cure-light-wounds"],
          "wizard:1": ["mage-armor", "magic-missile", "fireball"], // fireball é 3º círculo -> rejeitada no 1º!
        },
        domainPreparedSpells: {
          "cleric:3": "anyspell",
        },
        anyspellPreparations: {
          [anyspellEntry]: {
            entryId: anyspellEntry,
            progressionId: "cleric",
            domainSlotCircle: 3,
            anyspellSpellId: "anyspell",
            arcaneSpellId: "shield",
            arcaneSpellNamePt: "Escudo Arcano",
            arcaneListId: "wizard",
            arcaneCircle: 1,
            school: "abjuration",
            casterLevel: 7,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G",
            sourceKind: "spellbook",
            sourceLabel: "Grimório pessoal",
            preparationMinutes: 15,
            preparedAt: T0,
            restEpoch: 1,
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        },
        revision: 2,
      },
    };

    // 1) Sem ritual aprovado: rejeita Anyspell no domínio, rejeita transferência global de Anyspell e rejeita Fireball no 1º círculo
    const saveNoRitual: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyWithoutRitual], T0),
      phase: "chapter_intro",
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
    };
    const resNoRitual = applyStoryGrimoirePrepSync(
      saveNoRitual,
      { heroId: storyWithoutRitual.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
      T1,
    );
    expect(resNoRitual.applied).toBe(true);
    expect(resNoRitual.preview.anyspellRejected).toHaveLength(1);
    expect(resNoRitual.preview.anyspellAdded).toHaveLength(0);
    const domCircle3NoRitual = resNoRitual.preview.circles.find(
      (c) => c.progressionId === "cleric" && c.circle === 3 && c.slotKind === "domain",
    );
    expect(domCircle3NoRitual?.rejected.some((r) => r.spellId === "anyspell")).toBe(true);
    const wizCircle1 = resNoRitual.preview.circles.find(
      (c) => c.progressionId === "wizard" && c.circle === 1,
    );
    expect(wizCircle1?.rejected.some((r) => r.spellId === "fireball")).toBe(true);
    expect(wizCircle1?.added.some((a) => a.spellId === "magic-missile")).toBe(true);

    // 2) Mesmo com ritual aprovado na cópia: permite preparar Anyspell no slot de domínio,
    //    mas BLOQUEIA transferência do `anyspellPreparations` global (deve executar ritual de 15 min na Jornada!)
    const saveWithRitual: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyWithRitual], T0),
      phase: "chapter_intro",
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
    };
    const resWithRitual = applyStoryGrimoirePrepSync(
      saveWithRitual,
      { heroId: storyWithRitual.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
      T1,
    );
    expect(resWithRitual.applied).toBe(true);
    expect(resWithRitual.preview.anyspellAdded).toHaveLength(0);
    expect(resWithRitual.preview.anyspellRejected.map((r) => r.spellId)).toContain("shield");
    expect(resWithRitual.save.party[0]?.grimoire?.domainPreparedSpells?.["cleric:3"]).toBe("anyspell");
    expect(resWithRitual.save.party[0]?.grimoire?.anyspellPreparations).toBeUndefined();
  });

  test("Repro #1: open-slots-only preserva ordem/índice exato de ocorrências gastas, recentCasts e regra 8h após descanso interrompido + remap atômico em compactação inevitável", () => {
    const globalV1 = makeGlobalRamza();
    const storyHero = cloneCharacterForCampaign(globalV1);
    const spentIdx1 = "prep:cleric:1:1:shield-of-faith";

    // (a) Repro exata do Buddy: [bless, shield-of-faith], gasto + recentCasts no índice 1 (`shield-of-faith`),
    // global rev2 acrescenta `cure-light-wounds`.
    const baseSave: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_scene",
      completedChapterIds: [FIRST_CHAPTER_ID],
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1), // Dia 1 22:00
      journeyResources: {
        ...createInitialJourneyResources(),
        recentCasts: [
          {
            heroId: storyHero.id,
            castAtSeconds: 14 * 3600,
            circle: 1,
            progressionId: "cleric",
            entryId: spentIdx1,
            spellId: "shield-of-faith",
          },
        ],
      },
      partyVitals: {
        [storyHero.id]: {
          currentHp: 50,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          spentPreparedEntryIds: [spentIdx1],
          updatedAt: T0,
        },
      },
    };

    const globalV2: CharacterBuild = {
      ...globalV1,
      grimoire: {
        ...globalV1.grimoire,
        preparedSpells: {
          "1": ["bless", "shield-of-faith", "cure-light-wounds"],
        },
        revision: 2,
      },
    };

    const synced = applyStoryGrimoirePrepSync(
      baseSave,
      { heroId: storyHero.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
      T1,
    );
    expect(synced.applied).toBe(true);
    expect(synced.preview.windowMode).toBe("open-slots-only");
    expect(synced.preview.clockDeltaMinutes).toBe(15);
    // Ordem preservada: [bless, shield-of-faith, cure-light-wounds] — JAMAIS reordenada para [shield-of-faith, bless, cure]
    expect(synced.save.party[0]?.grimoire?.preparedSpells?.["1"]).toEqual([
      "bless",
      "shield-of-faith",
      "cure-light-wounds",
    ]);
    // Identidade exata preservada em spentPreparedEntryIds e recentCasts!
    expect(synced.save.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toEqual([spentIdx1]);
    expect(synced.save.journeyResources?.recentCasts[0]?.entryId).toBe(spentIdx1);

    // (b) Prova da regra de 8h após descanso interrompido + sync + reload F5:
    // Inicia acampamento às 22:15 -> tempestade interrompe na madrugada -> durante `post_event`,
    // conjura `shield-of-faith` (ou registra cast recente na madrugada) -> sync `open-slots-only` ->
    // reload -> retoma descanso cruzando 06:00 Alvorada (<8h desde o cast): espaço DEVE continuar gasto!
    let campSave: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_scene",
      completedChapterIds: [FIRST_CHAPTER_ID],
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(15 * 3600, 8 * 60, 1), // Dia 1 23:00
      partyVitals: {
        [storyHero.id]: {
          currentHp: 50,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    campSave = openDynamicCamp(campSave, T0);
    campSave = updateDynamicCampPlan(
      campSave,
      { watchHeroIds: [], includeSpellPreparation: true },
      T0,
    );
    campSave = confirmDynamicCampNight(campSave, T1, { forcedEventId: "camp-storm" });
    // Simula interrupção na 4ª hora da noite (03:00 Dia 2), deixando 6h restantes até o amanhecer (< 8h!)
    campSave = {
      ...campSave,
      dynamicCamp: {
        ...campSave.dynamicCamp!,
        interruptAfterMinutes: 240,
      },
    };
    campSave = resolveDynamicCampChoice(
      campSave,
      { choiceId: "fortify-shelter", heroId: storyHero.id, d20Override: 20 },
      T1,
    );
    // Na madrugada (`post_event`), Ramza conjura `shield-of-faith` (índice 1)
    const afterMidNightCast = executeOutOfCombatAction(
      campSave,
      {
        kind: "cast",
        actorId: storyHero.id,
        spellId: "shield-of-faith",
        targetId: storyHero.id,
        preparedEntryId: spentIdx1,
      },
      T1,
    ).save;
    const castAt = afterMidNightCast.journeyResources!.recentCasts.find(
      (c) => c.entryId === spentIdx1,
    )!.castAtSeconds;
    expect(afterMidNightCast.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toContain(spentIdx1);

    // Sync mid-day em `post_event` acrescenta `cure-light-wounds` -> reload F5 -> retoma descanso!
    const afterInterruptSync = applyStoryGrimoirePrepSync(
      afterMidNightCast,
      { heroId: storyHero.id, sourceBuild: globalV2, expectedSourceRevision: 2 },
      T1,
    ).save;
    const reloaded = parseCampaignSave(JSON.stringify(afterInterruptSync)).save;
    expect(reloaded.party[0]?.grimoire?.preparedSpells?.["1"]).toEqual([
      "bless",
      "shield-of-faith",
      "cure-light-wounds",
    ]);
    expect(reloaded.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toContain(spentIdx1);

    const resumed = resumeDynamicCampRest(reloaded, T1);
    expect(resumed.dynamicCamp?.phase).toBe("completed_summary");
    expect(resumed.journeyClock!.elapsedSeconds - castAt).toBeLessThan(8 * 3600);
    // Menos de 8h desde o cast na madrugada: regra SRD 3.5 de 8h DEVE reter `prep:cleric:1:1:shield-of-faith`!
    expect(resumed.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toContain(spentIdx1);

    // (c) Compactação inevitável em janela `full-prep` autoritativa (pós-oração divina) com duplicatas/metamagia:
    // Se índice 0 (`bless`) é removido e global só mantém `shield-of-faith` (que segue gasto pela regra de 8h),
    // compactação move índice 1 -> 0 e remapeia ATOMICAMENTE `spentPreparedEntryIds` E `recentCasts` ativos
    // sem adulterar ledger histórico nem perder a retenção de 8h!
    const globalV3Compact: CharacterBuild = {
      ...globalV1,
      grimoire: {
        ...globalV1.grimoire,
        preparedSpells: {
          "1": ["shield-of-faith"],
        },
        revision: 3,
      },
    };
    const ledgerBeforeCompact = JSON.stringify(resumed.journeyResources?.ledger);
    const compacted = applyStoryGrimoirePrepSync(
      resumed,
      { heroId: storyHero.id, sourceBuild: globalV3Compact, expectedSourceRevision: 3 },
      T1,
    );
    expect(compacted.applied).toBe(true);
    expect(compacted.preview.windowMode).toBe("full-prep");
    expect(compacted.save.party[0]?.grimoire?.preparedSpells?.["1"]).toEqual(["shield-of-faith"]);
    expect(compacted.save.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toEqual([
      "prep:cleric:1:0:shield-of-faith",
    ]);
    expect(
      compacted.save.journeyResources?.recentCasts.some(
        (c) => c.entryId === "prep:cleric:1:0:shield-of-faith",
      ),
    ).toBe(true);
    expect(
      compacted.save.journeyResources?.recentCasts.some((c) => c.entryId === spentIdx1),
    ).toBe(false);
    // Entradas anteriores do ledger permanecem intocadas (apenas nova entrada apendada no fim)
    expect(
      JSON.stringify(compacted.save.journeyResources?.ledger.slice(0, -1)),
    ).toBe(ledgerBeforeCompact);
  });

  test("Repro #2: janela autoritativa por progressão/epoch (sem full-prep por spent=0/recent=0 nem quiet_resolved sozinho; arcano/divino separados em multiclasse, vigília e cuidados)", () => {
    const globalV1 = makeGlobalRamza();
    const storyHero = cloneCharacterForCampaign(globalV1);

    // (a) Repro exata do Buddy: capítulo concluído, relógio meio-dia, spent=0, recent=0, SEM descanso/oração legítima
    const noonAfterCh1: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_scene",
      completedChapterIds: [FIRST_CHAPTER_ID],
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(4 * 3600, 8 * 60, 1), // Dia 1 12:00
      journeyResources: createInitialJourneyResources(),
      partyVitals: {
        [storyHero.id]: {
          currentHp: computeUnbuffedBaseMaxHp(storyHero),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          spentPreparedEntryIds: [],
          updatedAt: T0,
        },
      },
    };
    const globalSwapToCure: CharacterBuild = {
      ...globalV1,
      grimoire: {
        ...globalV1.grimoire,
        preparedSpells: {
          "1": ["cure-light-wounds"],
        },
        revision: 2,
      },
    };
    const resNoon = applyStoryGrimoirePrepSync(
      noonAfterCh1,
      { heroId: storyHero.id, sourceBuild: globalSwapToCure, expectedSourceRevision: 2 },
      T1,
    );
    // NÃO pode ser full-prep! Mantém [bless, shield-of-faith] e apenas preenche 1 espaço vazio (+15 min)
    expect(resNoon.preview.windowMode).toBe("open-slots-only");
    expect(resNoon.preview.clockDeltaMinutes).toBe(15);
    expect(resNoon.save.party[0]?.grimoire?.preparedSpells?.["1"]).toEqual([
      "bless",
      "shield-of-faith",
      "cure-light-wounds",
    ]);
    expect(resNoon.save.journeyClock?.elapsedSeconds).toBe(4 * 3600 + 15 * 60);

    // (b) `dynamicCamp.phase = "quiet_resolved"` SEM janela autoritativa (ex.: descanso com includeSpellPreparation=false)
    //     NÃO autoriza `full-prep`!
    let campNoPrep = openDynamicCamp(noonAfterCh1, T0);
    campNoPrep = updateDynamicCampPlan(
      campNoPrep,
      { includeSpellPreparation: false, retreatedToSafety: true },
      T0,
    );
    campNoPrep = confirmDynamicCampNight(campNoPrep, T1, { forcedEventId: "camp-quiet-night" });
    expect(campNoPrep.dynamicCamp?.phase).toBe("quiet_resolved");
    const previewQuietNoPrep = previewStoryGrimoirePrepSync(campNoPrep, {
      heroId: storyHero.id,
      sourceBuild: globalSwapToCure,
    });
    expect(previewQuietNoPrep.windowMode).toBe("open-slots-only");

    // (c) Multiclasse Clérigo 7 / Mago 3: janelas arcana e divina estritamente independentes!
    const multiBase = generateCharacter({ level: 10, classId: "cleric", seed: 1410 });
    const multiGlobalV1: CharacterBuild = {
      ...multiBase,
      id: "char-multi-win",
      ownerId: "u-multi",
      name: "Teurgo Janela",
      alignment: "NB",
      deityId: "boccob",
      baseScores: { ...multiBase.baseScores, int: 16, wis: 16 },
      classes: [
        { classId: "cleric", level: 7 },
        { classId: "wizard", level: 3 },
      ],
      domains: ["domain:magic", "domain:good"],
      spells: ["bless", "cure-light-wounds", "mage-armor", "magic-missile", "shield"],
      grimoire: {
        spellbook: ["mage-armor", "magic-missile", "shield"],
        preparedSpells: {
          "cleric:1": ["bless"],
          "wizard:1": ["mage-armor"],
        },
        revision: 1,
      },
    };
    const multiStory = cloneCharacterForCampaign(multiGlobalV1);
    const multiGlobalV2: CharacterBuild = {
      ...multiGlobalV1,
      grimoire: {
        ...multiGlobalV1.grimoire,
        preparedSpells: {
          "cleric:1": ["cure-light-wounds"], // tenta trocar bless -> cure-light-wounds
          "wizard:1": ["shield"], // tenta trocar mage-armor -> shield
        },
        revision: 2,
      },
    };
    const multiDaySave: CampaignSaveV1 = {
      ...createInitialCampaignSave([multiStory], T0),
      phase: "chapter_scene",
      completedChapterIds: [FIRST_CHAPTER_ID],
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(0, 8 * 60, 1), // Dia 1 08:00
      partyVitals: {
        [multiStory.id]: {
          currentHp: computeUnbuffedBaseMaxHp(multiStory),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(multiStory),
          conditions: [],
          updatedAt: T0,
        },
      },
    };

    // Descanso DIURNO 08:00 -> 17:00 (8h sono + 1h preparo, NÃO cruza 06:00 Alvorada):
    // Mago recarrega (full-prep), Clérigo NÃO recarrega (open-slots-only)!
    const afterDayRest = applyCompletedJourneyRest(
      multiDaySave,
      { mode: "night-8h", includeSpellPreparation: true, ledgerKey: "rest:multi-day" },
      T1,
    ).save;
    const syncedAfterDay = applyStoryGrimoirePrepSync(
      afterDayRest,
      { heroId: multiStory.id, sourceBuild: multiGlobalV2, expectedSourceRevision: 2 },
      T1,
    );
    expect(syncedAfterDay.preview.windowMode).toBe("mixed");
    expect(syncedAfterDay.preview.windowModeByProgression.wizard).toBe("full-prep");
    expect(syncedAfterDay.preview.windowModeByProgression.cleric).toBe("open-slots-only");
    // Mago pôde trocar mage-armor -> shield; Clérigo manteve bless e só preencheu espaço vazio (+15 min)!
    expect(syncedAfterDay.save.party[0]?.grimoire?.preparedSpells?.["wizard:1"]).toEqual(["shield"]);
    expect(syncedAfterDay.save.party[0]?.grimoire?.preparedSpells?.["cleric:1"]).toEqual([
      "bless",
      "cure-light-wounds",
    ]);
    expect(syncedAfterDay.preview.clockDeltaMinutes).toBe(15);

    // Descanso NOTURNO 22:00 -> 07:00 Dia 2 com o multiclasse prestando Cuidados Prolongados (sem 8h sono!):
    // Mago fica `open-slots-only`; Clérigo cruzou 06:00 + 1h oração -> `full-prep`!
    const multiNightCareSave: CampaignSaveV1 = {
      ...multiDaySave,
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1), // Dia 1 22:00
    };
    const afterNightCare = applyCompletedJourneyRest(
      multiNightCareSave,
      {
        mode: "night-8h",
        longTermCareHealerId: multiStory.id,
        includeSpellPreparation: true,
        healRollD20Override: 20,
        ledgerKey: "rest:multi-care",
      },
      T1,
    ).save;
    const previewAfterCare = previewStoryGrimoirePrepSync(afterNightCare, {
      heroId: multiStory.id,
      sourceBuild: multiGlobalV2,
    });
    expect(previewAfterCare.windowMode).toBe("mixed");
    expect(previewAfterCare.windowModeByProgression.wizard).toBe("open-slots-only");
    expect(previewAfterCare.windowModeByProgression.cleric).toBe("full-prep");

    // Vigília sem extensão de horas (`watchShiftCount: 0` + `watchHeroIds: [multiStory.id]`):
    // Mago não completou 8h ininterruptas -> `open-slots-only`!
    const afterUnextendedWatch = applyCompletedJourneyRest(
      multiDaySave,
      {
        mode: "night-8h",
        watchShiftCount: 0,
        watchShiftHours: 2,
        watchHeroIds: [multiStory.id],
        includeSpellPreparation: true,
        ledgerKey: "rest:multi-watch-short",
      },
      T1,
    ).save;
    const previewAfterShortWatch = previewStoryGrimoirePrepSync(afterUnextendedWatch, {
      heroId: multiStory.id,
      sourceBuild: multiGlobalV2,
    });
    expect(previewAfterShortWatch.windowModeByProgression.wizard).toBe("open-slots-only");
    expect(previewAfterShortWatch.windowModeByProgression.cleric).toBe("open-slots-only");

    // (d) Primeira aventura limpa permite preparo inicial sem recarga; ao entrar em combate/reload, nunca reabre
    const freshSave: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_intro",
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(0, 8 * 60, 1),
    };
    expect(
      previewStoryGrimoirePrepSync(freshSave, { heroId: storyHero.id, sourceBuild: globalSwapToCure })
        .windowMode,
    ).toBe("full-prep");
    const combatStarted = parseCampaignSave(
      JSON.stringify(startChapterCombat(freshSave, FIRST_CHAPTER_ID, T0)),
    ).save;
    const previewInCombat = previewStoryGrimoirePrepSync(combatStarted, {
      heroId: storyHero.id,
      sourceBuild: globalSwapToCure,
    });
    expect(previewInCombat.eligibility.allowed).toBe(false);
    expect(previewInCombat.windowMode).toBe("open-slots-only");
  });

  test("Repro #3: bloqueia transferência de anyspellPreparations global (sem fonte local / restEpoch 99), permite ritual local de 15 min na Jornada e preserva ritual já vivido", () => {
    const base = generateCharacter({ level: 10, classId: "cleric", seed: 1499 });
    const clericGlobalV1: CharacterBuild = {
      ...base,
      id: "char-anyspell-local",
      ownerId: "u-anyspell",
      name: "Clérigo do Feitiço",
      alignment: "NB",
      deityId: "boccob",
      classes: [{ classId: "cleric", level: 10 }],
      domains: ["domain:spell", "domain:magic"],
      gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
      spells: ["bless", "cure-light-wounds"],
      grimoire: {
        // Cópia da história terá APENAS `mage-armor` no grimório escrito local (SEM `shield`!)
        spellbook: ["mage-armor"],
        preparedSpells: {
          "1": ["bless"],
        },
        domainPreparedSpells: {
          "3": "anyspell",
        },
        revision: 1,
      },
    };
    const storyHero = cloneCharacterForCampaign(clericGlobalV1);
    const anyspellEntry = anyspellDomainEntryId("cleric", "anyspell");

    // Repro exata do Buddy: ficha global rev2 adiciona `shield` no spellbook global e
    // `anyspellPreparations` global com `restEpoch: 99`, enquanto a cópia local só tem `mage-armor`.
    const globalV2WithAnyspell: CharacterBuild = {
      ...clericGlobalV1,
      grimoire: {
        ...clericGlobalV1.grimoire,
        spellbook: ["mage-armor", "shield"],
        anyspellPreparations: {
          [anyspellEntry]: {
            entryId: anyspellEntry,
            progressionId: "cleric",
            domainSlotCircle: 3,
            anyspellSpellId: "anyspell",
            arcaneSpellId: "shield",
            arcaneSpellNamePt: "Escudo Arcano",
            arcaneListId: "wizard",
            arcaneCircle: 1,
            school: "abjuration",
            casterLevel: 10,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G",
            sourceKind: "spellbook",
            sourceLabel: "Grimório global",
            preparationMinutes: 15,
            preparedAt: T0,
            restEpoch: 99,
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        },
        revision: 2,
      },
    };

    const save: CampaignSaveV1 = {
      ...createInitialCampaignSave([storyHero], T0),
      phase: "chapter_intro",
      completedChapterIds: [FIRST_CHAPTER_ID],
      journeyResourcesVersion: JOURNEY_RESOURCES_VERSION,
      journeyClock: buildClockFromElapsed(3600, 8 * 60, 1),
      partyVitals: {
        [storyHero.id]: {
          currentHp: computeUnbuffedBaseMaxHp(storyHero),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          spellRestEpoch: 1,
          updatedAt: T0,
        },
      },
    };

    // 1) Sync NÃO aplica nem transfere `shield` / `restEpoch: 99`!
    const syncRes = applyStoryGrimoirePrepSync(
      save,
      { heroId: storyHero.id, sourceBuild: globalV2WithAnyspell, expectedSourceRevision: 2 },
      T1,
    );
    expect(syncRes.applied).toBe(false);
    expect(syncRes.preview.clockDeltaMinutes).toBe(0);
    expect(syncRes.preview.anyspellAdded).toHaveLength(0);
    expect(syncRes.preview.anyspellRejected.map((r) => r.spellId)).toContain("shield");
    expect(syncRes.save.party[0]?.grimoire?.anyspellPreparations).toBeUndefined();
    expect(syncRes.save.partyVitals?.[storyHero.id]?.anyspellPreparations).toBeUndefined();

    // 2) Ritual local de 15 min rejeita `shield` (ausente na fonte escrita local da cópia)
    expect(() =>
      executeStoryAnyspellRitual(
        save,
        {
          kind: "prepare-anyspell",
          actorId: storyHero.id,
          domainSlotCircle: 3,
          arcaneSpellId: "shield",
          sourceKind: "spellbook",
        },
        T1,
      ),
    ).toThrow(/não está inscrita/i);

    // 3) Ritual local de 15 min ACEITA `mage-armor` (presente no grimório local!), avança +15 min (900s),
    //    usa NC/época reais da Jornada (restEpoch 1, nunca 99!) e sobrevive a reload e entrada em combate
    const ritualRes = executeOutOfCombatAction(
      save,
      {
        kind: "prepare-anyspell",
        actorId: storyHero.id,
        domainSlotCircle: 3,
        arcaneSpellId: "mage-armor",
        sourceKind: "spellbook",
      },
      T1,
    );
    expect(ritualRes.save.journeyClock?.elapsedSeconds).toBe(3600 + 15 * 60);
    const localPrep =
      ritualRes.save.partyVitals?.[storyHero.id]?.anyspellPreparations?.[anyspellEntry];
    expect(localPrep?.arcaneSpellId).toBe("mage-armor");
    expect(localPrep?.casterLevel).toBe(10);
    expect(localPrep?.restEpoch).toBe(1);
    expect(localPrep?.preparationMinutes).toBe(15);
    expect(localPrep?.isArcane).toBe(true);
    expect(localPrep?.dmmEligible).toBe(false);

    // Reload preserva o ritual vivido localmente
    const reloadedAfterRitual = parseCampaignSave(JSON.stringify(ritualRes.save)).save;
    expect(
      reloadedAfterRitual.partyVitals?.[storyHero.id]?.anyspellPreparations?.[anyspellEntry]
        ?.arcaneSpellId,
    ).toBe("mage-armor");

    // 4) Novo sync-grimoire (global rev3 adicionando `cure-light-wounds` + tentando injetar `shield` global)
    //    aplica `cure-light-wounds` no espaço vazio, REJEITA `shield` global e PRESERVA o ritual local `mage-armor`!
    const globalV3: CharacterBuild = {
      ...globalV2WithAnyspell,
      grimoire: {
        ...globalV2WithAnyspell.grimoire,
        preparedSpells: {
          "1": ["bless", "cure-light-wounds"],
        },
        revision: 3,
      },
    };
    const afterSyncPreservingLocal = applyStoryGrimoirePrepSync(
      reloadedAfterRitual,
      { heroId: storyHero.id, sourceBuild: globalV3, expectedSourceRevision: 3 },
      T1,
    );
    expect(afterSyncPreservingLocal.applied).toBe(true);
    expect(afterSyncPreservingLocal.preview.anyspellRejected.map((r) => r.spellId)).toContain("shield");
    expect(
      afterSyncPreservingLocal.save.party[0]?.grimoire?.anyspellPreparations?.[anyspellEntry]
        ?.arcaneSpellId,
    ).toBe("mage-armor");
    expect(
      afterSyncPreservingLocal.save.partyVitals?.[storyHero.id]?.anyspellPreparations?.[
        anyspellEntry
      ]?.arcaneSpellId,
    ).toBe("mage-armor");
    expect(afterSyncPreservingLocal.save.party[0]?.grimoire?.domainPreparedSpells?.["3"]).toBe(
      "anyspell",
    );

    // 5) Após gastar o slot de domínio do Anyspell, novo ritual local é bloqueado e sync nunca recupera o slot!
    const spentAnyspellSave: CampaignSaveV1 = {
      ...afterSyncPreservingLocal.save,
      partyVitals: {
        ...afterSyncPreservingLocal.save.partyVitals,
        [storyHero.id]: {
          ...afterSyncPreservingLocal.save.partyVitals![storyHero.id]!,
          spentPreparedEntryIds: [anyspellEntry],
        },
      },
    };
    expect(() =>
      executeStoryAnyspellRitual(
        spentAnyspellSave,
        {
          kind: "prepare-anyspell",
          actorId: storyHero.id,
          domainSlotCircle: 3,
          arcaneSpellId: "mage-armor",
          sourceKind: "spellbook",
        },
        T1,
      ),
    ).toThrow(/já foi gasto/i);

    const globalV4: CharacterBuild = {
      ...globalV3,
      grimoire: {
        ...globalV3.grimoire,
        preparedSpells: {
          "1": ["bless", "cure-light-wounds", "shield-of-faith"],
        },
        revision: 4,
      },
    };
    const afterSpentSync = applyStoryGrimoirePrepSync(
      spentAnyspellSave,
      { heroId: storyHero.id, sourceBuild: globalV4, expectedSourceRevision: 4 },
      T1,
    );
    expect(afterSpentSync.save.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toContain(
      anyspellEntry,
    );

    // 6) Descanso divino cruzando 06:00 limpa o Anyspell antigo para o novo dia
    const nextDay = applyCompletedJourneyRest(
      {
        ...afterSyncPreservingLocal.save,
        journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1), // Dia 1 22:00
      },
      { mode: "night-8h", includeSpellPreparation: true, ledgerKey: "rest:anyspell-clear" },
      T1,
    );
    expect(nextDay.save.partyVitals?.[storyHero.id]?.anyspellPreparations).toBeUndefined();
    expect(nextDay.save.party[0]?.grimoire?.anyspellPreparations).toBeUndefined();
  });

  test("Nova aventura (Solo): importa preparo Anyspell global legítimo normalizando epoch (99 -> 1) e identidade local, rejeita fonte/slot/NC/epoch inválidos e preserva ficha global", () => {
    const base = generateCharacter({ level: 10, classId: "cleric", seed: 1520 });
    const anyspellEntry = anyspellDomainEntryId("cleric", "anyspell");

    const makeAnyspellMeta = (
      overrides: Partial<
        NonNullable<NonNullable<CharacterBuild["grimoire"]>["anyspellPreparations"]>[string]
      > = {},
    ) => ({
      entryId: anyspellEntry,
      progressionId: "cleric",
      domainSlotCircle: 3 as const,
      anyspellSpellId: "anyspell" as const,
      arcaneSpellId: "mage-armor",
      arcaneSpellNamePt: "Armadura Arcana",
      arcaneListId: "wizard" as const,
      arcaneCircle: 1,
      school: "conjuration",
      casterLevel: 10,
      spellAbility: "wis" as const,
      hasSomaticComponent: true,
      componentsLabelPt: "V, G, F",
      sourceKind: "spellbook" as const,
      sourceLabel: "Grimório pessoal global",
      preparationMinutes: 15 as const,
      preparedAt: T0,
      restEpoch: 99,
      idempotencyKey: "global-char-key-99",
      isArcane: true as const,
      dmmEligible: false as const,
      requiresManualAdjudication: false,
      ...overrides,
    });

    const globalLegit: CharacterBuild = {
      ...base,
      id: "char-cleric10-global",
      ownerId: "u-solo",
      name: "Clérigo 10 Anyspell",
      alignment: "NB",
      deityId: "boccob",
      classes: [{ classId: "cleric", level: 10 }],
      domains: ["domain:spell", "domain:magic"],
      gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
      spells: ["bless", "cure-light-wounds"],
      grimoire: {
        spellbook: ["mage-armor"],
        preparedSpells: { "1": ["bless"] },
        domainPreparedSpells: { "3": "anyspell" },
        anyspellPreparations: {
          [anyspellEntry]: makeAnyspellMeta(),
        },
        revision: 4,
      },
    };
    const globalBeforeJson = JSON.stringify(globalLegit);

    // 1) Repro exata: cloneCharacterForCampaign -> createInitialCampaignSave -> startChapterCombat
    const storyHero = cloneCharacterForCampaign(globalLegit);
    expect(storyHero.id).toBe("valdoria-copy-char-cleric10-global");
    expect(storyHero.grimoire?.revision).toBe(4);
    const clonedPrep = storyHero.grimoire?.anyspellPreparations?.[anyspellEntry];
    expect(clonedPrep?.arcaneSpellId).toBe("mage-armor");
    expect(clonedPrep?.casterLevel).toBe(10);
    expect(clonedPrep?.restEpoch).toBe(1); // NUNCA 99!
    expect(clonedPrep?.idempotencyKey).toContain(storyHero.id);
    expect(clonedPrep?.idempotencyKey).not.toBe("global-char-key-99");

    const initSave = createInitialCampaignSave([storyHero], T0);
    expect(initSave.journeyClock?.elapsedSeconds).toBe(0);
    expect(initSave.journeyClock?.restEpoch).toBe(1);

    const combatSave = startChapterCombat(initSave, FIRST_CHAPTER_ID, T0);
    expect(combatSave.journeyClock?.elapsedSeconds).toBe(0);
    const unit = combatSave.activeCombat!.combatants.find((c) => c.id === storyHero.id)!;
    const domEntry = unit.preparedEntries?.find((e) => e.entryId === anyspellEntry);
    expect(domEntry?.spellId).toBe("mage-armor");
    expect(domEntry?.executable).toBe(true);
    expect(domEntry?.viaAnyspell?.restEpoch).toBe(1);
    expect(domEntry?.viaAnyspell?.casterLevel).toBe(10);
    expect(domEntry?.viaAnyspell?.dmmEligible).toBe(false);

    // Reload preserva clock=0, executable=true e epoch normalizado 1
    const reloaded = parseCampaignSave(JSON.stringify(combatSave)).save;
    const reloadedUnit = reloaded.activeCombat!.combatants.find((c) => c.id === storyHero.id)!;
    const reloadedDom = reloadedUnit.preparedEntries?.find((e) => e.entryId === anyspellEntry);
    expect(reloaded.journeyClock?.elapsedSeconds).toBe(0);
    expect(reloadedDom?.executable).toBe(true);
    expect(reloadedDom?.viaAnyspell?.restEpoch).toBe(1);

    // Defesa em profundidade: mesmo passando a ficha global direto em createInitialCampaignSave, normaliza 99 -> 1
    const directInit = createInitialCampaignSave([globalLegit], T0);
    expect(directInit.party[0]?.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch).toBe(1);

    // Ficha global permanece 100% intacta (ainda com epoch 99!)
    expect(JSON.stringify(globalLegit)).toBe(globalBeforeJson);
    expect(globalLegit.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch).toBe(99);

    // 2) Pergaminho arcano identificado local também é importado e normalizado para epoch 1
    const globalWithScroll: CharacterBuild = {
      ...globalLegit,
      id: "char-cleric10-scroll",
      inventoryInstances: [
        {
          instanceId: "inst-scroll-shield",
          itemId: "scroll-arcane-shield-cl1",
          quantity: 1,
          charges: 1,
          identified: true,
          origin: "starting",
          rulesVersion: "1",
        },
      ],
      grimoire: {
        ...globalLegit.grimoire,
        spellbook: [],
        anyspellPreparations: {
          [anyspellEntry]: makeAnyspellMeta({
            arcaneSpellId: "shield",
            arcaneSpellNamePt: "Escudo Arcano",
            sourceKind: "scroll",
            sourceInstanceId: "inst-scroll-shield",
            restEpoch: 77,
          }),
        },
      },
    };
    const clonedScrollHero = cloneCharacterForCampaign(globalWithScroll);
    expect(clonedScrollHero.grimoire?.anyspellPreparations?.[anyspellEntry]?.arcaneSpellId).toBe("shield");
    expect(clonedScrollHero.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch).toBe(1);

    // 3) Matriz de entradas globais INVÁLIDAS: TODAS devem ser descartadas ao importar
    const invalidCases: Array<{ label: string; build: CharacterBuild }> = [
      {
        label: "fonte escrita ausente (shield fora do spellbook)",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            spellbook: ["mage-armor"],
            anyspellPreparations: {
              [anyspellEntry]: makeAnyspellMeta({ arcaneSpellId: "shield" }),
            },
          },
        },
      },
      {
        label: "pergaminho arcano não identificado",
        build: {
          ...globalWithScroll,
          inventoryInstances: [
            {
              instanceId: "inst-scroll-shield",
              itemId: "scroll-arcane-shield-cl1",
              quantity: 1,
              charges: 1,
              identified: false,
              origin: "starting",
              rulesVersion: "1",
            },
          ],
        },
      },
      {
        label: "fonte gm-granted externa não permitida em História",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            anyspellPreparations: {
              [anyspellEntry]: makeAnyspellMeta({
                sourceKind: "gm-granted",
                gmAuditNote: "Concedido fora da campanha",
              }),
            },
          },
        },
      },
      {
        label: "sem domínio domain:spell",
        build: {
          ...globalLegit,
          domains: ["domain:sun", "domain:good"],
        },
      },
      {
        label: "sem aprovação GM (spell-domain-gm-approval)",
        build: {
          ...globalLegit,
          gmApprovedRituals: [],
        },
      },
      {
        label: "slot de domínio 3 sem anyspell preparado",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            domainPreparedSpells: { "3": "dispel-magic" },
          },
        },
      },
      {
        label: "NC adulterado (casterLevel 15 em clérigo 10)",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            anyspellPreparations: {
              [anyspellEntry]: makeAnyspellMeta({ casterLevel: 15 }),
            },
          },
        },
      },
      {
        label: "restEpoch inválido (0)",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            anyspellPreparations: {
              [anyspellEntry]: makeAnyspellMeta({ restEpoch: 0 }),
            },
          },
        },
      },
      {
        label: "restEpoch negativo (-3)",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            anyspellPreparations: {
              [anyspellEntry]: makeAnyspellMeta({ restEpoch: -3 }),
            },
          },
        },
      },
      {
        label: "entryId forjado",
        build: {
          ...globalLegit,
          grimoire: {
            ...globalLegit.grimoire,
            anyspellPreparations: {
              "prep:cleric:3:dom:mage-armor": makeAnyspellMeta({
                entryId: "prep:cleric:3:dom:mage-armor",
              }),
            },
          },
        },
      },
    ];

    for (const item of invalidCases) {
      const cloned = cloneCharacterForCampaign(item.build);
      expect(cloned.grimoire?.anyspellPreparations, item.label).toBeUndefined();
      const combat = startChapterCombat(createInitialCampaignSave([cloned], T0), FIRST_CHAPTER_ID, T0)
        .activeCombat!;
      const u = combat.combatants.find((c) => c.id === cloned.id)!;
      expect(u.preparedEntries?.some((e) => Boolean(e.viaAnyspell)), item.label).toBe(false);
    }

    // 4) Sync de save existente continua BLOQUEANDO importação de ritual externo (somente ritual local 15 min)
    //    e preservando o ritual local já normalizado + slots gastos
    const existingSave: CampaignSaveV1 = {
      ...initSave,
      phase: "chapter_intro",
      completedChapterIds: [FIRST_CHAPTER_ID],
      journeyClock: buildClockFromElapsed(3600, 8 * 60, 1),
      partyVitals: {
        [storyHero.id]: {
          currentHp: computeUnbuffedBaseMaxHp(storyHero),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(storyHero),
          conditions: [],
          spentPreparedEntryIds: ["prep:cleric:1:0:bless"],
          anyspellPreparations: structuredClone(storyHero.grimoire!.anyspellPreparations!),
          spellRestEpoch: 1,
          updatedAt: T0,
        },
      },
    };
    const globalRev5External: CharacterBuild = {
      ...globalWithScroll,
      id: globalLegit.id,
      grimoire: {
        ...globalWithScroll.grimoire,
        preparedSpells: { "1": ["bless", "cure-light-wounds"] },
        revision: 5,
      },
    };
    const syncedExisting = applyStoryGrimoirePrepSync(
      existingSave,
      { heroId: storyHero.id, sourceBuild: globalRev5External, expectedSourceRevision: 5 },
      T1,
    );
    expect(syncedExisting.preview.anyspellRejected.map((r) => r.spellId)).toContain("shield");
    expect(syncedExisting.save.partyVitals?.[storyHero.id]?.spentPreparedEntryIds).toContain(
      "prep:cleric:1:0:bless",
    );
    expect(
      syncedExisting.save.partyVitals?.[storyHero.id]?.anyspellPreparations?.[anyspellEntry]
        ?.arcaneSpellId,
    ).toBe("mage-armor");
    expect(
      syncedExisting.save.partyVitals?.[storyHero.id]?.anyspellPreparations?.[anyspellEntry]
        ?.restEpoch,
    ).toBe(1);
  });

  test("Co-op: cloneHeroForCoop e late join entre encontros normalizam Anyspell à época atual sem resetar estado anterior (bloqueado em combate/acampamento)", () => {
    const guntherBase = generateCharacter({ level: 10, classId: "fighter", seed: 1521 });
    const clericBase = generateCharacter({ level: 10, classId: "cleric", seed: 1522 });
    const anyspellEntry = anyspellDomainEntryId("cleric", "anyspell");

    const globalCleric: CharacterBuild = {
      ...clericBase,
      id: "char-coop-late-cleric",
      ownerId: "u-late",
      name: "Clérigo Late Join",
      alignment: "NB",
      deityId: "boccob",
      classes: [{ classId: "cleric", level: 10 }],
      domains: ["domain:spell", "domain:magic"],
      gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
      spells: ["bless", "cure-light-wounds"],
      grimoire: {
        spellbook: ["mage-armor"],
        preparedSpells: { "1": ["bless"] },
        domainPreparedSpells: { "3": "anyspell" },
        anyspellPreparations: {
          [anyspellEntry]: {
            entryId: anyspellEntry,
            progressionId: "cleric",
            domainSlotCircle: 3,
            anyspellSpellId: "anyspell",
            arcaneSpellId: "mage-armor",
            arcaneSpellNamePt: "Armadura Arcana",
            arcaneListId: "wizard",
            arcaneCircle: 1,
            school: "conjuration",
            casterLevel: 10,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G, F",
            sourceKind: "spellbook",
            sourceLabel: "Grimório global",
            preparationMinutes: 15,
            preparedAt: T0,
            restEpoch: 99,
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        },
        revision: 2,
      },
    };
    const globalBefore = JSON.stringify(globalCleric);

    const guntherHero = cloneHeroForCoop(guntherBase, "u-host", "coop-host-1", { nowIso: T0 });
    // Campanha já em andamento no Dia 2 (restEpoch=2) com Gunther ferido em 2 PV
    const ongoingSave: CampaignSaveV1 = {
      ...initialSave(
        guntherHero,
        { version: 1, difficulty: "adventurer", startingLevel: 10 },
        T0,
        { allowAnyLevel: true },
      ),
      phase: "chapter_complete",
      prologueCompleted: true,
      completedChapterIds: [FIRST_CHAPTER_ID],
      claimedRewards: {
        [FIRST_CHAPTER_ID]: {
          chapterId: FIRST_CHAPTER_ID,
          grantedAt: T0,
          storyXpEach: 300,
          milestoneTitle: "Estrada",
          clueItems: [],
        },
      },
      journeyClock: buildClockFromElapsed(24 * 3600, 8 * 60, 2),
      partyVitals: {
        [guntherHero.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(guntherHero),
          conditions: [],
          spellRestEpoch: 2,
          updatedAt: T0,
        },
      },
    };

    // Late join bloqueado durante combate ativo (no Cap. 2 em andamento)
    const ch2ForCombat = transition(
      ongoingSave,
      "u-host",
      true,
      { type: "chapter", chapterId: "ch02-moinho-abandonado" },
      T0,
    );
    const ch2Advance = transition(ch2ForCombat, "u-host", true, { type: "advance" }, T0);
    const inCombat = transition(ch2Advance, "u-host", true, { type: "start" }, T0);
    const lateClericDraft = cloneHeroForCoop(globalCleric, "u-late", "coop-late-1", {
      targetRestEpoch: 1,
      nowIso: T0,
    });
    expect(lateClericDraft.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch).toBe(1);
    expect(() =>
      selectRoster(
        inCombat,
        [
          { userId: "u-host", classId: "fighter", hero: guntherHero },
          { userId: "u-late", classId: "cleric", hero: lateClericDraft },
        ],
        () => lateClericDraft,
      ),
    ).toThrow("conflict");

    // Late join bloqueado durante acampamento aberto
    const inCamp = openDynamicCamp(ongoingSave, T0);
    expect(() =>
      selectRoster(
        inCamp,
        [
          { userId: "u-host", classId: "fighter", hero: guntherHero },
          { userId: "u-late", classId: "cleric", hero: lateClericDraft },
        ],
        () => lateClericDraft,
      ),
    ).toThrow("conflict");

    // Late join legítimo ENTRE encontros: normaliza Anyspell do recém-chegado para restEpoch=2 (época atual!)
    // sem resetar os 2 PV de Gunther, relógio ou capítulos concluídos
    const joined = selectRoster(
      ongoingSave,
      [
        { userId: "u-host", classId: "fighter", hero: guntherHero },
        { userId: "u-late", classId: "cleric", hero: lateClericDraft },
      ],
      () => lateClericDraft,
    );
    const joinedCleric = joined.party.find((h) => h.id === "coop-late-1")!;
    expect(joined.partyVitals?.[guntherHero.id]?.currentHp).toBe(2);
    expect(joined.journeyClock?.restEpoch).toBe(2);
    expect(joined.journeyClock?.elapsedSeconds).toBe(24 * 3600);
    expect(joinedCleric.grimoire?.anyspellPreparations?.[anyspellEntry]?.restEpoch).toBe(2);
    expect(joined.partyVitals?.[joinedCleric.id]?.spellRestEpoch).toBe(2);
    expect(
      joined.partyVitals?.[joinedCleric.id]?.anyspellPreparations?.[anyspellEntry]?.restEpoch,
    ).toBe(2);
    expect(
      joined.partyVitals?.[joinedCleric.id]?.anyspellPreparations?.[anyspellEntry]?.idempotencyKey,
    ).toContain("coop-late-1");

    // Reload Co-op (`restore(snapshot(...))`) + primeira batalha do late joiner no Cap. 2
    const restored = restore(
      JSON.parse(JSON.stringify(snapshot(joined))),
      joined.revision,
      [
        { userId: "u-host", classId: "fighter", hero: joined.party[0]! },
        { userId: "u-late", classId: "cleric", hero: joined.party[1]! },
      ],
    );
    const ch2Open = transition(
      restored,
      "u-host",
      true,
      { type: "chapter", chapterId: "ch02-moinho-abandonado" },
      T1,
    );
    const ch2Ready = transition(ch2Open, "u-host", true, { type: "advance" }, T1);
    const ch2Combat = transition(ch2Ready, "u-host", true, { type: "start" }, T1);
    const guntherUnit = ch2Combat.activeCombat!.combatants.find((c) => c.id === guntherHero.id)!;
    const clericUnit = ch2Combat.activeCombat!.combatants.find((c) => c.id === joinedCleric.id)!;
    const clericAnyspell = clericUnit.preparedEntries?.find((e) => e.entryId === anyspellEntry);
    expect(guntherUnit.hp).toBe(2);
    expect(clericAnyspell?.spellId).toBe("mage-armor");
    expect(clericAnyspell?.executable).toBe(true);
    expect(clericAnyspell?.viaAnyspell?.restEpoch).toBe(2);

    // Herói retornando (já tem `partyVitals` com slot gasto e dano): `selectRoster` NUNCA reseta seu estado!
    const afterLateSpent: CampaignSaveV1 = {
      ...joined,
      partyVitals: {
        ...joined.partyVitals,
        [joinedCleric.id]: {
          ...joined.partyVitals![joinedCleric.id]!,
          currentHp: 11,
          spentPreparedEntryIds: [anyspellEntry],
        },
      },
    };
    const withoutLate = selectRoster(
      afterLateSpent,
      [{ userId: "u-host", classId: "fighter", hero: guntherHero }],
      () => guntherHero,
    );
    const returningLate = selectRoster(
      withoutLate,
      [
        { userId: "u-host", classId: "fighter", hero: guntherHero },
        { userId: "u-late", classId: "cleric", hero: joinedCleric },
      ],
      () => joinedCleric,
    );
    expect(returningLate.partyVitals?.[joinedCleric.id]?.currentHp).toBe(11);
    expect(returningLate.partyVitals?.[joinedCleric.id]?.spentPreparedEntryIds).toEqual([
      anyspellEntry,
    ]);

    // Ficha global do Clérigo jamais foi modificada
    expect(JSON.stringify(globalCleric)).toBe(globalBefore);
  });
});
