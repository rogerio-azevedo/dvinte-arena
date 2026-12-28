import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  DIVINE_WORD_EFFECT_DEFINITIONS,
  DIVINE_WORD_MATRIX,
  DIVINE_WORD_SPECS,
  DIVINE_WORD_SPELL_IDS,
  R4_DIVINE_WORDS_CONTRACT_VERSION,
  alignmentMatchesDescriptor,
  classifyDivineWordHdBand,
  evaluateCastEligibility,
  isAlignmentOpposedToDescriptor,
  isClericAlignmentCompatibleWithDeity,
  planDivineWordCast,
  projectDivineWordProposalForAudience,
  projectDivineWordResolutionForAudience,
  replayDivineWordCast,
  resolveDivineWordProposal,
  type DivineWordCastRequest,
  type DivineWordCasterInput,
  type DivineWordSpellId,
  type DivineWordTargetInput,
} from "./index";

function makeSyntheticCaster(
  overrides: Partial<DivineWordCasterInput> = {},
): DivineWordCasterInput {
  return {
    actorId: "caster-synth-1",
    labelPt: "Clérigo Sintético",
    team: "party",
    alignment: "LB",
    deity: {
      status: "worships-deity",
      deityId: "deity-synth-law-good",
      deityLabelPt: "Divindade Sintética da Ordem",
      alignment: "LB",
      grantedDomains: ["domain:law", "domain:good", "domain:inquisition"],
    },
    effectiveCasterLevel: 15,
    effectiveSpellLevel: 7,
    spellSaveDc: 22,
    srPenetrationBonus: 0,
    canSpeak: true,
    inSilenceZone: false,
    hitDice: 15,
    creatureType: "humanoid",
    canHear: true,
    isDeafened: false,
    spellResistance: { kind: "none" },
    willSaveBonus: 12,
    ...overrides,
  };
}

function makeSyntheticTarget(
  overrides: Partial<DivineWordTargetInput> = {},
): DivineWordTargetInput {
  return {
    actorId: "target-synth-1",
    labelPt: "Alvo Sintético",
    team: "enemies",
    isAllyOfCaster: false,
    distanceFeet: 20,
    hasLineOfEffect: true,
    alignment: "CN",
    hitDice: 10,
    creatureType: "humanoid",
    homePlaneId: "material",
    canHear: true,
    isDeafened: false,
    inSilenceZone: false,
    spellResistance: { kind: "none" },
    willSaveBonus: 6,
    ...overrides,
  };
}

function makeSyntheticRequest(
  overrides: Partial<DivineWordCastRequest> = {},
): DivineWordCastRequest {
  return {
    proposalId: "prop-synth-001",
    authority: "host-authoritative",
    spellId: "dictum",
    castingSource: {
      kind: "cleric-list",
      listOrDomainId: "cleric",
      casterMaxSpellCircle: 7,
    },
    caster: makeSyntheticCaster(),
    planarContext: {
      currentPlaneId: "material",
      currentPlaneIsTransitive: false,
      casterHomePlaneId: "material",
    },
    targets: [makeSyntheticTarget()],
    ...overrides,
  };
}

describe("R4-A Palavras Divinas — fontes primárias SRD/PHB, matriz e guardrails", () => {
  it("define exatamente os 4 IDs canônicos sem descritor [Death], sem promoção de badge e sem conjuração ativa", () => {
    expect(DIVINE_WORD_SPELL_IDS).toEqual([
      "dictum",
      "holy-word",
      "blasphemy",
      "word-of-chaos",
    ]);
    expect(DIVINE_WORD_MATRIX).toHaveLength(4);

    for (const id of DIVINE_WORD_SPELL_IDS) {
      const spec = DIVINE_WORD_SPECS[id];
      const row = DIVINE_WORD_MATRIX.find((r) => r.spellId === id);
      expect(row).toBeDefined();
      expect(spec.hasDeathDescriptor).toBe(false);
      expect((spec.descriptors as readonly string[]).includes("death")).toBe(false);
      expect(spec.rangeFeet).toBe(40);
      expect(spec.areaRadiusFeet).toBe(40);
      expect(spec.areaShape).toBe("spread");
      expect(spec.components.verbal).toBe(true);
      expect(spec.levelsByList.cleric).toBe(7);
      expect(spec.mainEffectsSavingThrow).toBe("none");
      expect(spec.banishmentSavingThrow.save).toBe("will");
      expect(spec.banishmentSavingThrow.penalty).toBe(-4);
      expect(spec.banishmentSavingThrow.returnLockoutHours).toBe(24);
      expect(spec.banishmentIndependentOfHearing).toBe(true);
      expect(row!.catalogSupportBadge).toBe("reference");
      expect(row!.badgePromotedInR4A).toBe(false);
      expect(row!.runtimeCastingActivatedInR4A).toBe(false);
    }

    // Domínios do catálogo verificados
    expect(DIVINE_WORD_SPECS.dictum.levelsByList).toEqual({
      cleric: 7,
      "domain:law": 7,
      "domain:inquisition": 7,
    });
    expect(DIVINE_WORD_SPECS["holy-word"].levelsByList).toEqual({
      cleric: 7,
      "domain:good": 7,
    });
    expect(DIVINE_WORD_SPECS.blasphemy.levelsByList).toEqual({
      cleric: 7,
      "domain:evil": 7,
    });
    expect(DIVINE_WORD_SPECS["word-of-chaos"].levelsByList).toEqual({
      cleric: 7,
      "domain:chaos": 7,
    });

    // Variantes de audição preservadas fielmente (sem unificação artificial)
    expect(DIVINE_WORD_SPECS.dictum.requiresHearingForMainEffects).toBe(false);
    expect(DIVINE_WORD_SPECS.blasphemy.requiresHearingForMainEffects).toBe(false);
    expect(DIVINE_WORD_SPECS["holy-word"].requiresHearingForMainEffects).toBe(true);
    expect(DIVINE_WORD_SPECS["word-of-chaos"].requiresHearingForMainEffects).toBe(true);

    // Durações exatas SRD 3.5 (incluindo Holy Word blinded = 2d4 rodadas, não errata Devir 1d4)
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.deafened.duration).toMatchObject({
      kind: "rolled",
      unit: "rounds",
      dice: "1d4",
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.slowed.duration).toMatchObject({
      kind: "rolled",
      unit: "rounds",
      dice: "2d4",
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.blinded.duration).toMatchObject({
      kind: "rolled",
      unit: "rounds",
      dice: "2d4",
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.dazed.duration).toMatchObject({
      kind: "fixed",
      unit: "rounds",
      fixedValue: 1,
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.stunned.duration).toMatchObject({
      kind: "fixed",
      unit: "rounds",
      fixedValue: 1,
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.weakened.duration).toMatchObject({
      kind: "rolled",
      unit: "rounds",
      dice: "2d4",
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.weakened.magnitudeDice).toBe("2d6");
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.paralyzed.duration).toMatchObject({
      kind: "rolled",
      unit: "minutes",
      dice: "1d10",
    });
    expect(DIVINE_WORD_EFFECT_DEFINITIONS.confused).toMatchObject({
      mindAffecting: true,
      enchantmentSubEffect: true,
      duration: { kind: "rolled", unit: "minutes", dice: "1d10" },
    });
  });

  it("não contém nenhum uso de Math.random nem referências a fichas reais no código-fonte de r4-divine-words", () => {
    const dir = __dirname;
    const tsFiles = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(tsFiles.length).toBeGreaterThanOrEqual(7);
    for (const file of tsFiles) {
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      const withoutComments = content
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(withoutComments).not.toMatch(/\bMath\.random\b/);
      expect(content).not.toMatch(/\b(?:Ramza|Summit|Valandil)\b/i);
    }

    const specMd = fs.readFileSync(path.join(dir, "SPEC.md"), "utf8");
    expect(specMd).not.toMatch(/\b(?:Ramza|Summit|Valandil)\b/i);

    // Garante em tempo de execução que Math.random nunca é invocado
    const randomSpy = vi.spyOn(Math, "random");
    try {
      const prop = planDivineWordCast(makeSyntheticRequest());
      resolveDivineWordProposal(prop, {
        variableRolls: {
          "dur:target-synth-1:paralyzed": { total: 4 },
          "dur:target-synth-1:slowed": { total: 5 },
          "dur:target-synth-1:deafened": { total: 2 },
        },
      });
      expect(randomSpy).not.toHaveBeenCalled();
    } finally {
      randomSpy.mockRestore();
    }
  });
});

describe("R4-A — Limites de DV reais (0, frações, NC-10, NC-5, NC-1, NC, NC+1)", () => {
  it("classifica exatamente DV reais e fracionários sem truncar e rejeita DV <= 0 / NaN", () => {
    expect(classifyDivineWordHdBand(undefined, 13)).toBeNull();
    expect(classifyDivineWordHdBand(0, 13)).toBeNull();
    expect(classifyDivineWordHdBand(-2, 13)).toBeNull();
    expect(classifyDivineWordHdBand(Number.NaN, 13)).toBeNull();

    // NC = 13: limites exatos
    expect(classifyDivineWordHdBand(14, 13)).toBe("gt-cl");
    expect(classifyDivineWordHdBand(13.5, 13)).toBe("gt-cl");
    expect(classifyDivineWordHdBand(13, 13)).toBe("eq-cl-band");
    expect(classifyDivineWordHdBand(12.5, 13)).toBe("eq-cl-band");
    expect(classifyDivineWordHdBand(12, 13)).toBe("lte-cl-minus-1");
    expect(classifyDivineWordHdBand(9, 13)).toBe("lte-cl-minus-1");
    expect(classifyDivineWordHdBand(8, 13)).toBe("lte-cl-minus-5");
    expect(classifyDivineWordHdBand(4, 13)).toBe("lte-cl-minus-5");
    expect(classifyDivineWordHdBand(3, 13)).toBe("lte-cl-minus-10");
    expect(classifyDivineWordHdBand(0.5, 13)).toBe("lte-cl-minus-10");
    expect(classifyDivineWordHdBand(0.25, 13)).toBe("lte-cl-minus-10");

    // Fronteira crítica NC = 10 (NC - 10 === 0): 0.5 DV e 0.25 DV NÃO caem em <= NC-10!
    expect(classifyDivineWordHdBand(0.5, 10)).toBe("lte-cl-minus-5");
    expect(classifyDivineWordHdBand(0.25, 10)).toBe("lte-cl-minus-5");
    // NC = 11 (NC - 10 === 1): 0.5 DV e 1 DV caem em <= NC-10!
    expect(classifyDivineWordHdBand(0.5, 11)).toBe("lte-cl-minus-10");
    expect(classifyDivineWordHdBand(1, 11)).toBe("lte-cl-minus-10");
    // NC = 1: 0.5 DV cai em eq-cl-band (0 < 0.5 <= 1)
    expect(classifyDivineWordHdBand(0.5, 1)).toBe("eq-cl-band");
  });

  it("DV === 0 dispara adjudicação explícita sem gastar recurso nem enfileirar rolagens (nunca mata silenciosamente)", () => {
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        targets: [makeSyntheticTarget({ actorId: "zero-hd", hitDice: 0 })],
      }),
    );

    expect(proposal.status).toBe("requires-adjudication");
    expect(proposal.resourceCommitment.mustNotSpendResources).toBe(true);
    expect(proposal.phasePlan.phase1SpellResistance).toHaveLength(0);
    expect(proposal.phasePlan.phase2BanishmentWillSaves).toHaveLength(0);
    expect(proposal.phasePlan.phase3VariableRolls).toHaveLength(0);
    const t = proposal.targets.find((x) => x.actorId === "zero-hd")!;
    expect(t.status).toBe("requires-adjudication");
    expect(t.issues.some((i) => i.code === "invalid-non-positive-hit-dice")).toBe(true);
  });

  it("DV = NC + 1 torna o alvo imune ao pacote principal E ao banimento extraplanar (sem RM nem Vontade)", () => {
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        caster: makeSyntheticCaster({ effectiveCasterLevel: 14 }),
        targets: [
          makeSyntheticTarget({
            actorId: "high-hd-fiend",
            alignment: "CM",
            hitDice: 15,
            creatureType: "outsider",
            homePlaneId: "abyss",
            spellResistance: { kind: "value", value: 25 },
          }),
        ],
      }),
    );

    expect(proposal.status).toBe("ready-for-resolution");
    const target = proposal.targets.find((t) => t.actorId === "high-hd-fiend")!;
    expect(target.status).toBe("unaffected");
    expect(target.unaffectedReasonCode).toBe("hd-exceeds-caster-level");
    expect(target.banishment.status).toBe("not-applicable");
    expect(proposal.phasePlan.phase1SpellResistance).toHaveLength(0);
    expect(proposal.phasePlan.phase2BanishmentWillSaves).toHaveLength(0);
  });
});

