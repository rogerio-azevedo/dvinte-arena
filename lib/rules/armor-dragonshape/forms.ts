import { druidWildShapeLimits } from "@/lib/game/multiclass";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import { parseMonsterHitDiceCount } from "@/lib/rules/transformation";
import {
  ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR,
  validateArmorOfDragonshapeInstance,
} from "./catalog";
import { DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY } from "./gates";
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type {
  AllowedDragonshapeAnimationClip,
  DragonshapeAdjudicationPolicy,
  DragonshapeAgeCategory,
  DragonshapeAllowedSize,
  DragonshapeBlocker,
  DragonshapeCandidateForm,
  DragonshapeColor,
  DragonshapeFormEligibilityResult,
  ForbiddenDragonshapeAnimationClip,
} from "./types";

/** Clipes seguros existentes nos 10 GLBs `dragao-codex*.glb` para formas Pequenas/Médias. */
export const ALLOWED_DRAGONSHAPE_ANIMATION_CLIPS: readonly AllowedDragonshapeAnimationClip[] =
  Object.freeze([
    "Idle_A",
    "Idle_B",
    "Walking_A",
    "Running_A",
    "Hit_A",
    "Death_A",
    "Dodge_Backward",
    "Dragon_Bite",
    "Dragon_Claw",
  ]);

/**
 * Clipes presentes nos GLBs que NÃO implicam habilidade concedida na forma Pequena/Média:
 * - `Dragon_Breath`: sopro dracônico (Sob) NÃO é concedido pela Armadura da Forma Dracônica.
 * - `Dragon_Tail_Slap`: dragões Pequenos/Médios não possuem ataque de cauda no MM 3.5 p. 69.
 */
export const FORBIDDEN_DRAGONSHAPE_ANIMATION_CLIPS: readonly ForbiddenDragonshapeAnimationClip[] =
  Object.freeze(["Dragon_Breath", "Dragon_Tail_Slap"]);

interface CandidateSeed {
  readonly formId: string;
  readonly color: DragonshapeColor;
  readonly ageCategory: DragonshapeAgeCategory;
  readonly size: DragonshapeAllowedSize;
  readonly hd: number;
  readonly namePt: string;
  readonly nameEn: string;
}

/**
 * Allowlist fechada e exaustiva dos 26 dragões verdadeiros Pequenos e Médios presentes no bestiário
 * (`lib/data/srd/srd-monsters.json` e `lib/data/compendium/generated/monsters.json`).
 * Esta tabela é a lista de candidatos canônicos por cor/porte — a elegibilidade real de um personagem
 * ainda passa obrigatoriamente pelos gates de Forma Selvagem, cor da armadura, DV e familiaridade.
 */
