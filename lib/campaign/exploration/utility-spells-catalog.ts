import { parseScrollItemId } from "@/lib/rules/anyspell";
import type { CharacterBuild } from "@/lib/rules/types";
import { CH01_COMPLETE_STAGE_ID } from "./catalog";
import type {
  ContaminatedOwnSupplyRecord,
  ExplorationSceneInscriptionSpec,
  ExplorationSceneSupplySpec,
  ExplorationUtilitySceneProfile,
} from "./utility-spells-types";

export const READ_MAGIC_PRISM_FOCUS_ITEM_IDS: ReadonlySet<string> = new Set([
  "crystal-prism",
  "mineral-prism",
  "read-magic-prism",
  /** SRD 3.5 PHB p. 130: bolsa de componentes inclui focos sem custo listado em PO que caibam na bolsa. */
  "spell-component-pouch",
]);

/**
 * Itens reais do catálogo SRD (`goods.json`) reconhecidos como comida ou água não-mágica.
 * Só podem ser purificados automaticamente se houver marcação explícita de contaminação e volume conhecido;
 * caso contrário exigem fluxo manual/adjudicação honesta (jamais simular inventário ou contaminação).
 */
export const REAL_FOOD_OR_WATER_CATALOG_IDS: Readonly<
  Record<string, { labelPt: string; category: "contaminated-food" | "contaminated-water"; volumeCubicFeet: number }>
> = {
  waterskin: { labelPt: "Odre de água", category: "contaminated-water", volumeCubicFeet: 0.063 }, // ~0,5 galão
  rations: { labelPt: "Rações de viagem (1 dia)", category: "contaminated-food", volumeCubicFeet: 0.05 },
  "bread-per-loaf": { labelPt: "Pão", category: "contaminated-food", volumeCubicFeet: 0.04 },
  "cheese-hunk-of": { labelPt: "Pedaço de queijo", category: "contaminated-food", volumeCubicFeet: 0.03 },
  "meat-chunk-of": { labelPt: "Pedaço de carne", category: "contaminated-food", volumeCubicFeet: 0.04 },
  ale: { labelPt: "Cerveja comum", category: "contaminated-water", volumeCubicFeet: 0.125 }, // ~1 galão
  wine: { labelPt: "Vinho comum", category: "contaminated-water", volumeCubicFeet: 0.03 },
};

export function makeExplorationLocationKey(chapterId: string, stageId: string): string {
  return `${chapterId}:${stageId}`;
}

/**
 * Perfis autoritativos server-side de auras, barreiras, inscrições e suprimentos reais
 * para estágios existentes da campanha de Valdória.
 * Estágios sem entrada aqui são mundanos (Detectar Magia reporta ausência de auras;
 * Ler Magias e Purificar exigem item próprio do conjurador ou fluxo manual honesto).
 */
export const EXPLORATION_UTILITY_SCENE_PROFILES: Readonly<
  Record<string, ExplorationUtilitySceneProfile>
