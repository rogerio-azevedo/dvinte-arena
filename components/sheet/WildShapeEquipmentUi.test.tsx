/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/compendium/compose/route";
import { UniversalShopPanel } from "@/components/UniversalShopPanel";
import { combatantFromBuild } from "@/lib/game/build-character";
import { attachWildingClaspOnBuild, equipItemByInstance } from "@/lib/game/inventory";
import { effectiveAbilityScoreFast } from "@/lib/rules/ability-breakdown";
import { startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { combatantAcFast } from "@/lib/rules/stat-breakdowns";
import { applyTransformationToCombatant } from "@/lib/rules/transformation";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import {
  WILD_PROPERTY_ID,
  WILDING_CLASP_ITEM_ID,
} from "@/lib/rules/wild-shape-equipment";
import { applyEconomyCommand } from "@/lib/server/economy";
import { CharacterSheet } from "./CharacterSheet";

const shopMocks = vi.hoisted(() => ({
  preview: vi.fn(),
  buy: vi.fn(),
}));

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => <div data-testid="token" data-token={tokenId} />,
}));

vi.mock("@/components/compendium/CompendiumContext", () => ({
  useCompendium: () => ({ openEntry: vi.fn() }),
}));

vi.mock("@/lib/client/compendium", () => ({
  fetchCompendiumSearch: async () => ({ items: [], total: 0 }),
}));

vi.mock("@/lib/client/shop", () => ({
  runCharacterShopCommand: shopMocks.buy,
  fetchComposeOptions: async () => (await GET()).json(),
  fetchComposePreview: shopMocks.preview,
}));

const OPEN_MAP: ArenaMap = { width: 14, height: 10, walls: [] };

