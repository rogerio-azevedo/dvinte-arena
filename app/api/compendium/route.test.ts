import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";
import type {
  CompendiumEntryApiResponse,
  CompendiumSearchApiResponse,
} from "@/lib/data/compendium/display";
import { GET as searchGet } from "./route";
import { GET as entryGet } from "./[id]/route";

function makeReq(pathAndQuery: string): NextRequest {
  return new NextRequest(`http://localhost:3000${pathAndQuery}`);
}

async function callEntry(id: string, query = "") {
  const req = makeReq(`/api/compendium/${encodeURIComponent(id)}${query}`);
  return entryGet(req, { params: Promise.resolve({ id }) });
}

describe("API do Compêndio SRD 3.5 (/api/compendium)", () => {
  test("busca paginada bilíngue, filtros por domínio/círculo/preço/ND/escopo e metadados", async () => {
    const res = await searchGet(makeReq("/api/compendium?q=bola+de+fogo&kind=spell&includeMeta=1"));
    expect(res.status).toBe(200);
    const data = (await res.json()) as CompendiumSearchApiResponse;
    expect(data.items[0]?.id).toBe("fireball");
    expect(data.meta?.totalEntries).toBe(2612);
    expect(data.meta?.countsByKind.spell).toBe(615);
    expect(data.meta?.countsByKind["prestige-class"]).toBe(22);
    expect(data.meta?.countsByKind.monster).toBe(684);

    // Filtro por lista + círculo de magia (Assassino 4º círculo)
    const asnRes = await searchGet(
      makeReq("/api/compendium?kind=spell&spellList=assassin&spellLevel=4"),
    );
    const asnData = (await asnRes.json()) as CompendiumSearchApiResponse;
    expect(asnData.total).toBeGreaterThanOrEqual(5);
    expect(asnData.items.every((item) => item.spellLevels?.assassin === 4)).toBe(true);

    // Filtro por Domínio do Feitiço (Spell Domain, SpC p. 280) — 9 círculos completos
    const spellDomRes = await searchGet(
      makeReq("/api/compendium?kind=spell&spellList=domain:spell&pageSize=20"),
    );
    const spellDomData = (await spellDomRes.json()) as CompendiumSearchApiResponse;
    expect(spellDomData.total).toBe(9);
    expect(spellDomData.items.map((item) => item.id)).toEqual(
      expect.arrayContaining(["anyspell", "anyspell-greater", "mage-armor", "antimagic-field"]),
    );

    // Filtro de monstros por ND e escopo + ordenação
    const monRes = await searchGet(
      makeReq("/api/compendium?kind=monster&editionScope=core&minCr=1&maxCr=3&sort=cr-desc&pageSize=10"),
    );
    const monData = (await monRes.json()) as CompendiumSearchApiResponse;
    expect(monData.items).toHaveLength(10);
    expect(monData.items.every((m) => m.editionScope === "core" && (m.cr ?? 0) >= 1 && (m.cr ?? 99) <= 3)).toBe(
      true,
    );
    expect((monData.items[0]?.cr ?? 0) >= (monData.items[9]?.cr ?? 0)).toBe(true);

    // Filtro de itens mágicos comercializáveis por preço crescente
    const ringRes = await searchGet(
      makeReq("/api/compendium?kind=magic-item&category=ring&pricedOnly=1&maxPriceCp=500000&sort=price-asc"),
    );
    const ringData = (await ringRes.json()) as CompendiumSearchApiResponse;
    expect(ringData.total).toBeGreaterThan(0);
    expect(ringData.items.every((r) => r.priced && (r.priceCp ?? Infinity) <= 500_000)).toBe(true);
    for (let i = 1; i < ringData.items.length; i += 1) {
      expect((ringData.items[i]!.priceCp ?? 0) >= (ringData.items[i - 1]!.priceCp ?? 0)).toBe(true);
    }
  });

  test("Nightstick está pesquisável como bastão comprável e declara suporte parcial", async () => {
    const res = await searchGet(makeReq("/api/compendium?kind=magic-item&category=rod&pricedOnly=1&q=nightstick"));
    const data = (await res.json()) as CompendiumSearchApiResponse;
    expect(data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: "nightstick", priceCp: 750000, support: "partial" })]));
    const detail = await callEntry("nightstick", "?kind=magic-item");
    const body = (await detail.json()) as CompendiumEntryApiResponse;
    expect(body.entry).toMatchObject({ id: "nightstick", editionScope: "dvinte-variant", support: "partial" });
  });

  test("detalhe por ID suporta aliases legados, desambiguação por kind, itens compostos e 404 estrito", async () => {
    // Alias legado
    const maceRes = await callEntry("heavy-mace");
    expect(maceRes.status).toBe(200);
    const maceData = (await maceRes.json()) as CompendiumEntryApiResponse;
    expect(maceData.entry.id).toBe("mace");
    expect(maceData.oglNoticePt).toMatch(/Open Game License/i);

    // Desambiguação por domínio (skill "heal" vs magia "spell-heal")
    const skillHealRes = await callEntry("heal");
    expect(((await skillHealRes.json()) as CompendiumEntryApiResponse).entry.kind).toBe("skill");

    const spellHealRes = await callEntry("heal", "?kind=spell");
    const spellHeal = (await spellHealRes.json()) as CompendiumEntryApiResponse;
    expect(spellHeal.entry.kind).toBe("spell");
    expect(spellHeal.entry.id).toBe("spell-heal");

    // Item composto legado (plus1-longsword -> base longsword + decomposição SRD 3.5)
    const plus1Res = await callEntry("plus1-longsword");
    expect(plus1Res.status).toBe(200);
    const plus1Data = (await plus1Res.json()) as CompendiumEntryApiResponse;
    expect(plus1Data.entry.id).toBe("longsword");
    expect(plus1Data.composed?.totalPriceCp).toBe(231_500);
    expect(plus1Data.composed?.priceBreakdown.length).toBeGreaterThanOrEqual(3);

    // Referências cruzadas resolvidas (potion-cure-light -> cure-light-wounds)
    const potionRes = await callEntry("potion-cure-light");
    const potionData = (await potionRes.json()) as CompendiumEntryApiResponse;
    expect(potionData.related.some((r) => r.id === "cure-light-wounds")).toBe(true);

    // Talentos variante DVinte (Complete Arcane / Complete Divine) com referências cruzadas
    const persistRes = await callEntry("persistent-spell", "?kind=feat");
    expect(persistRes.status).toBe(200);
    const persistData = (await persistRes.json()) as CompendiumEntryApiResponse;
    expect(persistData.entry.namePt).toBe("Magia Persistente");
    expect(persistData.related.some((r) => r.id === "extend-spell")).toBe(true);

    const dmmRes = await callEntry("divine-metamagic", "?kind=feat");
    expect(dmmRes.status).toBe(200);
    const dmmData = (await dmmRes.json()) as CompendiumEntryApiResponse;
    expect(dmmData.entry.namePt).toBe("Metamagia Divina");
    expect(dmmData.related.some((r) => r.id === "extra-turning")).toBe(true);

    // Classes de Prestígio variante DVinte (Complete Divine)
    const ciRes = await callEntry("church-inquisitor", "?kind=prestige-class");
    expect(ciRes.status).toBe(200);
    const ciData = (await ciRes.json()) as CompendiumEntryApiResponse;
    expect(ciData.entry.namePt).toBe("Inquisidor da Igreja");
    expect(ciData.related.some((r) => r.id === "zone-of-truth")).toBe(true);

    const rsopRes = await callEntry("radiant-servant-of-pelor", "?kind=prestige-class");
    expect(rsopRes.status).toBe(200);
    const rsopData = (await rsopRes.json()) as CompendiumEntryApiResponse;
    expect(rsopData.entry.namePt).toBe("Servo Radiante de Pelor");
    expect(rsopData.related.some((r) => r.id === "extra-turning")).toBe(true);

    const wsRes = await callEntry("warshaper", "?kind=prestige-class");
    expect(wsRes.status).toBe(200);
    const wsData = (await wsRes.json()) as CompendiumEntryApiResponse;
    expect(wsData.entry.namePt).toBe("Metamorfo de Guerra");
    expect(wsData.related.some((r) => r.id === "druid")).toBe(true);

    const contRes = await callEntry("contemplative", "?kind=prestige-class");
    expect(contRes.status).toBe(200);
    const contData = (await contRes.json()) as CompendiumEntryApiResponse;
    expect(contData.entry.namePt).toBe("Contemplativo");
    expect(contData.entry.editionScope).toBe("dvinte-variant");
    expect(contData.entry.support).toBe("partial");
    expect(contData.related.some((r) => r.id === "cleric")).toBe(true);

    const anyspellRes = await callEntry("anyspell", "?kind=spell");
    expect(anyspellRes.status).toBe(200);
    const anyspellData = (await anyspellRes.json()) as CompendiumEntryApiResponse;
    expect(anyspellData.entry.editionScope).toBe("dvinte-variant");
    expect(anyspellData.entry.support).toBe("reference");
    expect(anyspellData.related.some((r) => r.id === "anyspell-greater")).toBe(true);

    // 404 estrito sem fallback silencioso
    const missingRes = await callEntry("item-totalmente-inexistente");
    expect(missingRes.status).toBe(404);
    const missingBody = (await missingRes.json()) as { error: string; requestedId: string };
    expect(missingBody.requestedId).toBe("item-totalmente-inexistente");
  });

  test("bestiário unificado: filtros combinados antes da paginação, metadados 3D/suporte, aliases legados e isolamento", async () => {
    // Metadados dinâmicos do Bestiário
    const metaRes = await searchGet(makeReq("/api/compendium?kind=monster&includeMeta=1&pageSize=10"));
    expect(metaRes.status).toBe(200);
    const metaData = (await metaRes.json()) as CompendiumSearchApiResponse;
    expect(metaData.meta?.bestiary?.total).toBe(684);
    expect(metaData.meta?.bestiary?.creatureTypes.length).toBeGreaterThanOrEqual(15);
    expect(metaData.meta?.bestiary?.sizes).toHaveLength(9);
    const tokenCounts = metaData.meta!.bestiary!.countsByToken;
    expect(tokenCounts.unique + tokenCounts.generic + tokenCounts.missing).toBe(684);
    expect(tokenCounts.unique).toBe(684);
    expect(tokenCounts.generic).toBe(0);
    expect(tokenCounts.missing).toBe(0);

    // Filtros combinados em todo o catálogo antes da paginação
    const dragonRes = await searchGet(
      makeReq(
        "/api/compendium?kind=monster&creatureType=Dragon&size=huge&tokenStatus=unique&combatSupport=executable&minCr=11&maxCr=20",
      ),
    );
    const dragonData = (await dragonRes.json()) as CompendiumSearchApiResponse;
    expect(dragonData.total).toBeGreaterThan(0);
    expect(dragonData.items.some((m) => m.id === "red-dragon-adult")).toBe(true);
    expect(
      dragonData.items.every(
        (m) =>
          m.monsterMeta?.creatureType === "Dragon" &&
          m.monsterMeta?.size === "huge" &&
          m.monsterMeta?.tokenStatus === "unique" &&
          m.monsterMeta?.combatSupportStatus === "executable",
      ),
    ).toBe(true);

    // Buscas nominais PT/EN/ID essenciais + verificação de lotes em produção
    for (const [q, expectedId, expectedToken] of [
      ["Dragão Vermelho adulto", "red-dragon-adult", "unique"],
      ["Cão Infernal", "hellhound", "unique"],
      ["Vrock", "vrock", "unique"],
      ["Gnoll", "gnoll", "unique"],
      ["Aasimar guerreiro de 1º nível", "aasimar-1st-level-warrior", "unique"],
      ["Dragão prismático jovem adulto", "prismatic-dragon-young-adult", "unique"],
      ["Gigante do fogo", "fire-giant", "unique"],
      ["Elemental do fogo médio", "fire-elemental-medium", "unique"],
    ] as const) {
      const res = await searchGet(
        makeReq(`/api/compendium?kind=monster&q=${encodeURIComponent(q)}`),
      );
      const data = (await res.json()) as CompendiumSearchApiResponse;
      const hit = data.items.find((m) => m.id === expectedId);
      expect(hit, `Esperava encontrar ${expectedId} buscando "${q}"`).toBeDefined();
      expect(hit?.monsterMeta?.tokenStatus).toBe(expectedToken);
    }

    // Detalhe de monstro com monsterDetail derivado: Vrock (token próprio + habilidades pendentes)
    const vrockRes = await callEntry("vrock", "?kind=monster");
    expect(vrockRes.status).toBe(200);
    const vrockData = (await vrockRes.json()) as CompendiumEntryApiResponse;
    expect(vrockData.entry.id).toBe("vrock");
    expect(vrockData.monsterDetail?.tokenStatus).toBe("unique");
    expect(vrockData.monsterDetail?.combatSupportStatus).toBe("pending");
    expect(vrockData.monsterDetail?.abilityBadges.length).toBeGreaterThan(0);
    expect(vrockData.monsterDetail?.abilities.str).toBeGreaterThan(0);

    // Aliases legados de monstros resolvem para os IDs canônicos sem duplicar o catálogo
    for (const [legacyId, canonicalId] of [
      ["goblin", "goblin-1st-level-warrior"],
      ["kobold", "kobold-1st-level-warrior"],
      ["orc", "orc-1st-level-warrior"],
      ["skeleton", "human-warrior-skeleton"],
      ["zombie", "human-commoner-zombie"],
      ["hobgoblin", "hobgoblin-1st-level-warrior"],
      ["young-adult-red-dragon", "red-dragon-young-adult"],
    ] as const) {
      const res = await callEntry(legacyId, "?kind=monster");
      expect(res.status).toBe(200);
      const data = (await res.json()) as CompendiumEntryApiResponse;
      expect(data.entry.id).toBe(canonicalId);
      expect(data.monsterDetail?.tokenStatus).toBe("unique");
    }

    // Isolamento: artes privadas de campanha e heróis Elandor não entram no Compêndio público
    for (const privateId of [
      "sineiro-corrompido",
      "guardiao-de-bronze",
      "guardiao-do-abismo",
      "valandil",
      "elandor-valandil",
    ]) {
      const res = await callEntry(privateId);
      expect(res.status).toBe(404);
    }
  });
});