const CANDIDATE_SEEDS: readonly CandidateSeed[] = [
  // Black (ácido)
  {
    formId: "black-dragon-very-young",
    color: "black",
    ageCategory: "very-young",
    size: "small",
    hd: 7,
    namePt: "Dragão negro muito jovem",
    nameEn: "Black Dragon, Very young",
  },
  {
    formId: "black-dragon-young",
    color: "black",
    ageCategory: "young",
    size: "medium",
    hd: 10,
    namePt: "Dragão negro jovem",
    nameEn: "Black Dragon, Young",
  },
  {
    formId: "black-dragon-juvenile",
    color: "black",
    ageCategory: "juvenile",
    size: "medium",
    hd: 13,
    namePt: "Dragão negro juvenil",
    nameEn: "Black Dragon, Juvenile",
  },
  // Blue (eletricidade)
  {
    formId: "blue-dragon-wyrmling",
    color: "blue",
    ageCategory: "wyrmling",
    size: "small",
    hd: 6,
    namePt: "Dragão azul filhote",
    nameEn: "Blue Dragon, Wyrmling",
  },
  {
    formId: "blue-dragon-very-young",
    color: "blue",
    ageCategory: "very-young",
    size: "medium",
    hd: 9,
    namePt: "Dragão azul muito jovem",
    nameEn: "Blue Dragon, Very young",
  },
  {
    formId: "blue-dragon-young",
    color: "blue",
    ageCategory: "young",
    size: "medium",
    hd: 12,
    namePt: "Dragão azul jovem",
    nameEn: "Blue Dragon, Young",
  },
  // Brass (fogo)
  {
    formId: "brass-dragon-very-young",
    color: "brass",
    ageCategory: "very-young",
    size: "small",
    hd: 7,
    namePt: "Dragão de latão muito jovem",
    nameEn: "Brass Dragon, Very young",
  },
  {
    formId: "brass-dragon-young",
    color: "brass",
    ageCategory: "young",
    size: "medium",
    hd: 10,
    namePt: "Dragão de latão jovem",
    nameEn: "Brass Dragon, Young",
  },
  {
    formId: "brass-dragon-juvenile",
    color: "brass",
    ageCategory: "juvenile",
    size: "medium",
    hd: 13,
    namePt: "Dragão de latão juvenil",
    nameEn: "Brass Dragon, Juvenile",
  },
  // Bronze (eletricidade)
  {
    formId: "bronze-dragon-wyrmling",
    color: "bronze",
    ageCategory: "wyrmling",
    size: "small",
    hd: 6,
    namePt: "Dragão de bronze filhote",
    nameEn: "Bronze Dragon, Wyrmling",
  },
  {
    formId: "bronze-dragon-very-young",
    color: "bronze",
    ageCategory: "very-young",
    size: "medium",
    hd: 9,
    namePt: "Dragão de bronze muito jovem",
    nameEn: "Bronze Dragon, Very young",
  },
  {
    formId: "bronze-dragon-young",
    color: "bronze",
    ageCategory: "young",
    size: "medium",
    hd: 12,
    namePt: "Dragão de bronze jovem",
    nameEn: "Bronze Dragon, Young",
  },
  // Copper (ácido)
  {
    formId: "copper-dragon-very-young",
    color: "copper",
    ageCategory: "very-young",
    size: "small",
    hd: 8,
    namePt: "Dragão de cobre muito jovem",
    nameEn: "Copper Dragon, Very young",
  },
  {
    formId: "copper-dragon-young",
    color: "copper",
    ageCategory: "young",
    size: "medium",
    hd: 11,
    namePt: "Dragão de cobre jovem",
    nameEn: "Copper Dragon, Young",
  },
  {
    formId: "copper-dragon-juvenile",
    color: "copper",
    ageCategory: "juvenile",
    size: "medium",
    hd: 14,
    namePt: "Dragão de cobre juvenil",
    nameEn: "Copper Dragon, Juvenile",
  },
  // Gold (fogo)
  {
    formId: "gold-dragon-wyrmling",
    color: "gold",
    ageCategory: "wyrmling",
    size: "medium",
    hd: 8,
    namePt: "Dragão dourado filhote",
    nameEn: "Gold Dragon, Wyrmling",
  },
  // Green (ácido)
  {
    formId: "green-dragon-wyrmling",
    color: "green",
    ageCategory: "wyrmling",
    size: "small",
    hd: 5,
    namePt: "Dragão verde filhote",
    nameEn: "Green Dragon, Wyrmling",
  },
  {
    formId: "green-dragon-very-young",
    color: "green",
    ageCategory: "very-young",
    size: "medium",
    hd: 8,
    namePt: "Dragão verde muito jovem",
    nameEn: "Green Dragon, Very young",
  },
  {
    formId: "green-dragon-young",
    color: "green",
    ageCategory: "young",
    size: "medium",
    hd: 11,
    namePt: "Dragão verde jovem",
    nameEn: "Green Dragon, Young",
  },
  // Red (fogo)
  {
    formId: "red-dragon-wyrmling",
    color: "red",
    ageCategory: "wyrmling",
    size: "medium",
    hd: 7,
    namePt: "Dragão vermelho filhote",
    nameEn: "Red Dragon, Wyrmling",
  },
  // Silver (frio)
  {
    formId: "silver-dragon-wyrmling",
    color: "silver",
    ageCategory: "wyrmling",
    size: "small",
    hd: 7,
    namePt: "Dragão de prata filhote",
    nameEn: "Silver Dragon, Wyrmling",
  },
  {
    formId: "silver-dragon-very-young",
    color: "silver",
    ageCategory: "very-young",
    size: "medium",
    hd: 10,
    namePt: "Dragão de prata muito jovem",
    nameEn: "Silver Dragon, Very young",
  },
  {
    formId: "silver-dragon-young",
    color: "silver",
    ageCategory: "young",
    size: "medium",
    hd: 13,
    namePt: "Dragão de prata jovem",
    nameEn: "Silver Dragon, Young",
  },
  // White (frio)
  {
    formId: "white-dragon-very-young",
    color: "white",
    ageCategory: "very-young",
    size: "small",
    hd: 6,
    namePt: "Dragão branco muito jovem",
    nameEn: "White Dragon, Very young",
  },
  {
    formId: "white-dragon-young",
    color: "white",
    ageCategory: "young",
    size: "medium",
    hd: 9,
    namePt: "Dragão branco jovem",
    nameEn: "White Dragon, Young",
  },
  {
    formId: "white-dragon-juvenile",
    color: "white",
    ageCategory: "juvenile",
    size: "medium",
    hd: 12,
    namePt: "Dragão branco juvenil",
    nameEn: "White Dragon, Juvenile",
  },
];

