import type { SupportLevel } from "@/lib/data/compendium/schema";
import { SPELLS } from "./catalog";
import { SPELL_EFFECTS } from "./effects";
import {
  ANYSPELL_PREPARATION_SPELL_IDS,
  NON_PLAYABLE_SPELL_GLOSSARY_IDS,
  P0_ALL_AUDITED_SPELL_IDS,
  RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS,
  SPELL_RUNTIME_CONTRACT_VERSION,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  getSpellExecutionRoute,
  isSpellRuntimeExecutable,
  type SpellExecutionRoute,
} from "./runtime-contract";

export type SpellSurfaceId =
  | "arenaLocal"
  | "arenaOnline"
  | "story"
  | "gmMesaCombat"
  | "gmMesaExploration"
  | "mcpCopilot"
  | "grimoire";

export type SpellSurfaceStatus =
  | "automated"
  | "partial"
  | "manual"
  | "reference"
  | "not-applicable";

export interface SpellCoverageRecord {
  spellId: string;
  contractVersion: typeof SPELL_RUNTIME_CONTRACT_VERSION;
  route: SpellExecutionRoute;
  /** Selo publicado no compêndio — jamais promovido apenas por existência de handler. */
  catalogSupport: SupportLevel;
  /** True quando há rota executável no motor (75 IDs: 69 SPELL_EFFECTS + 5 visão + polymorph). */
  executable: boolean;
  /** True quando o débito de preparo exato (sem saldo legado) foi verificado em P0. */
  exactPreparedDebit: boolean;
  /** True quando o alcance escala por NC (`close` / `medium` / `long`). */
  variableRangeScaling: boolean;
  /** Revisão SRD 3.5 local/variante concluída na auditoria P0. */
  rulesReviewed: boolean;
  /** Cobertura honesta por superfície. */
  surfaces: Record<SpellSurfaceId, SpellSurfaceStatus>;
  /** Limitações e motivos explícitos que impedem promoção ou exigem arbitragem do GM. */
  limitationsPt: string | null;
  /** Caminhos de teste determinísticos que evidenciam a entrada. */
  evidenceTests: readonly string[];
}

/** Whitelist estrita de pré-buffs divinos em exploração (espelho de `metamagic.ts` / `scene_cast_buff`). */
const SCENE_EXPLORATION_BUFF_IDS = new Set([
  "divine-favor",
  "divine-power",
  "bless",
  "prayer",
  "recitation",
  "righteous-wrath-of-the-faithful",
  "bulls-strength",
  "cats-grace",
  "bears-endurance",
  "foxs-cunning",
  "owls-wisdom",
  "eagles-splendor",
  "barkskin",
  "shield-of-faith",
  "magic-vestment",
  "aid",
  "resistance",
]);

