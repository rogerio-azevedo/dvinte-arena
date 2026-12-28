// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  COMPANION_EQUIPMENT_HOST_SUPPORT,
  computeCompanionEquipmentEffectsForSheet,
  getCompanionSpeciesAnatomy,
  listCompanionBardingCatalogForSpecies,
  listCompanionSlotPoliciesForSpecies,
  type CompanionEquipmentHostSupportEntry,
} from "@/lib/rules/companion-equipment";
import { computeAnimalCompanionSheet, type AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  executeCompanionEquipmentOperationPure,
  type CompanionEquipmentBundleView,
  type CompanionEquipmentCommand,
} from "@/lib/server/companions/equipment";
import { projectCompanionForViewer } from "@/lib/server/companions/store";
import { CompanionPanel } from "./CompanionPanel";

afterEach(cleanup);

function makeSummitBuild(): CharacterBuild {
  return {
    id: "hero-summit-ui-c",
    name: "Summit Sintético",
    ownerId: "player-ui-1",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
    goldCp: 200_000, // 2.000 PO
    shopRevision: 1,
  };
}

function makeDinoRecord(overrides?: Partial<AnimalCompanionRecord>): AnimalCompanionRecord {
  const now = "2026-12-27T21:15:00.000Z";
  return {
    id: "comp-dino-ui-c",
    ownerContext: "character",
    ownerEntityId: "hero-summit-ui-c",
    ownerUserId: "player-ui-1",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel"],
    bonusTricks: ["guard", "track"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 4, spot: 5 },
    bardingArmorId: null,
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: now,
    },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeBundle(
  owner: CharacterBuild,
  dino: AnimalCompanionRecord,
  canMutate = true,
): CompanionEquipmentBundleView {
  const sheet = computeAnimalCompanionSheet(owner, dino);
  const view = projectCompanionForViewer(dino, sheet, "player");
  const effects = computeCompanionEquipmentEffectsForSheet(sheet, dino);
  const hostSupport: CompanionEquipmentHostSupportEntry = {
    ...COMPANION_EQUIPMENT_HOST_SUPPORT["global-sheet"],
    readSupported: true,
    mutationSupported: canMutate,
    status: canMutate ? "partial" : "planned-not-integrated",
  };
  return {
    companion: view,
    anatomy: getCompanionSpeciesAnatomy(dino.speciesId) ?? null,
    slotPolicies: listCompanionSlotPoliciesForSpecies(dino.speciesId),
    catalog: listCompanionBardingCatalogForSpecies(dino.speciesId),
    effects,
    ownerCopper: owner.goldCp ?? 0,
    ownerRevision: owner.shopRevision ?? 0,
    companionRevision: dino.revision,
    host: "global-sheet",
    hostSupport,
    canMutate,
    ...(!canMutate ? { mutationBlockedReasonPt: "Host em modo somente consulta." } : {}),
  };
}

describe("Fatia C — CompanionPanel + CompanionSheetDrawer (Ficha do Dino, Loja, Mochila e Equipamento)", () => {
  test("1. Abre a ficha do Dino, filtra Mithral na Loja, exige confirmação de compra, equipa e vende com 50% de reembolso", async () => {
    let ownerState = makeSummitBuild();
    let dinoState = makeDinoRecord();
    const onOwnerChanged = vi.fn();

    const enabledHostTable = {
      ...COMPANION_EQUIPMENT_HOST_SUPPORT,
      "global-sheet": {
        ...COMPANION_EQUIPMENT_HOST_SUPPORT["global-sheet"],
        readSupported: true,
        mutationSupported: true,
        status: "partial" as const,
      },
    };

    const runAction = vi.fn(async (command: CompanionEquipmentCommand) => {
      const res = executeCompanionEquipmentOperationPure({
        actor: { userId: "player-ui-1", role: "player" },
        ownerBuild: ownerState,
        ownerRevision: ownerState.shopRevision ?? 0,
        companion: dinoState,
        command,
        host: "global-sheet",
        hostSupportTable: enabledHostTable,
        nowIso: "2026-12-27T21:20:00.000Z",
      });
      if (!res.ok) throw new Error(res.error);
      ownerState = res.ownerBuild;
      dinoState = res.companion;
      return {
        ...makeBundle(ownerState, dinoState, true),
        replayed: res.replayed,
        ...(!res.mutated ? { quote: res.quote } : {}),
      };
    });

    const initialBundle = makeBundle(ownerState, dinoState, true);
    render(
      <CompanionPanel
        companion={initialBundle.companion}
        initialEquipmentBundle={initialBundle}
        onRunEquipmentAction={runAction}
        onOwnerEconomyChanged={onOwnerChanged}
      />,
    );

    // Botão Abrir ficha do Dino
    fireEvent.click(screen.getByTestId("open-companion-sheet"));
    const dialog = screen.getByRole("dialog", { name: /Ficha do companheiro animal: Dino Sauro/i });
    expect(within(dialog).getByText(/Barda Isolada \(≠ Forma Selvagem do dono\)/i)).toBeTruthy();
    expect(within(dialog).getByText("23 / 15 / 18")).toBeTruthy();

    // Ir para aba Loja e filtrar por Mithral
    fireEvent.click(within(dialog).getByRole("tab", { name: /Loja de Bardas/i }));
    fireEvent.change(within(dialog).getByLabelText(/Filtrar por material/i), {
      target: { value: "mithral" },
    });

    // Selecionar Camisão de malha de mithral (1.200 PO) — nenhuma compra antes do clique
    const mithralOption = within(dialog).getByRole("button", {
      name: /Barda de Camisão de malha de mithral \(Médio\)/i,
    });
    fireEvent.click(mithralOption);
    expect(runAction).not.toHaveBeenCalled();

    // Preview verde/vermelho mostra CA 23 → 27 e saldo 2.000 → 800 PO
    expect(within(dialog).getByText("23 → 27")).toBeTruthy();

    // Passo 1: cotar compra no servidor
    fireEvent.click(within(dialog).getByRole("button", { name: /Comprar para Dino Sauro/i }));
    await waitFor(() =>
      expect(within(dialog).getByRole("region", { name: /Confirmação de compra/i })).toBeTruthy(),
    );
    expect(runAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "quote-buy", baseArmorId: "chain-shirt", materialId: "mithral" }),
    );

    // Passo 2: confirmar compra explícita -> debita 1.200 PO do dono e vai para a Mochila (não equipa automático)
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar compra/i }));
    await waitFor(() => expect(onOwnerChanged).toHaveBeenCalledTimes(1));
    expect(ownerState.goldCp).toBe(80_000);
    expect(dinoState.equipment?.equippedSlots.armor).toBeUndefined();

    // Na Mochila: clicar Equipar -> CA sobe para 27 / 15 / 22 tanto no drawer quanto no CompanionPanel!
    fireEvent.click(within(dialog).getByRole("button", { name: /^Equipar$/i }));
    await waitFor(() => expect(within(dialog).getByText("27 / 15 / 22")).toBeTruthy());
    expect(screen.getAllByText("27 / 15 / 22")).toHaveLength(2);

    // Desequipar volta CA para 23 / 15 / 18
    fireEvent.click(within(dialog).getByRole("button", { name: /^Desequipar$/i }));
    await waitFor(() => expect(within(dialog).getByText("23 / 15 / 18")).toBeTruthy());

    // Vender pede confirmação exibindo 600 PO (50%) e credita ao dono
    fireEvent.click(within(dialog).getByRole("button", { name: /^Vender$/i }));
    await waitFor(() =>
      expect(within(dialog).getByRole("region", { name: /Confirmação de venda/i })).toBeTruthy(),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar venda/i }));
    await waitFor(() => expect(onOwnerChanged).toHaveBeenCalledTimes(2));
    expect(ownerState.goldCp).toBe(140_000); // 80.000 + 60.000
  });

  test("2. Barda legada exibe selo somente leitura e host somente consulta mantém ações desabilitadas", () => {
    const owner = makeSummitBuild();
    const legacyDino = makeDinoRecord({ bardingArmorId: "leather" });
    const bundle = makeBundle(owner, legacyDino, false);

    render(
      <CompanionPanel
        companion={bundle.companion}
        initialEquipmentBundle={bundle}
      />,
    );

    fireEvent.click(screen.getByTestId("open-companion-sheet"));
    expect(screen.getByText(/Legado \(somente leitura · não vendável\)/i)).toBeTruthy();
    expect(screen.getByText(/Host em modo somente consulta/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Desequipar$/i })).toBeNull();

    // Na Loja, botão de compra permanece desabilitado quando host não permite mutação
    fireEvent.click(screen.getByRole("tab", { name: /Loja de Bardas/i }));
    const buyBtn = screen.getByRole("button", { name: /Comprar para Dino Sauro/i }) as HTMLButtonElement;
    expect(buyBtn.disabled).toBe(true);
  });

  test("3. Abrir drawer sem initialEquipmentBundle carrega o bundle exatamente uma vez sem loop infinito", async () => {
    const owner = makeSummitBuild();
    const dino = makeDinoRecord();
    const bundle = makeBundle(owner, dino, true);
    const refreshBundle = vi.fn(async () => bundle);
    const onCompanionUpdated = vi.fn();

    render(
      <CompanionPanel
        companion={bundle.companion}
        onRefreshEquipmentBundle={refreshBundle}
        onCompanionUpdated={onCompanionUpdated}
      />,
    );

    fireEvent.click(screen.getByTestId("open-companion-sheet"));
    await waitFor(() => expect(refreshBundle).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onCompanionUpdated).toHaveBeenCalledTimes(1));
    // Aguarda um ciclo extra de microtasks/timers para provar ausência de refetch em loop
    await new Promise((r) => setTimeout(r, 50));
    expect(refreshBundle).toHaveBeenCalledTimes(1);
  });
});
