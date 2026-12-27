import {
  ANIMAL_COMPANION_TRICKS,
  computeAnimalCompanionSheet,
  computeEffectiveDruidCompanionLevel,
  getAnimalCompanionSpecies,
  isCompanionOfficiallyDead,
  listEligibleAnimalCompanionSpecies,
  type AnimalCompanionRecord,
  type AnimalCompanionTrickId,
} from "@/lib/rules/companions";
import { assessDeathMetadata } from "@/lib/rules/spells/p5-resurrection";
import type { CharacterBuild } from "@/lib/rules/types";
import { canPreparePartyOutOfCombat } from "../out-of-combat";
import {
  advanceJourneyGameTime,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  createInitialJourneyClock,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
} from "../journey-resources";
import type { CampaignSaveV1 } from "../types";
import {
  DRUID_REPLACEMENT_RITUAL_SECONDS,
  type DruidReplacementRitualEvaluationResult,
  type DruidReplacementRitualInput,
  type DruidReplacementSpeciesOption,
  type StoryCompanionReturnCoopOptions,
  type StoryCompanionReturnExecutionResult,
  type StoryCompanionReturnState,
} from "./types";

const VALID_TRICK_SET = new Set<string>(ANIMAL_COMPANION_TRICKS.map((t) => t.id));

