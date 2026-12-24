import { describe, expect, test } from "vitest";
import {
  deriveLobbyProgressionPolicy,
  heroRefKey,
  isMixedSandboxComposition,
  isSandboxInstanceId,
  isSandboxLocalItemId,
  parsePlayableHeroRef,
  sameHeroRef,
} from "./arena-sandbox";

describe("arena-sandbox domain contracts", () => {
  test("parses typed account-character and campaign-hero refs", () => {
    expect(
      parsePlayableHeroRef({
        heroRef: { kind: "account-character", characterId: "pc_123" },
      }),
    ).toEqual({
      ok: true,
      ref: { kind: "account-character", characterId: "pc_123" },
    });

    expect(
      parsePlayableHeroRef({
        heroRef: {
          kind: "campaign-hero",
          campaignId: "camp_abc",
          heroId: "hero_xyz",
        },
      }),
    ).toEqual({
      ok: true,
      ref: {
        kind: "campaign-hero",
        campaignId: "camp_abc",
        heroId: "hero_xyz",
      },
    });
  });

  test("interprets legacy characterId payload strictly as account-character", () => {
    expect(parsePlayableHeroRef({ characterId: "hero_uuid_from_gm" })).toEqual({
      ok: true,
      ref: { kind: "account-character", characterId: "hero_uuid_from_gm" },
    });
    expect(parsePlayableHeroRef("pc_legacy")).toEqual({
      ok: true,
      ref: { kind: "account-character", characterId: "pc_legacy" },
    });
  });

  test("rejects sandbox instance IDs, arbitrary JSON builds, and extra fields", () => {
    expect(parsePlayableHeroRef({ characterId: "sbx_123456" }).ok).toBe(false);
    expect(
      parsePlayableHeroRef({
        heroRef: {
          kind: "campaign-hero",
          campaignId: "camp_1",
          heroId: "sbx_999",
        },
      }).ok,
    ).toBe(false);
    expect(
      parsePlayableHeroRef({
        heroRef: { kind: "account-character", characterId: "pc_1" },
        progressionPolicy: "legacy-persistent",
      }).ok,
    ).toBe(false);
    expect(
      parsePlayableHeroRef({
        characterId: "pc_1",
        build: { name: "Injected" },
      }).ok,
    ).toBe(false);
    expect(
      parsePlayableHeroRef({
        heroRef: { kind: "campaign-hero", campaignId: "camp_1" },
      }).ok,
    ).toBe(false);
  });

  test("derives sandbox policy for any room containing at least one campaign hero", () => {
    const accountA = { kind: "account-character" as const, characterId: "pc_1" };
    const accountB = { kind: "account-character" as const, characterId: "pc_2" };
    const campaignA = {
      kind: "campaign-hero" as const,
      campaignId: "camp_1",
      heroId: "gmh_1",
    };

    expect(deriveLobbyProgressionPolicy([])).toBe("legacy-persistent");
    expect(deriveLobbyProgressionPolicy([accountA, accountB])).toBe(
      "legacy-persistent",
    );
    expect(deriveLobbyProgressionPolicy([campaignA])).toBe("sandbox");
    expect(deriveLobbyProgressionPolicy([accountA, campaignA])).toBe("sandbox");
    expect(isMixedSandboxComposition([accountA, campaignA])).toBe(true);
    expect(isMixedSandboxComposition([campaignA])).toBe(false);
    expect(isMixedSandboxComposition([accountA, accountB])).toBe(false);
  });

  test("identifies sandbox prefixes and compares refs deterministically", () => {
    expect(isSandboxInstanceId("sbx_abc")).toBe(true);
    expect(isSandboxInstanceId("pc_abc")).toBe(false);
    expect(isSandboxLocalItemId("sbx-artifact:123")).toBe(true);
    expect(isSandboxLocalItemId("sbx-item:0_abc")).toBe(true);
    expect(isSandboxLocalItemId("artifact:real-uuid")).toBe(false);

    const ref1 = {
      kind: "campaign-hero" as const,
      campaignId: "c1",
      heroId: "h1",
    };
    const ref2 = {
      kind: "campaign-hero" as const,
      campaignId: "c1",
      heroId: "h1",
    };
    const ref3 = {
      kind: "campaign-hero" as const,
      campaignId: "c1",
      heroId: "h2",
    };
    expect(sameHeroRef(ref1, ref2)).toBe(true);
    expect(sameHeroRef(ref1, ref3)).toBe(false);
    expect(heroRefKey(ref1)).toBe("campaign:c1:h1");
  });
});