function buildCandidateForm(seed: CandidateSeed): DragonshapeCandidateForm {
  const variant = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[seed.color];
  return Object.freeze({
    formId: seed.formId,
    color: seed.color,
    family: variant.family,
    ageCategory: seed.ageCategory,
    size: seed.size,
    hd: seed.hd,
    namePt: seed.namePt,
    nameEn: seed.nameEn,
    tokenId: variant.tokenId,
    tokenUrl: variant.tokenUrl,
    expectedNaturalWeapons:
      seed.size === "medium"
        ? Object.freeze(["bite", "claw", "wing"] as const)
        : Object.freeze(["bite", "claw"] as const),
    allowedAnimationClips: ALLOWED_DRAGONSHAPE_ANIMATION_CLIPS,
    forbiddenAnimationClips: FORBIDDEN_DRAGONSHAPE_ANIMATION_CLIPS,
  });
}

/** 26 formas candidatas canônicas (Pequeno/Médio) nas 10 famílias de dragões verdadeiros. */
export const DRAGONSHAPE_CANDIDATE_FORMS: readonly DragonshapeCandidateForm[] = Object.freeze(
  CANDIDATE_SEEDS.map(buildCandidateForm),
);

export const DRAGONSHAPE_CANDIDATE_BY_ID: Readonly<Record<string, DragonshapeCandidateForm>> =
  Object.freeze(
    Object.fromEntries(DRAGONSHAPE_CANDIDATE_FORMS.map((c) => [c.formId, c])),
  );

export const DRAGONSHAPE_CANDIDATES_BY_COLOR: Readonly<
  Record<DragonshapeColor, readonly DragonshapeCandidateForm[]>
> = Object.freeze(
  Object.fromEntries(
    (Object.keys(ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR) as DragonshapeColor[]).map((color) => [
      color,
      Object.freeze(DRAGONSHAPE_CANDIDATE_FORMS.filter((c) => c.color === color)),
    ]),
  ) as Record<DragonshapeColor, readonly DragonshapeCandidateForm[]>,
);

export function isDragonshapeCandidateFormId(formId: string | null | undefined): boolean {
  return Boolean(formId && Object.prototype.hasOwnProperty.call(DRAGONSHAPE_CANDIDATE_BY_ID, formId));
}

export function getDragonshapeCandidateForm(
  formId: string | null | undefined,
): DragonshapeCandidateForm | null {
  if (!formId) return null;
  return DRAGONSHAPE_CANDIDATE_BY_ID[formId] ?? null;
}

export function listDragonshapeCandidatesByColor(
  color: DragonshapeColor,
): readonly DragonshapeCandidateForm[] {
  return DRAGONSHAPE_CANDIDATES_BY_COLOR[color];
}

