import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";
import { listSelectableCampaignHeroes, resolvePlayableHero, type DbOrTx } from "./resolver";

vi.mock("@/lib/db/client", () => ({ db: {} }));

const ownerId = "owner-qa";
const characterId = "ramza-qa";
const campaignId = "camp-qa";
const heroId = "hero-qa";
const campaignRef = { kind: "campaign-hero" as const, campaignId, heroId };
const accountRef = { kind: "account-character" as const, characterId };

function ramza(): CharacterBuild {
  return {
    ...generateCharacter({ classId: "cleric", level: 3, seed: 29 }),
    id: characterId, ownerId, name: "Ramza QA", alignment: "NB", level: 13,
    classes: [
      { classId: "cleric", level: 3 },
      { classId: "church-inquisitor", level: 3 },
      { classId: "radiant-servant-of-pelor", level: 6 },
      { classId: "contemplative", level: 1 },
    ],
  };
}

function selectRows(...responses: unknown[][]): DbOrTx {
  const select = vi.fn(() => {
    const response = responses.shift();
    if (!response) throw new Error("Consulta não esperada");
    const result = Promise.resolve(response);
    const chain = Object.assign(result, {
      from: () => chain, innerJoin: () => chain, where: () => chain,
      orderBy: () => chain, limit: () => chain, for: () => chain,
    });
    return chain;
  });
  return { select } as unknown as DbOrTx;
}

function officialHero(build: CharacterBuild) {
  return { hero: { id: heroId, name: build.name, classId: build.classId, level: build.level,
    build, ownerId, status: "active", archivedAt: null, vitals: null },
    ownerName: "Jogador QA", ownerEmail: "qa@example.invalid", campaignTitle: "Campanha QA",
    campaignStatus: "active", memberStatus: "active" };
}

beforeEach(() => {
  vi.stubEnv("ARENA_CAMPAIGN_SANDBOX_ENABLED", "true");
  vi.stubEnv("ARENA_CAMPAIGN_SANDBOX_ALLOWLIST", "");
  vi.stubEnv("ANIMAL_COMPANIONS_ENABLED", "false");
});
afterEach(() => vi.unstubAllEnvs());

describe("Arena livre de restrição de tendência para heróis oficiais", () => {
  test("ficha global já cadastrada de Ramza entra sem modificar a composição nem a regra de edição", async () => {
    const build = ramza();
    const before = structuredClone(build);
    expect(alignmentRestrictionForBuild(build, build.alignment)).not.toBeNull();
    const result = await resolvePlayableHero(selectRows([{ row: { id: characterId, ownerId, build }, ownerName: "Jogador QA" }]), ownerId, accountRef);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.hero.build.alignment).toBe("NB");
      expect(result.hero.build.classes).toEqual(build.classes);
    }
    expect(build).toEqual(before);
  });

  test("herói oficial de campanha também entra e aparece na seleção", async () => {
    const build = ramza();
    const found = officialHero(build);
    const result = await resolvePlayableHero(selectRows([found], []), ownerId, campaignRef);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.hero.build.alignment).toBe("NB");
    const list = await listSelectableCampaignHeroes(ownerId, selectRows([{
      heroId, campaignId, build, name: build.name, classId: build.classId, level: build.level,
      vitals: null, campaignTitle: "Campanha QA", updatedAt: new Date(),
    }], []));
    expect(list.heroes).toHaveLength(1);
    expect(list.heroes[0]?.ref).toEqual(campaignRef);
  });

  test("propriedade e piloto continuam impedindo acesso indevido", async () => {
    const build = ramza();
    const unauthorized = await resolvePlayableHero(selectRows([{ row: { id: characterId, ownerId, build } }]), "outro", accountRef);
    expect(unauthorized).toMatchObject({ ok: false, status: 404 });
    const campaignUnauthorized = await resolvePlayableHero(selectRows([]), "outro", campaignRef);
    expect(campaignUnauthorized).toMatchObject({ ok: false, status: 404 });
    vi.stubEnv("ARENA_CAMPAIGN_SANDBOX_ALLOWLIST", "outra-pessoa");
    const blocked = await resolvePlayableHero(selectRows([officialHero(build)]), ownerId, campaignRef);
    expect(blocked).toMatchObject({ ok: false, reason: "sandbox_allowlist_blocked" });
  });

  test("herói arquivado ou membro revogado continua bloqueado", async () => {
    const found = officialHero(ramza());
    const archived = await resolvePlayableHero(selectRows([{ ...found, hero: { ...found.hero, status: "archived", archivedAt: new Date() } }]), ownerId, campaignRef);
    expect(archived).toMatchObject({ ok: false, reason: "campaign_hero_archived" });
    const revoked = await resolvePlayableHero(selectRows([{ ...found, memberStatus: "revoked" }]), ownerId, campaignRef);
    expect(revoked).toMatchObject({ ok: false, reason: "campaign_member_revoked" });
  });
});
