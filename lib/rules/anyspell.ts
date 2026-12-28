import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { classLevelOf, effectiveCasterProgressions, effectiveDomains } from "@/lib/game/multiclass";
import { abilityModifier } from "@/lib/rules/character";
import {
  formatSpellComponentsPt,
  type SubstitutionSpellInfo,
} from "@/lib/rules/combat/artifact-substitution";
import { isSpellRuntimeExecutable } from "@/lib/rules/spells/runtime-contract";
import type {
  AnyspellPreparationMeta,
  AnyspellSourceKind,
  AnyspellSpellId,
  ArcaneSpellListId,
  CharacterBuild,
  CombatPreparedSpellEntry,
} from "@/lib/rules/types";

export const ANYSPELL_PREPARATION_MINUTES = 15 as const;

export const ARCANE_SPELL_LISTS: readonly ArcaneSpellListId[] = [
  "wizard",
  "sorcerer",
  "bard",
  "assassin",
] as const;

const ARCANE_SPELL_LIST_SET = new Set<string>(ARCANE_SPELL_LISTS);

export const ARCANE_LIST_LABEL_PT: Readonly<Record<ArcaneSpellListId, string>> = {
  wizard: "Mago",
  sorcerer: "Feiticeiro",
  bard: "Bardo",
  assassin: "Assassino",
};

export interface AnyspellRuleSpec {
  id: AnyspellSpellId;
  namePt: string;
  domainSlotCircle: 3 | 6;
  maxArcaneCircle: 2 | 5;
  preparationMinutes: 15;
}

export const ANYSPELL_RULE_SPECS: Readonly<Record<AnyspellSpellId, AnyspellRuleSpec>> = {
  anyspell: {
    id: "anyspell",
    namePt: "Anyspell",
    domainSlotCircle: 3,
    maxArcaneCircle: 2,
    preparationMinutes: 15,
  },
  "anyspell-greater": {
    id: "anyspell-greater",
    namePt: "Anyspell Maior",
    domainSlotCircle: 6,
    maxArcaneCircle: 5,
    preparationMinutes: 15,
  },
};

export function isAnyspellSpellId(id: string): id is AnyspellSpellId {
  return id === "anyspell" || id === "anyspell-greater";
}

export function isArcaneSpellList(listId: string): listId is ArcaneSpellListId {
  return ARCANE_SPELL_LIST_SET.has(listId);
}

export function anyspellSpecForCircle(circle: number): AnyspellRuleSpec | null {
  if (circle === 3) return ANYSPELL_RULE_SPECS.anyspell;
  if (circle === 6) return ANYSPELL_RULE_SPECS["anyspell-greater"];
  return null;
}

export function anyspellDomainEntryId(progressionId: string, anyspellSpellId: AnyspellSpellId): string {
  const spec = ANYSPELL_RULE_SPECS[anyspellSpellId];
  return `prep:${progressionId}:${spec.domainSlotCircle}:dom:${anyspellSpellId}`;
}

export interface ParsedScrollItemId {
  tradition: "arcane" | "divine";
  spellId: string;
  casterLevel: number;
}

const SCROLL_ITEM_RE = /^scroll-(arcane|divine)-(.+)-cl(\d+)$/;

export function parseScrollItemId(itemId: string): ParsedScrollItemId | null {
  const match = SCROLL_ITEM_RE.exec(itemId.trim());
  if (!match) return null;
  const tradition = match[1] as "arcane" | "divine";
  const spellId = match[2]!;
  const casterLevel = Number(match[3]);
  if (!spellId || !Number.isInteger(casterLevel) || casterLevel < 1) return null;
  return { tradition, spellId, casterLevel };
}

export interface VerifiedArcaneWrittenSource {
  sourceKind: "scroll" | "spellbook";
  spellId: string;
  sourceLabel: string;
  sourceInstanceId?: string;
  sourceItemId?: string;
  scrollCasterLevel?: number;
  preferredArcaneListId?: ArcaneSpellListId;
}

export interface CharacterArcaneWrittenSourcesResult {
  sources: VerifiedArcaneWrittenSource[];
  unidentifiedArcaneScrollSpellIds: Set<string>;
  divineScrollSpellIds: Set<string>;
}

