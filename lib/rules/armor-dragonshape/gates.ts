import type { MonsterDef } from "@/lib/data/srd/monster-def";
import { classifyMonsterAbilitySpec } from "@/lib/data/srd/transformation-abilities";
import type { AbilitySpec } from "@/lib/rules/types";
import type {
  ArmorDragonshapeActiveTransformationContract,
  DragonshapeAbilityFilterResult,
  DragonshapeAdjudicationPolicy,
  DragonshapeCandidateForm,
  DragonshapeEquipmentMeldEvaluation,
  DragonshapeExcludedAbilityEntry,
  DragonshapeWarshaperEvaluation,
  DragonshapeWarshaperFeatureStatus,
} from "./types";

/**
 * Política conservadora padrão (fail-closed) para todas as decisões de adjudicação da
 * Armadura da Forma Dracônica (Draconomicon p. 118).
 *
 * - DV: teto = nível efetivo de Druida (ex.: 8 para Summit; nunca nível total 13 nem NC 7).
 * - Familiaridade: exige familiaridade explícita com a forma/cor dracônica.
 * - Ação de ativação e retorno voluntário: ação padrão (`standard`).
 * - Cura na entrada: nenhuma (`none`) até confirmação explícita da regra na mesa.
 * - Equipamento: mescla na forma dracônica (exceto itens preservados por Clasp compatível;
 *   a própria armadura não herda `Wild` automaticamente).
 * - Resistência 5 (Ex) enquanto fundida: suprimida (`suppressed-while-melded`) até adjudicação contrária.
 * - Multiforme (Metamorfo de Guerra Nv 5): bloqueado nesta fonte (`blocked`).
 * - Dissipação: tratada como Su-like (não dissipável por Dispel Magic, mas suprimida em Campo Antimagia).
 */
export const DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY: DragonshapeAdjudicationPolicy =
  Object.freeze({
    hitDiceCapMode: "druid-level",
    familiarityMode: "require-familiar-dragon",
    activationAction: "standard",
    revertAction: "standard",
    initialHealPolicy: "none",
    equipmentMeldPolicy: "meld-all-except-preserved",
    meldedArmorResistancePolicy: "suppressed-while-melded",
    multimorphPolicy: "blocked",
    dispelPolicy: "su-like-not-dispellable",
  });

/** Cria uma política de adjudicação mesclando overrides explícitos sobre o padrão conservador. */
export function createDragonshapeAdjudicationPolicy(
  overrides?: Partial<DragonshapeAdjudicationPolicy>,
): DragonshapeAdjudicationPolicy {
  if (!overrides) return DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
  return Object.freeze({
    ...DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
    ...overrides,
    // Invariante estrutural: equipamento continua sob política explícita de meld/máscara
    equipmentMeldPolicy: "meld-all-except-preserved",
  });
}

/**
 * Padrões de habilidades dracônicas presentes nos textos SRD que JAMAIS são concedidos pela
 * Armadura da Forma Dracônica (errata D&D 3.5 Alternate Form; não concede Dragon Wild Shape).
 */