describe("R4-A — Alinhamento clerical, divindade, neutralidade e domínios", () => {
  it("valida corretamente que neutralidade no eixo NÃO é oposição automática ao descritor", () => {
    expect(isAlignmentOpposedToDescriptor("NB", "lawful")).toBe(false);
    expect(isAlignmentOpposedToDescriptor("N", "lawful")).toBe(false);
    expect(isAlignmentOpposedToDescriptor("NM", "lawful")).toBe(false);
    expect(isAlignmentOpposedToDescriptor("CB", "lawful")).toBe(true);
    expect(isAlignmentOpposedToDescriptor("CN", "lawful")).toBe(true);
    expect(isAlignmentOpposedToDescriptor("CM", "lawful")).toBe(true);

    expect(isAlignmentOpposedToDescriptor("LN", "good")).toBe(false);
    expect(isAlignmentOpposedToDescriptor("LM", "good")).toBe(true);
    expect(isAlignmentOpposedToDescriptor("LN", "evil")).toBe(false);
    expect(isAlignmentOpposedToDescriptor("LB", "evil")).toBe(true);
    expect(isAlignmentOpposedToDescriptor("NB", "chaotic")).toBe(false);
    expect(isAlignmentOpposedToDescriptor("LB", "chaotic")).toBe(true);

    // Porém domínio de tendência exige correspondência exata no eixo
    expect(alignmentMatchesDescriptor("NB", "lawful")).toBe(false);
    expect(alignmentMatchesDescriptor("LB", "lawful")).toBe(true);
  });

  it("permite clérigo NB de divindade NB conjurar Dictum via lista Clérigo 7, mas bloqueia via domain:law", () => {
    const legalClericList = evaluateCastEligibility(
      makeSyntheticRequest({
        spellId: "dictum",
        castingSource: { kind: "cleric-list", listOrDomainId: "cleric", casterMaxSpellCircle: 7 },
        caster: makeSyntheticCaster({
          alignment: "NB",
          deity: { status: "worships-deity", alignment: "NB", grantedDomains: ["domain:good"] },
        }),
      }),
      DIVINE_WORD_SPECS.dictum,
    );
    expect(legalClericList.status).toBe("legal");
    expect(legalClericList.alignmentCheckSummaryPt).toContain("neutralidade não é oposição");

    const blockedAlignmentDomain = evaluateCastEligibility(
      makeSyntheticRequest({
        spellId: "dictum",
        castingSource: {
          kind: "cleric-domain",
          listOrDomainId: "domain:law",
          authorizedDomains: ["domain:law"],
          casterMaxSpellCircle: 7,
        },
        caster: makeSyntheticCaster({
          alignment: "NB",
          deity: { status: "worships-deity", alignment: "LB", grantedDomains: ["domain:law"] },
        }),
      }),
      DIVINE_WORD_SPECS.dictum,
    );
    expect(blockedAlignmentDomain.status).toBe("blocked");
    expect(
      blockedAlignmentDomain.issues.some((i) => i.code === "cleric-alignment-domain-mismatch"),
    ).toBe(true);
  });

  it("bloqueia conjuração quando tendência do clérigo OU da divindade é oposta ao descritor", () => {
    // Clérigo NB (neutro em Ordem/Caos), mas divindade CB (Caótica -> oposta a [Leal])
    const opposedDeity = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        caster: makeSyntheticCaster({
          alignment: "NB",
          deity: { status: "worships-deity", alignment: "CB" },
        }),
      }),
    );
    expect(opposedDeity.status).toBe("blocked");
    expect(
      opposedDeity.issues.some((i) => i.code === "deity-alignment-opposed-to-descriptor"),
    ).toBe(true);
    expect(opposedDeity.resourceCommitment.mustNotSpendResources).toBe(true);

    // Clérigo LB (Bom -> oposto a [Mal]) tentando conjurar Blasphemy mesmo sem divindade
    const opposedCleric = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "blasphemy",
        caster: makeSyntheticCaster({
          alignment: "LB",
          deity: { status: "no-deity" },
        }),
      }),
    );
    expect(opposedCleric.status).toBe("blocked");
    expect(
      opposedCleric.issues.some((i) => i.code === "cleric-alignment-opposed-to-descriptor"),
    ).toBe(true);
  });

  it("exige validação de divindade, regra de 1 passo, domínio suplementar (Inquisition) e progressão de círculo", () => {
    // Regra de 1 passo & Neutro absoluto
    expect(isClericAlignmentCompatibleWithDeity("N", "NB").compatible).toBe(false);
    expect(isClericAlignmentCompatibleWithDeity("N", "N").compatible).toBe(true);
    expect(isClericAlignmentCompatibleWithDeity("LB", "CM").compatible).toBe(false);
    expect(isClericAlignmentCompatibleWithDeity("NB", "LB").compatible).toBe(true);

    // Neutralidade NÃO dispensa informar divindade
    const unknownDeity = planDivineWordCast(
      makeSyntheticRequest({
        caster: makeSyntheticCaster({ alignment: "NB", deity: { status: "unknown" } }),
      }),
    );
    expect(unknownDeity.status).toBe("requires-adjudication");
    expect(unknownDeity.issues.some((i) => i.code === "missing-cleric-deity-affiliation")).toBe(
      true,
    );

    // Domínio suplementar `domain:inquisition` exige confirmação explícita do host
    const unverifiedInquisition = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        castingSource: {
          kind: "cleric-domain",
          listOrDomainId: "domain:inquisition",
          authorizedDomains: ["domain:inquisition"],
          domainGrantVerifiedByHost: false,
          casterMaxSpellCircle: 7,
        },
        caster: makeSyntheticCaster({
          alignment: "NB",
          deity: {
            status: "worships-deity",
            alignment: "NB",
            grantedDomains: ["domain:inquisition"],
          },
        }),
      }),
    );
    expect(unverifiedInquisition.status).toBe("requires-adjudication");
    expect(
      unverifiedInquisition.issues.some(
        (i) => i.code === "supplement-domain-requires-host-grant-verification",
      ),
    ).toBe(true);

    // Quando confirmado pelo host + progressão >= 7 -> legal!
    const verifiedInquisition = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        castingSource: {
          kind: "cleric-domain",
          listOrDomainId: "domain:inquisition",
          authorizedDomains: ["domain:inquisition"],
          domainGrantVerifiedByHost: true,
          casterMaxSpellCircle: 7,
        },
        caster: makeSyntheticCaster({
          alignment: "NB",
          deity: {
            status: "worships-deity",
            alignment: "NB",
            grantedDomains: ["domain:inquisition"],
          },
        }),
      }),
    );
    expect(verifiedInquisition.status).toBe("ready-for-resolution");

    // Progressão insuficiente (< 7) bloqueia
    const lowCircle = planDivineWordCast(
      makeSyntheticRequest({
        castingSource: { kind: "cleric-list", listOrDomainId: "cleric", casterMaxSpellCircle: 6 },
      }),
    );
    expect(lowCircle.status).toBe("blocked");
    expect(lowCircle.issues.some((i) => i.code === "caster-progression-below-spell-circle")).toBe(
      true,
    );
  });

  it("recusa entrada vinda de cliente não autoritativo e bloqueia conjurador sob Silêncio", () => {
    const clientAttempt = planDivineWordCast(
      makeSyntheticRequest({ authority: "client-untrusted" }),
    );
    expect(clientAttempt.status).toBe("blocked");
    expect(clientAttempt.issues.some((i) => i.code === "untrusted-client-authority")).toBe(true);
    expect(clientAttempt.resourceCommitment.mustNotSpendResources).toBe(true);

    const silencedCaster = planDivineWordCast(
      makeSyntheticRequest({
        caster: makeSyntheticCaster({ inSilenceZone: true }),
      }),
    );
    expect(silencedCaster.status).toBe("blocked");
    expect(silencedCaster.issues.some((i) => i.code === "caster-in-silence-blocks-verbal")).toBe(
      true,
    );
  });
});