export interface DragonshapeEligibilityActorInput {
  /** Nível efetivo na classe Druida (governa existência de Forma Selvagem e o teto conservador de DV). */
  readonly druidLevel: number;
  /** DV/nível total do personagem (jamais substitui `druidLevel` sob a política conservadora padrão). */
  readonly characterLevel: number;
  /** Companheiros animais nunca herdam a Forma Selvagem nem a armadura do dono. */
  readonly isCompanion?: boolean;
  /** Lista explícita de IDs canônicos de dragões familiares ao personagem. */
  readonly familiarDragonFormIds?: readonly string[];
  /** Alternativa explícita caso o Mestre registre familiaridade por cor dracônica. */
  readonly familiarDragonColors?: readonly DragonshapeColor[];
}

export interface DragonshapeFormEligibilityInput {
  readonly actor: DragonshapeEligibilityActorInput;
  /** Instância atualmente equipada no slot `armor`. */
  readonly equippedArmorInstance: InventoryItemInstance | null | undefined;
  /** ID canônico do dragão alvo no bestiário (rejeita nomes livres e substrings). */
  readonly formId: string;
  /** Opcional: registro `MonsterDef` canônico para conferência dupla de tipo/porte/DV. */
  readonly monster?: MonsterDef | null;
  readonly policy?: DragonshapeAdjudicationPolicy;
}

/**
 * Avalia estritamente a elegibilidade de uma forma dracônica pela Armadura da Forma Dracônica.
 *
 * Regras aplicadas em ordem determinística (sem fallback permissivo):
 * 1. Bloqueia companheiros independentes.
 * 2. Exige habilidade de classe Forma Selvagem (Druida nível 5+; vestir a armadura não cria FS).
 *    NOTA: `wildShapeUsesRemaining === 0` NÃO bloqueia aqui — a armadura possui carga diária própria.
 * 3. Exige armadura válida equipada no slot `armor` com cor canônica imutável.
 * 4. Exige `formId` na allowlist fechada dos 26 dragões verdadeiros Pequenos/Médios.
 * 5. Exige cor exata da forma igual à cor da armadura e porte Pequeno ou Médio.
 * 6. Aplica teto de DV conforme política (`druid-level` por padrão — nunca nível total 13 nem NC 7).
 * 7. Aplica gate explícito de familiaridade dracônica (`require-familiar-dragon` por padrão).
 */
