import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { figureLoadoutKey } from "@/lib/minis/board-scene";
import { miniSpec } from "@/lib/minis/manifest";
import {
  buildSandboxCompanionSnapshot,
  buildSandboxSnapshot,
  companionContainsSandboxArtifacts,
  computeHeroSourceRevision,
} from "@/lib/server/arena-sandbox/snapshot";
import {
  isAnimalCompanionsAllowedForUser,
  isAnimalCompanionsEnabled,
} from "@/lib/server/companions/flag";
import { applyAction, getLegalActions, startCombat } from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import {
  applySharedSpellEffectToCompanion,
  authorizeCompanionMutation,
  canCastPersonalSpellOnCompanionAsTouch,
  canShareSpellWithCompanion,
  canStartNewCompanionBond,
  chooseCompanionAction,
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  computeEffectiveDruidCompanionLevel,
  dedupeCombatantsByCompanion,
  dismissAnimalCompanion,
  evaluateCompanionCommand,
  extractCompanionVitals,
  listEligibleAnimalCompanionSpecies,
  recordAnimalCompanionDeath,
  type AnimalCompanionRecord,
} from "./companions";
import type { ArenaMap, CharacterBuild, Combatant } from "./types";
import { isWarshaperTransformed } from "./warshaper";

function openMap(width = 12, height = 10): ArenaMap {
  return { width, height, walls: [] };
}