const EXCLUDED_DRAGON_TRAIT_PATTERNS: ReadonlyArray<{
  readonly id: string;
  readonly labelPt: string;
  readonly category: DragonshapeExcludedAbilityEntry["category"];
  readonly pattern: RegExp;
  readonly reasonPt: string;
}> = [
  {
    id: "breath-weapon",
    labelPt: "Arma de Sopro (Sob)",
    category: "supernatural",
    pattern: /\bbreath\s+weapon\b/i,
    reasonPt:
      "Habilidade Sobrenatural (Sob): Alternate Form e a Armadura da Forma Dracônica não concedem sopro dracônico nem o talento Dragon Wild Shape.",
  },
  {
    id: "frightful-presence",
    labelPt: "Presença Aterradora (Ext/SQ)",
    category: "ex-special-quality",
    pattern: /\bfrightful\s+presence\b/i,
    reasonPt: "Não concedida por formas Pequenas/Médias nem por Alternate Form.",
  },
  {
    id: "dragon-spellcasting",
    labelPt: "Conjuração inata de dragão",
    category: "spellcasting",
    pattern: /\bspells\b/i,
    reasonPt: "Alternate Form nunca concede conjuração racial de dragão.",
  },
  {
    id: "blindsense",
    labelPt: "Percepção às Cegas (Ext/SQ)",
    category: "ex-special-quality",
    pattern: /\bblindsense\b/i,
    reasonPt: "Qualidade Especial Extraordinária (Ext): não concedida por Alternate Form.",
  },
  {
    id: "darkvision",
    labelPt: "Visão no Escuro 120 pés (Ext/SQ)",
    category: "ex-special-quality",
    pattern: /\bdarkvision\b/i,
    reasonPt: "Qualidade Especial Extraordinária (Ext): não concedida por Alternate Form.",
  },
  {
    id: "keen-senses",
    labelPt: "Sentidos Aguçados (Ext/SQ)",
    category: "ex-special-quality",
    pattern: /\bkeen\s+senses\b/i,
    reasonPt: "Qualidade Especial Extraordinária (Ext): não concedida por Alternate Form.",
  },
  {
    id: "elemental-immunity",
    labelPt: "Imunidade elemental racial do dragão",
    category: "racial-defense",
    pattern: /\bimmunity\s+to\s+(?:acid|cold|electricity|fire)\b/i,
    reasonPt:
      "Defesa racial/subtipo (Ext): Alternate Form não concede imunidades elementais do dragão; apenas a armadura tem sua própria resistência 5 (Ext) quando ativa.",
  },
  {
    id: "sleep-paralysis-immunity",
    labelPt: "Imunidade a sono e paralisia (Ext/SQ)",
    category: "racial-defense",
    pattern: /\bimmunity\s+to\s+sleep\s+and\s+paralysis\b/i,
    reasonPt: "Qualidade racial do tipo Dragão: Alternate Form preserva tipo/imunidades da criatura original.",
  },
  {
    id: "elemental-vulnerability",
    labelPt: "Vulnerabilidade elemental racial do dragão",
    category: "racial-defense",
    pattern: /\bvulnerability\s+to\s+(?:cold|fire)\b/i,
    reasonPt: "Traço de subtipo racial: Alternate Form não substitui tipo/subtipos nem impõe vulnerabilidade elemental.",
  },
  {
    id: "water-breathing",
    labelPt: "Respirar na Água (Ext/SQ)",
    category: "ex-special-quality",
    pattern: /\bwater\s+breathing\b/i,
    reasonPt: "Qualidade Especial Extraordinária (Ext): não concedida por Alternate Form.",
  },
  {
    id: "icewalking",
    labelPt: "Caminhar no Gelo (Ext/SQ)",
    category: "ex-special-quality",
    pattern: /\bicewalking\b/i,
    reasonPt: "Qualidade Especial Extraordinária (Ext): não concedida por Alternate Form.",
  },
  {
    id: "cloudwalking",
    labelPt: "Caminhar nas Nuvens (Sob)",
    category: "supernatural",
    pattern: /\bcloudwalking\b/i,
    reasonPt: "Habilidade Sobrenatural (Sob): não concedida por Alternate Form.",
  },
  {
    id: "dragon-alternate-form",
    labelPt: "Forma Alternativa inata do dragão (Sob)",
    category: "supernatural",
    pattern: /\balternate\s+form\b/i,
    reasonPt: "Habilidade Sobrenatural (Sob): não concedida por Alternate Form.",
  },
  {
    id: "spell-like-abilities",
    labelPt: "Habilidades Similares a Magia (SM)",
    category: "spell-like",
    pattern: /\b(?:darkness|create\/destroy\s+water|endure\s+elements|speak\s+with\s+animals|fog\s+cloud|spider\s+climb)\b/i,
    reasonPt: "Habilidade Similar a Magia (SM): nunca concedida por Alternate Form.",
  },
];

/**
 * Filtro estrito de habilidades especiais (Ex/Su/Sp/SQ) para a fonte `armor-dragonshape`.
 *
 * Invariantes absolutas (jamais relaxáveis por flag):
 * - Nunca concede o talento Dragon Wild Shape.
 * - Nunca concede Arma de Sopro (Sob), conjuração, SM, Sob nem Qualidades Especiais Ext.
 * - Apenas ataques especiais extraordinários verificados na allowlist fechada de `classifyMonsterAbilitySpec`
 *   (para os 26 dragões verdadeiros P/M do SRD, `grantedSpecs` é sempre vazio `[]`).
 */
