import type {
  AlignmentDescriptor,
  CastEligibilityReport,
  CreatureSubtype,
  DecomposedAlignment,
  DivineWordAlignment,
  DivineWordCastRequest,
  DivineWordDomainId,
  DivineWordSpellSpec,
  GoodEvilAxis,
  LawChaosAxis,
  RuleIssue,
} from "./types";

const ALIGNMENT_TABLE: Readonly<Record<DivineWordAlignment, DecomposedAlignment>> = Object.freeze({
  LB: Object.freeze({ code: "LB", lawChaos: "lawful", goodEvil: "good" }),
  NB: Object.freeze({ code: "NB", lawChaos: "neutral", goodEvil: "good" }),
  CB: Object.freeze({ code: "CB", lawChaos: "chaotic", goodEvil: "good" }),
  LN: Object.freeze({ code: "LN", lawChaos: "lawful", goodEvil: "neutral" }),
  N: Object.freeze({ code: "N", lawChaos: "neutral", goodEvil: "neutral" }),
  CN: Object.freeze({ code: "CN", lawChaos: "chaotic", goodEvil: "neutral" }),
  LM: Object.freeze({ code: "LM", lawChaos: "lawful", goodEvil: "evil" }),
  NM: Object.freeze({ code: "NM", lawChaos: "neutral", goodEvil: "evil" }),
  CM: Object.freeze({ code: "CM", lawChaos: "chaotic", goodEvil: "evil" }),
});

const LAW_CHAOS_INDEX: Readonly<Record<LawChaosAxis, number>> = Object.freeze({
  lawful: -1,
  neutral: 0,
  chaotic: 1,
});

const GOOD_EVIL_INDEX: Readonly<Record<GoodEvilAxis, number>> = Object.freeze({
  good: -1,
  neutral: 0,
  evil: 1,
});

const ALIGNMENT_DOMAIN_DESCRIPTOR: Readonly<
  Partial<Record<DivineWordDomainId, AlignmentDescriptor>>
> = Object.freeze({
  "domain:law": "lawful",
  "domain:good": "good",
  "domain:evil": "evil",
  "domain:chaos": "chaotic",
});

export function decomposeAlignment(alignment: DivineWordAlignment): DecomposedAlignment {
  return ALIGNMENT_TABLE[alignment];
}

/**
 * Regra SRD 3.5 (Cleric — Chaotic, Evil, Good, and Lawful Spells):
 * Neutralidade em um eixo NÃO é oposição ao descritor.
 * Somente o polo oposto (Caótico vs Leal; Mau vs Bom) constitui oposição.
 */
export function isAlignmentOpposedToDescriptor(
  alignment: DivineWordAlignment,
  descriptor: AlignmentDescriptor,
): boolean {
  const { lawChaos, goodEvil } = decomposeAlignment(alignment);
  switch (descriptor) {
    case "lawful":
      return lawChaos === "chaotic";
    case "chaotic":
      return lawChaos === "lawful";
    case "good":
      return goodEvil === "evil";
    case "evil":
      return goodEvil === "good";
  }
}

/**
 * Regra SRD 3.5 (Cleric — Deity, Domains, and Domain Spells):
 * Um domínio de tendência (Chaos, Evil, Good, Law) exige que a tendência do próprio clérigo
 * corresponda ao domínio (neutralidade no eixo NÃO basta para possuir domínio de tendência).
 */
export function alignmentMatchesDescriptor(
  alignment: DivineWordAlignment,
  descriptor: AlignmentDescriptor,
): boolean {
  const { lawChaos, goodEvil } = decomposeAlignment(alignment);
  switch (descriptor) {
    case "lawful":
      return lawChaos === "lawful";
    case "chaotic":
      return lawChaos === "chaotic";
    case "good":
      return goodEvil === "good";
    case "evil":
      return goodEvil === "evil";
  }
}

/**
 * Regra SRD 3.5 (Cleric — Alignment, PHB p. 30):
 * - A tendência do clérigo deve estar a até 1 passo da tendência da divindade (no eixo Ordem/Caos
 *   OU no eixo Bem/Mal, nunca em ambos).
 * - Um clérigo não pode ser Neutro absoluto (`N`) a menos que sua divindade também seja Neutra (`N`).
 */
