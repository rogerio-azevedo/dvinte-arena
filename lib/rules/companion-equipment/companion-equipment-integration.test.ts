import { describe, expect, test } from "vitest";
import { createStoryCompanionSnapshot, parseStoryCompanions } from "@/lib/campaign/companions";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyReflexDamageWithEvasion, canUseEvasion } from "@/lib/rules/checks";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { ArenaMap, CharacterBuild, Combatant } from "@/lib/rules/types";
import {
  buildSandboxCompanionSnapshot,
  companionContainsSandboxArtifacts,
  sanitizeCompanionForArena,
} from "@/lib/server/arena-sandbox/snapshot";
import { executeCompanionEquipmentOperationPure } from "@/lib/server/companions/equipment";
import {
  SANDBOX_COMPANION_ITEM_PREFIX,
  applyCompanionBardingPurchase,
  buildCompanionEquipmentSheetInput,
  type CompanionEquipmentState,
} from "./index";

function openMap(width = 12, height = 10): ArenaMap {
  return { width, height, walls: [] };
}

function makeSummitBuild(overrides?: Partial<CharacterBuild>): CharacterBuild {
  return {
    id: "hero-summit-d-int",
    name: "Summit Sintético",
    ownerId: "user-d-1",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
    goldCp: 500_000, // 5.000 PO
    shopRevision: 1,
    ...overrides,
  };
}

