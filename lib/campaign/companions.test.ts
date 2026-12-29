import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { generateCharacter } from "@/lib/game/generate-character";
import { MAX_PARTY_SIZE, partyXpGain } from "@/lib/game/progression";
import {
  applyAction,
  currentActor,
  getLegalActions,
} from "@/lib/rules/combat/engine";
import {
  companionCombatantId,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { keyOf } from "@/lib/rules/grid";
import { footprintCells } from "@/lib/rules/terrain";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import {
  cloneHeroForCoop,
  expireCoopPendingRolls,
  initialSave,
  projectCoopStateForPlayer,
  restore,
  selectRoster,
  settlements,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";
import { DEFAULT_CAMPAIGN_SETTINGS } from "./adaptive";
import {
  buildCampPreviewCombat,
  createCampaignCampState,
  ignoreCampCueToAmbush,
  moveHeroInCamp,
  startCampNightWatch,
} from "./camp";
import {
  createStoryCompanionSnapshot,
  isPlayerControlledStoryCombatant,
  parseStoryCompanions,
  sanitizeStoryCompanionProjection,
  reconcileStorySaveCompanions,
  restStoryCompanions,
  selectStoryCompanionsForParty,
  storyCompanionSnapshotId,
  syncStoryCompanionsFromCombat,
} from "./companions";
import { buildCampaignChapterCombat } from "./encounter";
import { buildClockFromElapsed } from "./journey-resources";
import {resolveStoryCompanionWardTiming,sanitizeStoryCompanionWardTree,type StoryCompanionPoisonWard} from "./companion-poison-ward";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  finishJourney,
  openJourneyChapter,
  retryJourneyEncounter,
  startJourneyEncounter,
  updateJourneyCombat,
} from "./journey";
import { campaignHeroCopyId, cloneCharacterForCampaign } from "./party";
import {
  configureCampaign,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  restartChapterFromCheckpoint,
  setCampaignParty,
  startChapterCombat,
  updateActiveCombat,
} from "./storage";
import type { CampaignCampStage, CampaignSaveV1 } from "./types";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "./valdoria";

const NOW = "2026-12-26T16:00:00.000Z";
const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";

function sha256Json(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function makeSyntheticSummit(id: string, ownerId: string, druidLevel = 8, warshaperLevel = 5): CharacterBuild {
  const total = druidLevel + warshaperLevel;
  const base = generateCharacter({ level: total, classId: "druid", seed: 101 + total });
  return {
    ...base,
    id,
    name: "Summit Porter (Sintético)",
    ownerId,
    alignment: "NB",
    level: total,
    classes: warshaperLevel > 0
      ? [
          { classId: "druid", level: druidLevel },
          { classId: "warshaper", level: warshaperLevel },
        ]
      : [{ classId: "druid", level: druidLevel }],
    feats: warshaperLevel > 0
      ? ["natural-spell", "toughness", "improved-initiative", "dodge", "combat-casting", "iron-will"]
      : base.feats,
  };
}

function makeSyntheticFleshrakerRecord(
  id: string,
  ownerEntityId: string,
  ownerUserId: string,
  overrides: Partial<AnimalCompanionRecord> = {},
): AnimalCompanionRecord {
  return {
    id,
    ownerContext: "character",
    ownerEntityId,
    ownerUserId,
    kind: "animal-companion",
    name: "Dino",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "attack-all", "defend", "flank", "heel", "stay"],
    bonusTricks: ["come", "down"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 3, spot: 3 },
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: NOW,
    },
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeSyntheticRamza(id: string, ownerId: string): CharacterBuild {
  return {
    ...generateCharacter({ level: 4, classId: "cleric", seed: 311 }),
    id,
    ownerId,
    name: "Ramza (Sintético)",
  };
}

function makeSyntheticGunther(id: string, ownerId: string): CharacterBuild {
  return {
    ...generateCharacter({ level: 4, classId: "fighter", seed: 412 }),
    id,
    ownerId,
    name: "Gunther (Sintético)",
  };
}

function winCombat(save: CampaignSaveV1, combatOverride?: CombatState): CampaignSaveV1 {
  const combat = combatOverride ?? save.activeCombat!;
  return updateActiveCombat(
    save,
    {
      ...combat,
      status: "party_won",
      combatants: combat.combatants.map((c) =>
        c.team === "monsters" ? { ...c, hp: -12, conditions: ["dead"] } : c,
      ),
    },
    NOW,
  );
}

describe("Modo História · Companheiro Animal (Fleshraker Dino, Solo + Coop, Jornada + Acampamento)", () => {
  const ch1 = getCampaignChapter(FIRST_CHAPTER_ID)!;

  test("Summit Porter + Ramza + Gunther entram no Capítulo 1 com Fleshraker real rolando iniciativa, comando, turno e ataque", () => {
    const summitGlobal = makeSyntheticSummit("char_summit_1", "user-a");
    const ramzaGlobal = makeSyntheticRamza("char_ramza_1", "user-a");
    const guntherGlobal = makeSyntheticGunther("char_gunther_1", "user-a");
    const globalDino = makeSyntheticFleshrakerRecord("comp_dino_global", summitGlobal.id, "user-a");

    const summitHashBefore = sha256Json(summitGlobal);
    const dinoHashBefore = sha256Json(globalDino);

    const summitStory = cloneCharacterForCampaign(summitGlobal);
    const ramzaStory = cloneCharacterForCampaign(ramzaGlobal);
    const guntherStory = cloneCharacterForCampaign(guntherGlobal);

    const dinoSnap = createStoryCompanionSnapshot({
      sourceCompanion: globalDino,
      ownerHero: summitStory,
      ownerUserId: "user-a",
      timestamp: NOW,
    });
    expect(dinoSnap).not.toBeNull();
    expect(dinoSnap!.id).toBe(storyCompanionSnapshotId(summitStory.id, globalDino.id));
    expect(dinoSnap!.id).not.toBe(globalDino.id);
    expect(dinoSnap!.ownerEntityId).toBe(summitStory.id);
    expect(dinoSnap!.ownerContext).toBe("character");
    expect(dinoSnap!.campaignId).toBeUndefined();
    expect(dinoSnap!.notes).toBeUndefined();
    const woundedSource = { ...globalDino, notes: "segredo", allowedGearNotes: ["nota privada"],
      legacyAudit: { authorizedByUserId: "private-id", authorizedAt: NOW, sourceRef: "private-ref", historicalMaxHp: 39, pendingReviewNotesPt: ["private-note"] },
      vitals: { ...globalDino.vitals, currentHp: 17, nonlethalDamage: 3, conditions: ["fatigued"] as const },
    };
    const wounded = createStoryCompanionSnapshot({ sourceCompanion: { ...woundedSource, vitals: { ...woundedSource.vitals, conditions: [...woundedSource.vitals.conditions] } }, ownerHero: summitStory, ownerUserId: "user-a", timestamp: NOW })!;
    expect(wounded.vitals.currentHp).toBe(17);
    expect(wounded.vitals.nonlethalDamage).toBe(3);
    expect(wounded.vitals.conditions).toContain("fatigued");
    expect(JSON.stringify(wounded)).not.toMatch(/segredo|nota privada|private-id|private-ref|private-note/);


    let save = configureCampaign(
      createInitialCampaignSave([summitStory, ramzaStory, guntherStory], NOW),
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 4 },
      NOW,
    );
    save = setCampaignParty(save, [summitStory, ramzaStory, guntherStory], NOW, {
      companions: [dinoSnap!],
      companionSources: { [summitStory.id]: summitGlobal.id },
    });
    save = startChapterCombat(save, FIRST_CHAPTER_ID, NOW);

    let combat = save.activeCombat!;
    const expectedDinoCombatantId = companionCombatantId(dinoSnap!.id);
    const dino = combat.combatants.find((c) => c.id === expectedDinoCombatantId);
    expect(dino).toBeDefined();
    expect(dino!.name).toBe("Dino");
    expect(dino!.miniId).toBe("fleshraker-dino");
    expect(dino!.team).toBe("party");
    expect(dino!.creatureType).toBe("Animal");
    expect(dino!.warshaperLevel ?? 0).toBe(0);
    expect(dino!.companionMeta).toEqual({
      companionId: dinoSnap!.id,
      ownerCombatantId: summitStory.id,
      kind: "animal-companion",
      speciesId: "fleshraker",
    });

    // Iniciativa própria registrada na ordem de turnos
    const dinoInit = combat.initiative.find((e) => e.id === dino!.id);
    expect(dinoInit).toBeDefined();
    expect(combat.log.some((e) => e.type === "initiative" && e.actorId === dino!.id)).toBe(true);

    // Posição livre e legal, sem sobrepor heróis, monstros ou paredes
    const wallSet = new Set(combat.map.walls);
    expect(wallSet.has(keyOf(dino!.position))).toBe(false);
    const otherOccupied = new Set(
      combat.combatants
        .filter((c) => c.id !== dino!.id)
        .flatMap((c) => footprintCells(c.position, c.size).map(keyOf)),
    );
    expect(otherOccupied.has(keyOf(dino!.position))).toBe(false);

    // Controle do dono (Solo e Coop ACL)
    expect(isPlayerControlledStoryCombatant(combat, save.party, dino!.id)).toBe(true);
    expect(isPlayerControlledStoryCombatant(combat, save.party, dino!.id, "user-a")).toBe(true);
    expect(isPlayerControlledStoryCombatant(combat, save.party, dino!.id, "user-b")).toBe(false);

    // Executa turno real: Summit comanda Dino ("attack"), e Dino age em seu próprio turno atacando um lobo!
    let commandIssued = false;
    let dinoActedAttack = false;
    let dinoTookTurn = false;
    for (let step = 0; step < 120 && combat.status === "active"; step += 1) {
      if (combat.pendingAoo) {
        combat = applyAction(
          combat,
          { type: "decline-aoo", actorId: combat.pendingAoo.reactorId },
          { aooMode: "prompt" },
        );
        continue;
      }
      const actor = currentActor(combat);
      if (actor.team === "monsters" && canAct(actor)) {
        combat = stepMonsterAction(combat, { aooMode: "prompt" });
        continue;
      }
      const legal = getLegalActions(combat, actor.id);
      if (actor.id === summitStory.id && !commandIssued) {
        const cmd = legal.find(
          (a) =>
            a.type === "command-companion" &&
            a.targetId === dino!.id &&
            a.trickId === "attack",
        );
        if (cmd) {
          combat = applyAction(combat, cmd, { aooMode: "prompt" });
          commandIssued = true;
          continue;
        }
      }
      if (actor.id === dino!.id) {
        dinoTookTurn = true;
        const atk =
          legal.find((a) => a.type === "full-attack") ??
          legal.find((a) => a.type === "attack") ??
          legal.find((a) => a.type === "charge");
        if (atk) {
          combat = applyAction(combat, atk, { aooMode: "prompt" });
          dinoActedAttack = true;
          if (combat.status === "active" && !combat.pendingAoo && currentActor(combat).id === dino!.id) {
            combat = applyAction(combat, { type: "end-turn", actorId: dino!.id }, { aooMode: "prompt" });
          }
          break;
        }
        // Aproxima-se do primeiro inimigo vivo
        const enemy = combat.combatants.find((c) => c.team === "monsters" && c.hp > 0);
        const moves = legal.filter((a) => a.type === "move" && a.destination);
        if (enemy && moves.length > 0) {
          moves.sort((a, b) => {
            const da = Math.hypot(a.destination!.x - enemy.position.x, a.destination!.y - enemy.position.y);
            const db = Math.hypot(b.destination!.x - enemy.position.x, b.destination!.y - enemy.position.y);
            return da - db;
          });
          combat = applyAction(combat, moves[0]!, { aooMode: "prompt" });
          continue;
        }
      }
      combat = applyAction(combat, { type: "end-turn", actorId: actor.id }, { aooMode: "prompt" });
    }

    expect(commandIssued).toBe(true);
    expect(dinoTookTurn).toBe(true);
    expect(dinoActedAttack).toBe(true);
    expect(
      combat.log.some((e) => e.type === "command-companion" && e.actorId === summitStory.id && e.targetId === dino!.id),
    ).toBe(true);
    expect(
      combat.log.some(
        (e) =>
          (e.type === "attack" || e.type === "hit" || e.type === "miss" || e.type === "damage") &&
          e.actorId === dino!.id,
      ),
    ).toBe(true);

    // Zero mutação nas fichas globais originais
    expect(sha256Json(summitGlobal)).toBe(summitHashBefore);
    expect(sha256Json(globalDino)).toBe(dinoHashBefore);
  });

  test("não conta Dino no limite de 4 (nem 6) heróis, não divide XP nem concede loot ao companheiro", () => {
    const summit = cloneCharacterForCampaign(makeSyntheticSummit("char_s4", "u1"));
    const dinoSnap = createStoryCompanionSnapshot({
      sourceCompanion: makeSyntheticFleshrakerRecord("comp_d4", "char_s4", "u1"),
      ownerHero: summit,
      ownerUserId: "u1",
      timestamp: NOW,
    })!;

    // 4 heróis + Dino
    const party4 = [
      summit,
      cloneCharacterForCampaign(makeSyntheticRamza("char_r4", "u1")),
      cloneCharacterForCampaign(makeSyntheticGunther("char_g4", "u1")),
      cloneCharacterForCampaign({
        ...generateCharacter({ level: 4, classId: "wizard", seed: 515 }),
        id: "char_w4",
        name: "Lira (Sintética)",
      }),
    ];
    let withDino = configureCampaign(
      createInitialCampaignSave(party4, NOW),
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 4 },
      NOW,
    );
    withDino = setCampaignParty(withDino, party4, NOW, {
      companions: [dinoSnap],
      companionSources: { [summit.id]: "char_s4" },
    });
    withDino = startChapterCombat(withDino, FIRST_CHAPTER_ID, NOW);

    let withoutDino = configureCampaign(
      createInitialCampaignSave(party4, NOW),
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 4 },
      NOW,
    );
    withoutDino = startChapterCombat(withoutDino, FIRST_CHAPTER_ID, NOW);

    const partyUnitsWithDino = withDino.activeCombat!.combatants.filter((c) => c.team === "party");
    expect(partyUnitsWithDino.filter((c) => !c.companionMeta)).toHaveLength(4);
    expect(partyUnitsWithDino.filter((c) => Boolean(c.companionMeta))).toHaveLength(1);
    expect(withDino.party).toHaveLength(4);

    // Vitória: XP idêntico ao grupo de 4 sem companheiro; Dino não recebe XP/loot
    const wonWithDino = winCombat(withDino);
    const wonWithoutDino = winCombat(withoutDino);
    const expectedXp = partyXpGain(
      party4.map((h) => h.level),
      wonWithoutDino.activeCombat!.combatants.filter((c) => c.team === "monsters").map((m) => m.cr),
    );
    expect(wonWithDino.claimedRewards[FIRST_CHAPTER_ID]?.appliedXpEach).toBe(expectedXp);
    expect(wonWithDino.claimedRewards[FIRST_CHAPTER_ID]?.appliedXpEach).toBe(
      wonWithoutDino.claimedRewards[FIRST_CHAPTER_ID]?.appliedXpEach,
    );
    expect(wonWithDino.party).toHaveLength(4);
    expect(wonWithDino.lastEncounterSummary?.defeatedEnemies.includes("Dino")).toBe(false);

    // Grupo cheio (MAX_PARTY_SIZE = 6) + Dino também cabe sem deslocar nenhum herói
    const party6 = [
      ...party4,
      cloneCharacterForCampaign({
        ...generateCharacter({ level: 4, classId: "rogue", seed: 616 }),
        id: "char_rg6",
        name: "Milo (Sintético)",
      }),
      cloneCharacterForCampaign({
        ...generateCharacter({ level: 4, classId: "barbarian", seed: 717 }),
        id: "char_bb6",
        name: "Grom (Sintético)",
      }),
    ];
    expect(party6).toHaveLength(MAX_PARTY_SIZE);
    const built6 = buildCampaignChapterCombat({
      chapter: ch1,
      party: party6,
      companions: [dinoSnap],
      attempt: 1,
    });
    expect(built6.combat.combatants.filter((c) => c.team === "party" && !c.companionMeta)).toHaveLength(MAX_PARTY_SIZE);
    expect(built6.combat.combatants.filter((c) => c.team === "party" && Boolean(c.companionMeta))).toHaveLength(1);
  });

  test("persiste PV/condições entre encontros da jornada, recarrega sem duplicar, retry restaura checkpoint, morte não ressuscita e descanso obedece regras", () => {
    // Druida Nv 5 (effective druid level 2 para Fleshraker -> 4 DV); quando subir para Nv 6, Fleshraker ganha +2 DV bônus!
    const summit = cloneCharacterForCampaign(makeSyntheticSummit("char_j_summit", "u1", 5, 0));
    const ramza = cloneCharacterForCampaign(makeSyntheticRamza("char_j_ramza", "u1"));
    const globalDino = makeSyntheticFleshrakerRecord("comp_j_dino", "char_j_summit", "u1");
    const dinoSnap = createStoryCompanionSnapshot({
      sourceCompanion: globalDino,
      ownerHero: summit,
      ownerUserId: "u1",
      timestamp: NOW,
    })!;
    const initialMaxHp = dinoSnap.vitals.maxHp;

    let save = configureCampaign(
      createInitialCampaignSave([summit, ramza], NOW),
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 5 },
      NOW,
    );
    save = setCampaignParty(save, [summit, ramza], NOW, {
      companions: [dinoSnap],
      companionSources: { [summit.id]: "char_j_summit" },
    });

    // Conclui Capítulo 1 com Dino ferido (-9 PV) e fatigado; sem descanso explícito, preserva vitais.
    save = startChapterCombat(save, FIRST_CHAPTER_ID, NOW);
    const dinoCid = companionCombatantId(dinoSnap.id);
    const ch1DamagedCombat: CombatState = {
      ...save.activeCombat!,
      combatants: save.activeCombat!.combatants.map((c) =>
        c.id === dinoCid
          ? { ...c, hp: initialMaxHp - 9, conditions: ["fatigued", "prone", "flat-footed"] }
          : c,
      ),
    };
    save = winCombat(save, ch1DamagedCombat);
    expect(save.companions).toHaveLength(1);
    expect(save.companions![0]!.vitals.currentHp).toBe(initialMaxHp - 9);
    expect(save.companions![0]!.vitals.conditions).toContain("fatigued");
    expect(save.companions![0]!.vitals.conditions).not.toContain("prone");
    expect(save.companions![0]!.vitals.conditions).not.toContain("flat-footed");

    // Reload no meio da tela pós-vitória preserva identidade estável e PV/condições sem duplicação
    const reloadedMid = parseCampaignSave(JSON.stringify(save)).save;
    expect(reloadedMid.companions).toHaveLength(1);
    expect(reloadedMid.companions![0]!.id).toBe(dinoSnap.id);
    expect(reloadedMid.companions![0]!.vitals.currentHp).toBe(initialMaxHp - 9);
    expect(reloadedMid.companions![0]!.vitals.conditions).toContain("fatigued");

    // Descanso natural 8h cura 1 PV/DV (4 PV para Fleshraker 4 DV) e limpa fadiga
    const naturalRested = restStoryCompanions(
      reloadedMid.companions,
      reloadedMid.party,
      { mode: "natural-8h" },
      NOW,
    )!;
    const sheet4Hd = computeAnimalCompanionSheet(reloadedMid.party[0]!, reloadedMid.companions![0]!);
    expect(naturalRested[0]!.vitals.currentHp).toBe(
      Math.min(sheet4Hd.maxHp, initialMaxHp - 9 + sheet4Hd.totalHd),
    );
    expect(naturalRested[0]!.vitals.conditions).not.toContain("fatigued");

    // Exaustão instantânea precisa sobreviver ao reload e not automatically heal.
    const exhaustedSave = structuredClone(reloadedMid);
    exhaustedSave.companions![0]!.vitals.conditions = ["exhausted"];
    const exhaustedReload = parseCampaignSave(JSON.stringify(exhaustedSave)).save;
    expect(exhaustedReload.companions![0]!.vitals.conditions).toContain("exhausted");
    const exhaustedRest = restStoryCompanions(exhaustedReload.companions, exhaustedReload.party, {mode: "natural-8h"}, NOW)!;
    expect(exhaustedRest[0]!.vitals.conditions).not.toContain("exhausted");
    expect(exhaustedRest[0]!.vitals.conditions).toContain("fatigued");
    expect(restStoryCompanions(exhaustedRest, exhaustedReload.party, {mode: "natural-8h"}, NOW)![0]!.vitals.conditions).not.toContain("fatigued");

    // Final de capítulo sozinho não concede descanso gratuito.
    save = finishChapterScreen(reloadedMid, NOW);
    expect(save.companions![0]!.vitals.currentHp).toBe(initialMaxHp - 9);
    expect(save.companions![0]!.vitals.conditions).toContain("fatigued");

    // Capítulo 2 (Jornada multi-encontros: ambush -> tome -> capataz)
    save = openChapterIntro(save, CH2, NOW);
    save = advanceJourneyScene(save, NOW); // -> mill-ambush
    let journeyHookCalls=0;
    const probeHook=(_before:CampaignSaveV1,after:CampaignSaveV1)=>{
      journeyHookCalls++;expect(after.activeCombat?.interactiveRolls?.phase).toBe("initiative");return after;
    };
    const probeOptions={interactiveRolls:{enabled:true as const,defaultTimeoutMs:10000,nowMs:Date.parse(NOW)},prepareFreshStoryCombat:probeHook};
    const probed=transition(structuredClone(save),save.party[0]!.ownerId!,true,{type:"start"},NOW,probeOptions);
    expect(probed.activeCombat?.status).toBe("active");expect(journeyHookCalls).toBe(1);
    save = startJourneyEncounter(save, NOW);
    const enc1Dino = save.activeCombat!.combatants.find((c) => c.id === dinoCid)!;
    expect(enc1Dino).toBeDefined();
    expect(enc1Dino.hp).toBe(initialMaxHp - 9);

    // Encontro 1 do Cap. 2: Dino sofre 11 de dano e fica fatigado, sobrevive, grupo vence
    const enc1EndCombat: CombatState = {
      ...save.activeCombat!,
      combatants: save.activeCombat!.combatants.map((c) =>
        c.id === dinoCid ? { ...c, hp: enc1Dino.maxHp - 11, conditions: ["fatigued"] } : c,
      ),
    };
    save = winCombat(save, enc1EndCombat);
    const hpAfterEnc1 = save.companions![0]!.vitals.currentHp;
    expect(hpAfterEnc1).toBe(enc1Dino.maxHp - 11);

    // Avança para o Encontro 2 (sem descanso entre encontros do mesmo capítulo!)
    save = advanceJourneyEncounter(save, NOW);
    save = advanceJourneyScene(save, NOW);
    save = chooseJourneyOption(save, "accept", NOW); // -> mill-rescue (encontro 2)
    save = parseCampaignSave(JSON.stringify(save)).save; // reload entre encontros
    save = startJourneyEncounter(save, NOW);

    const enc2Dino = save.activeCombat!.combatants.find((c) => c.id === dinoCid)!;
    expect(enc2Dino).toBeDefined();
    expect(enc2Dino.hp).toBe(hpAfterEnc1);
    expect(enc2Dino.conditions).toContain("fatigued");

    // Encontro 2 tentativa 1: Dino morre e grupo é DERROTADO -> retry restaura checkpoint pré-encontro 2 (Dino vivo com hpAfterEnc1)
    const enc2LostWithDeadDino: CombatState = {
      ...save.activeCombat!,
      status: "party_lost",
      combatants: save.activeCombat!.combatants.map((c) =>
        c.id === dinoCid ? { ...c, hp: -12, conditions: ["dead"] } : c,
      ),
    };
    save = updateJourneyCombat(save, enc2LostWithDeadDino, NOW);
    const probedRetry=transition(structuredClone(save),save.party[0]!.ownerId!,true,{type:"retry"},NOW,probeOptions);
    expect(probedRetry.activeCombat?.status).toBe("active");expect(journeyHookCalls).toBe(2);
    save = retryJourneyEncounter(save, NOW);
    const enc2RetryDino = save.activeCombat!.combatants.find((c) => c.id === dinoCid)!;
    expect(enc2RetryDino).toBeDefined();
    expect(enc2RetryDino.hp).toBe(hpAfterEnc1);

    // Encontro 2 tentativa 2: Dino MORRE (-14 PV), mas o grupo VENCE -> morte registrada definitivamente no save!
    const enc2WonWithDeadDino: CombatState = {
      ...save.activeCombat!,
      combatants: save.activeCombat!.combatants.map((c) =>
        c.id === dinoCid ? { ...c, hp: -14, conditions: ["dead"] } : c,
      ),
    };
    save = winCombat(save, enc2WonWithDeadDino);
    expect(save.companions![0]!.status).toBe("dead");
    expect(save.companions![0]!.vitals.deathRecordedAt).toBeTruthy();

    // Reload + tentativa de re-hidratação com ficha global ainda ativa: JAMAIS ressuscita ou duplica!
    save = parseCampaignSave(JSON.stringify(save)).save;
    save = reconcileStorySaveCompanions(
      save,
      [{ sourceCharacterId: "char_j_summit", companion: globalDino }],
      NOW,
    );
    expect(save.companions).toHaveLength(1);
    expect(save.companions![0]!.status).toBe("dead");

    // Avança para Encontro 3 (capataz): Dino morto NÃO entra!
    save = advanceJourneyEncounter(save, NOW);
    save = advanceJourneyScene(save, NOW);
    save = startJourneyEncounter(save, NOW);
    expect(save.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

    // Mesmo se perder e der retry no Encontro 3, Dino morto continua MORTO!
    save = updateJourneyCombat(save, { ...save.activeCombat!, status: "party_lost" }, NOW);
    save = retryJourneyEncounter(save, NOW);
    expect(save.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

    // Vence Encontro 3 e conclui Capítulo 2 (descanso longo): Dino morto continua MORTO!
    save = winCombat(save);
    save = advanceJourneyEncounter(save, NOW);
    save = finishJourney(save, NOW);
    expect(save.companions![0]!.status).toBe("dead");
    expect(save.companions![0]!.vitals.currentHp).toBeLessThanOrEqual(-10);

    // Progressão de nível de companheiro vivo: Druida 5 -> 6 (nível efetivo Fleshraker 2 -> 3: +2 DV bônus)
    const druidLv5 = cloneCharacterForCampaign(makeSyntheticSummit("char_lvl_s", "u1", 5, 0));
    const dinoLv5 = createStoryCompanionSnapshot({
      sourceCompanion: makeSyntheticFleshrakerRecord("comp_lvl_d", "char_lvl_s", "u1"),
      ownerHero: druidLv5,
      ownerUserId: "u1",
      timestamp: NOW,
    })!;
    const druidLv6 = {
      ...druidLv5,
      level: 6,
      classes: [{ classId: "druid", level: 6 }],
    };
    const fakeCombat = buildCampaignChapterCombat({
      chapter: ch1,
      party: [druidLv5],
      companions: [dinoLv5],
      attempt: 1,
    }).combat;
    const syncedLeveled = syncStoryCompanionsFromCombat([dinoLv5], [druidLv6], fakeCombat, NOW)!;
    const sheetLv6 = computeAnimalCompanionSheet(druidLv6, syncedLeveled[0]!);
    expect(sheetLv6.totalHd).toBe(6);
    expect(syncedLeveled[0]!.vitals.maxHp).toBe(sheetLv6.maxHp);
    expect(syncedLeveled[0]!.vitals.maxHp).toBeGreaterThan(dinoLv5.vitals.maxHp);
    expect(syncedLeveled[0]!.vitals.currentHp).toBe(sheetLv6.maxHp);
  });

  test("Capítulo 5 Acampamento exibe Dino no preview 3D, acompanha movimento e entra na emboscada com fog/visibilidade preservada", () => {
    const summit = cloneCharacterForCampaign(makeSyntheticSummit("char_camp_s", "u1"));
    const ramza = cloneCharacterForCampaign(makeSyntheticRamza("char_camp_r", "u1"));
    const dinoSnap = createStoryCompanionSnapshot({
      sourceCompanion: makeSyntheticFleshrakerRecord("comp_camp_d", "char_camp_s", "u1"),
      ownerHero: summit,
      ownerUserId: "u1",
      timestamp: NOW,
    })!;
    const ch5 = getCampaignChapter(CH5)!;
    const campStage = ch5.journey!.stages.find((s): s is CampaignCampStage => s.kind === "camp")!;

    let save = configureCampaign(
      createInitialCampaignSave([summit, ramza], NOW),
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 5 },
      NOW,
    );
    save = setCampaignParty(save, [summit, ramza], NOW, {
      companions: [dinoSnap],
      companionSources: { [summit.id]: "char_camp_s" },
    });
    save = {
      ...save,
      completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4],
      claimedRewards: {
        [FIRST_CHAPTER_ID]: { chapterId: FIRST_CHAPTER_ID, grantedAt: NOW, storyXpEach: 0, milestoneTitle: "1", clueItems: [] },
        [CH2]: { chapterId: CH2, grantedAt: NOW, storyXpEach: 0, milestoneTitle: "2", clueItems: [] },
        [CH3]: { chapterId: CH3, grantedAt: NOW, storyXpEach: 0, milestoneTitle: "3", clueItems: [] },
        [CH4]: { chapterId: CH4, grantedAt: NOW, storyXpEach: 0, milestoneTitle: "4", clueItems: [] },
      },
    };
    save = openJourneyChapter(save, ch5, NOW);
    expect(save.activeCamp).toBeTruthy();

    // Preview 3D do acampamento inclui Dino ao lado de Summit sem sobrepor fogueira (6,5) nem heróis
    const preview1 = buildCampPreviewCombat(campStage, save.activeCamp!, save.party, save.companions);
    const dinoPreview1 = preview1.combatants.find((c) => c.companionMeta?.companionId === dinoSnap.id);
    expect(dinoPreview1).toBeDefined();
    expect(keyOf(dinoPreview1!.position)).not.toBe("6,5");
    expect(keyOf(dinoPreview1!.position)).not.toBe(keyOf(save.activeCamp!.placements[summit.id]!.position));

    // Mover Summit no acampamento reposiciona Dino legalmente adjacente
    save = moveHeroInCamp(save, summit.id, { x: 5, y: 4 }, NOW);
    const preview2 = buildCampPreviewCombat(campStage, save.activeCamp!, save.party, save.companions);
    const dinoPreview2 = preview2.combatants.find((c) => c.companionMeta?.companionId === dinoSnap.id);
    expect(dinoPreview2).toBeDefined();
    const dist = Math.max(
      Math.abs(dinoPreview2!.position.x - 5),
      Math.abs(dinoPreview2!.position.y - 4),
    );
    expect(dist).toBeLessThanOrEqual(2);

    // Vigília -> ignorar ruído -> emboscada -> combate no acampamento com Fog of War ativo
    save = startCampNightWatch(save, NOW);
    if (save.activeCamp!.phase === "watch_cue") {
      save = ignoreCampCueToAmbush(save, NOW);
    }
    expect(save.activeCamp!.phase).toBe("ambush_ready");
    let campHookCalls=0;
    const campProbe=transition(structuredClone(save),save.party[0]!.ownerId!,true,{type:"start"},NOW,{
      interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:Date.parse(NOW)},
      prepareFreshStoryCombat:(_before,after)=>{campHookCalls++;expect(after.activeCombat?.interactiveRolls?.phase).toBe("initiative");return after;},
    });
    expect(campProbe.activeCombat?.status).toBe("active");expect(campHookCalls).toBe(1);
    save = startJourneyEncounter(save, NOW);

    const combat = save.activeCombat!;
    const dinoCombat = combat.combatants.find((c) => c.companionMeta?.companionId === dinoSnap.id);
    expect(dinoCombat).toBeDefined();
    expect(save.activeCombatVision?.enabled).toBe(true);
    // Dino está registrado no exploredByKey / observadores de visão do encontro
    expect(save.activeCombatVision?.exploredByKey[dinoCombat!.id]).toBeTruthy();
    expect(createCampaignCampState(campStage, save.party).stageId).toBe("bridge-camp");
  });

  test("desafios de espaço: fallback raio 2 em corredor apertado, companion Grande 2x2 e bloqueio total sem crash nem sobreposição", () => {
    const summit = cloneCharacterForCampaign(makeSyntheticSummit("char_sp_s", "u1", 8, 0));
    const dinoSnap = createStoryCompanionSnapshot({
      sourceCompanion: makeSyntheticFleshrakerRecord("comp_sp_d", "char_sp_s", "u1"),
      ownerHero: summit,
      ownerUserId: "u1",
      timestamp: NOW,
    })!;

    // 1. Raio 1 completamente cercado por paredes em volta de (2,2), mas raio 2 livre em (4,2)
    const tightEncounter = {
      ...ch1.encounter!,
      id: "test-tight-corridor",
      map: {
        ...ch1.encounter!.map,
        width: 10,
        height: 6,
        walls: ["1,1", "2,1", "3,1", "1,2", "3,2", "1,3", "2,3", "3,3"],
      },
      partySpawns: [{ x: 2, y: 2 }],
      enemySpawns: [{ x: 8, y: 2 }],
    };
    // Usa partyPositionsOverride numa célula cercada em raio 1 dentro de mapa conectável (validateEncounterLayout exige conectividade)
    const corridorEncounter = {
      ...ch1.encounter!,
      id: "test-corridor-fallback",
      map: {
        ...ch1.encounter!.map,
        width: 12,
        height: 8,
        walls: ["1,1", "2,1", "3,1", "1,2", "1,3", "2,3", "3,3"],
      },
      partySpawns: [{ x: 2, y: 2 }, { x: 3, y: 2 }],
      enemySpawns: [{ x: 9, y: 2 }, { x: 9, y: 4 }],
    };
    const ally = cloneCharacterForCampaign(makeSyntheticGunther("char_sp_g", "u1"));
    const builtCorridor = buildCampaignChapterCombat({
      chapter: ch1,
      party: [summit, ally],
      companions: [dinoSnap],
      encounter: corridorEncounter,
      attempt: 1,
    });
    const corridorDino = builtCorridor.combat.combatants.find((c) => c.companionMeta);
    expect(corridorDino).toBeDefined();
    // Raio 1 em torno de (2,2) estava bloqueado (7 paredes + ally em 3,2), então usou raio 2 sem colidir!
    const chebDist = Math.max(
      Math.abs(corridorDino!.position.x - 2),
      Math.abs(corridorDino!.position.y - 2),
    );
    expect(chebDist).toBe(2);
    expect(corridorEncounter.map.walls).not.toContain(keyOf(corridorDino!.position));
    expect(keyOf(corridorDino!.position)).not.toBe("3,2");
    void tightEncounter;

    // 2. Companheiro Grande (2×2 Urso Pardo, Druida 8) encontra footprint 2×2 livre sem invadir parede nem herói
    const bearRecord = makeSyntheticFleshrakerRecord("comp_bear", "char_sp_s", "u1", {
      name: "Urso Pardo",
      speciesId: "bear-brown",
      miniId: "bear-brown",
    });
    const bearSnap = createStoryCompanionSnapshot({
      sourceCompanion: bearRecord,
      ownerHero: summit,
      ownerUserId: "u1",
      timestamp: NOW,
    })!;
    const builtLarge = buildCampaignChapterCombat({
      chapter: ch1,
      party: [summit, ally],
      companions: [bearSnap],
      attempt: 1,
    });
    const bearUnit = builtLarge.combat.combatants.find((c) => c.companionMeta)!;
    expect(bearUnit).toBeDefined();
    expect(bearUnit.size).toBe("large");
    const bearCells = footprintCells(bearUnit.position, bearUnit.size).map(keyOf);
    expect(bearCells).toHaveLength(4);
    for (const cell of bearCells) {
      expect(ch1.encounter!.map.walls).not.toContain(cell);
    }

    // 3. Sem espaço em raio 1 nem raio 2 (paredes + aliados ocupando todo o entorno até raio 2): não trava, emite aviso claro!
    const wallsNoRoom: string[] = [];
    for (let y = 0; y <= 4; y += 1) {
      for (let x = 0; x <= 4; x += 1) {
        const k = `${x},${y}`;
        // Deixa corredor fino de saída apenas no raio 1+2 preenchido por aliados para passar validateEncounterLayout
        if (k === "2,2" || k === "3,2" || k === "4,2" || k === "5,2") continue;
        wallsNoRoom.push(k);
      }
    }
    const blockedEncounter = {
      ...ch1.encounter!,
      id: "test-blocked-room",
      map: {
        ...ch1.encounter!.map,
        width: 10,
        height: 6,
        walls: wallsNoRoom,
      },
      partySpawns: [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 4, y: 2 }],
      enemySpawns: [{ x: 8, y: 2 }, { x: 8, y: 3 }],
    };
    const ally2 = cloneCharacterForCampaign(makeSyntheticRamza("char_sp_r", "u1"));
    const builtBlocked = buildCampaignChapterCombat({
      chapter: ch1,
      party: [summit, ally, ally2],
      companions: [dinoSnap],
      encounter: blockedEncounter,
      attempt: 1,
    });
    expect(builtBlocked.combat.combatants.filter((c) => c.companionMeta)).toHaveLength(0);
    expect(builtBlocked.warnings).toHaveLength(1);
    expect(builtBlocked.warnings[0]).toMatch(/Não foi possível posicionar Dino/i);
    expect(builtBlocked.combat.log.some((e) => e.type === "status" && e.message.includes("Não foi possível posicionar Dino"))).toBe(true);
  });

  test("saves legados: NÃO injeta companion no meio de luta ativa e restaura na próxima transição segura (retry ou próximo encontro)", () => {
    const summitGlobal = makeSyntheticSummit("char_legacy_s", "u1");
    const ramzaGlobal = makeSyntheticRamza("char_legacy_r", "u1");
    const globalDino = makeSyntheticFleshrakerRecord("comp_legacy_d", summitGlobal.id, "u1");

    const summitStory = cloneCharacterForCampaign(summitGlobal);
    const ramzaStory = cloneCharacterForCampaign(ramzaGlobal);

    // Simula save legado que iniciou combate do Capítulo 1 SEM companions
    let legacySave = configureCampaign(
      createInitialCampaignSave([summitStory, ramzaStory], NOW),
      { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 4 },
      NOW,
    );
    legacySave = startChapterCombat(legacySave, FIRST_CHAPTER_ID, NOW);
    expect(legacySave.companions).toBeUndefined();
    expect(legacySave.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

    // Recarregar durante combate ativo + reconciliar: NÃO injeta Dino no meio da luta!
    const reloaded = parseCampaignSave(JSON.stringify(legacySave)).save;
    const attemptedMidFight = reconcileStorySaveCompanions(
      reloaded,
      [{ sourceCharacterId: summitGlobal.id, companion: globalDino }],
      NOW,
    );
    expect(attemptedMidFight).toBe(reloaded);
    expect(attemptedMidFight.companions).toBeUndefined();
    expect(attemptedMidFight.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

    // Transição segura A: derrota -> reconciliação -> retry traz Dino na nova tentativa!
    const afterDefeat = updateActiveCombat(
      attemptedMidFight,
      { ...attemptedMidFight.activeCombat!, status: "party_lost" },
      NOW,
    );
    const hydratedOnDefeat = reconcileStorySaveCompanions(
      afterDefeat,
      [{ sourceCharacterId: summitGlobal.id, companion: globalDino }],
      NOW,
    );
    // Combate encerrado ainda não foi adulterado; snapshot pronto para retry
    expect(hydratedOnDefeat.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);
    expect(hydratedOnDefeat.companions).toHaveLength(1);

    const retried = restartChapterFromCheckpoint(hydratedOnDefeat, NOW);
    expect(retried.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(1);

    // Transição segura B: vitória -> próximo capítulo/encontro traz Dino sem adulterar combate vencido!
    const afterVictory = winCombat(attemptedMidFight);
    const hydratedAfterWin = reconcileStorySaveCompanions(
      afterVictory,
      [{ sourceCharacterId: summitGlobal.id, companion: globalDino }],
      NOW,
    );
    expect(hydratedAfterWin.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);
    let ch2Save = finishChapterScreen(hydratedAfterWin, NOW);
    ch2Save = openChapterIntro(ch2Save, CH2, NOW);
    ch2Save = advanceJourneyScene(ch2Save, NOW);
    ch2Save = startJourneyEncounter(ch2Save, NOW);
    expect(ch2Save.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(1);
  });

  test("Co-op rules: aceita Druida em cloneHeroForCoop, aplica Owner ACL estrito em Dino, bloqueia fraude no restore e exclui Dino de settlements", () => {
    const summitGlobal = makeSyntheticSummit("char_coop_s", "player-a");
    const ramzaGlobal = makeSyntheticRamza("char_coop_r", "player-b");

    // cloneHeroForCoop agora aceita Druida (antes falhava em validClass!)
    const heroA = cloneHeroForCoop(summitGlobal, "player-a", "coop-hero-summit");
    const heroB = cloneHeroForCoop(ramzaGlobal, "player-b", "coop-hero-ramza");
    expect(heroA.classId).toBe("druid");

    const dinoSnap = createStoryCompanionSnapshot({
      sourceCompanion: makeSyntheticFleshrakerRecord("comp_coop_dino", summitGlobal.id, "player-a"),
      ownerHero: heroA,
      ownerUserId: "player-a",
      timestamp: NOW,
    })!;

    let save: CampaignSaveV1 = initialSave(
      heroA,
      { version: 1, difficulty: "adventurer", startingLevel: 4 },
      NOW,
      {
        allowAnyLevel: true,
        companions: [dinoSnap],
        companionSources: { [heroA.id]: summitGlobal.id },
      },
    );
    const members = [
      { userId: "player-a", classId: heroA.classId, hero: heroA },
      { userId: "player-b", classId: heroB.classId, hero: heroB },
    ];
    save = selectRoster(save, members, () => {
      throw new Error("should not generate");
    });
    save = { ...save, phase: "chapter_intro" };
    save = transition(save, "player-a", true, { type: "start" }, NOW);

    const combat = save.activeCombat!;
    const dinoUnit = combat.combatants.find((c) => c.companionMeta?.companionId === dinoSnap.id)!;
    expect(dinoUnit).toBeDefined();
    expect(dinoUnit.ownerId).toBe("player-a");

    // Round-trip de snapshot/restore online valida companheiro e integridade
    const snap = snapshot(save);
    const restored = restore(JSON.parse(JSON.stringify(snap)), 5, members);
    expect(restored.companions).toHaveLength(1);
    expect(
      restored.activeCombat!.combatants.filter((c) => c.companionMeta),
    ).toHaveLength(1);

    // Tentativa de fraude no snapshot (dono trocado, gm_hero, duplicata ou notas GM) -> incompatible!
    const forgedOwner = structuredClone(snap);
    forgedOwner.progress.companions![0]!.ownerUserId = "player-b";
    expect(() => restore(forgedOwner, 5, members)).toThrow("incompatible");

    const forgedGmContext = structuredClone(snap);
    (forgedGmContext.progress.companions![0] as { ownerContext: string }).ownerContext = "gm_hero";
    expect(() => restore(forgedGmContext, 5, members)).toThrow("incompatible");

    const forgedDuplicate = structuredClone(snap);
    forgedDuplicate.progress.companions!.push(structuredClone(dinoSnap));
    expect(() => restore(forgedDuplicate, 5, members)).toThrow("incompatible");

    const forgedNotes = structuredClone(snap);
    forgedNotes.progress.companions![0]!.notes = "segredo";
    expect(() => restore(forgedNotes, 5, members)).toThrow("incompatible");

    // Owner ACL no turno do Dino: player-b é bloqueado ("denied"), player-a consegue agir!
    let state = restored;
    // Força turnIndex para Dino para testar ACL diretamente
    const dinoTurnIdx = state.activeCombat!.initiative.findIndex((i) => i.id === dinoUnit.id);
    expect(dinoTurnIdx).toBeGreaterThanOrEqual(0);
    state = {
      ...state,
      activeCombat: {
        ...state.activeCombat!,
        turnIndex: dinoTurnIdx,
        pendingAoo: undefined,
      },
    };
    expect(() =>
      transition(
        state,
        "player-b",
        false,
        { type: "act", action: { type: "end-turn", actorId: dinoUnit.id } },
        NOW,
      ),
    ).toThrow("denied");
    const afterOwnerEnd = transition(
      state,
      "player-a",
      true,
      { type: "act", action: { type: "end-turn", actorId: dinoUnit.id } },
      NOW,
    );
    expect(afterOwnerEnd).not.toBe(state);

    // Owner ACL no comando de companheiro: player-b NÃO pode comandar Dino de player-a!
    const heroBTurnIdx = state.activeCombat!.initiative.findIndex((i) => i.id === heroB.id);
    const stateHeroBTurn: CampaignSaveV1 = {
      ...state,
      activeCombat: { ...state.activeCombat!, turnIndex: heroBTurnIdx, pendingAoo: undefined },
    };
    expect(() =>
      transition(
        stateHeroBTurn,
        "player-b",
        false,
        {
          type: "act",
          action: {
            type: "command-companion",
            actorId: heroB.id,
            targetId: dinoUnit.id,
            trickId: "attack",
          },
        },
        NOW,
      ),
    ).toThrow("denied");

    // Projeção Co-op preserva companions sanitizados sem vazar segredos
    const projA = projectCoopStateForPlayer(state, "player-a");
    expect(projA.progress.companions).toHaveLength(1);
    expect(projA.progress.companions![0]!.notes).toBeUndefined();
    expect(projA.progress.companionSources).toBeUndefined();
    expect(projA.progress.checkpoint?.companionsSnapshot).toBeUndefined();

    // Settlements geram recompensas APENAS para heróis (heroA e heroB), NUNCA para Dino!
    const won = winCombat(restored);
    const rewards = settlements(restored, won);
    expect(rewards.map((r) => r.heroId)).toEqual([heroA.id, heroB.id]);
    expect(rewards.some((r) => r.heroId === dinoUnit.id || r.heroId === dinoSnap.id)).toBe(false);
  });

  test("parseStoryCompanions rejeita dados forjados (classe inelegível, sandbox ID, gm_hero, duplicata)", () => {
    const fighter = cloneCharacterForCampaign(makeSyntheticGunther("char_f_forged", "u1"));
    const summit = cloneCharacterForCampaign(makeSyntheticSummit("char_s_valid", "u1"));
    const forgedForFighter = makeSyntheticFleshrakerRecord("story_comp_bad", fighter.id, "u1");
    const forgedSandbox = makeSyntheticFleshrakerRecord("sbx_comp_bad", summit.id, "u1");
    const forgedGm = makeSyntheticFleshrakerRecord("story_comp_gm", summit.id, "u1", {
      ownerContext: "gm_hero",
    });

    expect(parseStoryCompanions([forgedForFighter], [fighter])).toBeUndefined();
    expect(parseStoryCompanions([forgedForFighter], [fighter], { strict: true })).toBeNull();
    expect(parseStoryCompanions([forgedSandbox], [summit])).toBeUndefined();
    expect(parseStoryCompanions([forgedGm], [summit])).toBeUndefined();
    expect(
      selectStoryCompanionsForParty({
        previousCompanions: undefined,
        previousSources: undefined,
        nextParty: [fighter],
        authorizedSources: [
          {
            sourceCharacterId: "char_f_forged",
            companion: makeSyntheticFleshrakerRecord("comp_x", "char_f_forged", "u1"),
          },
        ],
        timestamp: NOW,
      }).companions,
    ).toBeUndefined();
    expect(campaignHeroCopyId("char_s_valid")).toBe("valdoria-copy-char_s_valid");
    expect(hasCondition(buildCampaignChapterCombat({ chapter: ch1, party: [summit], attempt: 1 }).combat.combatants[0]!, "dead")).toBe(false);
  });
});

describe("Story companion poison ward Phase A — dormant serialized receipt",()=>{
  const setup=()=>{
    const source=makeSyntheticSummit("phase-a-global","phase-a-owner");
    const hero=cloneHeroForCoop(source,"phase-a-owner","phase-a-hero");
    const global=makeSyntheticFleshrakerRecord("phase-a-dino",source.id,"phase-a-owner");
    const record=createStoryCompanionSnapshot({sourceCompanion:global,ownerHero:hero,ownerUserId:hero.ownerId!,timestamp:NOW})!;
    const ward:StoryCompanionPoisonWard={version:1,spellId:"neutralize-poison",effectId:"phase-a-ward",sourceHeroId:hero.id,targetCompanionId:record.id,
      ownerHeroId:hero.id,casterLevel:8,anchorElapsedSeconds:6,expiresElapsedSeconds:4806};
    const wounded={...record,vitals:{...record.vitals,currentHp:17,abilityDamage:{dex:2}},storyPoisonWard:ward};
    const save={...initialSave(hero,{version:1,difficulty:"adventurer",startingLevel:4},NOW,{allowAnyLevel:true,companions:[record]}),companions:[wounded],
      journeyClock:buildClockFromElapsed(12),phase:"chapter_intro" as const};
    const members=[{userId:hero.ownerId!,classId:hero.classId,hero}];
    return {source,hero,global,record,wounded,ward,save,members};
  };

  test("strict/solo parse only exact receipt, isolated target/source, valid elapsed; never materializes effect",()=>{
    const {source,hero,global,record,wounded,ward,save,members}=setup();
    expect(parseStoryCompanions([wounded],[hero],{strict:true,requireOwnerUserMatch:true})?.[0]?.storyPoisonWard).toEqual(ward);
    expect(resolveStoryCompanionWardTiming(wounded,[hero],save.journeyClock)).toEqual({ward,remainingSeconds:4794,remainingRounds:799});
    expect(resolveStoryCompanionWardTiming(wounded,[hero],buildClockFromElapsed(5))).toBeUndefined();
    expect(resolveStoryCompanionWardTiming(wounded,[hero],buildClockFromElapsed(4806))).toBeUndefined();
    expect(resolveStoryCompanionWardTiming(wounded,[hero],undefined)).toBeUndefined();
    for(const forged of [
      {...ward,expiresElapsedSeconds:4807},{...ward,anchorElapsedSeconds:-1},{...ward,casterLevel:0},
      {...ward,sourceHeroId:"not-in-roster"},{...ward,targetCompanionId:"different-dino"},{...ward,ownerHeroId:"other-hero"},
      {...ward,spellId:"bears-endurance"},{...ward,conditions:["immune"]},{...ward,visibility:"gm-only"},
    ]){
      const parsed=parseStoryCompanions([{...wounded,storyPoisonWard:forged}],[hero],{strict:true});
      expect(parsed?.[0]?.storyPoisonWard).toBeUndefined();expect(parsed?.[0]?.vitals.currentHp).toBe(17);
    }
    expect(parseStoryCompanions([{...wounded,status:"dead",vitals:{...wounded.vitals,currentHp:-10}}],[hero])?.[0]?.storyPoisonWard).toBeUndefined();
    expect(parseStoryCompanions([{...wounded,id:global.id,storyPoisonWard:{...ward,targetCompanionId:global.id}}],[hero])?.[0]?.storyPoisonWard).toBeUndefined();
    const sourceWithDormant={...global,storyPoisonWard:ward};
    const imported=createStoryCompanionSnapshot({sourceCompanion:sourceWithDormant,ownerHero:hero,ownerUserId:hero.ownerId!,timestamp:NOW});
    expect(imported).toEqual(record);expect(source.id).not.toBe(hero.id);expect(sourceWithDormant.storyPoisonWard).toEqual(ward);
    const reloaded=parseCampaignSave(JSON.stringify(save)).save;
    expect(reloaded.companions?.[0]?.storyPoisonWard).toEqual(ward);
    const online=restore(JSON.parse(JSON.stringify(snapshot(save))),save.revision,members);
    expect(online.companions?.[0]?.storyPoisonWard).toBeUndefined(); // server proof absent, dormant shape alone is never authority
    expect(sanitizeStoryCompanionProjection(wounded)).not.toHaveProperty("storyPoisonWard");
    expect(JSON.stringify(projectCoopStateForPlayer(online,hero.ownerId!))).not.toContain("phase-a-ward");
    expect(online.companions?.[0]?.vitals).toEqual(wounded.vitals);
    const combat=startChapterCombat(reloaded,FIRST_CHAPTER_ID,NOW);
    const unit=combat.activeCombat!.combatants.find(c=>c.companionMeta?.companionId===wounded.id)!;
    expect(unit.hp).toBe(17);expect(unit.abilityDamage?.dex).toBe(2);
    expect(unit.activeEffects?.some(e=>e.effectSpecId==="spell:neutralize-poison")??false).toBe(false);
    expect(combat.checkpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toEqual(ward);
    expect(parseCampaignSave(JSON.stringify(combat)).save.checkpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toEqual(ward);
    expect(restore(JSON.parse(JSON.stringify(snapshot(combat))),combat.revision,members).checkpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toBeUndefined();
  });

  test("tree hydrates each chapter, journey, camping and mimic retry receipt against its own anchor, not current clock",()=>{
    const {hero,wounded,ward,save}=setup();
    const combat=startChapterCombat(save,FIRST_CHAPTER_ID,NOW);
    const clock=buildClockFromElapsed(12),past=buildClockFromElapsed(4806);
    // Real chapter checkpoint plus structural fixtures for independent night/mimic
    // retry snapshot serialization. These are NOT actual combat sessions.
    const tree={...combat,journeyClock:past,dynamicCamp:{nightCheckpoint:{partySnapshot:[hero],companionsSnapshot:[wounded],journeyClockSnapshot:clock}},
      postCombat:{secondaryEncounter:{retrySnapshot:{party:[hero],companions:[wounded],journeyClock:clock}}}} as unknown as CampaignSaveV1;
    const frozen=structuredClone(tree),sanitized=sanitizeStoryCompanionWardTree(tree);
    expect(tree).toEqual(frozen);
    expect(sanitized.companions?.[0]?.storyPoisonWard).toBeUndefined();
    expect(sanitized.checkpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toEqual(ward);
    expect(sanitized.dynamicCamp?.nightCheckpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toEqual(ward);
    expect(sanitized.postCombat?.secondaryEncounter?.retrySnapshot?.companions?.[0]?.storyPoisonWard).toEqual(ward);
    const forged=structuredClone(tree);
    forged.dynamicCamp!.nightCheckpoint!.journeyClockSnapshot=past;
    forged.postCombat!.secondaryEncounter!.retrySnapshot!.journeyClock=buildClockFromElapsed(1);
    const rejected=sanitizeStoryCompanionWardTree(forged);
    expect(rejected.dynamicCamp?.nightCheckpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toBeUndefined();
    expect(rejected.postCombat?.secondaryEncounter?.retrySnapshot?.companions?.[0]?.storyPoisonWard).toBeUndefined();
    expect(rejected.checkpoint?.companionsSnapshot?.[0]?.storyPoisonWard).toEqual(ward);
    expect(sanitizeStoryCompanionWardTree(sanitized)).toEqual(sanitized);
  });
});

test("Story authoritative main P1A: actual charge by Dino, owner P3 ACL/reload, no fake pin",()=>{
  const owner=cloneHeroForCoop(makeSyntheticSummit("source-a","u1"),"u1","summit-story");
  const other=cloneHeroForCoop(makeSyntheticRamza("source-b","u2"),"u2","ramza-story");
  const companion=createStoryCompanionSnapshot({sourceCompanion:makeSyntheticFleshrakerRecord("source-dino","source-a","u1"),ownerHero:owner,ownerUserId:"u1",timestamp:NOW})!;
  let pre=initialSave(owner,{version:1,difficulty:"adventurer",startingLevel:13},NOW);
  pre={...pre,phase:"chapter_intro",party:[owner,other],companions:[companion],companionSources:{[owner.id]:"source-a"}};
  const config={interactiveRolls:{enabled:true as const,defaultTimeoutMs:10000,nowMs:Date.parse(NOW)}};
  const start=transition(pre,"u1",true,{type:"start"},NOW,config);
  expect(start.activeCombat?.fleshrakerStoryTrip).toBe(true);
  let ready=start.activeCombat!;
  while(ready.interactiveRolls?.phase==="initiative"){
    const r=ready.interactiveRolls.pending[0]!;
    ready=applyAction(ready,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id},{nowMs:Date.parse(NOW)});
  }
  const dino=ready.combatants.find(c=>c.companionMeta?.speciesId==="fleshraker")!,target=ready.combatants.find(c=>c.team==="monsters")!;
  expect(dino.ownerId).toBe("u1");
  // Synthetic encounter geometry and stats only; no pre-created trip, pin,
  // damage, action, or roll. The actual action must be legal and witnessed.
  ready.map={width:12,height:12,walls:[]};
  ready.combatants.forEach((c,i)=>{c.position={x:9,y:i+1};});
  dino.position={x:1,y:2};dino.bab=40;dino.abilities.str=50;dino.usedStandard=false;dino.usedMove=false;dino.usedFullRound=false;
  target.position={x:5,y:2};target.size="medium";target.hp=5000;target.maxHp=5000;target.abilities.str=2;target.abilities.dex=2;target.poisonImmune=true;
  ready.turnIndex=ready.initiative.findIndex(i=>i.id===dino.id);
  const action=getLegalActions(ready,dino.id).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="tail")!;
  expect(action).toBeDefined();
  const synthetic={...start,activeCombat:ready,activeCombatVision:undefined};
  expect(()=>transition(synthetic,"u2",false,{type:"act",action},NOW,config)).toThrow("denied");
  // Existing Fortitude NPC pipeline must finish before the free trip; no
  // secondary poison pilot is silently enabled in the persistent Story host.
  const susceptible=structuredClone(synthetic);
  const susceptibleTarget=susceptible.activeCombat!.combatants.find(c=>c.id===target.id)!;
  susceptibleTarget.poisonImmune=false;susceptibleTarget.saves.fort=100;
  const poisoned=transition(susceptible,"u1",false,{type:"act",action},NOW,config);
  expect(poisoned.activeCombat!.log.some(e=>e.type==="save"&&e.sourceAbilityId==="fleshraker-poison")).toBe(true);
  expect(poisoned.activeCombat!.interactiveRolls?.pending.some(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel==="fleshraker-leaping-pounce:trip")).toBe(true);
  expect(poisoned.activeCombat!.combatants.find(c=>c.id===target.id)!.activeEffects?.some(e=>e.effectSpecId.startsWith("poison:fleshraker-secondary:"))??false).toBe(false);
  const charged=transition(synthetic,"u1",false,{type:"act",action},NOW,config);
  const req=charged.activeCombat!.interactiveRolls!.pending.find(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel==="fleshraker-leaping-pounce:trip")!;
  expect(req.actorId).toBe(dino.id);
  const roll={type:"resolve-roll" as const,actorId:dino.id,rollRequestId:req.id};
  expect(()=>transition(charged,"u2",false,{type:"act",action:roll},NOW,config)).toThrow("denied");
  const projA=projectCoopStateForPlayer(charged,"u1").progress.activeCombat!;
  const projB=projectCoopStateForPlayer(charged,"u2").progress.activeCombat!;
  expect(projA.fleshrakerStoryTrip).toBeUndefined();expect(projB.fleshrakerStoryTrip).toBeUndefined();
  expect(projA.interactiveRolls?.pending.some(r=>r.id===req.id)).toBe(true);
  const observer=projB.interactiveRolls?.pending.find(r=>r.id===req.id)!;
  expect(observer.authorizedOwnerUserId).toBe("u1");expect(observer.continuation).toEqual({kind:req.continuation.kind});
  const restored=restore(snapshot(charged),charged.revision,charged.party.map(h=>({userId:h.ownerId!,hero:h,classId:h.classId})));
  const result=transition(restored,"u1",false,{type:"act",action:roll},new Date(req.availableAtMs+1).toISOString(),config);
  expect(result.activeCombat!.combatants.find(c=>c.id===target.id)!.conditions).toContain("prone");
  expect(result.activeCombat!.holds??[]).toHaveLength(0);
  expect(result.activeCombat!.log.filter(e=>e.tag==="fleshraker-leaping-pounce:trip"&&e.type==="trip")).toHaveLength(1);
});

test("Story P1B internal opt-in only: real companion charge, P3 trip→grapple success/failure, projected geometry and ACL",()=>{
  const owner=cloneHeroForCoop(makeSyntheticSummit("source-a","u1"),"u1","summit-story");
  const other=cloneHeroForCoop(makeSyntheticRamza("source-b","u2"),"u2","ramza-story");
  const companion=createStoryCompanionSnapshot({sourceCompanion:makeSyntheticFleshrakerRecord("source-dino","source-a","u1"),ownerHero:owner,ownerUserId:"u1",timestamp:NOW})!;
  let pre=initialSave(owner,{version:1,difficulty:"adventurer",startingLevel:13},NOW);
  pre={...pre,phase:"chapter_intro",party:[owner,other],companions:[companion],companionSources:{[owner.id]:"source-a"}};
  const config={interactiveRolls:{enabled:true as const,defaultTimeoutMs:10000,nowMs:Date.parse(NOW)}};
  expect(transition(pre,"u1",true,{type:"start"},NOW,config).activeCombat!.fleshrakerPounceGrapplePractice).toBeUndefined();
  const started=transition(pre,"u1",true,{type:"start"},NOW,{...config,storyPounceGrappleQa:true});
  expect(started.activeCombat!.fleshrakerStoryTrip).toBe(true);
  expect(started.activeCombat!.fleshrakerPounceGrapplePractice).toBe(true);
  expect(started.activeCombat!.fleshrakerPounceTripPractice).toBeUndefined();
  expect(started.activeCombat!.fleshrakerPoisonPractice).toBeUndefined();
  expect(started.activeCombat!.fleshrakerPinnedRakePractice).toBeUndefined();
  let ready=started.activeCombat!;
  while(ready.interactiveRolls?.phase==="initiative"){
    const r=ready.interactiveRolls.pending[0]!;
    ready=applyAction(ready,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id},{nowMs:Date.parse(NOW)});
  }
  const dino=ready.combatants.find(c=>c.companionMeta?.speciesId==="fleshraker")!,target=ready.combatants.find(c=>c.team==="monsters")!;
  ready.map={width:12,height:12,walls:[]};ready.combatants.forEach((c,i)=>{c.position={x:9,y:i+1};});
  dino.position={x:1,y:2};dino.bab=40;dino.abilities.str=50;dino.usedStandard=false;dino.usedMove=false;dino.usedFullRound=false;
  target.position={x:5,y:2};target.size="medium";target.hp=5000;target.maxHp=5000;target.abilities.str=2;target.abilities.dex=2;target.poisonImmune=true;
  ready.turnIndex=ready.initiative.findIndex(i=>i.id===dino.id);
  const action=getLegalActions(ready,dino.id).find(a=>a.type==="charge"&&a.targetId===target.id&&a.attackId==="tail")!;
  expect(action).toBeDefined();
  for(const win of [true,false]){
    const combat=structuredClone(ready);combat.combatants.find(c=>c.id===target.id)!.bab=win?0:1000;
    let s=transition({...started,activeCombat:combat,activeCombatVision:undefined},"u1",false,{type:"act",action},NOW,config);
    const settle=(tag:string)=>{
      const r=s.activeCombat!.interactiveRolls!.pending.find(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel===tag)!;
      expect(r.actorId).toBe(dino.id);
      const roll={type:"resolve-roll" as const,actorId:r.actorId,rollRequestId:r.id};
      expect(()=>transition(s,"u2",false,{type:"act",action:roll},new Date(r.availableAtMs+1).toISOString(),config)).toThrow("denied");
      s=restore(snapshot(s),s.revision,s.party.map(h=>({userId:h.ownerId!,hero:h,classId:h.classId})));
      if(!win&&tag.endsWith(":grapple")){
        const at=r.deadlineAtMs!+1;
        const expired=expireCoopPendingRolls(s,at,new Date(at).toISOString(),config);
        expect(expired.changed).toBe(true);s=expired.save;
        expect(s.activeCombat!.interactiveRolls!.recentResolved.find(x=>x.id===r.id)?.resolutionSource).toBe("timeout");
        expect(expireCoopPendingRolls(s,at,new Date(at).toISOString(),config).changed).toBe(false);
      }else s=transition(s,"u1",false,{type:"act",action:roll},new Date(r.availableAtMs+1).toISOString(),config);
    };
    settle("fleshraker-leaping-pounce:trip");
    const afterTrip=s.activeCombat!;expect(afterTrip.holds??[]).toHaveLength(0);
    const hp=afterTrip.combatants.find(c=>c.id===target.id)!.hp;
    settle("fleshraker-leaping-pounce:grapple");
    const result=s.activeCombat!,a=result.combatants.find(c=>c.id===dino.id)!,t=result.combatants.find(c=>c.id===target.id)!;
    expect(t.position).toEqual(a.position);expect(t.hp).toBe(hp);expect(t.conditions).toContain("prone");
    expect(result.fleshrakerPounceGrappleLedger?.receipts).toHaveLength(1);
    const both=[projectCoopStateForPlayer(s,"u1"),projectCoopStateForPlayer(s,"u2")].map(p=>p.progress.activeCombat!);
    expect(both.every(p=>!p.fleshrakerPounceGrappleLedger&&!p.fleshrakerStoryTrip)).toBe(true);
    if(win){expect(result.holds![0]!.pinned).toBe(true);expect(both.every(p=>p.holds?.[0]?.pinned)).toBe(true);expect(both.every(p=>!p.fleshrakerOverlapView)).toBe(true);}
    else{
      expect(result.holds??[]).toHaveLength(0);expect(t.conditions).not.toContain("grappled");expect(t.conditions).not.toContain("pinned");
      expect(both.every(p=>p.fleshrakerOverlapView?.length===1)).toBe(true);
      expect(result.fleshrakerPounceGrappleLedger?.leases).toHaveLength(1);
    }
    expect(result.combatants.find(c=>c.id===dino.id)!.usedFullRound).toBe(true);
  }
});

test("Story P1B internal NPC→human failed grapple: actual Fog movement, stand/exit and exact AoO",()=>{
  const owner=cloneHeroForCoop(makeSyntheticSummit("source-a","u1"),"u1","summit-story");
  const other=cloneHeroForCoop(makeSyntheticRamza("source-b","u2"),"u2","ramza-story");
  const companion=createStoryCompanionSnapshot({sourceCompanion:makeSyntheticFleshrakerRecord("source-dino","source-a","u1"),ownerHero:owner,ownerUserId:"u1",timestamp:NOW})!;
  let pre=initialSave(owner,{version:1,difficulty:"adventurer",startingLevel:13},NOW);
  pre={...pre,phase:"chapter_intro",party:[owner,other],companions:[companion],companionSources:{[owner.id]:"source-a"}};
  const config={interactiveRolls:{enabled:true as const,defaultTimeoutMs:10000,nowMs:Date.parse(NOW)}};
  const started=transition(pre,"u1",true,{type:"start"},NOW,{...config,storyPounceGrappleQa:true});
  let ready=started.activeCombat!;
  while(ready.interactiveRolls?.phase==="initiative"){
    const r=ready.interactiveRolls.pending[0]!;
    ready=applyAction(ready,{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id},{nowMs:Date.parse(NOW)});
  }
  const dino=ready.combatants.find(c=>c.companionMeta?.speciesId==="fleshraker")!,victim=ready.combatants.find(c=>c.id===other.id)!;
  const attacker={...structuredClone(dino),id:"qa-npc-fleshraker",name:"Fleshraker QA",team:"monsters" as const,kind:"monster" as const,templateId:"fleshraker",ownerId:undefined,companionMeta:undefined};
  attacker.bab=40;attacker.abilities.str=50;attacker.feats=[...attacker.feats,"combat-reflexes"];attacker.usedStandard=attacker.usedMove=attacker.usedFullRound=false;
  ready.map={width:40,height:40,walls:[]};ready.combatants.forEach((c,i)=>{c.position={x:30,y:20+i};});
  ready.combatants.push(attacker);attacker.position={x:1,y:2};
  victim.position={x:5,y:2};victim.size="medium";victim.hp=5000;victim.maxHp=5000;victim.abilities.str=2;victim.abilities.dex=2;victim.bab=1000;victim.poisonImmune=true;
  const lead=ready.initiative.find(i=>i.id===owner.id)!,v=ready.initiative.find(i=>i.id===victim.id)!;
  ready.initiative=[lead,{id:attacker.id,total:lead.total-1,dex:10},v,...ready.initiative.filter(i=>i.id!==lead.id&&i.id!==v.id)];
  ready.turnIndex=0;
  const vision=createInitialSessionVisionState({enabled:true,mode:"individual",ambientLight:"bright"});
  let s=transition({...started,activeCombat:ready,activeCombatVision:vision},"u1",false,{type:"act",action:{type:"end-turn",actorId:owner.id}},NOW,config);
  const roll=(tag:string)=>{
    const r=s.activeCombat!.interactiveRolls!.pending.find(r=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel===tag)!;
    expect(r?.actorId).toBe(victim.id);
    const at=new Date(r.availableAtMs+1).toISOString();
    const a={type:"resolve-roll" as const,actorId:r.actorId,rollRequestId:r.id};
    expect(()=>transition(s,"u1",false,{type:"act",action:a},at,config)).toThrow("denied");
    s=transition(s,"u2",false,{type:"act",action:a},at,config);
  };
  roll("fleshraker-leaping-pounce:trip");roll("fleshraker-leaping-pounce:grapple");
  expect(s.activeCombat!.holds??[]).toHaveLength(0);
  expect(s.activeCombat!.fleshrakerPounceGrappleLedger?.leases).toHaveLength(1);
  expect(currentActor(s.activeCombat!).id).toBe(victim.id);
  const before=s.activeCombat!,lease=before.fleshrakerPounceGrappleLedger!.leases[0]!;
  expect(projectCoopStateForPlayer(s,"u2").progress.activeCombat!.fleshrakerOverlapView).toHaveLength(1);
  const stand=getLegalActions(before,victim.id).find(a=>a.type==="stand-up")!;
  s=transition(s,"u2",false,{type:"act",action:stand},NOW,config);
  expect(s.activeCombat!.combatants.find(c=>c.id===victim.id)!.conditions).not.toContain("prone");
  expect(s.activeCombat!.log.some(e=>e.type==="aoo"&&e.actorId===attacker.id&&e.targetId===victim.id)).toBe(true);
  const move=getLegalActions(s.activeCombat!,victim.id).find(a=>a.type==="move"&&a.destination?.x===lease.targetPreviousPosition.x&&a.destination?.y===lease.targetPreviousPosition.y)!;
  expect(move).toBeDefined();
  s=transition(s,"u2",false,{type:"act",action:move},NOW,config);
  expect(s.activeCombat!.fleshrakerPounceGrappleLedger?.leases).toHaveLength(0);
  expect(s.activeCombat!.combatants.find(c=>c.id===victim.id)!.position).toEqual(lease.targetPreviousPosition);
  expect(projectCoopStateForPlayer(s,"u2").progress.activeCombat!.fleshrakerOverlapView).toBeUndefined();
  expect(s.activeCombat!.log.filter(e=>e.type==="aoo"&&e.actorId===attacker.id&&e.targetId===victim.id)).toHaveLength(2);
});