describe("R4-A — Variantes de audição (Dictum/Blasphemy vs Holy Word/Word of Chaos) e Silêncio", () => {
  it("alvo surdo fora de Silêncio AINDA sofre efeitos principais em Dictum e Blasphemy", () => {
    for (const [spellId, casterAlign, targetAlign] of [
      ["dictum", "LB", "CN"],
      ["blasphemy", "LM", "NB"],
    ] as const) {
      const proposal = planDivineWordCast(
        makeSyntheticRequest({
          spellId,
          caster: makeSyntheticCaster({
            alignment: casterAlign,
            deity: { status: "worships-deity", alignment: casterAlign },
            effectiveCasterLevel: 14,
          }),
          targets: [
            makeSyntheticTarget({
              actorId: "deaf-target",
              alignment: targetAlign,
              hitDice: 13,
              canHear: false,
              isDeafened: true,
              inSilenceZone: false,
            }),
          ],
        }),
      );
      expect(proposal.status).toBe("ready-for-resolution");
      const t = proposal.targets.find((x) => x.actorId === "deaf-target")!;
      expect(t.status).toBe("eligible-for-resolution");
      expect(t.mainPackageStatus).toBe("applicable");
      expect(t.mainEffects.length).toBe(2);
      expect(
        t.issues.some((i) => i.code === "non-auditory-variant-affects-deafened-target"),
      ).toBe(true);
    }
  });

  it("alvo surdo fica imune ao pacote principal em Holy Word e Word of Chaos, mas extraplanar continua sujeito a banimento", () => {
    for (const [spellId, casterAlign, targetAlign] of [
      ["holy-word", "LB", "LM"],
      ["word-of-chaos", "CB", "LB"],
    ] as const) {
      const proposal = planDivineWordCast(
        makeSyntheticRequest({
          spellId,
          caster: makeSyntheticCaster({
            alignment: casterAlign,
            deity: { status: "worships-deity", alignment: casterAlign },
            effectiveCasterLevel: 15,
          }),
          targets: [
            makeSyntheticTarget({
              actorId: "deaf-native",
              alignment: targetAlign,
              hitDice: 10,
              homePlaneId: "material",
              canHear: false,
              isDeafened: true,
            }),
            makeSyntheticTarget({
              actorId: "deaf-extraplanar",
              alignment: targetAlign,
              hitDice: 10,
              creatureType: "outsider",
              homePlaneId: "nine-hells",
              canHear: false,
              isDeafened: true,
            }),
          ],
        }),
      );

      expect(proposal.status).toBe("ready-for-resolution");

      const native = proposal.targets.find((t) => t.actorId === "deaf-native")!;
      expect(native.status).toBe("unaffected");
      expect(native.mainPackageStatus).toBe("blocked-by-hearing");
      expect(native.banishment.status).toBe("not-applicable");

      const extra = proposal.targets.find((t) => t.actorId === "deaf-extraplanar")!;
      expect(extra.status).toBe("eligible-for-resolution");
      expect(extra.mainPackageStatus).toBe("blocked-by-hearing");
      expect(extra.mainEffects).toHaveLength(0);
      expect(extra.banishment.status).toBe("applicable");
      expect(proposal.phasePlan.phase2BanishmentWillSaves).toHaveLength(1);
      expect(proposal.phasePlan.phase2BanishmentWillSaves[0].targetActorId).toBe(
        "deaf-extraplanar",
      );
    }
  });

  it("Silêncio bloqueia pacote principal [Sônico] e marca banimento extraplanar sob Silêncio para adjudicação", () => {
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        targets: [
          makeSyntheticTarget({
            actorId: "silenced-native",
            alignment: "CN",
            hitDice: 10,
            homePlaneId: "material",
            inSilenceZone: true,
          }),
        ],
      }),
    );
    expect(proposal.status).toBe("ready-for-resolution");
    const native = proposal.targets.find((t) => t.actorId === "silenced-native")!;
    expect(native.status).toBe("unaffected");
    expect(native.mainPackageStatus).toBe("blocked-by-silence");

    const extraplanarInSilence = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        targets: [
          makeSyntheticTarget({
            actorId: "silenced-fiend",
            alignment: "CM",
            hitDice: 10,
            creatureType: "outsider",
            homePlaneId: "abyss",
            inSilenceZone: true,
          }),
        ],
      }),
    );
    expect(extraplanarInSilence.status).toBe("requires-adjudication");
    const fiend = extraplanarInSilence.targets.find((t) => t.actorId === "silenced-fiend")!;
    expect(fiend.banishment.status).toBe("requires-adjudication");
  });
});

