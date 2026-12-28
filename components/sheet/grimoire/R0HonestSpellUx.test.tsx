// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { CompendiumEntryView } from "@/components/compendium/CompendiumEntryView";
import { CompendiumExplorer } from "@/components/compendium/CompendiumExplorer";
import { SpellsPanel } from "@/components/sheet/SpellsPanel";
import { clearCompendiumClientCache } from "@/lib/client/compendium";
import type {
  CompendiumEntryApiResponse,
  CompendiumMetaPayload,
  CompendiumSearchApiResponse,
  CompendiumSearchItem,
} from "@/lib/data/compendium/display";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { OGL_NOTICE_PT } from "@/lib/data/compendium/legal";
import {
  findCompendiumEntry,
  getCompendiumBestiaryMeta,
  getCompendiumManifest,
  searchCompendium,
  type CompendiumSearchOptions,
} from "@/lib/data/compendium/query";
import { combatantFromBuild } from "@/lib/game/build-character";
import type { CharacterBuild, GrimoireSpellSnapshot } from "@/lib/rules/types";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";
import { applyEconomyCommand } from "@/lib/server/economy";

function makeSnap(
  partial: Pick<GrimoireSpellSnapshot, "id" | "namePt" | "nameEn" | "school" | "circle" | "support" | "summaryPt"> &
    Partial<Pick<GrimoireSpellSnapshot, "castingTimePt" | "rangeTextPt" | "saveTextPt" | "srTextPt">>,
): GrimoireSpellSnapshot {
  return {
    castingTimePt: "1 ação padrão",
    rangeTextPt: "Toque",
    saveTextPt: "Nenhum",
    srTextPt: "Não",
    ...partial,
  };
}

let currentSearchParams = new URLSearchParams("tab=spells");
let rerenderExplorer: (() => void) | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (url: string) => {
      const query = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      currentSearchParams = new URLSearchParams(query);
      rerenderExplorer?.();
    },
    replace: (url: string) => {
      const query = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
      currentSearchParams = new URLSearchParams(query);
      rerenderExplorer?.();
    },
  }),
  useSearchParams: () => currentSearchParams,
}));

/**
 * Fixture sintética inspirada no perfil de círculos/domínios de Clérigo multiclássico
 * (NUNCA usa ID real nem dados de ficha de produção).
 */