/**
 * Inspeciona estritamente o inventário e o grimório inscrito do personagem para localizar
 * fontes escritas arcanas reais (pergaminho arcano identificado com cargas ou grimório com a magia inscrita).
 * Um grimório em branco ou apenas a existência da magia no compêndio NÃO concedem acesso.
 */
export function inspectCharacterArcaneWrittenSources(
  build: CharacterBuild,
): CharacterArcaneWrittenSourcesResult {
  const sources: VerifiedArcaneWrittenSource[] = [];
  const unidentifiedArcaneScrollSpellIds = new Set<string>();
  const divineScrollSpellIds = new Set<string>();
  const instanceScrollItemIds = new Set<string>();

  for (const inst of build.inventoryInstances ?? []) {
    const parsed = parseScrollItemId(inst.itemId);
    if (!parsed) continue;
    instanceScrollItemIds.add(inst.itemId);
    if (parsed.tradition === "divine") {
      divineScrollSpellIds.add(parsed.spellId);
      continue;
    }
    const charges = typeof inst.charges === "number" ? inst.charges : 1;
    const quantity = typeof inst.quantity === "number" ? inst.quantity : 1;
    if (charges <= 0 || quantity <= 0) continue;
    if (inst.identified === false) {
      unidentifiedArcaneScrollSpellIds.add(parsed.spellId);
      continue;
    }
    sources.push({
      sourceKind: "scroll",
      spellId: parsed.spellId,
      sourceLabel:
        inst.resolved?.namePt ??
        `Pergaminho arcano (${parsed.spellId}, NC ${parsed.casterLevel})`,
      sourceInstanceId: inst.instanceId,
      sourceItemId: inst.itemId,
      scrollCasterLevel: parsed.casterLevel,
    });
  }

  for (const bagItemId of build.bag ?? []) {
    if (instanceScrollItemIds.has(bagItemId)) continue;
    const parsed = parseScrollItemId(bagItemId);
    if (!parsed) continue;
    if (parsed.tradition === "divine") {
      divineScrollSpellIds.add(parsed.spellId);
      continue;
    }
    sources.push({
      sourceKind: "scroll",
      spellId: parsed.spellId,
      sourceLabel: `Pergaminho arcano (${parsed.spellId}, NC ${parsed.casterLevel})`,
      sourceItemId: bagItemId,
      scrollCasterLevel: parsed.casterLevel,
    });
  }

  const seenSpellbookIds = new Set<string>();
  for (const spellId of build.grimoire?.spellbook ?? []) {
    if (!spellId || seenSpellbookIds.has(spellId)) continue;
    seenSpellbookIds.add(spellId);
    sources.push({
      sourceKind: "spellbook",
      spellId,
      sourceLabel: "Grimório arcano inscrito",
      preferredArcaneListId: "wizard",
    });
  }

  return { sources, unidentifiedArcaneScrollSpellIds, divineScrollSpellIds };
}

export function listArcaneLevelsForSpell(
  levelsByList: Readonly<Record<string, number>>,
): Array<{ listId: ArcaneSpellListId; circle: number }> {
  const out: Array<{ listId: ArcaneSpellListId; circle: number }> = [];
  for (const listId of ARCANE_SPELL_LISTS) {
    const circle = levelsByList[listId];
    if (typeof circle === "number" && Number.isInteger(circle) && circle >= 0 && circle <= 9) {
      out.push({ listId, circle });
    }
  }
  return out;
}

export type ResolveArcaneCircleResult =
  | { ok: true; arcaneListId: ArcaneSpellListId; arcaneCircle: number }
  | {
      ok: false;
      code: "not-arcane" | "divine-list-forbidden" | "spell-not-on-arcane-list" | "ambiguous-arcane-list";
      error: string;
    };

/**
 * Resolve o círculo arcano efetivo de uma magia, proibindo o uso de círculos divinos
 * para burlar o limite do Anyspell e exigindo escolha explícita quando múltiplos círculos arcanos existem.
 */
