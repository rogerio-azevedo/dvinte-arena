import { z } from "zod";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import type { SpellEntry } from "@/lib/data/compendium/schema";
import { getClass } from "@/lib/data/srd";
import {
  casterLevelForClass,
  spellSlotsFor,
  spellsKnownFor,
  summarizeBuild,
} from "@/lib/game/build-character";
import type {
  CharacterBuild,
  CharacterGrimoire,
  GrimoireSpellSnapshot,
} from "@/lib/rules/types";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export const CLERIC_DOMAINS = [
  "domain:air",
  "domain:animal",
  "domain:chaos",
  "domain:death",
  "domain:destruction",
  "domain:earth",
  "domain:evil",
  "domain:fire",
  "domain:good",
  "domain:healing",
  "domain:knowledge",
  "domain:law",
  "domain:luck",
  "domain:magic",
  "domain:plant",
  "domain:protection",
  "domain:strength",
  "domain:sun",
  "domain:travel",
  "domain:trickery",
  "domain:war",
  "domain:water",
] as const;

const VALID_DOMAINS = new Set<string>(CLERIC_DOMAINS);

export const GrimoireCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("learn"),
    spellId: z.string().min(1),
  }),
  z.object({
    action: z.literal("forget"),
    spellId: z.string().min(1),
  }),
  z.object({
    action: z.literal("prepare"),
    spellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9).optional(),
  }),
  z.object({
    action: z.literal("unprepare"),
    spellId: z.string().min(1),
    slotCircle: z.number().int().min(0).max(9),
  }),
  z.object({
    action: z.literal("set-domains"),
    domains: z.array(z.string().min(1)).max(2),
  }),
  z.object({
    action: z.literal("rest"),
    clearPrepared: z.boolean().default(false),
  }),
]);
export type GrimoireCommand = z.infer<typeof GrimoireCommandSchema>;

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

/** Retorna o círculo da magia para a classe (e domínios do clérigo, quando aplicável). */
function resolveSpellCircleForBuild(
  spell: SpellEntry,
  build: CharacterBuild,
): { circle: number; viaDomain: boolean } | null {
  if (spell.levelsByList[build.classId] !== undefined) {
    return { circle: spell.levelsByList[build.classId]!, viaDomain: false };
  }
  if (build.classId === "cleric" && build.domains?.length) {
    for (const dom of build.domains) {
      if (spell.levelsByList[dom] !== undefined) {
        return { circle: spell.levelsByList[dom]!, viaDomain: true };
      }
    }
  }
  return null;
}

/**
 * Calcula espaços diários totais por círculo (incluindo espaços bônus por atributo
 * e +1 espaço de domínio por círculo >= 1 para Clérigo com domínios selecionados).
 */
export function dailyGrimoireSlots(build: CharacterBuild): number[] {
  const cls = getClass(build.classId);
  if (!cls.casting || !cls.spellAbility) return [];
  const summary = summarizeBuild(build);
  const score = summary.scores[cls.spellAbility];
  const base = spellSlotsFor(cls.id, build.level, score);
  if (cls.id === "cleric" && (build.domains?.length ?? 0) > 0) {
    return base.map((count, circle) =>
      circle >= 1 && score >= 10 + circle ? count + 1 : count,
    );
  }
  return base;
}

/**
 * Executa operações do Grimório SRD 3.5 (0º–9º círculo, 608 magias) com validação formal no servidor:
 * lista de classe/domínios, nível mínimo, atributo mínimo (10 + círculo), limites de conhecidas/preparadas e descanso.
 */