function makeSyntheticRamzaLikeCleric(): CharacterBuild {
  return {
    id: "synth-cleric-r0-qa",
    name: "Clérigo Sintético R0",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 3 },
      { classId: "church-inquisitor", level: 3 },
      { classId: "radiant-servant-of-pelor", level: 6 },
      { classId: "contemplative", level: 1 },
    ],
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:healing", "domain:strength", "domain:sun", "domain:spell"],
    gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
    baseScores: { str: 14, dex: 10, con: 14, int: 12, wis: 20, cha: 16 },
    levelScores: { wis: 3 }, // SAB 23 (+6) -> acesso até 7º círculo
    skillRanks: {
      concentration: 16,
      "knowledge-religion": 16,
      spellcraft: 16,
      heal: 8,
    },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "quarterstaff",
    armorId: "full-plate",
    shieldId: "heavy-steel",
    spells: [],
    xp: 78_000,
    goldCp: 500_000,
    grimoire: {
      preparedSpells: {
        "0": ["light", "light", "detect-magic", "detect-magic", "read-magic", "purify-food-and-drink"],
        "1": ["bless", "shield-of-faith"],
        "2": ["shatter", "bulls-strength", "shield-other"],
        "3": ["magic-circle-against-evil", "magic-circle-against-evil", "magic-vestment", "magic-vestment", "spikes"],
        "4": ["magic-weapon-greater", "luminous-armor-greater", "restoration"],
        "5": ["flame-strike", "flame-strike"],
        "6": ["spell-heal"],
        "7": ["restoration-greater"],
      },
      domainPreparedSpells: {
        "1": "enlarge-person",
        "5": "cure-light-wounds-mass",
        "6": "anyspell-greater",
        "7": "dictum",
      },
      // Snapshots deliberadamente antigos/divergentes para provar que a UI deriva do contrato atual sem alterar dados
      spellSnapshots: {
        light: makeSnap({
          id: "light",
          namePt: "Luz",
          nameEn: "Light",
          school: "evocation",
          circle: 0,
          support: "automated", // STALE proposital! Contrato atual é `reference` + rota vision
          summaryPt: "Objeto/portador brilha como tocha (6 m luz clara).",
        }),
        "detect-magic": makeSnap({
          id: "detect-magic",
          namePt: "Detectar Magia",
          nameEn: "Detect Magic",
          school: "divination",
          circle: 0,
          support: "reference",
          summaryPt: "Detecta auras mágicas em cone de 18 m.",
          rangeTextPt: "18 m",
        }),
        "read-magic": makeSnap({
          id: "read-magic",
          namePt: "Ler Magias",
          nameEn: "Read Magic",
          school: "divination",
          circle: 0,
          support: "reference",
          summaryPt: "Decifra inscrições mágicas e pergaminhos.",
          rangeTextPt: "Pessoal",
        }),
        "purify-food-and-drink": makeSnap({
          id: "purify-food-and-drink",
          namePt: "Purificar Alimentos",
          nameEn: "Purify Food and Drink",
          school: "transmutation",
          circle: 0,
          support: "reference",
          summaryPt: "Purifica comida e água contaminadas.",
          rangeTextPt: "3 m",
        }),
        bless: makeSnap({
          id: "bless",
          namePt: "Bênção",
          nameEn: "Bless",
          school: "enchantment",
          circle: 1,
          support: "reference", // STALE proposital! Contrato atual é `automated`
          summaryPt: "+1 moral em ataque e TR contra medo.",
          rangeTextPt: "15 m",
        }),
        shatter: makeSnap({
          id: "shatter",
          namePt: "Despedaçar",
          nameEn: "Shatter",
          school: "evocation",
          circle: 2,
          support: "automated", // STALE proposital! Contrato atual é `reference` sem rota
          summaryPt: "Vibração sônica quebra objetos frágeis ou fere criaturas cristalinas.",
          rangeTextPt: "Curto",
          saveTextPt: "Vontade anula (objeto) ou Fortitude metade",
          srTextPt: "Sim",
        }),
        "shield-other": makeSnap({
          id: "shield-other",
          namePt: "Escudo no Outro",
          nameEn: "Shield Other",
          school: "abjuration",
          circle: 2,
          support: "automated", // STALE proposital! Bloqueada por foco de 2×50 PO
          summaryPt: "Divide dano de PV com aliado voluntário.",
          rangeTextPt: "Curto",
          saveTextPt: "Vontade anula (inofensivo)",
          srTextPt: "Sim (inofensivo)",
        }),
        "magic-circle-against-evil": makeSnap({
          id: "magic-circle-against-evil",
          namePt: "Círculo Mágico contra o Mal",
          nameEn: "Magic Circle Against Evil",
          school: "abjuration",
          circle: 3,
          support: "partial",
          summaryPt: "Aura 3 m: +2 deflexão e +2 resistência contra Malignos.",
          saveTextPt: "Vontade anula (inofensivo)",
        }),
        "magic-vestment": makeSnap({
          id: "magic-vestment",
          namePt: "Vestimenta Mágica",
          nameEn: "Magic Vestment",
          school: "transmutation",
          circle: 3,
          support: "automated", // STALE proposital! Contrato atual é `partial`
          summaryPt: "Armadura ou escudo recebe melhoria +1/4 NC.",
          saveTextPt: "Vontade anula (inofensivo, objeto)",
          srTextPt: "Sim (inofensivo, objeto)",
        }),
        spikes: makeSnap({
          id: "spikes",
          namePt: "Espinhos (Estacas)",
          nameEn: "Spikes",
          school: "transmutation",
          circle: 3,
          support: "partial",
          summaryPt: "Arma de madeira ganha bônus de ataque, dano e crítico.",
        }),
        "magic-weapon-greater": makeSnap({
          id: "magic-weapon-greater",
          namePt: "Arma Mágica Maior",
          nameEn: "Magic Weapon, Greater",
          school: "transmutation",
          circle: 4,
          support: "reference",
          summaryPt: "Melhoria +1/4 NC em arma manufaturada.",
          rangeTextPt: "Curto",
          saveTextPt: "Vontade anula (inofensivo, objeto)",
          srTextPt: "Sim (inofensivo, objeto)",
        }),
        "luminous-armor-greater": makeSnap({
          id: "luminous-armor-greater",
          namePt: "Armadura Luminosa Maior",
          nameEn: "Luminous Armor, Greater",
          school: "abjuration",
          circle: 4,
          support: "partial",
          summaryPt: "+8 armadura, −4 em ataques corpo a corpo recebidos e sacrifício FOR.",
        }),
        restoration: makeSnap({
          id: "restoration",
          namePt: "Restauração",
          nameEn: "Restoration",
          school: "conjuration",
          circle: 4,
          support: "reference",
          summaryPt: "Restaura dano e dreno de atributo (exige 100 PO pó de diamante).",
          castingTimePt: "3 rodadas",
          saveTextPt: "Vontade anula (inofensivo)",
          srTextPt: "Sim (inofensivo)",
        }),
        "cure-light-wounds-mass": makeSnap({
          id: "cure-light-wounds-mass",
          namePt: "Curar Ferimentos Leves em Massa",
          nameEn: "Cure Light Wounds, Mass",
          school: "conjuration",
          circle: 5,
          support: "reference",
          summaryPt: "Cura 1d8 + NC (máx. +25) em múltiplos alvos.",
          rangeTextPt: "Curto",
          saveTextPt: "Vontade metade (inofensivo)",
          srTextPt: "Sim (inofensivo)",
        }),
        "anyspell-greater": makeSnap({
          id: "anyspell-greater",
          namePt: "Anyspell Maior",
          nameEn: "Anyspell, Greater",
          school: "transmutation",
          circle: 6,
          support: "reference",
          summaryPt: "Permite preparar uma magia arcana de até 5º círculo (15 min fora de combate).",
          castingTimePt: "15 minutos",
          rangeTextPt: "Pessoal",
        }),
        "restoration-greater": makeSnap({
          id: "restoration-greater",
          namePt: "Restauração Maior",
          nameEn: "Restoration, Greater",
          school: "conjuration",
          circle: 7,
          support: "reference",
          summaryPt: "Restaura todos os atributos e níveis negativos (500 XP).",
          castingTimePt: "10 minutos",
          saveTextPt: "Vontade anula (inofensivo)",
          srTextPt: "Sim (inofensivo)",
        }),
        dictum: makeSnap({
          id: "dictum",
          namePt: "Dictum",
          nameEn: "Dictum",
          school: "evocation",
          circle: 7,
          support: "reference",
          summaryPt: "Palavra Leal afeta criaturas não-Leais por DV.",
          rangeTextPt: "12 m",
          saveTextPt: "Nenhum ou Vontade anula",
          srTextPt: "Sim",
        }),
        // Preferência histórica não ativa em preparedSpells (não deve aparecer como preparo ativo!)
        "create-undead": makeSnap({
          id: "create-undead",
          namePt: "Criar Mortos-Vivos",
          nameEn: "Create Undead",
          school: "necromancy",
          circle: 6,
          support: "reference",
          summaryPt: "Histórico fora dos preparos ativos.",
        }),
      },
      revision: 12,
    },
  };
}

