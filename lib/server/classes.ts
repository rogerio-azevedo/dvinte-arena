import { z } from "zod";
import {
  RADIANT_BONUS_DOMAINS,
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import { CLASSES, isPrestigeClassId, listKnownGmRitualIds } from "@/lib/data/srd";
import {
  baseClassAlignmentError,
  type VerifiedPrestigeAlignmentException,
} from "@/lib/game/alignment";
import {
  checkPrestigeRequirements,
  classLevelOf,
  maxSelectableDomains,
  normalizedClasses,
  totalCharacterLevel,
} from "@/lib/game/multiclass";
import { xpForLevel } from "@/lib/rules/character";
import type { CharacterBuild } from "@/lib/rules/types";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export const ClassLevelCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add-level"),
    classId: z.string().min(1),
    advancesClassId: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal("remove-level"),
    classId: z.string().min(1),
  }),
  z.object({
    action: z.literal("set-ritual-approval"),
    ritualId: z.string().trim().min(1).max(60),
    approved: z.boolean(),
  }),
]);
export type ClassLevelCommand = z.infer<typeof ClassLevelCommandSchema>;

export interface ClassLevelCommandOptions {
  /** Somente true para o Mestre da campanha (nunca para ficha global ou jogador comum). */
  allowGmRitualApproval?: boolean;
  /** Somente exceções verificadas no servidor para a campanha/herói atual (nunca ficha global ou input do cliente). */
  approvedPrestigeAlignmentExceptions?: readonly VerifiedPrestigeAlignmentException[];
}

export type ClassLevelResult =
  | { ok: true; build: CharacterBuild }
  | { ok: false; error: string; status?: number };

/**
 * Aplica adição ou remoção de nível multiclasse / Classe de Prestígio com validação formal SRD 3.5.
 */
