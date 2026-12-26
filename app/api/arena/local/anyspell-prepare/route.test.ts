import { describe, expect, test, vi } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { equipItem } from "@/lib/game/inventory";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import { POST } from "./route";

vi.mock("@/lib/server/session", () => ({
  getSessionUser: vi.fn(async () => ({ id: "user-sandbox-test", name: "Teste", email: "t@dvinte.local" })),
}));

function makeSandboxCleric13(): { build: CharacterBuild; hasteScrollInstanceId: string } {
  const base: CharacterBuild = {
    id: "sbx_cleric_13_test",
    name: "Clérigo Sandbox 13",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 16 },
    feats: ["improved-initiative"],
    weaponId: "mace",
    armorId: "full-plate",
    shieldId: "heavy-steel",
    spells: ["bless"],
    xp: 78_000,
    goldCp: 3_000_000,
    grimoire: {
      preparedSpells: { "1": ["bless"] },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
  const boughtPeriapt = applyEconomyCommand(base, {
    action: "buy",
    itemId: "periapt-wisdom-4",
    quantity: 1,
    idempotencyKey: "sbx-buy-periapt-wis4",
  });
  if (!boughtPeriapt.ok) throw new Error(boughtPeriapt.error);
  const eqPeriapt = equipItem(boughtPeriapt.build, "periapt-wisdom-4", "neck");
  if (!eqPeriapt.ok) throw new Error(eqPeriapt.error);
  const a = applyClassLevelCommand(
    eqPeriapt.build,
    { action: "set-ritual-approval", ritualId: SPELL_DOMAIN_GM_APPROVAL_ID, approved: true },
    { allowGmRitualApproval: true },
  );
  if (!a.ok) throw new Error(a.error);
  const d = applyGrimoireCommand(a.build, {
    action: "set-domains",
    domains: ["domain:sun", "domain:spell"],
  });
  if (!d.ok) throw new Error(d.error);
  const p6 = applyGrimoireCommand(d.build, {
    action: "prepare",
    spellId: "anyspell-greater",
    slotCircle: 6,
    domainSlot: true,
  });
  if (!p6.ok) throw new Error(p6.error);
  const scroll = applyEconomyCommand(p6.build, {
    action: "scroll-buy",
    spellId: "haste",
    tradition: "arcane",
    spellLevel: 3,
    idempotencyKey: "sbx-haste-scroll",
  });
  if (!scroll.ok) throw new Error(scroll.error);
  const inst = scroll.build.inventoryInstances!.find((i) =>
    i.itemId.startsWith("scroll-arcane-haste-cl"),
  )!;
  return { build: scroll.build, hasteScrollInstanceId: inst.instanceId };
}

describe("POST /api/arena/local/anyspell-prepare", () => {
  test("prepara Anyspell Maior em cópia isolada sem persistir em banco e bloqueia gm-granted (403)", async () => {
    const { build, hasteScrollInstanceId } = makeSandboxCleric13();

    // 1) Bloqueia gm-granted na Arena Sandbox (sem vantagem gratuita)
    const deniedReq = new Request("http://localhost/api/arena/local/anyspell-prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        build,
        command: {
          action: "prepare-anyspell",
          domainSlotCircle: 6,
          spellId: "fly",
          sourceKind: "gm-granted",
          gmAuditNote: "Tentativa sem pergaminho na Arena",
        },
      }),
    });
    const deniedRes = await POST(deniedReq);
    expect(deniedRes.status).toBe(403);

    // 2) Prepara Velocidade a partir do pergaminho arcano possuído na cópia isolada
    const okReq = new Request("http://localhost/api/arena/local/anyspell-prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        build,
        command: {
          action: "prepare-anyspell",
          domainSlotCircle: 6,
          spellId: "haste",
          sourceKind: "scroll",
          sourceInstanceId: hasteScrollInstanceId,
        },
      }),
    });
    const okRes = await POST(okReq);
    expect(okRes.status).toBe(200);
    const okData = (await okRes.json()) as {
      build: CharacterBuild;
      isolated: boolean;
      executable: boolean;
      expectedDc: number;
    };
    expect(okData.isolated).toBe(true);
    expect(okData.executable).toBe(true);
    expect(okData.expectedDc).toBe(20);
    expect(
      okData.build.grimoire?.anyspellPreparations?.["prep:cleric:6:dom:anyspell-greater"]
        ?.arcaneSpellId,
    ).toBe("haste");
    // Pergaminho não consumido
    expect(
      okData.build.inventoryInstances?.find((i) => i.instanceId === hasteScrollInstanceId)?.charges,
    ).toBe(1);

    // 3) Permite resetar preparo pré-combate na cópia isolada
    const clearReq = new Request("http://localhost/api/arena/local/anyspell-prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        build: okData.build,
        command: {
          action: "clear-anyspell",
          domainSlotCircle: 6,
          entryId: "prep:cleric:6:dom:anyspell-greater",
        },
      }),
    });
    const clearRes = await POST(clearReq);
    expect(clearRes.status).toBe(200);
    const clearData = (await clearRes.json()) as { build: CharacterBuild };
    expect(clearData.build.grimoire?.anyspellPreparations).toBeUndefined();
  });
});