export function evaluateDragonshapeFormEligibility(
  input: DragonshapeFormEligibilityInput,
): DragonshapeFormEligibilityResult {
  const policy = input.policy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
  const blockers: DragonshapeBlocker[] = [];
  const adjudicationNotesPt: string[] = [];

  // 1) Companheiro independente
  if (input.actor.isCompanion) {
    blockers.push({
      code: "companion-forbidden",
      gate: "actor",
      reasonPt:
        "Companheiros animais são entidades independentes e não podem usar a Armadura da Forma Dracônica do dono.",
    });
  }

  // 2) Exige habilidade de classe Forma Selvagem (Druida 5+)
  const druidLevel = Math.max(0, Math.floor(input.actor.druidLevel));
  const wsLimits = druidWildShapeLimits(druidLevel);
  if (!wsLimits) {
    blockers.push({
      code: "missing-wild-shape-feature",
      gate: "wild-shape-feature",
      reasonPt:
        "A Armadura da Forma Dracônica exige a habilidade de classe Forma Selvagem (Druida nível 5+); a armadura não concede Forma Selvagem a quem não a possui.",
    });
  }

  // 3) Armadura equipada e válida
  const armorInst = input.equippedArmorInstance;
  const armorCheck = validateArmorOfDragonshapeInstance(armorInst);
  if (!armorInst) {
    blockers.push({
      code: "armor-not-equipped",
      gate: "equipment",
      reasonPt: "A Armadura da Forma Dracônica precisa estar equipada no slot de armadura.",
    });
  } else if (armorInst.boundSlot && armorInst.boundSlot !== "armor") {
    blockers.push({
      code: "armor-not-equipped",
      gate: "equipment",
      reasonPt: `A Armadura da Forma Dracônica está no slot "${armorInst.boundSlot}" e precisa estar vestida no slot "armor".`,
    });
  } else if (!armorCheck.valid || !armorCheck.variant) {
    blockers.push({
      code: "invalid-armor-instance",
      gate: "equipment",
      reasonPt: armorCheck.errorsPt[0] ?? "Instância inválida da Armadura da Forma Dracônica.",
    });
  }

  // 4) Allowlist fechada de formas canônicas (26 dragões verdadeiros P/M)
  const candidate = getDragonshapeCandidateForm(input.formId);
  if (!candidate) {
    blockers.push({
      code: "unknown-or-disallowed-form",
      gate: "allowlist",
      reasonPt: `A forma "${input.formId}" não pertence à allowlist canônica de dragões verdadeiros Pequenos/Médios.`,
    });
  }

  // Conferência dupla contra MonsterDef canônico quando fornecido
  const resolvedHd =
    input.monster
      ? parseMonsterHitDiceCount(input.monster.hitDice, input.monster.hp)
      : candidate?.hd ?? null;

  if (input.monster) {
    if (input.monster.id !== input.formId) {
      blockers.push({
        code: "unknown-or-disallowed-form",
        gate: "allowlist",
        reasonPt: `Registro de monstro divergente ("${input.monster.id}" ≠ "${input.formId}").`,
      });
    }
    if (!/^dragon\b/i.test(input.monster.type) || input.monster.swarm || input.monster.incorporeal) {
      blockers.push({
        code: "unknown-or-disallowed-form",
        gate: "allowlist",
        reasonPt: `${input.monster.name} (${input.monster.type}) não é um dragão verdadeiro elegível.`,
      });
    }
    if (input.monster.size !== "small" && input.monster.size !== "medium") {
      blockers.push({
        code: "size-not-allowed",
        gate: "size",
        reasonPt: `${input.monster.name} possui porte "${input.monster.size}"; a armadura permite exclusivamente dragões Pequenos ou Médios.`,
      });
    }
    if (candidate && input.monster.size !== candidate.size) {
      blockers.push({
        code: "size-not-allowed",
        gate: "size",
        reasonPt: `Divergência de porte para ${candidate.formId} (${input.monster.size} ≠ ${candidate.size}).`,
      });
    }
  }

  // 5) Cor exata da forma === cor da armadura
  if (candidate && armorCheck.valid && armorCheck.variant && candidate.color !== armorCheck.variant.color) {
    const targetVariant = ARMOR_DRAGONSHAPE_VARIANT_BY_COLOR[candidate.color];
    blockers.push({
      code: "color-mismatch",
      gate: "color",
      reasonPt: `${candidate.namePt} (${targetVariant.colorLabelPt}) não corresponde à cor da armadura vestida (${armorCheck.variant.colorLabelPt}).`,
    });
  }

  // 6) Gate de DV (padrão conservador: nível efetivo de Druida, nunca nível total nem NC 7)
  let maxAllowedHd: number | null = null;
  let hitDiceCapBasisPt = "";
  if (policy.hitDiceCapMode === "druid-level") {
    maxAllowedHd = wsLimits ? wsLimits.maxHitDice : 0;
    hitDiceCapBasisPt = `Teto conservador de Forma Selvagem: nível efetivo de Druida (${druidLevel} DV; não usa nível total ${input.actor.characterLevel} nem NC 7 da armadura).`;
  } else if (policy.hitDiceCapMode === "character-hd") {
    maxAllowedHd = Math.max(1, Math.floor(input.actor.characterLevel));
    hitDiceCapBasisPt = `Adjudicação explícita do Mestre: teto por DV totais do personagem (${maxAllowedHd} DV).`;
    adjudicationNotesPt.push(hitDiceCapBasisPt);
  } else {
    maxAllowedHd = null;
    hitDiceCapBasisPt =
      "Adjudicação explícita do Mestre: teto de DV dispensado pela exceção de porte Pequeno/Médio do item.";
    adjudicationNotesPt.push(hitDiceCapBasisPt);
  }

  if (candidate && resolvedHd !== null && maxAllowedHd !== null && resolvedHd > maxAllowedHd) {
    blockers.push({
      code: "hit-dice-exceeded",
      gate: "hit-dice",
      reasonPt: `${candidate.namePt} possui ${resolvedHd} DV, acima do teto aplicável de ${maxAllowedHd} DV (${policy.hitDiceCapMode === "druid-level" ? `Druida nível ${druidLevel}` : `DV ${maxAllowedHd}`}).`,
    });
  }

  // 7) Gate explícito de familiaridade dracônica
  if (candidate) {
    if (policy.familiarityMode === "require-familiar-dragon") {
      const hasFormFamiliarity = Boolean(
        input.actor.familiarDragonFormIds?.includes(candidate.formId),
      );
      const hasColorFamiliarity = Boolean(
        input.actor.familiarDragonColors?.includes(candidate.color),
      );
      if (!hasFormFamiliarity && !hasColorFamiliarity) {
        blockers.push({
          code: "unfamiliar-dragon-form",
          gate: "familiarity",
          reasonPt: `Familiaridade com ${candidate.namePt} ainda não foi registrada na ficha nem dispensada por adjudicação do Mestre.`,
        });
      }
    } else {
      adjudicationNotesPt.push(
        "Adjudicação do Mestre ativa: familiaridade dispensada para dragões Pequenos/Médios da mesma cor da armadura.",
      );
    }
  }

  return {
    eligible: blockers.length === 0,
    formId: input.formId,
    candidate,
    hd: resolvedHd,
    maxAllowedHd,
    hitDiceCapBasisPt,
    primaryBlocker: blockers[0] ?? null,
    blockers,
    adjudicationNotesPt,
  };
}