const P0_SPECIFIC_LIMITATIONS: Readonly<Record<string, string>> = {
  // 9 Consulta com rota runtime (NÃO promovidos a automated/partial por mero handler)
  "antimagic-field":
    "Rota runtime suprime magias/voo mágico e fontes mágicas de luz em emanação de 3 m (não dissipável) com débito exato; não promovida a automático até homologar supressão completa de itens mágicos/armas/invocações, bloqueio de conjuração interna e todas as superfícies.",
  darkness:
    "Rota runtime aplica escuridão mágica (20% camuflagem / sobreposição com Luz do Dia) e débito exato; não promovida porque ancora em combatente (não objeto tocado) e ainda não contrapõe/dissipa magias de luz por círculo.",
  darkvision:
    "Rota runtime concede Visão no Escuro 18 m por 1 hora/NC integrada à projeção de visão e débito exato; não promovida até validação E2E completa de percepção/Fog e testes de RM/Vontade em alvo involuntário em todas as superfícies.",
  daylight:
    "Rota runtime irradia luz intensa 18 m / penumbra 36 m e anula Escuridão sobreposta com débito exato; não promovida porque ancora em combatente (não objeto tocado) e não dissipa magias de escuridão de círculo igual ou inferior.",
  "feather-fall":
    "Rota runtime evita dano de queda com alcance Curto escalável por NC e débito exato; não promovida porque no SRD 3.5 é ação livre/imediata reativa multi-alvo (até 1/NC a 6 m entre si) e hoje atua como ação padrão em 1 aliado.",
  fly:
    "Rota runtime concede voo 18 m / 12 m (boa), descenso suave 1d6 rodadas ao expirar/dissipar e débito exato; não promovida a automático até homologação completa de Vontade/RM em alvo involuntário, persistência entre cenas e todas as superfícies.",
  light:
    "Rota runtime irradia luz clara 6 m / penumbra 12 m e débito exato sem fallback legado; não promovida porque ancora em combatente (não objeto tocado) e não contrapõe/dissipa magias de escuridão.",
  polymorph:
    "Rota runtime `transform` com débito exato de preparo (normal ou Anyspell) sem fallback legado e formas curadas; não promovida a automático até cobertura completa de limites de DV/equipamento/conjuração sob ameaça/alvos aliados voluntários e todas as superfícies.",
  "see-invisibility":
    "Rota runtime revela criaturas invisíveis na percepção por ator com débito exato; não promovida porque o plano Etéreo não está modelado e faltam provas E2E em todas as superfícies.",

  // 5 Parciais existentes
  fireball:
    "Dano 1d6/NC (máx. 10d6), alcance Longo por NC, Reflexos metade, Evasão e RM são automáticos; passagem por fresta estreita, incêndio de objetos e derretimento de metais ficam ao Mestre.",
  "luminous-armor-greater":
    "Restrição Bondoso (pré-validada em getLegalActions/applyAction), +8 armadura, −4 ataques corpo a corpo contra o alvo, Luz do Dia e sacrifício 1d3 FOR são automáticos; incorpóreos/atacantes cegos ficam ao Mestre.",
  "magic-circle-against-evil":
    "Aura 3 m (+2 deflexão e +2 resistência contra Malignos) automática; barreira física contra invocados, supressão de controle mental contínuo e diagrama invertido ficam ao Mestre.",
  "magic-vestment":
    "Melhoria +1/4 NC (máx. +5) em armadura/roupa ou escudo (pré-validado NC 4+) automática; aplicação em peças soltas no chão fica ao Mestre.",
  spikes:
    "Pré-validação de arma corpo a corpo de madeira no menu legal e no executor, +2 ataque, +1/NC dano (máx. +10) e dobra de crítico automáticos; RD física dupla concussão/perfuração e arma solta no chão ficam ao Mestre.",

  // Nuances reais registradas em automáticos existentes (sem rebaixamento cego)
  "magic-missile":
    "Acerto automático, 1–5 mísseis de 1d4+1 força (ignora RD), bloqueio por Escudo Arcano, RM e alcance Médio escalável por NC; divisão de projéteis entre múltiplos alvos numa mesma ação pendente.",
  "flame-strike":
    "Cilindro de 3 m, 1d6/NC (máx. 15d6), Reflexos metade, Evasão, RM e alcance Médio escalável por NC; separação 50% dano divino não-fogo vs resistência a fogo pendente.",
  "cure-minor-wounds":
    "Cura viva imediata (1 PV), bloqueio de construto/morto-vivo aliado e dano de energia positiva em morto-vivo inimigo (toque/RM/Vontade metade) verificados.",
  "cure-light-wounds":
    "Cura viva imediata (1d8+NC máx. +5), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "cure-moderate-wounds":
    "Cura viva imediata (2d8+NC máx. +10), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "cure-serious-wounds":
    "Cura viva imediata (3d8+NC máx. +15), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "cure-critical-wounds":
    "Cura viva imediata (4d8+NC máx. +20), bloqueio de construto/morto-vivo aliado, dano positivo em morto-vivo inimigo e conversão espontânea clerical H4 verificados.",
  "spell-heal":
    "Cura viva imediata (10×NC máx. 150 + limpeza de condições/dano de atributo), bloqueio de construto/morto-vivo aliado e dano positivo em morto-vivo inimigo limitado a manter mín. 1 PV (SRD 3.5).",
  "inflict-light-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",
  "inflict-moderate-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",
  "inflict-serious-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",
  "inflict-critical-wounds":
    "Energia negativa: dano em vivos (toque/RM/Vontade metade), cura em mortos-vivos e imunidade de construtos verificados.",

  // Preparo especial Anyspell & 3 verbetes não jogáveis
  anyspell:
    "Fluxo ritual especial de preparação arcana (15 min fora de combate, domínio Spell 3º → arcana até 2º); nunca oferecida como ação `cast` de combate.",
  "anyspell-greater":
    "Fluxo ritual especial de preparação arcana (15 min fora de combate, domínio Spell 6º → arcana até 5º); nunca oferecida como ação `cast` de combate.",
  "greater-spell-name":
    "Verbete de glossário SRD 3.5 (não é magia jogável); ID preservado até migração deliberada, nunca executável nem promovido.",
  "lesser-spell-name":
    "Verbete de glossário SRD 3.5 (não é magia jogável); ID preservado até migração deliberada, nunca executável nem promovido.",
  "mass-spell-name":
    "Verbete de glossário SRD 3.5 (não é magia jogável); ID preservado até migração deliberada, nunca executável nem promovido.",
};