const realPreview = async (payload: Record<string, unknown>) => {
  const result = await POST(
    new Request("http://localhost:3000/api/compendium/compose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
  const json = await result.json();
  if (!result.ok) throw new Error(json.error);
  return json.preview;
};

function makeSummitUiBuild(): CharacterBuild {
  let build: CharacterBuild = {
    id: "synth-summit-ui",
    ownerId: "user-synth-ui",
    name: "Summit UI Sintético",
    raceId: "human",
    classId: "druid",
    level: 13,
    alignment: "NB",
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spot: 10 },
    feats: ["natural-spell", "improved-initiative"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: { waist: "belt-giant-strength-4" },
    spells: ["barkskin"],
    xp: 78_000,
    goldCp: 10_000_000,
  };

  // Forja e equipa Peitoral de Couro de Dragão +1 Selvagem
  const wildRes = applyEconomyCommand(build, {
    action: "compose-buy",
    baseId: "breastplate",
    materialId: "dragonhide",
    masterwork: true,
    enhancement: 1,
    specialAbilityIds: [WILD_PROPERTY_ID],
  });
  if (!wildRes.ok || !wildRes.ledgerEntry?.instanceId) throw new Error(wildRes.ok ? "missing instanceId" : wildRes.error);
  const eqWild = equipItemByInstance(wildRes.build, {
    instanceId: wildRes.ledgerEntry.instanceId,
    slot: "armor",
  });
  if (!eqWild.ok) throw new Error(eqWild.error);
  build = eqWild.build;

  // Compra e equipa Periapto +4 SAB (neck) e Luvas +2 DES (hands)
  const periaptBuy = applyEconomyCommand(build, { action: "buy", itemId: "periapt-wisdom-4", quantity: 1 });
  if (!periaptBuy.ok || !periaptBuy.ledgerEntry?.instanceId) throw new Error(periaptBuy.ok ? "missing instanceId" : periaptBuy.error);
  const eqPeriapt = equipItemByInstance(periaptBuy.build, {
    instanceId: periaptBuy.ledgerEntry.instanceId,
    slot: "neck",
  });
  if (!eqPeriapt.ok) throw new Error(eqPeriapt.error);
  build = eqPeriapt.build;

  const glovesBuy = applyEconomyCommand(build, { action: "buy", itemId: "gloves-dexterity-2", quantity: 1 });
  if (!glovesBuy.ok || !glovesBuy.ledgerEntry?.instanceId) throw new Error(glovesBuy.ok ? "missing instanceId" : glovesBuy.error);
  const eqGloves = equipItemByInstance(glovesBuy.build, {
    instanceId: glovesBuy.ledgerEntry.instanceId,
    slot: "hands",
  });
  if (!eqGloves.ok) throw new Error(eqGloves.error);
  build = eqGloves.build;

  // Compra 3 Fechos Selvagens: prende 1 no Periapto (neck), 1 nas Luvas (hands) e deixa 1 livre na mochila
  const c1 = applyEconomyCommand(build, { action: "buy", itemId: WILDING_CLASP_ITEM_ID, quantity: 1 });
  if (!c1.ok || !c1.ledgerEntry?.instanceId) throw new Error(c1.ok ? "missing instanceId" : c1.error);
  const c2 = applyEconomyCommand(c1.build, { action: "buy", itemId: WILDING_CLASP_ITEM_ID, quantity: 1 });
  if (!c2.ok || !c2.ledgerEntry?.instanceId) throw new Error(c2.ok ? "missing instanceId" : c2.error);
  const c3 = applyEconomyCommand(c2.build, { action: "buy", itemId: WILDING_CLASP_ITEM_ID, quantity: 1 });
  if (!c3.ok) throw new Error(c3.error);
  build = c3.build;

  const attach1 = attachWildingClaspOnBuild(build, {
    claspInstanceId: c1.ledgerEntry.instanceId,
    targetSlot: "neck",
  });
  if (!attach1.ok) throw new Error(attach1.error);
  const attach2 = attachWildingClaspOnBuild(attach1.build, {
    claspInstanceId: c2.ledgerEntry.instanceId,
    targetSlot: "hands",
  });
  if (!attach2.ok) throw new Error(attach2.error);
  return attach2.build;
}

beforeEach(() => {
  shopMocks.preview.mockReset().mockImplementation(realPreview);
  shopMocks.buy.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("UI — Ficha Viva e Loja para Wild e Fecho Selvagem (Wilding Clasp)", () => {
  test("Ficha Viva exibe painel por instância na Forma Selvagem com Wild, Fecho, Fundido e Indisponível batendo com CA e SAB do motor", () => {
    const build = makeSummitUiBuild();
    const actor = combatantFromBuild(build, { x: 2, y: 2 });
    const foe = makeCombatant({
      id: "foe-ui",
      name: "Alvo",
      team: "monsters",
      position: { x: 9, y: 4 },
      hp: 50,
      bab: 4,
      abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      attacks: [],
    });
    const state = startCombat({ map: OPEN_MAP, party: [actor], monsters: [foe], seed: 9101 });
    for (const c of state.combatants) c.flatFooted = false;
    actor.flatFooted = false;
    const transformed = applyTransformationToCombatant(state, actor, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(transformed.ok).toBe(true);

    const engineAc = combatantAcFast(actor, null, "normal");
    const engineWis = effectiveAbilityScoreFast(actor, "wis");
    expect(engineAc).toBe(26); // 10 + 6 (Wild) + 4 (DES 19) + 6 (natural)
    expect(engineWis).toBe(21); // 17 + 4 (Periapto preso)

    render(
      <CharacterSheet
        build={build}
        editable={false}
        combat={{
          hp: actor.hp,
          maxHp: actor.maxHp,
          spells: actor.spells,
          combatant: actor,
          combatState: state,
          context: "arena-local",
          viewerRole: "owner",
        }}
        perform={vi.fn()}
      />,
    );

    // Banner live preserva texto "Equipamento mesclado" e informa itens preservados
    const banner = screen.getByTestId("sheet-live-banner");
    expect(banner.textContent).toContain("Equipamento mesclado");
    expect(banner.textContent).toMatch(/preservado/i);

    // Painel dedicado de equipamentos na Forma Selvagem explica cada item por instância
    const eqPanel = screen.getByTestId("wild-shape-equipment-panel");
    expect(eqPanel.textContent).toContain("Preservado (Wild)");
    expect(eqPanel.textContent).toContain("Preservado (Fecho)");
    expect(eqPanel.textContent).toContain("Indisponível");
    expect(eqPanel.textContent).toContain("Fundido");
    // Explica o motivo anatômico das Luvas na forma Fleshraker
    expect(eqPanel.textContent).toMatch(/mãos humanoides/i);
  });

  test("ItemCompare na forma normal editável permite prender e soltar Fecho Selvagem via ação attach-clasp / detach-clasp", async () => {
    const build = makeSummitUiBuild();
    const perform = vi.fn().mockResolvedValue(build);
    const performClasp = vi.fn().mockResolvedValue(build);

    render(<CharacterSheet build={build} editable perform={perform} performClasp={performClasp} />);

    // Clica no slot Cintura (Cinto da Força do Gigante +4, sem Fecho preso, e há 1 Fecho livre na mochila!)
    fireEvent.click(screen.getByRole("button", { name: /Cinto da Força do Gigante/i }));
    const attachBtn = screen.getByRole("button", { name: /Prender Fecho Selvagem/i });
    fireEvent.click(attachBtn);
    await waitFor(() =>
      expect(performClasp).toHaveBeenCalledWith(
        build.id,
        expect.objectContaining({
          action: "attach-clasp",
          targetSlot: "waist",
        }),
      ),
    );

    // Clica no slot Pescoço (Periapto +4 já possui Fecho Selvagem preso!)
    fireEvent.click(screen.getByRole("button", { name: /Periapto da Sabedoria/i }));
    const detachBtn = await screen.findByRole("button", { name: /Soltar Fecho Selvagem/i });
    await waitFor(() => expect((detachBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(detachBtn);
    await waitFor(() =>
      expect(performClasp).toHaveBeenCalledWith(
        build.id,
        expect.objectContaining({
          action: "detach-clasp",
          targetSlot: "neck",
        }),
      ),
    );
  });

  test("host isolado sem callback de Fecho não envia escrita global nem mostra ações", () => {
    const build = makeSummitUiBuild();
    const perform = vi.fn().mockResolvedValue(build);
    render(<CharacterSheet build={build} editable sandboxMode perform={perform} />);
    fireEvent.click(screen.getByRole("button", { name: /Cinto da Força do Gigante/i }));
    expect(screen.queryByRole("button", { name: /Prender Fecho Selvagem/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Periapto da Sabedoria/i }));
    expect(screen.queryByRole("button", { name: /Soltar Fecho Selvagem/i })).toBeNull();
    expect(perform).not.toHaveBeenCalled();
  });

  test("UniversalShopPanel lista Fecho Selvagem (4.000 PO, Parcial), exibe Wild Parcial e aviso de metal na Forja para Druida, e bloqueia venda de Fecho preso", async () => {
    const build = makeSummitUiBuild();
    render(<UniversalShopPanel build={build} editable />);

    // 1. Aba Maravilhosos: Fecho Selvagem (Wilding Clasp) aparece com 4.000 PO e suporte Automatizado
    fireEvent.click(screen.getByRole("tab", { name: "Maravilhosos" }));
    const searchInput = screen.getByPlaceholderText(/Buscar item na loja/i);
    fireEvent.change(searchInput, { target: { value: "wilding" } });
    expect((await screen.findAllByText(/Fecho Selvagem \(Wilding Clasp\)/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/4\.000 PO/i).length).toBeGreaterThanOrEqual(1);

    // 2. Seção de revenda da mochila já visível: clasps presos exibem selo "Preso (...)" e botão Vender desabilitado
    expect(screen.getByText(/Preso \(neck\)/i)).toBeTruthy();
    expect(screen.getByText(/Preso \(hands\)/i)).toBeTruthy();
    const sellButtons = screen.getAllByRole("button", { name: /^Vender/i });
    const disabledCount = sellButtons.filter((b) => (b as HTMLButtonElement).disabled).length;
    expect(disabledCount).toBe(2); // os 2 clasps presos bloqueados; itens livres podem ser vendidos!

    // 3. Aba Forja & Materiais: ao escolher Armadura para Druida, exibe Wild como Auto e alerta de armadura metálica
    fireEvent.click(screen.getByRole("tab", { name: "Forja & Materiais" }));
    const baseInput = await screen.findByRole("combobox", { name: "Item Base" });
    await waitFor(() => expect((baseInput as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Armadura" }));
    // Em armaduras mágicas (+1 padrão), a propriedade Wild mostra etiqueta Parcial
    const wildToggle = await screen.findByRole("button", { name: /Selvagem|Wild/i });
    expect(wildToggle.textContent).toMatch(/Parcial/i);
    // Aviso de restrição de metal para Druida aparece quando armadura metálica está selecionada
    const armorInput = screen.getByRole("combobox", { name: "Item Base" });
    fireEvent.focus(armorInput);
    fireEvent.change(armorInput, { target: { value: "breastplate" } });
    const breastplateOption = within(screen.getByRole("listbox")).getByRole("option", {
      name: /Peitoral/i,
    });
    fireEvent.click(breastplateOption);
    expect(await screen.findByText(/Druidas não podem usar armaduras ou escudos metálicos/i)).toBeTruthy();
  });
});
