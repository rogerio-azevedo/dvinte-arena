import { describe, expect, it } from "vitest";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { resolveLoadout } from "@/lib/data/srd";
import { buildPreparedSpellEntries, combatantFromBuild } from "@/lib/game/build-character";
import {
  artifactInventoryItemId,
  attachArtifactToBuild,
  buildArtifactInventoryInstance,
  buildCombatantArtifactPowers,
  detachArtifactFromBuild,
  initialPowerChargesForPowers,
  projectOwnedArtifactForPlayer,
  projectPublicLoreForPlayer,
  projectRevelationForPlayer,
  rechargePowerCharges,
  stripCampaignArtifactsFromBuild,
  type GmArtifactDefinition,
  type GmArtifactInstance,
  type GmArtifactPower,
  type GmArtifactRevelation,
} from "@/lib/game/gm-campaign/artifacts";
import {
  createDryRunSession,
  executeDryRunArtifactCast,
  resetDryRunSession,
} from "@/lib/game/gm-campaign/dry-run";
import { applyHeroVitalsToCombatant, extractHeroVitals } from "@/lib/game/gm-campaign/engine";
import { redactBuildForPlayer } from "@/lib/game/gm-campaign/loot";
import { projectCombatForPlayer, projectSceneForViewer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { openTrade, setOffer } from "@/lib/game/trade";
import {
  validateSpellSubstitution,
  type SubstitutionSpellInfo,
} from "@/lib/rules/combat/artifact-substitution";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, CharacterBuild, Combatant } from "@/lib/rules/types";
import { applyEconomyCommand } from "@/lib/server/economy";
import { resolveCompendiumSubstitutionSpell } from "@/lib/server/gm-campaign/artifact-spell-resolver";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import { createCampSceneState } from "@/lib/tabletop/scene";

const OPEN_MAP: ArenaMap = {
  width: 10,
  height: 10,
  walls: [],
};

function makeCleric9Build(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "hero-cleric",
    name: "Irmã Alvorada",
    raceId: "human",
    classId: "cleric",
    level: 9,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 14 },
    skillRanks: { concentration: 12, heal: 8 },
    feats: ["toughness"],
    weaponId: "mace",
    armorId: "breastplate",
    shieldId: "heavy-steel",
    spells: ["cure-light-wounds", "bless", "flame-strike"],
    grimoire: {
      preparedSpells: {
        "1": ["cure-light-wounds", "bless"],
        "5": ["flame-strike", "flame-strike"],
      },
      domainPreparedSpells: {
        "5": "flame-strike",
      },
      revision: 1,
    },
    xp: 36000,
    ownerId: "user-cleric",
    bag: [],
    goldCp: 50000,
    ...overrides,
  };
}