describe("R4-A — Imunidades estritas por efeito, sem [Death] inventado e diferenças entre as 4 magias", () => {
  it("Death Ward NÃO bloqueia Morto/Destruído; separa living-killed, undead-destroyed e adjudicação de constructo", () => {
    const livingAndUndead = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        caster: makeSyntheticCaster({ effectiveCasterLevel: 15 }),
        targets: [
          makeSyntheticTarget({
            actorId: "living-with-death-ward",
            alignment: "CN",
            hitDice: 5,
            creatureType: "humanoid",
            immunities: { hasDeathWard: true },
          }),
          makeSyntheticTarget({
            actorId: "undead-low-hd",
            alignment: "CM",
            hitDice: 4,
            creatureType: "undead",
          }),
        ],
      }),
    );

    expect(livingAndUndead.status).toBe("ready-for-resolution");

    const living = livingAndUndead.targets.find((t) => t.actorId === "living-with-death-ward")!;
    const livingKill = living.mainEffects.find((e) => e.kind === "killed")!;
    expect(livingKill.status).toBe("applicable");
    expect(livingKill.killedDisposition).toBe("living-killed");
    expect(livingKill.notesPt.some((n) => n.includes("Death Ward"))).toBe(true);

    const undead = livingAndUndead.targets.find((t) => t.actorId === "undead-low-hd")!;
    expect(undead.mainEffects.find((e) => e.kind === "killed")).toMatchObject({
      status: "applicable",
      killedDisposition: "undead-destroyed",
    });
    // Morto-vivo é imune a paralisia, mas ainda sofre Lento e Surdo!
    expect(undead.mainEffects.find((e) => e.kind === "paralyzed")?.status).toBe("immune");
    expect(undead.mainEffects.find((e) => e.kind === "slowed")?.status).toBe("applicable");
    expect(undead.mainEffects.find((e) => e.kind === "deafened")?.status).toBe("applicable");

    // Constructo em <= NC-10 exige adjudicação explícita (não é vivo nem morto-vivo)
    const constructProposal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        caster: makeSyntheticCaster({ effectiveCasterLevel: 15 }),
        targets: [
          makeSyntheticTarget({
            actorId: "construct-low-hd",
            alignment: "N",
            hitDice: 5,
            creatureType: "construct",
          }),
        ],
      }),
    );
    expect(constructProposal.status).toBe("requires-adjudication");
    const construct = constructProposal.targets.find((t) => t.actorId === "construct-low-hd")!;
    expect(construct.mainEffects.find((e) => e.kind === "killed")).toMatchObject({
      status: "requires-adjudication",
      killedDisposition: "requires-adjudication-nonliving-or-unknown",
    });
  });

  it("Word of Chaos trata Confusão como encantamento [Ação Mental] e aplica imunidades estritas por efeito", () => {
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "word-of-chaos",
        caster: makeSyntheticCaster({
          alignment: "CB",
          deity: { status: "worships-deity", alignment: "CB" },
          effectiveCasterLevel: 15,
        }),
        targets: [
          makeSyntheticTarget({
            actorId: "mind-blank-humanoid",
            alignment: "LB",
            hitDice: 10,
            creatureType: "humanoid",
            immunities: { immuneToMindAffecting: true },
          }),
          makeSyntheticTarget({
            actorId: "undead-mid-hd",
            alignment: "LM",
            hitDice: 10,
            creatureType: "undead",
          }),
          makeSyntheticTarget({
            actorId: "humanoid-normal",
            alignment: "LN",
            hitDice: 10,
            creatureType: "humanoid",
          }),
        ],
      }),
    );

    expect(proposal.status).toBe("ready-for-resolution");

    const mb = proposal.targets.find((t) => t.actorId === "mind-blank-humanoid")!;
    expect(mb.mainEffects.find((e) => e.kind === "confused")).toMatchObject({
      status: "immune",
      mindAffecting: true,
      enchantmentSubEffect: true,
    });
    expect(mb.mainEffects.find((e) => e.kind === "stunned")?.status).toBe("applicable");
    expect(mb.mainEffects.find((e) => e.kind === "deafened")?.status).toBe("applicable");

    const undead = proposal.targets.find((t) => t.actorId === "undead-mid-hd")!;
    expect(undead.mainEffects.find((e) => e.kind === "confused")?.status).toBe("immune");
    expect(undead.mainEffects.find((e) => e.kind === "stunned")?.status).toBe("immune");
    expect(undead.mainEffects.find((e) => e.kind === "deafened")?.status).toBe("applicable");

    const normal = proposal.targets.find((t) => t.actorId === "humanoid-normal")!;
    expect(normal.mainEffects.find((e) => e.kind === "confused")).toMatchObject({
      status: "applicable",
      mindAffecting: true,
      enchantmentSubEffect: true,
      duration: { kind: "rolled", unit: "minutes", dice: "1d10" },
    });
  });

  it("Blasphemy aplica Pasmo em Morto-Vivo, imuniza incorpóreo a Weakened e adjudica Weakened em Morto-Vivo", () => {
    const dazedAndIncorporeal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "blasphemy",
        caster: makeSyntheticCaster({
          alignment: "LM",
          deity: { status: "worships-deity", alignment: "LM" },
          effectiveCasterLevel: 15,
        }),
        targets: [
          makeSyntheticTarget({
            actorId: "undead-eq-cl",
            alignment: "LN",
            hitDice: 15,
            creatureType: "undead",
          }),
          makeSyntheticTarget({
            actorId: "incorporeal-ghost",
            alignment: "NB",
            hitDice: 14,
            creatureType: "undead",
            subtypes: ["incorporeal"],
          }),
        ],
      }),
    );

    expect(dazedAndIncorporeal.status).toBe("ready-for-resolution");
    const u = dazedAndIncorporeal.targets.find((t) => t.actorId === "undead-eq-cl")!;
    expect(u.mainEffects).toHaveLength(1);
    expect(u.mainEffects[0]).toMatchObject({ kind: "dazed", status: "applicable" });

    const ghost = dazedAndIncorporeal.targets.find((t) => t.actorId === "incorporeal-ghost")!;
    expect(ghost.mainEffects.find((e) => e.kind === "weakened")?.status).toBe("immune");
    expect(ghost.mainEffects.find((e) => e.kind === "dazed")?.status).toBe("applicable");

    // Morto-vivo corpóreo na faixa <= NC-1: Weakened entra em adjudicação explícita
    const corporealUndead = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "blasphemy",
        caster: makeSyntheticCaster({
          alignment: "LM",
          deity: { status: "worships-deity", alignment: "LM" },
          effectiveCasterLevel: 15,
        }),
        targets: [
          makeSyntheticTarget({
            actorId: "undead-corporeal",
            alignment: "N",
            hitDice: 14,
            creatureType: "undead",
          }),
        ],
      }),
    );
    expect(corporealUndead.status).toBe("requires-adjudication");
    const cu = corporealUndead.targets.find((t) => t.actorId === "undead-corporeal")!;
    expect(cu.mainEffects.find((e) => e.kind === "weakened")?.status).toBe(
      "requires-adjudication",
    );
  });

  it("Movimentação Livre bloqueia Paralisado e Lento em Dictum sem bloquear Surdo; Limo é imune a Cegueira/Paralisia em Holy Word", () => {
    const fom = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        caster: makeSyntheticCaster({ effectiveCasterLevel: 15 }),
        targets: [
          makeSyntheticTarget({
            actorId: "fom-target",
            alignment: "CN",
            hitDice: 10,
            immunities: { freedomOfMovement: true },
          }),
        ],
      }),
    );
    expect(fom.status).toBe("ready-for-resolution");
    const t = fom.targets.find((x) => x.actorId === "fom-target")!;
    expect(t.mainEffects.find((e) => e.kind === "paralyzed")?.status).toBe("immune");
    expect(t.mainEffects.find((e) => e.kind === "slowed")?.status).toBe("immune");
    expect(t.mainEffects.find((e) => e.kind === "deafened")?.status).toBe("applicable");

    const oozeHw = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "holy-word",
        caster: makeSyntheticCaster({ effectiveCasterLevel: 15 }),
        targets: [
          makeSyntheticTarget({
            actorId: "ooze-target",
            alignment: "N",
            hitDice: 10,
            creatureType: "ooze",
          }),
        ],
      }),
    );
    expect(oozeHw.status).toBe("ready-for-resolution");
    const ooze = oozeHw.targets.find((x) => x.actorId === "ooze-target")!;
    expect(ooze.mainEffects.find((e) => e.kind === "paralyzed")?.status).toBe("immune");
    expect(ooze.mainEffects.find((e) => e.kind === "blinded")?.status).toBe("immune");
    expect(ooze.mainEffects.find((e) => e.kind === "deafened")?.status).toBe("applicable");
  });

  it("respeita subtipos de tendência MM 3.5 (LB com subtipo [Caótico] é afetado por Dictum)", () => {
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        targets: [
          makeSyntheticTarget({
            actorId: "redeemed-chaotic-subtype",
            alignment: "LB",
            subtypes: ["chaotic"],
            hitDice: 10,
          }),
          makeSyntheticTarget({
            actorId: "pure-lawful",
            alignment: "LB",
            hitDice: 10,
          }),
        ],
      }),
    );
    expect(proposal.status).toBe("ready-for-resolution");
    expect(
      proposal.targets.find((t) => t.actorId === "redeemed-chaotic-subtype")?.status,
    ).toBe("eligible-for-resolution");
    expect(proposal.targets.find((t) => t.actorId === "pure-lawful")?.status).toBe("unaffected");
  });
});