/**
 * Lista todas as formas candidatas da cor da armadura equipada com status de elegibilidade
 * e motivo exato das formas bloqueadas (para UI da Ficha/Modal na Fase D).
 */
export function listDragonshapeFormsForArmor(input: {
  readonly actor: DragonshapeEligibilityActorInput;
  readonly equippedArmorInstance: InventoryItemInstance | null | undefined;
  readonly monstersById?: ReadonlyMap<string, MonsterDef>;
  readonly policy?: DragonshapeAdjudicationPolicy;
}): {
  readonly armorColor: DragonshapeColor | null;
  readonly armorErrorPt: string | null;
  readonly eligibleForms: readonly DragonshapeFormEligibilityResult[];
  readonly blockedForms: readonly DragonshapeFormEligibilityResult[];
  readonly allForms: readonly DragonshapeFormEligibilityResult[];
} {
  const armorCheck = validateArmorOfDragonshapeInstance(input.equippedArmorInstance);
  if (!input.equippedArmorInstance) {
    return {
      armorColor: null,
      armorErrorPt: "Nenhuma Armadura da Forma Dracônica equipada no slot de armadura.",
      eligibleForms: [],
      blockedForms: [],
      allForms: [],
    };
  }
  if (!armorCheck.valid || !armorCheck.variant) {
    return {
      armorColor: null,
      armorErrorPt: armorCheck.errorsPt[0] ?? "Instância inválida da Armadura da Forma Dracônica.",
      eligibleForms: [],
      blockedForms: [],
      allForms: [],
    };
  }

  const candidates = DRAGONSHAPE_CANDIDATES_BY_COLOR[armorCheck.variant.color];
  const allForms = candidates.map((candidate) =>
    evaluateDragonshapeFormEligibility({
      actor: input.actor,
      equippedArmorInstance: input.equippedArmorInstance,
      formId: candidate.formId,
      monster: input.monstersById?.get(candidate.formId) ?? null,
      policy: input.policy,
    }),
  );

  return {
    armorColor: armorCheck.variant.color,
    armorErrorPt: null,
    eligibleForms: allForms.filter((f) => f.eligible),
    blockedForms: allForms.filter((f) => !f.eligible),
    allForms,
  };
}

