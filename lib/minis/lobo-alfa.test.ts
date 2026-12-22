import { describe, expect, it } from "vitest";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import { defaultPilotParty } from "@/lib/campaign/party";
import { startChapterCombat, createInitialCampaignSave, parseCampaignSave } from "@/lib/campaign/storage";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import { combatantVisualMiniId, LOBO_ALFA_TOKEN, WOLF_TOKEN } from "./monster-tokens";
import { resolveMonsterToken } from "./kaykit";

describe("arte do Lobo Alfa da Estrada", () => {
  it("resolve no encontro real do capítulo 1, sem substituir o lobo comum nem sua ficha", () => {
    const chapter = getCampaignChapter(FIRST_CHAPTER_ID)!;
    const { combat, plan } = buildCampaignChapterCombat({
      chapter,
      party: defaultPilotParty(),
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    });
    const enemies = combat.combatants.filter((c) => c.team === "monsters");
    const alpha = enemies.find((c) => c.name === LOBO_ALFA_TOKEN.displayName)!;
    const scout = enemies.find((c) => c.miniId === "wolf" && c.name !== LOBO_ALFA_TOKEN.displayName)!;
    const planAlpha = plan.units.find((u) => u.name === alpha.name)!;
    expect(planAlpha.templateId).toBe("wolf");
    const original = adaptiveMonster(planAlpha);
    expect(alpha.size).toBe(original.size);
    expect(alpha.cr).toBe(original.cr);
    expect(alpha.maxHp).toBe(planAlpha.hpOverride ?? original.hp);
    expect(alpha.reachFeet).toBe(original.reachFeet);
    expect(alpha.attacks[0]?.name).toBe("Mordida");
    expect(alpha.saves).toEqual(original.saves);
    expect(resolveMonsterToken(combatantVisualMiniId(alpha))).toBe(LOBO_ALFA_TOKEN);
    expect(resolveMonsterToken(combatantVisualMiniId(scout))).toBe(WOLF_TOKEN);
    expect(resolveMonsterToken(combatantVisualMiniId({ ...alpha, miniId: "wolf", id: "arena-enemy-1" }))).toBe(WOLF_TOKEN);
    expect(resolveMonsterToken(combatantVisualMiniId({ ...alpha, miniId: "wolf", name: "Lobo de Elite 1" }))).toBe(WOLF_TOKEN);
    expect(resolveMonsterToken("wolf")).toBe(WOLF_TOKEN);
  });

  it("continua compatível com save anterior que registra miniId wolf", () => {
    const original = startChapterCombat(createInitialCampaignSave());
    // Simula um save v1 anterior à variante, que usa somente miniId wolf.
    const legacy = structuredClone(original);
    for (const unit of legacy.checkpoint?.plan?.units ?? []) delete unit.miniId;
    for (const actor of legacy.activeCombat?.combatants ?? []) {
      if (actor.name === LOBO_ALFA_TOKEN.displayName) actor.miniId = "wolf";
    }
    const { save } = parseCampaignSave(JSON.stringify(legacy));
    const alpha = save.activeCombat?.combatants.find((c) => c.name === LOBO_ALFA_TOKEN.displayName);
    expect(alpha?.miniId).toBe("wolf");
    expect(alpha && combatantVisualMiniId(alpha)).toBe(LOBO_ALFA_TOKEN.id);
    expect(save.checkpoint?.plan).toEqual(legacy.checkpoint?.plan);
  });
});