export function filterDragonshapeFormAbilities(monster: MonsterDef): DragonshapeAbilityFilterResult {
  const grantedSpecs: AbilitySpec[] = [];
  const excludedEntries: DragonshapeExcludedAbilityEntry[] = [];
  const seenExcluded = new Set<string>();

  const pushExcluded = (entry: DragonshapeExcludedAbilityEntry) => {
    if (seenExcluded.has(entry.id)) return;
    seenExcluded.add(entry.id);
    excludedEntries.push(entry);
  };

  // Sempre explicita que o talento Dragon Wild Shape não é concedido pelo item
  pushExcluded({
    id: "dragon-wild-shape-feat",
    labelPt: "Talento Forma Selvagem Dracônica (Dragon Wild Shape)",
    category: "feat-not-granted",
    reasonPt:
      "A Armadura da Forma Dracônica não concede o talento Dragon Wild Shape nem suas exceções de Ex/Su.",
  });

  // 1) Inspeciona AbilitySpecs já declarados no monstro (ex.: sopro em overlays phase5)
  for (const spec of monster.abilitiesSpec ?? []) {
    if (spec.effect.kind === "breath-weapon") {
      pushExcluded({
        id: spec.id,
        labelPt: spec.name || "Arma de Sopro (Sob)",
        category: "supernatural",
        reasonPt:
          "Arma de Sopro (Sob) bloqueada: a Armadura da Forma Dracônica nunca concede sopro dracônico.",
      });
      continue;
    }
    // Classifica usando a mesma allowlist conservadora de Forma Selvagem (Alternate Form)
    const classification = classifyMonsterAbilitySpec(spec, "wild-shape");
    if (classification.allowed && classification.origin === "ex-special-attack") {
      grantedSpecs.push(structuredClone(spec));
    } else {
      pushExcluded({
        id: spec.id,
        labelPt: spec.name || spec.id,
        category:
          classification.origin === "supernatural"
            ? "supernatural"
            : classification.origin === "spell-like"
              ? "spell-like"
              : classification.origin === "ex-special-quality"
                ? "ex-special-quality"
                : "unknown-denied",
        reasonPt:
          classification.notePt ||
          "Habilidade não autorizada pela allowlist de ataques especiais extraordinários (Alternate Form).",
      });
    }
  }

  // 2) Audita textos SRD (SA/SQ) e defesas raciais do monstro para deixar o bloqueio explícito e auditável
  const combinedText = [monster.specialAttacksText ?? "", monster.specialQualitiesText ?? ""].join(
    " ; ",
  );
  for (const rule of EXCLUDED_DRAGON_TRAIT_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      pushExcluded({
        id: rule.id,
        labelPt: rule.labelPt,
        category: rule.category,
        reasonPt: rule.reasonPt,
      });
    }
  }

  if (monster.damageImmunities && monster.damageImmunities.length > 0) {
    pushExcluded({
      id: "monster-damage-immunities",
      labelPt: `Imunidades raciais (${monster.damageImmunities.join(", ")})`,
      category: "racial-defense",
      reasonPt: "Imunidades raciais da ficha do dragão não são copiadas em Alternate Form.",
    });
  }
  if (monster.damageVulnerabilities && monster.damageVulnerabilities.length > 0) {
    pushExcluded({
      id: "monster-damage-vulnerabilities",
      labelPt: `Vulnerabilidades raciais (${monster.damageVulnerabilities.join(", ")})`,
      category: "racial-defense",
      reasonPt: "Vulnerabilidades raciais da ficha do dragão não são copiadas em Alternate Form.",
    });
  }
  if (monster.damageReduction > 0) {
    pushExcluded({
      id: "monster-damage-reduction",
      labelPt: `RD racial (${monster.damageReduction})`,
      category: "ex-special-quality",
      reasonPt: "Redução de dano da forma não é concedida por Alternate Form.",
    });
  }
  if (monster.spellResistance > 0) {
    pushExcluded({
      id: "monster-spell-resistance",
      labelPt: `RM racial (${monster.spellResistance})`,
      category: "ex-special-quality",
      reasonPt: "Resistência a Magia da forma não é concedida por Alternate Form.",
    });
  }

  return {
    formId: monster.id,
    grantedSpecs,
    excludedEntries,
    grantsDragonWildShapeFeat: false,
    grantsBreathWeapon: false,
    grantsDragonSpellcasting: false,
    grantsRacialImmunities: false,
    grantsRacialVulnerabilities: false,
  };
}

/**
 * Avalia explicitamente a interação de Metamorfo de Guerra (Complete Warrior, pp. 89–91)
 * com a fonte `armor-dragonshape`.
 * - Companheiros animais nunca recebem benefícios de Metamorfo de Guerra.
 * - Multiforme (Nv 5) fica BLOQUEADO por padrão (`policy.multimorphPolicy === "blocked"`).
 */