export interface DragonshapeBestiaryAuditFinding {
  readonly formId: string;
  readonly severity: "error" | "warning";
  readonly code:
    | "missing-monster"
    | "size-mismatch"
    | "hd-mismatch"
    | "type-mismatch"
    | "missing-unique-token"
    | "missing-medium-wing-attacks-in-phase5-overlay";
  readonly messagePt: string;
}

/**
 * Auditoria pura contra o catálogo `MONSTERS` (sem mutar dados compartilhados):
 * - Confirma presença dos 26 IDs canônicos, porte, DV, tipo Dragon e token único.
 * - Registra aviso explícito se um overlay de monstro Médio omitir os 2 ataques de asa do SRD
 *   (pendência documentada para a Fase B em `monster-abilities-phase5.ts`).
 */
export function auditDragonshapeBestiaryAlignment(
  monsters: readonly MonsterDef[],
  resolveTokenStatus?: (monsterId: string) => "unique" | "generic" | "missing",
): {
  readonly checkedCount: number;
  readonly errors: readonly DragonshapeBestiaryAuditFinding[];
  readonly warnings: readonly DragonshapeBestiaryAuditFinding[];
} {
  const byId = new Map(monsters.map((m) => [m.id, m]));
  const errors: DragonshapeBestiaryAuditFinding[] = [];
  const warnings: DragonshapeBestiaryAuditFinding[] = [];

  for (const candidate of DRAGONSHAPE_CANDIDATE_FORMS) {
    const monster = byId.get(candidate.formId);
    if (!monster) {
      errors.push({
        formId: candidate.formId,
        severity: "error",
        code: "missing-monster",
        messagePt: `Dragão candidato ausente no bestiário: ${candidate.formId}.`,
      });
      continue;
    }
    if (monster.size !== candidate.size) {
      errors.push({
        formId: candidate.formId,
        severity: "error",
        code: "size-mismatch",
        messagePt: `Porte divergente para ${candidate.formId}: esperado ${candidate.size}, encontrado ${monster.size}.`,
      });
    }
    const hd = parseMonsterHitDiceCount(monster.hitDice, monster.hp);
    if (hd !== candidate.hd) {
      errors.push({
        formId: candidate.formId,
        severity: "error",
        code: "hd-mismatch",
        messagePt: `DV divergente para ${candidate.formId}: esperado ${candidate.hd}, encontrado ${hd}.`,
      });
    }
    if (!/^dragon\b/i.test(monster.type)) {
      errors.push({
        formId: candidate.formId,
        severity: "error",
        code: "type-mismatch",
        messagePt: `Tipo divergente para ${candidate.formId}: esperado Dragon, encontrado ${monster.type}.`,
      });
    }
    if (resolveTokenStatus && resolveTokenStatus(candidate.formId) !== "unique") {
      errors.push({
        formId: candidate.formId,
        severity: "error",
        code: "missing-unique-token",
        messagePt: `Token único ausente para ${candidate.formId}.`,
      });
    }
    // Verifica se um dragão Médio com overlay curado omitiu ataques de asa presentes no fullAttackText SRD
    if (
      candidate.size === "medium" &&
      monster.naturalSlots &&
      monster.naturalSlots.length > 0 &&
      /\b2\s+wings?\b/i.test(monster.fullAttackText ?? "") &&
      !monster.attacks.some((a) => /wing|asa/i.test(a.id) || /wing|asa/i.test(a.name))
    ) {
      warnings.push({
        formId: candidate.formId,
        severity: "warning",
        code: "missing-medium-wing-attacks-in-phase5-overlay",
        messagePt:
          `${candidate.formId} (Médio) possui "2 Wings" no SRD, mas o overlay curado atual em monster-abilities-phase5.ts lista apenas mordida e garras; reconciliar na Fase B.`,
      });
    }
  }

  return {
    checkedCount: DRAGONSHAPE_CANDIDATE_FORMS.length,
    errors,
    warnings,
  };
}