export function isClericAlignmentCompatibleWithDeity(
  clericAlignment: DivineWordAlignment,
  deityAlignment: DivineWordAlignment,
): { readonly compatible: boolean; readonly reasonPt?: string } {
  if (clericAlignment === "N" && deityAlignment !== "N") {
    return {
      compatible: false,
      reasonPt: `Clérigo Neutro absoluto (N) não pode venerar divindade de tendência ${deityAlignment} (SRD 3.5: Cleric Alignment).`,
    };
  }
  const c = decomposeAlignment(clericAlignment);
  const d = decomposeAlignment(deityAlignment);
  const steps =
    Math.abs(LAW_CHAOS_INDEX[c.lawChaos] - LAW_CHAOS_INDEX[d.lawChaos]) +
    Math.abs(GOOD_EVIL_INDEX[c.goodEvil] - GOOD_EVIL_INDEX[d.goodEvil]);
  if (steps > 1) {
    return {
      compatible: false,
      reasonPt: `Tendência do clérigo (${clericAlignment}) está a ${steps} passos da divindade (${deityAlignment}); máximo permitido no SRD 3.5 é 1 passo.`,
    };
  }
  return { compatible: true };
}

/**
 * Qualificação de alvo por tendência + subtipos de tendência (MM 3.5 p. 309, 315):
 * "Quaisquer efeitos que dependam da tendência afetam uma criatura com esse subtipo como se ela
 * possuísse essa tendência, não importa sua tendência verdadeira. Além disso, o indivíduo ainda
 * sofrerá os efeitos de acordo com sua própria tendência atual."
 */
export function evaluateTargetAlignmentQualification(
  targetAlignment: DivineWordAlignment,
  targetSubtypes: readonly CreatureSubtype[] | undefined,
  spec: DivineWordSpellSpec,
): { readonly qualified: boolean; readonly reasonCode: string; readonly reasonPt: string } {
  const actualMatchesSpell = alignmentMatchesDescriptor(targetAlignment, spec.alignmentDescriptor);
  const normalizedSubtypes = new Set((targetSubtypes ?? []).map((s) => s.toLowerCase()));
  const hasOpposedSubtype = normalizedSubtypes.has(spec.opposedAlignmentPole);

  if (!actualMatchesSpell) {
    return {
      qualified: true,
      reasonCode: "affected-by-actual-alignment",
      reasonPt: `Tendência real (${targetAlignment}) não possui componente [${spec.alignmentDescriptor}] e é elegível para ${spec.nameEn}.`,
    };
  }

  if (hasOpposedSubtype) {
    return {
      qualified: true,
      reasonCode: "affected-by-opposed-alignment-subtype",
      reasonPt: `Mesmo com tendência atual ${targetAlignment}, o subtipo [${spec.opposedAlignmentPole}] sujeita a criatura a efeitos dependentes de tendência como se fosse [${spec.opposedAlignmentPole}] (MM 3.5).`,
    };
  }

  return {
    qualified: false,
    reasonCode: "immune-by-alignment",
    reasonPt: `Tendência ${targetAlignment} corresponde ao descritor [${spec.alignmentDescriptor}] sem subtipo oposto [${spec.opposedAlignmentPole}]; imune a ${spec.nameEn}.`,
  };
}