export function resolveArcaneListAndCircle(
  spellNamePt: string,
  levelsByList: Readonly<Record<string, number>>,
  requestedListId?: string,
): ResolveArcaneCircleResult {
  const arcaneLevels = listArcaneLevelsForSpell(levelsByList);
  if (arcaneLevels.length === 0) {
    return {
      ok: false,
      code: "not-arcane",
      error: `${spellNamePt} não é uma magia arcana (Anyspell aceita apenas listas arcanas: Mago, Feiticeiro, Bardo ou Assassino).`,
    };
  }

  if (requestedListId) {
    if (!isArcaneSpellList(requestedListId)) {
      return {
        ok: false,
        code: "divine-list-forbidden",
        error: `A lista "${requestedListId}" não é arcana; não é permitido usar círculo divino para preparar via Anyspell.`,
      };
    }
    const circle = levelsByList[requestedListId];
    if (circle === undefined) {
      return {
        ok: false,
        code: "spell-not-on-arcane-list",
        error: `${spellNamePt} não pertence à lista arcana de ${ARCANE_LIST_LABEL_PT[requestedListId]}.`,
      };
    }
    return { ok: true, arcaneListId: requestedListId, arcaneCircle: circle };
  }

  const distinctCircles = new Set(arcaneLevels.map((entry) => entry.circle));
  if (distinctCircles.size > 1) {
    const summary = arcaneLevels
      .map((entry) => `${ARCANE_LIST_LABEL_PT[entry.listId]} ${entry.circle}º`)
      .join(", ");
    return {
      ok: false,
      code: "ambiguous-arcane-list",
      error: `${spellNamePt} possui círculos arcanos diferentes (${summary}); escolha explicitamente a lista arcana.`,
    };
  }

  const chosen =
    arcaneLevels.find((e) => e.listId === "wizard") ??
    arcaneLevels.find((e) => e.listId === "sorcerer") ??
    arcaneLevels[0]!;
  return { ok: true, arcaneListId: chosen.listId, arcaneCircle: chosen.circle };
}

/**
 * Determina honestamente se uma magia arcana preparada via Anyspell possui execução real no motor.
 * Usa a lista canônica do motor (`SPELL_EFFECTS` + `VISION_SPELL_IDS`), garantindo que magias
 * automatizadas no combate (inclusive `fly`, `feather-fall`, `darkvision`, `see-invisibility`)
 * funcionem enquanto magias sem motor (`dimension-door`, `invisibility`, `mirror-image`, `anyspell` etc.)
 * jamais sejam oferecidas como executáveis falsas.
 */
export function isAnyspellArcaneSpellExecutable(
  spellId: string,
  _support?: "automated" | "partial" | "manual" | "reference",
): boolean {
  void _support;
  if (isAnyspellSpellId(spellId) || ["touch-of-idiocy","enervation"].includes(spellId)) return false;
  return isSpellRuntimeExecutable(spellId);
}

/**
 * Regra explícita (SpC p. 14 / Complete Divine p. 80):
 * A magia preparada via Anyspell é ARCANA; portanto NÃO é divina e NÃO pode receber Metamagia Divina (DMM).
 */
export function isPreparedEntryDivine(entry: CombatPreparedSpellEntry): boolean {
  if (entry.viaAnyspell) return false;
  return (
    entry.progressionId === "cleric" ||
    entry.progressionId === "druid" ||
    entry.progressionId === "paladin" ||
    entry.progressionId === "ranger" ||
    entry.progressionId === "blackguard"
  );
}

export function isPreparedEntryDmmEligible(entry: CombatPreparedSpellEntry): boolean {
  if (entry.viaAnyspell) return false;
  return isPreparedEntryDivine(entry);
}

