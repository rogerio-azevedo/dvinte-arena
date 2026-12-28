import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { combatantFromBuild } from "@/lib/game/build-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { advanceHeroVitalsGameTime, applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import { applyAction, startCombat } from "@/lib/rules/combat/engine";
import { createInteractiveRollsState } from "@/lib/rules/interactive-rolls";
import { applyDamage } from "@/lib/rules/conditions";
import { hasSpellImmunityAgainst } from "@/lib/rules/spells/p1a-rules";
import { isImmuneToMindAffecting } from "@/lib/rules/spells/p2-rules";
import type { CharacterBuild, CombatAction, Combatant } from "@/lib/rules/types";
import { hydrateReadOnlyCombatantFromVitals } from "@/lib/rules/effective-sheet";
import { applyStoryHeroVitalsToCombatant, parseCanonicalPartyVitals, extractCanonicalStoryHeroVitals } from "@/lib/campaign/journey-resources";
import { arenaPayload } from "@/lib/server/arena-payload";

const QA_DB_URL = process.env.P6_QA_DATABASE_URL?.trim();

function build(id: string, ownerId: string, kind: "cleric" | "wizard"): CharacterBuild {
  return {
    id, ownerId, name: "P6 QA " + kind, raceId: "human", classId: kind,
    level: 16, alignment: "LB",
    baseScores: { str: 14, dex: 14, con: 14, int: 24, wis: 24, cha: 22 },
    skillRanks: { concentration: 19 }, feats: ["toughness", "extend-spell"],
    weaponId: "quarterstaff", armorId: null, shieldId: null, spells: [],
    xp: 120000, goldCp: 0,
    ...(kind === "cleric" ? { deityId: "pelor", domains: ["domain:sun", "domain:protection"] } : {}),
    grimoire: {
      revision: 1,
      preparedSpells: kind === "cleric"
        ? { "cleric:1": ["entropic-shield", "protection-from-chaos"], "cleric:6": ["bears-endurance-mass"], "cleric:8": ["spell-immunity-greater"] }
        : { "wizard:2": ["protection-from-arrows", "invisibility"], "wizard:4": ["crushing-despair", "shout"], "wizard:8": ["horrid-wilting"] },
      domainPreparedSpells: kind === "cleric" ? { "cleric:8": "mind-blank" } : {},
    },
  };
}
const effect = (actor: Combatant, id: string) => actor.activeEffects?.find(e => e.effectSpecId === "spell:" + id);