/**
 * Fixture sintética inspirada no perfil Druida 8 / Metamorfo de Guerra 5
 * (sem círculos 5+; com Presa Mágica, Detectar Magia e Pele Rochosa).
 */
function makeSyntheticSummitLikeDruid(): CharacterBuild {
  return {
    id: "synth-druid-r0-qa",
    name: "Druida Sintético R0",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 12, con: 16, int: 10, wis: 18, cha: 10 },
    levelScores: { wis: 2 }, // SAB 20 (+5) -> Druida 8 acessa 0º–4º
    skillRanks: { concentration: 11, "knowledge-nature": 11 },
    feats: ["natural-spell"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 78_000,
    grimoire: {
      preparedSpells: {
        "0": ["detect-magic", "resistance"],
        "1": ["magic-fang", "entangle"],
        "2": ["barkskin"],
        "3": ["cure-moderate-wounds"],
        "4": ["flame-strike", "stoneskin"],
      },
      spellSnapshots: {
        "detect-magic": makeSnap({
          id: "detect-magic",
          namePt: "Detectar Magia",
          nameEn: "Detect Magic",
          school: "divination",
          circle: 0,
          support: "reference",
          summaryPt: "Detecta auras mágicas em cone de 18 m.",
          rangeTextPt: "18 m",
        }),
        "magic-fang": makeSnap({
          id: "magic-fang",
          namePt: "Presa Mágica",
          nameEn: "Magic Fang",
          school: "transmutation",
          circle: 1,
          support: "reference",
          summaryPt: "+1 melhoria em arma natural (incl. companheiro animal Dino e forma válida).",
        }),
        stoneskin: makeSnap({
          id: "stoneskin",
          namePt: "Pele Rochosa",
          nameEn: "Stoneskin",
          school: "abjuration",
          circle: 4,
          support: "automated", // STALE proposital! Bloqueada por 250 PO pó de diamante
          summaryPt: "RD 10/adamante (exige 250 PO de pó de diamante).",
        }),
        // Snapshot histórico fora dos preparos ativos
        "freedom-of-movement": makeSnap({
          id: "freedom-of-movement",
          namePt: "Movimentação Livre",
          nameEn: "Freedom of Movement",
          school: "abjuration",
          circle: 4,
          support: "reference",
          summaryPt: "Histórico fora dos preparos ativos.",
        }),
      },
      revision: 5,
    },
  };
}

function makePickerItems(): CompendiumSearchItem[] {
  return [
    {
      id: "luminous-armor-greater",
      kind: "spell",
      editionScope: "dvinte-variant",
      namePt: "Armadura Luminosa Maior",
      nameEn: "Luminous Armor, Greater",
      aliases: [],
      tags: ["magia", "abjuration"],
      summaryPt: "Armadura santificada (+8 CA).",
      support: "partial",
      supportedModes: ["compendium", "sheet", "arena"],
      priceCp: null,
      priced: false,
      spellLevels: { cleric: 4 },
      translationStatus: "reviewed-pt",
      rulesVersion: "srd-3.5-v1",
      spellMeta: {
        school: "abjuration",
        castingTimePt: "1 ação padrão",
        rangeKind: "touch",
        rangeTextPt: "Toque",
        durationKind: "hours",
        durationTextPt: "1 hora/NC",
        descriptors: ["good"],
        role: "buff",
        sanctified: true,
      },
    },
    {
      id: "magic-weapon-greater",
      kind: "spell",
      editionScope: "core",
      namePt: "Arma Mágica Maior",
      nameEn: "Magic Weapon, Greater",
      aliases: [],
      tags: ["magia", "transmutation"],
      summaryPt: "+1/4 NC em arma manufaturada.",
      support: "reference",
      supportedModes: ["compendium", "sheet"],
      priceCp: null,
      priced: false,
      spellLevels: { cleric: 4 },
      translationStatus: "reviewed-pt",
      rulesVersion: "srd-3.5-v1",
      spellMeta: {
        school: "transmutation",
        castingTimePt: "1 ação padrão",
        rangeKind: "close",
        rangeTextPt: "Curto",
        durationKind: "hours",
        durationTextPt: "1 hora/NC",
        descriptors: [],
        role: "buff",
      },
    },
    {
      id: "restoration",
      kind: "spell",
      editionScope: "core",
      namePt: "Restauração",
      nameEn: "Restoration",
      aliases: [],
      tags: ["magia", "conjuration"],
      summaryPt: "Restaura dano e dreno de atributo.",
      support: "reference",
      supportedModes: ["compendium", "sheet"],
      priceCp: null,
      priced: false,
      spellLevels: { cleric: 4 },
      translationStatus: "reviewed-pt",
      rulesVersion: "srd-3.5-v1",
      spellMeta: {
        school: "conjuration",
        castingTimePt: "3 rodadas",
        rangeKind: "touch",
        rangeTextPt: "Toque",
        durationKind: "instantaneous",
        durationTextPt: "Instantânea",
        descriptors: [],
        role: "heal",
      },
    },
    {
      id: "shatter",
      kind: "spell",
      editionScope: "core",
      namePt: "Despedaçar",
      nameEn: "Shatter",
      aliases: [],
      tags: ["magia", "evocation"],
      summaryPt: "Vibração sônica quebra objetos frágeis.",
      support: "reference",
      supportedModes: ["compendium", "sheet"],
      priceCp: null,
      priced: false,
      spellLevels: { cleric: 2 },
      translationStatus: "reviewed-pt",
      rulesVersion: "srd-3.5-v1",
      spellMeta: {
        school: "evocation",
        castingTimePt: "1 ação padrão",
        rangeKind: "close",
        rangeTextPt: "Curto",
        durationKind: "instantaneous",
        durationTextPt: "Instantânea",
        descriptors: ["sonic"],
        role: "damage",
      },
    },
  ];
}