export function evaluateDragonshapeWarshaperPolicy(
  warshaperLevel: number,
  options?: {
    readonly isCompanion?: boolean;
    readonly policy?: DragonshapeAdjudicationPolicy;
  },
): DragonshapeWarshaperEvaluation {
  const isCompanion = Boolean(options?.isCompanion);
  const policy = options?.policy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
  const level = isCompanion ? 0 : Math.max(0, Math.floor(warshaperLevel));

  const features: DragonshapeWarshaperFeatureStatus[] = [
    {
      featureId: "morphic-immunities",
      labelPt: "Imunidades Mórficas (Nv 1)",
      minLevel: 1,
      unlocked: level >= 1,
      allowedInDragonshape: level >= 1,
      reasonPt:
        level >= 1
          ? "Ativo por classe (Complete Warrior p. 90) enquanto fora da forma natural."
          : "Requer Metamorfo de Guerra nível 1.",
    },
    {
      featureId: "morphic-weapons",
      labelPt: "Armas Mórficas (Nv 1)",
      minLevel: 1,
      unlocked: level >= 1,
      allowedInDragonshape: level >= 1,
      reasonPt:
        level >= 1
          ? "Permitido com teto MVP de 1 slot mórfico ativo (sem empilhar e sem fabricar sopro)."
          : "Requer Metamorfo de Guerra nível 1.",
    },
    {
      featureId: "morphic-body",
      labelPt: "Corpo Mórfico (+4 FOR, +4 CON, +2 PV/DV; Nv 2)",
      minLevel: 2,
      unlocked: level >= 2,
      allowedInDragonshape: level >= 2,
      reasonPt:
        level >= 2
          ? "Aplica +4 FOR, +4 CON e +2 PV atuais/máximos por DV uma única vez ao entrar transformado; removido exatamente no retorno."
          : "Requer Metamorfo de Guerra nível 2.",
    },
    {
      featureId: "morphic-reach",
      labelPt: "Alcance Mórfico (+5 pés em ataques naturais; Nv 3)",
      minLevel: 3,
      unlocked: level >= 3,
      allowedInDragonshape: level >= 3,
      reasonPt:
        level >= 3
          ? "Aplica +5 pés de alcance natural sem alterar porte/footprint."
          : "Requer Metamorfo de Guerra nível 3.",
    },
    {
      featureId: "morphic-healing",
      labelPt: "Cura Mórfica (Cura Acelerada 2 / ação rodada completa; Nv 4)",
      minLevel: 4,
      unlocked: level >= 4,
      allowedInDragonshape: level >= 4,
      reasonPt:
        level >= 4
          ? "Aplica-se enquanto transformado conforme Complete Warrior p. 90."
          : "Requer Metamorfo de Guerra nível 4.",
    },
    {
      featureId: "multimorph",
      labelPt: "Multiforme (Nv 5)",
      minLevel: 5,
      unlocked: level >= 5,
      allowedInDragonshape: level >= 5 && policy.multimorphPolicy === "same-color-small-medium-only",
      reasonPt:
        level < 5
          ? "Requer Metamorfo de Guerra nível 5."
          : policy.multimorphPolicy === "blocked"
            ? "Bloqueado por padrão na fonte Armadura da Forma Dracônica (não permite trocar de dragão, renovar 7h, recuperar PV ou recarregar o item)."
            : "Liberado por adjudicação explícita do Mestre apenas entre dragões Pequenos/Médios da MESMA cor, preservando duração restante, sem cura extra e sem recarga.",
    },
  ];

  return {
    warshaperLevel: level,
    isCompanion,
    morphicBodyStrBonus: level >= 2 ? 4 : 0,
    morphicBodyConBonus: level >= 2 ? 4 : 0,
    morphicBodyHpBonusPerHd: level >= 2 ? 2 : 0,
    morphicReachBonusFeet: level >= 3 ? 5 : 0,
    morphicFastHealing: level >= 4 ? 2 : 0,
    allowsMorphicWeapons: level >= 1,
    allowsMultimorphSwap: level >= 5 && policy.multimorphPolicy === "same-color-small-medium-only",
    features,
  };
}

export type DragonshapeMultimorphGateResult =
  | {
      readonly allowed: true;
      readonly preservedRemainingDurationSeconds: number;
      readonly grantsExtraHeal: false;
      readonly consumesArmorDailyCharge: false;
      readonly consumesWildShapeUse: false;
      readonly renewsDuration: false;
    }
  | {
      readonly allowed: false;
      readonly code: "multimorph-blocked" | "multimorph-invalid-swap";
      readonly reasonPt: string;
    };

/**
 * Gate dedicado para tentativas de Multiforme (Metamorfo de Guerra Nv 5) durante uma transformação
 * originada na Armadura da Forma Dracônica.
 * - Bloqueado por padrão (`multimorphPolicy: "blocked"`).
 * - Mesmo sob adjudicação explícita, jamais permite trocar de cor, sair de Pequeno/Médio,
 *   renovar as 7h, curar PV novamente ou resetar/consumir outra carga.
 */