describe("R4-A — Aliados, autoavaliação do conjurador, RM compartilhada, Banimento Vontade -4 e Replay", () => {
  it("inclui aliados elegíveis e o próprio conjurador na área (0 pés) sem autoexcluir", () => {
    // Clérigo NB (não Leal) conjurando Dictum: legal pela lista Clérigo 7, mas sofre seu próprio Dictum!
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        caster: makeSyntheticCaster({
          actorId: "cleric-nb",
          alignment: "NB",
          deity: { status: "worships-deity", alignment: "NB" },
          effectiveCasterLevel: 14,
          hitDice: 14,
        }),
        targets: [
          makeSyntheticTarget({
            actorId: "ally-cn",
            labelPt: "Aliado Caótico",
            team: "party",
            isAllyOfCaster: true,
            distanceFeet: 15,
            alignment: "CN",
            hitDice: 9,
          }),
          makeSyntheticTarget({
            actorId: "enemy-far",
            distanceFeet: 45,
            alignment: "CM",
            hitDice: 5,
          }),
          makeSyntheticTarget({
            actorId: "enemy-behind-wall",
            distanceFeet: 20,
            hasLineOfEffect: false,
            alignment: "CM",
            hitDice: 5,
          }),
        ],
      }),
    );

    expect(proposal.status).toBe("ready-for-resolution");
    const selfPlan = proposal.targets.find((t) => t.actorId === "cleric-nb")!;
    expect(selfPlan.isCasterSelf).toBe(true);
    expect(selfPlan.autoIncludedCasterSelf).toBe(true);
    expect(selfPlan.status).toBe("eligible-for-resolution");
    expect(selfPlan.mainEffects.map((e) => e.kind)).toEqual(["deafened"]);

    const allyPlan = proposal.targets.find((t) => t.actorId === "ally-cn")!;
    expect(allyPlan.isAllyOfCaster).toBe(true);
    expect(allyPlan.status).toBe("eligible-for-resolution");
    expect(allyPlan.mainEffects.map((e) => e.kind)).toEqual(["paralyzed", "slowed", "deafened"]);

    expect(proposal.targets.find((t) => t.actorId === "enemy-far")?.unaffectedReasonCode).toBe(
      "outside-area",
    );
    expect(
      proposal.targets.find((t) => t.actorId === "enemy-behind-wall")?.unaffectedReasonCode,
    ).toBe("no-line-of-effect");
  });

  it("RM compartilhada: 1 teste por alvo governa pacote principal e banimento; sem auto-1 nem auto-20 em teste de NC", () => {
    const request = makeSyntheticRequest({
      spellId: "dictum",
      caster: makeSyntheticCaster({
        effectiveCasterLevel: 15,
        srPenetrationBonus: 2, // total bonus = +17
        spellSaveDc: 22,
      }),
      targets: [
        makeSyntheticTarget({
          actorId: "fiend-sr-resists",
          alignment: "CM",
          hitDice: 10,
          creatureType: "outsider",
          homePlaneId: "abyss",
          spellResistance: { kind: "value", value: 38 }, // 20 + 17 = 37 < 38 -> resiste mesmo com 20 natural!
          willSaveBonus: 10,
        }),
        makeSyntheticTarget({
          actorId: "fiend-sr-overcome-nat1",
          alignment: "CM",
          hitDice: 10,
          creatureType: "outsider",
          homePlaneId: "abyss",
          spellResistance: { kind: "value", value: 18 }, // 1 + 17 = 18 >= 18 -> supera mesmo com 1 natural!
          willSaveBonus: 14,
        }),
      ],
    });

    const proposal = planDivineWordCast(request);
    expect(proposal.status).toBe("ready-for-resolution");
    expect(proposal.phasePlan.phase1SpellResistance).toHaveLength(2);

    const resolution = resolveDivineWordProposal(proposal, {
      srRolls: {
        "sr:fiend-sr-resists": { naturalD20: 20 },
        "sr:fiend-sr-overcome-nat1": { naturalD20: 1 },
      },
      banishmentWillSaves: {
        // Mesmo fornecendo save para quem resistiu RM, RM tem precedência e impede banimento
        "will-banish:fiend-sr-resists": { naturalD20: 1 },
        // 12 + 14 - 4 = 22 >= CD 22 -> passa Vontade (-4): anula SOMENTE banimento!
        "will-banish:fiend-sr-overcome-nat1": { naturalD20: 12 },
      },
      variableRolls: {
        "dur:fiend-sr-overcome-nat1:paralyzed": { total: 6, diceBreakdown: [6] },
        "dur:fiend-sr-overcome-nat1:slowed": { total: 5, diceBreakdown: [2, 3] },
        "dur:fiend-sr-overcome-nat1:deafened": { total: 3, diceBreakdown: [3] },
      },
    });

    expect(resolution.status).toBe("resolved-proposal");
    expect(resolution.mutatesEngineState).toBe(false);
    expect(resolution.spendsResourcesNow).toBe(false);

    const resisted = resolution.targets.find((t) => t.actorId === "fiend-sr-resists")!;
    expect(resisted.status).toBe("resisted-by-sr");
    expect(resisted.srResult).toMatchObject({ status: "resisted", naturalD20: 20, total: 37 });
    expect(resisted.mainEffects.every((e) => e.status === "resisted-by-sr")).toBe(true);
    expect(resisted.banishment.status).toBe("resisted-by-sr");

    const overcome = resolution.targets.find((t) => t.actorId === "fiend-sr-overcome-nat1")!;
    expect(overcome.status).toBe("resolved-in-proposal");
    expect(overcome.srResult).toMatchObject({ status: "overcome", naturalD20: 1, total: 18 });
    // Vontade (-4) passou -> anula SOMENTE banimento; efeitos principais permanecem aplicados!
    expect(overcome.banishment.status).toBe("negated-by-will-save");
    expect(overcome.banishment.willSaveResult).toMatchObject({
      naturalD20: 12,
      willBonus: 14,
      penalty: -4,
      total: 22,
      dc: 22,
      succeeded: true,
    });
    expect(overcome.mainEffects.find((e) => e.kind === "paralyzed")).toMatchObject({
      status: "applied-in-proposal",
      appliesHelpless: true,
      duration: {
        kind: "rolled",
        unit: "minutes",
        value: 6,
        roundsEquivalent: 60,
        secondsEquivalent: 360,
      },
    });
    expect(overcome.mainEffects.find((e) => e.kind === "slowed")).toMatchObject({
      status: "applied-in-proposal",
      duration: {
        kind: "rolled",
        unit: "rounds",
        value: 5,
        roundsEquivalent: 5,
        secondsEquivalent: 30,
      },
    });
    expect(overcome.mainEffects.find((e) => e.kind === "deafened")).toMatchObject({
      status: "applied-in-proposal",
      duration: {
        kind: "rolled",
        unit: "rounds",
        value: 3,
        roundsEquivalent: 3,
        secondsEquivalent: 18,
      },
    });
  });

  it("banimento extraplanar: falha em Vontade (-4) bane por 24h sem morte/loot; plano transitório e fora do plano natal não banem", () => {
    // 1. Falha em Vontade (-4) + natural 1 auto-fail
    const req = makeSyntheticRequest({
      spellId: "blasphemy",
      caster: makeSyntheticCaster({
        alignment: "LM",
        deity: { status: "worships-deity", alignment: "LM" },
        effectiveCasterLevel: 15,
        spellSaveDc: 21,
      }),
      targets: [
        makeSyntheticTarget({
          actorId: "celestial-banished",
          alignment: "LB",
          hitDice: 14,
          creatureType: "outsider",
          homePlaneId: "celestia",
          willSaveBonus: 30, // Mesmo com +30, 1 natural falha automaticamente no teste de resistência!
        }),
      ],
    });
    const prop = planDivineWordCast(req);
    const res = resolveDivineWordProposal(prop, {
      banishmentWillSaves: { "will-banish:celestial-banished": { naturalD20: 1 } },
      variableRolls: {
        "dur:celestial-banished:weakened": { total: 7, diceBreakdown: [3, 4] },
        "mag:celestial-banished:weakened": { total: 9, diceBreakdown: [4, 5] },
      },
    });
    const cel = res.targets.find((t) => t.actorId === "celestial-banished")!;
    expect(cel.banishment).toMatchObject({
      status: "banished-in-proposal",
      returnLockoutHours: 24,
      returnLockoutRounds: 14400,
      returnLockoutSeconds: 86400,
      countsAsDeath: false,
      dropsLoot: false,
      willSaveResult: { natural1AutoFail: true, succeeded: false },
    });
    expect(cel.mainEffects.find((e) => e.kind === "weakened")).toMatchObject({
      status: "applied-in-proposal",
      strengthPenaltyPoints: 9,
      duration: { unit: "rounds", value: 7, roundsEquivalent: 7, secondsEquivalent: 42 },
    });
    expect(cel.mainEffects.find((e) => e.kind === "dazed")).toMatchObject({
      status: "applied-in-proposal",
      duration: { kind: "fixed", unit: "rounds", value: 1, roundsEquivalent: 1, secondsEquivalent: 6 },
    });

    // 2. Conjurador fora do plano natal -> sem banimento
    const awayFromHome = planDivineWordCast(
      makeSyntheticRequest({
        planarContext: {
          currentPlaneId: "abyss",
          currentPlaneIsTransitive: false,
          casterHomePlaneId: "material",
        },
        targets: [
          makeSyntheticTarget({
            actorId: "extra-target",
            alignment: "CM",
            hitDice: 10,
            creatureType: "outsider",
            homePlaneId: "limbo",
          }),
        ],
      }),
    );
    expect(
      awayFromHome.targets.find((t) => t.actorId === "extra-target")?.banishment.reasonCode,
    ).toBe("caster-not-on-home-plane");

    // 3. Plano transitório (Etéreo/Astral/Sombras) -> sem subtipo extraplanar (MM p. 316)
    const transitive = planDivineWordCast(
      makeSyntheticRequest({
        planarContext: {
          currentPlaneId: "ethereal",
          currentPlaneIsTransitive: true,
          casterHomePlaneId: "ethereal",
        },
        targets: [
          makeSyntheticTarget({
            actorId: "ethereal-visitor",
            alignment: "CM",
            hitDice: 10,
            creatureType: "outsider",
            homePlaneId: "abyss",
          }),
        ],
      }),
    );
    expect(
      transitive.targets.find((t) => t.actorId === "ethereal-visitor")?.banishment.reasonCode,
    ).toBe("transitive-plane-no-extraplanar");

    // 4. Âncora Dimensional bloqueia banimento sem bloquear efeitos principais
    const anchored = planDivineWordCast(
      makeSyntheticRequest({
        targets: [
          makeSyntheticTarget({
            actorId: "anchored-fiend",
            alignment: "CM",
            hitDice: 10,
            creatureType: "outsider",
            homePlaneId: "abyss",
            immunities: { dimensionalAnchorActive: true },
          }),
        ],
      }),
    );
    const af = anchored.targets.find((t) => t.actorId === "anchored-fiend")!;
    expect(af.banishment.status).toBe("blocked-by-dimensional-anchor");
    expect(af.mainPackageStatus).toBe("applicable");
  });

  it("garante imutabilidade profunda, validação estrita de rolagens e replay determinístico idêntico", () => {
    const request = makeSyntheticRequest({
      spellId: "holy-word",
      targets: [
        makeSyntheticTarget({
          actorId: "target-replay",
          alignment: "CM",
          hitDice: 10,
          creatureType: "outsider",
          homePlaneId: "abyss",
          spellResistance: { kind: "value", value: 20 },
        }),
      ],
    });
    const rollInputs = {
      srRolls: { "sr:target-replay": { naturalD20: 10 } },
      banishmentWillSaves: { "will-banish:target-replay": { naturalD20: 5 } },
      variableRolls: {
        "dur:target-replay:paralyzed": { total: 4, diceBreakdown: [4] },
        "dur:target-replay:blinded": { total: 6, diceBreakdown: [2, 4] },
        "dur:target-replay:deafened": { total: 2, diceBreakdown: [2] },
      },
    };

    const proposal = planDivineWordCast(request);
    const resolution = resolveDivineWordProposal(proposal, rollInputs);

    expect(proposal.contractVersion).toBe(R4_DIVINE_WORDS_CONTRACT_VERSION);
    expect(Object.isFrozen(proposal)).toBe(true);
    expect(Object.isFrozen(proposal.targets)).toBe(true);
    expect(Object.isFrozen(proposal.phasePlan)).toBe(true);
    expect(Object.isFrozen(resolution)).toBe(true);
    expect(Object.isFrozen(resolution.events)).toBe(true);

    // Replay reproduz fingerprint e payload byte-a-byte
    const replayed = replayDivineWordCast(request, rollInputs, {
      proposalFingerprint: proposal.replayFingerprint,
      resolutionFingerprint: resolution.replayFingerprint,
    });
    expect(replayed.matchesExpectedProposal).toBe(true);
    expect(replayed.matchesExpectedResolution).toBe(true);
    expect(replayed.proposal).toEqual(proposal);
    expect(replayed.resolution).toEqual(resolution);

    // Rolagem inválida (1d4 = 9) é rejeitada explicitamente
    const badRoll = resolveDivineWordProposal(proposal, {
      ...rollInputs,
      variableRolls: {
        ...rollInputs.variableRolls,
        "dur:target-replay:deafened": { total: 9 },
      },
    });
    expect(badRoll.status).toBe("invalid-resolution-input");
    expect(badRoll.validationErrors.length).toBeGreaterThan(0);

    // Sem rolagens fornecidas -> awaiting-rolls (nunca inventa dados)
    const pending = resolveDivineWordProposal(proposal, {});
    expect(pending.status).toBe("awaiting-rolls");
  });

  it("cobre Imunidade à Magia determinística, RM voluntariamente suprimida, 20 natural em Vontade (-4) e duplicidade de alvo", () => {
    const dup = planDivineWordCast(
      makeSyntheticRequest({
        targets: [
          makeSyntheticTarget({ actorId: "dup-1" }),
          makeSyntheticTarget({ actorId: "dup-1" }),
        ],
      }),
    );
    expect(dup.status).toBe("blocked");
    expect(dup.issues.some((i) => i.code === "duplicate-target-actor-id")).toBe(true);

    const specialSr = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        caster: makeSyntheticCaster({ effectiveCasterLevel: 15, spellSaveDc: 35 }),
        targets: [
          makeSyntheticTarget({
            actorId: "golem-spell-immune",
            alignment: "N",
            hitDice: 10,
            creatureType: "humanoid",
            spellResistance: { kind: "spell-immunity", reasonPt: "Imunidade à Magia Maior" },
          }),
          makeSyntheticTarget({
            actorId: "ally-lowered-sr-extraplanar",
            isAllyOfCaster: true,
            alignment: "CN",
            hitDice: 14,
            creatureType: "outsider",
            homePlaneId: "limbo",
            spellResistance: { kind: "value", value: 25, loweredVoluntarily: true },
            willSaveBonus: 1, // 20 + 1 - 4 = 17 < CD 35, mas 20 natural sempre passa em save!
          }),
        ],
      }),
    );
    expect(specialSr.status).toBe("ready-for-resolution");
    expect(specialSr.phasePlan.phase1SpellResistance).toHaveLength(0);

    const res = resolveDivineWordProposal(specialSr, {
      banishmentWillSaves: {
        "will-banish:ally-lowered-sr-extraplanar": { naturalD20: 20 },
      },
      variableRolls: {
        "dur:ally-lowered-sr-extraplanar:slowed": { total: 4 },
        "dur:ally-lowered-sr-extraplanar:deafened": { total: 2 },
      },
    });
    expect(res.status).toBe("resolved-proposal");
    expect(res.targets.find((t) => t.actorId === "golem-spell-immune")?.status).toBe(
      "resisted-by-sr",
    );
    const ally = res.targets.find((t) => t.actorId === "ally-lowered-sr-extraplanar")!;
    expect(ally.banishment).toMatchObject({
      status: "negated-by-will-save",
      willSaveResult: { natural20AutoSuccess: true, succeeded: true, total: 17, dc: 35 },
    });
    // Efeitos principais ainda se aplicam apesar do 20 natural no save do banimento!
    expect(ally.mainEffects.map((e) => [e.kind, e.status])).toEqual([
      ["slowed", "applied-in-proposal"],
      ["deafened", "applied-in-proposal"],
    ]);
  });
});