function deterministicBondHex16(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + (i + 1) * 31;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function storyReplacementCompanionId(
  ownerHeroId: string,
  previousCompanionId: string,
  ledgerKey: string,
): string {
  return `story_comp_bond_${deterministicBondHex16(`${ownerHeroId}:${previousCompanionId}:${ledgerKey}`)}`;
}

/**
 * Coleta uma prévia honesta de todos os efeitos/transformações ativos no grupo que vão expirar
 * durante as 24 horas ininterruptas da cerimônia do Druida (Decisão D3).
 */
export function listEffectsExpiringDuringDuration(
  save: CampaignSaveV1,
  durationSeconds: number,
): string[] {
  const notes: string[] = [];
  for (const hero of save.party) {
    const vitals = save.partyVitals?.[hero.id];
    if (!vitals) continue;
    if (
      vitals.activeTransformation &&
      vitals.activeTransformation.remainingDurationSeconds <= durationSeconds
    ) {
      notes.push(
        `${hero.name}: Forma ${vitals.activeTransformation.formNamePt} expira durante as 24h`,
      );
    }
    for (const eff of vitals.activeEffects ?? []) {
      if (
        eff.durationKind !== "permanent" &&
        typeof eff.remainingSeconds === "number" &&
        eff.remainingSeconds <= durationSeconds
      ) {
        notes.push(`${hero.name}: ${eff.label ?? eff.effectSpecId} expira`);
      }
    }
  }
  return notes;
}

/**
 * Avalia elegibilidade do Ritual de 24h do Druida (e Ranger 4+) para vincular um NOVO companheiro animal
 * após a morte do companheiro anterior (SRD 3.5 + Decisão D3: separado do descanso, nunca fingindo ser o mesmo animal).
 */
export function evaluateDruidReplacementRitual(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companion: AnimalCompanionRecord;
  ownerHero: CharacterBuild;
  coop?: StoryCompanionReturnCoopOptions;
}): DruidReplacementRitualEvaluationResult {
  const blocks: Array<{ code: string; messagePt: string }> = [];
  const summary = computeEffectiveDruidCompanionLevel(input.ownerHero, "wolf");
  const eligibleRaw = listEligibleAnimalCompanionSpecies(input.ownerHero);

  if (summary.baseDruidCompanionLevel < 1 || eligibleRaw.length === 0) {
    blocks.push({
      code: "owner-not-druid-or-ranger",
      messagePt: `${input.ownerHero.name} não possui nível de Druida 1+ (ou Ranger 4+) para realizar a cerimônia de 24h de companheiro animal.`,
    });
  }

  const ownerVitals = input.save.partyVitals?.[input.ownerHero.id];
  if (!canHeroActConsciously(input.ownerHero, ownerVitals)) {
    blocks.push({
      code: "owner-incapacitated",
      messagePt: `${input.ownerHero.name} precisa estar vivo e consciente para realizar 24h ininterruptas de oração.`,
    });
  }

  const canPrep =
    canPreparePartyOutOfCombat(input.save) &&
    !input.save.activeCamp &&
    !input.save.dynamicCamp;
  if (!canPrep) {
    blocks.push({
      code: "out-of-combat-blocked",
      messagePt:
        "A cerimônia de 24h só pode ser realizada fora de combate ativo, sem acampamento/ameaça ou rolagens pendentes.",
    });
  }

  const isDead =
    input.companion.status === "dead" || isCompanionOfficiallyDead(input.companion.vitals);
  if (!isDead) {
    blocks.push({
      code: "target-not-dead",
      messagePt: `${input.companion.name} ainda está ativo; libere-o explicitamente antes de iniciar um novo vínculo.`,
    });
  }

  const otherActiveOrBonding = (input.save.companions ?? []).find(
    (c) =>
      c.ownerEntityId === input.ownerHero.id &&
      c.kind === input.companion.kind &&
      c.id !== input.companion.id &&
      (c.status === "active" || c.status === "bonding"),
  );
  if (otherActiveOrBonding) {
    blocks.push({
      code: "owner-already-has-active-companion",
      messagePt: `${input.ownerHero.name} já possui o companheiro "${otherActiveOrBonding.name}" (${otherActiveOrBonding.status === "bonding" ? "em vínculo" : "ativo"}). Apenas um companheiro animal ativo por dono é permitido.`,
    });
  }

  if (input.coop) {
    const ownerUserId = input.companion.ownerUserId || input.ownerHero.ownerId;
    if (ownerUserId && ownerUserId !== input.coop.actingUserId) {
      blocks.push({
        code: "ownership-denied",
        messagePt: `Apenas o jogador dono de ${input.ownerHero.name} pode realizar o ritual de 24h de novo companheiro animal.`,
      });
    }
    const initiatorUserId = ownerUserId || input.coop.actingUserId;
    const onlineAll = new Set([
      input.coop.actingUserId,
      ...(input.coop.onlineOtherUserIds ?? []),
    ]);
    const readyRecord = input.returnState.coopClockReadiness;
    const readySet = new Set([
      initiatorUserId,
      ...(readyRecord &&
      readyRecord.actionKind === "druid-ritual-24h" &&
      readyRecord.companionId === input.companion.id &&
      readyRecord.saveRevision === input.save.revision
        ? readyRecord.readyUserIds
        : []),
    ]);
    const unreadyOthers = Array.from(onlineAll).filter(
      (uid) => uid !== initiatorUserId && !readySet.has(uid),
    );
    if (unreadyOthers.length > 0) {
      blocks.push({
        code: "coop-clock-readiness-required",
        messagePt:
          "A cerimônia avança +24h no relógio compartilhado do grupo (expirando buffs ativos) e aguarda prontidão dos colegas online.",
      });
    }
  }

  const eligibleSpecies: DruidReplacementSpeciesOption[] = eligibleRaw.map((spec) => {
    const sheet = computeAnimalCompanionSheet(input.ownerHero, {
      speciesId: spec.id,
      knownTricks: [],
      bonusTricks: [],
      feats: [],
      skillRanks: {},
    });
    return {
      speciesId: spec.id,
      labelPt: spec.labelPt,
      sourcePt: spec.sourcePt,
      effectiveDruidLevel: spec.effectiveDruidLevel,
      totalHd: sheet.totalHd,
      maxHp: sheet.maxHp,
      ac: sheet.ac,
      bab: sheet.bab,
      maxBaseTricks: sheet.maxBaseTricks,
      maxBonusTricks: sheet.maxBonusTricks,
      miniId: spec.companionMiniId,
    };
  });

  const legacyAssessment = assessDeathMetadata(
    isDead,
    input.returnState.deathMetadataByCompanionId[input.companion.id] ?? null,
  );
  const legacyNoticePt = legacyAssessment.requiresExplicitValidation
    ? `Nota (D4): ${input.companion.name} está registrado como morto legado. Este ritual cria um NOVO companheiro animal sem alterar os metadados históricos do falecido; após concluir, ${input.companion.name} permanecerá arquivado como morto.`
    : undefined;

  return {
    eligible: blocks.length === 0,
    ownerHeroId: input.ownerHero.id,
    ownerHeroName: input.ownerHero.name,
    druidLevel: summary.druidLevel,
    rangerCompanionContribution: summary.rangerCompanionContribution,
    ritualDurationSeconds: DRUID_REPLACEMENT_RITUAL_SECONDS,
    ritualDurationLabelPt: "24 horas ininterruptas de oração",
    grantsFreeRest: false,
    resetsSlotsOrHp: false,
    eligibleSpecies,
    expiringEffectsPreviewPt: listEffectsExpiringDuringDuration(
      input.save,
      DRUID_REPLACEMENT_RITUAL_SECONDS,
    ),
    blocks,
    ...(legacyNoticePt ? { legacyNoticePt } : {}),
  };
}

/**
 * Executa o Ritual de 24h do Druida de forma pura, determinística e idempotente (Decisão D3):
 * - Cria um NOVO `AnimalCompanionRecord` com `id` distinto e `deathLostHd = 0`, preservando
 *   o companheiro falecido arquivado como `status: "dead"` (`replacedByCompanionId`).
 * - Avança o `journeyClock` em exatos `+86.400s` (ou `interruptedAfterSeconds` em caso de interrupção),
 *   expirando buffs/transformações SEM conceder cura de descanso nem recarregar slots/PV.
 */