function makeDinoRecord(overrides?: Partial<AnimalCompanionRecord>): AnimalCompanionRecord {
  const now = "2026-12-27T21:30:00.000Z";
  return {
    id: "comp-dino-d-int",
    ownerContext: "character",
    ownerEntityId: "hero-summit-d-int",
    ownerUserId: "user-d-1",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
    bonusTricks: ["guard", "track"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 4, spot: 5 },
    bardingArmorId: null,
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: now,
    },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function buyAndEquipBarding(
  owner: CharacterBuild,
  dino: AnimalCompanionRecord,
  request: { baseArmorId: string; masterwork?: boolean; materialId?: string },
): { owner: CharacterBuild; dino: AnimalCompanionRecord; equipment: CompanionEquipmentState } {
  const sheet = computeAnimalCompanionSheet(owner, dino);
  const sheetInput = buildCompanionEquipmentSheetInput(sheet, dino);
  const res = applyCompanionBardingPurchase({
    companion: dino,
    sheetInput,
    bardingRequest: request,
    ownerCopper: owner.goldCp ?? 0,
    newInstanceId: `comp_item_${request.baseArmorId}_${request.materialId ?? "std"}`,
    ledgerEntryId: `led_${request.baseArmorId}`,
    nowIso: "2026-12-27T21:35:00.000Z",
    autoEquip: true,
  });
  if (!res.ok) throw new Error(res.blocker.messagePt);
  return {
    owner: { ...owner, goldCp: res.ownerCopperAfter },
    dino: { ...dino, equipment: res.state },
    equipment: res.state,
  };
}

function makeTargetEnemy(position = { x: 5, y: 4 }): Combatant {
  const enemy = makeCombatant({
    id: "enemy-d-1",
    name: "Orc Alvo",
    team: "monsters",
    kind: "monster",
    miniId: "orc",
    position,
    hp: 200,
    bab: 3,
    abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
    attacks: [
      {
        id: "falchion",
        name: "Falchion",
        kind: "melee",
        damage: "2d4",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  enemy.initiativeBonus = -30;
  return enemy;
}

describe("Fatia D — Motor (computeAnimalCompanionSheet + combatantFromAnimalCompanion + engine) e Isolamento de Hosts", () => {
  test("1. Fleshraker com Camisão de Malha comum sem proficiência aplica CA 26, DES máx +4, −2 na Iniciativa e −2 nos ataques naturais no motor", () => {
    const summit = makeSummitBuild();
    const { dino } = buyAndEquipBarding(summit, makeDinoRecord(), { baseArmorId: "chain-shirt" });

    const sheet = computeAnimalCompanionSheet(summit, dino);
    expect(sheet.ac).toBe(26);
    expect(sheet.touchAc).toBe(14);
    expect(sheet.flatFootedAc).toBe(22);
    expect(sheet.speed).toBe(50);
    expect(sheet.bardingArmorBonus).toBe(4);
    expect(sheet.bardingMaxDex).toBe(4);
    expect(sheet.bardingArmorCheckPenalty).toBe(-2);
    expect(sheet.bardingAttackPenalty).toBe(-2);
    expect(sheet.bardingInitiativePenalty).toBe(-2);
    expect(sheet.bardingEffectiveCategory).toBe("light");
    expect(sheet.evasionActive).toBe(true);

    const summitUnit = combatantFromBuild(summit, { x: 3, y: 4 });
    summitUnit.initiativeBonus = -10;
    const dinoUnit = combatantFromAnimalCompanion(sheet, dino, summitUnit, { x: 4, y: 4 });

    // Iniciativa: DES (+5) + Iniciativa Aprimorada (+4) + penalidade barda sem proficiência (−2) = +7
    expect(dinoUnit.initiativeBonus).toBe(7);
    expect(dinoUnit.armorBonus).toBe(4);
    expect(dinoUnit.maxDex).toBe(4);
    expect(dinoUnit.armorCategory).toBe("light");
    expect(dinoUnit.nonproficientArmorAttackPenalty).toBe(-2);
    expect(canUseEvasion(dinoUnit)).toBe(true);

    // Executa ataque real no motor de combate e verifica o modificador "barda sem proficiência" (−2) no log
    const enemy = makeTargetEnemy({ x: 5, y: 4 });
    const state = startCombat({
      seed: 42,
      party: [summitUnit, dinoUnit],
      monsters: [enemy],
      map: openMap(),
    });
    const afterAttack = applyAction(state, {
      type: "attack",
      actorId: dinoUnit.id,
      targetId: enemy.id,
      attackId: "claw-left",
    });

    const attackLog = afterAttack.log.find(
      (entry) =>
        entry.actorId === dinoUnit.id &&
        entry.modifiers?.some((m) => m.label === "barda sem proficiência"),
    );
    expect(attackLog).toBeDefined();
    expect(
      attackLog?.modifiers?.find((m) => m.label === "barda sem proficiência")?.value,
    ).toBe(-2);
  });

  test("2. Fleshraker com Mithral Chain Shirt (ACP 0) mantém ataque/Iniciativa sem penalidade, CA 27, velocidade 50 e Evasão; Peitoral comum desativa Evasão e reduz deslocamento 50→35", () => {
    const summit = makeSummitBuild();
    const summitUnit = combatantFromBuild(summit, { x: 3, y: 4 });

    // Mithral Chain Shirt: CA 27, toque 15, surpresa 22, 0 penalidade, Evasão ativa
    const { dino: mithralDino } = buyAndEquipBarding(summit, makeDinoRecord(), {
      baseArmorId: "chain-shirt",
      materialId: "mithral",
    });
    const mithralSheet = computeAnimalCompanionSheet(summit, mithralDino);
    expect(mithralSheet.ac).toBe(27);
    expect(mithralSheet.touchAc).toBe(15);
    expect(mithralSheet.flatFootedAc).toBe(22);
    expect(mithralSheet.speed).toBe(50);
    expect(mithralSheet.bardingAttackPenalty).toBe(0);
    expect(mithralSheet.bardingInitiativePenalty).toBe(0);

    const mithralUnit = combatantFromAnimalCompanion(mithralSheet, mithralDino, summitUnit, { x: 4, y: 4 });
    expect(mithralUnit.initiativeBonus).toBe(9); // +5 DES + 4 Iniciativa Aprimorada
    expect(mithralUnit.nonproficientArmorAttackPenalty).toBeUndefined();
    expect(applyReflexDamageWithEvasion(30, true, mithralUnit)).toEqual({
      damage: 0,
      evasionApplied: "evasion",
    });

    // Peitoral de aço comum (armadura média): deslocamento 50→35 pés, Evasão DESATIVADA no motor (`canUseEvasion === false`)
    const { dino: bpDino } = buyAndEquipBarding(summit, makeDinoRecord(), {
      baseArmorId: "breastplate",
    });
    const bpSheet = computeAnimalCompanionSheet(summit, bpDino);
    expect(bpSheet.speed).toBe(35);
    expect(bpSheet.bardingEffectiveCategory).toBe("medium");
    expect(bpSheet.evasionActive).toBe(false);
    expect(bpSheet.bardingAttackPenalty).toBe(-4);

    const bpUnit = combatantFromAnimalCompanion(bpSheet, bpDino, summitUnit, { x: 4, y: 4 });
    expect(bpUnit.speed).toBe(35);
    expect(bpUnit.armorCategory).toBe("medium");
    expect(canUseEvasion(bpUnit)).toBe(false);
    expect(applyReflexDamageWithEvasion(30, true, bpUnit)).toEqual({ damage: 15 });
  });

  test("3. Forma Selvagem do dono não altera barda/CA do Dino e barda do Dino não altera CA do dono", () => {
    const summit = makeSummitBuild();
    const { dino } = buyAndEquipBarding(summit, makeDinoRecord(), {
      baseArmorId: "chain-shirt",
      materialId: "mithral",
    });
    const dinoSheet = computeAnimalCompanionSheet(summit, dino);
    const summitUnit = combatantFromBuild(summit, { x: 3, y: 4 });
    summitUnit.initiativeBonus = 60;
    const dinoUnit = combatantFromAnimalCompanion(dinoSheet, dino, summitUnit, { x: 4, y: 4 });
    const enemy = makeTargetEnemy({ x: 6, y: 4 });

    let state = startCombat({
      seed: 101,
      party: [summitUnit, dinoUnit],
      monsters: [enemy],
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: summitUnit.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    const activeSummit = state.combatants.find((c) => c.id === summitUnit.id)!;
    const activeDino = state.combatants.find((c) => c.id === dinoUnit.id)!;
    // Summit sem Wild fundiu sua armadura de couro (armorBonus 0); Dino preserva intacta sua barda (+4)
    expect(activeSummit.armorBonus).toBe(0);
    expect(activeDino.armorBonus).toBe(4);
    expect(activeDino.naturalArmor).toBe(8);
  });

  test("4. Arena Local / Sandbox remapeia instanceIds da barda sem vazar nem mutar o registro global; História preserva snapshot isolado", () => {
    const summit = makeSummitBuild();
    const { dino } = buyAndEquipBarding(summit, makeDinoRecord(), {
      baseArmorId: "chain-shirt",
      materialId: "mithral",
    });

    // Arena Sandbox: remapeia instanceId para sbx_comp_item_* e preserva CA 27
    const sandboxSnap = buildSandboxCompanionSnapshot({
      sourceCompanion: dino,
      sandboxOwnerId: "sbx_hero_summit_1",
      ownerId: summit.ownerId!,
      ownerBuild: summit,
    });
    const sandboxArmorId = sandboxSnap.companion.equipment?.equippedSlots.armor;
    expect(sandboxArmorId?.startsWith(SANDBOX_COMPANION_ITEM_PREFIX)).toBe(true);
    expect(companionContainsSandboxArtifacts(sandboxSnap.companion)).toBe(true);
    expect(companionContainsSandboxArtifacts(dino)).toBe(false);
    expect(computeAnimalCompanionSheet(summit, sandboxSnap.companion).ac).toBe(27);

    // Mutar clone sandbox nunca altera o companheiro global
    sandboxSnap.companion.equipment!.instances.length = 0;
    expect(dino.equipment?.instances).toHaveLength(1);

    // Arena persistente (sanitizeCompanionForArena) preserva cópia limpa sem vínculo por referência
    const arenaClean = sanitizeCompanionForArena(dino, summit.id, summit.ownerId!, summit);
    expect(computeAnimalCompanionSheet(summit, arenaClean).ac).toBe(27);

    // Modo História: cria snapshot isolado preservando barda e passa em parseStoryCompanions strict
    const storyHero: CharacterBuild = { ...summit, id: "valdoria-copy-hero-summit-d-int" };
    const storySnap = createStoryCompanionSnapshot({
      sourceCompanion: dino,
      ownerHero: storyHero,
      ownerUserId: summit.ownerId!,
      timestamp: "2026-12-27T21:40:00.000Z",
    });
    expect(storySnap).not.toBeNull();
    expect(computeAnimalCompanionSheet(storyHero, storySnap!).ac).toBe(27);
    const parsedStrict = parseStoryCompanions([storySnap!], [storyHero], {
      strict: true,
      requireOwnerUserMatch: true,
    });
    expect(parsedStrict).toHaveLength(1);
    expect(parsedStrict![0]!.equipment?.equippedSlots.armor).toBe(
      storySnap!.equipment?.equippedSlots.armor,
    );

    // Morte do companheiro bloqueia qualquer operação econômica e não ressuscita por tentativa de troca
    const deadDino = recordAnimalCompanionDeath(dino, "2026-12-27T21:45:00.000Z");
    const tryEquipDead = executeCompanionEquipmentOperationPure({
      actor: { userId: summit.ownerId!, role: "player" },
      ownerBuild: summit,
      ownerRevision: summit.shopRevision ?? 0,
      companion: deadDino,
      command: { action: "unequip" },
      host: "global-sheet",
    });
    expect(tryEquipDead.ok).toBe(false);
    if (!tryEquipDead.ok) expect(tryEquipDead.code).toBe("COMPANION_DEAD");
    expect(deadDino.status).toBe("dead");
  });
});