export function findPreparedAnyspellDomainSlotKey(
  build: CharacterBuild,
  progressionId: string,
  domainSlotCircle: 3 | 6,
  anyspellSpellId: AnyspellSpellId,
): string | null {
  const domainMap = build.grimoire?.domainPreparedSpells;
  if (!domainMap) return null;
  const progressions = effectiveCasterProgressions(build).filter((p) => p.casting === "prepared");
  const defaultPrepared =
    progressions.find((p) => p.listId === build.classId) ?? progressions[0];

  for (const [rawKey, spellId] of Object.entries(domainMap)) {
    if (spellId !== anyspellSpellId) continue;
    if (rawKey.includes(":")) {
      const [keyProg, keyCircleRaw] = rawKey.split(":");
      if (keyProg === progressionId && Number(keyCircleRaw) === domainSlotCircle) {
        return rawKey;
      }
    } else if (
      Number(rawKey) === domainSlotCircle &&
      defaultPrepared?.listId === progressionId
    ) {
      return rawKey;
    }
  }
  return null;
}

export interface ValidateAnyspellPrepareInput {
  build: CharacterBuild;
  /** Atributo Sabedoria efetivo da ficha (já com equipamento/aumentos de nível). */
  wisdomScore: number;
  /** ID exato da entrada de domínio (opcional — se fornecido, precisa coincidir exatamente). */
  entryId?: string;
  /** Progressão dona do slot de domínio (padrão "cleric"). */
  progressionId?: string;
  /** Círculo do slot de domínio (3 para Anyspell, 6 para Anyspell Maior). */
  domainSlotCircle: 3 | 6;
  /** Informações canônicas da magia arcana alvo vindas do compêndio. */
  targetSpell: SubstitutionSpellInfo | null;
  /** Lista arcana escolhida explicitamente (obrigatória se houver múltiplos círculos arcanos). */
  arcaneListId?: string;
  /** Origem escrita escolhida. */
  sourceKind: AnyspellSourceKind;
  /** Instância de inventário (quando `sourceKind === "scroll"`). */
  sourceInstanceId?: string;
  /** Nota de auditoria (obrigatória quando `sourceKind === "gm-granted"`). */
  gmAuditNote?: string;
  /** Permite `sourceKind === "gm-granted"` (somente quando autorizado pelo Mestre). */
  allowGmGrantedSource?: boolean;
  /** Bloqueia preparo durante combate ativo (Anyspell exige 15 minutos fora de combate). */
  inCombat?: boolean;
  /** Entradas já gastas no dia atual (ex.: `HeroVitals.spentPreparedEntryIds`). */
  spentPreparedEntryIds?: readonly string[];
  /** Preparos Anyspell já ativos no dia atual (build e/ou HeroVitals). */
  existingPreparations?: Readonly<Record<string, AnyspellPreparationMeta>>;
  /** Época de descanso atual em campanha (opcional). */
  restEpoch?: number;
  /** Chave de idempotência opcional. */
  idempotencyKey?: string;
  /** Timestamp ISO do preparo. */
  nowIso: string;
}

export type AnyspellValidationErrorCode =
  | "in-combat"
  | "invalid-domain-circle"
  | "missing-spell-domain"
  | "missing-gm-domain-approval"
  | "no-divine-progression"
  | "anyspell-not-prepared"
  | "entry-id-mismatch"
  | "entry-already-spent"
  | "already-prepared-today"
  | "spell-not-found"
  | "cannot-nest-anyspell"
  | "not-arcane"
  | "divine-list-forbidden"
  | "spell-not-on-arcane-list"
  | "ambiguous-arcane-list"
  | "circle-exceeds-limit"
  | "wisdom-too-low"
  | "gm-source-forbidden"
  | "gm-audit-note-required"
  | "scroll-not-found"
  | "scroll-divine"
  | "scroll-unidentified"
  | "scroll-depleted"
  | "scroll-spell-mismatch"
  | "written-source-missing"
  | "spellbook-spell-missing";

export type ValidateAnyspellPrepareResult =
  | {
      ok: true;
      preparation: AnyspellPreparationMeta;
      domainMapKey: string;
      executable: boolean;
      expectedDc: number;
    }
  | {
      ok: false;
      code: AnyspellValidationErrorCode;
      error: string;
      status: number;
    };

/**
 * Validação pura e autoritativa do preparo de 15 minutos de Anyspell / Anyspell Maior
 * (Spell Compendium, pp. 14–15 + variante DVinte sem consumo da fonte escrita).
 */