function makeEldranorDefinition(
  overrides: Partial<GmArtifactDefinition> = {},
  powerOverrides: Partial<Extract<GmArtifactPower, { kind: "substitute-prepared-spell" }>> = {},
): GmArtifactDefinition {
  const power: GmArtifactPower = {
    id: "graca-de-eldranor",
    contractVersion: 1,
    kind: "substitute-prepared-spell",
    mode: "executable",
    name: "Graça de Eldranor",
    descriptionPublic:
      "Sacrifica uma preparação clerical disponível para conjurar outra magia da lista de clérigo do mesmo círculo ou inferior.",
    visibility: "public",
    activation: "standard",
    useLimit: { kind: "per-recharge", maxUses: 3, recharge: "long-rest" },
    conditions: {
      requireEquipped: true,
      disableWhenMelded: true,
      requireIdentified: true,
    },
    homebrew: true,
    payload: {
      allowedSpellListId: "cleric",
      circleRule: "same-or-lower",
      allowDomainSlot: false,
      enforceAlignmentDescriptor: true,
      enforceAbilityMinimum: true,
    },
    ...powerOverrides,
  };
  return {
    id: "def-eldranor",
    campaignId: "camp-1",
    createdBy: "gm-1",
    name: "Refletor Divino",
    category: "shield",
    equipmentBase: {
      baseItemId: "heavy-steel",
      slot: "shield",
      bonuses: [],
    },
    descriptionPublic: "Escudo divino único da campanha.",
    notesGm: "Segredo exclusivo do Mestre.",
    artAssetId: null,
    uniqueInCampaign: true,
    visibility: "holder-only",
    state: "active",
    powers: [power],
    homebrew: true,
    revision: 1,
    publishedAt: "2026-12-24T00:00:00.000Z",
    archivedAt: null,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

function makeEldranorInstance(
  def: GmArtifactDefinition,
  overrides: Partial<GmArtifactInstance> = {},
): GmArtifactInstance {
  return {
    id: "inst-eldranor",
    campaignId: def.campaignId,
    definitionId: def.id,
    definitionRevision: def.revision,
    uniqueEnforced: true,
    holderKind: "hero",
    holderId: "hero-cleric",
    equipState: "equipped",
    identified: true,
    powerCharges: initialPowerChargesForPowers(def.powers),
    restEpoch: 1,
    provenance: "Cofre",
    revision: 1,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

function makeEnemy(id = "undead-1", pos = { x: 4, y: 2 }): Combatant {
  return makeCombatant({
    id,
    name: "Esqueleto Guerreiro",
    team: "monsters",
    kind: "monster",
    position: pos,
    abilities: { str: 14, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 60,
    bab: 3,
    attacks: [
      {
        id: "claw",
        name: "Garra",
        kind: "melee",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 4,
        damageBonus: 2,
      },
    ],
    undead: true,
    creatureType: "Undead",
  });
}

describe("Artefatos personalizados de campanha & Graça de Eldranor", () => {
  it("preserva identidade distinta para duas preparações idênticas e separa slot de domínio", () => {
    const build = makeCleric9Build();
    const entries = buildPreparedSpellEntries(build);
    const circle5Normal = entries.filter((e) => e.circle === 5 && !e.domainRestricted);
    const circle5Domain = entries.filter((e) => e.circle === 5 && e.domainRestricted);

    expect(circle5Normal).toHaveLength(2);
    expect(circle5Normal[0]!.entryId).not.toBe(circle5Normal[1]!.entryId);
    expect(circle5Domain).toHaveLength(1);
    expect(circle5Domain[0]!.domainRestricted).toBe(true);
  });

  it("permite sacrificar preparação de 5º círculo por magia clerical de círculo inferior com CD real da magia lançada", () => {
    const build = makeCleric9Build();
    const def = makeEldranorDefinition();
    const inst = makeEldranorInstance(def);
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    cleric.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [inst]);
    const enemy = makeEnemy("undead-1", { x: 5, y: 2 });

    const state = startCombat({ seed: 101, party: [cleric], monsters: [enemy], map: OPEN_MAP });
    // Garante turno do clérigo
    state.turnIndex = state.initiative.findIndex((i) => i.id === cleric.id);

    const sacrificed = cleric.preparedEntries!.find(
      (e) => e.circle === 5 && !e.domainRestricted && e.spellId === "flame-strike",
    )!;
    const secondCopy = cleric.preparedEntries!.find(
      (e) =>
        e.circle === 5 &&
        !e.domainRestricted &&
        e.spellId === "flame-strike" &&
        e.entryId !== sacrificed.entryId,
    )!;

    // Sound Burst é 2º círculo de Clérigo: CD real deve ser 10 + 2 + 4 (SAB 18) = 16, NÃO 19 (5º círculo)!
    const soundBurst = resolveCompendiumSubstitutionSpell("sound-burst")!;
    const preview = validateSpellSubstitution({
      actor: state.combatants.find((c) => c.id === cleric.id)!,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: sacrificed.entryId,
      targetSpell: soundBurst,
      inCombat: true,
    });
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.targetCircle).toBe(2);
      expect(preview.sacrificedCircle).toBe(5);
      expect(preview.spellDc).toBe(16);
      expect(preview.executable).toBe(true);
    }

    const next = applyAction(
      state,
      {
        type: "artifact-cast",
        actorId: cleric.id,
        artifactInstanceId: inst.id,
        artifactPowerId: "graca-de-eldranor",
        sacrificedEntryId: sacrificed.entryId,
        spellId: "sound-burst",
        targetId: enemy.id,
      },
      { resolveSubstitutionSpell: resolveCompendiumSubstitutionSpell },
    );

    const afterCleric = next.combatants.find((c) => c.id === cleric.id)!;
    const spent1 = afterCleric.preparedEntries!.find((e) => e.entryId === sacrificed.entryId)!;
    const kept2 = afterCleric.preparedEntries!.find((e) => e.entryId === secondCopy.entryId)!;
    expect(spent1.spent).toBe(true);
    expect(kept2.spent).toBe(false);
    expect(afterCleric.artifactPowers![0]!.remainingUses).toBe(2);
    expect(afterCleric.usedStandard).toBe(true);
    // Grimório persistente jamais alterado
    expect(build.grimoire!.preparedSpells!["5"]).toEqual(["flame-strike", "flame-strike"]);
    // Log registra CD 16 (2º círculo) e não 19
    expect(next.log.some((e) => e.message.includes("CD 16"))).toBe(true);
  });

  it("rejeita sem consumir recursos: fora da lista, círculo superior, domínio restrito, tendência oposta, atributo baixo, sem escudo equipado, equipamento fundido e slot já gasto", () => {
    const build = makeCleric9Build();
    const def = makeEldranorDefinition();
    const inst = makeEldranorInstance(def);
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    cleric.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [inst]);

    const normal5 = cleric.preparedEntries!.find((e) => e.circle === 5 && !e.domainRestricted)!;
    const normal1 = cleric.preparedEntries!.find((e) => e.circle === 1 && !e.domainRestricted)!;
    const domain5 = cleric.preparedEntries!.find((e) => e.circle === 5 && e.domainRestricted)!;

    // 1. Fora da lista (magic-missile é arcana)
    const offList = validateSpellSubstitution({
      actor: cleric,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal5.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("magic-missile"),
      inCombat: true,
    });
    expect(offList.ok).toBe(false);
    if (!offList.ok) expect(offList.code).toBe("spell-not-on-list");

    // 2. Círculo superior ao slot sacrificado (sacrifica 1º para lançar 5º)
    const tooHigh = validateSpellSubstitution({
      actor: cleric,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal1.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("flame-strike"),
      inCombat: true,
    });
    expect(tooHigh.ok).toBe(false);
    if (!tooHigh.ok) expect(tooHigh.code).toBe("circle-too-high");

    // 3. Slot de domínio restrito
    const domainBlocked = validateSpellSubstitution({
      actor: cleric,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: domain5.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(domainBlocked.ok).toBe(false);
    if (!domainBlocked.ok) expect(domainBlocked.code).toBe("domain-slot-blocked");

    // 4. Descritor de tendência oposto (magia [evil] para Clérigo LB de Pelor)
    const evilClericSpell: SubstitutionSpellInfo = {
      id: "unholy-blight",
      namePt: "Praga Profana",
      school: "evocation",
      descriptors: ["evil"],
      levelsByList: { cleric: 4 },
      components: { verbal: true, somatic: true, material: false, focus: false, divineFocus: false, xpCost: false },
      castingTimePt: "1 ação padrão",
      rangeTextPt: "Médio",
      durationTextPt: "Instantânea",
      saveTextPt: "Vontade parcial",
      srTextPt: "Sim",
      summaryPt: "Energia profana.",
      support: "manual",
    };
    const opposed = validateSpellSubstitution({
      actor: cleric,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal5.entryId,
      targetSpell: evilClericSpell,
      inCombat: true,
    });
    expect(opposed.ok).toBe(false);
    if (!opposed.ok) expect(opposed.code).toBe("alignment-opposed");

    // 5. Atributo reduzido por dano de Sabedoria (18 - 5 = 13 -> não lança 5º círculo, requer 15)
    const lowWisActor = structuredClone(cleric);
    lowWisActor.abilityDamage = { wis: 5 };
    const lowWis = validateSpellSubstitution({
      actor: lowWisActor,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal5.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("flame-strike"),
      inCombat: true,
    });
    expect(lowWis.ok).toBe(false);
    if (!lowWis.ok) expect(lowWis.code).toBe("ability-too-low");

    // 6. Escudo não equipado
    const unequipped = structuredClone(cleric);
    unequipped.artifactPowers![0]!.equipState = "carried";
    const notEquipped = validateSpellSubstitution({
      actor: unequipped,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal5.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(notEquipped.ok).toBe(false);
    if (!notEquipped.ok) expect(notEquipped.code).toBe("not-equipped");

    // 7. Equipamento fundido em forma alternativa
    const melded = structuredClone(cleric);
    melded.meldedEquipment = true;
    const meldedRes = validateSpellSubstitution({
      actor: melded,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal5.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(meldedRes.ok).toBe(false);
    if (!meldedRes.ok) expect(meldedRes.code).toBe("equipment-melded");

    // 8. Slot já gasto
    const spentActor = structuredClone(cleric);
    spentActor.preparedEntries!.find((e) => e.entryId === normal5.entryId)!.spent = true;
    const alreadySpent = validateSpellSubstitution({
      actor: spentActor,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: normal5.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(alreadySpent.ok).toBe(false);
    if (!alreadySpent.ok) expect(alreadySpent.code).toBe("entry-spent");

    // Nenhum recurso foi consumido na instância original
    expect(cleric.artifactPowers![0]!.remainingUses).toBe(3);
  });

  it("suporta magia clerical manual do compêndio (adjudicação explícita) e rejeita feiticeiro espontâneo / progressão de mago em multiclasse", () => {
    // 1. Magia manual do compêndio: Protection from Evil (cleric 1, manual)
    const build = makeCleric9Build();
    const def = makeEldranorDefinition();
    const inst = makeEldranorInstance(def);
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    cleric.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [inst]);
    const enemy = makeEnemy("undead-1", { x: 6, y: 2 });
    const state = startCombat({ seed: 77, party: [cleric], monsters: [enemy], map: OPEN_MAP });
    state.turnIndex = state.initiative.findIndex((i) => i.id === cleric.id);

    const slot1 = cleric.preparedEntries!.find((e) => e.circle === 1 && !e.domainRestricted)!;
    const manualSpell = resolveCompendiumSubstitutionSpell("protection-from-evil");
    expect(manualSpell).not.toBeNull();

    const afterManual = applyAction(
      state,
      {
        type: "artifact-cast",
        actorId: cleric.id,
        artifactInstanceId: inst.id,
        artifactPowerId: "graca-de-eldranor",
        sacrificedEntryId: slot1.entryId,
        spellId: "protection-from-evil",
      },
      { resolveSubstitutionSpell: resolveCompendiumSubstitutionSpell },
    );
    expect(afterManual.log.some((e) => e.manualAdjudication === true)).toBe(true);
    const updatedCleric = afterManual.combatants.find((c) => c.id === cleric.id)!;
    expect(updatedCleric.artifactPowers![0]!.remainingUses).toBe(2);
    expect(updatedCleric.preparedEntries!.find((e) => e.entryId === slot1.entryId)!.spent).toBe(true);

    // 2. Feiticeiro espontâneo jamais ganha o poder por acidente e é rejeitado mesmo se possuir o escudo
    const sorcBuild = makeCleric9Build({
      id: "hero-sorc",
      classId: "sorcerer",
      classes: undefined,
      domains: undefined,
      spells: ["magic-missile"],
      grimoire: { knownSpells: ["magic-missile"] },
    });
    const sorc = combatantFromBuild(sorcBuild, { x: 1, y: 1 });
    expect(sorc.artifactPowers).toBeUndefined();
    sorc.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [
      makeEldranorInstance(def, { holderId: sorc.id }),
    ]);
    const sorcCheck = validateSpellSubstitution({
      actor: sorc,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: "any",
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(sorcCheck.ok).toBe(false);
    if (!sorcCheck.ok) expect(sorcCheck.code).toBe("spontaneous-caster");

    // 3. Multiclasse Clérigo 5 / Mago 5: bloqueia sacrificar preparação de Mago, permite a de Clérigo
    const multiBuild = makeCleric9Build({
      id: "hero-multi",
      level: 10,
      classes: [
        { classId: "cleric", level: 5 },
        { classId: "wizard", level: 5 },
      ],
      baseScores: { str: 10, dex: 10, con: 12, int: 16, wis: 16, cha: 12 },
      grimoire: {
        preparedSpells: {
          "cleric:3": ["dispel-magic"],
          "wizard:3": ["fireball"],
        },
      },
    });
    const multi = combatantFromBuild(multiBuild, { x: 1, y: 1 });
    multi.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [
      makeEldranorInstance(def, { holderId: multi.id }),
    ]);
    const wizEntry = multi.preparedEntries!.find((e) => e.progressionId === "wizard")!;
    const clrEntry = multi.preparedEntries!.find((e) => e.progressionId === "cleric")!;
    const badProg = validateSpellSubstitution({
      actor: multi,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: wizEntry.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(badProg.ok).toBe(false);
    if (!badProg.ok) expect(badProg.code).toBe("wrong-progression");

    const goodProg = validateSpellSubstitution({
      actor: multi,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: clrEntry.entryId,
      targetSpell: resolveCompendiumSubstitutionSpell("cure-light-wounds"),
      inCombat: true,
    });
    expect(goodProg.ok).toBe(true);
    if (goodProg.ok) expect(goodProg.casterLevel).toBe(5);
  });

  it("falha na Concentração defensiva consome a preparação sacrificada e a carga (não devolve indevidamente)", () => {
    const build = makeCleric9Build({
      skillRanks: { concentration: 0 },
      baseScores: { str: 12, dex: 10, con: 8, int: 10, wis: 18, cha: 14 },
    });
    const def = makeEldranorDefinition();
    const inst = makeEldranorInstance(def);
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    cleric.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [inst]);
    // Inimigo adjacente ameaçando o clérigo
    const enemy = makeEnemy("undead-adj", { x: 3, y: 2 });

    // Busca seed determinística onde 1d20 - 1 < 20 (CD 15 + 5 = 20)
    const state = startCombat({ seed: 1, party: [cleric], monsters: [enemy], map: OPEN_MAP });
    state.turnIndex = state.initiative.findIndex((i) => i.id === cleric.id);
    const slot5 = cleric.preparedEntries!.find((e) => e.circle === 5 && !e.domainRestricted)!;

    const afterFail = applyAction(
      state,
      {
        type: "artifact-cast",
        actorId: cleric.id,
        artifactInstanceId: inst.id,
        artifactPowerId: "graca-de-eldranor",
        sacrificedEntryId: slot5.entryId,
        spellId: "flame-strike",
        targetId: enemy.id,
        defensive: true,
      },
      { resolveSubstitutionSpell: resolveCompendiumSubstitutionSpell },
    );

    const afterCleric = afterFail.combatants.find((c) => c.id === cleric.id)!;
    // Mesmo falhando na concentração (ou passando), nunca duplica nem reembolsa após falha
    const failedConc = afterFail.log.some((e) => e.type === "concentration" && e.message.includes("falha"));
    expect(failedConc).toBe(true);
    expect(afterCleric.preparedEntries!.find((e) => e.entryId === slot5.entryId)!.spent).toBe(true);
    expect(afterCleric.artifactPowers![0]!.remainingUses).toBe(2);
    expect(afterCleric.usedStandard).toBe(true);
  });

  it("conjuração normal e substituição mantêm sincronia de preparações e persistem via HeroVitals", () => {
    const build = makeCleric9Build();
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    const enemy = makeEnemy("undead-1", { x: 5, y: 2 });
    const state = startCombat({ seed: 42, party: [cleric], monsters: [enemy], map: OPEN_MAP });
    state.turnIndex = state.initiative.findIndex((i) => i.id === cleric.id);

    // Conjuração normal de Bless marca entrada correspondente como gasta
    const afterNormal = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "bless",
      targetId: cleric.id,
    });
    const afterCleric = afterNormal.combatants.find((c) => c.id === cleric.id)!;
    const blessEntry = afterCleric.preparedEntries!.find((e) => e.spellId === "bless")!;
    expect(blessEntry.spent).toBe(true);

    // Persiste em HeroVitals e restaura em um segundo combate
    const vitals = extractHeroVitals(afterCleric, "2026-12-24T12:00:00.000Z");
    expect(vitals.spentPreparedEntryIds).toContain(blessEntry.entryId);

    const nextCombatant = combatantFromBuild(build, { x: 2, y: 2 });
    applyHeroVitalsToCombatant(nextCombatant, vitals);
    expect(
      nextCombatant.preparedEntries!.find((e) => e.entryId === blessEntry.entryId)!.spent,
    ).toBe(true);
    expect(nextCombatant.spells.find((s) => s.id === "bless")!.remaining).toBe(0);
  });

  it("ensaio (dry-run) usa cópia isolada e não consome instância real nem estado inicial", () => {
    const build = makeCleric9Build();
    const def = makeEldranorDefinition();
    const inst = makeEldranorInstance(def);
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    cleric.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [inst]);
    const enemy = makeEnemy("undead-1", { x: 5, y: 2 });
    const combat = startCombat({ seed: 55, party: [cleric], monsters: [enemy], map: OPEN_MAP });
    combat.turnIndex = combat.initiative.findIndex((i) => i.id === cleric.id);

    const session = createDryRunSession({
      simulatedParty: false,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      partyBuilds: [build],
      run: {
        schemaVersion: 1,
        encounterId: "enc-1",
        revisionId: "dry-run-1",
        revisionNumber: 1,
        title: "Teste",
        mapPresetId: "blank:grid",
        combat,
        unitControl: { [enemy.id]: "auto" },
        hiddenUnits: [],
        creatureSnapshots: {},
      },
    });
    const slot5 = cleric.preparedEntries!.find((e) => e.circle === 5 && !e.domainRestricted)!;
    const step = executeDryRunArtifactCast(session, {
      actorId: cleric.id,
      artifactInstanceId: inst.id,
      artifactPowerId: "graca-de-eldranor",
      sacrificedEntryId: slot5.entryId,
      spellId: "sound-burst",
      targetId: enemy.id,
      targetSpellInfo: resolveCompendiumSubstitutionSpell("sound-burst"),
    });

    expect(
      step.state.run.combat.combatants.find((c) => c.id === cleric.id)!.artifactPowers![0]!
        .remainingUses,
    ).toBe(2);
    // initialRun e instância real permanecem intocados (3 cargas)
    expect(
      step.state.initialRun.combat.combatants.find((c) => c.id === cleric.id)!.artifactPowers![0]!
        .remainingUses,
    ).toBe(3);
    expect(inst.powerCharges["graca-de-eldranor"]!.remaining).toBe(3);

    const reset = resetDryRunSession(step.state);
    expect(
      reset.run.combat.combatants.find((c) => c.id === cleric.id)!.artifactPowers![0]!
        .remainingUses,
    ).toBe(3);
  });

  it("integra ao inventário sem duplicação, bloqueia venda/troca/vazamento e oculta portadores e segredos de outros jogadores", () => {
    const build = makeCleric9Build({ shieldId: null });
    const def = makeEldranorDefinition();
    const inst = makeEldranorInstance(def);
    const baseShield = findCompendiumEntry("heavy-steel");
    const invInst = buildArtifactInventoryInstance({
      definition: def,
      instance: inst,
      baseCompendiumEntry: baseShield,
    });

    // Anexa e equipa sem aumentar artificialmente a CA além do escudo base (+2)
    const attached = attachArtifactToBuild({
      build,
      inventoryInstance: invInst,
      desiredEquipState: "equipped",
    });
    expect(attached.actualEquipState).toBe("equipped");
    expect(attached.build.shieldId).toBe(artifactInventoryItemId(inst.id));
    expect(resolveLoadout(attached.build).shieldBonus).toBe(2);

    // Anexar novamente não duplica
    const attachedAgain = attachArtifactToBuild({
      build: attached.build,
      inventoryInstance: invInst,
      desiredEquipState: "equipped",
    });
    expect(
      (attachedAgain.build.inventoryInstances ?? []).filter(
        (i) => i.campaignArtifact?.artifactInstanceId === inst.id,
      ),
    ).toHaveLength(1);

    // Desequipar e tentar vender na loja -> rejeitado
    const carried = attachArtifactToBuild({
      build: attached.build,
      inventoryInstance: invInst,
      desiredEquipState: "carried",
    });
    const sellAttempt = applyEconomyCommand(carried.build, {
      action: "sell",
      instanceId: artifactInventoryItemId(inst.id),
    });
    expect(sellAttempt.ok).toBe(false);

    // Tentar trocar na arena -> rejeitado
    const opened = openTrade([], {
      id: "tr-1",
      fromUserId: "u1",
      fromCharacterId: "c1",
      toUserId: "u2",
      toCharacterId: "c2",
    });
    expect(opened.ok).toBe(true);
    if (opened.ok) {
      const offerAttempt = setOffer(
        opened.value,
        "tr-1",
        "u1",
        [artifactInventoryItemId(inst.id)],
        carried.build.bag ?? [],
      );
      expect(offerAttempt.ok).toBe(false);
    }

    // stripCampaignArtifactsFromBuild garante zero vazamento para ficha global
    const stripped = stripCampaignArtifactsFromBuild(attached.build);
    expect(stripped.shieldId).toBeNull();
    expect(stripped.inventoryInstances ?? []).toHaveLength(0);

    // detachArtifactFromBuild remove completamente
    const detached = detachArtifactFromBuild(attached.build, inst.id);
    expect(detached.shieldId).toBeNull();

    // Projeção de jogador NUNCA expõe artefatos de outro herói no scene.party nem no combat
    const allyBuild = makeCleric9Build({ id: "hero-other", name: "Outro", ownerId: "user-2" });
    const scene = createCampSceneState([attached.build, allyBuild], 10);
    const projectedScene = projectSceneForViewer(
      {
        schemaVersion: 1,
        mapPresetId: "camp-night",
        sceneState: scene,
        activeAmbientLoops: [],
        ambientVolume: 0.3,
      },
      "player",
      [allyBuild.id],
      Date.now(),
    );
    const otherHeroSeenByAlly = projectedScene.party.find((h) => h.id === attached.build.id)!;
    expect(
      (otherHeroSeenByAlly.inventoryInstances ?? []).some((i) => Boolean(i.campaignArtifact)),
    ).toBe(false);
    expect(otherHeroSeenByAlly.shieldId).not.toBe(artifactInventoryItemId(inst.id));

    // Combate projetado para outro jogador remove artifactPowers de herói que não é seu
    const clericCombatant = combatantFromBuild(attached.build, { x: 1, y: 1 });
    clericCombatant.artifactPowers = buildCombatantArtifactPowers(new Map([[def.id, def]]), [inst]);
    const allyCombatant = combatantFromBuild(allyBuild, { x: 2, y: 1 });
    const combat = startCombat({
      seed: 12,
      party: [clericCombatant, allyCombatant],
      monsters: [makeEnemy()],
      map: OPEN_MAP,
    });
    const projectedCombat = projectCombatForPlayer(
      combat,
      DEFAULT_GM_CAMPAIGN_SETTINGS,
      new Set(),
      [allyBuild.id],
    );
    const clericSeenByAlly = projectedCombat.combat.combatants.find((c) => c.id === clericCombatant.id)!;
    expect(clericSeenByAlly.artifactPowers).toBeUndefined();

    // Projeção de lore público nunca contém portador ou notesGm; revelação revogada bloqueia leitura
    const secretPowerDef = makeEldranorDefinition({
      visibility: "public",
      powers: [
        ...def.powers,
        {
          id: "secret-wrath",
          contractVersion: 1,
          kind: "gm-adjudicated",
          mode: "gm-adjudicated",
          name: "Segredo Oculto",
          descriptionPublic: "Secreto",
          visibility: "gm-secret",
          activation: "free",
          useLimit: { kind: "unlimited" },
          conditions: { requireEquipped: true, disableWhenMelded: true, requireIdentified: true },
          homebrew: true,
          payload: { ruleSummaryPt: "Secreto", allowPlayerTrigger: false },
        },
      ],
    });
    const ownedView = projectOwnedArtifactForPlayer(secretPowerDef, inst)!;
    expect(ownedView.powers.map((p) => p.id)).toEqual(["graca-de-eldranor"]);
    expect("notesGm" in ownedView).toBe(false);

    const loreView = projectPublicLoreForPlayer(secretPowerDef)!;
    expect("holderId" in loreView).toBe(false);
    expect(loreView.publicPowerSummaries.map((p) => p.id)).toEqual(["graca-de-eldranor"]);

    const rev: GmArtifactRevelation = {
      id: "rev-1",
      campaignId: "camp-1",
      instanceId: inst.id,
      powerId: "vision",
      createdBy: "gm-1",
      title: "Visão do Orbe",
      draftText: "Rascunho secreto",
      draftAssetId: null,
      status: "revealed",
      publishedTitle: "Visão do Orbe",
      publishedText: "Fragmento temporal publicado.",
      publishedAssetId: null,
      audienceUserIds: ["user-cleric"],
      revokedUserIds: [],
      revealedAt: "2026-12-24T12:00:00.000Z",
      revealedSessionId: null,
      revokedAt: null,
      revision: 2,
      createdAt: "2026-12-24T11:00:00.000Z",
      updatedAt: "2026-12-24T12:00:00.000Z",
    };
    expect(projectRevelationForPlayer(rev, "user-cleric", "Orbe")).not.toBeNull();
    expect(projectRevelationForPlayer(rev, "user-other", "Orbe")).toBeNull();
    expect(
      projectRevelationForPlayer({ ...rev, revokedUserIds: ["user-cleric"] }, "user-cleric", "Orbe"),
    ).toBeNull();

    // Descanso longo recarrega apenas poderes long-rest, não poderes manual
    const mixedPowers: GmArtifactPower[] = [
      def.powers[0]!,
      {
        id: "manual-spark",
        contractVersion: 1,
        kind: "gm-adjudicated",
        mode: "gm-adjudicated",
        name: "Centelha Manual",
        descriptionPublic: "Recarga só pelo Mestre.",
        visibility: "public",
        activation: "standard",
        useLimit: { kind: "per-recharge", maxUses: 1, recharge: "manual" },
        conditions: { requireEquipped: false, disableWhenMelded: false, requireIdentified: true },
        homebrew: true,
        payload: { ruleSummaryPt: "Manual", allowPlayerTrigger: true },
      },
    ];
    const spentCharges = {
      "graca-de-eldranor": { remaining: 0, max: 3, recharge: "long-rest" as const },
      "manual-spark": { remaining: 0, max: 1, recharge: "manual" as const },
    };
    const recharged = rechargePowerCharges(spentCharges, mixedPowers, "long-rest");
    expect(recharged.charges["graca-de-eldranor"]!.remaining).toBe(3);
    expect(recharged.charges["manual-spark"]!.remaining).toBe(0);
    expect(redactBuildForPlayer(attached.build, { hideCampaignArtifacts: true }).shieldId).toBe(
      "heavy-steel",
    );
  });

  it("grimoire suporta marcar explicitamente slot de domínio sem quebrar preparações normais", () => {
    const build = makeCleric9Build({
      grimoire: { preparedSpells: {}, domainPreparedSpells: {}, revision: 0 },
    });
    const resDom = applyGrimoireCommand(build, {
      action: "prepare",
      spellId: "flame-strike",
      slotCircle: 5,
      domainSlot: true,
    });
    expect(resDom.ok).toBe(true);
    if (resDom.ok) {
      expect(resDom.build.grimoire?.domainPreparedSpells?.["5"]).toBe("flame-strike");
      const entries = buildPreparedSpellEntries(resDom.build);
      expect(entries.some((e) => e.circle === 5 && e.domainRestricted && e.spellId === "flame-strike")).toBe(true);
    }
  });
});