export function executeDruidReplacementRitual(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  request: DruidReplacementRitualInput;
  coop?: StoryCompanionReturnCoopOptions;
  timestamp?: string;
}): StoryCompanionReturnExecutionResult {
  const existingKeys = input.save.journeyResources?.settledKeys ?? [];
  if (existingKeys.includes(input.request.ledgerKey)) {
    return {
      save: input.save,
      returnState: input.returnState,
      summaryPt: "Cerimônia de 24h do Druida já liquidada anteriormente (idempotente).",
      ledgerKey: input.request.ledgerKey,
      replayed: true,
    };
  }

  const companion = (input.save.companions ?? []).find(
    (c) => c.id === input.request.companionId,
  );
  if (!companion) throw new Error("Companheiro falecido não encontrado no save.");
  const ownerHero = input.save.party.find((h) => h.id === input.request.ownerHeroId);
  if (!ownerHero || companion.ownerEntityId !== ownerHero.id) {
    throw new Error("Herói dono do companheiro inválido.");
  }

  const evalRes = evaluateDruidReplacementRitual({
    save: input.save,
    returnState: input.returnState,
    companion,
    ownerHero,
    coop: input.coop,
  });
  if (!evalRes.eligible) {
    throw new Error(evalRes.blocks[0]?.messagePt ?? "Ritual de 24h bloqueado.");
  }

  if (!input.request.confirmedSeparateNewAnimal) {
    throw new Error(
      "Confirme explicitamente que o ritual de 24h vincula um NOVO companheiro animal e não ressuscita o companheiro falecido.",
    );
  }

  const trimmedName = input.request.newName.trim();
  if (trimmedName.length < 2 || trimmedName.length > 60) {
    throw new Error("Informe um nome válido (2 a 60 caracteres) para o novo companheiro animal.");
  }
  if (
    trimmedName.toLowerCase() === companion.name.trim().toLowerCase() &&
    !input.request.confirmedDuplicateNameIsNewAnimal
  ) {
    throw new Error(
      `O nome "${trimmedName}" coincide com o companheiro falecido. Confirme explicitamente que se trata de um novo animal (não a ressurreição de ${companion.name}).`,
    );
  }

  const species = getAnimalCompanionSpecies(input.request.newSpeciesId);
  if (!species) {
    throw new Error(`Espécie desconhecida: "${input.request.newSpeciesId}".`);
  }
  const speciesOption = evalRes.eligibleSpecies.find((s) => s.speciesId === species.id);
  if (!speciesOption) {
    throw new Error(
      `${species.labelPt} não é elegível para o nível efetivo de Druida de ${ownerHero.name}.`,
    );
  }

  const knownTricks = [
    ...new Set(input.request.knownTricks.filter((t): t is AnimalCompanionTrickId => VALID_TRICK_SET.has(t))),
  ];
  const bonusTricks = [
    ...new Set(
      input.request.bonusTricks.filter(
        (t): t is AnimalCompanionTrickId => VALID_TRICK_SET.has(t) && !knownTricks.includes(t),
      ),
    ),
  ];
  if (knownTricks.length > speciesOption.maxBaseTricks) {
    throw new Error(
      `Truques treinados (${knownTricks.length}) excedem o teto SRD (${speciesOption.maxBaseTricks}) para ${species.labelPt}.`,
    );
  }
  if (bonusTricks.length > speciesOption.maxBonusTricks) {
    throw new Error(
      `Truques bônus (${bonusTricks.length}) excedem o teto SRD (${speciesOption.maxBonusTricks}) para o nível efetivo de ${ownerHero.name}.`,
    );
  }

  const ts = input.timestamp ?? new Date().toISOString();

  // Caso de interrupção durante a cerimônia de 24h: avança o tempo já decorrido,
  // NÃO cria o novo animal e NÃO concede cura/descanso grátis.
  if (
    typeof input.request.interruptedAfterSeconds === "number" &&
    Number.isFinite(input.request.interruptedAfterSeconds) &&
    input.request.interruptedAfterSeconds > 0 &&
    input.request.interruptedAfterSeconds < DRUID_REPLACEMENT_RITUAL_SECONDS
  ) {
    const elapsed = Math.floor(input.request.interruptedAfterSeconds);
    const hours = Math.max(1, Math.floor(elapsed / 3600));
    const interruptSummary = `A cerimônia de 24h de ${ownerHero.name} foi interrompida após ${hours}h; nenhum novo companheiro foi vinculado (tempo decorrido preservado no relógio).`;
    const saveAfterInterrupt = advanceJourneyGameTime(
      {
        ...input.save,
        journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
        journeyClock: input.save.journeyClock ?? createInitialJourneyClock(),
        journeyResources: input.save.journeyResources ?? createInitialJourneyResources(),
      },
      elapsed,
      ts,
      {
        ledgerKey: input.request.ledgerKey,
        ledgerKind: "out-of-combat",
        summaryPt: interruptSummary,
      },
    );
    return {
      save: {
        ...saveAfterInterrupt,
        revision: saveAfterInterrupt.revision + 1,
        updatedAt: ts,
      },
      returnState: structuredClone(input.returnState),
      summaryPt: interruptSummary,
      ledgerKey: input.request.ledgerKey,
      replayed: false,
    };
  }

  const newCompanionId = storyReplacementCompanionId(
    ownerHero.id,
    companion.id,
    input.request.ledgerKey,
  );

  const draftNew: AnimalCompanionRecord = {
    id: newCompanionId,
    ownerContext: "character",
    ownerEntityId: ownerHero.id,
    ownerUserId: ownerHero.ownerId ?? companion.ownerUserId,
    kind: "animal-companion",
    name: trimmedName,
    speciesId: species.id,
    miniId: species.companionMiniId,
    status: "active",
    knownTricks: knownTricks.length > 0 ? knownTricks : ["attack", "defend", "heel"],
    bonusTricks,
    feats: [],
    skillRanks: {},
    bardingArmorId: null,
    vitals: {
      currentHp: 1,
      maxHp: 1,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: ts,
    },
    revision: 1,
    createdAt: ts,
    updatedAt: ts,
  };
  const computedSheet = computeAnimalCompanionSheet(ownerHero, draftNew);
  draftNew.vitals.currentHp = computedSheet.maxHp;
  draftNew.vitals.maxHp = computedSheet.maxHp;

  const summaryPt = `${ownerHero.name} concluiu a cerimônia de 24h ininterruptas de oração e vinculou um novo companheiro animal: ${draftNew.name} (${species.labelPt}, ${computedSheet.totalHd} DV, ${computedSheet.maxHp}/${computedSheet.maxHp} PV). ${companion.name} permanece arquivado como morto (sem descanso gratuito de grupo).`;

  // Avança +24h no relógio SEM chamar rest.ts e SEM resetar PV/slots de nenhum herói (Decisão D3)
  const saveAfterTime = advanceJourneyGameTime(
    {
      ...input.save,
      journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
      journeyClock: input.save.journeyClock ?? createInitialJourneyClock(),
      journeyResources: input.save.journeyResources ?? createInitialJourneyResources(),
    },
    DRUID_REPLACEMENT_RITUAL_SECONDS,
    ts,
    {
      ledgerKey: input.request.ledgerKey,
      ledgerKind: "out-of-combat",
      summaryPt,
    },
  );

  // Revalida consciência do Druida após o avanço de 24h (ex.: efeito de PV bônus expirado fatalmente)
  if (!canHeroActConsciously(ownerHero, saveAfterTime.partyVitals?.[ownerHero.id])) {
    throw new Error(
      `${ownerHero.name} perdeu a consciência durante as 24h da cerimônia (efeito de PV bônus expirou); o ritual falhou sem vincular novo companheiro.`,
    );
  }

  // Preserva o animal falecido arquivado (`status: "dead"`) e adiciona o novo companheiro ativo
  const nextCompanions: AnimalCompanionRecord[] = [
    ...(saveAfterTime.companions ?? []).map((c) => structuredClone(c)),
    draftNew,
  ];

  const nextResources = saveAfterTime.journeyResources
    ? {
        ...saveAfterTime.journeyResources,
        prepByHero: clearAuthoritativePrepWindows(saveAfterTime.journeyResources.prepByHero, {
          heroId: ownerHero.id,
          tradition: "both",
        }),
      }
    : createInitialJourneyResources();

  const nextReturnState = structuredClone(input.returnState);
  nextReturnState.deathMetadataByCompanionId[companion.id] = {
    ...(nextReturnState.deathMetadataByCompanionId[companion.id] ?? {}),
    replacedByCompanionId: draftNew.id,
  };
  nextReturnState.deathMetadataByCompanionId[draftNew.id] = {
    replacesCompanionId: companion.id,
    deathLostHd: 0,
    deathLostCon: 0,
  };
  delete nextReturnState.coopClockReadiness;

  return {
    save: {
      ...saveAfterTime,
      journeyResources: nextResources,
      companions: nextCompanions,
      companionReturnState: nextReturnState,
      revision: saveAfterTime.revision + 1,
      updatedAt: ts,
    },
    returnState: nextReturnState,
    summaryPt,
    ledgerKey: input.request.ledgerKey,
    replayed: false,
    createdCompanion: draftNew,
  };
}