export function evaluateDragonshapeMultimorphGate(input: {
  readonly active: ArmorDragonshapeActiveTransformationContract | null | undefined;
  readonly targetCandidate: DragonshapeCandidateForm | null;
  readonly warshaperLevel: number;
  readonly isCompanion?: boolean;
  readonly policy?: DragonshapeAdjudicationPolicy;
}): DragonshapeMultimorphGateResult {
  const policy = input.policy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;

  if (input.isCompanion) {
    return {
      allowed: false,
      code: "multimorph-blocked",
      reasonPt: "Companheiros animais não possuem Multiforme.",
    };
  }
  if (Math.floor(input.warshaperLevel) < 5) {
    return {
      allowed: false,
      code: "multimorph-blocked",
      reasonPt: "Multiforme exige Metamorfo de Guerra nível 5.",
    };
  }
  if (policy.multimorphPolicy === "blocked") {
    return {
      allowed: false,
      code: "multimorph-blocked",
      reasonPt:
        "Multiforme está bloqueado por padrão na transformação da Armadura da Forma Dracônica (aguarda adjudicação explícita do Mestre; jamais troca de cor, renova 7h ou cura PV).",
    };
  }
  if (!input.active || input.active.sourceKind !== "armor-dragonshape") {
    return {
      allowed: false,
      code: "multimorph-invalid-swap",
      reasonPt:
        "Multiforme na fonte da Armadura da Forma Dracônica só pode ocorrer dentro de uma ativação ativa dessa mesma fonte.",
    };
  }
  if (input.active.remainingDurationSeconds <= 0) {
    return {
      allowed: false,
      code: "multimorph-invalid-swap",
      reasonPt: "A duração de 7 horas já expirou; Multiforme não pode renovar a ativação.",
    };
  }
  if (!input.targetCandidate) {
    return {
      allowed: false,
      code: "multimorph-invalid-swap",
      reasonPt: "Forma alvo inválida para troca via Multiforme na Armadura da Forma Dracônica.",
    };
  }
  if (input.targetCandidate.color !== input.active.color) {
    return {
      allowed: false,
      code: "multimorph-invalid-swap",
      reasonPt:
        "Multiforme jamais pode trocar para um dragão de cor diferente da Armadura da Forma Dracônica.",
    };
  }
  if (input.targetCandidate.formId === input.active.formId) {
    return {
      allowed: false,
      code: "multimorph-invalid-swap",
      reasonPt: `O personagem já está na forma ${input.targetCandidate.namePt}.`,
    };
  }
  return {
    allowed: true,
    preservedRemainingDurationSeconds: input.active.remainingDurationSeconds,
    grantsExtraHeal: false,
    consumesArmorDailyCharge: false,
    consumesWildShapeUse: false,
    renewsDuration: false,
  };
}

/**
 * Gate de fusão de equipamento (meld) e interoperabilidade futura com Wild / Wilding Clasp:
 * - A Armadura da Forma Dracônica funde-se na forma dracônica (não herda `Wild` automaticamente).
 * - O slot de armadura não aceita Fecho Selvagem (Wilding Clasp).
 * - Outros itens vestidos continuam elegíveis à máscara de Fecho Selvagem compatível na Fase B.
 * - Enquanto fundida, a armadura não pode ser despida ou trocada.
 */
export function evaluateDragonshapeEquipmentMeldGate(
  policy: DragonshapeAdjudicationPolicy = DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
): DragonshapeEquipmentMeldEvaluation {
  const resistanceActive = policy.meldedArmorResistancePolicy === "remains-active-while-dragonshaped";
  return {
    equipmentMelds: true,
    armorItselfMelds: true,
    armorItselfInheritsWild: false,
    canAttachWildingClaspToArmorSlot: false,
    canRemoveOrSwapArmorWhileTransformed: false,
    preservesCompatibleClaspItems: true,
    armorResistanceActiveWhileMelded: resistanceActive,
    armorAcBonusActiveWhileMelded: false,
    reasonPt: resistanceActive
      ? "Equipamento se funde na forma dracônica (bônus +6 de CA da armadura suspenso; sem herança automática de Wild; itens vestidos com Fecho Selvagem compatível seguem a máscara). Por adjudicação explícita, a resistência 5 (Ext) da armadura permanece ativa."
      : "Equipamento se funde na forma dracônica (bônus +6 de CA e resistência 5 (Ext) da armadura ficam suprimidos enquanto fundida; sem herança automática de Wild; itens vestidos com Fecho Selvagem compatível seguem a máscara).",
  };
}