afterEach(() => {
  cleanup();
  clearCompendiumClientCache();
  window.localStorage.clear();
  currentSearchParams = new URLSearchParams("tab=spells");
  rerenderExplorer = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("R0 Grimório — fixtures sintéticas Ramza/Summit, snapshots antigos e combate read-only", () => {
  test("Clérigo sintético (0º–7º + domínios) distingue todas as categorias sem promover selo nem alterar dados", () => {
    const build = makeSyntheticRamzaLikeCleric();
    const frozenBefore = structuredClone(build);
    const performGrimoire = vi.fn();

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={build} editable performGrimoire={performGrimoire} />
      </CompendiumProvider>,
    );

    // Domínio do Feitiço (Spell) distinto de Domínio da Magia na faixa de domínios
    expect(screen.getByText(/Domínio do Feitiço \(Spell\)/i)).toBeTruthy();

    // Legenda colapsável acessível
    const legendBtn = screen.getByRole("button", { name: /Legenda: selo do catálogo vs execução/i });
    expect(legendBtn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(legendBtn);
    expect(legendBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("spell-capability-legend")).toBeTruthy();
    fireEvent.click(legendBtn); // recolhe para não interferir nas consultas abaixo

    // Nenhuma magia no grimório de preparo afirma "Conjurável neste modo"
    expect(screen.queryByText(/Conjurável neste modo/i)).toBeNull();

    // 0º círculo: Luz (snapshot stale "automated" -> Parcial homologado + Rota de combate (parcial)) vs Detectar Magia (Rota de exploração parcial)
    fireEvent.click(screen.getByTestId("circle-tab-0"));
    const card0 = screen.getByTestId("circle-card-0");
    const lightRow = within(card0).getByText("Luz").closest("li")!;
    expect(within(lightRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Parcial",
    );
    expect(within(lightRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Rota de combate (parcial)",
    );
    // Texto visível útil para touch/teclado sem depender de hover
    expect(within(lightRow).getByTestId("spell-capability-limitations").textContent).toMatch(
      /Arena Online.*desktop\/mobile/i,
    );
    const detectRow = within(card0).getByText("Detectar Magia").closest("li")!;
    expect(within(detectRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Consulta",
    );
    expect(within(detectRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Rota de exploração (parcial)",
    );

    // 1º círculo: Bênção (snapshot stale "reference" -> Automático + Rota de combate)
    fireEvent.click(screen.getByTestId("circle-tab-1"));
    const card1 = screen.getByTestId("circle-card-1");
    const blessRow = within(card1).getByText("Bênção").closest("li")!;
    expect(within(blessRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Automático",
    );
    expect(within(blessRow).getByTestId("spell-capability-badge").textContent).toContain("Rota de combate");
    expect(within(blessRow).queryByText(/Conjurável neste modo/i)).toBeNull();

    // 2º círculo: Despedaçar (snapshot stale "automated" -> Consulta + Apenas consulta) e Escudo no Outro (Bloqueada — componente obrigatório)
    fireEvent.click(screen.getByTestId("circle-tab-2"));
    const card2 = screen.getByTestId("circle-card-2");
    const shatterRow = within(card2).getByText("Despedaçar").closest("li")!;
    expect(within(shatterRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Consulta",
    );
    expect(within(shatterRow).getByTestId("spell-capability-badge").textContent).toContain("Apenas consulta");
    const shieldOtherRow = within(card2).getByText("Escudo no Outro").closest("li")!;
    expect(within(shieldOtherRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Consulta",
    );
    expect(within(shieldOtherRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Bloqueada — componente obrigatório",
    );
    expect(within(shieldOtherRow).getByTestId("spell-capability-reason").textContent).toMatch(/50 PO/i);
    // Descrição e magia preparada não são ocultadas
    expect(within(shieldOtherRow).getByText(/Divide dano de PV/i)).toBeTruthy();

    // 3º círculo: Vestimenta Mágica (snapshot stale "automated" -> Parcial + Rota de combate (parcial)), Círculo Mágico e Espinhos
    fireEvent.click(screen.getByTestId("circle-tab-3"));
    const card3 = screen.getByTestId("circle-card-3");
    for (const label of ["Círculo Mágico contra o Mal", "Vestimenta Mágica", "Espinhos (Estacas)"]) {
      const row = within(card3).getByText(label).closest("li")!;
      expect(within(row).getByTestId("spell-catalog-support-badge").textContent, label).toBe(
        "Selo do catálogo: Parcial",
      );
      expect(within(row).getByTestId("spell-capability-badge").textContent, label).toContain(
        "Rota de combate (parcial)",
      );
    }

    // 4º círculo: Arma Mágica Maior (Parcial + Rota de combate (parcial)), Armadura Luminosa Maior (Parcial), Restauração (Bloqueada 100 PO)
    fireEvent.click(screen.getByTestId("circle-tab-4"));
    const card4 = screen.getByTestId("circle-card-4");
    const gmwRow = within(card4).getByText("Arma Mágica Maior").closest("li")!;
    expect(within(gmwRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Parcial",
    );
    expect(within(gmwRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Rota de combate (parcial)",
    );
    const restRow = within(card4).getByText("Restauração").closest("li")!;
    expect(within(restRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Bloqueada — componente obrigatório",
    );
    expect(within(restRow).getByTestId("spell-capability-reason").textContent).toMatch(/100 PO/i);

    // 5º círculo: Curar Ferimentos Leves em Massa no domínio D5 -> Parcial + Rota de combate (parcial)
    fireEvent.click(screen.getByTestId("circle-tab-5"));
    const card5 = screen.getByTestId("circle-card-5");
    expect(within(card5).getByText("Curar Ferimentos Leves em Massa")).toBeTruthy();
    const d5Badges = within(card5).getAllByTestId("spell-capability-badge");
    expect(d5Badges.some((b) => b.textContent?.includes("Rota de combate (parcial)"))).toBe(true);

    // 6º círculo: Anyspell Maior D6 -> Requer preparação ritual; Criar Mortos-Vivos (snapshot histórico) não aparece!
    fireEvent.click(screen.getByTestId("circle-tab-6"));
    const card6 = screen.getByTestId("circle-card-6");
    expect(within(card6).getAllByText(/Requer preparação ritual/i).length).toBeGreaterThan(0);
    expect(within(card6).queryByText("Criar Mortos-Vivos")).toBeNull();

    // 7º círculo: Restauração Maior (500 XP bloqueada) e Dictum (piloto autorizado da Mesa GM; catálogo Consulta)
    fireEvent.click(screen.getByTestId("circle-tab-7"));
    const card7 = screen.getByTestId("circle-card-7");
    const gRestRow = within(card7).getByText("Restauração Maior").closest("li")!;
    expect(within(gRestRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Bloqueada — componente obrigatório",
    );
    expect(within(gRestRow).getByTestId("spell-capability-reason").textContent).toMatch(/500 XP/i);
    expect(within(card7).getByText("Dictum")).toBeTruthy();
    const dictumBadge = within(card7).getAllByTestId("spell-capability-badge").find(b => b.dataset.spellId === "dictum")!;
    expect(dictumBadge).toBeTruthy();
    expect(dictumBadge.dataset.catalogSupport).toBe("reference");
    expect(dictumBadge.textContent).toContain("Piloto Mesa GM (parcial)");
    expect(dictumBadge.dataset.canCastNow).toBe("false");

    // Zero mutação de dados ou chamadas ao servidor
    expect(build).toEqual(frozenBefore);
    expect(performGrimoire).not.toHaveBeenCalled();
  });

  test("Druida sintético (Druida 8 / Metamorfo 5) preserva bloqueio 5º+, Presa Mágica parcial, Detectar Magia consulta e Pele Rochosa bloqueada", () => {
    const druid = makeSyntheticSummitLikeDruid();
    const frozenBefore = structuredClone(druid);

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={druid} editable={false} />
      </CompendiumProvider>,
    );

    // Círculo 5º não aparece desbloqueado (Metamorfo de Guerra não concede círculos extras)
    expect(screen.queryByTestId("circle-tab-5")).toBeNull();

    // 1º círculo: Presa Mágica (Parcial + Rota de combate (parcial))
    fireEvent.click(screen.getByTestId("circle-tab-1"));
    const card1 = screen.getByTestId("circle-card-1");
    const fangRow = within(card1).getByText("Presa Mágica").closest("li")!;
    expect(within(fangRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Parcial",
    );
    expect(within(fangRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Rota de combate (parcial)",
    );
    expect(within(fangRow).queryByText(/Conjurável neste modo/i)).toBeNull();

    // 0º círculo: Detectar Magia -> Consulta + Rota de exploração (parcial)
    fireEvent.click(screen.getByTestId("circle-tab-0"));
    const card0 = screen.getByTestId("circle-card-0");
    const detectRow = within(card0).getByText("Detectar Magia").closest("li")!;
    expect(within(detectRow).getByTestId("spell-capability-badge").textContent).toContain("Rota de exploração (parcial)");

    // 4º círculo: Pele Rochosa (snapshot stale "automated" -> Consulta + Bloqueada — componente obrigatório 250 PO) e histórico Movimentação Livre ausente
    fireEvent.click(screen.getByTestId("circle-tab-4"));
    const card4 = screen.getByTestId("circle-card-4");
    const stoneRow = within(card4).getByText("Pele Rochosa").closest("li")!;
    expect(within(stoneRow).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Consulta",
    );
    expect(within(stoneRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Bloqueada — componente obrigatório",
    );
    expect(within(stoneRow).getByTestId("spell-capability-reason").textContent).toMatch(/250 PO/i);
    expect(within(card4).queryByText("Movimentação Livre")).toBeNull();

    expect(druid).toEqual(frozenBefore);
  });

  test("modo combate read-only preserva magias gastas/bloqueadas sem ocultar nem acionar servidor", () => {
    const build = makeSyntheticRamzaLikeCleric();
    const combatant = combatantFromBuild(build, { x: 2, y: 2 });
    const entries = structuredClone(combatant.preparedEntries ?? []);
    // Marca todas as cópias de Arma Mágica Maior como gastas
    for (const entry of entries) {
      if (entry.spellId === "magic-weapon-greater") entry.spent = true;
    }
    const performGrimoire = vi.fn();

    render(
      <CompendiumProvider>
        <SpellsPanel
          spells={[]}
          build={build}
          editable={true}
          performGrimoire={performGrimoire}
          runtime={{ source: "combat", round: 2, preparedEntries: entries, activeEffects: [] }}
        />
      </CompendiumProvider>,
    );

    expect(screen.getByText(/Modo em combate \(somente leitura\)/i)).toBeTruthy();
    expect(screen.queryByText(/Conjurável neste modo/i)).toBeNull();

    fireEvent.click(screen.getByTestId("circle-tab-4"));
    const card4 = screen.getByTestId("circle-card-4");
    const gmwRow = within(card4).getByText("Arma Mágica Maior").closest("li")!;
    // Continua visível, mantém descrição e exibe indisponibilidade honesta
    expect(within(gmwRow).getByTestId("spell-capability-badge").textContent).toContain(
      "Indisponível neste modo",
    );
    expect(within(gmwRow).getByTestId("spell-capability-reason").textContent).toMatch(/gasto/i);
    expect(within(gmwRow).getByText(/Melhoria \+1\/4 NC/i)).toBeTruthy();

    // Restauração bloqueada por componente continua visível e sem botões de preparo
    expect(within(card4).getByText("Restauração")).toBeTruthy();
    expect(within(card4).queryByTestId("prepare-normal-4")).toBeNull();
    expect(performGrimoire).not.toHaveBeenCalled();
  });

  test("Anyspell Maior preparado com Metamorfose exibe selo Consulta + Rota de combate (parcial), nunca 'Pronta na ActionBar'", () => {
    let build = makeSyntheticRamzaLikeCleric();
    const bought = applyEconomyCommand(build, {
      action: "scroll-buy",
      spellId: "polymorph",
      tradition: "arcane",
      spellLevel: 4,
      idempotencyKey: "r0-buy-poly",
    });
    if (!bought.ok) throw new Error(bought.error);
    build = bought.build;
    const scrollInst = build.inventoryInstances!.find((i) =>
      i.itemId.startsWith("scroll-arcane-polymorph-cl"),
    )!;
    const prepped = prepareAnyspellOnBuild(build, {
      domainSlotCircle: 6,
      spellId: "polymorph",
      sourceKind: "scroll",
      sourceInstanceId: scrollInst.instanceId,
    });
    if (!prepped.ok) throw new Error(prepped.error);

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={prepped.build} editable />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByTestId("circle-tab-6"));
    const slot6 = screen.getByTestId("anyspell-slot-6");
    expect(within(slot6).getByText(/Anyspell Maior → Metamorfose/i)).toBeTruthy();
    expect(within(slot6).getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Parcial",
    );
    expect(within(slot6).getByTestId("spell-capability-badge").dataset.canCastNow).toBe("false");
    expect(within(slot6).getByTestId("spell-capability-badge").getAttribute("title")).toMatch(/variantes Anyspell\/alvo tocado não homologadas/);
    expect(within(slot6).getByTestId("spell-capability-badge").textContent).toContain(
      "Rota de combate (parcial)",
    );
    expect(within(slot6).queryByText(/Pronta na ActionBar/i)).toBeNull();
    expect(within(slot6).queryByText(/Conjurável neste modo/i)).toBeNull();
  });

  test("Anyspell não preparado distingue fontes escritas (Metamorfose rota parcial, Porta Dimensional consulta, Pele Rochosa bloqueada)", () => {
    let build = makeSyntheticRamzaLikeCleric();
    for (const [spellId, spellLevel, key] of [
      ["polymorph", 4, "r0-cand-poly"],
      ["dimension-door", 4, "r0-cand-dd"],
      ["stoneskin", 4, "r0-cand-stone"],
    ] as const) {
      const bought = applyEconomyCommand(build, {
        action: "scroll-buy",
        spellId,
        tradition: "arcane",
        spellLevel,
        idempotencyKey: key,
      });
      if (!bought.ok) throw new Error(bought.error);
      build = bought.build;
    }

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={build} editable onPrepareAnyspell={vi.fn(async () => true)} />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByTestId("circle-tab-6"));
    const slot6 = screen.getByTestId("anyspell-slot-6");
    fireEvent.click(within(slot6).getByRole("button", { name: /Preparar magia arcana \(15 min\)/i }));

    expect(within(slot6).getByText(/Rota de combate \(parcial\)/i)).toBeTruthy();
    expect(within(slot6).getByText(/Apenas consulta/i)).toBeTruthy();
    expect(within(slot6).getByText(/Bloqueada — componente obrigatório/i)).toBeTruthy();
    expect(within(slot6).getByText(/250 PO/i)).toBeTruthy();
  });

  test("aba Catálogo do Grimório exibe badges honestos, listas de domínio e preserva quebra responsiva mobile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const res: CompendiumSearchApiResponse = {
          items: makePickerItems(),
          total: 4,
          page: 1,
          pageSize: 24,
          rulesVersion: "srd-3.5-v1",
        };
        return new Response(JSON.stringify(res), { status: 200 });
      }),
    );

    const build = makeSyntheticRamzaLikeCleric();
    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={build} editable />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Catálogo" }));
    const catalog = screen.getByTestId("grimoire-reference-catalog");
    await within(catalog).findByText("Arma Mágica Maior");

    // Seletor de lista contém Domínio do Feitiço (Spell) distinto de Domínio da Magia
    const listSelect = within(catalog).getByLabelText("Filtrar lista ou domínio no catálogo");
    expect(listSelect.textContent).toContain("Domínio do Feitiço (Spell)");
    expect(listSelect.textContent).not.toContain("Domínio da Magia");

    // Badges honestos com quebra responsiva (flex-wrap / max-w-full / break-words)
    const capBadges = within(catalog).getAllByTestId("spell-capability-badge");
    expect(capBadges.length).toBe(4);
    expect(capBadges.every((el) => el.className.includes("max-w-full"))).toBe(true);
    expect(within(catalog).getByText(/Bloqueada — componente obrigatório/i)).toBeTruthy();
    expect(within(catalog).getByText(/Apenas consulta/i)).toBeTruthy();
    expect(within(catalog).queryByText(/Conjurável neste modo/i)).toBeNull();
  });
});

describe("R0 SlotPicker — ordem elegível, filtro de rota de combate e preservação do overlay 5184a4f", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input) => {
        const url = String(input);
        if (url.includes("/api/compendium/magic-weapon-greater")) {
          const entry = findCompendiumEntry("magic-weapon-greater", "spell")!;
          const payload: CompendiumEntryApiResponse = {
            entry,
            related: [],
            rulesVersion: "srd-3.5-v1",
            oglNoticePt: OGL_NOTICE_PT,
          };
          return new Response(JSON.stringify(payload), { status: 200 });
        }
        const res: CompendiumSearchApiResponse = {
          items: makePickerItems(),
          total: 4,
          page: 1,
          pageSize: 24,
          rulesVersion: "srd-3.5-v1",
        };
        return new Response(JSON.stringify(res), { status: 200 });
      }),
    );
  });

  test("ordena elegíveis antes de inelegíveis, filtra 'Com rota de combate' e preserva overlay 5184a4f + Escape por camada", async () => {
    // Personagem Neutro (não Bondoso): Armadura Luminosa Maior (Santificada) fica inelegível e vai para o final da lista
    const neutralBuild: CharacterBuild = {
      ...makeSyntheticRamzaLikeCleric(),
      alignment: "N",
      deityId: undefined,
      domains: ["domain:healing", "domain:strength"],
      grimoire: {
        preparedSpells: { "4": [] },
        domainPreparedSpells: {},
        revision: 1,
      },
    };
    const performGrimoire = vi.fn();

    render(
      <CompendiumProvider>
        <SpellsPanel spells={[]} build={neutralBuild} editable performGrimoire={performGrimoire} />
      </CompendiumProvider>,
    );

    fireEvent.click(screen.getByTestId("circle-tab-4"));
    fireEvent.click(screen.getByTestId("prepare-normal-4"));
    const picker = await screen.findByTestId("grimoire-slot-picker");
    await within(picker).findByText("Arma Mágica Maior");

    // Ordem: inelegível (Armadura Luminosa Maior Santificada) vai para o final
    const listItems = within(picker).getAllByRole("listitem");
    expect(listItems[listItems.length - 1]!.textContent).toContain("Armadura Luminosa Maior");
    expect(listItems[listItems.length - 1]!.textContent).toMatch(/Magia Santificada exige tendência Bondosa/i);

    // Distinções honestas visíveis no picker
    expect(within(picker).getByText(/Bloqueada — componente obrigatório/i)).toBeTruthy();
    expect(within(picker).getByText(/Apenas consulta/i)).toBeTruthy();
    expect(within(picker).getAllByText(/Rota de combate \(parcial\)/i).length).toBeGreaterThan(0);

    // Filtro "Com rota de combate" mantém Arma Mágica Maior e Armadura Luminosa Maior, remove Restauração e Despedaçar
    const routeToggle = within(picker).getByRole("button", { name: "Com rota de combate" });
    fireEvent.click(routeToggle);
    expect(routeToggle.getAttribute("aria-pressed")).toBe("true");
    expect(within(picker).getByText("Arma Mágica Maior")).toBeTruthy();
    expect(within(picker).queryByText("Restauração")).toBeNull();
    expect(within(picker).queryByText("Despedaçar")).toBeNull();

    // Overlay 5184a4f: clicar ⓘ abre Compêndio acima do picker (z-[80]), marca picker inert, Escape fecha só o Compêndio
    const infoBtn = within(picker).getByRole("button", {
      name: /Consultar magia Arma Mágica Maior/i,
    });
    infoBtn.focus();
    fireEvent.click(infoBtn);

    const drawer = await screen.findByRole("dialog", { name: /Painel do Compêndio/i });
    expect(drawer.parentElement?.className).toContain("z-[80]");
    expect(picker.hasAttribute("inert")).toBe(true);
    expect(await within(drawer).findByTestId("spell-capability-panel")).toBeTruthy();
    expect(within(drawer).getByTestId("compendium-support-badge").textContent).toBe("Parcial");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Painel do Compêndio/i })).toBeNull();
    expect(picker.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(infoBtn);
    expect(performGrimoire).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("grimoire-slot-picker")).toBeNull();
  });
});

