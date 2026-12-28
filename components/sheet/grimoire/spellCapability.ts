import { SUPPORT_BADGE_STYLE } from "@/lib/data/compendium/display";
import { SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import { R1_PRIMARY_SPELL_IDS } from "@/lib/rules/spells/r1-utility/types";
import { isNightVerifiedSpellId, priorityVerifiedLimitationsPt } from "@/lib/rules/spells/verified-priority-ingress";
import type { SupportLevel } from "@/lib/data/compendium/schema";
import {
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  getSpellExecutionRoute,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
  spellMandatoryResourceBlockReason,
  type SpellExecutionRoute,
} from "@/lib/rules/spells/runtime-contract";

/**
 * As oito categorias honestas de capacidade de execução de magia na UI (R0).
 *
 * Mantêm o selo oficial do catálogo (`automated` | `partial` | `manual` | `reference`)
 * estritamente separado da capacidade efetiva no modo atual:
 * 1. `castable-now` — somente quando há ação legal confirmada (`getLegalActions`), espaço livre e estado válido.
 * 2. `combat-route-unavailable` — rota de combate existe, mas bloqueada no turno/estado/espaço atual.
 * 3. `combat-route-partial` — rota de runtime registrada, vista sem autorização contextual de turno (ou com limitações parciais/não promovida).
 * 4. `ritual-preparation` — preparo ritual especial fora de combate (Anyspell / Anyspell Maior).
 * 5. `component-blocked` — rota bloqueada fail-closed por componente material, foco caro ou custo em XP obrigatório.
 * 6. `exploration-route-partial` — rota de exploração Story/Co-op R1, não conjurável em combate.
 * 7. `gm-pilot-partial` — piloto específico da Mesa GM, não é uma ação genérica.
 * 8. `reference-only` — ausência real de rota no motor (ou verbete de glossário SRD não jogável).
 */
export type SpellCapabilityCategory =
  | "castable-now"
  | "combat-route-unavailable"
  | "combat-route-partial"
  | "ritual-preparation"
  | "component-blocked"
  | "exploration-route-partial"
  | "gm-pilot-partial"
  | "reference-only";

export const SPELL_CAPABILITY_CATEGORIES: readonly SpellCapabilityCategory[] = [
  "castable-now",
  "combat-route-unavailable",
  "combat-route-partial",
  "ritual-preparation",
  "component-blocked",
  "exploration-route-partial",
  "gm-pilot-partial",
  "reference-only",
] as const;

export type SpellCapabilitySurface =
  | "grimoire"
  | "grimoire-combat"
  | "slot-picker"
  | "anyspell"
  | "compendium"
  | "action-bar";

export interface SpellCapabilityInput {
  spellId: string;
  /**
   * Selo vindo de snapshot antigo (`spellSnapshots`) ou payload de busca.
   * Nunca é promovido nem usado para inferir rota: o selo oficial e a rota
   * são sempre derivados do contrato atual (`lib/rules/spells/runtime-contract.ts`).
   */
  snapshotSupport?: SupportLevel;
  /** Superfície de UI (apenas para redação contextual; nunca concede autorização). */
  surface?: SpellCapabilitySurface;
  /**
   * Autorização efetiva vinda exclusivamente de `getLegalActions` + estado/slot no modo ativo.
   * - `true`: ação legal confirmada neste turno/modo (ainda passa por fail-closed para bloqueios/rituais/ausência de rota).
   * - `false`: modo ativo avaliou ações legais e a magia está indisponível neste turno/estado.
   * - `undefined`: superfície sem avaliação de ações legais (Grimório, Compêndio, SlotPicker, ficha read-only).
   */
  legalActionAuthorized?: boolean;
  /** True quando o espaço/ocorrência preparada já foi gasto no combate ou sessão atual. */
  slotSpent?: boolean;
  /** Motivo explícito de indisponibilidade contextual (ex.: "Exige Magia Natural", "Ação padrão gasta"). */
  contextBlockedReason?: string | null;
  /** Limitações textuais do catálogo (`entry.limitationsPt`), quando disponíveis — complementam sem substituir a distinção rota/ação legal. */
  catalogLimitationsPt?: string | null;
}

export interface SpellCapabilityPresentation {
  canonicalSpellId: string;
  route: SpellExecutionRoute;
  /** Selo original/honesto do catálogo — nunca promovido por mera existência de handler. */
  catalogSupport: SupportLevel;
  catalogLabelPt: string;
  catalogDescriptionPt: string;
  catalogBadgeStyle: string;
  /** True quando `snapshotSupport` divergia do selo honesto atual (somente leitura; não altera dados). */
  staleSnapshotDetected: boolean;
  /** True somente quando o runtime de combate executa a magia sem bloqueio obrigatório de componente/XP. */
  runtimeExecutable: boolean;
  /** True somente quando a ação genérica `cast` executa (`polymorph` exige rota `transform`). */
  castActionExecutable: boolean;
  /** Uma das sete categorias honestas. */
  category: SpellCapabilityCategory;
  /** Rótulo principal em PT-BR do badge de capacidade. */
  labelPt: string;
  /** Rótulo compacto para listas densas / mobile 390px / botões da ActionBar. */
  shortLabelPt: string;
  /** Símbolo visual auxiliar (`aria-hidden`) para não depender apenas de cor. */
  glyph: string;
  /** Explicação da distinção rota/ação legal em PT-BR (nunca substituída por `catalogLimitationsPt`). */
  detailPt: string;
  /** Limitações exatas do catálogo quando fornecidas pelo chamador/verbete (complementares). */
  catalogLimitationsPt: string | null;
  /** Texto acessível completo combinando distinção de rota/ação legal + limitações do catálogo quando presentes. */
  accessibleDetailPt: string;
  /** Motivo específico de bloqueio (componente obrigatório, ritual ou estado/turno), quando houver. */
  blockReasonPt: string | null;
  /** Nota curta visível opcional para usuários sem hover (ex.: rota registrada mantendo selo Consulta). */
  visibleNotePt: string | null;
  /** Classes Tailwind de alto contraste para o badge de capacidade. */
  badgeStyle: string;
  /** True somente quando `category === "castable-now"`. */
  canCastNow: boolean;
}

const CAPABILITY_BADGE_STYLES: Readonly<Record<SpellCapabilityCategory, string>> = {
  "castable-now": "border-emerald-400/75 bg-emerald-950/85 text-emerald-100",
  "combat-route-unavailable": "border-amber-500/75 bg-amber-950/75 text-amber-100",
  "combat-route-partial": "border-sky-500/75 bg-sky-950/75 text-sky-100",
  "ritual-preparation": "border-violet-400/75 bg-violet-950/80 text-violet-100",
  "component-blocked": "border-rose-500/80 bg-rose-950/80 text-rose-100",
  "exploration-route-partial": "border-teal-400/75 bg-teal-950/80 text-teal-100",
  "gm-pilot-partial": "border-amber-400/75 bg-amber-950/80 text-amber-100",
  "reference-only": "border-[#735b42] bg-[#241a12] text-[#f0e2c8]",
};

function catalogBadgeStyleForSpell(support: SupportLevel): string {
  // Eleva o contraste do selo Consulta em fundos escuros sem alterar display.ts compartilhado.
  if (support === "reference") {
    return "border-[#6b553d] bg-[#231912] text-[#e6d7be]";
  }
  return SUPPORT_BADGE_STYLE[support];
}

function describeRuntimeRouteNote(route: SpellExecutionRoute, catalogSupport: SupportLevel): string {
  if (route === "vision") {
    return "Rota de visão/iluminação registrada no motor (escopo específico por magia; o selo do catálogo permanece separado até homologação integral).";
  }
  if (route === "transform") {
    return "Rota especializada de transformação registrada no motor (exige seleção de forma válida em combate, não botão cast genérico).";
  }
  if (catalogSupport === "partial") {
    return "Rota de combate registrada com limitações parciais declaradas no catálogo.";
  }
  if (catalogSupport === "reference") {
    return "Rota de combate registrada no motor sem promoção do selo do catálogo (permanece Consulta até homologação integral).";
  }
  return "Rota de combate registrada no motor.";
}

function composeAccessibleDetail(detailPt: string, catalogLimitationsPt: string | null): string {
  if (!catalogLimitationsPt) return detailPt;
  return `${detailPt} Escopo e limitações do catálogo: ${catalogLimitationsPt}`;
}

/**
 * Deriva a apresentação honesta de suporte e capacidade de execução de qualquer magia
 * diretamente do contrato único (`lib/rules/spells/runtime-contract.ts`), sem listas paralelas
 * de IDs e sem nunca promover o selo do catálogo ou afirmar conjuração sem ação legal.
 */
export function resolveSpellCapability(input: SpellCapabilityInput): SpellCapabilityPresentation {
  const canonicalSpellId = canonicalizeSpellId(input.spellId);
  const route = getSpellExecutionRoute(canonicalSpellId);
  const catalogSupport = getHonestCatalogSupportForSpell(canonicalSpellId);
  const catalogMeta = SUPPORT_LEVEL_PT[catalogSupport];
  const catalogLabelPt = catalogMeta?.label ?? catalogSupport;
  const catalogDescriptionPt =
    catalogMeta?.description ?? "Verbete de magia do catálogo SRD 3.5.";
  const catalogBadgeStyle = catalogBadgeStyleForSpell(catalogSupport);
  const staleSnapshotDetected = Boolean(
    input.snapshotSupport && input.snapshotSupport !== catalogSupport,
  );

  const mandatoryBlockReason = spellMandatoryResourceBlockReason(canonicalSpellId);
  const runtimeExecutable = isSpellRuntimeExecutable(canonicalSpellId);
  const castActionExecutable = isSpellCastActionExecutable(canonicalSpellId);
  const trimmedContextReason = input.contextBlockedReason?.trim() || null;
  // A stale sheet snapshot may predate a scoped real QA checkpoint. Never
  // remove its current limitation from the rendered capability.
  const trimmedCatalogLimitations = isNightVerifiedSpellId(canonicalSpellId)
    ? priorityVerifiedLimitationsPt(canonicalSpellId)
    : input.catalogLimitationsPt?.trim() || priorityVerifiedLimitationsPt(canonicalSpellId);

  // 1. Fail-closed: bloqueio obrigatório por componente material, foco caro ou custo de XP
  if (mandatoryBlockReason) {
    return {
      canonicalSpellId,
      route,
      catalogSupport,
      catalogLabelPt,
      catalogDescriptionPt,
      catalogBadgeStyle,
      staleSnapshotDetected,
      runtimeExecutable: false,
      castActionExecutable: false,
      category: "component-blocked",
      labelPt: "Bloqueada — componente obrigatório",
      shortLabelPt: "Bloqueada (componente)",
      glyph: "⊘",
      detailPt: mandatoryBlockReason,
      catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(mandatoryBlockReason, trimmedCatalogLimitations),
      blockReasonPt: mandatoryBlockReason,
      visibleNotePt: mandatoryBlockReason,
      badgeStyle: CAPABILITY_BADGE_STYLES["component-blocked"],
      canCastNow: false,
    };
  }

  // 2. Fail-closed: fluxo ritual especial fora de combate (Anyspell / Anyspell Maior)
  if (route === "anyspell-preparation") {
    const ritualReason =
      "Exige preparo ritual de 15 minutos fora de combate com fonte escrita arcana verificada (pergaminho identificado, grimório inscrito ou concessão GM); nunca é botão de conjuração direta em combate.";
    const shortReason = "Preparo ritual de 15 min fora de combate com fonte escrita arcana.";
    return {
      canonicalSpellId,
      route,
      catalogSupport,
      catalogLabelPt,
      catalogDescriptionPt,
      catalogBadgeStyle,
      staleSnapshotDetected,
      runtimeExecutable: false,
      castActionExecutable: false,
      category: "ritual-preparation",
      labelPt: "Requer preparação ritual",
      shortLabelPt: "Preparação ritual",
      glyph: "✦",
      detailPt: ritualReason,
      catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(ritualReason, trimmedCatalogLimitations),
      blockReasonPt: shortReason,
      visibleNotePt: shortReason,
      badgeStyle: CAPABILITY_BADGE_STYLES["ritual-preparation"],
      canCastNow: false,
    };
  }

  // R1 ingressa pela exploração da História/Co-op, não pelo dispatcher de combate.
  // A lista primária é a allowlist homologada; Detect Poison/Create Water são apenas
  // resolvers puros neste checkpoint. Não promover catálogo nem runtime de combate.
  if (route === "reference-only" && (R1_PRIMARY_SPELL_IDS as readonly string[]).includes(canonicalSpellId)) {
    const detailPt = "Possui execução parcial na exploração do Modo História (Solo e Co-op), com preparação e alvo/inscrição/suprimento válidos, relógio da jornada e permissões. Não é conjurável pela Barra de Ações em combate nem possui suporte geral na Mesa GM ou Arena.";
    return {
      canonicalSpellId, route, catalogSupport, catalogLabelPt, catalogDescriptionPt,
      catalogBadgeStyle, staleSnapshotDetected, runtimeExecutable: false, castActionExecutable: false,
      category: "exploration-route-partial",
      labelPt: "Rota de exploração (parcial)", shortLabelPt: "Exploração (História)", glyph: "◇",
      detailPt, catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(detailPt, trimmedCatalogLimitations),
      blockReasonPt: "Não conjurável em combate.",
      visibleNotePt: "Exploração do Modo História (Solo/Co-op); não conjurável em combate.",
      badgeStyle: CAPABILITY_BADGE_STYLES["exploration-route-partial"], canCastNow: false,
    };
  }

  // R4 C4: host-only Dictum pilot, verified in the GM session UI. Deliberately
  // no registration in generic casting, no catalog promotion, no authorization.
  if (canonicalSpellId === "dictum" && route === "reference-only") {
    const detailPt = "Piloto parcial de Dictum exclusivamente na Mesa GM: Mestre confirma fatos e autorização explícita na revisão atual, dono escolhe a preparação exata do 7º círculo e resolve os dados oficiais. Cena pública e pacotes de efeito homologados apenas; demais casos são adjudicação manual. Não é conjurável pela Barra de Ações genérica, Arena ou História.";
    return {
      canonicalSpellId, route, catalogSupport, catalogLabelPt, catalogDescriptionPt,
      catalogBadgeStyle, staleSnapshotDetected, runtimeExecutable: false, castActionExecutable: false,
      category: "gm-pilot-partial", labelPt: "Piloto Mesa GM (parcial)", shortLabelPt: "Piloto (Mesa GM)", glyph: "◇",
      detailPt, catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(detailPt, trimmedCatalogLimitations),
      blockReasonPt: "Exige piloto autorizado pelo Mestre, não é ação genérica.",
      visibleNotePt: "Somente piloto autorizado da Mesa GM; requer fatos confirmados e preparação própria.",
      badgeStyle: CAPABILITY_BADGE_STYLES["gm-pilot-partial"], canCastNow: false,
    };
  }

  // 3. Fail-closed: ausência real de rota de execução ou verbete de glossário SRD
  if (route === "glossary-entry" || route === "reference-only" || !runtimeExecutable) {
    const isGlossary = route === "glossary-entry";
    const detailPt = isGlossary
      ? "Verbete de glossário SRD 3.5 (não é uma magia jogável); preservado apenas para consulta."
      : "Sem rota automatizada de execução no motor atualmente; verbete completo para consulta e arbitragem na mesa.";
    const blockReasonPt = isGlossary ? "Verbete de glossário SRD 3.5 (não jogável)." : null;
    return {
      canonicalSpellId,
      route,
      catalogSupport,
      catalogLabelPt,
      catalogDescriptionPt,
      catalogBadgeStyle,
      staleSnapshotDetected,
      runtimeExecutable: false,
      castActionExecutable: false,
      category: "reference-only",
      labelPt: "Apenas consulta",
      shortLabelPt: "Apenas consulta",
      glyph: "ⓘ",
      detailPt,
      catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(detailPt, trimmedCatalogLimitations),
      blockReasonPt,
      visibleNotePt: blockReasonPt,
      badgeStyle: CAPABILITY_BADGE_STYLES["reference-only"],
      canCastNow: false,
    };
  }

  const routeNote = describeRuntimeRouteNote(route, catalogSupport);

  // 4. Rota existe, mas o espaço está gasto ou o contexto/turno atual bloqueou a ação legal
  if (input.slotSpent || Boolean(trimmedContextReason) || input.legalActionAuthorized === false) {
    const blockReasonPt =
      trimmedContextReason ??
      (input.slotSpent
        ? "Espaço preparado já gasto neste modo."
        : "Sem ação legal disponível neste turno ou estado.");
    const detailPt = `${routeNote} Indisponível agora: ${blockReasonPt}`;
    return {
      canonicalSpellId,
      route,
      catalogSupport,
      catalogLabelPt,
      catalogDescriptionPt,
      catalogBadgeStyle,
      staleSnapshotDetected,
      runtimeExecutable: true,
      castActionExecutable,
      category: "combat-route-unavailable",
      labelPt: "Indisponível neste modo",
      shortLabelPt: input.slotSpent ? "Espaço gasto" : "Indisponível",
      glyph: "○",
      detailPt,
      catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(detailPt, trimmedCatalogLimitations),
      blockReasonPt,
      visibleNotePt: blockReasonPt,
      badgeStyle: CAPABILITY_BADGE_STYLES["combat-route-unavailable"],
      canCastNow: false,
    };
  }

  // 5. Autorização contextual explícita confirmada (`getLegalActions` + espaço/estado válidos)
  if (input.legalActionAuthorized === true) {
    const isPartialScope = catalogSupport !== "automated";
    const labelPt = isPartialScope
      ? "Conjurável neste modo (parcial)"
      : "Conjurável neste modo";
    const shortLabelPt = isPartialScope ? "Conjurável (parcial)" : "Conjurável neste modo";
    const detailPt = isPartialScope
      ? `Ação legal confirmada neste turno. ${routeNote}`
      : "Ação legal confirmada neste turno, com espaço e estado válidos para conjuração.";
    return {
      canonicalSpellId,
      route,
      catalogSupport,
      catalogLabelPt,
      catalogDescriptionPt,
      catalogBadgeStyle,
      staleSnapshotDetected,
      runtimeExecutable: true,
      castActionExecutable,
      category: "castable-now",
      labelPt,
      shortLabelPt,
      glyph: "✓",
      detailPt,
      catalogLimitationsPt: trimmedCatalogLimitations,
      accessibleDetailPt: composeAccessibleDetail(detailPt, trimmedCatalogLimitations),
      blockReasonPt: null,
      visibleNotePt: null,
      badgeStyle: CAPABILITY_BADGE_STYLES["castable-now"],
      canCastNow: true,
    };
  }

  // 6. Rota de combate registrada, vista sem autorização contextual (Grimório, Compêndio, Picker, ficha read-only)
  const isAutomatedCatalog = catalogSupport === "automated";
  const surfaceSuffix =
    input.surface === "grimoire-combat"
      ? "Visualização somente leitura: confirme a ação legal na Barra de Ações para conjurar."
      : "Conjuração efetiva depende de turno, espaço disponível, alvo e ação legal em combate.";
  const detailPt = `${routeNote} ${surfaceSuffix}`;
  const visibleNotePt =
    catalogSupport === "reference"
      ? "Rota registrada sem promoção do selo Consulta; conjuração exige turno e ação legal."
      : null;

  return {
    canonicalSpellId,
    route,
    catalogSupport,
    catalogLabelPt,
    catalogDescriptionPt,
    catalogBadgeStyle,
    staleSnapshotDetected,
    runtimeExecutable: true,
    castActionExecutable,
    category: "combat-route-partial",
    labelPt: isAutomatedCatalog ? "Rota de combate" : "Rota de combate (parcial)",
    shortLabelPt: isAutomatedCatalog ? "Rota de combate" : "Rota de combate (parcial)",
    glyph: isAutomatedCatalog ? "◆" : "◐",
    detailPt,
    catalogLimitationsPt: trimmedCatalogLimitations,
    accessibleDetailPt: composeAccessibleDetail(detailPt, trimmedCatalogLimitations),
    blockReasonPt: null,
    visibleNotePt,
    badgeStyle: CAPABILITY_BADGE_STYLES["combat-route-partial"],
    canCastNow: false,
  };
}

export const SPELL_CAPABILITY_LEGEND_ITEMS: ReadonlyArray<{
  category: SpellCapabilityCategory;
  glyph: string;
  labelPt: string;
  summaryPt: string;
  badgeStyle: string;
}> = [
  {
    category: "castable-now",
    glyph: "✓",
    labelPt: "Conjurável neste modo",
    summaryPt: "Somente quando a ação legal, o espaço e o estado do personagem autorizam conjuração agora.",
    badgeStyle: CAPABILITY_BADGE_STYLES["castable-now"],
  },
  {
    category: "combat-route-unavailable",
    glyph: "○",
    labelPt: "Indisponível neste modo",
    summaryPt: "Possui rota de combate, mas está bloqueada no estado/turno atual (espaço gasto, sem alvo, forma sem Magia Natural etc.).",
    badgeStyle: CAPABILITY_BADGE_STYLES["combat-route-unavailable"],
  },
  {
    category: "combat-route-partial",
    glyph: "◐",
    labelPt: "Rota de combate (parcial)",
    summaryPt: "Existe rota de runtime em combate, sem autorização contextual ativa ou com limitações parciais; o selo do catálogo permanece separado.",
    badgeStyle: CAPABILITY_BADGE_STYLES["combat-route-partial"],
  },
  {
    category: "ritual-preparation",
    glyph: "✦",
    labelPt: "Requer preparação ritual",
    summaryPt: "Fluxo especial fora de combate (Anyspell / Anyspell Maior, 15 min com fonte escrita arcana).",
    badgeStyle: CAPABILITY_BADGE_STYLES["ritual-preparation"],
  },
  {
    category: "component-blocked",
    glyph: "⊘",
    labelPt: "Bloqueada — componente obrigatório",
    summaryPt: "Aguarda suporte a componente material caro, foco obrigatório ou custo em XP (ex.: Pele Rochosa, Restauração).",
    badgeStyle: CAPABILITY_BADGE_STYLES["component-blocked"],
  },
  {
    category: "exploration-route-partial",
    glyph: "◇",
    labelPt: "Rota de exploração (parcial)",
    summaryPt: "Execução parcial na exploração do Modo História (Solo/Co-op), com preparação, alvo, relógio e permissões válidos. Não conjurável em combate.",
    badgeStyle: CAPABILITY_BADGE_STYLES["exploration-route-partial"],
  },
  {
    category: "gm-pilot-partial",
    glyph: "◇",
    labelPt: "Piloto Mesa GM (parcial)",
    summaryPt: "Dictum em piloto opt-in do Mestre e dono, fatos da cena confirmados; sem conjuração genérica.",
    badgeStyle: CAPABILITY_BADGE_STYLES["gm-pilot-partial"],
  },
  {
    category: "reference-only",
    glyph: "ⓘ",
    labelPt: "Apenas consulta",
    summaryPt: "Sem rota automatizada no motor atualmente; verbete completo para referência e arbitragem na mesa.",
    badgeStyle: CAPABILITY_BADGE_STYLES["reference-only"],
  },
];
