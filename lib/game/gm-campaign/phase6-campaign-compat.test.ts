import { describe, expect, test } from "vitest";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import {
  applyEconomyCommand,
  DEFAULT_SHOP_POLICY,
  shopPolicyFromCampaignSettings,
} from "@/lib/server/economy";
import { combatantFromBuild } from "@/lib/game/build-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { buildSessionSceneState, initialHeroVitals } from "./engine";
import {
  applyGmGrantLootToBuild,
  applyGmIdentifyItemOnBuild,
  redactBuildForPlayer,
} from "./loot";
import { projectEventsForViewer, projectSessionSnapshot } from "./projection";
import {
  gmCampaignSettingsSchema,
  gmSessionCommandSchema,
} from "./schemas";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmCampaignSettings,
  type GmEventEntry,
} from "./types";
import type { CharacterBuild } from "@/lib/rules/types";

function makeHeroBuild(id: string, name: string, goldGp = 5000): CharacterBuild {
  return {
    id,
    name,
    raceId: "human",
    classId: "fighter",
    level: 5,
    alignment: "NB",
    baseScores: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 10 },
    skillRanks: {},
    feats: [],
    weaponId: "longsword",
    armorId: "chain-shirt",
    shieldId: null,
    spells: [],
    xp: 10000,
    goldCp: goldGp * 100,
    bag: ["potion-cure-light"],
  };
}