export function validateAnyspellPreparation(
  input: ValidateAnyspellPrepareInput,
): ValidateAnyspellPrepareResult {
  if (input.inCombat) {
    return {
      ok: false,
      code: "in-combat",
      error:
        "Anyspell exige 15 minutos de preparo fora de combate (não pode ser conjurada em ação padrão durante combate).",
      status: 409,
    };
  }

  const spec = anyspellSpecForCircle(input.domainSlotCircle);
  if (!spec) {
    return {
      ok: false,
      code: "invalid-domain-circle",
      error: "Anyspell só ocupa o espaço de domínio de 3º círculo (Anyspell) ou 6º círculo (Anyspell Maior).",
      status: 400,
    };
  }

  const domains = effectiveDomains(input.build);
  if (!domains.includes("domain:spell")) {
    return {
      ok: false,
      code: "missing-spell-domain",
      error: "Este personagem não possui o Domínio do Feitiço (Spell Domain) ativo.",
      status: 400,
    };
  }

  if (!input.build.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID)) {
    return {
      ok: false,
      code: "missing-gm-domain-approval",
      error:
        "O Domínio do Feitiço exige aprovação ativa do Mestre (spell-domain-gm-approval) na ficha.",
      status: 403,
    };
  }

  const progressions = effectiveCasterProgressions(input.build);
  const progressionId = input.progressionId ?? "cleric";
  const prog = progressions.find(
    (p) =>
      p.listId === progressionId &&
      p.casting === "prepared" &&
      (p.listId === "cleric" || (p.caster === "divine" && classLevelOf(input.build, "contemplative") >= 1)),
  );
  if (!prog || prog.casterLevel <= 0) {
    return {
      ok: false,
      code: "no-divine-progression",
      error: "Progressão conjuradora divina com espaços de domínio não encontrada.",
      status: 400,
    };
  }

  const domainMapKey = findPreparedAnyspellDomainSlotKey(
    input.build,
    prog.listId,
    spec.domainSlotCircle,
    spec.id,
  );
  if (!domainMapKey) {
    return {
      ok: false,
      code: "anyspell-not-prepared",
      error: `${spec.namePt} não está preparada no espaço de domínio de ${spec.domainSlotCircle}º círculo.`,
      status: 400,
    };
  }

  const expectedEntryId = anyspellDomainEntryId(prog.listId, spec.id);
  if (input.entryId && input.entryId !== expectedEntryId) {
    return {
      ok: false,
      code: "entry-id-mismatch",
      error: `Entrada de domínio inválida (${input.entryId}); esperado ${expectedEntryId}.`,
      status: 400,
    };
  }

  if (input.spentPreparedEntryIds?.includes(expectedEntryId)) {
    return {
      ok: false,
      code: "entry-already-spent",
      error: `O espaço de domínio de ${spec.domainSlotCircle}º círculo (${spec.namePt}) já foi gasto hoje; requer descanso longo.`,
      status: 409,
    };
  }

  const mergedExisting = {
    ...(input.build.grimoire?.anyspellPreparations ?? {}),
    ...(input.existingPreparations ?? {}),
  };
  const alreadyPrepared = mergedExisting[expectedEntryId];
  if (alreadyPrepared) {
    return {
      ok: false,
      code: "already-prepared-today",
      error: `${spec.namePt} (Domínio ${spec.domainSlotCircle}º) já preparou ${alreadyPrepared.arcaneSpellNamePt} hoje; não é possível preparar novamente sem descanso longo.`,
      status: 409,
    };
  }

  const targetSpell = input.targetSpell;
  if (!targetSpell) {
    return {
      ok: false,
      code: "spell-not-found",
      error: "Magia arcana desconhecida no compêndio.",
      status: 400,
    };
  }

  if (isAnyspellSpellId(targetSpell.id)) {
    return {
      ok: false,
      code: "cannot-nest-anyspell",
      error: "Não é permitido preparar Anyspell ou Anyspell Maior dentro do próprio Anyspell.",
      status: 400,
    };
  }

  const requestedList =
    input.arcaneListId ??
    (input.sourceKind === "spellbook" && targetSpell.levelsByList.wizard !== undefined
      ? "wizard"
      : undefined);

  const circleRes = resolveArcaneListAndCircle(
    targetSpell.namePt,
    targetSpell.levelsByList,
    requestedList,
  );
  if (!circleRes.ok) {
    return {
      ok: false,
      code: circleRes.code,
      error: circleRes.error,
      status: 400,
    };
  }

  const { arcaneListId, arcaneCircle } = circleRes;
  if (arcaneCircle > spec.maxArcaneCircle) {
    return {
      ok: false,
      code: "circle-exceeds-limit",
      error: `${targetSpell.namePt} (${arcaneCircle}º círculo em ${ARCANE_LIST_LABEL_PT[arcaneListId]}) excede o limite de ${spec.namePt} (máximo ${spec.maxArcaneCircle}º círculo arcano).`,
      status: 400,
    };
  }

  const requiredWis = Math.max(10 + spec.domainSlotCircle, 10 + arcaneCircle);
  if (input.wisdomScore < requiredWis) {
    return {
      ok: false,
      code: "wisdom-too-low",
      error: `Sabedoria insuficiente (requer SAB ${requiredWis} para preparar e conjurar via ${spec.namePt}).`,
      status: 400,
    };
  }

  // Verificação rigorosa de fonte escrita arcana (sem consumir a fonte)
  let resolvedSourceLabel = "";
  let resolvedSourceInstanceId: string | undefined;
  let resolvedSourceItemId: string | undefined;
  let resolvedAuditNote: string | undefined;

  if (input.sourceKind === "gm-granted") {
    if (!input.allowGmGrantedSource) {
      return {
        ok: false,
        code: "gm-source-forbidden",
        error:
          "Preparar sem pergaminho arcano ou grimório próprio exige acesso concedido e auditado pelo Mestre na campanha.",
        status: 403,
      };
    }
    const note = input.gmAuditNote?.trim() ?? "";
    if (note.length < 3) {
      return {
        ok: false,
        code: "gm-audit-note-required",
        error:
          "Informe a origem escrita concedida pelo Mestre (ex.: grimório de aliado ou pergaminho da cena, mín. 3 caracteres).",
        status: 400,
      };
    }
    resolvedAuditNote = note;
    resolvedSourceLabel = `Fonte escrita concedida pelo Mestre: ${note}`;
  } else if (input.sourceKind === "scroll") {
    if (input.sourceInstanceId) {
      const inst = (input.build.inventoryInstances ?? []).find(
        (entry) => entry.instanceId === input.sourceInstanceId,
      );
      if (!inst) {
        return {
          ok: false,
          code: "scroll-not-found",
          error: "Pergaminho informado não está no inventário do personagem.",
          status: 400,
        };
      }
      const parsed = parseScrollItemId(inst.itemId);
      if (!parsed) {
        return {
          ok: false,
          code: "scroll-not-found",
          error: "O item selecionado não é um pergaminho de magia válido.",
          status: 400,
        };
      }
      if (parsed.tradition !== "arcane") {
        return {
          ok: false,
          code: "scroll-divine",
          error: "Pergaminho divino não serve para Anyspell (exige pergaminho arcano ou grimório).",
          status: 400,
        };
      }
      if (inst.identified === false) {
        return {
          ok: false,
          code: "scroll-unidentified",
          error:
            "Pergaminho arcano não identificado precisa ser identificado antes de ler/preparar com Anyspell.",
          status: 400,
        };
      }
      const charges = typeof inst.charges === "number" ? inst.charges : 1;
      const quantity = typeof inst.quantity === "number" ? inst.quantity : 1;
      if (charges <= 0 || quantity <= 0) {
        return {
          ok: false,
          code: "scroll-depleted",
          error: "Este pergaminho arcano não possui cargas disponíveis.",
          status: 400,
        };
      }
      if (parsed.spellId !== targetSpell.id) {
        return {
          ok: false,
          code: "scroll-spell-mismatch",
          error: `O pergaminho selecionado contém "${parsed.spellId}", e não "${targetSpell.namePt}".`,
          status: 400,
        };
      }
      resolvedSourceLabel =
        inst.resolved?.namePt ??
        `Pergaminho de ${targetSpell.namePt} (arcano, NC ${parsed.casterLevel})`;
      resolvedSourceInstanceId = inst.instanceId;
      resolvedSourceItemId = inst.itemId;
    } else {
      const inspected = inspectCharacterArcaneWrittenSources(input.build);
      const match = inspected.sources.find(
        (s) => s.sourceKind === "scroll" && s.spellId === targetSpell.id,
      );
      if (!match) {
        if (inspected.unidentifiedArcaneScrollSpellIds.has(targetSpell.id)) {
          return {
            ok: false,
            code: "scroll-unidentified",
            error: `O pergaminho arcano de ${targetSpell.namePt} não está identificado.`,
            status: 400,
          };
        }
        if (inspected.divineScrollSpellIds.has(targetSpell.id)) {
          return {
            ok: false,
            code: "scroll-divine",
            error: `Você possui apenas pergaminho divino de ${targetSpell.namePt}; Anyspell exige fonte escrita arcana.`,
            status: 400,
          };
        }
        return {
          ok: false,
          code: "written-source-missing",
          error: `Nenhum pergaminho arcano identificado de ${targetSpell.namePt} encontrado no inventário (não basta existir no compêndio).`,
          status: 400,
        };
      }
      resolvedSourceLabel = match.sourceLabel;
      resolvedSourceInstanceId = match.sourceInstanceId;
      resolvedSourceItemId = match.sourceItemId;
    }
  } else {
    // sourceKind === "spellbook"
    const spellbook = input.build.grimoire?.spellbook ?? [];
    if (!spellbook.includes(targetSpell.id)) {
      return {
        ok: false,
        code: "spellbook-spell-missing",
        error: `${targetSpell.namePt} não está inscrita em nenhum grimório arcano acessível na ficha.`,
        status: 400,
      };
    }
    if (arcaneListId !== "wizard") {
      return {
        ok: false,
        code: "spell-not-on-arcane-list",
        error: `Grimório de Mago utiliza o círculo da lista de Mago (recebido: ${ARCANE_LIST_LABEL_PT[arcaneListId]}).`,
        status: 400,
      };
    }
    resolvedSourceLabel = `Grimório arcano inscrito (${targetSpell.namePt})`;
  }

  const executable = isAnyspellArcaneSpellExecutable(targetSpell.id, targetSpell.support);
  const expectedDc = 10 + arcaneCircle + abilityModifier(input.wisdomScore);

  const preparation: AnyspellPreparationMeta = {
    entryId: expectedEntryId,
    progressionId: prog.listId,
    anyspellSpellId: spec.id,
    domainSlotCircle: spec.domainSlotCircle,
    arcaneSpellId: targetSpell.id,
    arcaneSpellNamePt: targetSpell.namePt,
    arcaneListId,
    arcaneCircle,
    school: targetSpell.school,
    casterLevel: prog.casterLevel,
    spellAbility: "wis",
    hasSomaticComponent: Boolean(targetSpell.components.somatic),
    componentsLabelPt: formatSpellComponentsPt(targetSpell.components),
    ...(targetSpell.components.materialCostCp !== undefined
      ? { materialCostCp: targetSpell.components.materialCostCp }
      : {}),
    ...(targetSpell.components.materialTextPt
      ? { materialTextPt: targetSpell.components.materialTextPt }
      : {}),
    ...(targetSpell.components.xpCost ? { xpCost: true } : {}),
    sourceKind: input.sourceKind,
    sourceLabel: resolvedSourceLabel,
    ...(resolvedSourceInstanceId ? { sourceInstanceId: resolvedSourceInstanceId } : {}),
    ...(resolvedSourceItemId ? { sourceItemId: resolvedSourceItemId } : {}),
    ...(resolvedAuditNote ? { gmAuditNote: resolvedAuditNote } : {}),
    preparationMinutes: ANYSPELL_PREPARATION_MINUTES,
    preparedAt: input.nowIso,
    ...(input.restEpoch !== undefined ? { restEpoch: input.restEpoch } : {}),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    isArcane: true,
    dmmEligible: false,
    requiresManualAdjudication: !executable,
    castingTimePt: targetSpell.castingTimePt,
    rangeTextPt: targetSpell.rangeTextPt,
    durationTextPt: targetSpell.durationTextPt,
    saveTextPt: targetSpell.saveTextPt,
    srTextPt: targetSpell.srTextPt,
    summaryPt: targetSpell.summaryPt,
  };

  return {
    ok: true,
    preparation,
    domainMapKey,
    executable,
    expectedDc,
  };
}

