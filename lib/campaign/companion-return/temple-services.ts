import { isCompanionOfficiallyDead, type AnimalCompanionRecord } from "@/lib/rules/companions";
import {
  assessDeathMetadata,
  createPhysicalDiamondInstance,
  evaluateCompanionResurrectionPenalty,
  evaluateResurrectionDeadline,
  evaluateResurrectionMaterialComponents,
  getCanonicalDiamondCatalogItem,
  P5_RESURRECTION_SPECS,
  type DeathMetadataRecord,
} from "@/lib/rules/spells/p5-resurrection";
import type { CharacterBuild } from "@/lib/rules/types";
import { canPreparePartyOutOfCombat } from "../out-of-combat";
import {
  advanceJourneyGameTime,
  createInitialJourneyClock,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
} from "../journey-resources";
import type { CampaignSaveV1 } from "../types";
import {
  GENTLE_REPOSE_TEMPLE_CL,
  type StoryCompanionReturnCoopOptions,
  type StoryCompanionReturnExecutionResult,
  type StoryCompanionReturnState,
  type StoryTempleEvaluationResult,
  type StoryTempleSanctuarySpec,
  type StoryTempleServiceOption,
} from "./types";

const HOUR = 3_600;

/**
 * Geografia declarativa de acesso a santuários e templos em Valdória (Decisão D2).
 * Regras rígidas: ZERO teleporte, ZERO revive gratuito, viagem somada ao `journeyClock`
 * ANTES de validar o prazo SRD `1 dia/NC`, e bloqueio total em isolamento/cerco/abismo (Cap. 9–12).
 */
export const STORY_TEMPLE_ACCESS_BY_CHAPTER: Readonly<
  Record<string, StoryTempleSanctuarySpec>