function buildP0CoverageRecord(spellId: string): SpellCoverageRecord {
  const canonical = canonicalizeSpellId(spellId);
  const route = getSpellExecutionRoute(canonical);
  const catalogSupport = getHonestCatalogSupportForSpell(canonical);
  const executable = isSpellRuntimeExecutable(canonical);
  const def = SPELLS.find((s) => s.id === canonical);
  const variableRangeScaling = Boolean(
    def?.rangeSpec &&
      (def.rangeSpec.kind === "close" ||
        def.rangeSpec.kind === "medium" ||
        def.rangeSpec.kind === "long"),
  );

  if (route === "glossary-entry") {
    return {
      spellId: canonical,
      contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
      route,
      catalogSupport: "reference",
      executable: false,
      exactPreparedDebit: false,
      variableRangeScaling: false,
      rulesReviewed: true,
      surfaces: {
        arenaLocal: "not-applicable",
        arenaOnline: "not-applicable",
        story: "not-applicable",
        gmMesaCombat: "not-applicable",
        gmMesaExploration: "not-applicable",
        mcpCopilot: "not-applicable",
        grimoire: "not-applicable",
      },
      limitationsPt: P0_SPECIFIC_LIMITATIONS[canonical] ?? null,
      evidenceTests: ["lib/rules/spells/p0-runtime-contract.test.tsx"],
    };
  }

  if (route === "anyspell-preparation") {
    return {
      spellId: canonical,
      contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
      route,
      catalogSupport: "reference",
      executable: false,
      exactPreparedDebit: true,
      variableRangeScaling: false,
      rulesReviewed: true,
      surfaces: {
        arenaLocal: "not-applicable",
        arenaOnline: "not-applicable",
        story: "not-applicable",
        gmMesaCombat: "not-applicable",
        gmMesaExploration: "automated",
        mcpCopilot: "reference",
        grimoire: "automated",
      },
      limitationsPt: P0_SPECIFIC_LIMITATIONS[canonical] ?? null,
      evidenceTests: [
        "lib/rules/anyspell.test.ts",
        "lib/server/gm-campaign/anyspell-db.test.ts",
        "lib/rules/spells/p0-runtime-contract.test.tsx",
      ],
    };
  }

  const isUnpromotedRuntime = (RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS as readonly string[]).includes(canonical);
  const combatSurfaceStatus: SpellSurfaceStatus = isUnpromotedRuntime
    ? "partial"
    : catalogSupport === "partial"
      ? "partial"
      : "automated";
  const explorationStatus: SpellSurfaceStatus = SCENE_EXPLORATION_BUFF_IDS.has(canonical)
    ? catalogSupport === "partial"
      ? "partial"
      : "automated"
    : "reference";

  const evidenceTests = new Set<string>(["lib/rules/spells/p0-runtime-contract.test.tsx"]);
  if (route === "vision") {
    evidenceTests.add("lib/rules/vision.test.ts");
    evidenceTests.add("lib/rules/combat-vision.test.ts");
  }
  if (route === "transform") {
    evidenceTests.add("lib/rules/transformation.test.ts");
    evidenceTests.add("lib/rules/anyspell.test.ts");
  }
  if (canonical === "fly" || canonical === "feather-fall" || canonical === "antimagic-field") {
    evidenceTests.add("lib/rules/combat/flight-combat.test.ts");
    evidenceTests.add("lib/game/flight-surfaces.test.ts");
  }
  if (SPELL_EFFECTS[canonical]?.kind === "cure") {
    evidenceTests.add("lib/rules/spells/cleric-cure-conversion.test.ts");
  }
  if (SCENE_EXPLORATION_BUFF_IDS.has(canonical)) {
    evidenceTests.add("lib/rules/spells/metamagic.test.ts");
    evidenceTests.add("lib/server/gm-campaign/metamagic-db.test.ts");
  }
  if (
    canonical === "spikes" ||
    canonical === "luminous-armor-greater" ||
    canonical === "magic-vestment" ||
    canonical === "magic-circle-against-evil" ||
    canonical === "recitation" ||
    canonical === "righteous-wrath-of-the-faithful" ||
    canonical === "vigor-mass-lesser"
  ) {
    evidenceTests.add("lib/rules/combat/supplement-buff-spells.test.ts");
  }

  return {
    spellId: canonical,
    contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
    route,
    catalogSupport,
    executable,
    exactPreparedDebit: true,
    variableRangeScaling,
    rulesReviewed: true,
    surfaces: {
      arenaLocal: combatSurfaceStatus,
      arenaOnline: combatSurfaceStatus,
      story: combatSurfaceStatus,
      gmMesaCombat: combatSurfaceStatus,
      gmMesaExploration: explorationStatus,
      mcpCopilot: combatSurfaceStatus,
      grimoire: "automated",
    },
    limitationsPt: P0_SPECIFIC_LIMITATIONS[canonical] ?? null,
    evidenceTests: [...evidenceTests],
  };
}

