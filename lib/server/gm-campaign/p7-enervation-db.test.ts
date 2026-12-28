import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { getLegalActions } from "@/lib/rules/combat/engine";
import { effectiveAttackProfileBreakdown } from "@/lib/rules/stat-breakdowns";
import { grappleModifier, tripAttackerBonus, tripDefenderBonus } from "@/lib/rules/combat/maneuvers";
import { concentrationBonus } from "@/lib/rules/combat/feats";
import { canPilotEnervationActor, canPilotEnervationTarget } from "@/lib/rules/spells/p7-control/enervation-host";
import { restoreRng, rollD20 } from "@/lib/rules/dice";
import type { CharacterBuild, CombatAction, Combatant } from "@/lib/rules/types";

// Explicit disposable local DB only. Never accepts default DATABASE_URL.
const QA_DB = process.env.P7_ENERVATION_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("P7 Enervação — Mesa PG NPC-only", () => {
  test("NPC GM manual, RM privada, d4, modificadores, morte DV, expiração, replay e reload", async () => {
    const url = new URL(QA_DB!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/dvinte_p7_enervation_qa") throw Error("Use exclusivamente dvinte_p7_enervation_qa local descartável.");
    process.env.DATABASE_URL = QA_DB!;
    process.env.BETTER_AUTH_SECRET = "p7-enervation-synthetic-disposable-local-only-secret";
    process.env.GM_CAMPAIGN_ENABLED = "true";
    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const store = await import("./store");
    const user = async (name: string) => (await auth.api.signUpEmail({ body: { name, email: randomUUID() + "@example.invalid", password: randomUUID() + "QA!" } })).user;
    const gm = await user("GM Enervation QA"), p = await user("Mago PC QA"), q = await user("PC alvo QA");
    const spell = "enervation";
    const wizard: CharacterBuild = { ...generateCharacter({ classId: "wizard", level: 9, seed: 701, raceId: "human" }), id: randomUUID(), ownerId: p.id, name: "Mago PC QA Enervation", armorId: null, shieldId: null,
      baseScores: { str: 10, dex: 18, con: 12, int: 24, wis: 10, cha: 8 }, grimoire: { preparedSpells: { "wizard:4": [spell, spell] }, revision: 1 } };
    const fighter: CharacterBuild = { ...generateCharacter({ classId: "fighter", level: 9, seed: 702, raceId: "human" }), id: randomUUID(), ownerId: q.id, name: "PC alvo Enervation QA" };
    await db.insert(schema.character).values([wizard, fighter].map(b => ({ id: b.id, ownerId: b.ownerId!, name: b.name, raceId: b.raceId, classId: b.classId, level: b.level, xp: b.xp, build: b })));
    const globalsBefore = await Promise.all([wizard.id, fighter.id].map(id => db.select().from(schema.character).where(eq(schema.character.id, id))));
    const camp = await store.createGmCampaign(gm.id, { title: "QA Enervation", description: "Banco local descartável", alias: "GM", settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "individual", enforceIlluminationConcealment: true } });
    await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
    const invite = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 2 });
    const w = (await store.acceptGmInvite(p.id, "Mago", invite.token, { alias: "Mago", characterId: wizard.id })).heroId!;
    const f = (await store.acceptGmInvite(q.id, "Alvo", invite.token, { alias: "Alvo", characterId: fighter.id })).heroId!;
    const npc = await store.createGmCreature(gm.id, camp.id, { name: "NPC Enervation QA", kind: "npc-class", teamDefault: "monsters", build: { ...wizard, ownerId: undefined } });
    const ids = { caster: "qa-enervation-caster", victim: "qa-enervation-victim", doomed: "qa-enervation-doomed", hidden: "qa-enervation-hidden", enemy: "qa-enervation-enemy" };
    // Party-side SRD NPCs are opponents of the hostile NPC wizard. They are not PC-style class NPCs.
    const srd = (id: string, team: "monsters" | "party", x: number, y: number) => ({ unitId: id, label: id, source: { kind: "srd" as const, templateId: "orc" }, team, position: { x, y }, control: "manual" as const });
    const draft = await store.saveGmEncounterDraft(gm.id, camp.id, { schemaVersion: 1, title: "QA Enervation", objective: "QA", publicDescription: "QA", mapPresetId: "blank:grid", mapRef: { kind: "blank", mode: "grid", width: 16, height: 12 }, aiDifficulty: "adventurer", partySpawns: [{ x: 4, y: 6 }, { x: 5, y: 6 }], units: [
      { unitId: ids.caster, label: "NPC Enervation QA", source: { kind: "creature", creatureId: npc.id }, team: "monsters", position: { x: 3, y: 3 }, control: "manual" },
      srd(ids.victim, "party", 6, 3), srd(ids.doomed, "party", 3, 7), srd(ids.hidden, "party", 6, 5), srd(ids.enemy, "monsters", 10, 7),
    ] });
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
    await cmd(gm.id, { type: "scene_move_hero", heroId: w, position: { x: 4, y: 6 } });
    await cmd(gm.id, { type: "scene_move_hero", heroId: f, position: { x: 5, y: 6 } });
    await cmd(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 701 });
    const owners = new Map([[w, p.id], [f, q.id], ...Object.values(ids).map(id => [id, gm.id] as const)]);
    for (const roll of (await combat()).interactiveRolls?.pending ?? []) {
      const owner = owners.get(roll.actorId); if (!owner) throw Error(`Ator sintético desconhecido: ${roll.actorId}`);
      await cmd(owner, { type: "combat_action", action: { type: "resolve-roll", actorId: roll.actorId, rollRequestId: roll.id } });
    }
    const readRun = async () => (await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId, sess.sessionId)))[0]!;
    // Only deterministic synthetic fixture facts. All casts/rolls/attack/expiry below use the real command store.
    const stage = async (actorId: string, critical = false) => {
      const run = await readRun(), data = structuredClone(run.data), state = data.combat;
      const actor = state.combatants.find(c => c.id === actorId)!;
      state.turnIndex = state.initiative.findIndex(i => i.id === actorId);
      actor.usedStandard = actor.usedMove = actor.usedFullRound = false; actor.arcaneSpellFailurePercent = 0;
      let seeded = false;
      for (let seed = 1; seed < 10000; seed++) { const r = restoreRng(seed), a = rollD20(r), b = rollD20(r); if (critical ? a === 20 && b >= 15 : a >= 15 && a < 20) { state.rngState = seed; seeded = true; break; } }
      expect(seeded).toBe(true);
      await db.update(schema.gmEncounterRun).set({ data }).where(eq(schema.gmEncounterRun.id, run.id));
    };
    const run = await readRun(), data = structuredClone(run.data), state = data.combat;
    const positions = new Map([[ids.caster, { x: 3, y: 3 }], [ids.victim, { x: 6, y: 3 }], [ids.doomed, { x: 3, y: 7 }], [ids.hidden, { x: 6, y: 5 }], [ids.enemy, { x: 10, y: 7 }], [w, { x: 4, y: 6 }], [f, { x: 5, y: 6 }]]);
    for (const actor of state.combatants) { const pos = positions.get(actor.id); if (!pos) throw Error(`Posição sintética ausente: ${actor.id}`); actor.position = pos; }
    for (const [id, hd, sr] of [[ids.victim, 20, 5], [ids.doomed, 1, 0], [ids.hidden, 20, 0]] as const) {
      const target = state.combatants.find(c => c.id === id)!;
      target.hitDiceCount = hd; target.hp = target.maxHp = 100; target.spellResistance = sr;
      target.armorBonus = 20; target.naturalArmor = 10; target.abilities = { ...target.abilities, dex: 10 };
      expect(canPilotEnervationTarget(target)).toBe(true);
    }
    const hidden = state.combatants.find(c => c.id === ids.hidden)!;
    hidden.activeEffects = [{ id: "qa-invisibility", effectSpecId: "spell:invisibility", appliedRound: state.round, conditions: [], durationRounds: 100, remainingRounds: 100 }];
    if (data.vision) { data.vision.enabled = true; data.vision.mode = "individual"; }
    await db.update(schema.gmEncounterRun).set({ data }).where(eq(schema.gmEncounterRun.id, run.id));
    const spent = (a: Combatant, expected: string[]) => expect(a.preparedEntries!.filter(e => e.spent).map(e => e.entryId).sort()).toEqual([...expected].sort());
    const actionFor = async (actorId: string, targetId: string) => {
      const actor = await unit(actorId), entry = actor.preparedEntries!.filter(e => e.spellId === spell && e.circle === 4 && !e.spent).at(-1)!;
      expect(entry).toBeTruthy(); const action: CombatAction = { type: "cast", actorId, targetId, spellId: spell, preparedEntryId: entry.entryId }; return { action, entry };
    };
    const effectOf = (actor: Combatant) => actor.activeEffects?.find(e => e.effectSpecId === `spell:${spell}`);
    await stage(w);
    const pcCast = await actionFor(w, ids.enemy);
    expect(getLegalActions(await combat(), w).some(a => a.spellId === spell)).toBe(false);
    await expect(cmd(p.id, { type: "combat_action", action: pcCast.action })).rejects.toThrow(); spent(await unit(w), []);
    await stage(ids.caster);
    const caster = await unit(ids.caster), first = await actionFor(ids.caster, ids.victim), before = await unit(ids.victim);
    expect(caster).toMatchObject({ kind: "monster", team: "monsters", gmNpcClass: true }); expect(caster.ownerId).toBeUndefined();
    expect(canPilotEnervationActor(await combat(), caster)).toBe(true); expect(canPilotEnervationTarget(before)).toBe(true);
    expect(getLegalActions(await combat(), ids.caster)).toContainEqual(first.action);
    for (const id of [f, ids.hidden]) {
      expect(getLegalActions(await combat(), ids.caster).some(a => a.spellId === spell && a.targetId === id)).toBe(false);
      await expect(cmd(gm.id, { type: "combat_action", action: { ...first.action, targetId: id } })).rejects.toThrow();
    }
    await expect(cmd(gm.id, { type: "combat_action", action: { ...first.action, preparedEntryId: undefined } })).rejects.toThrow(); spent(await unit(ids.caster), []);
    const logStart = (await combat()).log.length;
    const cast = await envelope({ type: "combat_action", action: first.action });
    await expect(send(p.id, cast)).rejects.toThrow();
    const castReceipt = await send(gm.id, cast); expect(await send(gm.id, cast)).toEqual(castReceipt);
    spent(await unit(ids.caster), [first.entry.entryId]);
    const pending = await combat(), sr = pending.interactiveRolls!.pending.find(r => r.continuation.kind === "p7-enervation")!;
    expect(sr).toMatchObject({ actorId: ids.caster, authorizedController: "gm", visibility: "gm-only", kind: "spell-resistance" });
    expect(effectOf(await unit(ids.victim))).toBeUndefined(); expect((await unit(ids.victim)).hp).toBe(100);
    expect(pending.log.slice(logStart).find(e => e.attackId === spell && e.attackKind === "ranged-touch" && e.type === "hit")?.dc).toBeLessThan(20);
    for (const uid of [p.id, q.id]) {
      const peer = await snap(uid); expect(peer.encounter?.combat.interactiveRolls?.pending.some(r => r.id === sr.id)).toBeFalsy();
      expect(JSON.stringify(peer.encounter?.combat.interactiveRolls)).not.toContain("p7-enervation");
    }
    const resolution = await envelope({ type: "combat_action", action: { type: "resolve-roll", actorId: ids.caster, rollRequestId: sr.id } });
    await expect(send(p.id, resolution)).rejects.toThrow(); await expect(send(q.id, resolution)).rejects.toThrow();
    const receipt = await send(gm.id, resolution); expect(await send(gm.id, resolution)).toEqual(receipt);
    const persisted = (await readRun()).data.combat, after = persisted.combatants.find(c => c.id === ids.victim)!, effect = effectOf(after)!;
    const levels = effect.enervationLevelCount!;
    expect(levels).toBeGreaterThanOrEqual(1); expect(levels).toBeLessThanOrEqual(4);
    expect(effect).toMatchObject({ durationSeconds: 32400, remainingSeconds: 32400, dispellable: false, casterLevel: 9, conditionClock: expect.any(Object) });
    expect(after.negativeLevels).toBe(levels); expect(after.hp).toBe(100 - 5 * levels); expect(after.maxHp).toBe(after.hp);
    const events = persisted.log.slice(logStart), dice = events.filter(e => e.tag === spell && e.dice?.some(d => d.sides === 4));
    expect(dice).toHaveLength(1); expect(dice[0]!.total).toBe(levels); expect(dice[0]!.dice![0]!.value).toBe(levels);
    expect(events.some(e => e.targetId === ids.victim && (e.type === "damage" || e.type === "save"))).toBe(false);
    spent(persisted.combatants.find(c => c.id === ids.caster)!, [first.entry.entryId]);
    // Real persisted effect feeds canonical breakdowns for every modifier family.
    const attack = before.attacks.find(a => a.kind === "melee" || a.kind === "natural")!; expect(attack).toBeTruthy();
    expect(effectiveAttackProfileBreakdown(after, attack).attackBonus).toBe(effectiveAttackProfileBreakdown(before, attack).attackBonus - levels);
    expect(tripAttackerBonus(after)).toBe(tripAttackerBonus(before) - levels); expect(tripDefenderBonus(after)).toBe(tripDefenderBonus(before) - levels);
    expect(grappleModifier(after)).toBe(grappleModifier(before) - levels); expect(concentrationBonus(after)).toBe(concentrationBonus(before) - levels);
    // Exercise an actual affected NPC attack through the store as well. A staged
    // natural 1 avoids adding unrelated HP damage; the canonical log still records its penalty.
    const atkRun = await readRun(), atkData = structuredClone(atkRun.data), atkState = atkData.combat;
    const striker = atkState.combatants.find(c => c.id === ids.victim)!;
    striker.position = { x: 4, y: 3 }; striker.usedStandard = striker.usedMove = striker.usedFullRound = false;
    atkState.turnIndex = atkState.initiative.findIndex(i => i.id === ids.victim);
    const missSeed = Array.from({ length: 10000 }, (_, i) => i + 1).find(seed => rollD20(restoreRng(seed)) === 1)!;
    expect(missSeed).toBeTruthy(); atkState.rngState = missSeed;
    await db.update(schema.gmEncounterRun).set({ data: atkData }).where(eq(schema.gmEncounterRun.id, atkRun.id));
    const atkStart = (await combat()).log.length;
    const atk = getLegalActions(await combat(), ids.victim).find(a => a.type === "attack" && a.targetId === ids.caster && a.attackId === attack.id);
    expect(atk).toBeTruthy(); await cmd(gm.id, { type: "combat_action", action: atk! });
    const attackEvent = (await combat()).log.slice(atkStart).find(e => e.attackId === attack.id && e.actorId === ids.victim && e.targetId === ids.caster);
    expect(attackEvent?.modifiers).toContainEqual({ label: "níveis negativos", value: -levels });
    // Shorten only this already-persisted occurrence in the disposable fixture.
    // Supply an independent prior negative level, then cross its genuine caster initiative.
    const expireRun = await readRun(), expiry = structuredClone(expireRun.data), live = expiry.combat;
    const victim = live.combatants.find(c => c.id === ids.victim)!, timed = effectOf(victim)!;
    victim.position = { x: 6, y: 3 };
    timed.remainingSeconds = 6; timed.remainingRounds = 1;
    if (timed.conditionClock?.mode !== "caster-initiative") throw Error("Âncora de iniciativa ausente");
    timed.conditionClock.lastBoundaryRound = live.round - 1;
    victim.negativeLevels = levels + 1; victim.hp -= 5; victim.maxHp -= 5; victim.negativeLevelHpDeltaApplied = (victim.negativeLevelHpDeltaApplied ?? 0) - 5;
    const firstTurn = live.initiative.find(i => i.id === ids.victim)!, nextTurn = live.initiative.find(i => i.id === ids.caster)!;
    live.initiative = [firstTurn, nextTurn, ...live.initiative.filter(i => i.id !== ids.victim && i.id !== ids.caster)]; live.turnIndex = 0;
    await db.update(schema.gmEncounterRun).set({ data: expiry }).where(eq(schema.gmEncounterRun.id, expireRun.id));
    await cmd(gm.id, { type: "combat_action", action: { type: "end-turn", actorId: ids.victim } });
    const recovered = await unit(ids.victim);
    expect(effectOf(recovered)).toBeUndefined(); expect(recovered.negativeLevels).toBe(1); expect(recovered.maxHp).toBe(95); expect(recovered.hp).toBe(95);
    spent(await unit(ids.caster), [first.entry.entryId]);
    // Confirmed ranged touch critical against a known one-HD NPC: doubled d4 and real death, never a PC.
    await stage(ids.caster, true);
    const second = await actionFor(ids.caster, ids.doomed), secondStart = (await combat()).log.length;
    expect(getLegalActions(await combat(), ids.caster)).toContainEqual(second.action);
    await cmd(gm.id, { type: "combat_action", action: second.action });
    const final = (await readRun()).data.combat, dead = final.combatants.find(c => c.id === ids.doomed)!;
    expect(dead.conditions).toContain("dead"); expect(dead.hp).toBeLessThanOrEqual(-10); expect(dead.negativeLevels).toBeGreaterThanOrEqual(1);
    const lastDice = final.log.slice(secondStart).filter(e => e.tag === spell && e.dice?.some(d => d.sides === 4));
    expect(lastDice).toHaveLength(1); expect(dead.negativeLevels).toBe(2 * lastDice[0]!.dice![0]!.value);
    expect(final.log.slice(secondStart).some(e => e.type === "dead" && e.targetId === ids.doomed)).toBe(true);
    spent(final.combatants.find(c => c.id === ids.caster)!, [first.entry.entryId, second.entry.entryId]);
    expect(effectOf(final.combatants.find(c => c.id === ids.victim)!)).toBeUndefined();
    expect(await Promise.all([wizard.id, fighter.id].map(id => db.select().from(schema.character).where(eq(schema.character.id, id))))).toEqual(globalsBefore);
  });
});