/**
 * Substituição atômica de entradas de domínio `anyspell` / `anyspell-greater` pela magia arcana
 * preparada, preservando `entryId`, `domainRestricted: true`, slot de domínio original (3º/6º),
 * e nunca criando espaços adicionais nem duplicando entradas.
 */
export function applyAnyspellPreparationsToEntries(
  entries: CombatPreparedSpellEntry[],
  preparations?: Readonly<Record<string, AnyspellPreparationMeta>> | null,
  opts: { restEpoch?: number } = {},
): CombatPreparedSpellEntry[] {
  if (!preparations || Object.keys(preparations).length === 0) {
    return entries;
  }

  return entries.map((entry) => {
    if (!entry.domainRestricted) return entry;
    const prep = preparations[entry.entryId];
    if (!prep) return entry;
    if (
      opts.restEpoch !== undefined &&
      prep.restEpoch !== undefined &&
      prep.restEpoch !== opts.restEpoch
    ) {
      return entry;
    }
    const matchesOriginal =
      (entry.spellId === prep.anyspellSpellId || entry.viaAnyspell?.anyspellSpellId === prep.anyspellSpellId) &&
      entry.circle === prep.domainSlotCircle &&
      entry.progressionId === prep.progressionId;
    if (!matchesOriginal) return entry;

    // Recomputa executabilidade de forma defensiva para evitar adulteração de payload
    const executable =
      !prep.requiresManualAdjudication &&
      isAnyspellArcaneSpellExecutable(prep.arcaneSpellId);

    return {
      ...entry,
      spellId: prep.arcaneSpellId,
      circle: prep.domainSlotCircle,
      domainRestricted: true,
      executable,
      viaAnyspell: {
        ...prep,
        isArcane: true,
        dmmEligible: false,
        requiresManualAdjudication: !executable,
      },
    };
  });
}