> = {
  "ch01-caravana-perdida": {
    chapterId: "ch01-caravana-perdida",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 4 * HOUR,
    roundTripTravelLabelPt: "4h (ida e volta pela estrada)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt: "Estrada aberta até os portões de Valdória; deslocamento de 4h ida e volta.",
  },
  "ch02-moinho-abandonado": {
    chapterId: "ch02-moinho-abandonado",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 6 * HOUR,
    roundTripTravelLabelPt: "6h (ida e volta da Colina do Moinho)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt: "Retorno viável da Colina do Moinho até Valdória em 6h ida e volta.",
  },
  "ch03-minas-de-cobre": {
    chapterId: "ch03-minas-de-cobre",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 12 * HOUR,
    roundTripTravelLabelPt: "12h (ida e volta das Minas de Cobre)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt: "Exige sair das galerias e marchar de volta a Valdória (12h ida e volta).",
  },
  "ch04-cripta-sem-descanso": {
    chapterId: "ch04-cripta-sem-descanso",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 12 * HOUR,
    roundTripTravelLabelPt: "12h (ida e volta das Catacumbas do Vale)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    localLowCircleService: {
      npcNamePt: "Irmã Celina, Guardiã dos Nomes",
      casterLevel: GENTLE_REPOSE_TEMPLE_CL,
      maxCircle: 2,
      travelSeconds: 1 * HOUR,
      travelLabelPt: "1h (capela do cemitério)",
    },
    narrativeNotePt:
      "Irmã Celina oferece apenas Repouso Tranquilo (2º círculo, 60 PO) no local; Reviver os Mortos (5º) exige retorno ao Templo Principal de Valdória (12h).",
  },
  "ch05-ponte-dos-exilados": {
    chapterId: "ch05-ponte-dos-exilados",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 24 * HOUR,
    roundTripTravelLabelPt: "24h (ida e volta da Travessia do Rio Cinzento)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt: "Marcha longa até Valdória e retorno à Ponte dos Exilados (24h no relógio).",
  },
  "ch06-floresta-esquecida": {
    chapterId: "ch06-floresta-esquecida",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 24 * HOUR,
    roundTripTravelLabelPt: "24h (ida e volta da Mata Antiga)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt:
      "O curandeiro Nilo é herbalista e não conjura Reviver os Mortos; o serviço exige retorno ao Templo Principal de Valdória (24h).",
  },
  "ch07-desfiladeiro": {
    chapterId: "ch07-desfiladeiro",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 36 * HOUR,
    roundTripTravelLabelPt: "36h (ida e volta da Garganta de Pedra)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt: "Travessia extensa do desfiladeiro até Valdória (36h ida e volta).",
  },
  "ch08-torre-de-racha-pedra": {
    chapterId: "ch08-torre-de-racha-pedra",
    accessible: true,
    sanctuaryId: "valdoria-main-temple",
    sanctuaryNamePt: "Templo Principal de Valdória",
    npcClericNamePt: "Alto Sacerdote de Valdória",
    npcCasterLevel: 9,
    maxServiceSpellCircle: 5,
    roundTripTravelSeconds: 48 * HOUR,
    roundTripTravelLabelPt: "48h (ida e volta da Fortaleza da Serra)",
    canSupplyDiamondsForGold: true,
    canSellPhysicalDiamonds: true,
    narrativeNotePt: "Retorno de 2 dias completos da serra até Valdória (48h no relógio).",
  },
  "ch09-passagem-inundada": {
    chapterId: "ch09-passagem-inundada",
    accessible: false,
    npcCasterLevel: 0,
    maxServiceSpellCircle: 0,
    roundTripTravelSeconds: 0,
    roundTripTravelLabelPt: "Indisponível",
    canSupplyDiamondsForGold: false,
    canSellPhysicalDiamonds: false,
    narrativeNotePt: "Grupo isolado nos Aquedutos Submersos a caminho da cidade sitiada.",
    blockedReasonPt:
      "Sem acesso a templo nos Aquedutos Submersos (sem teleporte; retorne à superfície ou use recursos do próprio grupo).",
  },
  "ch10-cidade-sitiada": {
    chapterId: "ch10-cidade-sitiada",
    accessible: false,
    npcCasterLevel: 0,
    maxServiceSpellCircle: 0,
    roundTripTravelSeconds: 0,
    roundTripTravelLabelPt: "Indisponível",
    canSupplyDiamondsForGold: false,
    canSellPhysicalDiamonds: false,
    narrativeNotePt: "Valdória está sob cerco ativo; santuários fechados e sob ataque.",
    blockedReasonPt:
      "Valdória está sob cerco ativo no Capítulo 10 — serviços clericais de templo estão bloqueados até o cerco ser rompido.",
  },
  "ch11-ultimo-sineiro": {
    chapterId: "ch11-ultimo-sineiro",
    accessible: false,
    npcCasterLevel: 0,
    maxServiceSpellCircle: 0,
    roundTripTravelSeconds: 0,
    roundTripTravelLabelPt: "Indisponível",
    canSupplyDiamondsForGold: false,
    canSellPhysicalDiamonds: false,
    narrativeNotePt: "Crise ativa no Campanário de Bronze.",
    blockedReasonPt:
      "Sem serviço de templo durante a ascensão ao Campanário de Bronze (Capítulo 11).",
  },
  "ch12-coracao-do-abismo": {
    chapterId: "ch12-coracao-do-abismo",
    accessible: false,
    npcCasterLevel: 0,
    maxServiceSpellCircle: 0,
    roundTripTravelSeconds: 0,
    roundTripTravelLabelPt: "Indisponível",
    canSupplyDiamondsForGold: false,
    canSellPhysicalDiamonds: false,
    narrativeNotePt: "Fenda subterrânea abaixo dos alicerces de Valdória.",
    blockedReasonPt:
      "Sem acesso a templo na Fenda Sob Valdória (Capítulo 12 — sem teleporte).",
  },
};

export function getStoryTempleAccessForChapter(chapterId: string): StoryTempleSanctuarySpec {
  return (
    STORY_TEMPLE_ACCESS_BY_CHAPTER[chapterId] ?? {
      chapterId,
      accessible: false,
      npcCasterLevel: 0,
      maxServiceSpellCircle: 0,
      roundTripTravelSeconds: 0,
      roundTripTravelLabelPt: "Indisponível",
      canSupplyDiamondsForGold: false,
      canSellPhysicalDiamonds: false,
      narrativeNotePt: "Capítulo sem santuário registrado.",
      blockedReasonPt: "Nenhum templo elegível está acessível neste estágio da história.",
    }
  );
}