describe.skipIf(!QA_DB_URL)("P6 — PostgreSQL local descartável", () => {
  test("preparos exatos, CAS, reload dos vitais da Mesa e Arena PvP com projeção privada", async () => {
    const parsed = new URL(QA_DB_URL!);
    if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname) || parsed.pathname !== "/dvinte_p6_qa") {
      throw new Error("Use exclusivamente o banco local descartável dvinte_p6_qa.");
    }
    process.env.DATABASE_URL = QA_DB_URL!;
    process.env.BETTER_AUTH_SECRET = "qa-p6-spells-secret-local-32-chars";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const { createArena, loadArena, saveArena, authorizeArenaParticipant } = await import("@/lib/server/arenas");
    const store = await import("./store");
    const createUser = async (name: string) => (await auth.api.signUpEmail({
      body: { name, email: randomUUID() + "@dvinte.local", password: "SyntheticP6Test2026!" },
    })).user;
    const gm = await createUser("GM P6 QA");
    const player = await createUser("Cleric P6 QA");
    const opponent = await createUser("Wizard P6 QA");
    const cleric = build(randomUUID(), player.id, "cleric");
    const wizard = build(randomUUID(), opponent.id, "wizard");
    const lobbyId = "qa-p6-lobby-" + randomUUID();
    const arenaId = "qa-p6-arena-" + randomUUID();
    let campaignId: string | undefined;
    try {
      await db.insert(schema.character).values([cleric,wizard].map(b => ({
        id: b.id, ownerId: b.ownerId!, name: b.name, raceId: b.raceId, classId: b.classId, level: b.level, xp: b.xp, build: b,
      })));
      const globalBefore = await db.select().from(schema.character).where(eq(schema.character.id, cleric.id));
      const camp = await store.createGmCampaign(gm.id, {
        title: "QA P6", description: "Descartável", alias: "GM P6",
        settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, showEnemyHpToPlayers: false },
      });
      campaignId = camp.id;
      await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
      const invite = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 2 });
      const boundCleric = await store.acceptGmInvite(player.id, "Clérigo", invite.token, { alias: "Clérigo", characterId: cleric.id });
      const boundWizard = await store.acceptGmInvite(opponent.id, "Mago", invite.token, { alias: "Mago", characterId: wizard.id });
      const session = await store.openGmSession(gm.id, camp.id, { mapPresetId: "camp-night" });
      const heroId = boundCleric.heroId!;
      const allyId = boundWizard.heroId!;
      const snap = () => store.readGmSessionSnapshot(gm.id, camp.id, session.sessionId);
      const cmd = async (uid: string, command: Parameters<typeof store.executeGmSessionCommand>[3]["command"]) =>
        store.executeGmSessionCommand(uid, camp.id, session.sessionId, {
          expectedRevision: (await snap()).revision, idempotencyKey: randomUUID(), command,
        });
      await cmd(gm.id, { type: "scene_set_map", mapRef: { kind: "blank", mode: "grid", width: 16, height: 14 } });
      await cmd(gm.id, { type: "scene_move_hero", heroId, position: { x: 4, y: 4 } });
      await cmd(gm.id, { type: "scene_move_hero", heroId: allyId, position: { x: 5, y: 4 } });
      const base = combatantFromBuild({ ...cleric, id: heroId }, { x: 4, y: 4 });
      const baseHp = base.maxHp;
      const prep = (id: string) => base.preparedEntries!.find(e => e.spellId === id)!;
      expect(prep("mind-blank")).toMatchObject({ circle: 8, domainRestricted: true, spent: false });
      expect(prep("spell-immunity-greater")).toMatchObject({ circle: 8, domainRestricted: false, spent: false });
      const sceneCast = (id: string, immunity?: string[]) => ({
        type: "scene_cast_buff" as const, heroId, targetHeroId: heroId,
        preparedEntryId: prep(id).entryId, ...(immunity ? { spellImmunityIds: immunity } : {}),
      });
      const bearEnvelope = {
        expectedRevision: (await snap()).revision, idempotencyKey: randomUUID(), command: sceneCast("bears-endurance-mass"),
      };
      const bearResult = await store.executeGmSessionCommand(player.id, camp.id, session.sessionId, bearEnvelope);
      expect(await store.executeGmSessionCommand(player.id, camp.id, session.sessionId, bearEnvelope)).toEqual(bearResult);
      const liveVitals = async () => (await snap()).members.find(m => m.heroId === heroId)!.vitals!;
      const firstVitals = await liveVitals();
      expect(firstVitals.currentHp).toBe(baseHp + 32);
      expect(firstVitals.activeEffects?.find(e => e.effectSpecId === "spell:bears-endurance-mass")?.conBonusHpGranted).toBe(32);
      expect((firstVitals.spentPreparedEntryIds ?? []).filter(id => id === prep("bears-endurance-mass").entryId)).toHaveLength(1);
      await expect(cmd(player.id, sceneCast("bears-endurance-mass"))).rejects.toThrow();
      await cmd(player.id, sceneCast("entropic-shield"));
      await cmd(player.id, sceneCast("protection-from-chaos"));
      await expect(cmd(player.id, sceneCast("spell-immunity-greater", ["meteor-swarm"]))).rejects.toThrow();
      await cmd(player.id, sceneCast("mind-blank"));
      expect((await liveVitals()).spentPreparedEntryIds).not.toContain(prep("spell-immunity-greater").entryId);
      await cmd(player.id, sceneCast("spell-immunity-greater", ["horrid-wilting", "polar-ray"]));
      const vitals = await liveVitals();
      expect((vitals.spentPreparedEntryIds ?? []).sort()).toEqual([
        "bears-endurance-mass", "entropic-shield", "protection-from-chaos", "mind-blank", "spell-immunity-greater",
      ].map(id => prep(id).entryId).sort());
      const persisted = (await db.select().from(schema.gmHero).where(eq(schema.gmHero.id, heroId)))[0]!;
      expect(persisted.build.grimoire?.domainPreparedSpells).toEqual(cleric.grimoire!.domainPreparedSpells);
      expect(persisted.vitals.activeEffects).toEqual(vitals.activeEffects);
      expect(vitals.activeEffects?.find(e => e.effectSpecId === "spell:entropic-shield")?.rangedAttackRollMissChancePercent).toBe(20);
      expect(vitals.activeEffects?.find(e => e.effectSpecId === "spell:protection-from-chaos")?.alignmentWard).toMatchObject({ pole: "chaos", radiusFeet: 0 });
      expect(vitals.activeEffects?.find(e => e.effectSpecId === "spell:mind-blank")?.grantsMindBlank).toBe(true);
      expect(vitals.activeEffects?.find(e => e.effectSpecId === "spell:spell-immunity-greater")?.spellImmunitySpellIds).toEqual(["horrid-wilting", "polar-ray"]);
      const rehydrated = combatantFromBuild({ ...cleric, id: heroId }, { x: 4, y: 4 });
      applyHeroVitalsToCombatant(rehydrated, vitals);
      expect(rehydrated.maxHp, "PV máximos reais após recarregar a Mesa").toBe(baseHp + 32);
      expect(rehydrated.hp, "PV atuais reais após outros buffs/reload").toBe(baseHp + 32);
      expect(hasSpellImmunityAgainst(rehydrated, "horrid-wilting")).toBe(true);
      expect(isImmuneToMindAffecting(rehydrated)).toMatch(/Mente em Branco/);

      applyHeroVitalsToCombatant(rehydrated, vitals);
      expect([rehydrated.hp, rehydrated.maxHp]).toEqual([baseHp + 32, baseHp + 32]);
      const readOnly = hydrateReadOnlyCombatantFromVitals(cleric, vitals);
      expect([readOnly.hp, readOnly.maxHp]).toEqual([baseHp + 32, baseHp + 32]);
      // Story persiste teto base, mas conserva PV reais e reidrata o recibo uma vez.
      const storyVitals = extractCanonicalStoryHeroVitals(rehydrated, cleric, "2026-12-27T00:00:00Z");
      expect([storyVitals.currentHp, storyVitals.maxHpSnapshot]).toEqual([baseHp + 32, baseHp]);
      const parsedStory = parseCanonicalPartyVitals({ [cleric.id]: storyVitals }, [cleric], { strict: true })!;
      const storyActor = combatantFromBuild(cleric, { x: 4, y: 4 });
      applyStoryHeroVitalsToCombatant(storyActor, parsedStory[cleric.id]);
      expect([storyActor.hp, storyActor.maxHp]).toEqual([baseHp + 32, baseHp + 32]);
      const hurt = { ...vitals, currentHp: 20 };
      const expired = advanceHeroVitalsGameTime(hurt, 8 * 3600, "2026-12-27T08:00:00Z", { effectiveMaxHpSnapshot: true });
      expect(expired.currentHp).toBe(-12);
      expect(expired.conditions).toContain("dead");
      expect(expired.maxHpSnapshot).toBe(baseHp);
      expect(advanceHeroVitalsGameTime(expired, 6, "2026-12-27T08:00:06Z").currentHp).toBe(-12);
      await cmd(gm.id, { type: "rest_party", fullHeal: false });
      const afterRest = await liveVitals();
      expect(afterRest.currentHp).toBe(baseHp);
      expect(afterRest.maxHpSnapshot).toBe(baseHp);
      expect(afterRest.activeEffects?.find(e => e.effectSpecId === "spell:bears-endurance-mass")).toBeUndefined();
      expect(afterRest.activeEffects?.find(e => e.effectSpecId === "spell:mind-blank")?.grantsMindBlank).toBe(true);
      expect(afterRest.spentPreparedEntryIds).toEqual([]);
      applyHeroVitalsToCombatant(rehydrated, afterRest);
      expect([rehydrated.hp, rehydrated.maxHp]).toEqual([baseHp, baseHp]);

      // Arena PvP: snapshots independentes, CAS real e projeção do oponente.
      await db.insert(schema.lobby).values({ id: lobbyId, code: "P6" + randomUUID().slice(0,6), hostId: player.id, status: "running" });
      const sbxC = { ...cleric, id: "sbx_p6c_" + randomUUID() };
      const sbxW = { ...wizard, id: "sbx_p6w_" + randomUUID() };
      const c = combatantFromBuild(sbxC, { x: 4, y: 4 });
      const w = combatantFromBuild(sbxW, { x: 5, y: 4 });
      w.team = "monsters";
      const combat = startCombat({ seed: 812, party: [c], monsters: [w], map: { width: 16, height: 14, walls: [] } });
      await createArena({
        id: arenaId, mode: "pvp", progressionPolicy: "sandbox", lobbyId, stage: 1, seed: 812, title: "QA P6 Arena",
        builds: [sbxC, sbxW], combat,
        participants: [[sbxC, cleric], [sbxW, wizard]].map(([instance, original]) => ({
          userId: instance.ownerId!, instanceId: instance.id, characterId: null,
          sourceKind: "account-character", sourceCharacterId: original.id,
          sourceCampaignId: null, sourceGmHeroId: null, sourceRevision: null, buildSnapshot: instance,
        })),
      }, db);
      const load = async () => (await loadArena(arenaId))!;
      const cast = async (actorId: string, spellId: string, targetId: string, extra: Pick<CombatAction, "targetIds" | "spellImmunityIds"> = {}) => {
        const record = await load();
        // Fixture: isolate turns; actions still go through authoritative combat engine and CAS persistence.
        record.combat.turnIndex = record.combat.initiative.findIndex(i => i.id === actorId);
        const actor = record.combat.combatants.find(x => x.id === actorId)!;
        actor.usedStandard = actor.usedMove = actor.usedFullRound = false;
        const entry = actor.preparedEntries!.find(e => e.spellId === spellId && !e.spent)!;
        const next = applyAction(record.combat, { type: "cast", actorId, targetId, spellId, preparedEntryId: entry.entryId, ...extra });
        const attempts = await Promise.all([saveArena({ ...record, combat: next }), saveArena({ ...record, combat: next })]);
        expect(attempts.filter(r => r.ok)).toHaveLength(1);
        const reloaded = await load();
        expect(reloaded.combat.combatants.find(x => x.id === actorId)!.preparedEntries!.find(e => e.entryId === entry.entryId)?.spent).toBe(true);
        return reloaded;
      };
      await cast(w.id, "protection-from-arrows", w.id);
      let arena = await load();
      const arrowActor = arena.combat.combatants.find(x => x.id === w.id)!;
      expect(effect(arrowActor, "protection-from-arrows")?.damageReductionEffect).toMatchObject({
        amount: 10, bypass: "magic", remainingAbsorption: 100, maxAbsorption: 100, scope: "ranged-weapons-only",
      });
      expect(applyDamage(arrowActor, 14, { damageType: "piercing", attackKind: "ranged", magical: false })).toBe(4);
      expect(applyDamage(arrowActor, 14, { damageType: "piercing", attackKind: "ranged", magical: true })).toBe(14);
      expect((await saveArena(arena)).ok).toBe(true);
      expect(effect((await load()).combat.combatants.find(x => x.id === w.id)!, "protection-from-arrows")?.damageReductionEffect?.remainingAbsorption).toBe(90);
      await cast(c.id, "bears-endurance-mass", c.id, { targetIds: [c.id] });
      await cast(c.id, "entropic-shield", c.id);
      await cast(c.id, "protection-from-chaos", c.id);
      await cast(c.id, "spell-immunity-greater", c.id, { spellImmunityIds: ["horrid-wilting"] });
      await cast(c.id, "mind-blank", c.id);
      arena = await load();
      const live = arena.combat.combatants.find(x => x.id === c.id)!;
      expect(effect(live, "bears-endurance-mass")?.conBonusHpGranted).toBe(32);
      expect(live.hp).toBe(c.hp + 32);
      expect(live.maxHp).toBe(c.maxHp + 32);
      expect(effect(live, "entropic-shield")?.rangedAttackRollMissChancePercent).toBe(20);
      expect(effect(live, "protection-from-chaos")?.alignmentWard?.pole).toBe("chaos");
      expect(effect(live, "spell-immunity-greater")?.spellImmunitySpellIds).toEqual(["horrid-wilting"]);
      expect(effect(live, "mind-blank")?.grantsMindBlank).toBe(true);
      expect(arena.builds.find(b => b.id === c.id)?.grimoire?.domainPreparedSpells).toEqual(cleric.grimoire?.domainPreparedSpells);
      const hp = live.hp;
      await cast(w.id, "horrid-wilting", c.id, { targetIds: [c.id] });
      await cast(w.id, "crushing-despair", c.id);
      arena = await load();
      const after = arena.combat.combatants.find(x => x.id === c.id)!;
      expect(after.hp).toBe(hp);
      expect(effect(after, "crushing-despair")).toBeUndefined();
      const opponentView = arenaPayload(arena, opponent.id);
      expect(opponentView.combat.combatants.find(x => x.id === c.id)?.preparedEntries).toBeUndefined();
      expect(opponentView.combat.combatants.find(x => x.id === c.id)?.activeEffects).toEqual([]);
      expect(opponentView.builds.find(b => b.id === c.id)?.grimoire).toBeUndefined();
      expect((await authorizeArenaParticipant(arena, gm.id, { mutate: false, surface: "arena_get" })).ok).toBe(false);

      // TR interativo P6 em cone: o dono recebe somente a continuação redigida,
      // resolve o pedido após reload; segundo save/replay não cobra novamente.
      arena.combat.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: Date.now() }, "combat");
      expect((await saveArena(arena)).ok).toBe(true);
      const queued = await cast(w.id, "shout", c.id);
      const request = queued.combat.interactiveRolls?.pending.find(r => r.actorId === c.id && r.saveType === "fort");
      expect(request).toBeDefined();
      expect(request!.result).toBeUndefined();
      const projected = arenaPayload(queued, player.id).combat.interactiveRolls!.pending.find(r => r.id === request!.id)!;
      expect(projected.continuation).toEqual({ kind: request!.continuation.kind });
      const afterRoll = applyAction(queued.combat, {
        type: "resolve-roll", actorId: c.id, rollRequestId: request!.id,
      }, { nowMs: Date.now(), rollResolutionSource: "manual", rollResolvedByUserId: player.id });
      expect(afterRoll.interactiveRolls!.pending).toHaveLength(0);
      expect(afterRoll.combatants.find(x => x.id === c.id)!.hp).toBeLessThan(hp);
      expect((await saveArena({ ...queued, combat: afterRoll })).ok).toBe(true);
      expect((await saveArena({ ...queued, combat: afterRoll })).ok).toBe(false);
      const afterRollReload = await load();
      expect(afterRollReload.combat.combatants.find(x => x.id === c.id)!.hp).toBe(afterRoll.combatants.find(x => x.id === c.id)!.hp);
      const enemySaveLog = arenaPayload(afterRollReload, opponent.id).combat.log.filter(e => e.type === "save" && e.targetId === c.id);
      expect(enemySaveLog.length).toBeGreaterThan(0);
      expect(enemySaveLog.every(e => e.dc === undefined && e.check === undefined)).toBe(true);
      await cast(w.id, "invisibility", w.id);
      const ownerView = arenaPayload(await load(), player.id);
      expect(JSON.stringify(ownerView)).not.toContain(w.id);
      expect(await db.select().from(schema.character).where(eq(schema.character.id, cleric.id))).toEqual(globalBefore);
    } finally {
      await db.delete(schema.arena).where(eq(schema.arena.id, arenaId));
      await db.delete(schema.lobby).where(eq(schema.lobby.id, lobbyId));
      if (campaignId) {
        await db.delete(schema.gmCommand).where(eq(schema.gmCommand.campaignId, campaignId));
        await db.delete(schema.gmEvent).where(eq(schema.gmEvent.campaignId, campaignId));
        await db.delete(schema.gmSession).where(eq(schema.gmSession.campaignId, campaignId));
        await db.delete(schema.gmInvite).where(eq(schema.gmInvite.campaignId, campaignId));
        await db.delete(schema.gmHero).where(eq(schema.gmHero.campaignId, campaignId));
        await db.delete(schema.gmMember).where(eq(schema.gmMember.campaignId, campaignId));
        await db.delete(schema.gmCampaign).where(eq(schema.gmCampaign.id, campaignId));
      }
      for (const b of [cleric,wizard]) await db.delete(schema.character).where(eq(schema.character.id, b.id));
      for (const u of [gm,player,opponent]) await db.delete(schema.user).where(eq(schema.user.id, u.id));
    }
  }, 60000);
});