describe("R4-A — Dados ausentes adjudicados e projeção sem vazamento (alvo desconhecido)", () => {
  it("dados ausentes (RM, tendência, LoE, plano, CD com banimento) exigem adjudicação sem gastar/rolar", () => {
    const missingSr = planDivineWordCast(
      makeSyntheticRequest({
        targets: [makeSyntheticTarget({ spellResistance: { kind: "unknown" } })],
      }),
    );
    expect(missingSr.status).toBe("requires-adjudication");
    expect(missingSr.resourceCommitment.mustNotSpendResources).toBe(true);
    expect(missingSr.phasePlan.phase1SpellResistance).toHaveLength(0);

    const missingAlign = planDivineWordCast(
      makeSyntheticRequest({
        targets: [makeSyntheticTarget({ alignment: undefined })],
      }),
    );
    expect(missingAlign.status).toBe("requires-adjudication");

    const missingDcWithBanishment = planDivineWordCast(
      makeSyntheticRequest({
        caster: makeSyntheticCaster({ spellSaveDc: undefined }),
        targets: [
          makeSyntheticTarget({
            alignment: "CM",
            hitDice: 10,
            creatureType: "outsider",
            homePlaneId: "abyss",
          }),
        ],
      }),
    );
    expect(missingDcWithBanishment.status).toBe("requires-adjudication");

    // Porém sem banimento aplicável, CD ausente NÃO bloqueia (efeitos principais não têm save!)
    const missingDcWithoutBanishment = planDivineWordCast(
      makeSyntheticRequest({
        caster: makeSyntheticCaster({ spellSaveDc: undefined }),
        targets: [
          makeSyntheticTarget({
            alignment: "CN",
            hitDice: 10,
            homePlaneId: "material",
          }),
        ],
      }),
    );
    expect(missingDcWithoutBanishment.status).toBe("ready-for-resolution");
  });

  it("projeção para jogador omite alvos ocultos e redige estatísticas não divulgadas sem vazamento", () => {
    const proposal = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "dictum",
        targets: [
          makeSyntheticTarget({
            actorId: "visible-stranger",
            labelPt: "Infiltrador Secreto CM 9DV RM21",
            alignment: "CM",
            hitDice: 9,
            creatureType: "outsider",
            homePlaneId: "abyss",
            spellResistance: { kind: "value", value: 21 },
            perception: {
              knownToCaster: true,
              publicLabelPt: "Figura encapuzada",
              disclosedToPlayers: {},
            },
          }),
          makeSyntheticTarget({
            actorId: "hidden-invisible-stalker",
            labelPt: "Espreitador Invisível Secreto",
            alignment: "CN",
            hitDice: 8,
            creatureType: "elemental",
            homePlaneId: "air",
            perception: {
              knownToCaster: false,
              publicLabelPt: "Desconhecido",
            },
          }),
        ],
      }),
    );

    const resolution = resolveDivineWordProposal(proposal, {
      srRolls: { "sr:visible-stranger": { naturalD20: 15 } },
      banishmentWillSaves: {
        "will-banish:visible-stranger": { naturalD20: 19 },
        "will-banish:hidden-invisible-stalker": { naturalD20: 2 },
      },
      variableRolls: {
        "dur:visible-stranger:paralyzed": { total: 3 },
        "dur:visible-stranger:slowed": { total: 4 },
        "dur:visible-stranger:deafened": { total: 2 },
        "dur:hidden-invisible-stalker:slowed": { total: 5 },
        "dur:hidden-invisible-stalker:deafened": { total: 3 },
      },
    });

    const playerProposal = projectDivineWordProposalForAudience(proposal, "caster-player");
    const playerProposalJson = JSON.stringify(playerProposal);
    expect(playerProposalJson).not.toContain("hidden-invisible-stalker");
    expect(playerProposalJson).not.toContain("Espreitador Invisível");
    expect(playerProposalJson).not.toContain("Infiltrador Secreto");
    expect(playerProposalJson).not.toContain("abyss");

    const projectedStranger = playerProposal.targets.find((t) => t.actorId === "visible-stranger")!;
    expect(projectedStranger.publicLabelPt).toBe("Figura encapuzada");
    expect(projectedStranger.knowledgeState).toBe("unknown-stats");
    expect(projectedStranger.alignment).toBeUndefined();
    expect(projectedStranger.effectiveTargetHd).toBeUndefined();
    expect(projectedStranger.hdBand).toBeUndefined();
    expect(projectedStranger.targetSr).toBeUndefined();

    const playerResolution = projectDivineWordResolutionForAudience(resolution, "observer-player");
    const playerResolutionJson = JSON.stringify(playerResolution);
    expect(playerResolutionJson).not.toContain("hidden-invisible-stalker");
    expect(playerResolutionJson).not.toContain("Espreitador Invisível");
    expect(playerResolutionJson).not.toContain("Infiltrador Secreto");

    // Visão GM/host preserva todos os alvos (inclusive o oculto)
    const gmProposal = projectDivineWordProposalForAudience(proposal, "gm-host");
    expect(gmProposal.targets.some((t) => t.actorId === "hidden-invisible-stalker")).toBe(true);
    expect(gmProposal.targets.find((t) => t.actorId === "visible-stranger")?.targetSr).toBe(21);
  });

  it("cobre matriz completa de spellId válido nas 4 variantes com resolução fim-a-fim", () => {
    const scenarios: ReadonlyArray<{
      readonly spellId: DivineWordSpellId;
      readonly casterAlign: "LB" | "LM" | "CB";
      readonly targetAlign: "CM" | "LB";
    }> = [
      { spellId: "dictum", casterAlign: "LB", targetAlign: "CM" },
      { spellId: "holy-word", casterAlign: "LB", targetAlign: "CM" },
      { spellId: "blasphemy", casterAlign: "LM", targetAlign: "LB" },
      { spellId: "word-of-chaos", casterAlign: "CB", targetAlign: "LB" },
    ];

    for (const s of scenarios) {
      const proposal = planDivineWordCast(
        makeSyntheticRequest({
          proposalId: `prop-${s.spellId}`,
          spellId: s.spellId,
          caster: makeSyntheticCaster({
            alignment: s.casterAlign,
            deity: { status: "worships-deity", alignment: s.casterAlign },
            effectiveCasterLevel: 15,
          }),
          targets: [
            makeSyntheticTarget({
              actorId: `victim-${s.spellId}`,
              alignment: s.targetAlign,
              hitDice: 5, // <= NC - 10 -> todos os 4 efeitos cumulativos!
              creatureType: "humanoid",
            }),
          ],
        }),
      );
      expect(proposal.status).toBe("ready-for-resolution");
      const victim = proposal.targets.find((t) => t.actorId === `victim-${s.spellId}`)!;
      expect(victim.hdBand).toBe("lte-cl-minus-10");
      expect(victim.mainEffects).toHaveLength(4);
      expect(victim.mainEffects.every((e) => e.status === "applicable")).toBe(true);
    }
  });
});

