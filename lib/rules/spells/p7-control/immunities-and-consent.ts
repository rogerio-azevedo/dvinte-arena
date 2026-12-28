import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { hasCondition } from "../../conditions";
import { hasAntimagicSuppressionAt } from "../../flight";
import { hasDeathWardProtection, hasFreedomOfMovement } from "../p1a-rules";
import { isImmuneToMindAffecting } from "../p2-rules";
import type { ActiveEffect, CombatState, Combatant } from "../../types";
import type {
  P7BestowCurseChoice,
  P7ControlSpellId,
  P7ControlSpellSpec,
  P7ImmunityEvaluation,
  P7PcControlConsentContext,
  P7PcControlPolicyResult,
} from "./types";

function hasId(
  collection: ReadonlySet<string> | readonly string[] | undefined,
  id: string,
): boolean {
  if (!collection) return false;
  if (collection instanceof Set) return collection.has(id);
  return (collection as readonly string[]).includes(id);
}

export function isDeadOrDestroyed(
  unit: Pick<Combatant, "hp" | "conditions" | "undead" | "construct" | "creatureType">,
): boolean {
  if (hasCondition(unit as Combatant, "dead") || unit.hp <= -10) return true;
  if (isUndeadCreature(unit) || isConstructCreature(unit)) {
    return unit.hp <= 0;
  }
  return false;
}

export function isUndeadCreature(
  unit: Pick<Combatant, "undead" | "creatureType">,
): boolean {
  return Boolean(unit.undead) || /\bundead\b/i.test(unit.creatureType ?? "");
}

export function isConstructCreature(
  unit: Pick<Combatant, "construct" | "creatureType">,
): boolean {
  return Boolean(unit.construct) || /\bconstruct\b/i.test(unit.creatureType ?? "");
}

export function isLivingCreature(
  unit: Pick<Combatant, "undead" | "construct" | "creatureType">,
): boolean {
  return !isUndeadCreature(unit) && !isConstructCreature(unit);
}

/**
 * SRD 3.5: verifica se a criatura é estritamente do tipo `animal`.
 * - Rejeita `magical beast`, `vermin`, `humanoid` (incluindo Druida em Forma Selvagem,
 *   que mantém seu tipo `humanoid` sob Forma Alternativa no SRD 3.5), `undead`, `construct`.
 */
export function isStrictAnimalCreature(
  unit: Pick<Combatant, "undead" | "construct" | "creatureType" | "activeTransformation">,
): boolean {
  if (isUndeadCreature(unit) || isConstructCreature(unit)) return false;
  const raw = (unit.creatureType ?? "").trim().toLowerCase();
  if (!raw) return false;
  if (/\bmagical\s+beast\b/.test(raw) || /\bhumanoid\b/.test(raw)) return false;
  return /\banimal\b/.test(raw);
}

/** SRD 3.5: morto-vivo sem mente (`INT <= 0` ou traço `mindless`). */
export function isMindlessUndead(
  unit: Pick<Combatant, "undead" | "creatureType" | "intelligence" | "abilities" | "tacticalProfile">,
): boolean {
  if (!isUndeadCreature(unit)) return false;
  if (unit.tacticalProfile === "mindless") return true;
  if (typeof unit.intelligence === "number" && unit.intelligence <= 0) return true;
  if (typeof unit.abilities?.int === "number" && unit.abilities.int <= 0) return true;
  return /\bmindless\b/i.test(unit.creatureType ?? "");
}

/**
 * Extrai a chave canônica do tipo primário de criatura SRD 3.5 para comparação
 * em `hideous-laughter` (+4 no TR se o tipo do alvo diferir do tipo do conjurador).
 */
