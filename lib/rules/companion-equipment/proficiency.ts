import type {
  CompanionArmorCategory,
  CompanionBardingCatalogEntry,
  CompanionProficiencyEvaluation,
} from "./types";

export const FEAT_ARMOR_PROFICIENCY_LIGHT = "armor-proficiency-light" as const;
export const FEAT_ARMOR_PROFICIENCY_MEDIUM = "armor-proficiency-medium" as const;
export const FEAT_ARMOR_PROFICIENCY_HEAVY = "armor-proficiency-heavy" as const;

const NORMALIZED_FEAT_MAP: Readonly<Record<string, string>> = {
  "armor-proficiency-light": FEAT_ARMOR_PROFICIENCY_LIGHT,
  "armor proficiency (light)": FEAT_ARMOR_PROFICIENCY_LIGHT,
  "usar armadura (leve)": FEAT_ARMOR_PROFICIENCY_LIGHT,
  "armor-proficiency-medium": FEAT_ARMOR_PROFICIENCY_MEDIUM,
  "armor proficiency (medium)": FEAT_ARMOR_PROFICIENCY_MEDIUM,
  "usar armadura (média)": FEAT_ARMOR_PROFICIENCY_MEDIUM,
  "usar armadura (media)": FEAT_ARMOR_PROFICIENCY_MEDIUM,
  "armor-proficiency-heavy": FEAT_ARMOR_PROFICIENCY_HEAVY,
  "armor proficiency (heavy)": FEAT_ARMOR_PROFICIENCY_HEAVY,
  "usar armadura (pesada)": FEAT_ARMOR_PROFICIENCY_HEAVY,
};

function normalizeFeatId(feat: string): string {
  const key = feat.trim().toLowerCase();
  return NORMALIZED_FEAT_MAP[key] ?? key;
}

/**
 * Orçamento de talentos animais por Dados de Vida (MM 3.5 p. 303; PHB 3.5 p. 31):
 * 1 talento no 1º DV + 1 a cada 3 DV animais (nunca níveis de classe do dono).
 */
export function companionFeatBudgetForHd(totalHd: number): number {
  const hd = Math.max(1, Math.floor(totalHd));
  return 1 + Math.floor(hd / 3);
}

/**
 * Avalia proficiência em armadura do companheiro animal conforme MM 3.5 p. 308 e PHB 3.5 pp. 89–90, 104:
 * - Animais NÃO possuem proficiência inata em nenhuma armadura (jamais presumir por espécie ou truques).
 * - Proficiência vem exclusivamente de talentos `armor-proficiency-light/medium/heavy` adquiridos pelos DV
 *   (respeitando a cadeia de pré-requisitos) ou de marcação explícita e auditada `warTrained === true`.
 * - Sem proficiência: aplica `barding.checkPenalty` (<= 0) às jogadas de ataque (incluindo naturais)
 *   e a todos os testes de habilidade e perícias baseados em FOR ou DES (incluindo Iniciativa).
 */