export function evaluateCastEligibility(
  request: DivineWordCastRequest,
  spec: DivineWordSpellSpec,
): CastEligibilityReport {
  const issues: RuleIssue[] = [];

  if (request.authority !== "host-authoritative") {
    issues.push({
      code: "untrusted-client-authority",
      severity: "blocking",
      scope: "cast",
      messagePt:
        "Entrada recusada: cliente não é autoridade. Somente entrada autorizada pelo host oficial pode gerar proposta de Palavra Divina.",
      srdReference: "DVinte R4-A Closed Contract (host-authoritative ingress)",
    });
  }

  const { caster, castingSource } = request;

  // 1. Nível de Conjurador efetivo (NC real)
  if (caster.effectiveCasterLevel === undefined) {
    issues.push({
      code: "missing-effective-caster-level",
      severity: "adjudication",
      scope: "cast",
      messagePt:
        "Nível de conjurador efetivo (NC) ausente; adjudicação obrigatória sem gastar espaço nem rolar dados.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
  } else if (
    !Number.isFinite(caster.effectiveCasterLevel) ||
    !Number.isInteger(caster.effectiveCasterLevel) ||
    caster.effectiveCasterLevel < 1
  ) {
    issues.push({
      code: "invalid-effective-caster-level",
      severity: "blocking",
      scope: "cast",
      messagePt: `Nível de conjurador efetivo inválido (${String(caster.effectiveCasterLevel)}); exige inteiro >= 1.`,
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
  }

  // 2. Círculo efetivo da magia e progressão
  if (caster.effectiveSpellLevel === undefined) {
    issues.push({
      code: "missing-effective-spell-level",
      severity: "adjudication",
      scope: "cast",
      messagePt:
        "Círculo efetivo da conjuração ausente (mínimo 7º círculo); adjudicação obrigatória sem gastar espaço.",
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
  } else if (
    !Number.isFinite(caster.effectiveSpellLevel) ||
    !Number.isInteger(caster.effectiveSpellLevel) ||
    caster.effectiveSpellLevel < 7
  ) {
    issues.push({
      code: "insufficient-spell-circle",
      severity: "blocking",
      scope: "cast",
      messagePt: `${spec.nameEn} exige no mínimo 7º círculo (recebido: ${String(caster.effectiveSpellLevel)}).`,
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
  }

  if (
    castingSource.casterMaxSpellCircle !== undefined &&
    caster.effectiveSpellLevel !== undefined &&
    castingSource.casterMaxSpellCircle < caster.effectiveSpellLevel
  ) {
    issues.push({
      code: "caster-progression-below-spell-circle",
      severity: "blocking",
      scope: "cast",
      messagePt: `Progressão real do conjurador alcança círculo ${castingSource.casterMaxSpellCircle}, insuficiente para conjurar círculo ${caster.effectiveSpellLevel}.`,
      srdReference: "SRD 3.5 Cleric Spell Progression / PHB p. 30",
    });
  }

  // 3. Componente Verbal (V)
  if (caster.inSilenceZone === true) {
    issues.push({
      code: "caster-in-silence-blocks-verbal",
      severity: "blocking",
      scope: "cast",
      messagePt: `${spec.nameEn} exige componente Verbal (V); conjurador sob área de Silêncio não pode conjurá-la.`,
      srdReference: "SRD 3.5 Silence / PHB p. 247",
    });
  } else if (caster.canSpeak === false) {
    issues.push({
      code: "caster-cannot-speak-verbal-component",
      severity: "blocking",
      scope: "cast",
      messagePt: `${spec.nameEn} exige componente Verbal (V); conjurador impedido de falar não pode conjurá-la.`,
      srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
    });
  } else if (
    caster.inSilenceZone === "unknown" ||
    caster.canSpeak === undefined ||
    caster.canSpeak === "unknown"
  ) {
    issues.push({
      code: "unverified-verbal-component",
      severity: "adjudication",
      scope: "cast",
      messagePt:
        "Capacidade do conjurador de fornecer componente Verbal (fala/ausência de Silêncio) não confirmada; exige adjudicação.",
      srdReference: "SRD 3.5 Verbal Components & Silence",
    });
  }

  // SRD Deafened: verbal components have 20% spell failure; no pre-roll/slot debit
  // in this pure phase. Only a future host settlement may authorize that check.
  const hearingStateUnverified =
    caster.isDeafened === "unknown" ||
    caster.isDeafened === undefined ||
    caster.canHear === "unknown";
  const casterKnownDeaf = caster.isDeafened === true || caster.canHear === false;
  if (hearingStateUnverified || (casterKnownDeaf && caster.verbalDeafnessGateResolved !== true)) {
    issues.push({
      code: "verbal-deafness-check-pending",
      severity: "adjudication",
      scope: "cast",
      messagePt: "Surdez do conjurador exige verificar falha verbal de 20% (ou esclarecer estado auditivo); resolução autoritativa futura, sem rolagem ou débito nesta fase.",
      srdReference: "SRD 3.5 Deafened / Verbal Components",
    });
  }

  // 4. Origem (Lista Clérigo / Domínio) e Alinhamento Clerical + Divindade
  const isClericSource =
    castingSource.kind === "cleric-list" || castingSource.kind === "cleric-domain";

  if (castingSource.kind === "cleric-list") {
    if (castingSource.listOrDomainId !== undefined && castingSource.listOrDomainId !== "cleric") {
      issues.push({
        code: "invalid-cleric-list-source",
        severity: "blocking",
        scope: "cast",
        messagePt: `Origem declarada como lista de Clérigo, mas listOrDomainId='${castingSource.listOrDomainId}' não é 'cleric'.`,
        srdReference: `SRD 3.5 (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
      });
    }
  } else if (castingSource.kind === "cleric-domain") {
    const domainId = castingSource.listOrDomainId;
    if (!domainId) {
      issues.push({
        code: "missing-domain-id",
        severity: "adjudication",
        scope: "cast",
        messagePt:
          "Conjuração declarada por domínio sem `listOrDomainId`; adjudicação obrigatória sem gastar espaço.",
        srdReference: "SRD 3.5 Cleric — Deity, Domains, and Domain Spells",
      });
    } else {
      const domainCircle = spec.levelsByList[domainId as DivineWordDomainId];
      if (domainCircle === undefined) {
        issues.push({
          code: "spell-not-in-domain",
          severity: "blocking",
          scope: "cast",
          messagePt: `${spec.nameEn} não pertence ao domínio '${domainId}' no catálogo verificado.`,
          srdReference: `SRD 3.5 / Catálogo DVinte (${spec.sources.srdFile}#${spec.sources.srdAnchor})`,
        });
      } else {
        if (castingSource.authorizedDomains === undefined) {
          issues.push({
            code: "unverified-caster-domains",
            severity: "adjudication",
            scope: "cast",
            messagePt: `Lista autorizada de domínios do conjurador ausente para validar posse de '${domainId}'.`,
            srdReference: "SRD 3.5 Cleric — Deity, Domains, and Domain Spells",
          });
        } else if (!castingSource.authorizedDomains.includes(domainId)) {
          issues.push({
            code: "domain-not-owned-by-caster",
            severity: "blocking",
            scope: "cast",
            messagePt: `Conjurador não possui o domínio '${domainId}' em sua lista autorizada de domínios.`,
            srdReference: "SRD 3.5 Cleric — Deity, Domains, and Domain Spells",
          });
        }

        const requiredAlignmentForDomain =
          ALIGNMENT_DOMAIN_DESCRIPTOR[domainId as DivineWordDomainId];
        if (requiredAlignmentForDomain && caster.alignment) {
          if (!alignmentMatchesDescriptor(caster.alignment, requiredAlignmentForDomain)) {
            issues.push({
              code: "cleric-alignment-domain-mismatch",
              severity: "blocking",
              scope: "cast",
              messagePt: `Domínio de tendência '${domainId}' exige que a tendência do próprio clérigo contenha [${requiredAlignmentForDomain}] (atual: ${caster.alignment}). Neutralidade no eixo não habilita domínio de tendência.`,
              srdReference: "SRD 3.5 Cleric — Deity, Domains, and Domain Spells",
            });
          }
        }

        if (caster.deity.status === "worships-deity") {
          if (
            caster.deity.grantedDomains !== undefined &&
            !caster.deity.grantedDomains.includes(domainId)
          ) {
            issues.push({
              code: "deity-does-not-grant-domain",
              severity: "blocking",
              scope: "cast",
              messagePt: `Divindade declarada não concede o domínio '${domainId}'.`,
              srdReference: "SRD 3.5 Cleric — Deity, Domains, and Domain Spells",
            });
          } else if (
            caster.deity.grantedDomains === undefined &&
            castingSource.domainGrantVerifiedByHost !== true
          ) {
            issues.push({
              code: "unverified-deity-domain-grant",
              severity: "adjudication",
              scope: "cast",
              messagePt: `Vínculo entre divindade e domínio '${domainId}' não foi fornecido nem confirmado pelo host; exige adjudicação.`,
              srdReference: "SRD 3.5 Cleric — Deity, Domains, and Domain Spells",
            });
          }
        }

        const isSupplementDomain = spec.catalogOnlySupplementDomains.includes(
          domainId as DivineWordDomainId,
        );
        if (isSupplementDomain && castingSource.domainGrantVerifiedByHost !== true) {
          issues.push({
            code: "supplement-domain-requires-host-grant-verification",
            severity: "adjudication",
            scope: "cast",
            messagePt: `Domínio suplementar '${domainId}' (fora da tabela core SRD 3.5) exige validação explícita de concessão pelo host.`,
            srdReference: "Catálogo DVinte (Complete Divine supplement) / SRD 3.5 Cleric",
          });
        }
      }
    }
  } else if (castingSource.kind === "other-authorized-source") {
    if (!castingSource.listOrDomainId) {
      issues.push({
        code: "unverified-non-cleric-source",
        severity: "adjudication",
        scope: "cast",
        messagePt:
          "Fonte não clerical informada sem identificador autorizado (`listOrDomainId`); exige adjudicação.",
        srdReference: "DVinte R4-A Closed Contract",
      });
    }
  }

  let alignmentCheckSummaryPt =
    "Origem não clerical: restrição de descritor clerical não aplicada automaticamente.";

  if (isClericSource) {
    if (!caster.alignment) {
      issues.push({
        code: "missing-caster-alignment",
        severity: "adjudication",
        scope: "cast",
        messagePt:
          "Tendência do clérigo ausente; não é possível validar restrição de descritor de tendência.",
        srdReference: "SRD 3.5 Cleric — Chaotic, Evil, Good, and Lawful Spells / PHB p. 31",
      });
    } else if (isAlignmentOpposedToDescriptor(caster.alignment, spec.alignmentDescriptor)) {
      issues.push({
        code: "cleric-alignment-opposed-to-descriptor",
        severity: "blocking",
        scope: "cast",
        messagePt: `Clérigo de tendência ${caster.alignment} não pode conjurar ${spec.nameEn} [${spec.alignmentDescriptor}], pois é oposta à sua própria tendência.`,
        srdReference: "SRD 3.5 Cleric — Chaotic, Evil, Good, and Lawful Spells / PHB p. 31",
        allowsFutureScopedGmException: true,
      });
    }

    if (caster.deity.status === "unknown") {
      issues.push({
        code: "missing-cleric-deity-affiliation",
        severity: "adjudication",
        scope: "cast",
        messagePt:
          "Afiliação divina do clérigo desconhecida (`unknown`); neutralidade não dispensa validar divindade e seus descritores/domínios.",
        srdReference: "SRD 3.5 Cleric — Chaotic, Evil, Good, and Lawful Spells / PHB p. 30–31",
      });
    } else if (caster.deity.status === "worships-deity") {
      if (!caster.deity.alignment) {
        issues.push({
          code: "missing-deity-alignment",
          severity: "adjudication",
          scope: "cast",
          messagePt:
            "Tendência da divindade ausente; não é possível verificar se o descritor é oposto à divindade nem a regra de 1 passo.",
          srdReference: "SRD 3.5 Cleric — Alignment & Opposed Spells / PHB p. 30–31",
        });
      } else {
        if (caster.alignment) {
          const stepCheck = isClericAlignmentCompatibleWithDeity(
            caster.alignment,
            caster.deity.alignment,
          );
          if (!stepCheck.compatible) {
            issues.push({
              code: "cleric-deity-alignment-incompatible",
              severity: "blocking",
              scope: "cast",
              messagePt: stepCheck.reasonPt ?? "Tendência do clérigo incompatível com a divindade.",
              srdReference: "SRD 3.5 Cleric — Alignment / PHB p. 30",
              allowsFutureScopedGmException: true,
            });
          }
        }
        if (isAlignmentOpposedToDescriptor(caster.deity.alignment, spec.alignmentDescriptor)) {
          issues.push({
            code: "deity-alignment-opposed-to-descriptor",
            severity: "blocking",
            scope: "cast",
            messagePt: `Divindade de tendência ${caster.deity.alignment} é oposta ao descritor [${spec.alignmentDescriptor}] de ${spec.nameEn}; o clérigo não pode conjurar esta magia.`,
            srdReference: "SRD 3.5 Cleric — Chaotic, Evil, Good, and Lawful Spells / PHB p. 31",
            allowsFutureScopedGmException: true,
          });
        }
      }
    }

    const hasBlockingAlign = issues.some(
      (i) =>
        i.severity === "blocking" &&
        (i.code.includes("alignment") || i.code.includes("deity") || i.code.includes("domain")),
    );
    const hasAdjudicationAlign = issues.some(
      (i) =>
        i.severity === "adjudication" &&
        (i.code.includes("alignment") || i.code.includes("deity") || i.code.includes("domain")),
    );

    if (hasBlockingAlign) {
      alignmentCheckSummaryPt = `Conjuração clerical bloqueada por restrição de tendência, divindade ou domínio para [${spec.alignmentDescriptor}].`;
    } else if (hasAdjudicationAlign) {
      alignmentCheckSummaryPt = `Validação clerical/divina pendente de adjudicação por dados ausentes para [${spec.alignmentDescriptor}].`;
    } else {
      const clericNeutralOnAxis =
        caster.alignment !== undefined &&
        !alignmentMatchesDescriptor(caster.alignment, spec.alignmentDescriptor) &&
        !isAlignmentOpposedToDescriptor(caster.alignment, spec.alignmentDescriptor);
      alignmentCheckSummaryPt = clericNeutralOnAxis
        ? `Tendência clerical (${caster.alignment}) é neutra no eixo de [${spec.alignmentDescriptor}] (neutralidade não é oposição automática) e compatível com a divindade/origem.`
        : `Tendência clerical (${caster.alignment}) e divindade/origem compatíveis com [${spec.alignmentDescriptor}].`;
    }
  }

  const hasBlocking = issues.some((i) => i.severity === "blocking");
  const hasAdjudication = issues.some((i) => i.severity === "adjudication");

  const status = hasBlocking
    ? "blocked"
    : hasAdjudication
      ? "requires-adjudication"
      : "legal";

  return Object.freeze({
    status,
    rawSrdLegal: status === "legal",
    issues: Object.freeze(issues.map((i) => Object.freeze(i))),
    alignmentCheckSummaryPt,
  });
}