export function getAuthorizedPayerBuilds(
  save: CampaignSaveV1,
  ownerHeroId: string,
  coop?: StoryCompanionReturnCoopOptions,
): CharacterBuild[] {
  if (!coop) return [...save.party];
  const allowedUsers = new Set<string>([
    coop.actingUserId,
    ...(coop.authorizedPayerUserIds ?? []),
  ]);
  return save.party.filter(
    (hero) => hero.id === ownerHeroId || (hero.ownerId ? allowedUsers.has(hero.ownerId) : false),
  );
}

/**
 * Avalia elegibilidade completa de serviço narrativo de templo (D2) para um companheiro morto.
 * - Respeita D4: bloqueia se metadados de morte legada ainda não foram validados explicitamente.
 * - Respeita D1/D2: soma viagem no relógio ANTES de validar prazo SRD `1 dia/NC`, cobra preço real
 *   (`450 PO` + `5.000 PO` diamantes = `5.450 PO` para Reviver os Mortos CL 9; `60 PO` para Repouso Tranquilo CL 3).
 */
export function evaluateStoryTempleService(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  companion: AnimalCompanionRecord;
  ownerHero: CharacterBuild;
  ownerHasOtherActiveCompanion: boolean;
  coop?: StoryCompanionReturnCoopOptions;
}): StoryTempleEvaluationResult {
  const sanctuary = getStoryTempleAccessForChapter(input.save.activeChapterId);
  const globalBlocks: Array<{ code: string; messagePt: string }> = [];

  const canPrep =
    canPreparePartyOutOfCombat(input.save) && !input.save.activeCamp && !input.save.dynamicCamp;
  if (!canPrep) {
    globalBlocks.push({
      code: "out-of-combat-blocked",
      messagePt:
        "Serviços de templo só podem ser acessados fora de combate ativo, sem acampamento/ameaça ou rolagens pendentes.",
    });
  }

  if (!sanctuary.accessible) {
    globalBlocks.push({
      code: "temple-inaccessible-chapter",
      messagePt:
        sanctuary.blockedReasonPt ??
        "Nenhum templo elegível está acessível neste ponto da história (sem teleporte).",
    });
  }

  const isDead =
    input.companion.status === "dead" || isCompanionOfficiallyDead(input.companion.vitals);
  if (!isDead) {
    globalBlocks.push({
      code: "target-not-dead",
      messagePt: `${input.companion.name} não está morto.`,
    });
  }

  const metadata: DeathMetadataRecord | null =
    input.returnState.deathMetadataByCompanionId[input.companion.id] ?? null;
  const legacy = assessDeathMetadata(isDead, metadata);
  if (legacy.requiresExplicitValidation) {
    globalBlocks.push({
      code: "legacy-death-metadata-unverified",
      messagePt: legacy.summaryPt,
    });
  }

  if (input.coop) {
    const ownerUserId = input.companion.ownerUserId || input.ownerHero.ownerId;
    if (ownerUserId && ownerUserId !== input.coop.actingUserId) {
      globalBlocks.push({
        code: "ownership-denied",
        messagePt: `Apenas o jogador dono de ${input.ownerHero.name} pode contratar serviço de templo para ${input.companion.name}.`,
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
      readyRecord.actionKind === "temple-travel" &&
      readyRecord.companionId === input.companion.id &&
      readyRecord.saveRevision === input.save.revision
        ? readyRecord.readyUserIds
        : []),
    ]);
    const unreadyOthers = Array.from(onlineAll).filter(
      (uid) => uid !== initiatorUserId && !readySet.has(uid),
    );
    if (unreadyOthers.length > 0 && sanctuary.roundTripTravelSeconds > 0) {
      globalBlocks.push({
        code: "coop-travel-readiness-required",
        messagePt: `A viagem ao templo (${sanctuary.roundTripTravelLabelPt}) avança o relógio do grupo e aguarda prontidão dos colegas online.`,
      });
    }
  }

  const payers = getAuthorizedPayerBuilds(input.save, input.ownerHero.id, input.coop);
  const availablePartyGoldCp = payers.reduce(
    (sum, hero) => sum + Math.max(0, Math.floor(hero.goldCp ?? 0)),
    0,
  );
  const clock = input.save.journeyClock ?? createInitialJourneyClock();
  const services: StoryTempleServiceOption[] = [];

  // 1) Serviço principal: Reviver os Mortos (Clérigo NPC NC 9, 5º círculo)
  if (sanctuary.accessible && sanctuary.maxServiceSpellCircle >= 5) {
    const spec = P5_RESURRECTION_SPECS["raise-dead"];
    const serviceFeeCp = sanctuary.npcCasterLevel * spec.clericCircle * 1_000; // CL × 5 × 10 PO em cp
    const materialCostCp = spec.diamondCostCp;
    const totalGoldOnlyCostCp = serviceFeeCp + materialCostCp;
    const diamondCheck = evaluateResurrectionMaterialComponents("raise-dead", payers);
    const canPayWithOwnDiamonds =
      diamondCheck.hasSufficientDiamonds && availablePartyGoldCp >= serviceFeeCp;
    const canPayAllInGold =
      sanctuary.canSupplyDiamondsForGold && availablePartyGoldCp >= totalGoldOnlyCostCp;
    const shortfallGoldOnlyCp = Math.max(0, totalGoldOnlyCostCp - availablePartyGoldCp);

    const serviceBlocks: Array<{ code: string; messagePt: string }> = [...globalBlocks];

    if (input.ownerHasOtherActiveCompanion) {
      serviceBlocks.push({
        code: "owner-already-has-active-companion",
        messagePt: `${input.ownerHero.name} já possui outro companheiro animal ativo. Libere o atual antes de reviver ${input.companion.name}.`,
      });
    }

    if (!legacy.requiresExplicitValidation && metadata) {
      if (metadata.deathCause === "death-effect") {
        serviceBlocks.push({
          code: "cause-death-effect",
          messagePt:
            "O Templo Principal de Valdória (NC 9) oferece até Reviver os Mortos (5º), que não funciona em morte por efeito de morte (exige Ressurreição 7º).",
        });
      }
      if (metadata.deathCause === "turned-undead") {
        serviceBlocks.push({
          code: "cause-turned-undead",
          messagePt: "Reviver os Mortos (5º) não funciona em criatura transformada em morto-vivo.",
        });
      }
      if (metadata.deathCause === "old-age") {
        serviceBlocks.push({
          code: "cause-old-age",
          messagePt: "Reviver os Mortos (5º) não funciona em morte por velhice.",
        });
      }
      if (metadata.deathCause === "disintegrate" || metadata.bodyState !== "whole") {
        serviceBlocks.push({
          code: metadata.bodyState === "left-behind" ? "body-left-behind" : "body-not-whole",
          messagePt: `O serviço de Reviver os Mortos (5º) exige levar o corpo inteiro ao templo (estado atual: ${metadata.bodyState}).`,
        });
      }
    }

    const totalClockDeltaSeconds = sanctuary.roundTripTravelSeconds + spec.castingTimeSeconds;
    const deadline = evaluateResurrectionDeadline({
      spellId: "raise-dead",
      casterLevel: sanctuary.npcCasterLevel,
      currentElapsedSeconds: clock.elapsedSeconds,
      metadata,
      additionalDelaySeconds: totalClockDeltaSeconds,
    });
    if (deadline.evaluated && !deadline.withinLimit) {
      serviceBlocks.push({
        code: "time-limit-exceeded-after-travel",
        messagePt: `Somando a viagem (${sanctuary.roundTripTravelLabelPt}), o prazo de ${sanctuary.npcCasterLevel} dias (NC ${sanctuary.npcCasterLevel}) é excedido. ${deadline.summaryPt}`,
      });
    }

    if (!canPayWithOwnDiamonds && !canPayAllInGold) {
      const availGp = Math.floor(availablePartyGoldCp / 100);
      const totalGp = Math.floor(totalGoldOnlyCostCp / 100);
      const missGp = Math.ceil(shortfallGoldOnlyCp / 100);
      serviceBlocks.push({
        code: "insufficient-funds",
        messagePt: `Serviço de Reviver os Mortos no templo exige ${totalGp.toLocaleString("pt-BR")} PO (${Math.floor(serviceFeeCp / 100)} PO de honorário + 5.000 PO de diamantes). Saldo autorizado: ${availGp.toLocaleString("pt-BR")} PO — faltam ${missGp.toLocaleString("pt-BR")} PO.`,
      });
    }

    let penaltyPreview = null;
    try {
      penaltyPreview = evaluateCompanionResurrectionPenalty({
        ownerBuild: input.ownerHero,
        companion: input.companion,
        deathMetadata: metadata,
        spellId: "raise-dead",
      });
      if (!penaltyPreview.survivable && penaltyPreview.blockReason) {
        serviceBlocks.push(penaltyPreview.blockReason);
      }
    } catch (err) {
      serviceBlocks.push({
        code: "creature-type-ineligible",
        messagePt: err instanceof Error ? err.message : "Companheiro inelegível.",
      });
    }

    services.push({
      serviceKind: "raise-dead",
      labelPt: `Reviver os Mortos (5º · NC ${sanctuary.npcCasterLevel})`,
      npcNamePt: sanctuary.npcClericNamePt ?? "Sacerdote do Templo",
      sanctuaryNamePt: sanctuary.sanctuaryNamePt ?? "Templo",
      npcCasterLevel: sanctuary.npcCasterLevel,
      travelSeconds: sanctuary.roundTripTravelSeconds,
      castingTimeSeconds: spec.castingTimeSeconds,
      totalClockDeltaSeconds,
      serviceFeeCp,
      materialCostCp,
      totalGoldOnlyCostCp,
      canPayWithOwnDiamonds,
      ownDiamondConsumptions: diamondCheck.plannedDiamondConsumptions,
      canPayAllInGold,
      availablePartyGoldCp,
      shortfallGoldOnlyCp,
      eligible: serviceBlocks.length === 0,
      blocks: serviceBlocks,
      penaltyPreview,
    });
  }

  // 2) Serviço auxiliar: Repouso Tranquilo (2º círculo · CL 3 · 60 PO) para preservar o cadáver no Cap. 4 ou Templo
  if (sanctuary.accessible && (sanctuary.localLowCircleService || sanctuary.maxServiceSpellCircle >= 2)) {
    const local = sanctuary.localLowCircleService;
    const travelSeconds = local ? local.travelSeconds : sanctuary.roundTripTravelSeconds;
    const npcNamePt = local ? local.npcNamePt : (sanctuary.npcClericNamePt ?? "Sacerdote");
    const npcCl = local ? local.casterLevel : GENTLE_REPOSE_TEMPLE_CL;
    const feeCp = npcCl * 2 * 1_000; // CL × 2 × 10 PO = 60 PO em CL 3
    const reposeBlocks: Array<{ code: string; messagePt: string }> = [...globalBlocks];

    if (!legacy.requiresExplicitValidation && metadata && metadata.bodyState === "left-behind") {
      reposeBlocks.push({
        code: "body-left-behind",
        messagePt: "Repouso Tranquilo (Toque) exige levar o corpo/restos mortais ao sacerdote.",
      });
    }
    if (availablePartyGoldCp < feeCp) {
      reposeBlocks.push({
        code: "insufficient-funds",
        messagePt: `Repouso Tranquilo exige ${Math.floor(feeCp / 100)} PO (saldo disponível: ${Math.floor(availablePartyGoldCp / 100)} PO).`,
      });
    }

    services.push({
      serviceKind: "gentle-repose",
      labelPt: `Repouso Tranquilo (2º · NC ${npcCl} · pausa decomposição por ${npcCl} dias)`,
      npcNamePt,
      sanctuaryNamePt: local ? "Capela do Cemitério de Valdória" : (sanctuary.sanctuaryNamePt ?? "Templo"),
      npcCasterLevel: npcCl,
      travelSeconds,
      castingTimeSeconds: 6,
      totalClockDeltaSeconds: travelSeconds + 6,
      serviceFeeCp: feeCp,
      materialCostCp: 0,
      totalGoldOnlyCostCp: feeCp,
      canPayWithOwnDiamonds: false,
      ownDiamondConsumptions: [],
      canPayAllInGold: availablePartyGoldCp >= feeCp,
      availablePartyGoldCp,
      shortfallGoldOnlyCp: Math.max(0, feeCp - availablePartyGoldCp),
      eligible: reposeBlocks.length === 0,
      blocks: reposeBlocks,
      penaltyPreview: null,
    });
  }

  const canBuyPhysicalDiamonds =
    sanctuary.accessible &&
    sanctuary.canSellPhysicalDiamonds &&
    canPrep &&
    globalBlocks.every(
      (b) =>
        b.code === "legacy-death-metadata-unverified" ||
        b.code === "target-not-dead" ||
        b.code === "ownership-denied" ||
        b.code === "coop-travel-readiness-required",
    );

  return {
    chapterId: input.save.activeChapterId,
    sanctuary,
    eligible: services.some((s) => s.eligible),
    services,
    canBuyPhysicalDiamonds,
    ...(!canBuyPhysicalDiamonds
      ? {
          diamondPurchaseBlockedReasonPt:
            sanctuary.blockedReasonPt ??
            globalBlocks[0]?.messagePt ??
            "Compra de diamantes indisponível neste local.",
        }
      : {}),
    blocks: globalBlocks,
  };
}

