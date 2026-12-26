/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetCharactersCache } from "@/lib/client/characters";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  commitCampaignSave,
  createInitialCampaignSave,
  getClientCampaignSnapshot,
  resetCampaignStore,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { cloneCharacterForCampaign } from "@/lib/campaign/party";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";

let lastCanControl: ((id: string) => boolean) | null = null;
let lastCombat: CombatState | null = null;

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => (
    <div data-testid="mock-token-preview">{tokenId}</div>
  ),
}));

vi.mock("@/components/ArenaClient", () => ({
  ArenaClient: ({
    combat,
    canControl,
    renderEndOverlay,
  }: {
    combat: CombatState;
    canControl: (id: string) => boolean;
    renderEndOverlay?: (args: {
      combat: CombatState;
      presenting: boolean;
      currentDamage: Record<string, number>;
      accumulatedDamage: Record<string, number>;
    }) => React.ReactNode;
  }) => {
    lastCanControl = canControl;
    lastCombat = combat;
    return (
      <div
        data-testid="mock-story-companion-arena"
        data-companions={String(combat.combatants.filter((c) => Boolean(c.companionMeta)).length)}
      >
        {combat.combatants.map((c) => (
          <span key={c.id} data-testid={`unit-${c.id}`}>
            {c.name}
          </span>
        ))}
        {renderEndOverlay?.({
          combat,
          presenting: false,
          currentDamage: {},
          accumulatedDamage: {},
        })}
      </div>
    );
  },
}));

import { CampaignClient } from "./CampaignClient";

function makeSummit(): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "druid", seed: 113 });
  return {
    ...base,
    id: "pc_summit_ui",
    name: "Summit Porter (Teste)",
    ownerId: "user-ui",
    alignment: "NB",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    feats: ["natural-spell", "toughness", "improved-initiative", "dodge", "combat-casting", "iron-will"],
  };
}

function makeDino(ownerCharId: string): AnimalCompanionRecord {
  const now = "2026-12-26T16:00:00.000Z";
  return {
    id: "comp_dino_ui",
    ownerContext: "character",
    ownerEntityId: ownerCharId,
    ownerUserId: "user-ui",
    kind: "animal-companion",
    name: "Dino",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel"],
    bonusTricks: ["come"],
    feats: ["improved-initiative"],
    skillRanks: {},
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
  };
}

describe("CampaignClient + PartySelector · Companheiros Animais no Modo História Solo", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCampaignStore();
    resetCharactersCache();
    lastCanControl = null;
    lastCombat = null;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    resetCharactersCache();
  });

  test("exibe badge de Dino em Meus personagens, entra no Cap. 1 com Summit + Ramza + Gunther e permite controlar Dino", async () => {
    const summit = makeSummit();
    const ramza: CharacterBuild = {
      ...generateCharacter({ level: 4, classId: "cleric", seed: 311 }),
      id: "pc_ramza_ui",
      name: "Ramza",
    };
    const gunther: CharacterBuild = {
      ...generateCharacter({ level: 4, classId: "fighter", seed: 412 }),
      id: "pc_gunther_ui",
      name: "Gunther",
    };
    const dino = makeDino(summit.id);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/characters") {
        return new Response(
          JSON.stringify({ characters: [summit, ramza, gunther], authenticated: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/campaign/companions") {
        return new Response(
          JSON.stringify({
            enabled: true,
            authenticated: true,
            companions: [
              {
                sourceCharacterId: summit.id,
                speciesLabelPt: "Fleshraker (Dinossauro)",
                companion: dino,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<CampaignClient />);
    expect(await screen.findByText("Summit Porter (Teste)")).toBeTruthy();
    expect(await screen.findByText(/Companheiro: Dino · Fleshraker/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Usar só meus personagens" }));
    expect(getClientCampaignSnapshot().save.party.map((h) => h.name)).toEqual([
      "Summit Porter (Teste)",
      "Ramza",
      "Gunther",
    ]);
    expect(getClientCampaignSnapshot().save.companions).toHaveLength(1);
    expect(getClientCampaignSnapshot().save.companions![0]!.name).toBe("Dino");

    // Inicia campanha -> pula prólogo -> inicia Capítulo 1
    fireEvent.click(screen.getByRole("button", { name: /Iniciar Campanha/i }));
    fireEvent.click(screen.getByRole("button", { name: /Continuar para o Capítulo 1/i }));
    fireEvent.click(screen.getByRole("button", { name: /Iniciar combate/i }));

    const arena = await screen.findByTestId("mock-story-companion-arena");
    expect(arena.getAttribute("data-companions")).toBe("1");
    expect(screen.getByText("Dino")).toBeTruthy();

    const dinoUnit = lastCombat!.combatants.find((c) => Boolean(c.companionMeta))!;
    expect(dinoUnit).toBeDefined();
    expect(dinoUnit.miniId).toBe("fleshraker-dino");
    expect(lastCanControl?.(dinoUnit.id)).toBe(true);
  });

  test("save legado já em combate ativo NÃO injeta Dino no meio da luta; restaura ao reiniciar do checkpoint", async () => {
    const summit = makeSummit();
    const dino = makeDino(summit.id);

    // Save legado pré-existente já em combate ativo no Cap. 1 SEM companions
    let legacy = createInitialCampaignSave([cloneCharacterForCampaign(summit)]);
    legacy = startChapterCombat(legacy, FIRST_CHAPTER_ID);
    expect(legacy.companions).toBeUndefined();
    expect(legacy.activeCombat!.combatants.filter((c) => Boolean(c.companionMeta))).toHaveLength(0);
    commitCampaignSave(legacy);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/characters") {
        return new Response(
          JSON.stringify({ characters: [summit], authenticated: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/campaign/companions") {
        return new Response(
          JSON.stringify({
            enabled: true,
            authenticated: true,
            companions: [
              {
                sourceCharacterId: summit.id,
                speciesLabelPt: "Fleshraker (Dinossauro)",
                companion: dino,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<CampaignClient />);
    const arena = await screen.findByTestId("mock-story-companion-arena");
    // Mesmo após /api/campaign/companions responder, NÃO injeta Dino no meio da luta!
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith("/api/campaign/companions", { cache: "no-store" }));
    expect(arena.getAttribute("data-companions")).toBe("0");
    expect(getClientCampaignSnapshot().save.companions).toBeUndefined();

    // Após derrota, clicar "Recomeçar do checkpoint" (próxima transição segura) traz Dino!
    const current = getClientCampaignSnapshot().save;
    commitCampaignSave(
      updateActiveCombat(current, { ...current.activeCombat!, status: "party_lost" }),
    );
    const retryBtn = await screen.findByRole("button", { name: /Recomeçar do checkpoint/i });
    fireEvent.click(retryBtn);

    await waitFor(() =>
      expect(screen.getByTestId("mock-story-companion-arena").getAttribute("data-companions")).toBe("1"),
    );
    expect(screen.getByText("Dino")).toBeTruthy();
  });
});