describe("R4 independent review — self SR, hidden multiview and deaf verbal", () => {
  it("does not check the caster's own SR or trust redundant self target snapshot", () => {
    const caster = makeSyntheticCaster({
      alignment: "NB",
      deity: { status: "worships-deity", deityId: "good-synth", alignment: "NB", grantedDomains: ["domain:good"] },
      spellResistance: { kind: "value", value: 30 },
    });
    const req = makeSyntheticRequest({ caster, targets: [makeSyntheticTarget({ actorId: caster.actorId, alignment: "LB", distanceFeet: 500, hitDice: 100 })] });
    const plan = planDivineWordCast(req);
    const self = plan.targets.find(t => t.actorId === caster.actorId)!;
    expect(self.effectiveTargetAlignment).toBe("NB");
    expect(self.effectiveTargetHd).toBe(caster.hitDice);
    expect(self.spellResistance.status).toBe("not-needed");
    expect(plan.phasePlan.phase1SpellResistance.some(x => x.targetActorId === caster.actorId)).toBe(false);
    expect(self.mainEffects.map(e => e.kind)).toEqual(["deafened"]);
  });

  it("projects identical proposals and uncommitted outcomes when unknown hidden actor stalls host", () => {
    const visible = makeSyntheticTarget({ actorId: "visible", perception: { knownToCaster: true, publicLabelPt: "Visible" } });
    const hidden = makeSyntheticTarget({ actorId: "hidden", hitDice: undefined, perception: { knownToCaster: false } });
    const clean = planDivineWordCast(makeSyntheticRequest({ targets: [visible] }));
    const obscured = planDivineWordCast(makeSyntheticRequest({ targets: [visible, hidden] }));
    expect(clean.status).toBe("ready-for-resolution");
    expect(obscured.status).toBe("requires-adjudication");
    for (const audience of ["caster-player", "observer-player"] as const) {
      expect(projectDivineWordProposalForAudience(clean, audience)).toEqual(projectDivineWordProposalForAudience(obscured, audience));
      expect(projectDivineWordResolutionForAudience(resolveDivineWordProposal(clean), audience)).toEqual(projectDivineWordResolutionForAudience(resolveDivineWordProposal(obscured), audience));
    }
    expect(projectDivineWordProposalForAudience(clean, "observer-player").targets).toEqual([]);
    const independentViewer = projectDivineWordProposalForAudience(clean, "observer-player", {
      visible: { knownToCaster: true, publicLabelPt: "Observer view" },
    });
    expect(independentViewer.targets.map(t => t.publicLabelPt)).toEqual(["Observer view"]);
    expect(independentViewer.targets[0]!.alignment).toBeUndefined();
    expect(projectDivineWordProposalForAudience(clean, "gm-host").status).toBe("ready-for-resolution");
  });

  it("deaf or unverified verbal caster requires host 20 percent failure gate pre-resource", () => {
    for (const isDeafened of [true, "unknown", undefined] as const) {
      const plan = planDivineWordCast(makeSyntheticRequest({ caster: makeSyntheticCaster({ isDeafened }) }));
      expect(plan.status).toBe("requires-adjudication");
      expect(plan.issues.some(x => x.code === "verbal-deafness-check-pending")).toBe(true);
      expect(plan.resourceCommitment.mustNotSpendResources).toBe(true);
      expect(plan.phasePlan.phase1SpellResistance).toEqual([]);
    }
  });
});

it("R4 independent review: frozen Will bonus, missing host snapshot and tampered plan cannot settle", () => {
  const target = makeSyntheticTarget({ actorId: "extra", homePlaneId: "abyss", willSaveBonus: 6 });
  const req = makeSyntheticRequest({ targets: [target] });
  const plan = planDivineWordCast(req);
  expect(plan.status).toBe("ready-for-resolution");
  expect(plan.phasePlan.phase2BanishmentWillSaves[0]?.targetWillBonus).toBe(6);
  const missing = planDivineWordCast({ ...req, targets: [{ ...target, willSaveBonus: undefined }] });
  expect(missing.status).toBe("requires-adjudication");
  expect(missing.phasePlan.phase2BanishmentWillSaves).toEqual([]);
  const tampered = { ...plan, effectiveCasterLevel: 100 };
  expect(resolveDivineWordProposal(tampered).status).toBe("invalid-resolution-input");
  const result = resolveDivineWordProposal(plan, {
    banishmentWillSaves: { "will-banish:extra": { naturalD20: 2, willBonusOverride: 100 } as {naturalD20: number} },
  });
  expect(result.status).toBe("invalid-resolution-input");
});