/**
 * Debita deterministicamente `amountCp` de ouro real das cópias dos heróis autorizados,
 * priorizando o herói principal (`primaryPayerHeroId`) e falhando se faltar 1 único cobre.
 */
export function debitGoldCpFromPartyCopies(
  party: readonly CharacterBuild[],
  primaryPayerHeroId: string,
  allowedPayerHeroIds: ReadonlySet<string>,
  amountCp: number,
): CharacterBuild[] {
  const required = Math.max(0, Math.floor(amountCp));
  if (required === 0) return party.map((h) => structuredClone(h));

  const orderedIds = [
    primaryPayerHeroId,
    ...party.map((h) => h.id).filter((id) => id !== primaryPayerHeroId),
  ].filter((id) => allowedPayerHeroIds.has(id));

  const totalAvailable = party
    .filter((h) => allowedPayerHeroIds.has(h.id))
    .reduce((sum, h) => sum + Math.max(0, Math.floor(h.goldCp ?? 0)), 0);
  if (totalAvailable < required) {
    throw new Error(
      `Ouro insuficiente nas cópias autorizadas (${Math.floor(totalAvailable / 100)} PO < ${Math.floor(required / 100)} PO).`,
    );
  }

  let remaining = required;
  const debits = new Map<string, number>();
  for (const id of orderedIds) {
    if (remaining <= 0) break;
    const hero = party.find((h) => h.id === id);
    if (!hero) continue;
    const avail = Math.max(0, Math.floor(hero.goldCp ?? 0));
    const take = Math.min(avail, remaining);
    if (take > 0) {
      debits.set(id, take);
      remaining -= take;
    }
  }

  return party.map((hero) => {
    const take = debits.get(hero.id) ?? 0;
    if (take <= 0) return structuredClone(hero);
    const cloned = structuredClone(hero);
    cloned.goldCp = Math.max(0, Math.floor(cloned.goldCp ?? 0) - take);
    return cloned;
  });
}