export function primaryCreatureTypeKey(
  unit: Pick<Combatant, "undead" | "construct" | "creatureType">,
): string {
  if (isUndeadCreature(unit)) return "undead";
  if (isConstructCreature(unit)) return "construct";
  const raw = (unit.creatureType ?? "humanoid").trim().toLowerCase();
  const orderedTypes = [
    "monstrous humanoid",
    "magical beast",
    "aberration",
    "animal",
    "construct",
    "dragon",
    "elemental",
    "fey",
    "giant",
    "humanoid",
    "ooze",
    "outsider",
    "plant",
    "undead",
    "vermin",
  ];
  for (const t of orderedTypes) {
    if (raw.includes(t)) return t;
  }
  return raw.split(/[(\s,]/)[0] || "humanoid";
}

/** Detecta Mente em Branco ativa (suportando tanto `spell:mind-blank` quanto `grantsMindBlank` de P6). */
export function hasActiveMindBlank(
  target: Pick<Combatant, "activeEffects">,
  inAntimagic = false,
): boolean {
  if (inAntimagic) return false;
  return (target.activeEffects ?? []).some((eff) => {
    const ext = eff as ActiveEffect & { grantsMindBlank?: boolean };
    return Boolean(ext.grantsMindBlank) || eff.effectSpecId === "spell:mind-blank";
  });
}

/** Detecta imunidade a medo ativa (Heroísmo Maior P6, Olho da Tempestade, Paladino Nv 3+). */
export function hasActiveFearImmunity(
  target: Pick<Combatant, "activeEffects" | "fearAuraSuppressRadiusFeet" | "classId" | "level">,
  inAntimagic = false,
): string | null {
  if ((target.fearAuraSuppressRadiusFeet ?? 0) > 0) {
    return "Estandarte do Olho da Tempestade suprime medo";
  }
  if (target.classId === "paladin" && (target.level ?? 0) >= 3) {
    return "Aura de Coragem (Paladino) concede imunidade a medo";
  }
  if (!inAntimagic) {
    for (const eff of target.activeEffects ?? []) {
      const ext = eff as ActiveEffect & { grantsFearImmunity?: boolean };
      if (ext.grantsFearImmunity || eff.effectSpecId === "spell:heroism-greater") {
        return eff.label?.trim() || "Heroísmo Maior (imune a medo)";
      }
    }
  }
  return null;
}

/**
 * Verifica Imunidade à Magia / Imunidade à Magia Maior diretamente sobre o ID canônico P7
 * (não depende de `canonical-id.ts` nem `effects.ts` compartilhados estarem registrados).
 */
export function hasActiveSpellImmunityForP7(
  target: Pick<Combatant, "activeEffects">,
  spellId: P7ControlSpellId,
  inAntimagic = false,
): boolean {
  if (inAntimagic) return false;
  return (target.activeEffects ?? []).some((eff) =>
    eff.spellImmunitySpellIds?.includes(spellId),
  );
}

/** Verifica se o combatente possui imunidade a fadiga/exaustão (SRD 3.5: mortos-vivos, construtos). */
export function fatigueExhaustionImmunityReason(
  target: Pick<Combatant, "undead" | "construct" | "creatureType"> & Partial<Pick<Combatant,"hasNoConScore">>,
): string | null {
  if (isUndeadCreature(target)) return "morto-vivo imune a fadiga e exaustão";
  if (isConstructCreature(target)) return "constructo imune a fadiga e exaustão";
  // Nonability: a creature without CON is immune to harmful effects requiring
  // Fortitude unless they work on objects. P7 fatigue spells do not.
  if (target.hasNoConScore) return "criatura sem Constituição";
  return null;
}

/**
 * Avalia imunidades SRD 3.5 completas para um alvo diante de uma magia P7-CONTROLE/DEBUFFS.
 * - Respeita estritamente a diferença entre efeitos `[mind-affecting]`, `[fear]`, sono,
 *   paralisia, energia negativa (`death-ward`), fadiga/exaustão e dano de atributo vs penalidade.
 */
export function evaluateP7TargetImmunity(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spec: P7ControlSpellSpec;
  curseChoice?: P7BestowCurseChoice;
}): P7ImmunityEvaluation {
  const { state, target, spec, curseChoice } = input;
  const targetInAmf = hasAntimagicSuppressionAt(state, target);

  if (isDeadOrDestroyed(target)) {
    return {
      immune: true,
      code: "dead-or-destroyed",
      reasonPt: "Alvo morto ou destruído.",
    };
  }

  if (targetInAmf) {
    return {
      immune: true,
      code: "antimagic-field",
      reasonPt: "Campo Antimagia suprime o efeito mágico sobre o alvo.",
      consumesHdBudget: spec.id === "deep-slumber",
    };
  }

  if (spec.spellResistance && hasActiveSpellImmunityForP7(target, spec.id, targetInAmf)) {
    return {
      immune: true,
      code: "spell-immunity",
      reasonPt: `Imunidade à Magia bloqueia ${spec.namePt} (RM imbatível).`,
      consumesHdBudget: spec.id === "deep-slumber",
    };
  }

  // Energia negativa explícita no SRD (`waves-of-fatigue`, `waves-of-exhaustion`, `chill-touch`, `enervation`)
  if (spec.isNegativeEnergy) {
    const deathWard = hasDeathWardProtection(target);
    if (deathWard.active) {
      return {
        immune: true,
        code: "death-ward-negative-energy",
        reasonPt: deathWard.fromSoulfire
          ? "Soulfire concede imunidade a energia negativa e dreno de energia."
          : "Proteção contra a Morte concede imunidade a energia negativa e dreno de energia.",
      };
    }
  }

  // Ramos de tipo de criatura por família
  if (spec.targeting.requiredCreatureType === "animal" && !isStrictAnimalCreature(target)) {
    return {
      immune: true,
      code: "wrong-creature-type",
      reasonPt: `${spec.namePt} afeta exclusivamente criaturas do tipo Animal.`,
    };
  }

  if (spec.targeting.requiredCreatureType === "undead" && !isUndeadCreature(target)) {
    return {
      immune: true,
      code: "wrong-creature-type",
      reasonPt: `${spec.namePt} afeta exclusivamente mortos-vivos.`,
    };
  }

  if (spec.targeting.livingOrUndeadSplit) {
    if (isConstructCreature(target)) {
      return {
        immune: true,
        code: "non-living-construct",
        reasonPt: `Constructos não possuem força vital nem são mortos-vivos (imune a ${spec.namePt}).`,
      };
    }
  } else if (spec.targeting.livingOnly) {
    if (isUndeadCreature(target)) {
      return {
        immune: true,
        code: "non-living-undead",
        reasonPt: `Mortos-vivos são imunes a ${spec.namePt} (afeta apenas criaturas vivas).`,
      };
    }
    if (isConstructCreature(target)) {
      return {
        immune: true,
        code: "non-living-construct",
        reasonPt: `Constructos são imunes a ${spec.namePt} (afeta apenas criaturas vivas).`,
      };
    }
  }

  // Mente em Branco e [Afeta a Mente]
  const isMindAffecting = spec.descriptors.includes("mind-affecting");
  if (isMindAffecting) {
    if (hasActiveMindBlank(target, targetInAmf)) {
      return {
        immune: true,
        code: "mind-blank",
        reasonPt: "Mente em Branco concede imunidade total a efeitos que afetam a mente (ignora RM).",
        consumesHdBudget: spec.id === "deep-slumber",
      };
    }
    const mindReason = isImmuneToMindAffecting(target);
    if (mindReason) {
      return {
        immune: true,
        code: "mind-affecting-immune",
        reasonPt: mindReason,
        consumesHdBudget: spec.id === "deep-slumber",
      };
    }
  }

  // Regras específicas por magia
  switch (spec.id) {
    case "deep-slumber": {
      if (hasCondition(target, "unconscious") || hasCondition(target, "sleeping")) {
        return {
          immune: true,
          code: "already-unconscious-or-sleeping",
          reasonPt: "Criaturas já inconscientes ou adormecidas não são alvos de Sono Profundo.",
        };
      }
      const raceId = (target.raceId ?? "").toLowerCase();
      if (raceId === "elf" || raceId === "half-elf") {
        return {
          immune: true,
          code: "sleep-immune-elf",
          reasonPt:
            raceId === "elf"
              ? "Elfo é imune a efeitos mágicos de sono."
              : "Meio-elfo é imune a efeitos mágicos de sono.",
          consumesHdBudget: true,
        };
      }
      const ctype = (target.creatureType ?? "").toLowerCase();
      if (/\bdragon\b/.test(ctype)) {
        return {
          immune: true,
          code: "sleep-immune-dragon",
          reasonPt: "Dragão é imune a efeitos mágicos de sono.",
          consumesHdBudget: true,
        };
      }
      if (/\b(?:ooze|plant|vermin)\b/.test(ctype)) {
        return {
          immune: true,
          code: "sleep-immune-type",
          reasonPt: "Tipo de criatura imune a efeitos de sono e mentais.",
          consumesHdBudget: true,
        };
      }
      return { immune: false };
    }

    case "hold-animal": {
      if (hasFreedomOfMovement(target)) {
        return {
          immune: true,
          code: "paralysis-immune-freedom-of-movement",
          reasonPt: "Movimentação Livre impede paralisia.",
        };
      }
      return { immune: false };
    }

    case "hideous-laughter": {
      const effInt = effectiveAbilityBreakdown(target, "int").score ?? 0;
      if (effInt <= 2) {
        return {
          immune: true,
          code: "intelligence-too-low",
          reasonPt: "Criaturas com Inteligência 2 ou inferior não são afetadas por Gargalhada Histérica.",
        };
      }
      return { immune: false };
    }

    case "halt-undead": {
      // SRD: funciona especificamente em mortos-vivos apesar de imunidade normal a paralisia,
      // mas Movimentação Livre ainda protege contra efeitos que restringem movimento/imobilizam.
      if (hasFreedomOfMovement(target)) {
        return {
          immune: true,
          code: "paralysis-immune-freedom-of-movement",
          reasonPt: "Movimentação Livre impede imobilização mágica.",
        };
      }
      return { immune: false };
    }

    case "scare": {
      const fearReason = hasActiveFearImmunity(target, targetInAmf);
      if (fearReason) {
        return {
          immune: true,
          code: "fear-immune",
          reasonPt: fearReason,
        };
      }
      if (
        typeof target.hitDiceCount !== "number" ||
        !Number.isFinite(target.hitDiceCount) ||
        target.hitDiceCount <= 0
      ) {
        return {
          immune: true,
          code: "unknown-hit-dice",
          reasonPt:
            "Dados de Vida (DV) do alvo desconhecidos — Assustar exige verificação confiável de < 6 DV.",
        };
      }
      if (target.hitDiceCount >= 6) {
        return {
          immune: true,
          code: "hd-too-high",
          reasonPt: "Criaturas com 6 ou mais Dados de Vida são imunes a Assustar.",
        };
      }
      return { immune: false };
    }

    case "bestow-curse": {
      // Rogar Maldição é Necromancia (sem [Afeta a Mente], sem TR Fortitude, sem energia negativa).
      // Apenas bloqueia redução de CON em criatura sem CON ou INT em criatura sem mente.
      if (curseChoice?.mode === "ability-decrease") {
        if (
          curseChoice.ability === "con" &&
          (target.hasNoConScore || isUndeadCreature(target) || isConstructCreature(target))
        ) {
          return {
            immune: true,
            code: "wrong-creature-type",
            reasonPt: "Criatura sem valor de Constituição não pode sofrer −6 em Constituição.",
          };
        }
        if (curseChoice.ability === "int" && target.intelligence <= 0) {
          return {
            immune: true,
            code: "intelligence-too-low",
            reasonPt: "Criatura sem valor de Inteligência não pode sofrer −6 em Inteligência.",
          };
        }
      }
      return { immune: false };
    }

    case "ray-of-exhaustion": {
      const fatImm = fatigueExhaustionImmunityReason(target);
      if (fatImm) {
        return { immune: true, code: "fatigue-exhaustion-immune", reasonPt: fatImm };
      }
      if (hasCondition(target, "exhausted")) {
        return {
          immune: true,
          code: "already-exhausted",
          reasonPt: "Raio da Exaustão não tem efeito sobre criatura que já está exausta.",
        };
      }
      return { immune: false };
    }

    case "waves-of-fatigue": {
      const fatImm = fatigueExhaustionImmunityReason(target);
      if (fatImm) {
        return { immune: true, code: "fatigue-exhaustion-immune", reasonPt: fatImm };
      }
      if (hasCondition(target, "exhausted")) {
        return {
          immune: true,
          code: "already-exhausted",
          reasonPt: "Ondas de Fadiga não tem efeito sobre criatura já exausta.",
        };
      }
      if (hasCondition(target, "fatigued")) {
        return {
          immune: true,
          code: "already-fatigued",
          reasonPt: "Ondas de Fadiga não tem efeito sobre criatura já fatigada (não escala para exaustão).",
        };
      }
      return { immune: false };
    }

    case "waves-of-exhaustion": {
      const fatImm = fatigueExhaustionImmunityReason(target);
      if (fatImm) {
        return { immune: true, code: "fatigue-exhaustion-immune", reasonPt: fatImm };
      }
      if (hasCondition(target, "exhausted")) {
        return {
          immune: true,
          code: "already-exhausted",
          reasonPt: "Ondas de Exaustão não tem efeito sobre criatura que já está exausta.",
        };
      }
      return { immune: false };
    }

    case "touch-of-idiocy":
      return { immune: false };

    case "chill-touch": {
      if (isUndeadCreature(target)) {
        // SRD literal: morto-vivo tocado não sofre dano, mas faz Vontade ou foge apavorado.
        // Ignora imunidade genérica de morto-vivo a medo/mente por regra específica da magia.
        return { immune: false };
      }
      if (target.immuneToAbilityDamage) {
        return {
          immune: false,
          code: "ability-damage-immune",
          reasonPt: "Alvo imune a dano de atributo (ainda sofre 1d6 de dano de energia negativa).",
          partialImmunityKind: "str-damage-only",
        };
      }
      return { immune: false };
    }

    case "enervation":
      return { immune: false };
  }
}