describe("R0 Compêndio — CompendiumEntryView e CompendiumExplorer com selo separado e legenda", () => {
  test("CompendiumEntryView preserva selo original e mostra painel honesto para todas as categorias de magia", () => {
    const cases: ReadonlyArray<{
      id: string;
      catalogLabel: string;
      capabilityLabel: string;
      capabilityCategory: string;
    }> = [
      { id: "light", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "darkvision", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "see-invisibility", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "magic-fang", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "magic-weapon-greater", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "cure-light-wounds-mass", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "spikes", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "luminous-armor-greater", catalogLabel: "Parcial", capabilityLabel: "Rota de combate (parcial)", capabilityCategory: "combat-route-partial" },
      { id: "anyspell-greater", catalogLabel: "Consulta", capabilityLabel: "Requer preparação ritual", capabilityCategory: "ritual-preparation" },
      { id: "stoneskin", catalogLabel: "Consulta", capabilityLabel: "Bloqueada — componente obrigatório", capabilityCategory: "component-blocked" },
      { id: "restoration-greater", catalogLabel: "Consulta", capabilityLabel: "Bloqueada — componente obrigatório", capabilityCategory: "component-blocked" },
      { id: "detect-magic", catalogLabel: "Consulta", capabilityLabel: "Rota de exploração (parcial)", capabilityCategory: "exploration-route-partial" },
      { id: "shatter", catalogLabel: "Consulta", capabilityLabel: "Apenas consulta", capabilityCategory: "reference-only" },
      { id: "dictum", catalogLabel: "Consulta", capabilityLabel: "Piloto Mesa GM (parcial)", capabilityCategory: "gm-pilot-partial" },
      { id: "bless", catalogLabel: "Automático", capabilityLabel: "Rota de combate", capabilityCategory: "combat-route-partial" },
    ];

    for (const c of cases) {
      const entry = findCompendiumEntry(c.id, "spell");
      expect(entry, c.id).toBeDefined();
      render(
        <CompendiumEntryView
          data={{
            entry: entry!,
            related: [],
            rulesVersion: "srd-3.5-v1",
            oglNoticePt: OGL_NOTICE_PT,
          }}
        />,
      );

      expect(screen.getByTestId("compendium-support-badge").textContent, c.id).toBe(c.catalogLabel);
      expect(screen.getByTestId("spell-capability-badge").textContent, c.id).toContain(
        c.capabilityLabel,
      );
      expect(screen.getByTestId("spell-capability-panel").getAttribute("data-capability"), c.id).toBe(
        c.capabilityCategory,
      );
      expect(screen.queryByText(/Conjurável neste modo/i), c.id).toBeNull();
      // Para magias parciais com limitationsPt, complementa no painel sem duplicar bloco nem substituir distinção legal
      if (entry!.kind === "spell" && entry!.limitationsPt) {
        expect(screen.getByTestId("spell-capability-detail").textContent, c.id).toMatch(
          /ação legal/i,
        );
        expect(screen.getAllByTestId("spell-capability-limitations"), c.id).toHaveLength(1);
        expect(screen.getByTestId("spell-capability-limitations").textContent, c.id).toContain(
          entry!.limitationsPt,
        );
      }
      // Para Darkvision e See Invisibility, nunca inventar texto de objeto/ancoragem
      if (c.id === "darkvision" || c.id === "see-invisibility") {
        expect(screen.getByTestId("spell-capability-panel").textContent, c.id).not.toMatch(
          /ancorada no combatente|objeto tocado/i,
        );
      }
      cleanup();
    }
  });

  test("CompendiumExplorer aba Magias exibe badges honestos, respeita filtro de suporte e abre legenda acessível", async () => {
    const manifest = getCompendiumManifest();
    const totalEntries = Object.values(manifest.countsByKind).reduce((sum, n) => sum + n, 0);
    const meta: CompendiumMetaPayload = {
      rulesVersion: manifest.rulesVersion,
      slice: manifest.slice,
      totalEntries,
      countsByKind: manifest.countsByKind,
      countsBySupport: manifest.countsBySupport,
      countsByTranslation: manifest.countsByTranslation,
      source: manifest.source,
      explicitExclusions: manifest.explicitExclusions,
      bestiary: getCompendiumBestiaryMeta(),
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const parsed = new URL(String(input), "http://localhost:3000");
      if (parsed.pathname === "/api/compendium") {
        const sp = parsed.searchParams;
        const kinds = sp.getAll("kind").flatMap((v) => v.split(",")).filter(Boolean) as CompendiumSearchOptions["kinds"];
        const support = sp.getAll("support").flatMap((v) => v.split(",")).filter(Boolean) as CompendiumSearchOptions["support"];
        const res = searchCompendium({
          query: sp.get("q") || undefined,
          kinds: kinds?.length ? kinds : undefined,
          support: support?.length ? support : undefined,
          spellList: sp.get("spellList") || undefined,
          spellLevel: sp.get("spellLevel") ? Number(sp.get("spellLevel")) : undefined,
          sort: (sp.get("sort") as CompendiumSearchOptions["sort"]) || "relevance",
          page: sp.get("page") ? Number(sp.get("page")) : 1,
          pageSize: sp.get("pageSize") ? Number(sp.get("pageSize")) : 24,
        });
        return new Response(JSON.stringify(res), { status: 200 });
      }
      if (parsed.pathname.startsWith("/api/compendium/")) {
        const id = decodeURIComponent(parsed.pathname.slice("/api/compendium/".length));
        const entry = findCompendiumEntry(id, "spell");
        if (!entry) return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
        return new Response(
          JSON.stringify({ entry, related: [], rulesVersion: "srd-3.5-v1", oglNoticePt: OGL_NOTICE_PT }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ error: "Unhandled" }), { status: 404 });
    });

    currentSearchParams = new URLSearchParams("tab=spells&q=anyspell");
    const initial = searchCompendium({ kinds: ["spell"], query: "anyspell", page: 1, pageSize: 24 });

    const { rerender } = render(
      <CompendiumExplorer
        meta={meta}
        initialItems={initial.items}
        initialTotal={initial.total}
        oglNoticePt={OGL_NOTICE_PT}
      />,
    );
    rerenderExplorer = () =>
      rerender(
        <CompendiumExplorer
          meta={meta}
          initialItems={initial.items}
          initialTotal={initial.total}
          oglNoticePt={OGL_NOTICE_PT}
        />,
      );

    await waitFor(() => {
      expect(screen.getAllByText(/Requer preparação ritual/i).length).toBeGreaterThan(0);
    });

    // Abre legenda de suporte das magias e valida ausência de shrink-0/9px (seguro em 390px)
    const legendBtn = screen.getByRole("button", { name: "Legenda de suporte" });
    expect(legendBtn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(legendBtn);
    expect(legendBtn.getAttribute("aria-expanded")).toBe("true");
    const legend = screen.getByTestId("spell-capability-legend");
    expect(legend).toBeTruthy();
    expect(legend.innerHTML).not.toContain("shrink-0");
    expect(legend.innerHTML).not.toContain("text-[9px]");

    // Nenhum botão da lista de resultados possui controle interativo aninhado
    const resultRegion = screen.getByRole("region", { name: "Lista de resultados" });
    for (const btn of within(resultRegion).getAllByRole("button")) {
      expect(
        btn.querySelectorAll("button, a, input, select, textarea, details, summary, [tabindex]"),
      ).toHaveLength(0);
    }

    // Filtra por "Consulta" no seletor de suporte e preserva resultados honestos
    fireEvent.change(screen.getByLabelText("Filtrar por suporte"), {
      target: { value: "reference" },
    });
    await waitFor(() => {
      expect(screen.getAllByText(/Requer preparação ritual/i).length).toBeGreaterThan(0);
    });
  });
});
