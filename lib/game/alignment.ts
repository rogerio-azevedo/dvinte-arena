import {
  clericDeityAlignmentError,
  domainAlignmentError,
  getDeity,
  getPrestigeClass,
  isPrestigeClassId,
} from "@/lib/data/srd";
import { ALIGNMENTS } from "@/lib/game/labels";
import { classLevelOf, normalizedClasses } from "@/lib/game/multiclass";
import type { Alignment, CharacterBuild } from "@/lib/rules/types";

const VALID_ALIGNMENTS = new Set<Alignment>(["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"]);

export function isAlignment(value: unknown): value is Alignment {
  return typeof value === "string" && VALID_ALIGNMENTS.has(value as Alignment);
}

export function baseClassAlignmentError(classId: string, alignment: Alignment): string | null {
  if (classId === "paladin" && alignment !== "LB") return "Paladino precisa ser Leal e Bom.";
  if (classId === "barbarian" && alignment.startsWith("L")) return "Bárbaro não pode ser Leal.";
  if (classId === "bard" && alignment.startsWith("L")) return "Bardo não pode ser Leal.";
  if (classId === "monk" && !alignment.startsWith("L")) return "Monge precisa ser Leal.";
  if (classId === "druid" && !alignment.includes("N")) {
    return "Druida precisa ter componente Neutro na tendência.";
  }
  if (classId === "warlock" && !alignment.startsWith("C") && !alignment.endsWith("M")) {
    return "Bruxo precisa ter tendência Caótica ou Maligna.";
  }
  return null;
}

export function allowedAlignmentsForClass(classId: string) {
  return ALIGNMENTS.filter((item) => baseClassAlignmentError(classId, item.id) === null);
}

export function allowedAlignmentsForClassAndDeity(classId: string, deityId?: string) {
  const base = allowedAlignmentsForClass(classId);
  if (classId !== "cleric") return base;
  const deity = getDeity(deityId);
  if (!deity) return base;
  return base.filter((item) => clericDeityAlignmentError(deity, item.id) === null);
}

function prestigeAlignmentError(prestigeId: string, alignment: Alignment): string | null {
  const def = getPrestigeClass(prestigeId);
  const req = def?.requirements.alignment;
  if (!def || !req) return null;
  if (req === "lawful" && !alignment.startsWith("L")) {
    return `${def.name} exige tendência Leal.`;
  }
  if (req === "non-lawful" && alignment.startsWith("L")) {
    return `${def.name} exige tendência não-Leal.`;
  }
  if (req === "evil" && !alignment.endsWith("M")) {
    return `${def.name} exige tendência Maligna.`;
  }
  if (req === "lawful-good-or-neutral" && alignment !== "LB" && alignment !== "LN") {
    return `${def.name} exige tendência Leal e Bom ou Leal e Neutro.`;
  }
  if (req === "neutral-good" && alignment !== "NB") {
    return `${def.name} exige tendência Neutro e Bom.`;
  }
  if (req === "chaotic-or-evil" && !alignment.startsWith("C") && !alignment.endsWith("M")) {
    return `${def.name} exige tendência Caótica ou Maligna.`;
  }
  return null;
}

export function alignmentRestrictionForBuild(
  build: Pick<CharacterBuild, "classId" | "level" | "classes" | "deityId" | "domains">,
  alignment: Alignment,
): string | null {
  for (const entry of normalizedClasses(build)) {
    const err = isPrestigeClassId(entry.classId)
      ? prestigeAlignmentError(entry.classId, alignment)
      : baseClassAlignmentError(entry.classId, alignment);
    if (err) return err;
  }
  if (classLevelOf(build, "cleric") > 0) {
    const deity = getDeity(build.deityId);
    if (deity) {
      const deityErr = clericDeityAlignmentError(deity, alignment);
      if (deityErr) return deityErr;
    }
    for (const dom of build.domains ?? []) {
      const domErr = domainAlignmentError(dom, alignment);
      if (domErr) return domErr;
    }
  }
  return null;
}

export function replaceAlignment(
  build: CharacterBuild,
  alignment: unknown,
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  if (!isAlignment(alignment)) {
    return { ok: false, error: "Escolha uma tendência válida." };
  }
  const restriction = alignmentRestrictionForBuild(build, alignment);
  if (restriction) {
    return { ok: false, error: restriction };
  }
  return {
    ok: true,
    build: {
      ...build,
      alignment,
    },
  };
}