export function applyClassLevelCommand(
  current: CharacterBuild,
  command: ClassLevelCommand,
  options?: ClassLevelCommandOptions,
): ClassLevelResult {
  if (command.action === "set-ritual-approval") {
    if (!options?.allowGmRitualApproval) {
      return {
        ok: false,
        error: "Apenas o Mestre da campanha pode conceder ou revogar aprovações narrativas/rituais.",
        status: 403,
      };
    }
    const knownRituals = listKnownGmRitualIds();
    if (!knownRituals.includes(command.ritualId)) {
      return {
        ok: false,
        error: `Aprovação narrativa/ritual desconhecida: ${command.ritualId}`,
        status: 400,
      };
    }
    const prev = current.gmApprovedRituals ?? [];
    if (command.approved) {
      const nextRituals = prev.includes(command.ritualId) ? prev : [...prev, command.ritualId];
      return {
        ok: true,
        build: {
          ...current,
          gmApprovedRituals: nextRituals,
        },
      };
    }
    const nextRituals = prev.filter((id) => id !== command.ritualId);
    const candidate: CharacterBuild = {
      ...current,
      gmApprovedRituals: nextRituals.length > 0 ? nextRituals : undefined,
    };
    if (
      command.ritualId === SPELL_DOMAIN_GM_APPROVAL_ID &&
      candidate.domains?.some((dom) => (SPELL_COMPENDIUM_GM_DOMAINS as readonly string[]).includes(dom))
    ) {
      return {
        ok: false,
        error:
          "Remova o Domínio do Feitiço (Spell) da ficha antes de revogar esta aprovação do Mestre.",
        status: 400,
      };
    }
    const stackForCheck = normalizedClasses(candidate);
    for (let i = 0; i < stackForCheck.length; i += 1) {
      const entry = stackForCheck[i]!;
      if (!isPrestigeClassId(entry.classId)) continue;
      const prior = stackForCheck.slice(0, i);
      const priorLevel = prior.reduce((sum, item) => sum + item.level, 0);
      const withoutThisPrestige: CharacterBuild = {
        ...candidate,
        classId: prior[0]?.classId ?? candidate.classId,
        level: priorLevel,
        classes: prior,
      };
      const recheck = checkPrestigeRequirements(withoutThisPrestige, entry.classId, {
        approvedPrestigeAlignmentExceptions: options?.approvedPrestigeAlignmentExceptions,
      });
      if (!recheck.eligible) {
        return {
          ok: false,
          error: `Remova os níveis de ${entry.classId} antes de revogar esta aprovação narrativa (${recheck.missing[0]}).`,
          status: 400,
        };
      }
    }
    return { ok: true, build: candidate };
  }

  const stack = normalizedClasses(current).map((entry) => ({ ...entry }));
  const currentTotal = totalCharacterLevel(current);

  if (command.action === "add-level") {
    if (currentTotal >= 20) {
      return { ok: false, error: "O nível total do personagem já atingiu o limite de 20.", status: 400 };
    }

    const isPrestige = isPrestigeClassId(command.classId);
    if (!isPrestige && !CLASSES.some((c) => c.id === command.classId)) {
      return { ok: false, error: `Classe desconhecida: ${command.classId}`, status: 400 };
    }

    if (isPrestige) {
      const check = checkPrestigeRequirements(current, command.classId, {
        approvedPrestigeAlignmentExceptions: options?.approvedPrestigeAlignmentExceptions,
      });
      if (!check.eligible) {
        return {
          ok: false,
          error: `Pré-requisitos pendentes: ${check.missing.join("; ")}.`,
          status: 400,
        };
      }
    } else {
      const alignErr = baseClassAlignmentError(command.classId, current.alignment);
      if (alignErr) return { ok: false, error: alignErr, status: 400 };
    }

    const existing = stack.find((entry) => entry.classId === command.classId);
    if (existing) {
      existing.level += 1;
      if (command.advancesClassId) existing.advancesClassId = command.advancesClassId;
    } else {
      stack.push({
        classId: command.classId,
        level: 1,
        ...(command.advancesClassId ? { advancesClassId: command.advancesClassId } : {}),
      });
    }

    const nextTotal = currentTotal + 1;
    const minXp = xpForLevel(nextTotal);
    return {
      ok: true,
      build: {
        ...current,
        classId: stack[0]!.classId,
        level: nextTotal,
        classes: stack,
        xp: Math.max(current.xp, minXp),
      },
    };
  }

  // --- REMOVER NÍVEL ---
  if (currentTotal <= 1) {
    return { ok: false, error: "O personagem precisa ter ao menos 1 nível.", status: 400 };
  }
  const idx = stack.findIndex((entry) => entry.classId === command.classId);
  if (idx < 0) {
    return { ok: false, error: "O personagem não possui níveis nesta classe.", status: 400 };
  }
  if (idx === 0 && stack[0]!.level <= 1 && isPrestigeClassId(stack[1]?.classId ?? "")) {
    return {
      ok: false,
      error: "Não é possível remover a última classe base enquanto há uma Classe de Prestígio ativa.",
      status: 400,
    };
  }

  const nextStack = stack
    .map((entry, i) => (i === idx ? { ...entry, level: entry.level - 1 } : entry))
    .filter((entry) => entry.level > 0);
  const nextTotal = currentTotal - 1;
  const candidate: CharacterBuild = {
    ...current,
    classId: nextStack[0]!.classId,
    level: nextTotal,
    classes: nextStack,
  };

  // Garante que nenhuma Classe de Prestígio restante fique sem seus pré-requisitos de entrada
  for (let i = 0; i < nextStack.length; i += 1) {
    const entry = nextStack[i]!;
    if (!isPrestigeClassId(entry.classId)) continue;
    const prior = nextStack.slice(0, i);
    const priorLevel = prior.reduce((sum, item) => sum + item.level, 0);
    const withoutThisPrestige: CharacterBuild = {
      ...candidate,
      classId: prior[0]?.classId ?? candidate.classId,
      level: priorLevel,
      classes: prior,
    };
    const recheck = checkPrestigeRequirements(withoutThisPrestige, entry.classId, {
      approvedPrestigeAlignmentExceptions: options?.approvedPrestigeAlignmentExceptions,
    });
    if (!recheck.eligible) {
      return {
        ok: false,
        error: `Remover este nível quebraria pré-requisitos de ${entry.classId}: ${recheck.missing[0]}.`,
        status: 400,
      };
    }
  }

  if (candidate.domains && candidate.domains.length > 0) {
    const maxDomains = maxSelectableDomains(candidate);
    const hasRadiantBonus = classLevelOf(candidate, "radiant-servant-of-pelor") >= 5;
    const hasRadiantOnlyDomain = candidate.domains.some((dom) =>
      (RADIANT_BONUS_DOMAINS as readonly string[]).includes(dom),
    );
    if (candidate.domains.length > maxDomains || (!hasRadiantBonus && hasRadiantOnlyDomain)) {
      return {
        ok: false,
        error:
          "Ajuste ou remova o domínio bônus antes de remover este nível (limite de domínios reduzido).",
        status: 400,
      };
    }
  }

  return { ok: true, build: candidate };
}

export async function executeCharacterClassCommand(
  userId: string,
  characterId: string,
  command: ClassLevelCommand,
): Promise<OwnedBuildResult> {
  return updateOwnedBuild(userId, characterId, (current) =>
    applyClassLevelCommand(current, command),
  );
}
