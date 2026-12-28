import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { generateCharacter } from "@/lib/game/generate-character";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { combatantVisualMiniId } from "@/lib/minis/monster-tokens";
import { applyAction } from "@/lib/rules/combat/engine";
import { isInitiativePending } from "@/lib/rules/interactive-rolls";
import { footprintCells } from "@/lib/rules/terrain";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import { DEFAULT_CAMPAIGN_SETTINGS } from "./adaptive";
import { startCampNightWatch } from "./camp";
import { createStoryCompanionSnapshot } from "./companions";
import { getDynamicCampEligibility } from "./dynamic-camp";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  changeJourneyEquipment,
  chooseJourneyOption,
  journeyProgress,
  journeyStage,
  retryJourneyEncounter,
} from "./journey";
import { canPreparePartyOutOfCombat } from "./out-of-combat";
import { buildPilotRoster } from "./party";
import {
  POST_COMBAT_CATALOG,
  buildPostCombatMarkers,
  interactInPostCombat,
  moveHeroInPostCombat,
  projectPostCombatForViewer,
} from "./post-combat";
import {
  CH05_CAPTAIN_ENCOUNTER_ID,
  CH05_STRONGBOX_INTERACTABLE_ID,
  CH05_STRONGBOX_MIMIC_ENEMY_ID,
  CH05_STRONGBOX_MIMIC_REWARD_KEY,
  findValidMimicFootprint,
  isActivePostCombatSecondaryEncounter,
  isDefeatedPostCombatSecondaryEncounter,
  isWonPostCombatSecondaryEncounter,
} from "./post-combat-mimic";
import {
  configureCampaign,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  restartChapterFromCheckpoint,
  resumeCampaignProgress,
  returnToCampaignOverview,
  startChapterCombat,
  updateActiveCombat,
} from "./storage";
import type { CampaignSaveV1 } from "./types";
import { FIRST_CHAPTER_ID } from "./valdoria";
import {
  projectCoopStateForPlayer,
  restore,
  settlements,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";

const T0 = "2026-12-26T10:00:00.000Z";
const T1 = "2026-12-26T10:05:00.000Z";
const T2 = "2026-12-26T10:06:00.000Z";
const T3 = "2026-12-26T10:07:00.000Z";
const T4 = "2026-12-26T10:08:00.000Z";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";

function winCombat(save: CampaignSaveV1, timestamp = T1): CampaignSaveV1 {
  const combat = structuredClone(save.activeCombat!);
  for (const c of combat.combatants) {
    if (c.team === "monsters") {
      c.hp = -10;
      c.conditions = ["dead"];
    }
  }
  combat.status = "party_won";
  return updateActiveCombat(save, combat, timestamp);
}

function loseCombat(save: CampaignSaveV1, timestamp = T2): CampaignSaveV1 {
  const combat = structuredClone(save.activeCombat!);
  for (const c of combat.combatants) {
    if (c.team === "party") {
      c.hp = -10;
      c.conditions = ["dead"];
    }
  }
  combat.status = "party_lost";
  return updateActiveCombat(save, combat, timestamp);
}

function createCaptainPostCombatSave(options?: {
  coopOwners?: boolean;
  withCompanion?: boolean;
  heroDamage?: number;
  spendClericSlot?: boolean;
}): CampaignSaveV1 {
  const baseParty = buildPilotRoster(4).slice(0, 2);
  let party: CharacterBuild[] = baseParty.map((h, i) => ({
    ...structuredClone(h),
    ...(options?.coopOwners ? { ownerId: `user-${i + 1}` } : {}),
  }));

  let companions: AnimalCompanionRecord[] | undefined;
  if (options?.withCompanion) {
    const druid = {
      ...generateCharacter({ classId: "druid", level: 4, seed: 444, name: "Summit" }),
      id: "hero-druid-1",
      ...(options?.coopOwners ? { ownerId: "user-1" } : {}),
    };
    const cleric = {
      ...buildPilotRoster(4).find((h) => h.classId === "cleric")!,
      id: "hero-cleric-2",
      ...(options?.coopOwners ? { ownerId: "user-2" } : {}),
    };
    party = [druid, cleric];
    const ownerUserId = options?.coopOwners ? "user-1" : "local-user";
    const sourceDino: AnimalCompanionRecord = {
      id: "comp_dino_src",
      ownerContext: "character",
      ownerEntityId: druid.id,
      ownerUserId,
      kind: "animal-companion",
      name: "Dino",
      speciesId: "fleshraker",
      miniId: "fleshraker-dino",
      status: "active",
      knownTricks: ["attack", "defend", "heel"],
      bonusTricks: ["come"],
      feats: ["improved-initiative"],
      skillRanks: { listen: 2, spot: 2 },
      vitals: {
        currentHp: 22,
        maxHp: 26,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: T0,
      },
      revision: 1,
      createdAt: T0,
      updatedAt: T0,
    };
    const snap = createStoryCompanionSnapshot({
      sourceCompanion: sourceDino,
      ownerHero: druid,
      ownerUserId,
      timestamp: T0,
    });
    expect(snap).not.toBeNull();
    companions = [snap!];
  }

  let save = createInitialCampaignSave(party, T0);
  save = configureCampaign(save, { ...DEFAULT_CAMPAIGN_SETTINGS, startingLevel: 4 }, T0);
  // Preserva party customizada / ownerIds após configureCampaign
  save = {
    ...save,
    party,
    ...(companions ? { companions } : {}),
  };
  const ch1to4 = [FIRST_CHAPTER_ID, CH2, CH3, CH4];
  save = {
    ...save,
    prologueCompleted: true,
    phase: "chapter_complete",
    activeChapterId: CH4,
    completedChapterIds: ch1to4,
    claimedRewards: Object.fromEntries(
      ch1to4.map((id) => [
        id,
        { chapterId: id, grantedAt: T0, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
      ]),
    ),
  };

  save = openChapterIntro(save, CH5, T0);
  save = startCampNightWatch(save, T0);
  save = advanceJourneyEncounter(winCombat(startChapterCombat(save, CH5, T0), T0), T0);
  save = advanceJourneyScene(save, T0);
  save = chooseJourneyOption(save, "route-blockade", T0);
  save = advanceJourneyEncounter(winCombat(startChapterCombat(save, CH5, T0), T0), T0);
  save = chooseJourneyOption(save, "prioritize-trail", T0);
  expect(journeyStage(save)?.id).toBe("bridge-captain");
  save = startChapterCombat(save, CH5, T0);

  // Aplica dano/gastos reais durante a luta do Capitão antes de vencer
  const captainCombat = structuredClone(save.activeCombat!);
  const leadUnit = captainCombat.combatants.find((c) => c.id === party[0]!.id)!;
  if (options?.heroDamage) {
    leadUnit.hp = Math.max(2, leadUnit.hp - options.heroDamage);
  }
  if (options?.spendClericSlot) {
    const caster = captainCombat.combatants.find(
      (c) => c.team === "party" && !c.companionMeta && (c.preparedEntries?.length ?? 0) > 0,
    );
    if (caster?.preparedEntries?.[0]) {
      caster.preparedEntries[0].spent = true;
    }
  }
  const dinoUnit = captainCombat.combatants.find((c) => c.companionMeta);
  if (dinoUnit) {
    dinoUnit.hp = Math.max(3, dinoUnit.hp - 4);
  }
  for (const c of captainCombat.combatants) {
    if (c.team === "monsters") {
      c.hp = -10;
      c.conditions = ["dead"];
    }
  }
  captainCombat.round = 3;
  captainCombat.status = "party_won";
  save = updateActiveCombat(save, captainCombat, T1);
  expect(save.postCombat?.active).toBe(true);
  expect(save.postCombat?.encounterId).toBe(CH05_CAPTAIN_ENCOUNTER_ID);
  return save;
}

describe("Valdória Cap. 5 — O Cofre que Respira (Mímico surpresa)", () => {
  test("content & anti-spoiler: only ch05-toll-strongbox (14,5) is hidden mimic; public catalog & pre-reveal DTO leak nothing; other chests stay normal", () => {
    const captainSpec = POST_COMBAT_CATALOG[CH05_CAPTAIN_ENCOUNTER_ID]!;
    const strongbox = captainSpec.interactables.find((i) => i.id === CH05_STRONGBOX_INTERACTABLE_ID)!;
    expect(strongbox).toBeDefined();
    expect(strongbox.position).toEqual({ x: 14, y: 5 });
    expect(strongbox.kind).toBe("chest");
    expect(strongbox.label).toBe("Cofre do Pedágio");
    expect(strongbox.reward).toEqual({});
    expect(JSON.stringify(strongbox)).not.toMatch(/m[ií]mic|75|potion-cure-light|monstro|armadilha/i);

    // Todos os demais baús da campanha (incluindo ch05-chain-chest e ch05-secret-ledger) permanecem intactos
    const chainChest = POST_COMBAT_CATALOG["valdoria-ch05-gallery"]!.interactables.find(
      (i) => i.id === "ch05-chain-chest",
    )!;
    expect(chainChest.reward.goldPieces).toBe(65);
    expect(chainChest.visibility).toBe("hidden");
    expect(chainChest.unlockCheck?.skillId).toBe("open-lock");
    const secretLedger = captainSpec.interactables.find((i) => i.id === "ch05-secret-ledger")!;
    expect(secretLedger.reward.goldPieces).toBe(45);

    // Projeção Co-op pré-revelação não vaza Mímico, loot futuro ou secondaryEncounter
    const save = createCaptainPostCombatSave({ coopOwners: true });
    const projected = projectCoopStateForPlayer(save, "user-1");
    expect(projected.progress.postCombat?.secondaryEncounter).toBeUndefined();
    expect(JSON.stringify(projected.progress.postCombat)).not.toMatch(/m[ií]mic|secondaryEncounter|retrySnapshot/i);
    expect(buildPostCombatMarkers(save)).toEqual([
      {
        id: CH05_STRONGBOX_INTERACTABLE_ID,
        x: 14,
        y: 5,
        kind: "chest",
        label: "Baú de recompensa",
        looted: false,
      },
    ]);

    const gallery = buildPostCombatMarkers({
      ...save,
      postCombat: {
        ...save.postCombat!,
        encounterId: "valdoria-ch05-gallery",
        revealedInteractableIds: ["ch05-gallery-pack", chainChest.id],
      },
    });
    expect(gallery).toEqual([
      expect.objectContaining({ id: "ch05-gallery-pack", kind: "chest", label: "Baú de recompensa" }),
      expect.objectContaining({ id: chainChest.id, kind: "chest", label: "Baú de recompensa" }),
    ]);
  });

  test("rejects distant, incapacitated, blind/unseen, and obstructed-footprint interactions without consuming or revealing", () => {
    const base = createCaptainPostCombatSave();
    const heroId = base.party[0]!.id;

    // 1) Distante (> 2 quadrados de 14,5)
    expect(() => interactInPostCombat(base, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2)).toThrow(
      /Aproxime-se/i,
    );

    // Move herói adjacente (12,5)
    const near = moveHeroInPostCombat(base, heroId, { x: 12, y: 5 }, Date.parse(T1), T1);

    // 2) Herói incapacitado/morto não consegue abrir
    const deadHeroSave = structuredClone(near);
    deadHeroSave.partyVitals![heroId]!.currentHp = -10;
    deadHeroSave.partyVitals![heroId]!.conditions = ["dead"];
    deadHeroSave.activeCombat!.combatants.find((c) => c.id === heroId)!.hp = -10;
    deadHeroSave.activeCombat!.combatants.find((c) => c.id === heroId)!.conditions = ["dead"];
    expect(() =>
      interactInPostCombat(deadHeroSave, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2),
    ).toThrow(/incapacitado/i);

    // 3) Herói cego não enxerga o cofre
    const blindSave = structuredClone(near);
    blindSave.activeCombat!.combatants.find((c) => c.id === heroId)!.conditions = ["blinded"];
    expect(() =>
      interactInPostCombat(blindSave, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2),
    ).toThrow(/enxergar/i);

    // 4) Parede opaca entre herói e cofre bloqueia visão e recusa abertura
    const behindWall = structuredClone(near);
    behindWall.activeCombat!.map.walls = [...new Set([...behindWall.activeCombat!.map.walls, "13,5", "13,4", "13,6"])];
    expect(() =>
      interactInPostCombat(behindWall, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2),
    ).toThrow(/enxergar/i);

    // 5) Mapa obstruído com obstáculos baixos (linha de visão livre, mas sem espaço 2×2 válido ao redor de 14,5) -> recusa limpa sem mutação/spoiler
    const obstructed = structuredClone(near);
    const lowObstacles: string[] = [];
    for (let y = 2; y <= 8; y += 1) {
      for (let x = 11; x <= 17; x += 1) {
        if ((x === 12 && y === 5) || (x === 14 && y === 5)) continue;
        lowObstacles.push(`${x},${y}`);
      }
    }
    obstructed.activeCombat!.map.walls = [...new Set([...obstructed.activeCombat!.map.walls, ...lowObstacles])];
    obstructed.activeCombat!.map.transparentWalls = [
      ...new Set([...(obstructed.activeCombat!.map.transparentWalls ?? []), ...lowObstacles]),
    ];
    expect(
      findValidMimicFootprint(obstructed.activeCombat!.map, { x: 14, y: 5 }, obstructed.activeCombat!.combatants),
    ).toBeNull();
    const beforeObs = structuredClone(obstructed);
    expect(() =>
      interactInPostCombat(obstructed, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2),
    ).toThrow(/espaço livre/i);
    expect(obstructed).toEqual(beforeObs);
  });

  test("valid interaction reveals canonical CR4 Large Mimic with interactive initiative, preserves HP/slots/Dino/positions/clock, grants 0 loot on click, and executes real Adhesive/Crush", () => {
    let save = createCaptainPostCombatSave({
      withCompanion: true,
      heroDamage: 6,
      spendClericSlot: true,
    });
    const druidId = save.party[0]!.id;
    const fighterId = save.party[1]!.id;
    const goldBefore = save.party[0]!.goldCp ?? 0;
    const bagBefore = [...(save.party[0]!.bag ?? [])];
    const clockBefore = structuredClone(save.journeyClock);
    const captainRewardBefore = structuredClone(journeyProgress(save)!.rewards[CH05_CAPTAIN_ENCOUNTER_ID]);
    const clericId = save.party[1]!.id;
    const druidHpBefore = save.partyVitals![druidId]!.currentHp;
    const spentPreparedBefore = [...(save.partyVitals![clericId]!.spentPreparedEntryIds ?? [])];
    expect(spentPreparedBefore.length).toBeGreaterThan(0);
    const dinoHpBefore = save.companions![0]!.vitals.currentHp;

    // Aproxima o druida de (14,5) — sem teletransportar o guerreiro ou Dino
    save = moveHeroInPostCombat(save, druidId, { x: 13, y: 5 }, Date.parse(T1), T1);
    const fighterPosBefore = {
      ...save.activeCombat!.combatants.find((c) => c.id === fighterId)!.position,
    };

    // Dispara interação válida com rolagens interativas P3 ativas
    const revealed = interactInPostCombat(save, druidId, CH05_STRONGBOX_INTERACTABLE_ID, T2, {
      interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: Date.parse(T2) },
    });

    // Zero loot no clique; recompensa do Capitão intacta
    expect(revealed.party[0]!.goldCp ?? 0).toBe(goldBefore);
    expect(revealed.party[0]!.bag ?? []).toEqual(bagBefore);
    expect(journeyProgress(revealed)!.rewards[CH05_CAPTAIN_ENCOUNTER_ID]).toEqual(captainRewardBefore);
    expect(revealed.postCombat?.active).toBe(false);
    expect(revealed.postCombat?.lootedInteractableIds).not.toContain(CH05_STRONGBOX_INTERACTABLE_ID);
    expect(isActivePostCombatSecondaryEncounter(revealed)).toBe(true);
    expect(buildPostCombatMarkers(revealed)).toEqual([]);

    // Iniciativa real interativa aberta (sem pré-rolagem nem agarrão/surpresa grátis)
    const mimicCombat = revealed.activeCombat!;
    expect(mimicCombat.status).toBe("active");
    expect(isInitiativePending(mimicCombat)).toBe(true);
    expect(mimicCombat.holds ?? []).toEqual([]);

    // Mímico SRD CR4 canônico + token existente (jamais ORC_GUARDA_TOKEN)
    const monsters = mimicCombat.combatants.filter((c) => c.team === "monsters");
    expect(monsters).toHaveLength(1);
    const mimic = monsters[0]!;
    const srdMimic = getMonster("mimic");
    expect(mimic.id).toBe(CH05_STRONGBOX_MIMIC_ENEMY_ID);
    expect(mimic.templateId).toBe("mimic");
    expect(mimic.miniId).toBe("mimic");
    expect(mimic.cr).toBe(4);
    expect(mimic.size).toBe("large");
    expect(mimic.hp).toBe(srdMimic.hp);
    expect(mimic.reachFeet).toBe(10);
    expect(mimic.naturalArmor).toBe(5);
    expect(mimic.abilitiesSpec?.map((a) => a.id)).toEqual(["mimic-adhesive", "mimic-crush"]);
    expect(combatantVisualMiniId(mimic)).toBe("mimic");
    expect(resolveMonsterToken(combatantVisualMiniId(mimic))?.id).toBe("mimico-caixote");

    // Footprint 2×2 válido sem sobrepor parede nem heróis/Dino; heróis não foram teletransportados
    const mimicCells = new Set(footprintCells(mimic.position, mimic.size).map((p) => `${p.x},${p.y}`));
    const wallSet = new Set(mimicCombat.map.walls);
    for (const cell of mimicCells) {
      expect(wallSet.has(cell)).toBe(false);
    }
    for (const ally of mimicCombat.combatants.filter((c) => c.team === "party")) {
      for (const cell of footprintCells(ally.position, ally.size)) {
        expect(mimicCells.has(`${cell.x},${cell.y}`)).toBe(false);
      }
    }
    expect(mimicCombat.combatants.find((c) => c.id === druidId)!.position).toEqual({ x: 13, y: 5 });
    expect(mimicCombat.combatants.find((c) => c.id === fighterId)!.position).toEqual(fighterPosBefore);

    // PV, slots preparados, Dino e relógio conservados sem descanso/cura grátis
    const druidUnit = mimicCombat.combatants.find((c) => c.id === druidId)!;
    const clericUnit = mimicCombat.combatants.find((c) => c.id === clericId)!;
    const dinoUnit = mimicCombat.combatants.find((c) => c.companionMeta)!;
    expect(druidUnit.hp).toBe(druidHpBefore);
    expect(
      (clericUnit.preparedEntries ?? []).filter((e) => e.spent).map((e) => e.entryId),
    ).toEqual(spentPreparedBefore);
    expect(dinoUnit.hp).toBe(dinoHpBefore);
    expect(revealed.journeyClock).toEqual(clockBefore);

    // Durante batalha: bloqueia abrir baú, preparar ficha, acampar, equipar, avançar estágio
    expect(canPreparePartyOutOfCombat(revealed)).toBe(false);
    expect(getDynamicCampEligibility(revealed).allowed).toBe(false);
    expect(advanceJourneyEncounter(revealed, T2)).toBe(revealed);
    expect(() =>
      interactInPostCombat(revealed, druidId, CH05_STRONGBOX_INTERACTABLE_ID, T2),
    ).toThrow();
    expect(() =>
      changeJourneyEquipment(revealed, fighterId, { action: "unequip", slot: "armor" }, T2),
    ).toThrow();

    // Resolve iniciativa interativa e valida ataque real do Mímico com Adesivo + Esmagar
    let live: CombatState = structuredClone(mimicCombat);
    for (const req of live.interactiveRolls?.pending ?? []) {
      live = applyAction(
        live,
        { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        { aooMode: "prompt", rollResolutionSource: "manual", nowMs: Date.parse(T2) },
      );
    }
    expect(isInitiativePending(live)).toBe(false);
    live.turnIndex = live.initiative.findIndex((i) => i.id === mimic.id);
    const liveMimic = live.combatants.find((c) => c.id === mimic.id)!;
    liveMimic.attacks = liveMimic.attacks.map((a) => ({ ...a, attackBonus: 25 }));
    const afterSlam = applyAction(
      live,
      {
        type: "attack",
        actorId: mimic.id,
        targetId: druidId,
        attackId: "slam-left",
      },
      { aooMode: "prompt" },
    );
    expect(afterSlam.holds?.some((h) => h.mode === "adhesive" && h.targetId === druidId)).toBe(true);
  });

  test("Mímico true terminal casualty records canonical death and cannot duplicate the death or reward",()=>{
    let save=createCaptainPostCombatSave({withCompanion:true});
    const heroId=save.party[0]!.id,dinoId=save.companions![0]!.id;
    save=moveHeroInPostCombat(save,heroId,{x:13,y:5},Date.parse(T1),T1);
    const revealed=interactInPostCombat(save,heroId,CH05_STRONGBOX_INTERACTABLE_ID,T2);
    const combat=structuredClone(revealed.activeCombat!);
    combat.round=3;
    combat.status="party_won";
    for(const unit of combat.combatants){
      if(unit.team==="monsters" || unit.companionMeta?.companionId===dinoId){unit.hp=-10;unit.conditions=["dead"];}
    }
    const won=updateActiveCombat(revealed,combat,T3);
    expect(won.companions?.find(c=>c.id===dinoId)?.status).toBe("dead");
    expect(won.companionReturnState?.deathMetadataByCompanionId[dinoId]).toMatchObject({
      deathAtElapsedSeconds:won.journeyClock!.elapsedSeconds,deathCause:"hp-damage",bodyState:"whole",
    });
    expect(updateActiveCombat(won,won.activeCombat!,T4)).toBe(won);
    const restored=parseCampaignSave(JSON.stringify(won),won.party).save;
    expect(restored.companionReturnState?.deathMetadataByCompanionId[dinoId]).toEqual(won.companionReturnState?.deathMetadataByCompanionId[dinoId]);
    expect(restored.journeyResources?.settledKeys.filter(k=>k===CH05_STRONGBOX_MIMIC_REWARD_KEY)).toHaveLength(1);
  });

  test("victory grants 75 PO + 1 potion-cure-light-wounds exactly once, consolidates clock/Dino/resources, resumes exploration, and survives reload/duplicates", () => {
    let save = createCaptainPostCombatSave({ withCompanion: true, heroDamage: 5 });
    const heroId = save.party[0]!.id;
    save = moveHeroInPostCombat(save, heroId, { x: 13, y: 5 }, Date.parse(T1), T1);
    const xpBefore = save.party.map((h) => h.xp);
    const goldBefore = save.party[0]!.goldCp ?? 0;
    const potionsBefore = (save.party[0]!.bag ?? []).filter((i) => i === "potion-cure-light-wounds").length;
    const elapsedBefore = save.journeyClock!.elapsedSeconds;
    const captainRewardBefore = structuredClone(journeyProgress(save)!.rewards[CH05_CAPTAIN_ENCOUNTER_ID]);

    const revealed = interactInPostCombat(save, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2);

    // Simula combate de 2 rodadas com dano adicional no herói e Dino e nova posição de vitória
    const wonMimicCombat = structuredClone(revealed.activeCombat!);
    wonMimicCombat.round = 2;
    const heroUnit = wonMimicCombat.combatants.find((c) => c.id === heroId)!;
    heroUnit.hp = Math.max(1, heroUnit.hp - 3);
    heroUnit.position = { x: 13, y: 6 };
    const dinoUnit = wonMimicCombat.combatants.find((c) => c.companionMeta)!;
    dinoUnit.hp = Math.max(1, dinoUnit.hp - 2);
    for (const m of wonMimicCombat.combatants) {
      if (m.team === "monsters") {
        m.hp = -10;
        m.conditions = ["dead"];
      }
    }
    wonMimicCombat.status = "party_won";

    const won = updateActiveCombat(revealed, wonMimicCombat, T3);
    expect(isWonPostCombatSecondaryEncounter(won)).toBe(true);
    expect(won.postCombat?.active).toBe(true);
    expect(won.postCombat?.lootedInteractableIds).toContain(CH05_STRONGBOX_INTERACTABLE_ID);
    expect(won.journeyResources?.settledKeys).toContain(CH05_STRONGBOX_MIMIC_REWARD_KEY);

    // Recompensa exata 1×: +75 PO e +1 potion-cure-light-wounds; sem repetir XP/loot do Capitão
    expect(won.party.map((h) => h.xp)).toEqual(xpBefore);
    expect(journeyProgress(won)!.rewards[CH05_CAPTAIN_ENCOUNTER_ID]).toEqual(captainRewardBefore);
    expect(won.party[0]!.goldCp).toBe(goldBefore + 7500);
    expect(
      (won.party[0]!.bag ?? []).filter((i) => i === "potion-cure-light-wounds").length,
    ).toBe(potionsBefore + 1);

    // Recursos, PV, Dino, relógio (+12s por 2 rodadas) e posição de vitória preservados
    expect(won.partyVitals![heroId]!.currentHp).toBe(heroUnit.hp);
    expect(won.companions![0]!.vitals.currentHp).toBe(dinoUnit.hp);
    expect(won.journeyClock!.elapsedSeconds).toBe(elapsedBefore + 12);
    expect(won.activeCombat!.combatants.find((c) => c.id === heroId)!.position).toEqual({
      x: 13,
      y: 6,
    });
    expect(won.postCombat?.entries.at(-1)?.text).toMatch(/verdadeiro tesouro.*75 po/i);

    // Duplicata de updateActiveCombat, re-clique no cofre e reload jamais duplicam recompensa
    expect(updateActiveCombat(won, won.activeCombat!, T4)).toBe(won);
    expect(interactInPostCombat(won, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T4)).toBe(won);
    const reloaded = parseCampaignSave(JSON.stringify(won), won.party).save;
    expect(isWonPostCombatSecondaryEncounter(reloaded)).toBe(true);
    expect(reloaded.postCombat?.active).toBe(true);
    expect(reloaded.party[0]!.goldCp).toBe(goldBefore + 7500);
    expect(reloaded.journeyClock!.elapsedSeconds).toBe(elapsedBefore + 12);

    // Avançar estágio após vitória segue normalmente para bridge-ending e conclui Cap. 5
    const ending = advanceJourneyEncounter(reloaded, T4);
    expect(journeyStage(ending)?.id).toBe("bridge-ending");
    const completed = finishChapterScreen(ending, T4);
    expect(completed.completedChapterIds).toContain(CH5);
  });

  test("defeat grants zero reward, persists across reload without reviving Captain or untouched chest, and retries exclusively from pre-Mimic checkpoint", () => {
    let save = createCaptainPostCombatSave({ heroDamage: 7, spendClericSlot: true });
    const heroId = save.party[0]!.id;
    save = moveHeroInPostCombat(save, heroId, { x: 13, y: 5 }, Date.parse(T1), T1);
    const goldBefore = save.party[0]!.goldCp ?? 0;
    const hpBeforeMimic = save.partyVitals![heroId]!.currentHp;
    const clockBeforeMimic = structuredClone(save.journeyClock);
    const captainRewardBefore = structuredClone(journeyProgress(save)!.rewards[CH05_CAPTAIN_ENCOUNTER_ID]);

    const revealed = interactInPostCombat(save, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2);
    const defeated = loseCombat(revealed, T3);

    expect(isDefeatedPostCombatSecondaryEncounter(defeated)).toBe(true);
    expect(defeated.postCombat?.active).toBe(false);
    expect(defeated.postCombat?.lootedInteractableIds).not.toContain(CH05_STRONGBOX_INTERACTABLE_ID);
    expect(defeated.party[0]!.goldCp ?? 0).toBe(goldBefore);
    expect(advanceJourneyEncounter(defeated, T3)).toBe(defeated);
    expect(canPreparePartyOutOfCombat(defeated)).toBe(false);
    expect(getDynamicCampEligibility(defeated).allowed).toBe(false);

    // Reload + overview/resume NÃO revive Capitão nem volta ao cofre intocado
    const reloadedDefeat = parseCampaignSave(JSON.stringify(defeated), defeated.party).save;
    expect(isDefeatedPostCombatSecondaryEncounter(reloadedDefeat)).toBe(true);
    expect(reloadedDefeat.activeCombat?.status).toBe("party_lost");
    expect(reloadedDefeat.activeCombat?.combatants.some((c) => c.id === CH05_STRONGBOX_MIMIC_ENEMY_ID)).toBe(true);
    expect(reloadedDefeat.activeCombat?.combatants.some((c) => c.miniId === "capitao-orc")).toBe(false);

    const resumedDefeat = resumeCampaignProgress(
      returnToCampaignOverview(reloadedDefeat, T3),
      T3,
    );
    expect(isDefeatedPostCombatSecondaryEncounter(resumedDefeat)).toBe(true);

    // Retry exclusivo do Mímico restaura checkpoint pré-Mímico com nova tentativa e iniciativa interativa
    const retried = retryJourneyEncounter(resumedDefeat, T4, {
      enabled: true,
      defaultTimeoutMs: 10_000,
      nowMs: Date.parse(T4),
    });
    expect(isActivePostCombatSecondaryEncounter(retried)).toBe(true);
    expect(retried.postCombat?.secondaryEncounter?.attempt).toBe(2);
    expect(retried.activeCombat!.seed).not.toBe(revealed.activeCombat!.seed);
    expect(isInitiativePending(retried.activeCombat!)).toBe(true);
    expect(retried.partyVitals![heroId]!.currentHp).toBe(hpBeforeMimic);
    expect(retried.journeyClock).toEqual(clockBeforeMimic);
    expect(journeyProgress(retried)!.rewards[CH05_CAPTAIN_ENCOUNTER_ID]).toEqual(captainRewardBefore);
    expect(retried.activeCombat!.combatants.find((c) => c.id === heroId)!.position).toEqual({
      x: 13,
      y: 5,
    });
    // Também funciona via alias restartChapterFromCheckpoint
    const retried2 = restartChapterFromCheckpoint(reloadedDefeat, T4);
    expect(isActivePostCombatSecondaryEncounter(retried2)).toBe(true);
  });

  test("legacy saves: already-looted strongbox is terminal without Mimic or revoking loot; advanced chapters untouched", () => {
    const base = createCaptainPostCombatSave();
    const heroId = base.party[0]!.id;
    const near = moveHeroInPostCombat(base, heroId, { x: 13, y: 5 }, Date.parse(T1), T1);

    // Save legado em que o jogador já havia saqueado o cofre antes do Mímico existir
    const legacyLooted: CampaignSaveV1 = {
      ...near,
      party: near.party.map((h, i) =>
        i === 0
          ? { ...h, goldCp: (h.goldCp ?? 0) + 7500, bag: [...(h.bag ?? []), "potion-cure-light-wounds"] }
          : h,
      ),
      postCombat: {
        ...near.postCombat!,
        lootedInteractableIds: [...near.postCombat!.lootedInteractableIds, CH05_STRONGBOX_INTERACTABLE_ID],
      },
    };
    const restoredLegacy = parseCampaignSave(JSON.stringify(legacyLooted), legacyLooted.party).save;
    const goldSnapshot = restoredLegacy.party[0]!.goldCp;
    const bagSnapshot = [...(restoredLegacy.party[0]!.bag ?? [])];
    const afterClick = interactInPostCombat(restoredLegacy, heroId, CH05_STRONGBOX_INTERACTABLE_ID, T2);
    expect(afterClick).toBe(restoredLegacy);
    expect(afterClick.postCombat?.secondaryEncounter).toBeUndefined();
    expect(afterClick.party[0]!.goldCp).toBe(goldSnapshot);
    expect(afterClick.party[0]!.bag).toEqual(bagSnapshot);

    // Save que já avançou para bridge-ending permanece intacto
    const advanced = parseCampaignSave(
      JSON.stringify(advanceJourneyEncounter(base, T2)),
      base.party,
    ).save;
    expect(journeyStage(advanced)?.id).toBe("bridge-ending");
    expect(advanced.postCombat).toBeUndefined();
  });

  test("Co-op rules: restore/projection anti-spoiler, ACL, zero duplicate Captain settlements, and full reveal -> defeat -> retry -> win roundtrip", () => {
    let save = createCaptainPostCombatSave({ coopOwners: true });
    const members = (s: CampaignSaveV1) =>
      s.party.map((h) => ({ userId: h.ownerId!, classId: h.classId, hero: h }));
    const roundtrip = (s: CampaignSaveV1, rev: number) =>
      restore(JSON.parse(JSON.stringify(snapshot(s))), rev, members(s));

    // Move user-1 adjacente ao cofre via transição Co-op
    save = roundtrip(
      transition(save, "user-1", true, { type: "explore-move", destination: { x: 13, y: 5 } }, T1),
      save.revision + 1,
    );

    // Projeção antes de abrir: sem spoiler
    const preP2 = projectCoopStateForPlayer(save, "user-2");
    expect(preP2.progress.postCombat?.secondaryEncounter).toBeUndefined();
    expect(JSON.stringify(preP2.progress)).not.toMatch(/m[ií]mic|retrySnapshot|strongbox-mimic/i);

    // User-1 abre o cofre -> revela Mímico com iniciativa interativa
    let freshHookCalls=0;
    const prepareFreshStoryCombat=(_before:CampaignSaveV1,after:CampaignSaveV1)=>{
      freshHookCalls++;expect(after.activeCombat?.interactiveRolls?.phase).toBe("initiative");return after;
    };
    const revealed = roundtrip(
      transition(
        save,
        "user-1",
        true,
        { type: "explore-interact", targetId: CH05_STRONGBOX_INTERACTABLE_ID },
        T2,
        { interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: Date.parse(T2) },prepareFreshStoryCombat },
      ),
      save.revision + 2,
    );
    expect(isActivePostCombatSecondaryEncounter(revealed)).toBe(true);
    expect(freshHookCalls).toBe(1);
    expect(settlements(save, revealed)).toEqual([]);

    // Projeção pós-revelação: omite retrySnapshot e zera seeds
    const postP2 = projectCoopStateForPlayer(revealed, "user-2");
    expect(postP2.progress.postCombat?.secondaryEncounter?.status).toBe("active");
    expect(postP2.progress.postCombat?.secondaryEncounter?.retrySnapshot).toBeUndefined();
    expect(postP2.progress.postCombat?.secondaryEncounter?.seed).toBe(0);
    expect(postP2.progress.postCombat?.secondaryEncounter?.parentCombatSeed).toBe(0);
    expect(JSON.stringify(postP2.progress.postCombat)).not.toContain("retrySnapshot");

    // Segundo jogador tentando abrir o cofre enquanto Mímico ativo -> conflito 409
    expect(() =>
      transition(
        revealed,
        "user-2",
        false,
        { type: "explore-interact", targetId: CH05_STRONGBOX_INTERACTABLE_ID },
        T2,
      ),
    ).toThrow("conflict");

    // Host não pode avançar estágio durante combate do Mímico
    expect(() =>
      transition(revealed, "user-1", true, { type: "advance" }, T2),
    ).toThrow();

    // Derrota + ACL (não-host não pode retry) + restore + retry pelo host
    const defeated = roundtrip(loseCombat(revealed, T3), revealed.revision + 1);
    expect(isDefeatedPostCombatSecondaryEncounter(defeated)).toBe(true);
    expect(() =>
      transition(defeated, "user-2", false, { type: "retry" }, T3),
    ).toThrow("denied");
    const retried = roundtrip(
      transition(defeated, "user-1", true, { type: "retry" }, T3, {
        interactiveRolls: { enabled: true, defaultTimeoutMs: 10_000, nowMs: Date.parse(T3) },prepareFreshStoryCombat,
      }),
      defeated.revision + 1,
    );
    expect(retried.postCombat?.secondaryEncounter?.attempt).toBe(2);
    expect(freshHookCalls).toBe(2);

    // Vitória sobre o Mímico: settlements() === [] (não duplica campaign_reward do Capitão!) e concede 75 PO + 1 poção ao iniciador
    const goldBefore = retried.party[0]!.goldCp ?? 0;
    const won = roundtrip(winCombat(retried, T4), retried.revision + 1);
    expect(settlements(retried, won)).toEqual([]);
    expect(won.party[0]!.goldCp).toBe(goldBefore + 7500);
    expect(won.postCombat?.active).toBe(true);
    expect(won.postCombat?.lootedInteractableIds).toContain(CH05_STRONGBOX_INTERACTABLE_ID);

    // Projeção após vitória mantém allowlist limpa
    const postWinP2 = projectPostCombatForViewer(won.postCombat!);
    expect(postWinP2.secondaryEncounter?.status).toBe("won");
    expect(postWinP2.secondaryEncounter?.retrySnapshot).toBeUndefined();
    expect(postWinP2.secondaryEncounter?.seed).toBe(0);

    // Host avança estágio normalmente após vitória
    const advanced = roundtrip(
      transition(won, "user-1", true, { type: "advance" }, T4),
      won.revision + 1,
    );
    expect(journeyStage(advanced)?.id).toBe("bridge-ending");
  });
});