function makeSummitBuild(opts?: {
  druidLevel?: number;
  warshaperLevel?: number;
  withNaturalBond?: boolean;
}): CharacterBuild {
  const druidLevel = opts?.druidLevel ?? 8;
  const warshaperLevel = opts?.warshaperLevel ?? 5;
  return {
    id: "hero-summit-synthetic",
    name: "Summit Sintético",
    ownerId: "player-jardel-synthetic",
    raceId: "human",
    classId: "druid",
    level: druidLevel + warshaperLevel,
    classes: [
      { classId: "druid", level: druidLevel },
      ...(warshaperLevel > 0 ? [{ classId: "warshaper", level: warshaperLevel }] : []),
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: opts?.withNaturalBond ? ["natural-bond"] : [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
  };
}

function makeDinoSauroRecord(overrides?: Partial<AnimalCompanionRecord>): AnimalCompanionRecord {
  const now = "2026-12-25T00:00:00.000Z";
  return {
    id: "comp-dino-sauro-synthetic",
    ownerContext: "gm_hero",
    ownerEntityId: "hero-summit-synthetic",
    ownerUserId: "player-jardel-synthetic",
    campaignId: "camp-synthetic-1",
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
    notes: "Nota privada do Mestre: revisar rolagem histórica de PV e barding.",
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

function makeDummyEnemy(position = { x: 6, y: 4 }): Combatant {
  const c = makeCombatant({
    id: "enemy-1",
    name: "Orc de Teste",
    team: "monsters",
    kind: "monster",
    miniId: "orc",
    position,
    hp: 150,
    bab: 4,
    abilities: { str: 14, dex: 10, con: 12, int: 8, wis: 10, cha: 8 },
    attacks: [
      {
        id: "falchion",
        name: "Falchion",
        kind: "melee",
        damage: "2d4",
        damageType: "slashing",
        critRange: 18,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 2,
      },
    ],
  });
  c.saves = { fort: -5, ref: 0, will: 0 };
  c.initiativeBonus = -20;
  return c;
}

describe("Companheiros Animais D&D 3.5 — Regras, Progressão (8-3) e Dino Sauro", () => {
  test("1. Progressão oficial Fleshraker (Druida 8 / Metamorfo 5 -> nível efetivo 8−3 = 5) confere exatamente com Dino Sauro (6 DV, FOR 18, DES 20, AN +8)", () => {
    const summit = makeSummitBuild({ druidLevel: 8, warshaperLevel: 5 });
    const record = makeDinoSauroRecord();
    const sheet = computeAnimalCompanionSheet(summit, record);

    // Metamorfo de Guerra NUNCA progride companheiro animal -> baseDruid = 8, ajuste -3, efetivo = 5
    expect(sheet.levelSummary.druidLevel).toBe(8);
    expect(sheet.levelSummary.speciesAdjustment).toBe(-3);
    expect(sheet.levelSummary.naturalBondBonus).toBe(0);
    expect(sheet.levelSummary.effectiveDruidLevel).toBe(5);

    // Exatamente os atributos e armadura natural confirmados no legado Dino Sauro #29!
    expect(sheet.baseHd).toBe(4);
    expect(sheet.bonusHd).toBe(2);
    expect(sheet.totalHd).toBe(6);
    expect(sheet.abilities).toEqual({ str: 18, dex: 20, con: 15, int: 2, wis: 14, cha: 12 });
    expect(sheet.naturalArmor).toBe(8);

    // BBA, salvamentos, talentos e perícias calculados estritamente por 6 DV Animais (nunca nível 10/Druida 6)
    expect(sheet.bab).toBe(4); // floor(6 * 3/4)
    expect(sheet.saves).toEqual({ fort: 7, ref: 10, will: 4 }); // base 5/5/2 + CON+2/DES+5/SAB+2
    expect(sheet.maxFeats).toBe(3); // 1 + floor(6/3)
    expect(sheet.skillPointsBudget).toBe(9); // max(1, 2-4) * (6+3)
    expect(sheet.maxBaseTricks).toBe(6); // INT 2 * 3
    expect(sheet.maxBonusTricks).toBe(2); // nível efetivo 3-5
    expect(sheet.specialAbilities).toEqual(["link", "share-spells", "evasion"]);

    // Veneno escalado por 6 DV (CD = 10 + 3 + 2 = 15) SOMENTE nas garras e na cauda (não na mordida)
    const poison = sheet.abilitiesSpec.find((s) => s.id === "fleshraker-poison");
    expect(poison?.effect.kind).toBe("poison");
    if (poison?.effect.kind === "poison") {
      expect(poison.effect.saveDc).toBe(15);
      expect(poison.attackIds).toEqual(["claw-left", "claw-right", "tail"]);
    }

    // Não importa PV 67 nem dano sônico como progressão oficial
    expect(sheet.canonicalMaxHp).toBe(39); // 26 + 2 * (4.5 + 2)
    expect(sheet.maxHp).toBe(39);
    expect(sheet.attacks.some((a) => a.damageType === "sonic")).toBe(false);
  });

  test("2. Elegibilidade, avanço de nível e Natural Bond opcional funcionam segundo SRD 3.5", () => {
    // Druida 3 não pode escolher Fleshraker (exige Druida 4+)
    const druid3 = makeSummitBuild({ druidLevel: 3, warshaperLevel: 0 });
    expect(computeEffectiveDruidCompanionLevel(druid3, "fleshraker").eligible).toBe(false);
    expect(listEligibleAnimalCompanionSpecies(druid3).some((s) => s.id === "fleshraker")).toBe(false);
    expect(listEligibleAnimalCompanionSpecies(druid3).some((s) => s.id === "wolf")).toBe(true);

    // Druida 4: efetivo 4−3 = 1 (tier 1–2: sem DV bônus)
    const druid4 = makeSummitBuild({ druidLevel: 4, warshaperLevel: 0 });
    const sheet4 = computeAnimalCompanionSheet(druid4, makeDinoSauroRecord());
    expect(sheet4.levelSummary.effectiveDruidLevel).toBe(1);
    expect(sheet4.totalHd).toBe(4);
    expect(sheet4.abilities.str).toBe(17);
    expect(sheet4.naturalArmor).toBe(6);

    // Subir para Druida 9: efetivo 9−3 = 6 (tier 6–8: +4 DV total 8, +4 AN total 10, +2 FOR/DES, Devoção)
    const druid9 = makeSummitBuild({ druidLevel: 9, warshaperLevel: 4 });
    const sheet9 = computeAnimalCompanionSheet(druid9, makeDinoSauroRecord());
    expect(sheet9.levelSummary.effectiveDruidLevel).toBe(6);
    expect(sheet9.totalHd).toBe(8);
    expect(sheet9.abilities.str).toBe(19);
    expect(sheet9.abilities.dex).toBe(21);
    expect(sheet9.naturalArmor).toBe(10);
    expect(sheet9.devotionEnchantmentSaveBonus).toBe(4);
    expect(sheet9.specialAbilities).toContain("devotion");

    // Talento opcional Natural Bond (+3, limitado ao nível total do personagem)
    const summitWithBond = makeSummitBuild({ druidLevel: 8, warshaperLevel: 5, withNaturalBond: true });
    const effBond = computeEffectiveDruidCompanionLevel(summitWithBond, "fleshraker");
    expect(effBond.naturalBondBonus).toBe(3);
    expect(effBond.effectiveDruidLevel).toBe(8);
  });

  test("3. Dois Fleshrakers simultâneos e distinguíveis em combate: Summit transformado (fleshraker 0,88) + Dino Sauro (fleshraker-dino 0,83), venenos independentes e reversão intacta", () => {
    const summitBuild = makeSummitBuild();
    const dinoRecord = makeDinoSauroRecord();
    const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);

    const summit = combatantFromBuild(summitBuild, { x: 3, y: 4 });
    summit.initiativeBonus = 60;
    summit.bab = 20;
    summit.handleAnimal = 8;

    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, summit, { x: 4, y: 4 });
    dino.initiativeBonus = 20;
    dino.bab = 20;

    const enemy = makeDummyEnemy({ x: 5, y: 4 });
    let state = startCombat({
      seed: 707,
      party: [summit, dino],
      monsters: [enemy],
      map: openMap(),
    });

    // Summit se transforma em Fleshraker -> dois Fleshrakers simultâneos com modelos 3D distintos do Codex!
    state = applyAction(state, {
      type: "transform",
      actorId: summit.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    const summitActive = state.combatants.find((c) => c.id === summit.id)!;
    const dinoActive = state.combatants.find((c) => c.id === dino.id)!;

    expect(summitActive.miniId).toBe("fleshraker");
    expect(dinoActive.miniId).toBe("fleshraker-dino");
    expect(miniSpec("fleshraker")!.height * miniSpec("fleshraker")!.scale).toBeCloseTo(0.88, 3);
    expect(miniSpec("fleshraker-dino")!.height * miniSpec("fleshraker-dino")!.scale).toBeCloseTo(0.83, 3);
    expect(figureLoadoutKey(summitActive)).not.toBe(figureLoadoutKey(dinoActive));

    // Metamorfo aplica bônus apenas no Summit; Dino mantém ficha própria!
    expect(isWarshaperTransformed(summitActive, 1)).toBe(true);
    expect(isWarshaperTransformed(dinoActive, 1)).toBe(false);
    expect(summitActive.abilities.str).toBe(21); // 17 + 4 Corpo Mórfico
    expect(dinoActive.abilities.str).toBe(18);
    expect(dinoActive.naturalArmor).toBe(8);

    // Summit comanda Dino a atacar (truque conhecido -> ação livre + Elo +4)
    state = applyAction(state, {
      type: "command-companion",
      actorId: summit.id,
      targetId: dino.id,
      trickId: "attack",
    });
    expect(state.combatants.find((c) => c.id === dino.id)!.activeCompanionCommand?.trickId).toBe("attack");

    // Passa o turno para Dino Sauro: IA conservadora obedece "attack" e aplica veneno próprio (CD 15)!
    state = applyAction(state, { type: "end-turn", actorId: summit.id });
    const dinoChoice = chooseCompanionAction(state, state.combatants.find((c) => c.id === dino.id)!);
    expect(dinoChoice.type).toBe("attack");
    state = applyAction(state, dinoChoice);
    expect(state.log.some((e) => e.actorId === dino.id && e.sourceAbilityId === "fleshraker-poison")).toBe(true);

    // Dino sofre dano independente; Summit reverte à forma natural -> Dino permanece intacto!
    state.combatants.find((c) => c.id === dino.id)!.hp -= 14;
    state = applyAction(state, { type: "end-turn", actorId: dino.id });
    state = applyAction(state, { type: "end-turn", actorId: enemy.id });
    state = applyAction(state, { type: "revert-form", actorId: summit.id });

    const summitReverted = state.combatants.find((c) => c.id === summit.id)!;
    const dinoAfterRevert = state.combatants.find((c) => c.id === dino.id)!;
    expect(summitReverted.activeTransformation).toBeUndefined();
    expect(dinoAfterRevert.miniId).toBe("fleshraker-dino");
    expect(dinoAfterRevert.hp).toBe(25);
    expect(dinoAfterRevert.maxHp).toBe(39);
  });

  test("4. Elo (Link), Compartilhar Magias (5 pés + toque pessoal), IA conservadora e expiração ao se afastar", () => {
    const summitBuild = makeSummitBuild();
    const dinoRecord = makeDinoSauroRecord({
      knownTricks: ["heel", "stay"],
      bonusTricks: ["defend"],
    });
    const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const summit = combatantFromBuild(summitBuild, { x: 2, y: 4 });
    summit.initiativeBonus = 60;
    summit.handleAnimal = 5;
    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, summit, { x: 3, y: 4 }); // 5 pés
    dino.initiativeBonus = 20;

    // Truque conhecido com Elo: ação livre, CD 10 (+2 se ferido), Elo +4
    const freeEval = evaluateCompanionCommand({
      owner: summit,
      companion: dino,
      trickId: "heel",
      d20: 5,
    });
    expect(freeEval.knownTrick).toBe(true);
    expect(freeEval.actionCost).toBe("free");
    expect(freeEval.dc).toBe(10);
    expect(freeEval.linkBonus).toBe(4);
    expect(freeEval.succeeded).toBe(true);

    // Forçar truque desconhecido com Elo e ferido: ação de movimento, CD 27
    const pushEval = evaluateCompanionCommand({
      owner: summit,
      companion: { ...dino, hp: dino.maxHp - 5 },
      trickId: "perform",
      d20: 10,
    });
    expect(pushEval.knownTrick).toBe(false);
    expect(pushEval.actionCost).toBe("move");
    expect(pushEval.dc).toBe(27);
    expect(pushEval.succeeded).toBe(false);

    // Compartilhar Magias: válido a 5 pés (e toque pessoal permitido); expira quando Dino se afasta > 5 pés!
    let state = startCombat({
      seed: 808,
      party: [summit, dino],
      monsters: [makeDummyEnemy({ x: 10, y: 8 })],
      map: openMap(),
    });
    const sActor = state.combatants.find((c) => c.id === summit.id)!;
    const dActor = state.combatants.find((c) => c.id === dino.id)!;
    expect(canShareSpellWithCompanion(state, sActor, dActor)).toBe(true);
    expect(canCastPersonalSpellOnCompanionAsTouch(state, sActor, dActor)).toBe(true);

    const shared = applySharedSpellEffectToCompanion(state, sActor, dActor, {
      id: "eff-bull",
      effectSpecId: "spell:bulls-strength",
      appliedRound: 1,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { str: 4 },
      label: "Força do Touro",
      dispellable: true,
      casterLevel: 8,
    });
    expect(shared).toBe(true);
    expect(dActor.activeEffects?.some((e) => e.sharedFromOwnerId === summit.id)).toBe(true);

    // Dino está em "heel" -> IA conservadora mantém posição sem avançar
    expect(chooseCompanionAction(state, dActor).type).toBe("end-turn");

    // Summit se afasta para (0,4) -> distância 15 pés (> 5 pés) -> efeito compartilhado expira automaticamente!
    const moveAway = getLegalActions(state).find(
      (a) => a.type === "move" && a.destination?.x === 0 && a.destination?.y === 4,
    );
    expect(moveAway).toBeDefined();
    state = applyAction(state, moveAway!);
    const dAfterMove = state.combatants.find((c) => c.id === dino.id)!;
    expect(dAfterMove.activeEffects?.some((e) => e.sharedFromOwnerId === summit.id)).toBe(false);
    expect(state.log.some((e) => e.tag === "share-spells-expired")).toBe(true);
  });

  test("5. Morte, sem reposição grátis (ritual 24h), deduplicação de reload, autorização negativa, Sandbox isolado e flag fail-closed", () => {
    const summitBuild = makeSummitBuild();
    const dinoRecord = makeDinoSauroRecord();
    const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    const summit = combatantFromBuild(summitBuild, { x: 2, y: 2 });
    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, summit, { x: 3, y: 2 });

    // (a) Morte persistente e bloqueio de reposição antes de 24h de jogo
    dino.hp = -12;
    const deadVitals = extractCompanionVitals(dino, "2026-12-25T01:00:00.000Z");
    expect(deadVitals.deathRecordedAt).toBeDefined();
    const deadRecord = recordAnimalCompanionDeath(dinoRecord, "2026-12-25T01:00:00.000Z");
    expect(deadRecord.status).toBe("dead");
    expect(canStartNewCompanionBond([deadRecord], 4).allowed).toBe(false);
    expect(canStartNewCompanionBond([deadRecord], 24).allowed).toBe(true);
    expect(canStartNewCompanionBond([dinoRecord], 48).allowed).toBe(false); // já tem ativo!
    const dismissed = dismissAnimalCompanion(dinoRecord, "2026-12-25T01:00:00.000Z");
    expect(canStartNewCompanionBond([dismissed], 12).allowed).toBe(false);

    // (b) Deduplicação idempotente impede duplicação em reload/retry/encontros sequenciais
    const deduped = dedupeCombatantsByCompanion([summit, dino, structuredClone(dino)]);
    expect(deduped).toHaveLength(2);

    // (c) Testes negativos de autorização (outro jogador bloqueado; override custom exige Mestre)
    expect(
      authorizeCompanionMutation({
        actorUserId: "stranger-user",
        actorRole: "player",
        ownerUserId: "player-jardel-synthetic",
      }),
    ).toMatchObject({ allowed: false, code: "FORBIDDEN" });
    expect(
      authorizeCompanionMutation({
        actorUserId: "player-jardel-synthetic",
        actorRole: "player",
        ownerUserId: "player-jardel-synthetic",
        requiresGmOverride: true,
      }),
    ).toMatchObject({ allowed: false, code: "GM_ONLY" });
    expect(
      authorizeCompanionMutation({
        actorUserId: "gm-user-1",
        actorRole: "gm",
        ownerUserId: "player-jardel-synthetic",
        requiresGmOverride: true,
      }),
    ).toEqual({ allowed: true });

    // (d) Arena Sandbox: snapshot duplo isolado (Summit + Dino) sem write-back nas fichas oficiais!
    const officialHeroRev = computeHeroSourceRevision(summitBuild);
    const officialDinoJson = JSON.stringify(dinoRecord);

    const sandboxSummit = buildSandboxSnapshot({
      sourceBuild: summitBuild,
      ownerId: "player-jardel-synthetic",
    });
    const sandboxDinoSnap = buildSandboxCompanionSnapshot({
      sourceCompanion: dinoRecord,
      sandboxOwnerId: sandboxSummit.id,
      ownerId: "player-jardel-synthetic",
    });

    expect(sandboxDinoSnap.sourceCompanionId).toBe(dinoRecord.id);
    expect(sandboxDinoSnap.companion.id).not.toBe(dinoRecord.id);
    expect(sandboxDinoSnap.companion.ownerEntityId).toBe(sandboxSummit.id);
    expect(sandboxDinoSnap.companion.campaignId).toBeUndefined();
    expect(sandboxDinoSnap.companion.notes).toBeUndefined(); // notas privadas do Mestre não vazam!
    expect(companionContainsSandboxArtifacts(sandboxDinoSnap.companion)).toBe(true);
    expect(companionContainsSandboxArtifacts(dinoRecord)).toBe(false);

    // Simula morte do companheiro na Sandbox: ficha oficial permanece intocada!
    sandboxDinoSnap.companion.status = "dead";
    sandboxDinoSnap.companion.vitals.currentHp = -15;
    expect(computeHeroSourceRevision(summitBuild)).toBe(officialHeroRev);
    expect(JSON.stringify(dinoRecord)).toBe(officialDinoJson);

    // (e) Feature flag fail-closed por padrão em TODOS os ambientes
    expect(isAnimalCompanionsEnabled({})).toBe(false);
    expect(isAnimalCompanionsEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(isAnimalCompanionsEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isAnimalCompanionsEnabled({ ANIMAL_COMPANIONS_ENABLED: "true" })).toBe(true);
    expect(
      isAnimalCompanionsAllowedForUser("player-jardel-synthetic", "jardel@test.local", {
        ANIMAL_COMPANIONS_ENABLED: "true",
        ANIMAL_COMPANIONS_ALLOWLIST: "gm-1,jardel@test.local",
      }),
    ).toBe(true);
    expect(
      isAnimalCompanionsAllowedForUser("other-user", "other@test.local", {
        ANIMAL_COMPANIONS_ENABLED: "true",
        ANIMAL_COMPANIONS_ALLOWLIST: "gm-1,jardel@test.local",
      }),
    ).toBe(false);
  });
});
