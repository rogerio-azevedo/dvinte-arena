import { z } from "zod";
import {
  CLERIC_CORE_DOMAINS,
  RADIANT_BONUS_DOMAINS,
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import type { SpellEntry } from "@/lib/data/compendium/schema";
import { summarizeBuild } from "@/lib/game/build-character";
import {
  clericDomainDeityError,
  domainAlignmentError,
  isPrestigeClassId,
} from "@/lib/data/srd";
import {
  checkPrestigeRequirements,
  classLevelOf,
  effectiveCasterProgressions,
  effectiveDomains,
  maxSelectableDomains,
  normalizedClasses,
  type ActiveCasterProgression,
} from "@/lib/game/multiclass";
import { abilityModifier } from "@/lib/rules/character";
import { isAnyspellSpellId } from "@/lib/rules/anyspell";
import type {
  CharacterBuild,
  CharacterGrimoire,
  GrimoireSpellSnapshot,
} from "@/lib/rules/types";
import { clearAnyspellOnBuild, prepareAnyspellOnBuild } from "./anyspell";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export const CLERIC_DOMAINS = CLERIC_CORE_DOMAINS;
export { RADIANT_BONUS_DOMAINS };

export const VARIANT_DOMAIN_SPELLS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "domain:inquisition": {
    "detect-chaos": 1,
    "zone-of-truth": 2,
    "detect-thoughts": 3,
    "discern-lies": 4,
    "true-seeing": 5,
    "geas-quest": 6,
    dictum: 7,
    "shield-of-law": 8,
    imprisonment: 9,
  },
  "domain:glory": {
    "disrupt-undead": 1,
    "bless-weapon": 2,
    "searing-light": 3,
    "holy-smite": 4,
    "holy-sword": 5,
    sunbeam: 7,
    gate: 9,
  },
  "domain:purification": {
    recitation: 3,
    "righteous-wrath-of-the-faithful": 7,
    sunburst: 8,
  },
  "domain:spell": {
    "mage-armor": 1,
    silence: 2,
    anyspell: 3,
    "mnemonic-enhancer": 4,
    "break-enchantment": 5,
    "anyspell-greater": 6,
    "limited-wish": 7,
    "antimagic-field": 8,
    "mages-disjunction": 9,
  },
};

const VALID_DOMAINS = new Set<string>(CLERIC_DOMAINS);
const VALID_RADIANT_BONUS_DOMAINS = new Set<string>(RADIANT_BONUS_DOMAINS);
const VALID_GM_SPELL_DOMAINS = new Set<string>(SPELL_COMPENDIUM_GM_DOMAINS);

const BONUS_SPELLS = [
  [],
  [1],
  [1, 1],
  [1, 1, 1],
  [1, 1, 1, 1],
  [2, 1, 1, 1, 1],
  [2, 2, 1, 1, 1, 1],
  [2, 2, 2, 1, 1, 1, 1],
  [2, 2, 2, 2, 1, 1, 1, 1],
  [3, 2, 2, 2, 2, 1, 1, 1, 1],
  [3, 3, 2, 2, 2, 2, 1, 1, 1],
  [3, 3, 3, 2, 2, 2, 2, 1, 1],
  [3, 3, 3, 3, 2, 2, 2, 2, 1],
  [4, 3, 3, 3, 3, 2, 2, 2, 2],
  [4, 4, 3, 3, 3, 3, 2, 2, 2],
];

export const GrimoireCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("learn"),
    spellId: z.string().min(1),
    listId: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal("forget"),
    spellId: z.string().min(1),
  }),
  z.object({
    action: z.literal("prepare"),
    spellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9).optional(),
    listId: z.string().min(1).optional(),
    domainSlot: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("unprepare"),
    spellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9),
    domainSlot: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("set-domains"),
    domains: z.array(z.string().min(1)).max(5),
  }),
  z.object({
    action: z.literal("rest"),
    clearPrepared: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("prepare-anyspell"),
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    spellId: z.string().min(1),
    entryId: z.string().min(1).optional(),
    progressionId: z.string().min(1).optional(),
    arcaneListId: z.string().min(1).optional(),
    sourceKind: z.enum(["scroll", "spellbook", "gm-granted"]),
    sourceInstanceId: z.string().min(1).optional(),
    gmAuditNote: z.string().trim().max(240).optional(),
    idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  }),
  z.object({
    action: z.literal("clear-anyspell"),
    domainSlotCircle: z.union([z.literal(3), z.literal(6)]),
    entryId: z.string().min(1).optional(),
    progressionId: z.string().min(1).optional(),
  }),
]);
export type GrimoireCommand = z.infer<typeof GrimoireCommandSchema>;

