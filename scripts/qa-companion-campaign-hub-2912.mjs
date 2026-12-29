// Disposable PostgreSQL + real browser, only synthetic accounts and companions.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const dbUrl = new URL(process.env.DATABASE_URL ?? "");
assert.equal(dbUrl.hostname, "127.0.0.1");
assert.equal(dbUrl.pathname, "/dvinte_companion_hub_qa");
const originUrl = new URL(process.env.BETTER_AUTH_URL ?? "");
assert.equal(originUrl.hostname, "127.0.0.1");
assert.equal(originUrl.protocol, "http:");
assert.equal(process.env.GM_CAMPAIGN_ENABLED, "true");
assert.equal(process.env.ANIMAL_COMPANIONS_ENABLED, "true");
assert(process.env.BETTER_AUTH_SECRET?.includes("companion-hub-qa"));
const origin = originUrl.origin, fixturePath = process.env.COMPANION_HUB_FIXTURE;
assert(fixturePath?.startsWith("/tmp/") && !fixturePath.includes(".."));
const mode = process.argv[2];
assert(["seed", "browser"].includes(mode));
if (mode === "seed") {
  const { auth } = require("../lib/auth.ts"), { db } = require("../lib/db/client.ts");
  const schema = require("../lib/db/schema/index.ts"), store = require("../lib/server/gm-campaign/store.ts");
  const { createCompanionForOwner } = require("../lib/server/companions/store.ts");
  const { DEFAULT_GM_CAMPAIGN_SETTINGS } = require("../lib/game/gm-campaign/types.ts");
  const signup = async (name) => {
    const email = randomUUID() + "@example.invalid", password = randomUUID() + "QA!";
    const { user } = await auth.api.signUpEmail({ body: { name, email, password } });
    return { id: user.id, email, password };
  };
  const fixtures = [];
  const makeBuild = (id, ownerId, name) => ({
    id, ownerId, name, raceId: "human", classId: "druid", level: 13,
    classes: [{ classId: "druid", level: 8 }, { classId: "warshaper", level: 5 }], alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 }, levelScores: { wis: 1 },
    skillRanks: {}, feats: ["natural-bond", "natural-spell", "toughness", "improved-initiative", "iron-will", "combat-casting"],
    weaponId: "quarterstaff", armorId: "leather", shieldId: null, spells: [], xp: 78000, goldCp: 200000, shopRevision: 1,
  });
  for (const width of [1280, 390]) {
    const gm = await signup(`Mestre QA ${width}`), owner = await signup(`Druida QA ${width}`), outsider = await signup(`Outro QA ${width}`);
    const campaign = await store.createGmCampaign(gm.id, { title: `Barda do Dino QA ${width}`, description: "Descartável", alias: "GM", settings: DEFAULT_GM_CAMPAIGN_SETTINGS });
    await store.updateGmCampaign(gm.id, campaign.id, { status: "active" });
    await db.insert(schema.gmMember).values([{ campaignId: campaign.id, userId: owner.id, role: "player", status: "active", alias: "Druida" }, { campaignId: campaign.id, userId: outsider.id, role: "player", status: "active", alias: "Outro" }]);
    const campaignBuild = makeBuild(randomUUID(), owner.id, "Summit Campanha QA"), globalBuild = makeBuild(randomUUID(), owner.id, "Summit Global QA");
    await db.insert(schema.gmHero).values({ id: campaignBuild.id, campaignId: campaign.id, ownerId: owner.id, name: campaignBuild.name, classId: campaignBuild.classId, level: campaignBuild.level, build: campaignBuild, vitals: { currentHp: 94, maxHpSnapshot: 94, nonlethalDamage: 0, conditions: [], updatedAt: new Date().toISOString() } });
    await db.insert(schema.character).values({ id: globalBuild.id, ownerId: owner.id, name: globalBuild.name, raceId: globalBuild.raceId, classId: globalBuild.classId, level: globalBuild.level, xp: globalBuild.xp, build: globalBuild });
    const campaignCompanion = await createCompanionForOwner({ actor: { userId: owner.id, role: "player" }, ownerContext: "gm_hero", ownerEntityId: campaignBuild.id, ownerUserId: owner.id, campaignId: campaign.id, ownerBuild: campaignBuild, name: "Dino Campanha QA", speciesId: "fleshraker" });
    const globalCompanion = await createCompanionForOwner({ actor: { userId: owner.id, role: "player" }, ownerContext: "character", ownerEntityId: globalBuild.id, ownerUserId: owner.id, ownerBuild: globalBuild, name: "Dino Global QA", speciesId: "fleshraker" });
    fixtures.push({ width, gm, owner, outsider, campaignId: campaign.id, heroId: campaignBuild.id, globalHeroId: globalBuild.id, campaignCompanionId: campaignCompanion.record.id, globalCompanionId: globalCompanion.record.id });
  }
  writeFileSync(fixturePath, JSON.stringify(fixtures), { flag: "wx", mode: 0o600 });
  await db.$client.end();
  console.log("Two synthetic campaign/global pairs seeded; credentials not printed.");
  process.exit(0);
}
const { chromium } = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : require("playwright-core");
const fixtures = JSON.parse(readFileSync(fixturePath, "utf8"));
assert.deepEqual(fixtures.map(f => f.width), [1280, 390]);
assert(fixtures.every(f => [f.gm, f.owner, f.outsider].every(a => a.email.endsWith("@example.invalid"))));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true, args: ["--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--mute-audio"] });
const json = async (context, path, method = "GET", data) => {
  const res = await context.request.fetch(origin + path, { method, headers: { origin }, ...(data ? { data } : {}), timeout: 120000 });
  assert.equal(res.status(), 200, path + " " + (await res.text()).slice(0, 220));
  return res.json();
};
try {
  for (const f of fixtures) {
    const login = async a => {
      const ctx = await browser.newContext({ viewport: { width: f.width, height: 900 } });
      await ctx.route("**/*", r => r.request().url().startsWith(`${origin}/`) ? r.continue() : r.abort());
      await json(ctx, "/api/auth/sign-in/email", "POST", { email: a.email, password: a.password });
      return ctx;
    };
    const ctx = await login(f.owner), outsider = await login(f.outsider);
    const campaignPath = `/api/companions/${f.campaignCompanionId}/equipment`;
    const globalPath = `/api/companions/${f.globalCompanionId}/equipment`;
    const initial = await json(ctx, campaignPath), globalBefore = await json(ctx, globalPath);
    assert.equal(initial.companion.ownerContext, "gm_hero");
    assert.equal(initial.companion.maxHp, 52);
    assert.equal(initial.ownerCopper, 200000);
    const forbidden = await outsider.request.get(origin + campaignPath);
    assert([403, 404].includes(forbidden.status()));
    const p = await ctx.newPage(); p.setDefaultTimeout(90000);
    await p.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "nextjs-portal{display:none!important}"; document.head.append(s); }));
    const open = async () => {
      await p.getByRole("button", { name: /Abrir minha ficha/i }).click();
      await p.getByRole("region", { name: "Companheiro animal: Dino Campanha QA" }).waitFor();
      assert.equal(await p.getByText("Dino Global QA", { exact: true }).count(), 0);
      await p.getByTestId("open-companion-sheet").click();
      const dialog = p.getByRole("dialog", { name: /Ficha do companheiro animal: Dino Campanha QA/i });
      await dialog.getByText("Suporte parcial").waitFor();
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `overflow ${f.width}`);
      return dialog;
    };
    await p.goto(`${origin}/mesa/${f.campaignId}?section=sessions`, { waitUntil: "domcontentloaded" });
    let dialog = await open();
    await dialog.getByRole("tab", { name: /Loja de Bardas/i }).click();
    await dialog.getByLabel(/Filtrar por material/i).selectOption("mithral");
    await dialog.getByRole("button", { name: /Barda de Camisão de malha de mithral \(Médio\)/i }).click();
    await dialog.getByRole("button", { name: /Comprar para Dino Campanha QA/i }).click();
    await dialog.getByRole("region", { name: /Confirmação de compra/i }).waitFor();
    assert.deepEqual(await json(ctx, campaignPath), initial, "quote não debita");
    await dialog.getByRole("button", { name: /Confirmar compra/i }).click();
    await dialog.getByText(/Compra concluída/).waitFor();
    const bought = await json(ctx, campaignPath);
    assert.equal(bought.ownerCopper, 80000); assert.equal(bought.companion.equipment.instances.length, 1); assert(!bought.companion.equipment.equippedSlots.armor);
    await dialog.getByRole("button", { name: /^Equipar$/i }).click();
    await dialog.getByText(/Barda equipada no companheiro/).waitFor();
    const equipped = await json(ctx, campaignPath);
    assert.equal(equipped.effects.ac.totalAc, initial.effects.ac.totalAc + 4); assert.equal(equipped.effects.attackRollPenalty, 0);
    assert.equal(equipped.ownerCopper, bought.ownerCopper);
    assert.deepEqual(await json(ctx, globalPath), globalBefore, "ficha global intacta");
    await p.reload({ waitUntil: "domcontentloaded" });
    dialog = await open();
    assert.deepEqual(await json(ctx, campaignPath), equipped, "reload mantém o equipamento");
    await dialog.getByRole("button", { name: /^Desequipar$/i }).click();
    await dialog.getByText(/Barda removida/).waitFor();
    await dialog.getByRole("tab", { name: /Mochila/i }).click();
    await dialog.getByRole("button", { name: /^Vender$/i }).click();
    await dialog.getByRole("button", { name: /Confirmar venda/i }).click();
    await dialog.getByText(/Venda concluída/).waitFor();
    const sold = await json(ctx, campaignPath);
    assert.equal(sold.ownerCopper, 140000); assert.equal(sold.companion.equipment.instances.length, 0); assert.equal(sold.effects.ac.totalAc, initial.effects.ac.totalAc);
    assert.deepEqual(await json(ctx, globalPath), globalBefore);
    console.log(`PASS ${f.width}px: campanha owner + quote + compra + equip + reload + venda; acesso alheio negado e global intacto`);
    await ctx.close(); await outsider.close();
  }
} finally { await browser.close(); }
