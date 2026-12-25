import { describe, expect, test } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { equipmentForSave } from "@/lib/game/equipment-guard";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  buildContainsSandboxArtifacts,
  buildSandboxSnapshot,
  computeHeroSourceRevision,
} from "@/lib/server/arena-sandbox/snapshot";
import {
  characterBlueprintSchema,
  compileAndValidateCharacterBlueprint,
  formatCharacterPreviewText,
} from "./character-build";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";

function makeArenaMap(): ArenaMap {
  return { width: 12, height: 12, walls: [] };
}

describe("Fatia D — Fluxo E2E beta sintético (Mestre + Jogador, prévia fiel estilo Summit, combate completo e isolamento Arena Sandbox)", () => {
  const summitSyntheticBlueprint = characterBlueprintSchema.parse({
    name: "Summit Sintético (Beta)",
    mode: "custom",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    deityId: "ehlonna",
    alignment: "NB",
    abilityMethod: "gm-legacy-import",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
    levelScores: { wis: 3 },
    feats: [],
    skillRanks: {},
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    gear: { waist: "belt-giant-strength-4" },
    legacyImport: {
      sourceSystem: "dvinte-legacy",
      sourceRef: "characterview/synthetic-beta-9",
      abilityPolicy: "legacy-declared",
      abilityAuditNote: "Atributos rolados na mesa legada (16/16/14/12/17/8 após 3 aumentos de nível).",
      historicalMaxHp: 111,
      hpDivergenceReason: "PV históricos rolados (111 vs. média canônica SRD 94).",
      historicalBuffNotes: [
        "Recitação (+2 ataque, CA e resistências) — buff de mesa, não permanente.",
        "Vigor Menor em Massa — buff de mesa, não permanente.",
        "Círculo Mágico contra o Mal (+2) — buff de mesa, não permanente.",
        "Ira Justa dos Fiéis (+3 ataque/dano) — buff de mesa, não permanente.",
      ],
      allowIncompleteChoices: true,
      pendingReviewItems: [
        { area: "equipment", summary: "Armadura de Dragão (+6 CA, DES máx +4, pen -3, 12 kg) pendente de revisão do Mestre." },
        { area: "other", summary: "Origem do dano sônico (+1d6) em ataques naturais pendente de confirmação." },
        { area: "feats", summary: "Talentos originais não informados no legado — aguardam confirmação do jogador." },
        { area: "skills", summary: "Graduações de perícias não informadas no legado — aguardam confirmação." },
        { area: "forms", summary: "Formas animais familiares (ex.: Fleshraker MM III p.40) e companheiro Dino Sauro pendentes." },
      ],
    },
  });

  test("1. Prévia fiel MCP/GM valida matemática completa sem inventar escolhas pendentes e bloqueia sem autorização GM", () => {
    // Sem autorização GM -> bloqueado
    const unauth = compileAndValidateCharacterBlueprint(summitSyntheticBlueprint, { seed: 4201 });
    expect(unauth.valid).toBe(false);
    expect(unauth.errors.some((e) => e.code === "LEGACY_IMPORT_NOT_AUTHORIZED")).toBe(true);

    // Com autorização GM -> válido com pendências explícitas e Metamorfo de Guerra executável
    const preview = compileAndValidateCharacterBlueprint(summitSyntheticBlueprint, {
      seed: 4201,
      allowLegacyImport: true,
      legacyImportActor: {
        userId: "gm-beta-1",
        campaignId: "camp-beta-synthetic",
        authorizedAt: "2026-12-25T00:00:00.000Z",
      },
    });

    expect(preview.valid).toBe(true);
    expect(preview.build).toBeDefined();
    // Contrato unificado legado: rascunho com pendências (`allowIncompleteChoices: true`) mantém combatantSmoke === null
    expect(preview.combatantSmoke).toBeNull();
    expect(preview.summary?.bab).toBe(9); // Druida 8 (+6) + Metamorfo 5 (+3)
    expect(preview.summary?.saves).toEqual({ fort: 12, ref: 6, will: 10 }); // bases 10/3/7 + Con+2/Des+3/Sab+3
    expect(preview.summary?.hp).toBe(111);
    expect(preview.summary?.canonicalHp).toBe(94);
    expect(preview.summary?.hpDivergence).toBe(17);
    const previewCombatant = combatantFromBuild(preview.build!, { x: 0, y: 0 });
    expect(previewCombatant.casterLevel).toBe(8);
    expect(previewCombatant.wildShapeUsesMax).toBe(3);
    expect(preview.build?.feats).toEqual([]); // ZERO fabricação de talentos!
    expect(preview.build?.skillRanks).toEqual({}); // ZERO fabricação de perícias!
    expect(preview.build?.legacyImport?.pendingReviewItems).toHaveLength(5);

    // Texto de prévia destaca rascunho legado incompleto e pendências sem omitir divergência de PV
    const text = formatCharacterPreviewText(preview);
    expect(text).toContain("RASCUNHO LEGADO INCOMPLETO");
    expect(text).toContain("Summit Sintético (Beta)");
    expect(text).toContain("111");
    expect(text).toContain("94");
  });

  test("2. Ciclo E2E sintético de 2 contas (GM pré-cadastra -> Jogador reivindica -> reabre -> combate Fleshraker/Multiforme/Megaraptor -> zero write-back na campanha)", () => {
    const gmUserId = "gm-beta-1";
    const playerUserId = "player-beta-2";
    const campaignId = "camp-beta-synthetic";

    // (a) Mestre compila e pré-cadastra um único registro de roster com notas privadas
    const compiled = compileAndValidateCharacterBlueprint(summitSyntheticBlueprint, {
      seed: 4202,
      allowLegacyImport: true,
      legacyImportActor: {
        userId: gmUserId,
        campaignId,
        authorizedAt: "2026-12-25T00:00:00.000Z",
      },
    });
    expect(compiled.valid).toBe(true);
    const rosterRecord = {
      rosterId: "roster-beta-summit-1",
      campaignId,
      playerHint: "Jardel Sintético",
      claimedByUserId: null as string | null,
      privateNotes: "SEGREDO DO MESTRE: encontro futuro na floresta proibida.",
      build: structuredClone(compiled.build!),
    };

    // (b) Jogador reivindica o roster existente (sem duplicar herói)
    const campaignHeroes: Array<{ heroId: string; ownerId: string; build: CharacterBuild }> = [];
    rosterRecord.claimedByUserId = playerUserId;
    const claimedBuild: CharacterBuild = {
      ...structuredClone(rosterRecord.build),
      id: "hero-beta-summit-1",
      ownerId: playerUserId,
    };
    campaignHeroes.push({ heroId: claimedBuild.id, ownerId: playerUserId, build: claimedBuild });
    expect(campaignHeroes).toHaveLength(1);
    expect(campaignHeroes[0]!.ownerId).toBe(playerUserId);

    // (c) Projeção para o jogador nunca contém notas privadas do Mestre
    const playerView = {
      heroId: claimedBuild.id,
      build: claimedBuild,
      summary: summarizeBuild(claimedBuild),
    };
    expect(JSON.stringify(playerView)).not.toContain("SEGREDO DO MESTRE");
    expect(playerView.summary.hp).toBe(111);
    expect(playerView.summary.scores.str).toBe(20); // 16 + 4 Cinto da Força do Gigante

    // (d) Proteção contra adulteração pelo jogador: tentar mudar historicalMaxHp ou abilityMethod na edição falha/é ignorado
    const tamperedAttempt: CharacterBuild = {
      ...structuredClone(claimedBuild),
      legacyImport: {
        ...structuredClone(claimedBuild.legacyImport!),
        historicalMaxHp: 999,
      },
    };
    const guarded = equipmentForSave(claimedBuild, tamperedAttempt);
    expect(guarded.ok).toBe(true);
    if (guarded.ok) {
      expect(guarded.build.legacyImport?.historicalMaxHp).toBe(111); // preservado read-only!
    }
    // E criar personagem novo diretamente com gm-legacy-import sem ser GM é bloqueado!
    const forgedNew = equipmentForSave(null, tamperedAttempt);
    expect(forgedNew.ok).toBe(false);

    // (e) Snapshot imutável para Arena Sandbox (mesma ficha oficial, ID sbx_*, zero write-back)
    const officialRevisionBefore = computeHeroSourceRevision(claimedBuild);
    const officialSnapshotBefore = JSON.stringify(claimedBuild);

    const sandboxBuild = buildSandboxSnapshot({
      sourceBuild: claimedBuild,
      ownerId: playerUserId,
      ownerName: "Jogador Beta",
    });
    expect(buildContainsSandboxArtifacts(sandboxBuild)).toBe(true);
    expect(buildContainsSandboxArtifacts(claimedBuild)).toBe(false);
    expect(sandboxBuild.id).not.toBe(claimedBuild.id);
    expect(summarizeBuild(sandboxBuild).hp).toBe(111); // PV histórico preservado na Arena Sandbox!

    // (f) Combate completo no motor compartilhado: Fleshraker -> Armas Mórficas -> ataque a 10 pés -> Multiforme Megaraptor -> Reverter
    const heroCombatant = combatantFromBuild(sandboxBuild, { x: 3, y: 4 });
    heroCombatant.initiativeBonus = 25;
    heroCombatant.bab = 20; // acerto confiável para verificar veneno no E2E
    const trainingDummy = makeCombatant({
      id: "enemy-sandbox-1",
      name: "Boneco de Treino",
      team: "monsters",
      kind: "monster",
      miniId: "orc",
      position: { x: 5, y: 4 }, // 10 pés (exige Alcance Mórfico para atingir sem mover!)
      hp: 200,
      bab: 5,
      abilities: { str: 12, dex: 10, con: 10, int: 8, wis: 10, cha: 8 },
      attacks: [],
    });
    trainingDummy.saves = { fort: -5, ref: 0, will: 0 };
    trainingDummy.initiativeBonus = -20;

    let state = startCombat({
      seed: 909,
      party: [heroCombatant],
      monsters: [trainingDummy],
      map: makeArenaMap(),
    });

    // Ativa Forma Selvagem: Fleshraker (Médio 4 DV + Corpo Mórfico +4 FOR/+4 CON/+26 PV + Alcance Mórfico 10 pés)
    state = applyAction(state, {
      type: "transform",
      actorId: sandboxBuild.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    let activeHero = state.combatants.find((c) => c.id === sandboxBuild.id)!;
    const activationId = activeHero.activeTransformation!.activationId;
    expect(activeHero.size).toBe("medium");
    expect(activeHero.reachFeet).toBe(10);
    expect(activeHero.abilities.str).toBe(21); // 17 + 4
    expect(activeHero.abilities.con).toBe(19); // 15 + 4
    expect(activeHero.maxHp).toBe(137); // 111 + 26
    expect(activeHero.wildShapeUsesRemaining).toBe(2);

    // Rodada 2: Armas Mórficas (ação de movimento -> amplia Mordida 1d6->1d8) + ataque com Garra venenosa a 10 pés!
    state = applyAction(state, { type: "end-turn", actorId: sandboxBuild.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-sandbox-1" });
    state = applyAction(state, {
      type: "morphic-weapon",
      actorId: sandboxBuild.id,
      morphicWeaponKind: "bite",
    });
    state = applyAction(state, {
      type: "attack",
      actorId: sandboxBuild.id,
      targetId: "enemy-sandbox-1",
      attackId: "claw-left",
    });
    expect(state.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(true);

    // Rodada 3: Multiforme para Megaraptor (Grande 2×2, 8 DV) — mesma ativação, sem novo uso nem +26 duplicado!
    state = applyAction(state, { type: "end-turn", actorId: sandboxBuild.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-sandbox-1" });
    state = applyAction(state, {
      type: "transform",
      actorId: sandboxBuild.id,
      formId: "megaraptor",
      transformationSource: "wild-shape",
    });
    activeHero = state.combatants.find((c) => c.id === sandboxBuild.id)!;
    expect(activeHero.size).toBe("large");
    expect(activeHero.activeTransformation?.activationId).toBe(activationId);
    expect(activeHero.activeTransformation?.formRevision).toBe(2);
    expect(activeHero.wildShapeUsesRemaining).toBe(2);
    expect(activeHero.maxHp).toBe(137);

    // Rodada 4: Reverte à forma natural — restauração exata sem drift!
    state = applyAction(state, { type: "end-turn", actorId: sandboxBuild.id });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-sandbox-1" });
    state = applyAction(state, { type: "revert-form", actorId: sandboxBuild.id });
    activeHero = state.combatants.find((c) => c.id === sandboxBuild.id)!;
    expect(activeHero.activeTransformation).toBeUndefined();
    expect(activeHero.size).toBe("medium");
    expect(activeHero.reachFeet).toBe(5);
    expect(activeHero.abilities.str).toBe(20); // Cinto +4 FOR restaurado
    expect(activeHero.maxHp).toBe(111);

    // (g) Prova final de isolamento: ZERO write-back na ficha oficial da campanha!
    expect(computeHeroSourceRevision(claimedBuild)).toBe(officialRevisionBefore);
    expect(JSON.stringify(claimedBuild)).toBe(officialSnapshotBefore);
  });
});