/**
 * Política fail-closed de consentimento e arbitragem de Mestre para controle mental / debuff
 * comportamental sobre personagens jogadores reais (`ownerId` ou `kind === "pc"`):
 *
 * 1. NUNCA altera `ownerId`, NUNCA sequestra PC real, NUNCA auto-pilota movimento de PC sob medo.
 * 2. Sempre marca `requiresHumanPlayerSave: true` para PC real (TR humano interativo obrigatório).
 * 3. Quando um PC lança magia de controle mental / medo / compulsão / maldição sobre OUTRO PC real
 *    (PvP entre jogadores diferentes sem iniciativa do Mestre), exige consentimento explícito do
 *    jogador alvo (`consentedTargetPcIds`) OU autorização explícita do Mestre (`gmAuthorizedPvpControl`).
 */
export function evaluateP7PcControlPolicy(input: {
  actor: Combatant;
  target: Combatant;
  spec: P7ControlSpellSpec;
  consent?: P7PcControlConsentContext;
}): P7PcControlPolicyResult {
  const { actor, target, spec, consent } = input;
  const targetIsRealPc = Boolean(target.ownerId) || target.kind === "pc";
  const actorIsRealPc = Boolean(actor.ownerId) || actor.kind === "pc";
  const differentPlayer =
    actor.id !== target.id &&
    (!actor.ownerId || !target.ownerId || actor.ownerId !== target.ownerId);

  if (!targetIsRealPc) {
    return {
      allowed: true,
      requiresGmArbitration: false,
      requiresHumanPlayerSave: false,
      preservesOriginalOwnerId: true,
    };
  }

  // Proteção PvP entre jogadores para compulsão/medo/maldição
  if (
    spec.requiresPcConsentForPvpControl &&
    actorIsRealPc &&
    differentPlayer &&
    !consent?.initiatedByGm
  ) {
    const targetConsented = hasId(consent?.consentedTargetPcIds, target.id);
    const gmAuthorized = Boolean(consent?.gmAuthorizedPvpControl);
    if (!targetConsented && !gmAuthorized) {
      return {
        allowed: false,
        requiresGmArbitration: true,
        requiresHumanPlayerSave: true,
        preservesOriginalOwnerId: true,
        rejectionReasonPt: `${spec.namePt} sobre personagem de outro jogador (${target.name}) exige consentimento explícito do jogador alvo ou autorização do Mestre.`,
      };
    }
  }

  // Avisos honestos de comportamento/controle sem automação artificial sobre PCs
  let behavioralNoticePt: string | undefined;
  if (spec.id === "scare") {
    behavioralNoticePt =
      "Em falha no TR de Vontade, o PC fica Assustado e deve fugir da fonte do medo em seu turno (sem sequestro de controle nem movimento automático pela IA).";
  } else if (spec.id === "chill-touch" && isUndeadCreature(target)) {
    behavioralNoticePt =
      "Em falha no TR de Vontade, o PC morto-vivo fica Apavorado (larga objetos e foge sob condução do jogador/Mestre, sem sequestro de ownerId).";
  } else if (spec.id === "hideous-laughter") {
    behavioralNoticePt =
      "Em falha no TR de Vontade, o PC cai prostrado e não pode realizar ações enquanto ri, mas NÃO fica indefeso (helpless).";
  } else if (spec.id === "bestow-curse") {
    behavioralNoticePt =
      "Rogar Maldição em PC preserva integralmente a titularidade do jogador; no modo 50% de inação, cada turno consulta rolagem d100 autoritativa.";
  } else if (spec.id === "deep-slumber") {
    behavioralNoticePt =
      "Em falha no TR de Vontade, o PC adormece (indefeso) até sofrer dano, ser despertado por ação padrão de aliado ou expirar a duração.";
  } else if (spec.id === "hold-animal") {
    behavioralNoticePt =
      "Em falha no TR de Vontade, o PC animal fica paralisado e recebe novo TR de Vontade interativo (ação de rodada completa mental) a cada turno.";
  }

  return {
    allowed: true,
    requiresGmArbitration: Boolean(
      spec.requiresPcConsentForPvpControl && actorIsRealPc && differentPlayer,
    ),
    requiresHumanPlayerSave: true,
    preservesOriginalOwnerId: true,
    ...(behavioralNoticePt ? { behavioralNoticePt } : {}),
  };
}
