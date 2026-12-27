import { DIVINE_WORD_EFFECT_DEFINITIONS } from "./sources";
import type {
  CreatureSubtype,
  CreatureType,
  DivineWordEffectKind,
  TargetEffectPlanItem,
  TargetImmunitiesInput,
} from "./types";

const LIVING_CREATURE_TYPES: ReadonlySet<CreatureType> = new Set<CreatureType>([
  "aberration",
  "animal",
  "dragon",
  "elemental",
  "fey",
  "giant",
  "humanoid",
  "magical-beast",
  "monstrous-humanoid",
  "ooze",
  "outsider",
  "plant",
  "vermin",
]);

/** Tipos de criatura explicitamente imunes a atordoamento no MM 3.5 (pp. 310–317). */
const STUN_IMMUNE_TYPES: ReadonlySet<CreatureType> = new Set<CreatureType>([
  "construct",
  "elemental",
  "ooze",
  "plant",
  "undead",
]);

/** Tipos de criatura explicitamente imunes a paralisia no MM 3.5 (pp. 310–317). */
const PARALYSIS_IMMUNE_TYPES: ReadonlySet<CreatureType> = new Set<CreatureType>([
  "construct",
  "dragon",
  "elemental",
  "ooze",
  "plant",
  "undead",
]);

/** Tipos de criatura explicitamente imunes a efeitos de ação mental no MM 3.5 (pp. 310–317). */
const MIND_AFFECTING_IMMUNE_TYPES: ReadonlySet<CreatureType> = new Set<CreatureType>([
  "construct",
  "ooze",
  "plant",
  "undead",
  "vermin",
]);

function hasSubtype(
  subtypes: readonly CreatureSubtype[] | undefined,
  needle: string,
): boolean {
  if (!subtypes || subtypes.length === 0) return false;
  const target = needle.toLowerCase();
  return subtypes.some((s) => s.toLowerCase() === target);
}

/**
 * Avaliação estrita por efeito individual (SRD 3.5 + MM 3.5):
 * - Nunca inventa descritor `[Death]` (logo `Death Ward` não bloqueia `killed`).
 * - Nunca aplica imunidade arbitrária por rótulo/nome; usa exclusivamente tipo/subtipo e flags estruturadas.
 * - Imunidade a um efeito cumulativo NÃO imuniza contra os demais efeitos da faixa.
 * - Diferencia explicitamente `living-killed` vs `undead-destroyed` vs adjudicação (Constructo / tipo ausente).
 */