/**
 * Permite adquirir diamantes físicos em um santuário elegível (Decisão D1 + D2),
 * cobrando integralmente o preço SRD em `goldCp` + avançando o `journeyClock` pela viagem real.
 * Nunca converte ouro automaticamente na masmorra nem altera fichas globais.
 */
export function executeSanctuaryDiamondPurchase(input: {
  save: CampaignSaveV1;
  returnState: StoryCompanionReturnState;
  buyerHeroId: string;
  diamondItemId: "diamond-500gp" | "diamond-1000gp" | "diamond-5000gp" | "diamond-10000gp";
  quantity: number;
  ledgerKey: string;
  coop?: StoryCompanionReturnCoopOptions;
  timestamp?: string;
}): StoryCompanionReturnExecutionResult {
  const existingKeys = input.save.journeyResources?.settledKeys ?? [];
  if (existingKeys.includes(input.ledgerKey)) {
    return {
      save: input.save,
      returnState: input.returnState,
      summaryPt: "Compra de diamantes já liquidada anteriormente (idempotente).",
      ledgerKey: input.ledgerKey,
      replayed: true,
    };
  }

  const sanctuary = getStoryTempleAccessForChapter(input.save.activeChapterId);
  if (!sanctuary.accessible || !sanctuary.canSellPhysicalDiamonds) {
    throw new Error(
      sanctuary.blockedReasonPt ?? "Não há santuário ou mercador de diamantes acessível neste capítulo.",
    );
  }
  if (
    !canPreparePartyOutOfCombat(input.save) ||
    Boolean(input.save.activeCamp) ||
    Boolean(input.save.dynamicCamp)
  ) {
    throw new Error("Compra de diamantes só é permitida fora de combate e sem incidentes pendentes.");
  }

  const buyer = input.save.party.find((h) => h.id === input.buyerHeroId);
  if (!buyer) throw new Error("Herói comprador não encontrado no grupo.");
  if (input.coop && buyer.ownerId && buyer.ownerId !== input.coop.actingUserId) {
    throw new Error("Apenas o dono do herói pode gastar ouro para comprar diamantes.");
  }

  const catalogItem = getCanonicalDiamondCatalogItem(input.diamondItemId);
  if (!catalogItem || !catalogItem.eligibleForResurrection) {
    throw new Error(`Item de diamante inválido: ${input.diamondItemId}`);
  }
  const qty = Math.max(1, Math.floor(input.quantity));
  const totalCostCp = catalogItem.priceCp * qty;
  const ts = input.timestamp ?? new Date().toISOString();

  const payers = getAuthorizedPayerBuilds(input.save, buyer.id, input.coop);
  const allowedIds = new Set(payers.map((h) => h.id));
  const partyAfterGold = debitGoldCpFromPartyCopies(
    input.save.party,
    buyer.id,
    allowedIds,
    totalCostCp,
  );

  const instanceId = `story_diamond_${input.ledgerKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40)}`;
  const diamondInst = createPhysicalDiamondInstance({
    instanceId,
    itemId: input.diamondItemId,
    quantity: qty,
    origin: "shop",
  });

  const nextParty = partyAfterGold.map((hero) => {
    if (hero.id !== buyer.id) return hero;
    return {
      ...hero,
      inventoryInstances: [...(hero.inventoryInstances ?? []), diamondInst],
    };
  });

  const summaryPt = `${buyer.name} adquiriu ${qty}× ${catalogItem.namePt} (${Math.floor(totalCostCp / 100).toLocaleString("pt-BR")} PO) em ${sanctuary.sanctuaryNamePt} (${sanctuary.roundTripTravelLabelPt}).`;
  const saveAfterTime = advanceJourneyGameTime(
    {
      ...input.save,
      journeyResourcesVersion: input.save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
      journeyResources: input.save.journeyResources ?? createInitialJourneyResources(),
      party: nextParty,
    },
    sanctuary.roundTripTravelSeconds,
    ts,
    {
      ledgerKey: input.ledgerKey,
      ledgerKind: "travel",
      summaryPt,
    },
  );

  const nextReturnState = structuredClone(input.returnState);
  return {
    save: {
      ...saveAfterTime,
      companionReturnState: nextReturnState,
      revision: saveAfterTime.revision + 1,
      updatedAt: ts,
    },
    returnState: nextReturnState,
    summaryPt,
    ledgerKey: input.ledgerKey,
    replayed: false,
  };
}