/**
 * Formata o status canônico de um slot de domínio Anyspell após preparo para UI e logs.
 * Ex.: "Domínio 6º • Anyspell Maior → Velocidade (3º arcano) • disponível"
 */
export function formatAnyspellSlotStatusPt(
  prep: AnyspellPreparationMeta,
  spent: boolean,
): string {
  const anyspellLabel = ANYSPELL_RULE_SPECS[prep.anyspellSpellId].namePt;
  const statusLabel = spent ? "gasto" : "disponível";
  const manualTag = prep.requiresManualAdjudication ? " · Manual (GM)" : "";
  return `Domínio ${prep.domainSlotCircle}º • ${anyspellLabel} → ${prep.arcaneSpellNamePt} (${prep.arcaneCircle}º arcano${manualTag}) • ${statusLabel}`;
}

/** The selected arcane spell and its written source are private to the owner and GM. */
export function redactAnyspellPreparationFromBuild(build: CharacterBuild): CharacterBuild {
  const grimoire = build.grimoire;
  if (!grimoire?.anyspellPreparations) return build;
  const privateArcaneIds = new Set(Object.values(grimoire.anyspellPreparations).map((prep) => prep.arcaneSpellId));
  const independentlyKnown = new Set([
    ...(grimoire.spellbook ?? []), ...(grimoire.knownSpells ?? []),
    ...Object.values(grimoire.preparedSpells ?? {}).flat(), ...Object.values(grimoire.domainPreparedSpells ?? {}),
    ...build.spells,
  ]);
  const publicGrimoire = { ...grimoire };
  delete publicGrimoire.anyspellPreparations;
  if (grimoire.spellSnapshots) {
    publicGrimoire.spellSnapshots = Object.fromEntries(Object.entries(grimoire.spellSnapshots).filter(([id]) => !privateArcaneIds.has(id) || independentlyKnown.has(id)));
  }
  return { ...build, grimoire: publicGrimoire };
}