export interface ApplyGrimoireOptions {
  /** Somente true quando o Mestre autoriza fonte escrita externa em campanha. */
  allowGmGrantedSource?: boolean;
  /** True quando o personagem está em combate ativo (bloqueia preparo Anyspell de 15 min). */
  inCombat?: boolean;
  /** Entradas já gastas no dia atual (ex.: HeroVitals.spentPreparedEntryIds). */
  spentPreparedEntryIds?: readonly string[];
  /** Timestamp ISO determinístico opcional para testes. */
  nowIso?: string;
}

export type GrimoireResult =
  | { ok: true; build: CharacterBuild }
  | { ok: false; error: string; status?: number };

function snapshotSpell(spell: SpellEntry, circle: number): GrimoireSpellSnapshot {
  return {
    id: spell.id,
    namePt: spell.namePt,
    nameEn: spell.nameEn,
    school: spell.school,
    circle,
    support: spell.support,
    summaryPt: spell.summaryPt,
    castingTimePt: spell.castingTimePt,
    rangeTextPt: spell.range.textPt,
    saveTextPt: spell.savingThrow.textPt,
    srTextPt: spell.spellResistance.textPt,
  };
}

function slotsForProgression(
  progression: ActiveCasterProgression,
  abilityScore: number,
  hasClericDomains: boolean,
): number[] {
  const slots = [...progression.baseSlotsPerDay];
  const mod = abilityModifier(abilityScore);
  for (let circle = 1; circle < slots.length; circle += 1) {
    if (abilityScore < 10 + circle) {
      slots[circle] = 0;
      continue;
    }
    const bonus = BONUS_SPELLS[Math.min(Math.max(mod, 0), BONUS_SPELLS.length - 1)]?.[circle - 1] ?? 0;
    const domainBonus = progression.listId === "cleric" && hasClericDomains ? 1 : 0;
    slots[circle] = (slots[circle] ?? 0) + bonus + domainBonus;
  }
  return slots;
}

/**
 * Calcula espaços diários totais por círculo para uma lista ativa do personagem
 * (suporta monoclasse, multiclasse, Teurgo Místico, Cavaleiro Arcano, Assassino, Algoz e Domínios).
 */
export function dailyGrimoireSlots(build: CharacterBuild, listId?: string): number[] {
  const progressions = effectiveCasterProgressions(build);
  const prog = listId
    ? progressions.find((p) => p.listId === listId)
    : progressions.find((p) => p.listId === build.classId) ?? progressions[0];
  if (!prog) return [];
  const summary = summarizeBuild(build);
  const score = summary.scores[prog.spellAbility];
  return slotsForProgression(prog, score, effectiveDomains(build).length > 0);
}

function resolveSpellForProgression(
  spell: SpellEntry,
  prog: ActiveCasterProgression,
  build: CharacterBuild,
  opts: { preferDomain?: boolean } = {},
): { circle: number; viaDomain: boolean } | null {
  const findDomainHit = (): { circle: number; viaDomain: boolean } | null => {
    const domains = effectiveDomains(build);
    const canUseDomainSpells =
      prog.listId === "cleric" ||
      (prog.caster === "divine" && classLevelOf(build, "contemplative") >= 1);
    if (!canUseDomainSpells || domains.length === 0) return null;
    for (const dom of domains) {
      if (spell.levelsByList[dom] !== undefined) {
        return { circle: spell.levelsByList[dom]!, viaDomain: true };
      }
      const variantCircle = VARIANT_DOMAIN_SPELLS[dom]?.[spell.id];
      if (variantCircle !== undefined) {
        return { circle: variantCircle, viaDomain: true };
      }
    }
    return null;
  };
  if (opts.preferDomain) {
    const domainHit = findDomainHit();
    if (domainHit) return domainHit;
  }
  if (spell.levelsByList[prog.listId] !== undefined) {
    return { circle: spell.levelsByList[prog.listId]!, viaDomain: false };
  }
  return findDomainHit();
}

function pickProgression(
  build: CharacterBuild,
  spell: SpellEntry | null,
  requestedListId?: string,
  requiredCasting?: "prepared" | "spontaneous",
): ActiveCasterProgression | null {
  const progressions = effectiveCasterProgressions(build);
  if (requestedListId) {
    return progressions.find((p) => p.listId === requestedListId) ?? null;
  }
  if (spell) {
    for (const prog of progressions) {
      if (requiredCasting && prog.casting !== requiredCasting) continue;
      if (resolveSpellForProgression(spell, prog, build)) return prog;
    }
  }
  return progressions.find((p) => p.listId === build.classId) ?? progressions[0] ?? null;
}