describe("R4-A — Família completa: surdez natural, oposições 4 descritores, subtipos MM 3.5 e projeção", () => {
  it("surdez natural do conjurador exige gate verbal 20%; verbalDeafnessGateResolved preserva audição real do autoalvo", () => {
    const naturalDeafPending = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "holy-word",
        caster: makeSyntheticCaster({
          alignment: "N",
          deity: { status: "no-deity" },
          canHear: false,
          isDeafened: false,
        }),
      }),
    );
    expect(naturalDeafPending.status).toBe("requires-adjudication");
    expect(naturalDeafPending.issues.some((i) => i.code === "verbal-deafness-check-pending")).toBe(true);

    // Estado auditivo desconhecido nunca pode ser pulado mesmo com verbalDeafnessGateResolved: true
    const unknownStillPending = planDivineWordCast(
      makeSyntheticRequest({
        spellId: "holy-word",
        caster: makeSyntheticCaster({
          isDeafened: "unknown",
          verbalDeafnessGateResolved: true,
        }),
      }),
    );
    expect(unknownStillPending.status).toBe("requires-adjudication");

    // Com gate verbal resolvido pelo host: Holy Word/Word of Chaos isentam o próprio conjurador surdo;
    // Blasphemy/Dictum continuam afetando o conjurador surdo não alinhado.
    for (const [spellId, expectSelfAffected] of [
      ["holy-word", false],
      ["word-of-chaos", false],
      ["blasphemy", true],
      ["dictum", true],
    ] as const) {
      const plan = planDivineWordCast(
        makeSyntheticRequest({
          spellId,
          caster: makeSyntheticCaster({
            alignment: "N",
            deity: { status: "no-deity" },
            effectiveCasterLevel: 15,
            hitDice: 15,
            canHear: false,
            isDeafened: true,
            verbalDeafnessGateResolved: true,
          }),
          targets: [],
        }),
      );
      expect(plan.status).toBe("ready-for-resolution");
      const self = plan.targets.find((t) => t.isCasterSelf)!;
      expect(self.status).toBe(expectSelfAffected ? "eligible-for-resolution" : "unaffected");
      if (!expectSelfAffected) {
        expect(self.mainPackageStatus).toBe("blocked-by-hearing");
      }
    }
  });

  it("cobre oposições de clérigo/divindade e subtipos de tendência MM 3.5 nas 4 palavras", () => {
    const oppositions: ReadonlyArray<{
      spellId: DivineWordSpellId;
      neutralCleric: "NB" | "LN" | "CN";
      opposedDeity: "CB" | "LM" | "LB";
      matchingTargetWithOpposedSubtype: { alignment: "LB" | "LM" | "CB"; subtype: "chaotic" | "evil" | "good" | "lawful" };
      legalCaster: "LB" | "LM" | "CB";
    }> = [
      { spellId: "dictum", neutralCleric: "NB", opposedDeity: "CB", legalCaster: "LB", matchingTargetWithOpposedSubtype: { alignment: "LB", subtype: "chaotic" } },
      { spellId: "holy-word", neutralCleric: "LN", opposedDeity: "LM", legalCaster: "LB", matchingTargetWithOpposedSubtype: { alignment: "LB", subtype: "evil" } },
      { spellId: "blasphemy", neutralCleric: "LN", opposedDeity: "LB", legalCaster: "LM", matchingTargetWithOpposedSubtype: { alignment: "LM", subtype: "good" } },
      { spellId: "word-of-chaos", neutralCleric: "NB", opposedDeity: "LB", legalCaster: "CB", matchingTargetWithOpposedSubtype: { alignment: "CB", subtype: "lawful" } },
    ];

    for (const c of oppositions) {
      const blocked = planDivineWordCast(
        makeSyntheticRequest({
          spellId: c.spellId,
          caster: makeSyntheticCaster({
            alignment: c.neutralCleric,
            deity: { status: "worships-deity", alignment: c.opposedDeity },
          }),
        }),
      );
      expect(blocked.status).toBe("blocked");
      expect(blocked.issues.some((i) => i.code === "deity-alignment-opposed-to-descriptor")).toBe(true);

      const subtypeHit = planDivineWordCast(
        makeSyntheticRequest({
          spellId: c.spellId,
          caster: makeSyntheticCaster({
            alignment: c.legalCaster,
            deity: { status: "worships-deity", alignment: c.legalCaster },
            effectiveCasterLevel: 15,
          }),
          targets: [
            makeSyntheticTarget({
              actorId: "opposed-subtype",
              alignment: c.matchingTargetWithOpposedSubtype.alignment,
              subtypes: [c.matchingTargetWithOpposedSubtype.subtype],
              hitDice: 15,
            }),
          ],
        }),
      );
      expect(subtypeHit.status).toBe("ready-for-resolution");
      expect(subtypeHit.targets.find((t) => t.actorId === "opposed-subtype")?.status).toBe(
        "eligible-for-resolution",
      );
    }
  });

  it("alvo surdo extraplanar com RM em Holy Word e Word of Chaos: RM governa banimento sem efeitos principais", () => {
    for (const [spellId, casterAlign, targetAlign] of [
      ["holy-word", "LB", "CM"],
      ["word-of-chaos", "CB", "LM"],
    ] as const) {
      const plan = planDivineWordCast(
        makeSyntheticRequest({
          spellId,
          caster: makeSyntheticCaster({
            alignment: casterAlign,
            deity: { status: "worships-deity", alignment: casterAlign },
            effectiveCasterLevel: 15,
            spellSaveDc: 22,
          }),
          targets: [
            makeSyntheticTarget({
              actorId: "deaf-fiend",
              alignment: targetAlign,
              hitDice: 12,
              creatureType: "outsider",
              homePlaneId: "lower-plane",
              canHear: false,
              isDeafened: true,
              spellResistance: { kind: "value", value: 25 },
              willSaveBonus: 8,
            }),
          ],
        }),
      );
      expect(plan.status).toBe("ready-for-resolution");
      expect(plan.phasePlan.phase1SpellResistance).toHaveLength(1);
      expect(plan.phasePlan.phase2BanishmentWillSaves).toHaveLength(1);
      expect(plan.phasePlan.phase3VariableRolls).toHaveLength(0);

      const resisted = resolveDivineWordProposal(plan, {
        srRolls: { "sr:deaf-fiend": { naturalD20: 5 } }, // 5 + 15 = 20 < 25
      });
      expect(resisted.status).toBe("resolved-proposal");
      expect(resisted.targets.find((t) => t.actorId === "deaf-fiend")?.banishment.status).toBe("resisted-by-sr");

      const banished = resolveDivineWordProposal(plan, {
        srRolls: { "sr:deaf-fiend": { naturalD20: 15 } }, // 15 + 15 = 30 >= 25
        banishmentWillSaves: { "will-banish:deaf-fiend": { naturalD20: 10 } }, // 10 + 8 - 4 = 14 < 22
      });
      expect(banished.status).toBe("resolved-proposal");
      const out = banished.targets.find((t) => t.actorId === "deaf-fiend")!;
      expect(out.mainEffects).toHaveLength(0);
      expect(out.banishment.status).toBe("banished-in-proposal");
    }
  });

  it("projeção privada é idêntica com e sem alvo oculto nas 4 palavras divinas", () => {
    for (const [spellId, casterAlign, targetAlign] of [
      ["dictum", "LB", "CN"],
      ["holy-word", "LB", "LM"],
      ["blasphemy", "LM", "NB"],
      ["word-of-chaos", "CB", "LN"],
    ] as const) {
      const visible = makeSyntheticTarget({
        actorId: "visible-1",
        alignment: targetAlign,
        hitDice: 15,
        perception: { knownToCaster: true, publicLabelPt: "Adversário" },
      });
      const hidden = makeSyntheticTarget({
        actorId: "hidden-1",
        alignment: targetAlign,
        hitDice: undefined,
        perception: { knownToCaster: false },
      });
      const baseCaster = makeSyntheticCaster({
        alignment: casterAlign,
        deity: { status: "worships-deity", alignment: casterAlign },
        effectiveCasterLevel: 15,
      });
      const clean = planDivineWordCast(makeSyntheticRequest({ spellId, caster: baseCaster, targets: [visible] }));
      const withHidden = planDivineWordCast(makeSyntheticRequest({ spellId, caster: baseCaster, targets: [visible, hidden] }));
      expect(clean.status).toBe("ready-for-resolution");
      expect(withHidden.status).toBe("requires-adjudication");
      for (const audience of ["caster-player", "observer-player"] as const) {
        expect(projectDivineWordProposalForAudience(clean, audience)).toEqual(
          projectDivineWordProposalForAudience(withHidden, audience),
        );
        expect(projectDivineWordResolutionForAudience(resolveDivineWordProposal(clean), audience)).toEqual(
          projectDivineWordResolutionForAudience(resolveDivineWordProposal(withHidden), audience),
        );
      }
    }
  });
});