export function evaluateCompanionArmorProficiency(input: {
  totalHd: number;
  feats: readonly string[];
  barding: CompanionBardingCatalogEntry | null;
  /** Flag explícita e auditada (padrão false). Nunca inferida automaticamente. */
  warTrained?: boolean;
}): CompanionProficiencyEvaluation {
  const featBudget = companionFeatBudgetForHd(input.totalHd);
  const normalized = new Set(input.feats.map(normalizeFeatId));
  const invalidPrerequisiteFeats: string[] = [];
  const notesPt: string[] = [];

  const warTrainedOverride = Boolean(input.warTrained);
  const hasLightFeat = normalized.has(FEAT_ARMOR_PROFICIENCY_LIGHT);
  const hasMediumFeatRaw = normalized.has(FEAT_ARMOR_PROFICIENCY_MEDIUM);
  const hasHeavyFeatRaw = normalized.has(FEAT_ARMOR_PROFICIENCY_HEAVY);

  let hasLightProficiency = warTrainedOverride || hasLightFeat;
  let hasMediumProficiency = warTrainedOverride;
  let hasHeavyProficiency = warTrainedOverride;

  if (hasMediumFeatRaw) {
    if (hasLightFeat || warTrainedOverride) {
      hasMediumProficiency = true;
    } else {
      invalidPrerequisiteFeats.push(FEAT_ARMOR_PROFICIENCY_MEDIUM);
      notesPt.push(
        "Usar Armadura (média) exige o pré-requisito Usar Armadura (leve) e não foi contabilizado.",
      );
    }
  }

  if (hasHeavyFeatRaw) {
    if (hasMediumProficiency) {
      hasHeavyProficiency = true;
    } else {
      invalidPrerequisiteFeats.push(FEAT_ARMOR_PROFICIENCY_HEAVY);
      notesPt.push(
        "Usar Armadura (pesada) exige os pré-requisitos Usar Armadura (leve) e (média) e não foi contabilizado.",
      );
    }
  }

  if (warTrainedOverride) {
    hasLightProficiency = true;
    hasMediumProficiency = true;
    hasHeavyProficiency = true;
    notesPt.push(
      "Treinamento explícito de montaria de guerra ativo (MM 3.5 p. 308): proficiente em bardas leves, médias e pesadas.",
    );
  }

  const proficientCategories: CompanionArmorCategory[] = [];
  if (hasLightProficiency) proficientCategories.push("light");
  if (hasMediumProficiency) proficientCategories.push("medium");
  if (hasHeavyProficiency) proficientCategories.push("heavy");

  if (!input.barding) {
    return {
      proficientCategories,
      hasLightProficiency,
      hasMediumProficiency,
      hasHeavyProficiency,
      proficientWithCurrentBarding: true,
      requiredCategory: null,
      attackRollPenalty: 0,
      abilityAndInitiativePenalty: 0,
      nonproficientSkillPenalty: 0,
      warTrainedOverride,
      featBudget,
      invalidPrerequisiteFeats,
      notesPt,
    };
  }

  const requiredCategory = input.barding.proficiencyCategory;
  const proficientWithCurrentBarding =
    (requiredCategory === "light" && hasLightProficiency) ||
    (requiredCategory === "medium" && hasMediumProficiency) ||
    (requiredCategory === "heavy" && hasHeavyProficiency);

  const acp = Math.min(0, input.barding.checkPenalty);
  const nonproficientPenalty = proficientWithCurrentBarding ? 0 : acp;

  if (!proficientWithCurrentBarding) {
    if (acp < 0) {
      notesPt.push(
        `Sem proficiência em armadura ${requiredCategory === "light" ? "leve" : requiredCategory === "medium" ? "média" : "pesada"} (MM p. 308 / PHB p. 104): aplica ${acp} em todas as jogadas de ataque natural, Iniciativa e testes de FOR/DES.`,
      );
    } else {
      notesPt.push(
        `Sem proficiência em armadura ${requiredCategory === "light" ? "leve" : requiredCategory === "medium" ? "média" : "pesada"}, mas a barda possui ACP 0 (penalidade resultante 0 em ataques e testes).`,
      );
    }
  }

  if (input.feats.length > featBudget) {
    notesPt.push(
      `Atenção: o companheiro lista ${input.feats.length} talento(s), acima do orçamento de ${featBudget} para ${input.totalHd} DV animais.`,
    );
  }

  return {
    proficientCategories,
    hasLightProficiency,
    hasMediumProficiency,
    hasHeavyProficiency,
    proficientWithCurrentBarding,
    requiredCategory,
    attackRollPenalty: nonproficientPenalty,
    abilityAndInitiativePenalty: nonproficientPenalty,
    nonproficientSkillPenalty: nonproficientPenalty,
    warTrainedOverride,
    featBudget,
    invalidPrerequisiteFeats,
    notesPt,
  };
}