/**
 * Executa operações do Grimório SRD 3.5 (0º–9º círculo, 608 magias + listas de Assassino/Algoz + domínios)
 * com validação formal de multiclasse e progressão de Classes de Prestígio no servidor.
 */
export function applyGrimoireCommand(
  current: CharacterBuild,
  command: GrimoireCommand,
  options: ApplyGrimoireOptions = {},
): GrimoireResult {
  if (command.action === "set-domains") {
    const maxDomains = maxSelectableDomains(current);
    if (maxDomains <= 0) {
      return {
        ok: false,
        error: "Apenas Clérigos ou Contemplativos escolhem domínios divinos.",
        status: 400,
      };
    }
    const unique = [...new Set(command.domains)];
    if (unique.length > maxDomains) {
      return {
        ok: false,
        error: `Você pode escolher no máximo ${maxDomains} domínios divinos.`,
        status: 400,
      };
    }
    const hasRadiantBonus = classLevelOf(current, "radiant-servant-of-pelor") >= 5;
    const hasGmSpellDomain = Boolean(
      current.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID),
    );
    for (const dom of unique) {
      const allowed =
        VALID_DOMAINS.has(dom) ||
        (hasRadiantBonus && VALID_RADIANT_BONUS_DOMAINS.has(dom)) ||
        (hasGmSpellDomain && VALID_GM_SPELL_DOMAINS.has(dom));
      if (!allowed) {
        if (VALID_GM_SPELL_DOMAINS.has(dom)) {
          return {
            ok: false,
            error:
              "Domínio do Feitiço (Spell) requer aprovação do Mestre na campanha (spell-domain-gm-approval).",
            status: 400,
          };
        }
        return { ok: false, error: `Domínio inválido: ${dom}`, status: 400 };
      }
      const domAlignErr = domainAlignmentError(dom, current.alignment);
      if (domAlignErr) {
        return { ok: false, error: domAlignErr, status: 400 };
      }
      const domDeityErr = clericDomainDeityError(
        dom,
        current.deityId,
        hasRadiantBonus,
        hasGmSpellDomain,
      );
      if (domDeityErr) {
        return { ok: false, error: domDeityErr, status: 400 };
      }
    }
    const candidate: CharacterBuild = { ...current, domains: unique };
    // Se Domínio do Feitiço foi removido, limpa Anyspell/Anyspell Maior e preparos arcanos órfãos
    if (!unique.includes("domain:spell") && candidate.grimoire) {
      const nextDom = candidate.grimoire.domainPreparedSpells
        ? { ...candidate.grimoire.domainPreparedSpells }
        : undefined;
      let cleaned = false;
      if (nextDom) {
        for (const [k, v] of Object.entries(nextDom)) {
          if (isAnyspellSpellId(v)) {
            delete nextDom[k];
            cleaned = true;
          }
        }
      }
      if (cleaned || candidate.grimoire.anyspellPreparations) {
        const nextGrimoire: CharacterGrimoire = {
          ...candidate.grimoire,
          ...(nextDom ? { domainPreparedSpells: nextDom } : {}),
          revision: (candidate.grimoire.revision ?? 0) + 1,
        };
        delete nextGrimoire.anyspellPreparations;
        candidate.grimoire = nextGrimoire;
      }
    }
    for (const entry of normalizedClasses(candidate)) {
      if (!isPrestigeClassId(entry.classId)) continue;
      const withoutThisPrestige: CharacterBuild = {
        ...candidate,
        classes: normalizedClasses(candidate).filter((e) => e.classId !== entry.classId),
      };
      const recheck = checkPrestigeRequirements(withoutThisPrestige, entry.classId);
      if (!recheck.eligible) {
        return {
          ok: false,
          error: `Alterar domínios quebraria pré-requisitos de ${entry.classId}: ${recheck.missing[0]}.`,
          status: 400,
        };
      }
    }
    return { ok: true, build: candidate };
  }

  const progressions = effectiveCasterProgressions(current);
  if (progressions.length === 0) {
    return { ok: false, error: "Este personagem não possui classes conjuradoras.", status: 400 };
  }

  if (command.action === "prepare-anyspell") {
    const res = prepareAnyspellOnBuild(current, command, {
      allowGmGrantedSource: options.allowGmGrantedSource,
      inCombat: options.inCombat,
      spentPreparedEntryIds: options.spentPreparedEntryIds,
      nowIso: options.nowIso,
    });
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    return { ok: true, build: res.build };
  }

  if (command.action === "clear-anyspell") {
    const res = clearAnyspellOnBuild(current, command);
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    return { ok: true, build: res.build };
  }

  const grimoire: CharacterGrimoire = {
    spellbook: [...(current.grimoire?.spellbook ?? [])],
    knownSpells: [...(current.grimoire?.knownSpells ?? [])],
    preparedSpells: Object.fromEntries(
      Object.entries(current.grimoire?.preparedSpells ?? {}).map(([k, v]) => [k, [...v]]),
    ),
    ...(current.grimoire?.domainPreparedSpells
      ? { domainPreparedSpells: { ...current.grimoire.domainPreparedSpells } }
      : {}),
    ...(current.grimoire?.anyspellPreparations
      ? { anyspellPreparations: structuredClone(current.grimoire.anyspellPreparations) }
      : {}),
    spellSnapshots: { ...(current.grimoire?.spellSnapshots ?? {}) },
    revision: (current.grimoire?.revision ?? 0) + 1,
  };

  if (command.action === "rest") {
    // Descanso longo sempre expira preparos arcanos diários de Anyspell, devolvendo o slot ao preparo normal
    delete grimoire.anyspellPreparations;
    if (command.clearPrepared) {
      grimoire.preparedSpells = {};
      if (grimoire.domainPreparedSpells) grimoire.domainPreparedSpells = {};
    }
    return { ok: true, build: { ...current, grimoire } };
  }

  const spellEntry = findCompendiumEntry(command.spellId, "spell") as SpellEntry | null;
  if (!spellEntry) {
    return { ok: false, error: `Magia desconhecida no compêndio: ${command.spellId}`, status: 400 };
  }

  const isSanctified = spellEntry.tags.includes("sanctified");
  if ((command.action === "learn" || command.action === "prepare") && isSanctified) {
    if (!current.alignment.endsWith("B")) {
      return {
        ok: false,
        error: `${spellEntry.namePt} é uma magia Santificada e exige personagem de tendência Bondosa (LB, NB ou CB).`,
        status: 400,
      };
    }
  }

  const summary = summarizeBuild(current);

  if (command.action === "learn") {
    const prog = pickProgression(current, spellEntry, command.listId);
    if (!prog) {
      return { ok: false, error: "Nenhuma lista conjuradora compatível encontrada.", status: 400 };
    }
    const circleHit = resolveSpellForProgression(spellEntry, prog, current);
    if (!circleHit) {
      return {
        ok: false,
        error: `${spellEntry.namePt} não pertence à lista de magias de ${prog.labelPt}.`,
        status: 400,
      };
    }
    const { circle } = circleHit;
    const score = summary.scores[prog.spellAbility];

    if (prog.casting === "spontaneous") {
      const cap = prog.spellsKnown?.[circle] ?? 0;
      if (cap <= 0) {
        return {
          ok: false,
          error: `Seu nível efetivo (${prog.effectiveTableLevel}º) como ${prog.labelPt} ainda não libera magias conhecidas de ${circle}º círculo.`,
          status: 400,
        };
      }
      if (score < 10 + circle) {
        return {
          ok: false,
          error: `Atributo de conjuração insuficiente (requer ${10 + circle} para o ${circle}º círculo).`,
          status: 400,
        };
      }
      if (grimoire.knownSpells!.includes(spellEntry.id)) {
        return { ok: false, error: `${spellEntry.namePt} já está nas suas magias conhecidas.`, status: 400 };
      }

      let knownAtCircle = 0;
      for (const id of grimoire.knownSpells!) {
        const existing = findCompendiumEntry(id, "spell") as SpellEntry | null;
        const existingCircle = existing
          ? resolveSpellForProgression(existing, prog, current)?.circle
          : undefined;
        if (existingCircle === circle) knownAtCircle += 1;
      }
      if (knownAtCircle >= cap) {
        return {
          ok: false,
          error: `Limite de magias conhecidas de ${circle}º círculo atingido (${knownAtCircle}/${cap}).`,
          status: 400,
        };
      }

      grimoire.knownSpells!.push(spellEntry.id);
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, circle);
      return { ok: true, build: { ...current, grimoire } };
    }

    if (prog.listId === "wizard") {
      if (grimoire.spellbook!.includes(spellEntry.id)) {
        return { ok: false, error: `${spellEntry.namePt} já está inscrita no grimório.`, status: 400 };
      }
      grimoire.spellbook!.push(spellEntry.id);
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, circle);
      return { ok: true, build: { ...current, grimoire } };
    }

    return {
      ok: false,
      error: `${prog.labelPt} tem acesso direto à lista divina completa; use Preparar em vez de Aprender.`,
      status: 400,
    };
  }

  if (command.action === "forget") {
    if (grimoire.knownSpells!.includes(spellEntry.id)) {
      grimoire.knownSpells = grimoire.knownSpells!.filter((id) => id !== spellEntry.id);
      return { ok: true, build: { ...current, grimoire } };
    }
    if (grimoire.spellbook!.includes(spellEntry.id)) {
      grimoire.spellbook = grimoire.spellbook!.filter((id) => id !== spellEntry.id);
      for (const key of Object.keys(grimoire.preparedSpells!)) {
        grimoire.preparedSpells![key] = grimoire.preparedSpells![key]!.filter(
          (id) => id !== spellEntry.id,
        );
      }
      return { ok: true, build: { ...current, grimoire } };
    }
    return { ok: false, error: "Magia não está registrada no grimório.", status: 400 };
  }

  if (command.action === "prepare") {
    const prog = pickProgression(current, spellEntry, command.listId, "prepared");
    if (!prog || prog.casting !== "prepared") {
      return {
        ok: false,
        error: "Este personagem não possui lista de conjuração preparada compatível.",
        status: 400,
      };
    }
    if (prog.casterLevel <= 0) {
      return {
        ok: false,
        error: `${prog.labelPt} só desbloqueia conjuração a partir do 4º nível.`,
        status: 400,
      };
    }
    const circleHit = resolveSpellForProgression(spellEntry, prog, current, {
      preferDomain: Boolean(command.domainSlot),
    });
    if (!circleHit) {
      return {
        ok: false,
        error: `${spellEntry.namePt} não pertence à lista de ${prog.labelPt}${effectiveDomains(current).length > 0 ? " nem aos seus domínios" : ""}.`,
        status: 400,
      };
    }

    const spellCircle = circleHit.circle;
    const targetCircle = command.slotCircle ?? spellCircle;
    if (targetCircle < spellCircle) {
      return {
        ok: false,
        error: `${spellEntry.namePt} (${spellCircle}º círculo) não pode ser preparada em espaço de ${targetCircle}º círculo.`,
        status: 400,
      };
    }
    const score = summary.scores[prog.spellAbility];
    if (score < 10 + targetCircle) {
      return {
        ok: false,
        error: `Atributo de conjuração insuficiente (requer ${10 + targetCircle} para preparar no ${targetCircle}º círculo).`,
        status: 400,
      };
    }
    if (
      prog.listId === "wizard" &&
      spellCircle > 0 &&
      !grimoire.spellbook!.includes(spellEntry.id) &&
      !current.spells.includes(spellEntry.id)
    ) {
      return {
        ok: false,
        error: `Inscreva ${spellEntry.namePt} no grimório do Mago antes de prepará-la.`,
        status: 400,
      };
    }

    const hasClericDomains = effectiveDomains(current).length > 0;
    const slots = slotsForProgression(prog, score, hasClericDomains);
    const maxSlots = slots[targetCircle] ?? 0;
    if (maxSlots <= 0) {
      return {
        ok: false,
        error: `Você não possui espaços diários disponíveis no ${targetCircle}º círculo.`,
        status: 400,
      };
    }

    const key = progressions.length > 1 ? `${prog.listId}:${targetCircle}` : String(targetCircle);
    const useDomainSlot =
      Boolean(command.domainSlot) || (prog.listId === "cleric" && circleHit.viaDomain);

    if (useDomainSlot) {
      if (prog.listId !== "cleric" || !hasClericDomains || targetCircle < 1) {
        return {
          ok: false,
          error: "Espaços de domínio só estão disponíveis para Clérigos a partir do 1º círculo.",
          status: 400,
        };
      }
      if (!circleHit.viaDomain) {
        // Permite preparar magia que também está na lista de um dos domínios ativos
        const inAnyDomain = effectiveDomains(current).some(
          (dom) =>
            spellEntry.levelsByList[dom] !== undefined ||
            VARIANT_DOMAIN_SPELLS[dom]?.[spellEntry.id] !== undefined,
        );
        if (!inAnyDomain) {
          return {
            ok: false,
            error: `${spellEntry.namePt} não pertence aos seus domínios divinos.`,
            status: 400,
          };
        }
      }
      grimoire.domainPreparedSpells = { ...(grimoire.domainPreparedSpells ?? {}) };
      if (grimoire.domainPreparedSpells[key]) {
        return {
          ok: false,
          error: `O espaço de domínio do ${targetCircle}º círculo já está preenchido.`,
          status: 400,
        };
      }
      grimoire.domainPreparedSpells[key] = spellEntry.id;
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, spellCircle);
      return { ok: true, build: { ...current, grimoire } };
    }

    const normalMax =
      prog.listId === "cleric" && hasClericDomains && targetCircle >= 1
        ? Math.max(0, maxSlots - (grimoire.domainPreparedSpells?.[key] ? 1 : 0))
        : maxSlots;
    const currentPrepared = grimoire.preparedSpells![key] ?? [];
    if (currentPrepared.length >= normalMax) {
      return {
        ok: false,
        error: `Todos os espaços do ${targetCircle}º círculo (${prog.labelPt}) já estão preenchidos (${currentPrepared.length}/${normalMax}).`,
        status: 400,
      };
    }

    grimoire.preparedSpells![key] = [...currentPrepared, spellEntry.id];
    grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, spellCircle);
    return { ok: true, build: { ...current, grimoire } };
  }

  if (command.action === "unprepare") {
    if (command.domainSlot && grimoire.domainPreparedSpells) {
      const domainKey = Object.keys(grimoire.domainPreparedSpells).find(
        (k) =>
          (k === String(command.slotCircle) || k.endsWith(`:${command.slotCircle}`)) &&
          grimoire.domainPreparedSpells![k] === spellEntry.id,
      );
      if (domainKey) {
        delete grimoire.domainPreparedSpells[domainKey];
        if (isAnyspellSpellId(spellEntry.id) && grimoire.anyspellPreparations) {
          for (const [eId, prep] of Object.entries(grimoire.anyspellPreparations)) {
            if (prep.anyspellSpellId === spellEntry.id && prep.domainSlotCircle === command.slotCircle) {
              delete grimoire.anyspellPreparations[eId];
            }
          }
          if (Object.keys(grimoire.anyspellPreparations).length === 0) {
            delete grimoire.anyspellPreparations;
          }
        }
        return { ok: true, build: { ...current, grimoire } };
      }
    }
    const candidateKeys = Object.keys(grimoire.preparedSpells!).filter(
      (k) => k === String(command.slotCircle) || k.endsWith(`:${command.slotCircle}`),
    );
    const hitKey = candidateKeys.find((k) => grimoire.preparedSpells![k]!.includes(spellEntry.id));
    if (!hitKey) {
      if (grimoire.domainPreparedSpells) {
        const domainKey = Object.keys(grimoire.domainPreparedSpells).find(
          (k) =>
            (k === String(command.slotCircle) || k.endsWith(`:${command.slotCircle}`)) &&
            grimoire.domainPreparedSpells![k] === spellEntry.id,
        );
        if (domainKey) {
          delete grimoire.domainPreparedSpells[domainKey];
          if (isAnyspellSpellId(spellEntry.id) && grimoire.anyspellPreparations) {
            for (const [eId, prep] of Object.entries(grimoire.anyspellPreparations)) {
              if (prep.anyspellSpellId === spellEntry.id && prep.domainSlotCircle === command.slotCircle) {
                delete grimoire.anyspellPreparations[eId];
              }
            }
            if (Object.keys(grimoire.anyspellPreparations).length === 0) {
              delete grimoire.anyspellPreparations;
            }
          }
          return { ok: true, build: { ...current, grimoire } };
        }
      }
      return { ok: false, error: "Magia não está preparada neste círculo.", status: 400 };
    }
    const list = grimoire.preparedSpells![hitKey]!;
    const idx = list.indexOf(spellEntry.id);
    grimoire.preparedSpells![hitKey] = [...list.slice(0, idx), ...list.slice(idx + 1)];
    return { ok: true, build: { ...current, grimoire } };
  }

  return { ok: false, error: "Ação de grimório desconhecida.", status: 400 };
}

export async function executeCharacterGrimoireCommand(
  userId: string,
  characterId: string,
  command: GrimoireCommand,
): Promise<OwnedBuildResult> {
  return updateOwnedBuild(userId, characterId, (current) =>
    applyGrimoireCommand(current, command),
  );
}