describe("Fase 6 — Campanha / Mesa do Mestre, Política de Loja e Isolamento", () => {
  test("Política de loja por campanha aplica restrições de aldeia, loja fechada, bloqueios e revenda customizada", () => {
    const hero = makeHeroBuild("h-shop", "Kael", 5000);

    // 1. Aldeia: limite 100 PO, sem itens mágicos, sem pergaminhos, sem forja
    const villageSettings: GmCampaignSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      shopPolicy: {
        shopEnabled: true,
        settlementLabel: "Aldeia",
        maxItemPriceGp: 100,
        allowMagicItems: false,
        allowScrolls: false,
        allowCustomForge: false,
        resaleRatio: 0.5,
        blockedItemIds: ["greatsword"],
      },
    };
    const villagePolicy = shopPolicyFromCampaignSettings(villageSettings);

    // Item mágico bloqueado (403)
    const magicBuy = applyEconomyCommand(
      hero,
      { action: "buy", itemId: "ring-protection-1", quantity: 1 },
      villagePolicy,
    );
    expect(magicBuy.ok).toBe(false);
    if (!magicBuy.ok) expect(magicBuy.status).toBe(403);

    // Pergaminho bloqueado (403)
    const scrollBuy = applyEconomyCommand(
      hero,
      { action: "scroll-buy", spellId: "magic-missile", tradition: "arcane" },
      villagePolicy,
    );
    expect(scrollBuy.ok).toBe(false);
    if (!scrollBuy.ok) expect(scrollBuy.status).toBe(403);

    // Forja sob medida bloqueada (403)
    const forgeBuy = applyEconomyCommand(
      hero,
      {
        action: "compose-buy",
        baseId: "longsword",
        masterwork: true,
        enhancement: 0,
        specialAbilityIds: [],
      },
      villagePolicy,
    );
    expect(forgeBuy.ok).toBe(false);
    if (!forgeBuy.ok) expect(forgeBuy.status).toBe(403);

    // Item bloqueado explicitamente pelo mestre (403)
    const blockedBuy = applyEconomyCommand(
      hero,
      { action: "buy", itemId: "greatsword", quantity: 1 },
      villagePolicy,
    );
    expect(blockedBuy.ok).toBe(false);
    if (!blockedBuy.ok) expect(blockedBuy.status).toBe(403);

    // Armadura completa (1500 PO) acima do teto da aldeia (100 PO) -> 400
    const overLimit = applyEconomyCommand(
      hero,
      { action: "buy", itemId: "full-plate", quantity: 1 },
      villagePolicy,
    );
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) expect(overLimit.status).toBe(400);

    // Item mundano dentro do teto (adaga 2 PO) -> permitido!
    const okBuy = applyEconomyCommand(
      hero,
      { action: "buy", itemId: "dagger", quantity: 1 },
      villagePolicy,
    );
    expect(okBuy.ok).toBe(true);

    // 2. Loja fechada: bloqueia compra e venda (403), mas consumo de poção segue liberado!
    const closedPolicy = shopPolicyFromCampaignSettings({
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      shopPolicy: {
        shopEnabled: false,
        settlementLabel: "Masmorra",
        maxItemPriceGp: null,
        allowMagicItems: true,
        allowScrolls: true,
        allowCustomForge: true,
        resaleRatio: 0.5,
        blockedItemIds: [],
      },
    });
    const closedBuy = applyEconomyCommand(
      hero,
      { action: "buy", itemId: "dagger", quantity: 1 },
      closedPolicy,
    );
    expect(closedBuy.ok).toBe(false);
    if (!closedBuy.ok) expect(closedBuy.status).toBe(403);

    const consumeInDungeon = applyEconomyCommand(
      hero,
      { action: "consume", itemId: "potion-cure-light" },
      closedPolicy,
    );
    expect(consumeInDungeon.ok).toBe(true);

    // 3. Arena livre / padrão permite comprar item mágico normalmente
    const freeBuy = applyEconomyCommand(
      hero,
      { action: "buy", itemId: "ring-protection-1", quantity: 1 },
      DEFAULT_SHOP_POLICY,
    );
    expect(freeBuy.ok).toBe(true);
  });

  test("Saque não identificado oculta propriedades mágicas na projeção do jogador, mantém visível ao mestre e revela após identificação", () => {
    const hero = makeHeroBuild("h-loot", "Lyra", 100);
    const ring = findCompendiumEntry("ring-protection-1")!;
    expect(ring).toBeTruthy();

    // Mestre concede Anel de Proteção +1 NÃO identificado + 250 PO
    const granted = applyGmGrantLootToBuild(hero, {
      campaignId: "camp-1",
      goldDeltaCp: 25000,
      entry: ring,
      quantity: 1,
      identified: false,
      note: "Baú selado",
    });

    expect(granted.build.goldCp).toBe(35000); // 100 PO + 250 PO
    expect(granted.grantedInstances).toHaveLength(1);
    const ringInst = granted.grantedInstances[0]!;
    expect(ringInst.identified).toBe(false);
    // Rótulo público não vaza nome mágico; rótulo secreto tem nome real
    expect(granted.publicLabel).toContain("Anel misterioso não identificado");
    expect(granted.publicLabel).not.toMatch(/Proteção|\+1/i);
    expect(granted.secretLabel).toContain("Anel de Proteção +1");

    // Venda de item não identificado na loja é bloqueada até identificação
    const blockedSell = applyEconomyCommand(
      granted.build,
      { action: "sell", instanceId: ringInst.instanceId },
      DEFAULT_SHOP_POLICY,
    );
    expect(blockedSell.ok).toBe(false);
    if (!blockedSell.ok) expect(blockedSell.error).toMatch(/Identifique/i);

    // Projeção da sessão: jogador NÃO vê nome/bônus/preço mágicos nem eventos secretos; mestre vê TUDO
    const scene = buildSessionSceneState(
      "camp-night",
      [
        {
          heroId: granted.build.id,
          userId: "player-user",
          alias: "Ana",
          build: granted.build,
          vitals: initialHeroVitals(granted.build, new Date().toISOString()),
        },
      ],
      42,
    );
    const events: GmEventEntry[] = [
      {
        id: "ev-1",
        seq: 1,
        visibility: "public",
        kind: "gm-intervention",
        summary: `Lyra recebeu ${granted.publicLabel}.`,
        createdAt: new Date().toISOString(),
      },
      {
        id: "ev-2",
        seq: 2,
        visibility: "gm-secret",
        kind: "gm-intervention",
        summary: `[Segredo] Item real: ${granted.secretLabel}.`,
        createdAt: new Date().toISOString(),
      },
    ];
    const baseSnapshotInput = {
      campaignId: "camp-1",
      campaignTitle: "Ruínas de Valdoria",
      privateNotes: "Boss oculto na sala 3",
      sessionId: "sess-1",
      phase: "scene" as const,
      revision: 3,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members: [
        {
          userId: "gm-user",
          role: "gm" as const,
          alias: "Mestre",
          heroId: null,
          heroName: null,
          heroLevel: null,
          vitals: null,
          online: true,
        },
        {
          userId: "player-user",
          role: "player" as const,
          alias: "Ana",
          heroId: hero.id,
          heroName: hero.name,
          heroLevel: hero.level,
          vitals: null,
          online: true,
        },
      ],
      scene,
      run: null,
      publishedEncounters: [],
      events,
      nowMs: Date.now(),
    };

    const playerView = projectSessionSnapshot({
      ...baseSnapshotInput,
      viewerRole: "player",
      viewerUserId: "player-user",
    });
    const playerRing = playerView.scene.party[0]!.inventoryInstances!.find(
      (i) => i.instanceId === ringInst.instanceId,
    )!;
    expect(playerRing.identified).toBe(false);
    expect(playerRing.itemId).not.toBe("ring-protection-1");
    expect(playerRing.resolved?.namePt).toBe("Anel misterioso não identificado");
    expect(playerRing.resolved?.bonuses).toEqual([]);
    expect(playerRing.resolved?.priceCp).toBeNull();
    expect(playerView.events).toHaveLength(1);
    expect(playerView.events[0]!.summary).not.toContain("Anel de Proteção");

    const gmView = projectSessionSnapshot({
      ...baseSnapshotInput,
      viewerRole: "gm",
      viewerUserId: "gm-user",
    });
    const gmRing = gmView.scene.party[0]!.inventoryInstances!.find(
      (i) => i.instanceId === ringInst.instanceId,
    )!;
    expect(gmRing.itemId).toBe("ring-protection-1");
    expect(gmRing.resolved?.namePt).toBe("Anel de Proteção +1");
    expect(gmRing.resolved?.bonuses.length).toBeGreaterThan(0);
    expect(gmView.events).toHaveLength(2);

    // Mestre identifica o item -> jogador agora vê nome real e bônus completos, e pode vender!
    const identified = applyGmIdentifyItemOnBuild(granted.build, ringInst.instanceId);
    expect(identified.ok).toBe(true);
    if (!identified.ok) return;
    const playerAfterIdentify = redactBuildForPlayer(identified.build);
    const revealedRing = playerAfterIdentify.inventoryInstances!.find(
      (i) => i.instanceId === ringInst.instanceId,
    )!;
    expect(revealedRing.identified).toBe(true);
    expect(revealedRing.itemId).toBe("ring-protection-1");
    expect(revealedRing.resolved?.namePt).toBe("Anel de Proteção +1");

    const okSell = applyEconomyCommand(
      identified.build,
      { action: "sell", instanceId: ringInst.instanceId },
      DEFAULT_SHOP_POLICY,
    );
    expect(okSell.ok).toBe(true);
  });

  test("Isolamento entre contas (eventos privados/secretos), schemas retrocompatíveis e PvP sem interferência", () => {
    // 1. Schemas aceitam settings antigos sem shopPolicy e os novos comandos da Fase 6
    const legacySettings = gmCampaignSettingsSchema.parse({
      version: 1,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "heroic",
    });
    expect(legacySettings.shopPolicy).toBeUndefined();

    expect(
      gmSessionCommandSchema.safeParse({
        type: "gm_grant_loot",
        heroId: "h1",
        goldDeltaCp: 5000,
        itemId: "ring-protection-1",
        identified: false,
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "gm_identify_item",
        heroId: "h1",
        instanceId: "gm:abc",
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "gm_log_manual_effect",
        title: "Armadilha",
        summary: "Fosso de 6 m acionado.",
        rollExpr: "2d6",
        visibility: "public",
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "gm_log_manual_effect",
        title: "Inválido",
        summary: "Expressão malformada",
        rollExpr: "eval(1)",
        visibility: "public",
      }).success,
    ).toBe(false);

    // 2. Isolamento de eventos entre contas (user-A não vê segredo do mestre nem privado de user-B)
    const mixedEvents: GmEventEntry[] = [
      { id: "1", seq: 1, visibility: "public", kind: "system", summary: "Início", createdAt: "2026-01-01T00:00:00Z" },
      { id: "2", seq: 2, visibility: "gm-secret", kind: "gm-intervention", summary: "Segredo", createdAt: "2026-01-01T00:00:01Z" },
      { id: "3", seq: 3, visibility: "actor-private", audienceUserIds: ["user-b"], kind: "check", summary: "Sussurro para B", createdAt: "2026-01-01T00:00:02Z" },
      { id: "4", seq: 4, visibility: "public", kind: "combat", summary: "Ataque", createdAt: "2026-01-01T00:00:03Z" },
    ];
    const forUserA = projectEventsForViewer(mixedEvents, "player", "user-a");
    expect(forUserA.map((e) => e.id)).toEqual(["1", "4"]);
    expect(forUserA.map((e) => e.seq)).toEqual([1, 2]); // Renumerado densamente sem denunciar lacunas

    const forUserB = projectEventsForViewer(mixedEvents, "player", "user-b");
    expect(forUserB.map((e) => e.id)).toEqual(["1", "3", "4"]);

    // 3. Regressão PvP: dois heróis em lados opostos executam combate completo sem interferência de loja/campanha
    const p1 = combatantFromBuild(makeHeroBuild("pvp-1", "Darius"), { x: 4, y: 5 });
    const p2 = combatantFromBuild(makeHeroBuild("pvp-2", "Vex"), { x: 5, y: 5 });
    p2.team = "monsters"; // Lado oposto em duelo PvP
    let pvpState = startCombat({
      seed: 901,
      party: [p1],
      monsters: [p2],
      map: { width: 10, height: 10, walls: [] },
    });
    const firstId = pvpState.initiative[0]!.id;
    const legal = getLegalActions(pvpState, firstId);
    const atk = legal.find((a) => a.type === "attack");
    expect(atk).toBeTruthy();
    pvpState = applyAction(pvpState, atk!);
    expect(pvpState.actionLog).toHaveLength(1);
  });
});