export function applyGrimoireCommand(
  current: CharacterBuild,
  command: GrimoireCommand,
): GrimoireResult {
  const cls = getClass(current.classId);

  if (command.action === "set-domains") {
    if (cls.id !== "cleric") {
      return { ok: false, error: "Apenas Clérigos escolhem domínios divinos.", status: 400 };
    }
    const unique = [...new Set(command.domains)];
    for (const dom of unique) {
      if (!VALID_DOMAINS.has(dom)) {
        return { ok: false, error: `Domínio inválido: ${dom}`, status: 400 };
      }
    }
    return {
      ok: true,
      build: {
        ...current,
        domains: unique,
      },
    };
  }

  if (cls.caster === "none" || !cls.casting || !cls.spellAbility) {
    return { ok: false, error: `${cls.name} não possui conjuração de classe.`, status: 400 };
  }

  const casterLevel = casterLevelForClass(cls.id, current.level);
  const summary = summarizeBuild(current);
  const spellAbilityScore = summary.scores[cls.spellAbility];
  const grimoire: CharacterGrimoire = {
    spellbook: [...(current.grimoire?.spellbook ?? [])],
    knownSpells: [...(current.grimoire?.knownSpells ?? [])],
    preparedSpells: Object.fromEntries(
      Object.entries(current.grimoire?.preparedSpells ?? {}).map(([k, v]) => [k, [...v]]),
    ),
    spellSnapshots: { ...(current.grimoire?.spellSnapshots ?? {}) },
    revision: (current.grimoire?.revision ?? 0) + 1,
  };

  if (command.action === "rest") {
    if (command.clearPrepared) {
      grimoire.preparedSpells = {};
    }
    return { ok: true, build: { ...current, grimoire } };
  }

  // Busca canônica no shard completo de 608 magias
  const spellEntry = findCompendiumEntry(command.spellId, "spell") as SpellEntry | null;
  if (!spellEntry) {
    return { ok: false, error: `Magia desconhecida no compêndio: ${command.spellId}`, status: 400 };
  }

  const circleHit = resolveSpellCircleForBuild(spellEntry, current);

  // --- APRENDER (FEITICEIRO/BARDO) OU INSCREVER NO GRIMÓRIO (MAGO) ---
  if (command.action === "learn") {
    if (!circleHit) {
      return {
        ok: false,
        error: `${spellEntry.namePt} não pertence à lista de magias de ${cls.name}.`,
        status: 400,
      };
    }
    const { circle } = circleHit;

    // Conjurador espontâneo (Feiticeiro / Bardo): limite rigoroso por círculo + atributo >= 10 + círculo
    if (cls.casting === "spontaneous") {
      const budget = spellsKnownFor(cls.id, current.level);
      const cap = budget[circle] ?? 0;
      if (cap <= 0) {
        return {
          ok: false,
          error: `Seu nível (${current.level}º) como ${cls.name} ainda não libera magias conhecidas de ${circle}º círculo.`,
          status: 400,
        };
      }
      if (spellAbilityScore < 10 + circle) {
        return {
          ok: false,
          error: `Atributo de conjuração insuficiente (requer ${10 + circle} para o ${circle}º círculo).`,
          status: 400,
        };
      }
      if (grimoire.knownSpells!.includes(spellEntry.id)) {
        return { ok: false, error: `${spellEntry.namePt} já está nas suas magias conhecidas.`, status: 400 };
      }

      // Conta quantas magias do mesmo círculo já são conhecidas
      let knownAtCircle = 0;
      for (const id of grimoire.knownSpells!) {
        const existing = findCompendiumEntry(id, "spell") as SpellEntry | null;
        const existingCircle = existing ? resolveSpellCircleForBuild(existing, current)?.circle : undefined;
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

    // Mago: inscreve no grimório (não permite lista errada nem duplicatas)
    if (cls.id === "wizard") {
      if (grimoire.spellbook!.includes(spellEntry.id)) {
        return { ok: false, error: `${spellEntry.namePt} já está inscrita no grimório.`, status: 400 };
      }
      grimoire.spellbook!.push(spellEntry.id);
      grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, circle);
      return { ok: true, build: { ...current, grimoire } };
    }

    return {
      ok: false,
      error: `${cls.name} tem acesso direto à lista divina completa; use Preparar em vez de Aprender.`,
      status: 400,
    };
  }

  // --- ESQUECER / REMOVER DO GRIMÓRIO ---
  if (command.action === "forget") {
    if (cls.casting === "spontaneous") {
      if (!grimoire.knownSpells!.includes(spellEntry.id)) {
        return { ok: false, error: "Magia não está nas magias conhecidas.", status: 400 };
      }
      grimoire.knownSpells = grimoire.knownSpells!.filter((id) => id !== spellEntry.id);
      return { ok: true, build: { ...current, grimoire } };
    }
    if (cls.id === "wizard") {
      if (!grimoire.spellbook!.includes(spellEntry.id)) {
        return { ok: false, error: "Magia não está no grimório.", status: 400 };
      }
      grimoire.spellbook = grimoire.spellbook!.filter((id) => id !== spellEntry.id);
      for (const key of Object.keys(grimoire.preparedSpells!)) {
        grimoire.preparedSpells![key] = grimoire.preparedSpells![key]!.filter(
          (id) => id !== spellEntry.id,
        );
      }
      return { ok: true, build: { ...current, grimoire } };
    }
    return { ok: false, error: "Ação indisponível para conjuradores divinos.", status: 400 };
  }

  // --- PREPARAR MAGIA NO ESPAÇO DIÁRIO ---
  if (command.action === "prepare") {
    if (cls.casting !== "prepared") {
      return {
        ok: false,
        error: `${cls.name} conjura espontaneamente — gerencie suas Magias Conhecidas.`,
        status: 400,
      };
    }
    if (casterLevel <= 0) {
      return {
        ok: false,
        error: `${cls.name} só desbloqueia conjuração a partir do 4º nível.`,
        status: 400,
      };
    }
    if (!circleHit) {
      return {
        ok: false,
        error: `${spellEntry.namePt} não pertence à lista de ${cls.name}${current.domains?.length ? " nem aos seus domínios" : ""}.`,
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
    if (spellAbilityScore < 10 + targetCircle) {
      return {
        ok: false,
        error: `Atributo de conjuração insuficiente (requer ${10 + targetCircle} para preparar no ${targetCircle}º círculo).`,
        status: 400,
      };
    }
    if (
      cls.id === "wizard" &&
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

    const slots = dailyGrimoireSlots(current);
    const maxSlots = slots[targetCircle] ?? 0;
    if (maxSlots <= 0) {
      return {
        ok: false,
        error: `Você não possui espaços diários disponíveis no ${targetCircle}º círculo.`,
        status: 400,
      };
    }

    const key = String(targetCircle);
    const currentPrepared = grimoire.preparedSpells![key] ?? [];
    if (currentPrepared.length >= maxSlots) {
      return {
        ok: false,
        error: `Todos os espaços do ${targetCircle}º círculo já estão preenchidos (${currentPrepared.length}/${maxSlots}).`,
        status: 400,
      };
    }

    grimoire.preparedSpells![key] = [...currentPrepared, spellEntry.id];
    grimoire.spellSnapshots![spellEntry.id] = snapshotSpell(spellEntry, spellCircle);
    return { ok: true, build: { ...current, grimoire } };
  }

  // --- DESPREPARAR MAGIA ---
  if (command.action === "unprepare") {
    const key = String(command.slotCircle);
    const list = grimoire.preparedSpells![key] ?? [];
    const idx = list.indexOf(spellEntry.id);
    if (idx < 0) {
      return { ok: false, error: "Magia não está preparada neste círculo.", status: 400 };
    }
    grimoire.preparedSpells![key] = [...list.slice(0, idx), ...list.slice(idx + 1)];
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
