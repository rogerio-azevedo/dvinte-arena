import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  alignmentRestrictionForBuild,
  prestigeAlignmentConflictsForBuild,
  replaceAlignment,
} from "@/lib/game/alignment";
import { defaultSpellsForClass, validateBuild } from "@/lib/game/build-character";
import {
  stripServerManagedCampaignSettings,
  type GmPrestigeAlignmentExceptionRecord,
} from "@/lib/game/gm-campaign/prestige-alignment-exception";
import { gmCampaignSettingsSchema } from "@/lib/game/gm-campaign/schemas";
import { DEFAULT_GM_CAMPAIGN_SETTINGS, type GmCampaignSettings } from "@/lib/game/gm-campaign/types";
import { checkPrestigeRequirements } from "@/lib/game/multiclass";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { validateRosterBuildForBinding } from "./hero-binding-store";
import {
  applyAlignmentExceptionsOnHeroBind,
  computeAlignmentExceptionRelevantHash,
  computeAlignmentExceptionDigest,
  computeRosterBuildFullHash,
  resolveVerifiedExceptionsForCampaignHero,
  resolveVerifiedExceptionsForRosterBinding,
  revokeHeroAlignmentExceptionsOnUnlink,
  verifyAlignmentExceptionRecord,
} from "./prestige-alignment-exception";

const CAMPAIGN_A = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN_B = "22222222-2222-4222-8222-222222222222";
const GM_USER = "gm-user-1";
const DIEGO_USER = "player-diego";
const OTHER_USER = "player-other";
const ROSTER_ID = "33333333-3333-4333-8333-333333333333";
const HERO_ID = "44444444-4444-4444-8444-444444444444";

/**
 * Fixture fiel ao caso de Ramza Beoulve (nível 13: Clérigo 3 / Inquisidor da Igreja 3 /
 * Servo Radiante de Pelor 6 / Contemplativo 1, tendência NB, divindade Pelor) usando
 * exclusivamente regras oficiais e sem mutar dados reais de produção.
 */
function makeRamzaFixture(overrides?: Partial<CharacterBuild>): CharacterBuild {
  const baseScores = { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 11 };
  const base: CharacterBuild = {
    id: ROSTER_ID,
    name: "Ramza Fixture",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 3 },
      { classId: "church-inquisitor", level: 3 },
      { classId: "radiant-servant-of-pelor", level: 6 },
      { classId: "contemplative", level: 1 },
    ],
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing", "domain:glory", "domain:good"],
    pointBuyBudget: 25,
    abilityMethod: "point-buy",
    baseScores,
    levelScores: { wis: 3 },
    skillRanks: {
      "knowledge-religion": 16,
      "knowledge-arcana": 5,
      "sense-motive": 4,
      heal: 5,
      spellcraft: 4,
      concentration: 10,
    },
    feats: ["extra-turning", "toughness", "iron-will", "great-fortitude", "improved-initiative", "lightning-reflexes"],
    weaponId: "mace",
    armorId: "chain-shirt",
    shieldId: "heavy-steel",
    spells: defaultSpellsForClass("cleric", 13, baseScores.wis + 3),
    gmApprovedRituals: ["contemplative-divine-contact"],
    xp: 78_000,
    goldCp: 10_000,
    ...overrides,
  };
  return base;
}

function makeSignedRecord(
  build: CharacterBuild,
  overrides?: Partial<Omit<GmPrestigeAlignmentExceptionRecord, "approvalDigest">>,
): GmPrestigeAlignmentExceptionRecord {
  const prestigeClassId = overrides?.prestigeClassId ?? "church-inquisitor";
  const unsigned: Omit<GmPrestigeAlignmentExceptionRecord, "approvalDigest"> = {
    version: 1,
    id: randomUUID(),
    campaignId: CAMPAIGN_A,
    targetUserId: DIEGO_USER,
    rosterId: ROSTER_ID,
    heroId: null,
    prestigeClassId,
    allowedAlignment: build.alignment,
    rosterRevision: 2,
    heroRevision: null,
    sheetHash: computeAlignmentExceptionRelevantHash(build, prestigeClassId),
    fullSheetHash: computeRosterBuildFullHash(build),
    reason: "Exceção individual concedida pelo Mestre para composição de Ramza NB.",
    grantedByUserId: GM_USER,
    grantedAt: "2026-12-25T20:00:00.000Z",
    status: "active",
    revokedAt: null,
    revokedByUserId: null,
    revokeReason: null,
    boundAt: null,
    boundAuditId: null,
    ...overrides,
  };
  return {
    ...unsigned,
    approvalDigest: computeAlignmentExceptionDigest(unsigned),
  };
}