> = {
  [makeExplorationLocationKey("ch01-caravana-perdida", CH01_COMPLETE_STAGE_ID)]: {
    chapterId: "ch01-caravana-perdida",
    stageId: CH01_COMPLETE_STAGE_ID,
    defaultCasterPosition: { x: 2, y: 2, elevationFeet: 0 },
    auras: [],
    inscriptions: [],
    supplies: [],
  },

  [makeExplorationLocationKey("ch04-cripta-sem-descanso", "crypt-riddle")]: {
    chapterId: "ch04-cripta-sem-descanso",
    stageId: "crypt-riddle",
    defaultCasterPosition: { x: 2, y: 2, elevationFeet: 0 },
    auras: [
      {
        candidateId: "crypt-seal-ward-aura",
        accessScope: "authorized-cone-visible",
        position: { x: 6, y: 2, elevationFeet: 0 }, // 20 pés a leste (0°)
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Selo gravado na laje leste (6 m)",
        source: {
          kind: "functioning-spell",
          spellLevel: 3, // faint, Spellcraft DC 18
          school: "abjuration",
          gmLabelPt: "Selo de proteção rúnica da cripta",
        },
      },
      {
        candidateId: "crypt-reliquary-wood-chest",
        accessScope: "authorized-behind-thin-barrier",
        position: { x: 4, y: 3, elevationFeet: 0 }, // dentro do cone leste, dentro de cofre de madeira fina
        hasLineOfEffect: true,
        inLineOfSight: false,
        barriers: [{ id: "crypt-wood-lid", material: "wood", thicknessInches: 2, labelPt: "Tampa de carvalho (2\")" }],
        authorizedLocationLabelPt: "Cofre fechado junto ao nicho sudeste",
        source: {
          kind: "magic-item",
          itemCasterLevel: 7, // moderate, DC 18 (sem LoS -> escola indisponível)
          school: "necromancy",
          gmLabelPt: "Relicário necromântico selado no cofre",
        },
      },
      {
        candidateId: "crypt-lead-vault-secret",
        accessScope: "authorized-cone-visible",
        position: { x: 7, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: false,
        barriers: [{ id: "crypt-lead-lining", material: "lead", thicknessInches: 0.1, labelPt: "Revestimento de chumbo" }],
        authorizedLocationLabelPt: "Câmara selada leste",
        source: {
          kind: "magic-item",
          itemCasterLevel: 15, // strong, mas BLOQUEADA por chumbo!
          school: "necromancy",
          gmLabelPt: "Ossuário oculto atrás de folha de chumbo",
        },
      },
      {
        candidateId: "crypt-fog-hidden-stalker",
        accessScope: "fog-unexplored",
        position: { x: 8, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: false,
        authorizedLocationLabelPt: "Corredor não explorado",
        source: {
          kind: "functioning-spell",
          spellLevel: 6,
          school: "illusion",
          gmLabelPt: "Ameaça oculta em setor sob névoa",
        },
      },
    ],
    inscriptions: [
      {
        inscriptionId: "crypt-rite-slab-inscription",
        objectLabelPt: "Inscrição mágica na laje do rito",
        kind: "book-or-weapon-inscription",
        hasMagicalWritingMetadata: true,
        accessAuthorized: true,
        inLineOfSight: true,
        wordCount: 250,
        decipheredSummaryPt:
          "A inscrição descreve o juramento de vigília da cripta e adverte que o selo responde apenas ao nome verdadeiro dos guardiões.",
      },
      {
        inscriptionId: "crypt-ward-glyph-01",
        objectLabelPt: "Glifo de proteção na tampa do sarcófago",
        kind: "glyph-of-warding",
        hasMagicalWritingMetadata: true,
        accessAuthorized: true,
        inLineOfSight: true,
        identifiedInscriptionLabelPt: "Glifo de Proteção (energia negativa)",
      },
      {
        inscriptionId: "crypt-altar-sealed-scroll",
        objectLabelPt: "Pergaminho selado no altar escuro",
        kind: "scroll",
        hasMagicalWritingMetadata: true,
        accessAuthorized: false,
        unlockEventId: "crypt-altar-unlocked",
        inLineOfSight: true,
        hazardKind: "cursed-scroll",
        decipheredSummaryPt: "Texto amaldiçoado oculto do altar.",
        gmNotesPt: "Dispara maldição ao decifrar se desbloqueado.",
      },
    ],
    supplies: [
      {
        targetId: "crypt-cistern-stagnant-water",
        labelPt: "Cisterna de água estagnada da antecâmara",
        modelPresent: true,
        category: "contaminated-water",
        contaminations: ["spoiled", "contaminated"],
        volumeCubicFeet: 6,
        divisible: true,
        distanceFeet: 10,
        hasLineOfEffect: true,
        attendance: "unattended-nonmagical",
      },
    ],
  },

  [makeExplorationLocationKey("ch07-desfiladeiro", "gorge-choice")]: {
    chapterId: "ch07-desfiladeiro",
    stageId: "gorge-choice",
    defaultCasterPosition: { x: 2, y: 2, elevationFeet: 0 },
    auras: [
      {
        candidateId: "gorge-lingering-resonance",
        accessScope: "authorized-cone-visible",
        position: { x: 5, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Pilar rúnico do desfiladeiro (4,5 m)",
        source: {
          kind: "lingering-spell",
          originalSpellLevel: 5,
          elapsedSinceEndSeconds: 30, // <= 60s min -> deterministically dim!
          school: "evocation",
          gmLabelPt: "Eco residual da concordância de pedra",
        },
      },
    ],
    inscriptions: [
      {
        inscriptionId: "gorge-unknown-rune-pillar",
        objectLabelPt: "Runa desconhecida entalhada no pilar",
        kind: "unknown-rune",
        hasMagicalWritingMetadata: true,
        accessAuthorized: true,
        inLineOfSight: true,
        requiresExplicitInteraction: true,
        decipheredSummaryPt: "Runa de advertência antiga: o bronze mantém a vigília, a pedra mantém a concordância.",
      },
    ],
    supplies: [],
  },

  [makeExplorationLocationKey("ch09-passagem-inundada", "aqueduct-arrival")]: {
    chapterId: "ch09-passagem-inundada",
    stageId: "aqueduct-arrival",
    defaultCasterPosition: { x: 2, y: 2, elevationFeet: 0 },
    auras: [
      {
        candidateId: "aqueduct-mundane-water",
        accessScope: "authorized-cone-visible",
        position: { x: 4, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Canal de água rasa",
        source: {
          kind: "mundane-object",
          gmLabelPt: "Água corrente sem magia",
        },
      },
    ],
    inscriptions: [],
    supplies: [
      {
        targetId: "aqueduct-contaminated-basin",
        labelPt: "Reservatório de água contaminada do aqueduto",
        modelPresent: true,
        category: "contaminated-water",
        contaminations: ["spoiled", "poisoned"],
        volumeCubicFeet: 10, // Druida NC 8 purifica 8 cu. ft. parcial; Clérigo NC 13 purifica 10 cu. ft. integral
        divisible: true,
        distanceFeet: 10,
        hasLineOfEffect: true,
        attendance: "unattended-nonmagical",
      },
      {
        targetId: "aqueduct-unholy-vial-cultist",
        labelPt: "Frasco de água profana retido por sentinela",
        modelPresent: true,
        category: "unholy-water",
        volumeCubicFeet: 0.1,
        distanceFeet: 10,
        hasLineOfEffect: true,
        attendance: "attended-unwilling",
        bearerActorId: "scene-cultist-bearer",
        bearerActorName: "Sentinela do Canal",
        objectWillSaveBonus: 6,
        spellResistance: 18,
      },
      {
        targetId: "aqueduct-unmodeled-barrel",
        labelPt: "Tonel fechado sem medição de volume",
        modelPresent: true,
        category: "contaminated-water",
        contaminations: ["contaminated"],
        // volumeCubicFeet e volumeGallons intencionalmente ausentes -> fluxo manual honesto!
        distanceFeet: 5,
        hasLineOfEffect: true,
        attendance: "unattended-nonmagical",
      },
    ],
  },

  [makeExplorationLocationKey("ch11-ultimo-sineiro", "bell-arrival")]: {
    chapterId: "ch11-ultimo-sineiro",
    stageId: "bell-arrival",
    defaultCasterPosition: { x: 2, y: 2, elevationFeet: 0 },
    areaHasMagicDistortion: true,
    distortionNotePt:
      "Os harmônicos contínuos do sino rachado saturam a praça e podem distorcer auras fracas.",
    auras: [
      {
        candidateId: "bell-arch-resonance",
        accessScope: "authorized-cone-visible",
        position: { x: 6, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Arco central do campanário (6 m)",
        source: {
          kind: "nonspell-magic-effect",
          casterLevel: 12, // strong, DC 15 + 6 = 21
          school: "evocation",
          gmLabelPt: "Emanação harmônica dos arcos de bronze",
        },
      },
    ],
    inscriptions: [],
    supplies: [],
  },

  [makeExplorationLocationKey("ch12-coracao-do-abismo", "abyss-arrival")]: {
    chapterId: "ch12-coracao-do-abismo",
    stageId: "abyss-arrival",
    defaultCasterPosition: { x: 2, y: 2, elevationFeet: 0 },
    auras: [
      {
        candidateId: "abyss-rift-aura",
        accessScope: "authorized-cone-visible",
        position: { x: 7, y: 2, elevationFeet: 0 },
        hasLineOfEffect: true,
        inLineOfSight: true,
        authorizedLocationLabelPt: "Fenda sob o arco antigo (7,5 m)",
        source: {
          kind: "nonspell-magic-effect",
          casterLevel: 21, // overwhelming, DC 15 + 10 = 25
          school: "conjuration",
          gmLabelPt: "Ruptura planar sob Valdória",
        },
      },
    ],
    inscriptions: [
      {
        inscriptionId: "abyss-threshold-symbol",
        objectLabelPt: "Símbolo arcano gravado no limiar da fenda",
        kind: "symbol-spell",
        symbolSpellLevel: 8, // DC 18
        hasMagicalWritingMetadata: true,
        accessAuthorized: true,
        inLineOfSight: true,
        identifiedInscriptionLabelPt: "Símbolo da Morte",
      },
    ],
    supplies: [],
  },
};

export function getExplorationUtilitySceneProfile(
  chapterId: string,
  stageId: string,
): ExplorationUtilitySceneProfile | null {
  return EXPLORATION_UTILITY_SCENE_PROFILES[makeExplorationLocationKey(chapterId, stageId)] ?? null;
}

/**
 * Verifica exclusivamente no inventário REAL do conjurador se ele possui o foco obrigatório
 * de Ler Magias (prisma de cristal/mineral ou bolsa de componentes SRD 3.5).
 */
export function heroHasReadMagicPrismFocus(hero: Pick<CharacterBuild, "bag" | "inventoryInstances">): boolean {
  for (const itemId of hero.bag ?? []) {
    if (READ_MAGIC_PRISM_FOCUS_ITEM_IDS.has(itemId)) return true;
  }
  for (const inst of hero.inventoryInstances ?? []) {
    const qty = typeof inst.quantity === "number" ? inst.quantity : 1;
    if (qty > 0 && READ_MAGIC_PRISM_FOCUS_ITEM_IDS.has(inst.itemId)) return true;
  }
  return false;
}

/**
 * Lista inscrições de pergaminhos reais pertencentes EXCLUSIVAMENTE ao próprio conjurador,
 * reconciliando `inventoryInstances` com `bag` sem duplicar itens já representados por instâncias.
 * Jamais consulta mochilas de outros heróis, jamais cria pergaminho fictício e jamais concede Anyspell/grimório.
 */
export function listHeroOwnedScrollInscriptions(
  hero: Pick<CharacterBuild, "id" | "bag" | "inventoryInstances">,
): ExplorationSceneInscriptionSpec[] {
  const out: ExplorationSceneInscriptionSpec[] = [];
  const seen = new Set<string>();
  const instantiatedQtyByItemId = new Map<string, number>();

  for (const inst of hero.inventoryInstances ?? []) {
    const qty = typeof inst.quantity === "number" ? Math.floor(inst.quantity) : 1;
    const charges = typeof inst.charges === "number" ? inst.charges : 1;
    if (qty <= 0 || charges <= 0) continue;
    const parsed = parseScrollItemId(inst.itemId);
    if (!parsed) continue;
    instantiatedQtyByItemId.set(
      inst.itemId,
      (instantiatedQtyByItemId.get(inst.itemId) ?? 0) + qty,
    );
    const inscriptionId = `own-scroll:${hero.id}:${inst.instanceId}`;
    if (seen.has(inscriptionId)) continue;
    seen.add(inscriptionId);
    const label = inst.identified === false
      ? `Pergaminho mágico não identificado (${inst.instanceId.slice(0, 8)})`
      : inst.resolved?.namePt ?? `Pergaminho (${parsed.spellId}, NC ${parsed.casterLevel})`;
    out.push({
      inscriptionId,
      objectLabelPt: label,
      kind: "scroll",
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      pages: 1,
      decipheredSummaryPt: `Inscrição de pergaminho ${parsed.tradition === "arcane" ? "arcano" : "divino"}: ${parsed.spellId} (NC ${parsed.casterLevel}). Ler não aprende a magia nem substitui regras de ativação ou ritual Anyspell.`,
    });
  }

  const bagCountByItemId = new Map<string, number>();
  for (const bagItemId of hero.bag ?? []) {
    if (!parseScrollItemId(bagItemId)) continue;
    bagCountByItemId.set(bagItemId, (bagCountByItemId.get(bagItemId) ?? 0) + 1);
  }

  for (const [bagItemId, bagQty] of bagCountByItemId.entries()) {
    const instantiatedQty = instantiatedQtyByItemId.get(bagItemId) ?? 0;
    const unmatchedLegacyQty = Math.max(0, bagQty - instantiatedQty);
    if (unmatchedLegacyQty <= 0) continue;
    const parsed = parseScrollItemId(bagItemId);
    if (!parsed) continue;
    const inscriptionId = `own-bag-scroll:${hero.id}:${bagItemId}`;
    if (seen.has(inscriptionId)) continue;
    seen.add(inscriptionId);
    out.push({
      inscriptionId,
      objectLabelPt: `Pergaminho mágico na mochila`,
      kind: "scroll",
      hasMagicalWritingMetadata: true,
      accessAuthorized: true,
      inLineOfSight: true,
      pages: 1,
      decipheredSummaryPt: `Inscrição de pergaminho ${parsed.tradition === "arcane" ? "arcano" : "divino"}: ${parsed.spellId} (NC ${parsed.casterLevel}). Ler não aprende a magia nem substitui regras de ativação ou ritual Anyspell.`,
    });
  }

  return out;
}

/**
 * Verifica se um `targetId` pertence explicitamente à lista de suprimentos autorizados
 * de uma cena real do catálogo server-side (nunca inventário privado).
 */
export function isAuthorizedSceneSupplyTarget(locationKey: string, targetId: string): boolean {
  const profile = EXPLORATION_UTILITY_SCENE_PROFILES[locationKey];
  if (!profile) return false;
  return profile.supplies.some((s) => s.targetId === targetId);
}

/**
 * Lista suprimentos reais de comida/água presentes no inventário do PRÓPRIO conjurador,
 * reconciliando `inventoryInstances` (instâncias canônicas) com entradas legadas excedentes de `bag`
 * sem jamais duplicar itens nem inventar contaminação.
 *
 * Política SRD 3.5 honesta:
 * - Água/alimento comum em `bag` ou `inventoryInstances` sem registro autoritativo explícito de
 *   contaminação permanece com `contaminationState: "clean-or-unknown"`, `contaminations: undefined`
 *   e `modelPresent: false`, exigindo fluxo manual/referência sem debitar slot nem simular recurso.
 * - Somente quando existe registro autoritativo explícito (`contaminatedOwnSuppliesByTargetId`)
 *   o suprimento próprio fica modelado para purificação automática.
 */
export function listHeroOwnedPurifySupplies(
  hero: Pick<CharacterBuild, "id" | "bag" | "inventoryInstances">,
  contaminatedOwnSuppliesByTargetId?: Readonly<Record<string, ContaminatedOwnSupplyRecord>>,
): ExplorationSceneSupplySpec[] {
  const out: ExplorationSceneSupplySpec[] = [];
  const seen = new Set<string>();
  const instantiatedQtyByItemId = new Map<string, number>();

  for (const inst of hero.inventoryInstances ?? []) {
    if (inst.boundSlot) continue;
    const qty = typeof inst.quantity === "number" ? Math.floor(inst.quantity) : 1;
    if (qty <= 0) continue;
    const base = REAL_FOOD_OR_WATER_CATALOG_IDS[inst.itemId];
    if (!base) continue;
    instantiatedQtyByItemId.set(
      inst.itemId,
      (instantiatedQtyByItemId.get(inst.itemId) ?? 0) + qty,
    );
    const targetId = `own-supply:${hero.id}:${inst.instanceId}`;
    if (seen.has(targetId)) continue;
    seen.add(targetId);

    const contam = contaminatedOwnSuppliesByTargetId?.[targetId];
    const hasExplicitContamination = Boolean(
      contam && contam.ownerHeroId === hero.id && contam.contaminations.length > 0,
    );
    const reconciledVolume =
      contam?.volumeCubicFeet !== undefined &&
      Number.isFinite(contam.volumeCubicFeet) &&
      contam.volumeCubicFeet > 0
        ? Math.round(contam.volumeCubicFeet * 1000) / 1000
        : Math.round(base.volumeCubicFeet * qty * 1000) / 1000;

    out.push({
      targetId,
      labelPt: `${inst.resolved?.namePt ?? base.labelPt}${qty > 1 ? ` ×${qty}` : ""} (seu inventário)`,
      modelPresent: hasExplicitContamination,
      sourceKind: "private-own-inventory",
      ownerHeroId: hero.id,
      quantity: qty,
      contaminationState: hasExplicitContamination ? "contaminated" : "clean-or-unknown",
      category: base.category,
      ...(hasExplicitContamination ? { contaminations: [...contam!.contaminations] } : {}),
      volumeCubicFeet: reconciledVolume,
      divisible: true,
      distanceFeet: 0,
      hasLineOfEffect: true,
      attendance: "attended-willing",
    });
  }

  // Reconcilia `bag` contando apenas quantidades legadas excedentes às já cobertas em `inventoryInstances`
  const bagCountByItemId = new Map<string, number>();
  for (const itemId of hero.bag ?? []) {
    if (!REAL_FOOD_OR_WATER_CATALOG_IDS[itemId]) continue;
    bagCountByItemId.set(itemId, (bagCountByItemId.get(itemId) ?? 0) + 1);
  }

  for (const [itemId, bagQty] of bagCountByItemId.entries()) {
    const instantiatedQty = instantiatedQtyByItemId.get(itemId) ?? 0;
    const unmatchedLegacyQty = Math.max(0, bagQty - instantiatedQty);
    if (unmatchedLegacyQty <= 0) continue;
    const base = REAL_FOOD_OR_WATER_CATALOG_IDS[itemId]!;
    const targetId = `own-bag-supply:${hero.id}:${itemId}`;
    if (seen.has(targetId)) continue;
    seen.add(targetId);

    const contam = contaminatedOwnSuppliesByTargetId?.[targetId];
    const hasExplicitContamination = Boolean(
      contam && contam.ownerHeroId === hero.id && contam.contaminations.length > 0,
    );
    const reconciledVolume =
      contam?.volumeCubicFeet !== undefined &&
      Number.isFinite(contam.volumeCubicFeet) &&
      contam.volumeCubicFeet > 0
        ? Math.round(contam.volumeCubicFeet * 1000) / 1000
        : Math.round(base.volumeCubicFeet * unmatchedLegacyQty * 1000) / 1000;

    out.push({
      targetId,
      labelPt: `${base.labelPt}${unmatchedLegacyQty > 1 ? ` ×${unmatchedLegacyQty}` : ""} (sua mochila)`,
      modelPresent: hasExplicitContamination,
      sourceKind: "private-own-inventory",
      ownerHeroId: hero.id,
      quantity: unmatchedLegacyQty,
      contaminationState: hasExplicitContamination ? "contaminated" : "clean-or-unknown",
      category: base.category,
      ...(hasExplicitContamination ? { contaminations: [...contam!.contaminations] } : {}),
      volumeCubicFeet: reconciledVolume,
      divisible: true,
      distanceFeet: 0,
      hasLineOfEffect: true,
      attendance: "attended-willing",
    });
  }

  return out;
}
