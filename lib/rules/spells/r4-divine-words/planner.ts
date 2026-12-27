import { evaluateCastEligibility, evaluateTargetAlignmentQualification } from "./alignment";
import { evaluateSingleEffectForTarget } from "./immunities";
import { DIVINE_WORD_EFFECT_DEFINITIONS, getDivineWordSpec } from "./sources";
import {
  R4_DIVINE_WORDS_CONTRACT_VERSION,
  type BanishmentWillSavePlanItem,
  type DivineWordCastRequest,
  type DivineWordHdBand,
  type DivineWordProposal,
  type DivineWordSpellSpec,
  type DivineWordTargetInput,
  type ProposalStatus,
  type RuleIssue,
  type SrCheckPlanItem,
  type TargetBanishmentPlan,
  type TargetEffectPlanItem,
  type TargetPerceptionInput,
  type TargetPlan,
  type VariableRollPlanItem,
} from "./types";

/** Congela recursivamente objetos/arrays para garantir proposta estritamente imutável. */
export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreeze(item);
    }
    return Object.freeze(value);
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    deepFreeze((value as Record<string, unknown>)[key]);
  }
  return Object.freeze(value);
}

function canonicalSerialize(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : JSON.stringify(String(value));
  }
  if (typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalSerialize(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalSerialize(record[k])}`).join(",")}}`;
}

/**
 * Fingerprint determinístico puro (duplo FNV-1a 32-bit -> 64 bits hex, compatível com target ES2017).
 * Zero dependência de `Math.random`, relógio, `BigInt` ou `node:crypto`.
 */