export const P0_SPELL_COVERAGE_MATRIX: Readonly<Record<string, SpellCoverageRecord>> =
  Object.freeze(
    Object.fromEntries(
      P0_ALL_AUDITED_SPELL_IDS.map((id) => [id, buildP0CoverageRecord(id)]),
    ),
  );

export function getP0SpellCoverage(spellId: string): SpellCoverageRecord | null {
  return P0_SPELL_COVERAGE_MATRIX[canonicalizeSpellId(spellId)] ?? null;
}

export interface P0CoverageSummary {
  contractVersion: typeof SPELL_RUNTIME_CONTRACT_VERSION;
  totalAuditedP0: number;
  playableRuntimeCount: number;
  anyspellPreparationCount: number;
  nonPlayableGlossaryCount: number;
  exactPreparedDebitCount: number;
  variableRangeScalingCount: number;
  byCatalogSupport: Record<SupportLevel, number>;
  byRoute: Record<SpellExecutionRoute, number>;
}

export function summarizeP0SpellCoverage(): P0CoverageSummary {
  const records = Object.values(P0_SPELL_COVERAGE_MATRIX);
  const byCatalogSupport: Record<SupportLevel, number> = {
    automated: 0,
    partial: 0,
    manual: 0,
    reference: 0,
  };
  const byRoute: Record<SpellExecutionRoute, number> = {
    "spell-effects": 0,
    vision: 0,
    transform: 0,
    "anyspell-preparation": 0,
    "glossary-entry": 0,
    "reference-only": 0,
  };
  let exactPreparedDebitCount = 0;
  let variableRangeScalingCount = 0;
  for (const r of records) {
    byCatalogSupport[r.catalogSupport] += 1;
    byRoute[r.route] += 1;
    if (r.exactPreparedDebit && r.executable) exactPreparedDebitCount += 1;
    if (r.variableRangeScaling) variableRangeScalingCount += 1;
  }
  return {
    contractVersion: SPELL_RUNTIME_CONTRACT_VERSION,
    totalAuditedP0: records.length,
    playableRuntimeCount: records.filter((r) => r.executable).length,
    anyspellPreparationCount: ANYSPELL_PREPARATION_SPELL_IDS.length,
    nonPlayableGlossaryCount: NON_PLAYABLE_SPELL_GLOSSARY_IDS.length,
    exactPreparedDebitCount,
    variableRangeScalingCount,
    byCatalogSupport,
    byRoute,
  };
}
