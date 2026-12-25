import { describe, expect, it } from "vitest";
import { parseRosterBlueprintImportJson } from "./roster-blueprint-import";

describe("parseRosterBlueprintImportJson", () => {
  it("aceita um blueprint único direto e gera idempotencyKey padrão", () => {
    const res = parseRosterBlueprintImportJson(
      JSON.stringify({
        name: "Aelin Sombravento",
        mode: "auto",
        raceId: "elf",
        classId: "ranger",
        level: 4,
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.items).toHaveLength(1);
    expect(res.data.items[0]!.label).toBe("Aelin Sombravento");
    expect(res.data.items[0]!.idempotencyKey).toMatch(/^roster-aelin-sombravento-\d{8}$/);
  });

  it("aceita envelope multi-ficha { campaignId, seed, roster: [...] } ignorando campos locais", () => {
    const res = parseRosterBlueprintImportJson(
      JSON.stringify({
        campaignId: "11111111-2222-4333-8444-555555555555",
        seed: 4242,
        roster: [
          {
            blueprint: {
              name: "Herói Um",
              mode: "auto",
              raceId: "human",
              classId: "warlock",
              level: 5,
            },
            playerLabel: "Jogador A",
            idempotencyKey: "hero-um-20261225",
            publicSummary: "Resumo A",
            privateNotes: "Nota privada A",
            localValidated: { previewHash: "local-only-ignored" },
          },
          {
            blueprint: {
              name: "Herói Dois",
              mode: "auto",
              raceId: "dwarf",
              classId: "druid",
              level: 5,
            },
            playerLabel: "Jogador B",
            seed: 9999,
            idempotencyKey: "hero-dois-20261225",
          },
        ],
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.sourceCampaignId).toBe("11111111-2222-4333-8444-555555555555");
    expect(res.data.items).toHaveLength(2);
    expect(res.data.items[0]!.seed).toBe(4242);
    expect(res.data.items[0]!.idempotencyKey).toBe("hero-um-20261225");
    expect(res.data.items[1]!.seed).toBe(9999);
    expect(res.data.items[1]!.playerLabel).toBe("Jogador B");
  });

  it("rejeita JSON malformado, lista vazia ou objeto sem blueprint válido", () => {
    expect(parseRosterBlueprintImportJson("{broken").ok).toBe(false);
    expect(parseRosterBlueprintImportJson(JSON.stringify({ roster: [] })).ok).toBe(false);
    expect(parseRosterBlueprintImportJson(JSON.stringify({ foo: "bar" })).ok).toBe(false);
  });
});