export function evaluateSingleEffectForTarget(params: {
  readonly targetActorId: string;
  readonly effectKind: DivineWordEffectKind;
  readonly creatureType?: CreatureType;
  readonly subtypes?: readonly CreatureSubtype[];
  readonly immunities?: TargetImmunitiesInput;
}): TargetEffectPlanItem {
  const { targetActorId, effectKind, creatureType, subtypes, immunities } = params;
  const def = DIVINE_WORD_EFFECT_DEFINITIONS[effectKind];
  const imm = immunities ?? {};
  const notesPt: string[] = [];

  const durationRollId =
    def.duration.kind === "rolled" ? `dur:${targetActorId}:${effectKind}` : undefined;
  const magnitudeRollId =
    def.magnitudeDice !== undefined ? `mag:${targetActorId}:${effectKind}` : undefined;

  const makeItem = (
    status: TargetEffectPlanItem["status"],
    reasonCode: string,
    reasonPt: string,
    srdReference: string,
    killedDisposition?: TargetEffectPlanItem["killedDisposition"],
  ): TargetEffectPlanItem =>
    Object.freeze({
      kind: effectKind,
      status,
      duration: def.duration,
      durationRollId: status === "applicable" ? durationRollId : undefined,
      magnitudeDice: def.magnitudeDice,
      magnitudeRollId: status === "applicable" ? magnitudeRollId : undefined,
      appliesHelpless: def.appliesHelpless,
      mindAffecting: def.mindAffecting,
      enchantmentSubEffect: def.enchantmentSubEffect,
      killedDisposition,
      reasonCode,
      reasonPt,
      srdReference,
      notesPt: Object.freeze(notesPt),
    });

  switch (effectKind) {
    case "deafened": {
      if (imm.immuneToDeafness === true) {
        return makeItem(
          "immune",
          "explicit-deafness-immunity",
          "Alvo possui imunidade explícita a surdez.",
          "SRD 3.5 Deafened",
        );
      }
      if (imm.immuneToDeafness === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-deafness-immunity",
          "Imunidade a surdez marcada como desconhecida; exige adjudicação.",
          "SRD 3.5 Deafened",
        );
      }
      return makeItem(
        "applicable",
        "applicable-deafened",
        "Aplica condição Surdo por 1d4 rodadas (sem teste de resistência).",
        "SRD 3.5 Dictum / Holy Word / Word of Chaos",
      );
    }

    case "slowed": {
      if (imm.freedomOfMovement === true) {
        return makeItem(
          "immune",
          "freedom-of-movement-blocks-slow",
          "Movimentação Livre impede efeitos de lentidão (SRD 3.5 Freedom of Movement).",
          "SRD 3.5 Freedom of Movement",
        );
      }
      if (imm.immuneToSlow === true) {
        return makeItem(
          "immune",
          "explicit-slow-immunity",
          "Alvo possui imunidade explícita a lentidão.",
          "SRD 3.5 Slow",
        );
      }
      if (imm.freedomOfMovement === "unknown" || imm.immuneToSlow === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-slow-immunity",
          "Estado de Movimentação Livre ou imunidade a lentidão desconhecido; exige adjudicação.",
          "SRD 3.5 Freedom of Movement / Slow",
        );
      }
      if (imm.hasHaste === true) {
        notesPt.push(
          "Alvo possui Velocidade (Haste) ativa: SRD Slow contramágica e dissipa Haste; R4-B deve resolver esta interação explicitamente.",
        );
      }
      return makeItem(
        "applicable",
        "applicable-slowed",
        "Aplica Lentidão (como a magia Slow) por 2d4 rodadas (sem teste de resistência).",
        "SRD 3.5 Dictum & Slow",
      );
    }

    case "blinded": {
      if (imm.immuneToBlindness === true) {
        return makeItem(
          "immune",
          "explicit-blindness-immunity",
          "Alvo possui imunidade explícita a cegueira.",
          "SRD 3.5 Blinded",
        );
      }
      if (imm.sightless === true || creatureType === "ooze") {
        return makeItem(
          "immune",
          "sightless-or-ooze-blindness-immunity",
          "Criatura sem visão (ou tipo Limo com Percepção às Cegas) é imune a efeitos visuais/cegueira (MM 3.5 p. 315).",
          "MM 3.5 Ooze Traits (PDF p. 315)",
        );
      }
      if (imm.immuneToBlindness === "unknown" || imm.sightless === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-blindness-immunity",
          "Imunidade a cegueira ou ausência de visão marcada como desconhecida; exige adjudicação.",
          "SRD 3.5 Blinded / MM 3.5",
        );
      }
      if (creatureType === undefined) {
        return makeItem(
          "requires-adjudication",
          "missing-creature-type-for-blinded",
          "Tipo de criatura ausente; não é possível verificar traço de tipo (ex.: Limo sem visão) para Cegueira.",
          "MM 3.5 Creature Types",
        );
      }
      return makeItem(
        "applicable",
        "applicable-blinded",
        "Aplica condição Cego por 2d4 rodadas (SRD 3.5; prevalece sobre errata Devir 1d4).",
        "SRD 3.5 Holy Word (spells-h-l.md#holy-word)",
      );
    }

    case "dazed": {
      if (imm.immuneToDaze === true) {
        return makeItem(
          "immune",
          "explicit-daze-immunity",
          "Alvo possui imunidade explícita à condição Pasmo (Dazed).",
          "SRD 3.5 Dazed",
        );
      }
      if (imm.immuneToDaze === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-daze-immunity",
          "Imunidade a Pasmo (Dazed) marcada como desconhecida; exige adjudicação.",
          "SRD 3.5 Dazed",
        );
      }
      if (
        creatureType === "undead" ||
        creatureType === "construct" ||
        creatureType === "elemental" ||
        creatureType === "ooze" ||
        creatureType === "plant"
      ) {
        notesPt.push(
          `Tipo '${creatureType}' é imune a atordoamento/ação mental, mas NÃO possui imunidade racial à condição Pasmo (Dazed) de Blasphemy no SRD 3.5.`,
        );
      }
      return makeItem(
        "applicable",
        "applicable-dazed",
        "Aplica condição Pasmo (sem ações, defende-se normalmente) por 1 rodada fixa (sem teste de resistência).",
        "SRD 3.5 Blasphemy & Dazed",
      );
    }

    case "weakened": {
      if (imm.immuneToWeakened === true) {
        return makeItem(
          "immune",
          "explicit-weakened-immunity",
          "Alvo possui imunidade explícita a enfraquecimento/redução de Força.",
          "SRD 3.5 Blasphemy",
        );
      }
      if (imm.hasStrengthScore === false || hasSubtype(subtypes, "incorporeal")) {
        return makeItem(
          "immune",
          "no-strength-score-incorporeal",
          "Alvo incorpóreo ou sem valor de Força não pode sofrer redução de Força.",
          "MM 3.5 Incorporeal Subtype / SRD Ability Scores",
        );
      }
      if (imm.immuneToWeakened === "unknown" || imm.hasStrengthScore === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-weakened-eligibility",
          "Imunidade a Enfraquecido ou presença de valor de Força desconhecida; exige adjudicação.",
          "SRD 3.5 Blasphemy",
        );
      }
      if (creatureType === undefined) {
        return makeItem(
          "requires-adjudication",
          "missing-creature-type-for-weakened",
          "Tipo de criatura ausente; não é possível verificar interação de redução de Força com Morto-Vivo/Constructo.",
          "SRD 3.5 Blasphemy / MM 3.5",
        );
      }
      if (creatureType === "undead" || creatureType === "construct") {
        return makeItem(
          "requires-adjudication",
          "undead-or-construct-weakened-srd-ambiguity",
          `Tipo '${creatureType}' é imune a dano de atributo físico (MM 3.5), mas Blasphemy descreve 'Strength score decreases by 2d6 points for 2d4 rounds' sem classificar explicitamente penalidade vs dano; exige adjudicação do Mestre.`,
          "SRD 3.5 Blasphemy vs MM 3.5 Undead/Construct Traits (PDF p. 310, 316)",
        );
      }
      notesPt.push(
        "SRD Blasphemy não fixa piso mínimo 1 para Força (diferente de Ray of Enfeeblement); se Força efetiva atingir 0, o host R4-B deve aplicar regra de Força 0 (indefeso) ou adjudicação.",
      );
      return makeItem(
        "applicable",
        "applicable-weakened",
        "Reduz valor de Força em 2d6 pontos por 2d4 rodadas (sem teste de resistência).",
        "SRD 3.5 Blasphemy (spells-a-b.md#blasphemy)",
      );
    }

    case "stunned": {
      if (imm.immuneToStun === true) {
        return makeItem(
          "immune",
          "explicit-stun-immunity",
          "Alvo possui imunidade explícita a atordoamento.",
          "SRD 3.5 Stunned",
        );
      }
      if (creatureType !== undefined && STUN_IMMUNE_TYPES.has(creatureType)) {
        return makeItem(
          "immune",
          "creature-type-stun-immunity",
          `Tipo '${creatureType}' é imune a atordoamento conforme MM 3.5.`,
          "MM 3.5 Creature Types (PDF pp. 310–317)",
        );
      }
      if (imm.immuneToStun === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-stun-immunity",
          "Imunidade a atordoamento marcada como desconhecida; exige adjudicação.",
          "SRD 3.5 Stunned",
        );
      }
      if (creatureType === undefined) {
        return makeItem(
          "requires-adjudication",
          "missing-creature-type-for-stunned",
          "Tipo de criatura ausente; não é possível validar imunidade racial a atordoamento.",
          "MM 3.5 Creature Types",
        );
      }
      return makeItem(
        "applicable",
        "applicable-stunned",
        "Aplica condição Atordoado por 1 rodada fixa (sem teste de resistência).",
        "SRD 3.5 Word of Chaos (spells-t-z.md#word-of-chaos)",
      );
    }

    case "paralyzed": {
      if (imm.freedomOfMovement === true) {
        return makeItem(
          "immune",
          "freedom-of-movement-blocks-paralysis",
          "Movimentação Livre impede paralisia (SRD 3.5 Freedom of Movement).",
          "SRD 3.5 Freedom of Movement",
        );
      }
      if (imm.immuneToParalysis === true) {
        return makeItem(
          "immune",
          "explicit-paralysis-immunity",
          "Alvo possui imunidade explícita a paralisia.",
          "SRD 3.5 Paralysis",
        );
      }
      if (creatureType !== undefined && PARALYSIS_IMMUNE_TYPES.has(creatureType)) {
        return makeItem(
          "immune",
          "creature-type-paralysis-immunity",
          `Tipo '${creatureType}' é imune a paralisia conforme MM 3.5.`,
          "MM 3.5 Creature Types (PDF pp. 310–317)",
        );
      }
      if (imm.freedomOfMovement === "unknown" || imm.immuneToParalysis === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-paralysis-immunity",
          "Estado de Movimentação Livre ou imunidade a paralisia desconhecido; exige adjudicação.",
          "SRD 3.5 Freedom of Movement / Paralysis",
        );
      }
      if (creatureType === undefined) {
        return makeItem(
          "requires-adjudication",
          "missing-creature-type-for-paralyzed",
          "Tipo de criatura ausente; não é possível validar imunidade racial a paralisia.",
          "MM 3.5 Creature Types",
        );
      }
      return makeItem(
        "applicable",
        "applicable-paralyzed",
        "Aplica Paralisado e Indefeso por 1d10 minutos (10–100 rodadas; sem teste de resistência).",
        "SRD 3.5 Dictum / Holy Word / Blasphemy",
      );
    }

    case "confused": {
      if (imm.immuneToMindAffecting === true) {
        return makeItem(
          "immune",
          "explicit-mind-affecting-immunity",
          "Alvo imune a efeitos de ação mental; Confusão de Word of Chaos é efeito de Encantamento [Ação Mental].",
          "SRD 3.5 Word of Chaos (mind-affecting enchantment effect)",
        );
      }
      if (imm.immuneToConfusion === true) {
        return makeItem(
          "immune",
          "explicit-confusion-immunity",
          "Alvo possui imunidade explícita a confusão.",
          "SRD 3.5 Word of Chaos & Confusion",
        );
      }
      if (imm.mindless === true || hasSubtype(subtypes, "mindless")) {
        return makeItem(
          "immune",
          "mindless-mind-affecting-immunity",
          "Criatura irracional (Int —) é imune a efeitos de ação mental (MM 3.5).",
          "MM 3.5 Mindless Trait",
        );
      }
      if (creatureType !== undefined && MIND_AFFECTING_IMMUNE_TYPES.has(creatureType)) {
        return makeItem(
          "immune",
          "creature-type-mind-affecting-immunity",
          `Tipo '${creatureType}' é imune a efeitos de ação mental; bloqueia Confusão de Word of Chaos (MM 3.5).`,
          "MM 3.5 Creature Types / SRD Word of Chaos",
        );
      }
      if (hasSubtype(subtypes, "swarm")) {
        return makeItem(
          "requires-adjudication",
          "swarm-mind-affecting-hive-mind-check",
          "Enxames são imunes a efeitos de ação mental salvo quando possuem Inteligência e Mente Coletiva (MM 3.5 p. 312); exige adjudicação.",
          "MM 3.5 Swarm Subtype (PDF p. 312)",
        );
      }
      if (
        imm.immuneToMindAffecting === "unknown" ||
        imm.immuneToConfusion === "unknown" ||
        imm.mindless === "unknown"
      ) {
        return makeItem(
          "requires-adjudication",
          "unknown-mind-affecting-immunity",
          "Imunidade a ação mental/confusão desconhecida; exige adjudicação.",
          "SRD 3.5 Word of Chaos",
        );
      }
      if (creatureType === undefined) {
        return makeItem(
          "requires-adjudication",
          "missing-creature-type-for-confused",
          "Tipo de criatura ausente; não é possível validar imunidade racial a ação mental para Confusão.",
          "MM 3.5 Creature Types / SRD Word of Chaos",
        );
      }
      notesPt.push(
        "Efeito de Encantamento [Ação Mental] sem teste de resistência (Mente Escorregadia não dispara); execução futura R4-B exige tabela comportamental de Confusão por rodada.",
      );
      return makeItem(
        "applicable",
        "applicable-confused",
        "Aplica Confusão (como a magia Confusion; efeito de Encantamento [Ação Mental]) por 1d10 minutos (10–100 rodadas; sem teste de resistência).",
        "SRD 3.5 Word of Chaos (spells-t-z.md#word-of-chaos)",
      );
    }

    case "killed": {
      if (imm.hasDeathWard === true) {
        notesPt.push(
          "Proteção contra a Morte (Death Ward) NÃO bloqueia a faixa Morto/Destruído: nenhuma das quatro Palavras Divinas possui o descritor [Morte] no SRD 3.5.",
        );
      }
      if (imm.immuneToInstantKill === true) {
        return makeItem(
          "immune",
          "explicit-instant-kill-immunity",
          "Alvo possui imunidade explícita autorizada contra efeito letal instantâneo.",
          "SRD 3.5 Special Immunity",
        );
      }
      if (imm.immuneToInstantKill === "unknown") {
        return makeItem(
          "requires-adjudication",
          "unknown-instant-kill-immunity",
          "Imunidade especial contra abate instantâneo desconhecida; exige adjudicação.",
          "SRD 3.5 Dictum / Holy Word / Blasphemy / Word of Chaos",
          "requires-adjudication-nonliving-or-unknown",
        );
      }
      if (creatureType === undefined) {
        return makeItem(
          "requires-adjudication",
          "missing-creature-type-for-killed",
          "Tipo de criatura ausente; não é possível determinar se o alvo é criatura viva (morre), morto-vivo (destruído) ou tipo não especificado.",
          "SRD 3.5 ('Living creatures die. Undead creatures are destroyed.')",
          "requires-adjudication-nonliving-or-unknown",
        );
      }
      if (creatureType === "undead") {
        return makeItem(
          "applicable",
          "undead-destroyed-explicit-srd",
          "Morto-vivo é destruído (texto explícito do SRD 3.5 prevalece sobre imunidade geral a efeitos de morte; sem descritor [Morte]).",
          "SRD 3.5 ('Undead creatures are destroyed.')",
          "undead-destroyed",
        );
      }
      if (LIVING_CREATURE_TYPES.has(creatureType)) {
        if (
          creatureType === "elemental" ||
          (creatureType === "outsider" && !hasSubtype(subtypes, "native"))
        ) {
          notesPt.push(
            `Criatura viva do tipo '${creatureType}' (corpo e alma unitários, MM 3.5 p. 311): reviver exige Desejo/Milagre/Ressurreição Verdadeira, não Reviver os Mortos.`,
          );
        }
        return makeItem(
          "applicable",
          "living-creature-killed",
          "Criatura viva morre instantaneamente (sem teste de resistência; sem descritor [Morte]).",
          "SRD 3.5 ('Living creatures die.')",
          "living-killed",
        );
      }
      // Constructo (ou qualquer tipo não vivo e não morto-vivo)
      return makeItem(
        "requires-adjudication",
        "nonliving-non-undead-killed-adjudication",
        `Tipo '${creatureType}' não é criatura viva nem morto-vivo; o texto SRD 3.5 especifica apenas 'Living creatures die. Undead creatures are destroyed.' Exige adjudicação explícita sem inventar destruição automática.`,
        "SRD 3.5 & MM 3.5 Construct Traits (PDF p. 310)",
        "requires-adjudication-nonliving-or-unknown",
      );
    }
  }
}
