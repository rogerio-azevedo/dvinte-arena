import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { getLegalActions } from "@/lib/rules/combat/engine";
import { effectiveAbilityScoreFast } from "@/lib/rules/ability-breakdown";
import { restoreRng, rollD20 } from "@/lib/rules/dice";
import type { CharacterBuild, CombatAction, Combatant } from "@/lib/rules/types";

// Explicit disposable local database only; never fall back to DATABASE_URL.
const QA_DB = process.env.P7_IDIOCY_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("P7 Toque da Idiotice — Mesa PG", () => {
  test("dono, C2 exato, toque/RM/d6, NPC-only, ACL, replay e reload", async () => {
    const url = new URL(QA_DB!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/dvinte_p7_idiocy_qa") throw Error("Use exclusivamente dvinte_p7_idiocy_qa local descartável.");
    process.env.DATABASE_URL = QA_DB!;
    process.env.BETTER_AUTH_SECRET = "p7-idiocy-synthetic-disposable-local-only-secret";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const store = await import("./store");
    const user = async (name: string) => (await auth.api.signUpEmail({ body: { name, email: randomUUID() + "@example.invalid", password: randomUUID() + "QA!" } })).user;
    const gm = await user("GM Idiocy QA"), p = await user("Mago Idiocy QA"), q = await user("Alvo PC QA");
    const spell = "touch-of-idiocy";
    const wizard: CharacterBuild = {
      ...generateCharacter({ classId: "wizard", level: 9, seed: 701, raceId: "human" }),
      id: randomUUID(), ownerId: p.id, name: "Mago Idiocy QA", armorId: null, shieldId: null,
      baseScores: { str: 18, dex: 18, con: 12, int: 24, wis: 10, cha: 8 },
      grimoire: { preparedSpells: { "wizard:2": [spell, spell] }, revision: 1 },
    };
    const fighter: CharacterBuild = { ...generateCharacter({ classId: "fighter", level: 9, seed: 702, raceId: "human" }), id: randomUUID(), ownerId: q.id, name: "PC Idiocy QA" };
    await db.insert(schema.character).values([wizard, fighter].map(b => ({ id: b.id, ownerId: b.ownerId!, name: b.name, raceId: b.raceId, classId: b.classId, level: b.level, xp: b.xp, build: b })));
    const globalBefore = await db.select().from(schema.character).where(eq(schema.character.id, wizard.id));
    const camp = await store.createGmCampaign(gm.id, { title: "QA Idiocy", description: "Banco local descartável", alias: "GM", settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "individual", enforceIlluminationConcealment: true } });
    await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
    const invite = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 2 });
    const w = (await store.acceptGmInvite(p.id, "Mago", invite.token, { alias: "Mago", characterId: wizard.id })).heroId!;
    const f = (await store.acceptGmInvite(q.id, "Alvo", invite.token, { alias: "Alvo", characterId: fighter.id })).heroId!;
    const ids = { victim: "qa-idiocy-victim", resistant: "qa-idiocy-resistant", hidden: "qa-idiocy-hidden", far: "qa-idiocy-far" };
    const units = [
      { unitId: ids.victim, label: "NPC Idiocy QA", position: { x: 4, y: 4 } },
      { unitId: ids.resistant, label: "NPC RM QA", position: { x: 3, y: 3 } },
      { unitId: ids.hidden, label: "NPC invisível QA", position: { x: 2, y: 4 } },
      { unitId: ids.far, label: "NPC distante QA", position: { x: 12, y: 9 } },
    ].map(u => ({ ...u, source: { kind: "srd" as const, templateId: "orc" }, team: "monsters" as const, control: "manual" as const }));
    const draft = await store.saveGmEncounterDraft(gm.id, camp.id, { schemaVersion: 1, title: "QA Idiocy", objective: "QA", publicDescription: "QA", mapPresetId: "blank:grid", mapRef: { kind: "blank", mode: "grid", width: 16, height: 12 }, aiDifficulty: "adventurer", partySpawns: [{ x: 3, y: 4 }, { x: 3, y: 5 }], units });
    const published = await store.publishGmEncounter(gm.id, camp.id, draft.id);
    const sess = await store.openGmSession(gm.id, camp.id, { mapPresetId: "camp-night" });
    const snap = (uid = gm.id) => store.readGmSessionSnapshot(uid, camp.id, sess.sessionId);
    type Command = Parameters<typeof store.executeGmSessionCommand>[3]["command"];
    const envelope = async (command: Command) => ({ expectedRevision: (await snap()).revision, idempotencyKey: randomUUID(), command });
    const send = (uid: string, e: Awaited<ReturnType<typeof envelope>>) => store.executeGmSessionCommand(uid, camp.id, sess.sessionId, e);
    const cmd = async (uid: string, c: Command) => send(uid, await envelope(c));
    const combat = async () => (await snap()).encounter!.combat;
    const unit = async (id: string) => (await combat()).combatants.find(c => c.id === id)!;
    await cmd(gm.id, { type: "scene_set_map", mapRef: { kind: "blank", mode: "grid", width: 16, height: 12 } });
    await cmd(gm.id, { type: "scene_move_hero", heroId: w, position: { x: 3, y: 4 } });
    await cmd(gm.id, { type: "scene_move_hero", heroId: f, position: { x: 3, y: 5 } });
    await cmd(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 701 });
    const owners = new Map([[w, p.id], [f, q.id], ...Object.values(ids).map(id => [id, gm.id] as const)]);
    for (const roll of (await combat()).interactiveRolls?.pending ?? []) {
      const owner = owners.get(roll.actorId); if (!owner) throw Error(`Ator sintético desconhecido: ${roll.actorId}`);
      await cmd(owner, { type: "combat_action", action: { type: "resolve-roll", actorId: roll.actorId, rollRequestId: roll.id } });
    }
    const readRun = async () => (await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId, sess.sessionId)))[0]!;
    // Only fixture positioning/attributes/RNG. All combat effects, slot debits and roll
    // outcomes below run through actual store commands, not direct state mutation.
    const stage = async () => {
      const run = await readRun(), data = structuredClone(run.data), state = data.combat;
      state.turnIndex = state.initiative.findIndex(i => i.id === w);
      const caster = state.combatants.find(c => c.id === w)!;
      caster.position = { x: 3, y: 4 }; caster.usedStandard = caster.usedMove = caster.usedFullRound = false; caster.arcaneSpellFailurePercent = 0;
      const pc = state.combatants.find(c => c.id === f)!;
      // Hostile PC in reach, with intact owner identity: not merely an ally-target rejection.
      pc.team = "monsters"; pc.position = { x: 3, y: 5 }; pc.attacks = [];
      const positions = new Map([[ids.victim, { x: 4, y: 4 }], [ids.resistant, { x: 3, y: 3 }], [ids.hidden, { x: 2, y: 4 }], [ids.far, { x: 12, y: 9 }]]);
      for (const id of Object.values(ids)) {
        const target = state.combatants.find(c => c.id === id)!;
        target.position = positions.get(id)!; target.attacks = []; target.armorBonus = 20; target.naturalArmor = 10;
        target.abilities = { ...target.abilities, dex: 10, int: 16, wis: 3, cha: 1 };
        target.spellResistance = id === ids.resistant ? 100 : 5;
      }
      const hidden = state.combatants.find(c => c.id === ids.hidden)!;
      hidden.activeEffects = [{ id: "qa-invisibility", effectSpecId: "spell:invisibility", appliedRound: state.round, conditions: [], durationRounds: 100, remainingRounds: 100 }];
      if (data.vision) { data.vision.enabled = true; data.vision.mode = "individual"; }
      let seeded = false;
      for (let seed = 1; seed < 10000; seed++) { const r = restoreRng(seed); if (rollD20(r) >= 15) { state.rngState = seed; seeded = true; break; } }
      expect(seeded).toBe(true);
      await db.update(schema.gmEncounterRun).set({ data }).where(eq(schema.gmEncounterRun.id, run.id));
    };
    const exact = (actor: Combatant, entries: string[]) => expect(actor.preparedEntries!.filter(e => e.spent).map(e => e.entryId).sort()).toEqual([...entries].sort());
    const actionFor = async (targetId: string) => {
      const actor = await unit(w), entry = actor.preparedEntries!.filter(e => e.spellId === spell && e.circle === 2 && !e.spent).at(-1)!;
      expect(entry).toBeTruthy();
      const action: CombatAction = { type: "cast", actorId: w, targetId, spellId: spell, preparedEntryId: entry.entryId };
      expect(getLegalActions(await combat(), w)).toContainEqual(action);
      return { action, entry };
    };
    const effectOf = (target: Combatant) => target.activeEffects?.find(e => e.effectSpecId === `spell:${spell}`);
    await stage();
    expect(await unit(f)).toMatchObject({ ownerId: q.id, team: "monsters", position: { x: 3, y: 5 } });
    expect(await unit(ids.victim)).toMatchObject({ kind: "monster", team: "monsters" });
    expect((await unit(ids.victim)).ownerId).toBeUndefined();
    const baseline = await unit(ids.victim), first = await actionFor(ids.victim), logStart = (await combat()).log.length;
    for (const targetId of [f, ids.hidden, ids.far]) {
      expect(getLegalActions(await combat(), w).some(a => a.spellId === spell && a.targetId === targetId)).toBe(false);
      await expect(cmd(p.id, { type: "combat_action", action: { ...first.action, targetId } })).rejects.toThrow();
    }
    await expect(cmd(p.id, { type: "combat_action", action: { ...first.action, preparedEntryId: undefined } })).rejects.toThrow();
    exact(await unit(w), []);
    const cast = await envelope({ type: "combat_action", action: first.action });
    await expect(send(q.id, cast)).rejects.toThrow();
    const castReceipt = await send(p.id, cast); expect(await send(p.id, cast)).toEqual(castReceipt);
    exact(await unit(w), [first.entry.entryId]);
    const pending = await combat(), sr = pending.interactiveRolls!.pending.find(r => r.continuation.kind === "p7-touch-idiocy")!;
    expect(sr.actorId).toBe(w); expect(sr.kind).toBe("spell-resistance"); expect(sr.result).toBeUndefined();
    const log = pending.log.slice(logStart);
    const hit = log.find(e => e.attackId === spell && e.attackKind === "touch" && e.type === "hit");
    expect(hit).toBeTruthy(); expect(hit!.dc).toBeLessThan(20); // armor/natural armor don't enter touch CA
    expect(effectOf(await unit(ids.victim))).toBeUndefined(); expect((await unit(ids.victim)).hp).toBe(baseline.hp);
    const projected = await snap(p.id);
    expect(JSON.stringify(projected)).not.toContain(ids.hidden);
    expect(JSON.stringify(projected.encounter!.combat.interactiveRolls)).not.toContain("template");
    expect(JSON.stringify(projected.encounter!.combat.interactiveRolls)).not.toContain(first.entry.entryId);
    const resolution = await envelope({ type: "combat_action", action: { type: "resolve-roll", actorId: w, rollRequestId: sr.id } });
    await expect(send(q.id, resolution)).rejects.toThrow(); await expect(send(gm.id, resolution)).rejects.toThrow();
    const receipt = await send(p.id, resolution); expect(await send(p.id, resolution)).toEqual(receipt);
    const settled = await combat(), affected = await unit(ids.victim), effect = effectOf(affected)!;
    expect(effect).toMatchObject({ durationSeconds: 5400, durationRounds: 900, casterLevel: 9, conditionClock: expect.any(Object) });
    const magnitude = -effect.abilityBonus!.int!;
    expect(magnitude).toBeGreaterThanOrEqual(1); expect(magnitude).toBeLessThanOrEqual(6);
    expect(effect.abilityBonus).toEqual({ int: -magnitude, wis: -magnitude, cha: -magnitude });
    expect(effectiveAbilityScoreFast(affected, "int")).toBe(16 - magnitude);
    expect(effectiveAbilityScoreFast(affected, "wis")).toBe(Math.max(1, 3 - magnitude));
    expect(effectiveAbilityScoreFast(affected, "cha")).toBe(1);
    expect(affected.hp).toBe(baseline.hp); expect(affected.abilityDamage).toEqual(baseline.abilityDamage);
    const events = settled.log.slice(logStart);
    expect(events.filter(e => e.tag === spell && e.dice?.some(d => d.sides === 6))).toHaveLength(1);
    expect(events.find(e => e.tag === spell && e.dice?.some(d => d.sides === 6))?.total).toBe(magnitude);
    expect(events.some(e => e.targetId === ids.victim && (e.type === "save" || e.type === "crit" || e.type === "damage"))).toBe(false);
    expect(settled.interactiveRolls?.pending).toHaveLength(0); exact(await unit(w), [first.entry.entryId]);
    const persisted = (await readRun()).data.combat;
    expect(effectOf(persisted.combatants.find(c => c.id === ids.victim)!)).toEqual(effect);
    exact(persisted.combatants.find(c => c.id === w)!, [first.entry.entryId]);
    // New cast in the same disposable encounter against an SR-impenetrable NPC.
    await stage();
    const second = await actionFor(ids.resistant), secondStart = (await combat()).log.length, hp2 = (await unit(ids.resistant)).hp;
    await cmd(p.id, { type: "combat_action", action: second.action });
    const sr2 = (await combat()).interactiveRolls!.pending.find(r => r.continuation.kind === "p7-touch-idiocy")!;
    await cmd(p.id, { type: "combat_action", action: { type: "resolve-roll", actorId: w, rollRequestId: sr2.id } });
    const reloaded = (await readRun()).data.combat;
    expect(effectOf(reloaded.combatants.find(c => c.id === ids.resistant)!)).toBeUndefined();
    expect(reloaded.combatants.find(c => c.id === ids.resistant)!.hp).toBe(hp2);
    expect(reloaded.log.slice(secondStart).some(e => e.tag === spell && e.dice?.some(d => d.sides === 6))).toBe(false);
    expect(reloaded.log.slice(secondStart).some(e => e.type === "spell-resistance" && e.targetId === ids.resistant && e.message.includes("resistida"))).toBe(true);
    exact(reloaded.combatants.find(c => c.id === w)!, [first.entry.entryId, second.entry.entryId]);
    expect(effectOf(reloaded.combatants.find(c => c.id === ids.victim)!)).toEqual(effect);
    expect(await db.select().from(schema.character).where(eq(schema.character.id, wizard.id))).toEqual(globalBefore);
  });
});