export function computeDeterministicFingerprint(payload: unknown): string {
  const serialized = canonicalSerialize(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < serialized.length; i += 1) {
    const ch = serialized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `r4dw-${hex1}${hex2}`;
}

/**
 * Classificação exata de DV reais (incluindo frações positivas como 0.25 e 0.5) contra o NC efetivo.
 * Nunca arredonda DV fracionários (`0.5` em `NC=10` resulta em `<= NC-5`, não `<= NC-10`).
 * DV `<= 0` ou não finito retorna `null` (exige adjudicação; nunca é tratado como morte automática).
 */
export function classifyDivineWordHdBand(
  targetHd: number | undefined,
  effectiveCasterLevel: number,
): DivineWordHdBand | null {
  if (targetHd === undefined || !Number.isFinite(targetHd) || targetHd <= 0) {
    return null;
  }
  if (targetHd > effectiveCasterLevel) {
    return "gt-cl";
  }
  if (targetHd <= effectiveCasterLevel - 10) {
    return "lte-cl-minus-10";
  }
  if (targetHd <= effectiveCasterLevel - 5) {
    return "lte-cl-minus-5";
  }
  if (targetHd <= effectiveCasterLevel - 1) {
    return "lte-cl-minus-1";
  }
  return "eq-cl-band";
}

function defaultPerception(target: DivineWordTargetInput): TargetPerceptionInput {
  if (target.perception) return target.perception;
  return {
    knownToCaster: false,
  };
}

function buildAutoIncludedCasterTarget(request: DivineWordCastRequest): DivineWordTargetInput {
  const { caster, planarContext } = request;
  return {
    actorId: caster.actorId,
    labelPt: caster.labelPt,
    team: caster.team,
    isAllyOfCaster: true,
    isCasterSelf: true,
    distanceFeet: 0,
    hasLineOfEffect: true,
    alignment: caster.alignment,
    hitDice: caster.hitDice,
    creatureType: caster.creatureType,
    subtypes: caster.subtypes,
    homePlaneId: planarContext.casterHomePlaneId,
    canHear: caster.canHear,
    isDeafened: caster.isDeafened,
    inSilenceZone: caster.inSilenceZone,
    spellResistance: caster.spellResistance,
    willSaveBonus: caster.willSaveBonus,
    immunities: caster.immunities,
    perception: {
      knownToCaster: true,
      publicLabelPt: caster.labelPt,
      disclosedToPlayers: {
        alignment: true,
        hitDice: true,
        creatureType: true,
        spellResistance: true,
        planarOrigin: true,
      },
    },
  };
}

function evaluateBanishmentForTarget(params: {
  readonly target: DivineWordTargetInput;
  readonly request: DivineWordCastRequest;
  readonly spec: DivineWordSpellSpec;
  readonly issues: RuleIssue[];
}): TargetBanishmentPlan {
  const { target, request, spec, issues } = params;
  const { planarContext, caster } = request;
  const base = {
    independentOfHearing: true as const,
    willPenalty: -4 as const,
    negatesOnlyBanishment: true as const,
    returnLockoutHours: 24 as const,
    returnLockoutMinutes: 1440 as const,
    returnLockoutRounds: 14400 as const,
    returnLockoutSeconds: 86400 as const,
    countsAsDeath: false as const,
    dropsLoot: false as const,
  };

  if (!planarContext.currentPlaneId || !planarContext.casterHomePlaneId) {
    issues.push({
      code: "missing-planar-context-for-banishment",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt:
        "Plano atual ou plano natal do conjurador ausente; não é possível determinar elegibilidade de banimento extraplanar.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "missing-planar-context",
      reasonPt: "Plano atual ou plano natal do conjurador ausente; exige adjudicação.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    };
  }

  if (planarContext.casterHomePlaneId !== planarContext.currentPlaneId) {
    return {
      ...base,
      status: "not-applicable",
      reasonCode: "caster-not-on-home-plane",
      reasonPt: `Conjurador está em '${planarContext.currentPlaneId}', fora do seu plano natal '${planarContext.casterHomePlaneId}'; banimento não se aplica.`,
      srdReference: `SRD 3.5 ('if you are on your home plane when you cast this spell')`,
    };
  }

  if (planarContext.currentPlaneIsTransitive === "unknown") {
    issues.push({
      code: "unknown-transitive-plane-status",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt:
        "Não foi confirmado se o plano atual é transitório (Astral/Etéreo/Sombras, onde nenhuma criatura possui subtipo extraplanar).",
      srdReference: "MM 3.5 Extraplanar Subtype (PDF p. 316)",
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "unknown-transitive-plane",
      reasonPt: "Status transitório do plano atual desconhecido; exige adjudicação.",
      srdReference: "MM 3.5 Extraplanar Subtype (PDF p. 316)",
    };
  }

  if (planarContext.currentPlaneIsTransitive === true) {
    return {
      ...base,
      status: "not-applicable",
      reasonCode: "transitive-plane-no-extraplanar",
      reasonPt:
        "Em planos transitórios (Astral, Etéreo, Sombras), nenhuma criatura possui o subtipo Extraplanar (MM 3.5 p. 316); banimento não se aplica.",
      srdReference: "MM 3.5 Extraplanar Subtype (PDF p. 316)",
    };
  }

  // Determinação do status Extraplanar do alvo
  const subtypeList = (target.subtypes ?? []).map((s) => s.toLowerCase());
  const derivedFromHomePlane =
    target.homePlaneId !== undefined
      ? target.homePlaneId !== planarContext.currentPlaneId
      : undefined;

  let isExtraplanar: boolean | undefined;

  if (target.isExtraplanar === "unknown") {
    isExtraplanar = undefined;
  } else if (typeof target.isExtraplanar === "boolean") {
    if (
      derivedFromHomePlane !== undefined &&
      derivedFromHomePlane !== target.isExtraplanar
    ) {
      issues.push({
        code: "conflicting-extraplanar-data",
        severity: "adjudication",
        scope: "banishment",
        targetActorId: target.actorId,
        messagePt: `Conflito nos dados planares do alvo: isExtraplanar=${String(target.isExtraplanar)} diverge de homePlaneId='${target.homePlaneId}' vs plano atual '${planarContext.currentPlaneId}'.`,
        srdReference: "MM 3.5 Extraplanar Subtype (PDF p. 316)",
      });
      return {
        ...base,
        status: "requires-adjudication",
        reasonCode: "conflicting-extraplanar-data",
        reasonPt: "Conflito entre flag `isExtraplanar` e `homePlaneId` do alvo; exige adjudicação.",
        srdReference: "MM 3.5 Extraplanar Subtype (PDF p. 316)",
      };
    }
    isExtraplanar = target.isExtraplanar;
  } else if (derivedFromHomePlane !== undefined) {
    isExtraplanar = derivedFromHomePlane;
  } else if (subtypeList.includes("extraplanar")) {
    isExtraplanar = true;
  }

  if (isExtraplanar === undefined) {
    issues.push({
      code: "missing-target-planar-origin",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt:
        "Plano natal / status extraplanar do alvo ausente enquanto o conjurador está em seu plano natal; exige adjudicação.",
      srdReference: "SRD 3.5 & MM 3.5 Extraplanar Subtype (PDF p. 316)",
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "missing-target-planar-origin",
      reasonPt: "Origem planar / subtipo extraplanar do alvo ausente; exige adjudicação.",
      srdReference: "SRD 3.5 & MM 3.5 Extraplanar Subtype (PDF p. 316)",
    };
  }

  if (!isExtraplanar) {
    return {
      ...base,
      status: "not-applicable",
      reasonCode: "target-not-extraplanar",
      reasonPt: "Alvo é nativo do plano atual (não extraplanar); banimento não se aplica.",
      srdReference: "SRD 3.5 & MM 3.5 Extraplanar Subtype (PDF p. 316)",
    };
  }

  const imm = target.immunities ?? {};
  if (imm.immuneToBanishment === true) {
    return {
      ...base,
      status: "immune",
      reasonCode: "explicit-banishment-immunity",
      reasonPt: "Alvo possui imunidade explícita a banimento.",
      srdReference: "SRD 3.5 Special Immunity",
    };
  }
  if (imm.immuneToBanishment === "unknown") {
    issues.push({
      code: "unknown-banishment-immunity",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt: "Imunidade a banimento desconhecida; exige adjudicação.",
      srdReference: "SRD 3.5 Special Immunity",
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "unknown-banishment-immunity",
      reasonPt: "Imunidade a banimento desconhecida; exige adjudicação.",
      srdReference: "SRD 3.5 Special Immunity",
    };
  }

  if (imm.dimensionalAnchorActive === true) {
    return {
      ...base,
      status: "blocked-by-dimensional-anchor",
      reasonCode: "blocked-by-dimensional-anchor",
      reasonPt:
        "Âncora Dimensional / Tranca Dimensional bloqueia completamente viagem extradimensional (PHB p. 175), impedindo o banimento sem anular os efeitos principais de DV.",
      srdReference: "SRD 3.5 Dimensional Anchor (PHB p. 175)",
    };
  }
  if (imm.dimensionalAnchorActive === "unknown") {
    issues.push({
      code: "unknown-dimensional-anchor",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt: "Estado de Âncora Dimensional desconhecido para alvo extraplanar; exige adjudicação.",
      srdReference: "SRD 3.5 Dimensional Anchor",
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "unknown-dimensional-anchor",
      reasonPt: "Estado de Âncora Dimensional desconhecido; exige adjudicação.",
      srdReference: "SRD 3.5 Dimensional Anchor",
    };
  }

  if (target.inSilenceZone === true || imm.immuneToSonic === true) {
    issues.push({
      code: "banishment-vs-silence-or-sonic-immunity-adjudication",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt:
        "Tensão textual no SRD 3.5: a magia tem descritor [Sônico] (Silêncio protege contra ataques sônicos), mas o banimento afirma ocorrer independentemente de o alvo ouvir a palavra; exige adjudicação explícita do Mestre.",
      srdReference: `SRD 3.5 Silence vs ${spec.nameEn} ('regardless of whether the creatures hear')`,
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "silence-or-sonic-immunity-vs-banishment-srd-tension",
      reasonPt:
        "Alvo sob Silêncio ou imunidade sônica frente à cláusula 'independente de audição' do banimento; exige adjudicação.",
      srdReference: `SRD 3.5 Silence vs ${spec.nameEn}`,
    };
  }
  if (target.inSilenceZone === "unknown" || imm.immuneToSonic === "unknown") {
    issues.push({
      code: "unknown-silence-or-sonic-for-banishment",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt: "Estado de Silêncio ou imunidade sônica desconhecido para avaliar banimento; exige adjudicação.",
      srdReference: `SRD 3.5 Silence / ${spec.nameEn}`,
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "unknown-silence-or-sonic-for-banishment",
      reasonPt: "Estado de Silêncio ou imunidade sônica desconhecido; exige adjudicação.",
      srdReference: `SRD 3.5 Silence / ${spec.nameEn}`,
    };
  }

  if (caster.spellSaveDc === undefined || !Number.isFinite(caster.spellSaveDc)) {
    issues.push({
      code: "missing-spell-save-dc-for-banishment",
      severity: "adjudication",
      scope: "banishment",
      targetActorId: target.actorId,
      messagePt:
        "CD do teste de resistência da magia (`spellSaveDc`) ausente para resolver o teste de Vontade (-4) do banimento extraplanar.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
    return {
      ...base,
      status: "requires-adjudication",
      reasonCode: "missing-spell-save-dc",
      reasonPt: "CD de resistência ausente para o teste de Vontade (-4) do banimento; exige adjudicação.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    };
  }

  if (!Number.isInteger(target.willSaveBonus)) {
    issues.push({
      code: "missing-will-save-bonus-for-banishment",
      severity: "adjudication", scope: "banishment", targetActorId: target.actorId,
      messagePt: "Bônus de Vontade real precisa ser congelado pelo host antes da resolução.",
      srdReference: "SRD 3.5 Divine Words / Will Save",
    });
    return { ...base, status: "requires-adjudication", reasonCode: "missing-will-save-bonus", reasonPt: "Bônus de Vontade ausente; exige adjudicação.", srdReference: "SRD 3.5 Divine Words / Will Save" };
  }

  return {
    ...base,
    status: "applicable",
    saveRollId: `will-banish:${target.actorId}`,
    spellSaveDc: caster.spellSaveDc,
    reasonCode: "extraplanar-banishment-applicable",
    reasonPt: `Alvo extraplanar elegível (independente de audição): Vontade com penalidade -4 contra CD ${caster.spellSaveDc} anula SOMENTE o banimento; falha bane para o plano natal sem retorno por 24h (não é morte nem loot).`,
    srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
  };
}

function evaluateSingleTarget(params: {
  readonly target: DivineWordTargetInput;
  readonly autoIncludedCasterSelf: boolean;
  readonly request: DivineWordCastRequest;
  readonly spec: DivineWordSpellSpec;
  readonly effectiveCasterLevel: number;
}): TargetPlan {
  const { target, autoIncludedCasterSelf, request, spec, effectiveCasterLevel } = params;
  const perception = defaultPerception(target);
  const issues: RuleIssue[] = [];
  const isCasterSelf = target.actorId === request.caster.actorId;

  const notApplicableBanishment = (reasonCode: string, reasonPt: string): TargetBanishmentPlan => ({
    status: "not-applicable",
    independentOfHearing: true,
    willPenalty: -4,
    negatesOnlyBanishment: true,
    returnLockoutHours: 24,
    returnLockoutMinutes: 1440,
    returnLockoutRounds: 14400,
    returnLockoutSeconds: 86400,
    countsAsDeath: false,
    dropsLoot: false,
    reasonCode,
    reasonPt,
    srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
  });

  // 1. Espacialidade e Linha de Efeito da dispersão (40 pés contornando esquinas)
  if (
    target.distanceFeet === undefined ||
    !Number.isFinite(target.distanceFeet) ||
    target.distanceFeet < 0
  ) {
    issues.push({
      code: "missing-or-invalid-distance",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt:
        "Distância real de dispersão até o alvo ausente ou inválida; exige adjudicação sem assumir inclusão na área.",
      srdReference: "PHB 3.5 Spread / Area (PDF p. 154)",
    });
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "requires-adjudication",
      mainPackageStatus: "requires-adjudication",
      mainPackageReasonPt: "Distância de dispersão ausente ou inválida.",
      mainEffects: [],
      banishment: notApplicableBanishment("pending-spatial-adjudication", "Aguardando distância válida."),
      spellResistance: {
        status: "not-needed",
        reasonPt: "Aguardando adjudicação espacial antes de planejar RM.",
      },
      issues,
    };
  }

  if (target.distanceFeet > spec.areaRadiusFeet) {
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "unaffected",
      unaffectedReasonCode: "outside-area",
      unaffectedReasonPt: `Alvo a ${target.distanceFeet} pés excede o raio da dispersão de ${spec.areaRadiusFeet} pés.`,
      mainPackageStatus: "unaffected",
      mainPackageReasonPt: "Fora do raio da dispersão de 40 pés.",
      mainEffects: [],
      banishment: notApplicableBanishment("outside-area", "Alvo fora da área de 40 pés."),
      spellResistance: { status: "not-needed", reasonPt: "Alvo fora da área." },
      issues,
    };
  }

  if (target.hasLineOfEffect === false) {
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "unaffected",
      unaffectedReasonCode: "no-line-of-effect",
      unaffectedReasonPt: "Sem Linha de Efeito (barreira total bloqueia a dispersão até o alvo).",
      mainPackageStatus: "unaffected",
      mainPackageReasonPt: "Bloqueado por ausência de Linha de Efeito.",
      mainEffects: [],
      banishment: notApplicableBanishment("no-line-of-effect", "Sem Linha de Efeito até o alvo."),
      spellResistance: { status: "not-needed", reasonPt: "Sem Linha de Efeito." },
      issues,
    };
  }

  if (target.hasLineOfEffect === undefined || target.hasLineOfEffect === "unknown") {
    issues.push({
      code: "missing-line-of-effect",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt:
        "Linha de Efeito da dispersão até o alvo ausente ou desconhecida; exige adjudicação.",
      srdReference: "PHB 3.5 Line of Effect & Spread (PDF p. 154)",
    });
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "requires-adjudication",
      mainPackageStatus: "requires-adjudication",
      mainPackageReasonPt: "Linha de Efeito desconhecida.",
      mainEffects: [],
      banishment: notApplicableBanishment("pending-loe-adjudication", "Aguardando Linha de Efeito."),
      spellResistance: {
        status: "not-needed",
        reasonPt: "Aguardando adjudicação de Linha de Efeito.",
      },
      issues,
    };
  }

  // 2. Tendência do alvo (+ subtipos de tendência MM 3.5)
  if (!target.alignment) {
    issues.push({
      code: "missing-target-alignment",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt:
        "Tendência do alvo ausente; não é permitido assumir Neutro ou deduzir elegibilidade.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "requires-adjudication",
      mainPackageStatus: "requires-adjudication",
      mainPackageReasonPt: "Tendência do alvo ausente.",
      mainEffects: [],
      banishment: notApplicableBanishment(
        "pending-alignment-adjudication",
        "Aguardando tendência do alvo.",
      ),
      spellResistance: { status: "not-needed", reasonPt: "Aguardando tendência do alvo." },
      issues,
    };
  }

  const alignmentEval = evaluateTargetAlignmentQualification(
    target.alignment,
    target.subtypes,
    spec,
  );
  if (!alignmentEval.qualified) {
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "unaffected",
      unaffectedReasonCode: alignmentEval.reasonCode,
      unaffectedReasonPt: alignmentEval.reasonPt,
      effectiveTargetAlignment: target.alignment,
      alignmentQualified: false,
      mainPackageStatus: "unaffected",
      mainPackageReasonPt: alignmentEval.reasonPt,
      mainEffects: [],
      banishment: notApplicableBanishment(alignmentEval.reasonCode, alignmentEval.reasonPt),
      spellResistance: { status: "not-needed", reasonPt: "Alvo imune por tendência." },
      issues,
    };
  }

  // 3. Dados de Vida reais vs NC efetivo
  const hdBand = classifyDivineWordHdBand(target.hitDice, effectiveCasterLevel);
  if (hdBand === null) {
    issues.push({
      code:
        target.hitDice !== undefined && target.hitDice <= 0
          ? "invalid-non-positive-hit-dice"
          : "missing-real-hit-dice",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt:
        target.hitDice !== undefined && target.hitDice <= 0
          ? `DV real inválido (${String(target.hitDice)}): criaturas no SRD 3.5 possuem DV positivos (inclusive frações como 0.25 ou 0.5). Nunca converter 0 DV em abate automático.`
          : "DV real do alvo ausente; exige adjudicação explícita sem assumir faixa nem gastar/rolar.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "requires-adjudication",
      effectiveTargetAlignment: target.alignment,
      alignmentQualified: true,
      mainPackageStatus: "requires-adjudication",
      mainPackageReasonPt: "DV real ausente ou inválido (<= 0).",
      mainEffects: [],
      banishment: notApplicableBanishment("pending-hd-adjudication", "Aguardando DV real válido."),
      spellResistance: { status: "not-needed", reasonPt: "Aguardando DV real válido." },
      issues,
    };
  }

  if (hdBand === "gt-cl") {
    const reason = `Alvo possui ${target.hitDice} DV, excedendo o NC efetivo (${effectiveCasterLevel}); completamente imune a ${spec.nameEn} (efeitos de DV e banimento).`;
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "unaffected",
      unaffectedReasonCode: "hd-exceeds-caster-level",
      unaffectedReasonPt: reason,
      hdBand,
      effectiveTargetHd: target.hitDice,
      effectiveTargetAlignment: target.alignment,
      alignmentQualified: true,
      mainPackageStatus: "unaffected",
      mainPackageReasonPt: reason,
      mainEffects: [],
      banishment: notApplicableBanishment("hd-exceeds-caster-level", reason),
      spellResistance: { status: "not-needed", reasonPt: "DV > NC: alvo imune sem teste de RM." },
      issues,
    };
  }

  // 4. Canal 1 — Pacote Principal de Efeitos Cumulativos de DV
  const tier = spec.tiers.find((t) => t.band === hdBand)!;
  const imm = target.immunities ?? {};
  let mainPackageStatus: TargetPlan["mainPackageStatus"] = "applicable";
  let mainPackageReasonPt = `Faixa '${hdBand}' (${target.hitDice} DV vs NC ${effectiveCasterLevel}): efeitos cumulativos [${tier.cumulativeEffects.join(", ")}].`;
  let mainEffects: TargetEffectPlanItem[] = [];

  if (target.inSilenceZone === true) {
    mainPackageStatus = "blocked-by-silence";
    mainPackageReasonPt = spec.requiresHearingForMainEffects
      ? `Alvo em área de Silêncio: bloqueia tanto a audição exigida quanto o ataque [Sônico] de ${spec.nameEn}.`
      : `Alvo em área de Silêncio: SRD Silence bloqueia som e ataques [Sônico] de entrarem na área de ${spec.nameEn}.`;
  } else if (target.inSilenceZone === "unknown") {
    mainPackageStatus = "requires-adjudication";
    mainPackageReasonPt = "Estado de Silêncio na posição do alvo desconhecido; exige adjudicação.";
    issues.push({
      code: "unknown-target-silence-zone",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt: mainPackageReasonPt,
      srdReference: "SRD 3.5 Silence",
    });
  } else if (imm.immuneToSonic === true) {
    mainPackageStatus = "immune-sonic";
    mainPackageReasonPt = `Alvo possui imunidade explícita a efeitos [Sônico]; imune ao pacote principal de ${spec.nameEn}.`;
  } else if (imm.immuneToSonic === "unknown") {
    mainPackageStatus = "requires-adjudication";
    mainPackageReasonPt = "Imunidade sônica do alvo desconhecida; exige adjudicação.";
    issues.push({
      code: "unknown-sonic-immunity",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt: mainPackageReasonPt,
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
  } else if (spec.requiresHearingForMainEffects) {
    // Holy Word / Word of Chaos: texto SRD/PHB EXIGE explicitamente que o alvo ouça
    const cannotHear = target.canHear === false || target.isDeafened === true;
    const hearingKnownTrue =
      target.canHear === true || (target.canHear === undefined && target.isDeafened === false);

    if (cannotHear) {
      mainPackageStatus = "blocked-by-hearing";
      mainPackageReasonPt = `${spec.nameEn} exige explicitamente que o alvo ouça a palavra (SRD/PHB); alvo surdo ou incapaz de ouvir fica imune ao pacote principal de DV.`;
    } else if (!hearingKnownTrue) {
      mainPackageStatus = "requires-adjudication";
      mainPackageReasonPt = `${spec.nameEn} exige audição do alvo, mas o estado auditivo (canHear/isDeafened) não foi confirmado; exige adjudicação.`;
      issues.push({
        code: "missing-hearing-state-for-auditory-word",
        severity: "adjudication",
        scope: "target",
        targetActorId: target.actorId,
        messagePt: mainPackageReasonPt,
        srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
      });
    }
  } else {
    // Dictum / Blasphemy: texto SRD/PHB NÃO inclui cláusula 'que ouça' no pacote principal
    if (target.canHear === false || target.isDeafened === true) {
      issues.push({
        code: "non-auditory-variant-affects-deafened-target",
        severity: "info",
        scope: "target",
        targetActorId: target.actorId,
        messagePt: `${spec.nameEn} não exige cláusula 'que ouça' no texto primário SRD/PHB para os efeitos de DV; alvo surdo fora de Silêncio permanece elegível ao pacote principal.`,
        srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
      });
    }
  }

  if (mainPackageStatus === "applicable") {
    mainEffects = tier.cumulativeEffects.map((effectKind) => {
      const evaluated = evaluateSingleEffectForTarget({
        targetActorId: target.actorId,
        effectKind,
        creatureType: target.creatureType,
        subtypes: target.subtypes,
        immunities: target.immunities,
      });
      if (evaluated.status === "requires-adjudication") {
        issues.push({
          code: evaluated.reasonCode,
          severity: "adjudication",
          scope: "effect",
          targetActorId: target.actorId,
          effectKind,
          messagePt: evaluated.reasonPt,
          srdReference: evaluated.srdReference,
        });
      }
      return evaluated;
    });
  }

  // 5. Canal 2 — Banimento Extraplanar Separado (independente de audição)
  const banishment = evaluateBanishmentForTarget({
    target,
    request,
    spec,
    issues,
  });

  // 6. Resistência à Magia (RM) compartilhada (1 teste por alvo/cast se algum canal puder afetar)
  const anyMainApplicable = mainEffects.some((e) => e.status === "applicable");
  const anyMainAdjudication =
    mainPackageStatus === "requires-adjudication" ||
    mainEffects.some((e) => e.status === "requires-adjudication");
  const banishmentApplicable = banishment.status === "applicable";
  const banishmentAdjudication = banishment.status === "requires-adjudication";

  const canAffectAnything = anyMainApplicable || banishmentApplicable;
  const hasAnyAdjudication = anyMainAdjudication || banishmentAdjudication;

  let spellResistancePlan: TargetPlan["spellResistance"];

  if (!canAffectAnything && !hasAnyAdjudication) {
    // Ex.: Holy Word em alvo surdo e não extraplanar, ou imune a todos os efeitos da faixa sem banimento
    return {
      actorId: target.actorId,
      labelPt: target.labelPt,
      team: target.team,
      isAllyOfCaster: target.isAllyOfCaster,
      isCasterSelf,
      autoIncludedCasterSelf,
      perception,
      status: "unaffected",
      unaffectedReasonCode:
        mainPackageStatus === "blocked-by-hearing"
          ? "immune-cannot-hear-and-no-banishment"
          : mainPackageStatus === "blocked-by-silence"
            ? "blocked-by-silence-and-no-banishment"
            : mainPackageStatus === "immune-sonic"
              ? "immune-sonic-and-no-banishment"
              : "all-effects-immune-and-no-banishment",
      unaffectedReasonPt: `${mainPackageReasonPt} ${banishment.reasonPt}`,
      hdBand,
      effectiveTargetHd: target.hitDice,
      effectiveTargetAlignment: target.alignment,
      alignmentQualified: true,
      mainPackageStatus,
      mainPackageReasonPt,
      mainEffects,
      banishment,
      spellResistance: {
        status: "not-needed",
        reasonPt: "Nenhum efeito principal nem banimento aplicável ao alvo; sem rolagem de RM.",
      },
      issues,
    };
  }

  const srInput = target.spellResistance;
  if (isCasterSelf) {
    // SRD Spell Resistance: a creature’s RM never interferes with its own spells.
    spellResistancePlan = { status: "not-needed", targetSr: 0, reasonPt: "RM própria não interfere na própria magia." };
  } else if (!srInput || srInput.kind === "unknown") {
    issues.push({
      code: "missing-spell-resistance",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt:
        "Resistência à Magia (RM) do alvo ausente ou desconhecida; exige adjudicação explícita sem assumir RM 0.",
      srdReference: "SRD 3.5 Spell Resistance (PHB p. 156)",
    });
    spellResistancePlan = {
      status: "requires-adjudication",
      reasonPt: "RM do alvo ausente/desconhecida; exige adjudicação.",
    };
  } else if (srInput.kind === "spell-immunity") {
    spellResistancePlan = {
      status: "auto-resisted-spell-immunity",
      reasonPt: `Imunidade à Magia determinística (sem d20): ${srInput.reasonPt}`,
    };
  } else if (
    srInput.kind === "none" ||
    srInput.value <= 0 ||
    srInput.loweredVoluntarily === true
  ) {
    spellResistancePlan = {
      status: "not-needed",
      targetSr: srInput.kind === "value" ? srInput.value : 0,
      reasonPt:
        srInput.kind === "value" && srInput.loweredVoluntarily
          ? `RM ${srInput.value} voluntariamente suprimida pelo alvo; sem rolagem de RM.`
          : "Alvo sem RM ativa; sem rolagem de RM.",
    };
  } else if (!Number.isFinite(srInput.value) || !Number.isInteger(srInput.value)) {
    issues.push({
      code: "invalid-spell-resistance-value",
      severity: "adjudication",
      scope: "target",
      targetActorId: target.actorId,
      messagePt: `Valor de RM inválido (${String(srInput.value)}); exige inteiro positivo ou adjudicação.`,
      srdReference: "SRD 3.5 Spell Resistance",
    });
    spellResistancePlan = {
      status: "requires-adjudication",
      reasonPt: "Valor de RM inválido; exige adjudicação.",
    };
  } else {
    const penBonus = request.caster.srPenetrationBonus ?? 0;
    spellResistancePlan = {
      status: "sr-check-required",
      srRollId: `sr:${target.actorId}`,
      targetSr: srInput.value,
      casterCheckBonus: effectiveCasterLevel + penBonus,
      reasonPt: `1 teste de RM compartilhado por alvo/cast: 1d20 + ${effectiveCasterLevel + penBonus} contra RM ${srInput.value} (governa efeitos principais e banimento).`,
    };
  }

  const targetHasAdjudication =
    hasAnyAdjudication || spellResistancePlan.status === "requires-adjudication";

  return {
    actorId: target.actorId,
    labelPt: target.labelPt,
    team: target.team,
    isAllyOfCaster: target.isAllyOfCaster,
    isCasterSelf,
    autoIncludedCasterSelf,
    perception,
    status: targetHasAdjudication ? "requires-adjudication" : "eligible-for-resolution",
    hdBand,
    effectiveTargetHd: target.hitDice,
    effectiveTargetAlignment: target.alignment,
    alignmentQualified: true,
    mainPackageStatus,
    mainPackageReasonPt,
    mainEffects,
    banishment,
    spellResistance: spellResistancePlan,
    issues,
  };
}

/**
 * Planejador puro da Fatia R4-A.
 * Produz uma proposta imutável (`DivineWordProposal`) com plano de fases (RM → Save Banimento →
 * Rolagens de Duração/Magnitude → Settlement proposto), sem chamar engine, sem persistir,
 * sem gastar recursos e sem usar `Math.random`.
 */
export function planDivineWordCast(request: DivineWordCastRequest): DivineWordProposal {
  const spec = getDivineWordSpec(request.spellId);
  const eligibility = evaluateCastEligibility(request, spec);
  const allIssues: RuleIssue[] = [...eligibility.issues];

  // Verifica duplicidade de target actorId
  const seenIds = new Set<string>();
  let hasDuplicateTarget = false;
  for (const t of request.targets) {
    if (seenIds.has(t.actorId)) {
      hasDuplicateTarget = true;
      allIssues.push({
        code: "duplicate-target-actor-id",
        severity: "blocking",
        scope: "cast",
        targetActorId: t.actorId,
        messagePt: `Alvo duplicado na entrada ('${t.actorId}'); cada criatura na área deve ser avaliada exatamente uma vez.`,
        srdReference: "DVinte R4-A Closed Contract",
      });
    }
    seenIds.add(t.actorId);
  }

  const castBlocked = eligibility.status === "blocked" || hasDuplicateTarget;
  const castAdjudication = !castBlocked && eligibility.status === "requires-adjudication";

  const targets: TargetPlan[] = [];
  const phase1SpellResistance: SrCheckPlanItem[] = [];
  const phase2BanishmentWillSaves: BanishmentWillSavePlanItem[] = [];
  const phase3VariableRolls: VariableRollPlanItem[] = [];

  if (!castBlocked && !castAdjudication && request.caster.effectiveCasterLevel !== undefined) {
    const effectiveCl = request.caster.effectiveCasterLevel;
    const penBonus = request.caster.srPenetrationBonus ?? 0;

    // Garante inclusão do próprio conjurador na área (0 pés, sem autoexcluir)
    const hasExplicitSelf = request.targets.some((t) => t.actorId === request.caster.actorId);
    const orderedInputs: Array<{ input: DivineWordTargetInput; autoSelf: boolean }> =
      request.targets.map((input) => ({ input: input.actorId === request.caster.actorId ? buildAutoIncludedCasterTarget(request) : input, autoSelf: false }));
    if (!hasExplicitSelf) {
      orderedInputs.unshift({
        input: buildAutoIncludedCasterTarget(request),
        autoSelf: true,
      });
    }

    for (const entry of orderedInputs) {
      const targetPlan = evaluateSingleTarget({
        target: entry.input,
        autoIncludedCasterSelf: entry.autoSelf,
        request,
        spec,
        effectiveCasterLevel: effectiveCl,
      });
      targets.push(targetPlan);
      allIssues.push(...targetPlan.issues);
    }

    const anyTargetAdjudication = targets.some((t) => t.status === "requires-adjudication");

    // Somente enfileira fases de rolagem se não houver dados ausentes pendentes de adjudicação
    if (!anyTargetAdjudication) {
      for (const t of targets) {
        if (t.status !== "eligible-for-resolution") continue;
        if (t.spellResistance.status === "auto-resisted-spell-immunity") continue;

        const srRollId = t.spellResistance.srRollId;
        if (t.spellResistance.status === "sr-check-required" && srRollId && t.spellResistance.targetSr !== undefined) {
          phase1SpellResistance.push({
            rollId: srRollId,
            targetActorId: t.actorId,
            targetSr: t.spellResistance.targetSr,
            effectiveCasterLevel: effectiveCl,
            srPenetrationBonus: penBonus,
            totalBonus: effectiveCl + penBonus,
            sharedAcrossMainAndBanishment: true,
            natural1AutoFail: false,
            natural20AutoSuccess: false,
          });
        }

        if (
          t.banishment.status === "applicable" &&
          t.banishment.saveRollId &&
          t.banishment.spellSaveDc !== undefined
        ) {
          const matchingInput = orderedInputs.find((e) => e.input.actorId === t.actorId)?.input;
          phase2BanishmentWillSaves.push({
            rollId: t.banishment.saveRollId,
            targetActorId: t.actorId,
            contingentOnSrRollId: srRollId,
            saveType: "will",
            savePenalty: -4,
            targetWillBonus: matchingInput?.willSaveBonus,
            spellSaveDc: t.banishment.spellSaveDc,
            negatesOnlyBanishment: true,
            natural1AutoFail: true,
            natural20AutoSuccess: true,
          });
        }

        for (const eff of t.mainEffects) {
          if (eff.status !== "applicable") continue;
          const def = DIVINE_WORD_EFFECT_DEFINITIONS[eff.kind];
          if (
            eff.durationRollId &&
            def.duration.kind === "rolled" &&
            def.duration.dice &&
            def.duration.minValue !== undefined &&
            def.duration.maxValue !== undefined
          ) {
            phase3VariableRolls.push({
              rollId: eff.durationRollId,
              kind: "duration",
              targetActorId: t.actorId,
              effectKind: eff.kind,
              contingentOnSrRollId: srRollId,
              dice: def.duration.dice,
              minValue: def.duration.minValue,
              maxValue: def.duration.maxValue,
              unit: def.duration.unit,
            });
          }
          if (
            eff.magnitudeRollId &&
            def.magnitudeDice &&
            def.magnitudeMin !== undefined &&
            def.magnitudeMax !== undefined
          ) {
            phase3VariableRolls.push({
              rollId: eff.magnitudeRollId,
              kind: "magnitude",
              targetActorId: t.actorId,
              effectKind: eff.kind,
              contingentOnSrRollId: srRollId,
              dice: def.magnitudeDice,
              minValue: def.magnitudeMin,
              maxValue: def.magnitudeMax,
              unit: "strength-penalty-points",
            });
          }
        }
      }
    }
  }

  const anyTargetAdjudication = targets.some((t) => t.status === "requires-adjudication");
  const status: ProposalStatus = castBlocked
    ? "blocked"
    : castAdjudication || anyTargetAdjudication
      ? "requires-adjudication"
      : "ready-for-resolution";

  const proposalBody = {
    contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
    proposalId: request.proposalId,
    spellId: request.spellId,
    spellSpec: spec,
    status,
    mutatesEngineState: false as const,
    promotesCompendiumBadge: false as const,
    activatesRuntimeCasting: false as const,
    effectiveCasterLevel:
      request.caster.effectiveCasterLevel !== undefined &&
      Number.isFinite(request.caster.effectiveCasterLevel)
        ? request.caster.effectiveCasterLevel
        : null,
    effectiveSpellLevel:
      request.caster.effectiveSpellLevel !== undefined &&
      Number.isFinite(request.caster.effectiveSpellLevel)
        ? request.caster.effectiveSpellLevel
        : null,
    spellSaveDc:
      request.caster.spellSaveDc !== undefined && Number.isFinite(request.caster.spellSaveDc)
        ? request.caster.spellSaveDc
        : null,
    eligibility,
    resourceCommitment: {
      spendsResourcesNow: false as const,
      mustNotSpendResources: status !== "ready-for-resolution",
      requiredSpellCircle:
        request.caster.effectiveSpellLevel !== undefined &&
        Number.isFinite(request.caster.effectiveSpellLevel)
          ? request.caster.effectiveSpellLevel
          : null,
      sourceKind: request.castingSource.kind,
      listOrDomainId: request.castingSource.listOrDomainId,
      requiresHostAtomicDeductionOnCommit: true as const,
    },
    targets,
    phasePlan: {
      phase1SpellResistance,
      phase2BanishmentWillSaves,
      phase3VariableRolls,
      phase4SettlementMode: "pure-proposal-only-no-engine-mutation" as const,
    },
    issues: allIssues,
  };

  const replayFingerprint = computeDeterministicFingerprint(proposalBody);

  return deepFreeze({
    ...proposalBody,
    replayFingerprint,
  });
}
