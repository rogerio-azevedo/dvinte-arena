import { describe, expect, test } from "vitest";
import { equipmentForSave } from "@/lib/game/equipment-guard";
import { combatantFromBuild, summarizeBuild, validateBuild } from "@/lib/game/build-character";
import {
  buildLegacyImportAudit,
  effectiveMaxHpWithLegacy,
  legacyImportBlueprintSchema,
  rolledHitPointsBounds,
  validateLegacyImportBuild,
} from "./legacy-import";
import type { CharacterBuild } from "./types";

const baseSummitLike: CharacterBuild = {
  id: "legacy-test-1",
  name: "Teste Metamorfo Legado",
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
  skillRanks: {},
  feats: [],
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  gear: { waist: "belt-giant-strength-4" },
  spells: [],
  xp: 78_000,
};

describe("Contrato compartilhado de importação legada GM (lib/rules/legacy-import)", () => {
  test("calcula faixa plausível de PV rolados e preserva delta histórico sem drift ao variar CON", () => {
    // 13 níveis de d8 com CON +2: min = 13*(1+2)=39, max = 13*(8+2)=130; média SRD = 8+2 + 12*(5+2) = 94
    const bounds = rolledHitPointsBounds(baseSummitLike, 2, 0);
    expect(bounds).toEqual({ minHp: 39, maxHp: 130 });

    const audit = buildLegacyImportAudit(
      legacyImportBlueprintSchema.parse({
        sourceSystem: "dvinte-legacy",
        sourceRef: "characterview/synthetic-9",
        abilityPolicy: "legacy-declared",
        abilityAuditNote: "Atributos rolados na mesa legada (acima do teto de 32 pts).",
        historicalMaxHp: 111,
        hpDivergenceReason: "PV rolados por nível no sistema legado (111 vs. média SRD 94).",
        allowIncompleteChoices: true,
        pendingReviewItems: [
          { area: "feats", summary: "Talentos originais não informados no legado." },
        ],
      }),
      { userId: "gm-1", campaignId: "camp-1", authorizedAt: "2026-12-24T18:00:00.000Z" },
      94,
    );

    expect(audit.canonicalMaxHp).toBe(94);
    expect(audit.historicalMaxHp).toBe(111);
    expect(audit.hpDivergence).toBe(17);

    // Em CON +2: 94 + 17 = 111
    expect(effectiveMaxHpWithLegacy({ legacyImport: audit }, 94)).toEqual({
      hp: 111,
      canonicalHp: 94,
      hpDivergence: 17,
      isHistorical: true,
    });
    // Se CON subir +4 (+2/DV = +26 PV, ex.: Corpo Mórfico): 120 + 17 = 137 (111 + 26)
    expect(effectiveMaxHpWithLegacy({ legacyImport: audit }, 120).hp).toBe(137);

    const withAudit: CharacterBuild = { ...baseSummitLike, legacyImport: audit };
    expect(validateBuild(withAudit)).toEqual([]);

    const summary = summarizeBuild(withAudit);
    expect(summary.hp).toBe(111);
    expect(summary.canonicalHp).toBe(94);
    expect(summary.hpDivergence).toBe(17);
    expect(summary.scores.str).toBe(20); // 16 + 4 do Cinto da Força do Gigante +4
    expect(summary.druidWildShapePerDay).toBe(3);

    const combatant = combatantFromBuild(withAudit, { x: 0, y: 0 });
    expect(combatant.maxHp).toBe(111);
  });

  test("rejeita PV impossíveis, divergência sem justificativa, atributo base > 18 e allowIncompleteChoices sem pendências", () => {
    const baseAudit = buildLegacyImportAudit(
      legacyImportBlueprintSchema.parse({
        sourceSystem: "dvinte-legacy",
        abilityPolicy: "legacy-declared",
        abilityAuditNote: "Rolagem legada da campanha.",
        historicalMaxHp: 250, // impossível para 13d8+26 (teto 130)
        hpDivergenceReason: "Teste fora do limite.",
        allowIncompleteChoices: true,
        pendingReviewItems: [],
      }),
      { userId: "gm-1", campaignId: "camp-1" },
      94,
    );

    const errs = validateLegacyImportBuild(
      {
        ...baseSummitLike,
        baseScores: { ...baseSummitLike.baseScores, str: 19 }, // > 18 proibido na base
        legacyImport: baseAudit,
      },
      94,
      2,
      0,
    );

    expect(errs.some((e) => e.includes("faixa legal 3–18"))).toBe(true);
    expect(errs.some((e) => e.includes("fora da faixa plausível"))).toBe(true);
    expect(errs.some((e) => e.includes("pendingReviewItems"))).toBe(true);

    // Divergência de PV sem hpDivergenceReason
    const noReasonAudit = buildLegacyImportAudit(
      legacyImportBlueprintSchema.parse({
        sourceSystem: "dvinte-legacy",
        abilityPolicy: "legacy-declared",
        abilityAuditNote: "Rolagem legada da campanha.",
        historicalMaxHp: 111,
        pendingReviewItems: [],
      }),
      { userId: "gm-1", campaignId: "camp-1" },
      94,
    );
    const reasonErrs = validateLegacyImportBuild(
      { ...baseSummitLike, legacyImport: noReasonAudit },
      94,
      2,
      0,
    );
    expect(reasonErrs.some((e) => e.includes("hpDivergenceReason"))).toBe(true);
  });

  test("bloqueia criação de importação legada por jogador em equipmentForSave e preserva auditoria read-only em edições", () => {
    const audit = buildLegacyImportAudit(
      legacyImportBlueprintSchema.parse({
        sourceSystem: "dvinte-legacy",
        abilityPolicy: "legacy-declared",
        abilityAuditNote: "Autorizado pelo Mestre.",
        pendingReviewItems: [{ area: "feats", summary: "Talentos pendentes." }],
      }),
      { userId: "gm-1", campaignId: "camp-1" },
      94,
    );
    const imported: CharacterBuild = { ...baseSummitLike, legacyImport: audit };

    // Criação direta por jogador (existing = null) é bloqueada!
    const createAttempt = equipmentForSave(null, imported);
    expect(createAttempt.ok).toBe(false);
    if (!createAttempt.ok) {
      expect(createAttempt.error).toContain("Mestre");
    }

    // Edição posterior de herói já importado preserva legacyImport intacto (jogador não pode adulterar ou apagar)
    const tamperedIncoming: CharacterBuild = {
      ...imported,
      legacyImport: undefined,
      abilityMethod: "point-buy",
    };
    const editResult = equipmentForSave(imported, tamperedIncoming);
    expect(editResult.ok).toBe(true);
    if (editResult.ok) {
      expect(editResult.build.abilityMethod).toBe("gm-legacy-import");
      expect(editResult.build.legacyImport).toEqual(audit);
    }
  });
});