describe("Política server-side de exceção individual de tendência (Classes de Prestígio)", () => {
  it("rejeita NB + Inquisidor da Igreja por padrão na validação global, pré-requisitos e vínculo", () => {
    const ramza = makeRamzaFixture();

    // Validação global estrita sem exceção
    expect(alignmentRestrictionForBuild(ramza, "NB")).toContain("Inquisidor da Igreja");
    expect(validateBuild(ramza)).toContain(
      "Inquisidor da Igreja exige tendência Leal e Bom ou Leal e Neutro.",
    );
    expect(replaceAlignment(ramza, "NB").ok).toBe(false);

    // Pré-requisitos da classe de prestígio rejeitam NB sem exceção
    const preEntry = makeRamzaFixture({
      level: 3,
      classes: [{ classId: "cleric", level: 3 }],
    });
    const reqDefault = checkPrestigeRequirements(preEntry, "church-inquisitor");
    expect(reqDefault.eligible).toBe(false);
    expect(reqDefault.missing.some((m) => m.includes("Leal e Bom ou Leal e Neutro"))).toBe(true);

    // validateRosterBuildForBinding bloqueia EXCLUSIVAMENTE a tendência do Inquisidor
    const bindingCheck = validateRosterBuildForBinding(ramza, CAMPAIGN_A);
    expect(bindingCheck.valid).toBe(false);
    expect(bindingCheck.code).toBe("PRESTIGE_ALIGNMENT_CONFLICT");
    expect(bindingCheck.prestigeAlignmentConflicts).toHaveLength(1);
    expect(bindingCheck.prestigeAlignmentConflicts[0]).toMatchObject({
      prestigeClassId: "church-inquisitor",
      actualAlignment: "NB",
    });
    expect(bindingCheck.nonAlignmentErrors).toEqual([]);
  });

  it("permite somente a restrição de tendência do Inquisidor no contexto exato autorizado pelo GM", () => {
    const ramza = makeRamzaFixture();
    const record = makeSignedRecord(ramza);
    const settings: GmCampaignSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      prestigeAlignmentExceptions: [record],
    };

    const resolved = resolveVerifiedExceptionsForRosterBinding({
      settings,
      campaignId: CAMPAIGN_A,
      targetUserId: DIEGO_USER,
      rosterId: ROSTER_ID,
      rosterRevision: 2,
      build: ramza,
    });
    expect(resolved.verified).toEqual([
      { prestigeClassId: "church-inquisitor", allowedAlignment: "NB" },
    ]);

    const check = validateRosterBuildForBinding(ramza, CAMPAIGN_A, {
      approvedPrestigeAlignmentExceptions: resolved.verified,
      appliedAlignmentExceptions: resolved.summaries,
    });
    expect(check.valid).toBe(true);
    expect(check.errors).toEqual([]);
    expect(check.prestigeAlignmentConflicts).toEqual([]);
    expect(check.appliedAlignmentExceptions).toHaveLength(1);

    // Global continua rejeitando exatamente o mesmo objeto sem opções
    expect(validateBuild(ramza).length).toBeGreaterThan(0);
    expect(alignmentRestrictionForBuild(ramza, "NB")).not.toBeNull();
  });

  it("rejeita outro jogador, outra campanha, outro roster, outra tendência, outra classe e classe base", () => {
    const ramza = makeRamzaFixture();
    const record = makeSignedRecord(ramza);
    const settings: GmCampaignSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      prestigeAlignmentExceptions: [record],
    };

    // Outro jogador na mesma campanha
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings,
        campaignId: CAMPAIGN_A,
        targetUserId: OTHER_USER,
        rosterId: ROSTER_ID,
        rosterRevision: 2,
        build: ramza,
      }).verified,
    ).toEqual([]);

    // Outra campanha
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings,
        campaignId: CAMPAIGN_B,
        targetUserId: DIEGO_USER,
        rosterId: ROSTER_ID,
        rosterRevision: 2,
        build: ramza,
      }).verified,
    ).toEqual([]);

    // Outro rosterId
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings,
        campaignId: CAMPAIGN_A,
        targetUserId: DIEGO_USER,
        rosterId: randomUUID(),
        rosterRevision: 2,
        build: ramza,
      }).verified,
    ).toEqual([]);

    // Outra tendência (CB)
    const ramzaCb = makeRamzaFixture({ alignment: "CB" });
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings,
        campaignId: CAMPAIGN_A,
        targetUserId: DIEGO_USER,
        rosterId: ROSTER_ID,
        rosterRevision: 2,
        build: ramzaCb,
      }).verified,
    ).toEqual([]);

    // Outra classe de prestígio (Assassin exige Maligna) continua bloqueada mesmo com exceção do Inquisidor
    const withAssassin = makeRamzaFixture({
      level: 14,
      classes: [...ramza.classes!, { classId: "assassin", level: 1 }],
    });
    const assassinConflicts = prestigeAlignmentConflictsForBuild(withAssassin, "NB", {
      approvedPrestigeAlignmentExceptions: [
        { prestigeClassId: "church-inquisitor", allowedAlignment: "NB" },
      ],
    });
    expect(assassinConflicts.map((c) => c.prestigeClassId)).toEqual(["assassin"]);
    expect(
      alignmentRestrictionForBuild(withAssassin, "NB", {
        approvedPrestigeAlignmentExceptions: [
          { prestigeClassId: "church-inquisitor", allowedAlignment: "NB" },
        ],
      }),
    ).toContain("Assassino");

    // Classe base (Paladino exige LB) NUNCA é liberada por exceção de prestígio
    const withPaladin = makeRamzaFixture({
      level: 14,
      classes: [{ classId: "paladin", level: 1 }, ...ramza.classes!],
    });
    expect(
      alignmentRestrictionForBuild(withPaladin, "NB", {
        approvedPrestigeAlignmentExceptions: [
          { prestigeClassId: "church-inquisitor", allowedAlignment: "NB" },
        ],
      }),
    ).toContain("Paladino");
  });

  it("rejeita approval adulterado, edição de revisão/hash, excesso de atributos/magias e revogação", () => {
    const ramza = makeRamzaFixture();
    const validRecord = makeSignedRecord(ramza);

    // 1. Adulteração em qualquer campo falha verificação do digest HMAC
    const tamperedCases: GmPrestigeAlignmentExceptionRecord[] = [
      { ...validRecord, allowedAlignment: "CB" },
      { ...validRecord, targetUserId: OTHER_USER },
      { ...validRecord, campaignId: CAMPAIGN_B },
      { ...validRecord, prestigeClassId: "assassin" },
      { ...validRecord, rosterRevision: 3 },
      { ...validRecord, reason: "Motivo alterado fora do servidor" },
      { ...validRecord, approvalDigest: "0".repeat(64) },
    ];
    for (const tampered of tamperedCases) {
      expect(verifyAlignmentExceptionRecord(tampered)).toBeNull();
      const resolved = resolveVerifiedExceptionsForRosterBinding({
        settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, prestigeAlignmentExceptions: [tampered] },
        campaignId: tampered.campaignId,
        targetUserId: tampered.targetUserId,
        rosterId: tampered.rosterId!,
        rosterRevision: tampered.rosterRevision!,
        build: ramza,
      });
      expect(resolved.verified).toEqual([]);
    }

    // 2. Edição de revisão ou de qualquer campo da ficha no roster invalida a exceção
    const settings: GmCampaignSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      prestigeAlignmentExceptions: [validRecord],
    };
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings,
        campaignId: CAMPAIGN_A,
        targetUserId: DIEGO_USER,
        rosterId: ROSTER_ID,
        rosterRevision: 3, // revisão incrementada!
        build: ramza,
      }).verified,
    ).toEqual([]);

    const editedBuild = makeRamzaFixture({ name: "Ramza Editado" });
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings,
        campaignId: CAMPAIGN_A,
        targetUserId: DIEGO_USER,
        rosterId: ROSTER_ID,
        rosterRevision: 2,
        build: editedBuild, // hash da ficha mudou!
      }).verified,
    ).toEqual([]);

    // 3. Excesso de atributos (32 pts em orçamento 25) continua bloqueado mesmo com exceção válida
    const overStats = makeRamzaFixture({
      baseScores: { str: 14, dex: 14, con: 14, int: 14, wis: 16, cha: 12 },
    });
    const overStatsRecord = makeSignedRecord(overStats);
    const overStatsResolved = resolveVerifiedExceptionsForRosterBinding({
      settings: {
        ...DEFAULT_GM_CAMPAIGN_SETTINGS,
        prestigeAlignmentExceptions: [overStatsRecord],
      },
      campaignId: CAMPAIGN_A,
      targetUserId: DIEGO_USER,
      rosterId: ROSTER_ID,
      rosterRevision: 2,
      build: overStats,
    });
    const overStatsCheck = validateRosterBuildForBinding(overStats, CAMPAIGN_A, {
      approvedPrestigeAlignmentExceptions: overStatsResolved.verified,
    });
    expect(overStatsCheck.valid).toBe(false);
    expect(overStatsCheck.code).toBe("BUILD_VALIDATION_FAILED");
    expect(overStatsCheck.nonAlignmentErrors.some((e) => e.includes("25"))).toBe(true);

    // 4. Excesso/magias inválidas continuam bloqueadas mesmo com exceção válida
    const overSpells = makeRamzaFixture({
      spells: [...ramza.spells, "fireball"],
    });
    const overSpellsRecord = makeSignedRecord(overSpells);
    const overSpellsResolved = resolveVerifiedExceptionsForRosterBinding({
      settings: {
        ...DEFAULT_GM_CAMPAIGN_SETTINGS,
        prestigeAlignmentExceptions: [overSpellsRecord],
      },
      campaignId: CAMPAIGN_A,
      targetUserId: DIEGO_USER,
      rosterId: ROSTER_ID,
      rosterRevision: 2,
      build: overSpells,
    });
    const overSpellsCheck = validateRosterBuildForBinding(overSpells, CAMPAIGN_A, {
      approvedPrestigeAlignmentExceptions: overSpellsResolved.verified,
    });
    expect(overSpellsCheck.valid).toBe(false);
    expect(overSpellsCheck.code).toBe("BUILD_VALIDATION_FAILED");
    expect(overSpellsCheck.nonAlignmentErrors.some((e) => e.includes("magia"))).toBe(true);

    // 5. Revogação desativa imediatamente
    const revokedRecord = makeSignedRecord(ramza, {
      status: "revoked",
      revokedAt: "2026-12-25T20:10:00.000Z",
      revokedByUserId: GM_USER,
      revokeReason: "Revogada pelo Mestre",
    });
    expect(verifyAlignmentExceptionRecord(revokedRecord)?.status).toBe("revoked");
    expect(
      resolveVerifiedExceptionsForRosterBinding({
        settings: {
          ...DEFAULT_GM_CAMPAIGN_SETTINGS,
          prestigeAlignmentExceptions: [revokedRecord],
        },
        campaignId: CAMPAIGN_A,
        targetUserId: DIEGO_USER,
        rosterId: ROSTER_ID,
        rosterRevision: 2,
        build: ramza,
      }).verified,
    ).toEqual([]);
  });

  it("segue a ficha viva na campanha (level-up compatível ok; alteração relevante ou revogação invalida) e nunca vaza via settings schema", () => {
    const ramza = makeRamzaFixture();
    const preBindRecord = makeSignedRecord(ramza);
    const initialSettings: GmCampaignSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      prestigeAlignmentExceptions: [preBindRecord],
    };

    // Transição de vínculo anexa exceção ao novo heroId e encerra exceção de herói anterior arquivado
    const oldHeroId = randomUUID();
    const oldHeroRecord = makeSignedRecord(ramza, {
      heroId: oldHeroId,
      rosterId: null,
      rosterRevision: null,
      heroRevision: 1,
    });
    const bound = applyAlignmentExceptionsOnHeroBind({
      settings: {
        ...initialSettings,
        prestigeAlignmentExceptions: [preBindRecord, oldHeroRecord],
      },
      appliedExceptionIds: [preBindRecord.id],
      newHeroId: HERO_ID,
      newHeroRevision: 1,
      previousHeroId: oldHeroId,
      actorUserId: GM_USER,
      auditId: randomUUID(),
      nowIso: "2026-12-25T20:05:00.000Z",
    });
    expect(bound.changed).toBe(true);

    // Herói antigo (arquivado) teve exceção encerrada
    expect(
      resolveVerifiedExceptionsForCampaignHero({
        settings: bound.settings,
        campaignId: CAMPAIGN_A,
        ownerUserId: DIEGO_USER,
        heroId: oldHeroId,
        build: { ...ramza, id: oldHeroId, ownerId: DIEGO_USER },
      }).verified,
    ).toEqual([]);

    // Novo herói vivo mantém a exceção em jogabilidade normal e level-up de Contemplativo 1 -> 2
    const liveRamza: CharacterBuild = {
      ...ramza,
      id: HERO_ID,
      ownerId: DIEGO_USER,
      xp: 95_000,
      goldCp: 25_000,
    };
    const liveResolved = resolveVerifiedExceptionsForCampaignHero({
      settings: bound.settings,
      campaignId: CAMPAIGN_A,
      ownerUserId: DIEGO_USER,
      heroId: HERO_ID,
      build: liveRamza,
    });
    expect(liveResolved.verified).toEqual([
      { prestigeClassId: "church-inquisitor", allowedAlignment: "NB" },
    ]);

    const leveled = applyClassLevelCommand(
      liveRamza,
      { action: "add-level", classId: "contemplative" },
      { approvedPrestigeAlignmentExceptions: liveResolved.verified },
    );
    expect(leveled.ok).toBe(true);
    if (leveled.ok) {
      const postLevelResolved = resolveVerifiedExceptionsForCampaignHero({
        settings: bound.settings,
        campaignId: CAMPAIGN_A,
        ownerUserId: DIEGO_USER,
        heroId: HERO_ID,
        build: leveled.build,
      });
      expect(postLevelResolved.verified).toHaveLength(1);
    }

    // Alteração relevante (mudar divindade ou atributos base ou tendência) invalida a exceção
    const changedDeity = { ...liveRamza, deityId: "heironeous" };
    expect(
      resolveVerifiedExceptionsForCampaignHero({
        settings: bound.settings,
        campaignId: CAMPAIGN_A,
        ownerUserId: DIEGO_USER,
        heroId: HERO_ID,
        build: changedDeity,
      }).verified,
    ).toEqual([]);

    const changedBaseScores = {
      ...liveRamza,
      baseScores: { ...liveRamza.baseScores, str: 12, int: 10 },
    };
    expect(
      resolveVerifiedExceptionsForCampaignHero({
        settings: bound.settings,
        campaignId: CAMPAIGN_A,
        ownerUserId: DIEGO_USER,
        heroId: HERO_ID,
        build: changedBaseScores,
      }).verified,
    ).toEqual([]);

    // Desvínculo encerra exceções ativas do herói
    const unlinked = revokeHeroAlignmentExceptionsOnUnlink({
      settings: bound.settings,
      heroId: HERO_ID,
      actorUserId: GM_USER,
      nowIso: "2026-12-25T20:20:00.000Z",
    });
    expect(unlinked.changed).toBe(true);
    expect(
      resolveVerifiedExceptionsForCampaignHero({
        settings: unlinked.settings,
        campaignId: CAMPAIGN_A,
        ownerUserId: DIEGO_USER,
        heroId: HERO_ID,
        build: liveRamza,
      }).verified,
    ).toEqual([]);

    // Schema público de settings descarta qualquer tentativa de injeção pelo cliente
    const parsedFromClient = gmCampaignSettingsSchema.parse({
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      prestigeAlignmentExceptions: [preBindRecord],
    } as unknown);
    expect("prestigeAlignmentExceptions" in parsedFromClient).toBe(false);
    expect(
      "prestigeAlignmentExceptions" in stripServerManagedCampaignSettings(bound.settings),
    ).toBe(false);
  });
});
