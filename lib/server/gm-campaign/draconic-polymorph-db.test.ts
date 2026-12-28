import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { applyPlayerAction, startArenaCombat } from "@/lib/game/arena-session";
import { equipItem, equipItemByInstance } from "@/lib/game/inventory";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { getLegalActions } from "@/lib/rules/combat/engine";
import { getWildShapeEquipmentState } from "@/lib/rules/wild-shape-equipment";
import type { CharacterBuild } from "@/lib/rules/types";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";
import { arenaPayload } from "@/lib/server/arena-payload";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyGrimoireCommand } from "@/lib/server/grimoire";

const TEST_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.GM_PARITY_QA_DATABASE_URL?.trim() ||
  process.env.MCP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);
const DOM6_ENTRY_ID = "prep:cleric:6:dom:anyspell-greater";

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function makeRamzaComboBuild(id: string, ownerId: string): CharacterBuild {
  let build: CharacterBuild = {
    id,
    ownerId,
    name: "Clérigo QA Dracônico DB",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 16 },
    feats: ["improved-initiative", "toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "mace",
    armorId: "full-plate",
    shieldId: "heavy-steel",
    spells: ["bless"],
    xp: 78_000,
    goldCp: 10_000_000,
    grimoire: {
      preparedSpells: { "1": ["bless"], "2": ["bears-endurance"] },
      domainPreparedSpells: {},
      revision: 1,
    },
  };

  const club = applyEconomyCommand(build, {
    action: "compose-buy",
    baseId: "club",
    masterwork: true,
    enhancement: 1,
    specialAbilityIds: ["ability-weap-flaming"],
    idempotencyKey: `db-club-${id}`,
  });
  if (!club.ok || !club.ledgerEntry?.instanceId) throw new Error("Falha ao comprar clava +1");
  const eqClub = equipItemByInstance(club.build, { instanceId: club.ledgerEntry.instanceId, slot: "weapon" });
  if (!eqClub.ok) throw new Error(eqClub.error);
  build = eqClub.build;

  for (const [itemId, slot] of [
    ["cloak-resistance-2", "shoulders"],
    ["boots-striding", "feet"],
    ["periapt-wisdom-4", "neck"],
  ] as const) {
    const bought = applyEconomyCommand(build, { action: "buy", itemId, quantity: 1, idempotencyKey: `db-${itemId}-${id}` });
    if (!bought.ok) throw new Error(bought.error);
    const eq = equipItem(bought.build, itemId, slot);
    if (!eq.ok) throw new Error(eq.error);
    build = eq.build;
  }

  const approved = applyClassLevelCommand(
    build,
    { action: "set-ritual-approval", ritualId: SPELL_DOMAIN_GM_APPROVAL_ID, approved: true },
    { allowGmRitualApproval: true },
  );
  if (!approved.ok) throw new Error(approved.error);
  const domains = applyGrimoireCommand(approved.build, {
    action: "set-domains",
    domains: ["domain:sun", "domain:spell"],
  });
  if (!domains.ok) throw new Error(domains.error);
  const prep3 = applyGrimoireCommand(domains.build, {
    action: "prepare",
    spellId: "anyspell",
    slotCircle: 3,
    domainSlot: true,
  });
  if (!prep3.ok) throw new Error(prep3.error);
  const prep6 = applyGrimoireCommand(prep3.build, {
    action: "prepare",
    spellId: "anyspell-greater",
    slotCircle: 6,
    domainSlot: true,
  });
  if (!prep6.ok) throw new Error(prep6.error);
  const scroll = applyEconomyCommand(prep6.build, {
    action: "scroll-buy",
    spellId: "draconic-polymorph",
    tradition: "arcane",
    spellLevel: 5,
    idempotencyKey: `db-scroll-draconic-${id}`,
  });
  if (!scroll.ok) throw new Error(scroll.error);
  return scroll.build;
}

describe.skipIf(!HAS_QA_DB)(
  "Metamorfose Dracônica + Troll de Guerra — QA Postgres descartável (2 contas/ACL, Mesa GM, persistência/reload e Arena Online)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authMod: typeof import("@/lib/auth");
    let store: typeof import("./store");
    let arenasMod: typeof import("@/lib/server/arenas");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-draconic-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authMod = await import("@/lib/auth");
      store = await import("./store");
      arenasMod = await import("@/lib/server/arenas");
    });

    async function createUser(prefix: string, name: string) {
      const suffix = randomUUID().slice(0, 8);
      const res = await authMod.auth.api.signUpEmail({
        body: {
          email: `${prefix}.${suffix}@dvinte.local`,
          password: "DraconicQa!2026",
          name,
        },
      });
      return res.user;
    }

    it("Mesa GM: ACL 2 contas, Anyspell Maior Dom6 V-only sem ASF, War Troll FOR39/CON31, clava -2, Golpe Pasmante, persistência entre encontros e reversão sem alterar ficha global", async () => {
      const gm = await createUser("gm-drac", "Mestre Dracônico");
      const owner = await createUser("ply-drac", "Jogador Ramza QA");
      const rival = await createUser("riv-drac", "Outro Jogador QA");

      const globalCharId = randomUUID();
      const build = makeRamzaComboBuild(globalCharId, owner.id);
      await db.insert(schema.character).values({
        id: globalCharId,
        ownerId: owner.id,
        name: build.name,
        raceId: build.raceId,
        classId: build.classId,
        level: build.level,
        xp: build.xp,
        build,
      });
      const globalBefore = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalCharId)),
      );

      const camp = await store.createGmCampaign(gm.id, {
        title: `Campanha Dracônica ${randomUUID().slice(0, 6)}`,
        description: "QA Draconic Polymorph + War Troll",
        alias: "Mestre",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      await store.updateGmCampaign(gm.id, camp.id, { status: "active" });

      const inv = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 5 });
      const joinedOwner = await store.acceptGmInvite(owner.id, "Ramza QA", inv.token, {
        alias: "Ramza QA",
        characterId: globalCharId,
      });
      const heroId = joinedOwner.heroId!;
      const joinedRival = await store.acceptGmInvite(rival.id, "Rival QA", inv.token, {
        alias: "Rival QA",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Aldric",
      });
      const rivalHeroId = joinedRival.heroId!;

      const encounter = await store.saveGmEncounterDraft(gm.id, camp.id, {
        schemaVersion: 1,
        title: "Encontro Dracônico QA",
        objective: "Validar Metamorfose Dracônica + War Troll",
        publicDescription: "Sintético",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 14, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "qa-ogre",
            label: "Ogro QA",
            source: { kind: "srd", templateId: "ogre" },
            team: "monsters",
            position: { x: 8, y: 5 },
            control: "manual",
          },
        ],
        partySpawns: [{ x: 3, y: 5 }, { x: 2, y: 2 }],
      });
      const published = await store.publishGmEncounter(gm.id, camp.id, encounter.id);
      const sess = await store.openGmSession(gm.id, camp.id, { mapPresetId: "camp-night" });

      const readSnap = (uid = gm.id) => store.readGmSessionSnapshot(uid, camp.id, sess.sessionId);
      const exec = async (
        uid: string,
        cmd: Parameters<typeof store.executeGmSessionCommand>[3]["command"],
        key = randomUUID(),
      ) =>
        store.executeGmSessionCommand(uid, camp.id, sess.sessionId, {
          command: cmd,
          expectedRevision: (await readSnap()).revision,
          idempotencyKey: key,
        });

      // ACL: Outro jogador recebe 403 tentando preparar Anyspell no herói de terceiros
      await expect(
        exec(rival.id, {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 6,
          spellId: "draconic-polymorph",
          sourceKind: "scroll",
        }),
      ).rejects.toMatchObject({ status: 403 });

      // Domínio 3º rejeitado para magia arcana C5
      await expect(
        exec(owner.id, {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 3,
          spellId: "draconic-polymorph",
          sourceKind: "scroll",
        }),
      ).rejects.toMatchObject({ status: 400 });

      // Preparo legítimo em Anyspell Maior Dom 6 + idempotência + sigilo para outro jogador
      const prepKey = `prep-drac-${randomUUID()}`;
      const revBeforePrep = (await readSnap()).revision;
      const prepReceipt = await store.executeGmSessionCommand(owner.id, camp.id, sess.sessionId, {
        expectedRevision: revBeforePrep,
        idempotencyKey: prepKey,
        command: {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 6,
          spellId: "draconic-polymorph",
          sourceKind: "scroll",
        },
      });
      const prepReplay = await store.executeGmSessionCommand(owner.id, camp.id, sess.sessionId, {
        expectedRevision: revBeforePrep,
        idempotencyKey: prepKey,
        command: {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 6,
          spellId: "draconic-polymorph",
          sourceKind: "scroll",
        },
      });
      expect(prepReplay).toEqual(prepReceipt);
      expect((await readSnap(owner.id)).scene.explorationClock?.elapsedMinutes).toBe(15);
      expect(
        (await readSnap(owner.id)).members.find((m) => m.heroId === heroId)?.vitals?.anyspellPreparations?.[DOM6_ENTRY_ID],
      ).toMatchObject({ arcaneSpellId: "draconic-polymorph", arcaneCircle: 5, hasSomaticComponent: false, requiresManualAdjudication: false });
      expect(
        (await readSnap(rival.id)).members.find((m) => m.heroId === heroId)?.vitals?.anyspellPreparations,
      ).toBeUndefined();

      // Inicia encontro e avança até o turno do dono
      await exec(gm.id, { type: "scene_set_map", mapRef: { kind: "blank", mode: "grid", width: 14, height: 10 } });
      await exec(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 2712 });
      for (const req of (await readSnap()).encounter!.combat.interactiveRolls?.pending ?? []) {
        await exec(req.authorizedOwnerUserId ?? gm.id, {
          type: "combat_action",
          action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        });
      }
      let combat = (await readSnap()).encounter!.combat;
      for (let i = 0; i < 8 && combat.initiative[combat.turnIndex]!.id !== heroId; i++) {
        await exec(gm.id, { type: "gm_intervene", intervention: { kind: "skip_turn", reason: "QA turn" } });
        combat = (await readSnap()).encounter!.combat;
      }
      expect(combat.initiative[combat.turnIndex]!.id).toBe(heroId);

      // ACL em combate: outro jogador recebe 403 tentando transformar o herói do dono
      await expect(
        exec(rival.id, {
          type: "combat_action",
          action: {
            type: "transform",
            actorId: heroId,
            formId: "war-troll",
            transformationSource: "draconic-polymorph",
            preparedEntryId: DOM6_ENTRY_ID,
          },
        }),
      ).rejects.toMatchObject({ status: 403 });

      // Caso negativo: alvo não-self rejeitado sem gastar Dom 6
      await expect(
        exec(owner.id, {
          type: "combat_action",
          action: {
            type: "transform",
            actorId: heroId,
            targetId: rivalHeroId,
            formId: "war-troll",
            transformationSource: "draconic-polymorph",
            preparedEntryId: DOM6_ENTRY_ID,
          },
        }),
      ).rejects.toThrow();
      expect(
        (await readSnap()).encounter!.combat.combatants.find((c) => c.id === heroId)!.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent,
      ).toBe(false);

      // Conjuração autoritativa com idempotência e reload do Postgres
      const castKey = `cast-drac-${randomUUID()}`;
      const revBeforeCast = (await readSnap()).revision;
      const castEnvelope = {
        expectedRevision: revBeforeCast,
        idempotencyKey: castKey,
        command: {
          type: "combat_action" as const,
          action: {
            type: "transform" as const,
            actorId: heroId,
            formId: "war-troll",
            transformationSource: "draconic-polymorph" as const,
            preparedEntryId: DOM6_ENTRY_ID,
          },
        },
      };
      const castReceipt = await store.executeGmSessionCommand(owner.id, camp.id, sess.sessionId, castEnvelope);
      const castReplay = await store.executeGmSessionCommand(owner.id, camp.id, sess.sessionId, castEnvelope);
      expect(castReplay).toEqual(castReceipt);

      const snapAfter = await readSnap(owner.id);
      const wt = snapAfter.encounter!.combat.combatants.find((c) => c.id === heroId)!;
      expect(snapAfter.encounter!.combat.log.some((e) => e.tag === "asf")).toBe(false);
      expect(wt.activeTransformation).toMatchObject({
        sourceKind: "draconic-polymorph",
        formId: "war-troll",
        remainingDurationSeconds: 780,
      });
      expect(wt.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
      expect(wt.size).toBe("large");
      expect(wt.speed).toBe(50);
      expect(wt.wornArmorBonus).toBe(0);
      expect(wt.wornShieldBonus).toBe(0);
      expect(wt.arcaneSpellFailurePercent).toBe(0);
      expect(wt.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);
      expect(getWildShapeEquipmentState(wt)?.polymorphCaveTrollFit?.sizeAttackPenalty).toBe(-2);
      expect(wt.abilitiesSpec?.some((s) => s.id === "war-troll-dazing-blow" && s.effect.saveDc === 26)).toBe(true);
      expect(wt.abilitiesSpec?.some((s) => s.effect.kind === "regeneration")).toBe(false);

      // Finaliza encontro 1 -> HeroVitals persiste no PostgreSQL com transformação ativa e Dom 6 gasto
      await exec(gm.id, { type: "finish_encounter", outcome: "party_won", returnToScene: true });
      const betweenSnap = await readSnap(owner.id);
      const vitals = betweenSnap.members.find((m) => m.heroId === heroId)?.vitals;
      expect(vitals?.spentPreparedEntryIds).toContain(DOM6_ENTRY_ID);
      expect(vitals?.activeTransformation).toMatchObject({
        sourceKind: "draconic-polymorph",
        formId: "war-troll",
      });

      // Inicia encontro 2 -> War Troll Dracônico reidrata com FOR 39/CON 31, clava -2, armadura fundida e sem double-stack!
      await exec(gm.id, { type: "start_encounter", revisionId: published.revisionId, seed: 2713 });
      for (const req of (await readSnap()).encounter!.combat.interactiveRolls?.pending ?? []) {
        await exec(req.authorizedOwnerUserId ?? gm.id, {
          type: "combat_action",
          action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        });
      }
      let combat2 = (await readSnap()).encounter!.combat;
      for (let i = 0; i < 8 && combat2.initiative[combat2.turnIndex]!.id !== heroId; i++) {
        await exec(gm.id, { type: "gm_intervene", intervention: { kind: "skip_turn", reason: "QA turn 2" } });
        combat2 = (await readSnap()).encounter!.combat;
      }
      const hydrated = combat2.combatants.find((c) => c.id === heroId)!;
      expect(hydrated.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
      expect(hydrated.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);
      expect(getWildShapeEquipmentState(hydrated)?.polymorphCaveTrollFit?.sizeAttackPenalty).toBe(-2);

      // Reversão no encontro 2 restaura armadura/escudo/ASF e preserva Dom 6 gasto
      await exec(owner.id, { type: "combat_action", action: { type: "revert-form", actorId: heroId } });
      const afterRevert = (await readSnap(owner.id)).encounter!.combat.combatants.find((c) => c.id === heroId)!;
      expect(afterRevert.activeTransformation).toBeUndefined();
      expect(afterRevert.size).toBe("medium");
      expect(afterRevert.wornArmorBonus).toBe(8);
      expect(afterRevert.wornShieldBonus).toBe(2);
      expect(afterRevert.arcaneSpellFailurePercent).toBe(50);
      expect(afterRevert.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);

      // Ficha global no PostgreSQL permanece intacta
      const globalAfter = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalCharId)),
      );
      expect(globalAfter).toBe(globalBefore);
    });

    it("Arena Online (PostgreSQL): persiste Metamorfose Dracônica + War Troll e oculta preparo privado do oponente", async () => {
      const owner = await createUser("arena-own", "Dono Arena QA");
      const rival = await createUser("arena-riv", "Rival Arena QA");

      const baseBuild = makeRamzaComboBuild(randomUUID(), owner.id);
      const scrollInst = baseBuild.inventoryInstances!.find((i) =>
        i.itemId.startsWith("scroll-arcane-draconic-polymorph-cl"),
      )!;
      const prepped = prepareAnyspellOnBuild(baseBuild, {
        domainSlotCircle: 6,
        spellId: "draconic-polymorph",
        sourceKind: "scroll",
        sourceInstanceId: scrollInst.instanceId,
      });
      if (!prepped.ok) throw new Error(prepped.error);

      const rivalBuild: CharacterBuild = {
        id: randomUUID(),
        ownerId: rival.id,
        name: "Rival Guerreiro QA",
        raceId: "human",
        classId: "fighter",
        level: 10,
        alignment: "NN",
        baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
        skillRanks: {},
        feats: ["toughness"],
        weaponId: "longsword",
        armorId: "breastplate",
        shieldId: null,
        spells: [],
        xp: 45_000,
        goldCp: 0,
      };

      const started = startArenaCombat({
        builds: [prepped.build, rivalBuild],
        stage: 1,
        seed: 77,
        autoMonsters: false,
      });
      // Coloca o rival no time oponente para testar projeção PvP real
      const rivalC = started.combat.combatants.find((c) => c.id === rivalBuild.id)!;
      rivalC.team = "monsters";
      rivalC.position = { x: 10, y: 5 };
      const ownerC = started.combat.combatants.find((c) => c.id === prepped.build.id)!;
      ownerC.position = { x: 3, y: 5 };
      started.combat.turnIndex = started.combat.initiative.findIndex((i) => i.id === ownerC.id);

      const arenaId = randomUUID();
      await db.insert(schema.character).values([
        {
          id: prepped.build.id,
          ownerId: owner.id,
          name: prepped.build.name,
          raceId: prepped.build.raceId,
          classId: prepped.build.classId,
          level: prepped.build.level,
          xp: prepped.build.xp,
          build: prepped.build,
        },
        {
          id: rivalBuild.id,
          ownerId: rival.id,
          name: rivalBuild.name,
          raceId: rivalBuild.raceId,
          classId: rivalBuild.classId,
          level: rivalBuild.level,
          xp: rivalBuild.xp,
          build: rivalBuild,
        },
      ]);
      const lobbyId = randomUUID();
      await db.insert(schema.lobby).values({
        id: lobbyId,
        code: `QA${randomUUID().slice(0, 6).toUpperCase()}`,
        hostId: owner.id,
        mode: "pvp",
        status: "in-game",
        stage: 1,
        maxPlayers: 2,
      });
      await arenasMod.createArena(
        {
          id: arenaId,
          lobbyId,
          mode: "pvp",
          stage: 1,
          seed: 77,
          title: "Arena PvP Dracônica QA",
          builds: [prepped.build, rivalBuild],
          combat: started.combat,
        },
        db,
      );

      const loaded = await arenasMod.loadArena(arenaId);
      expect(loaded).not.toBeNull();
      const legal = getLegalActions(loaded!.combat, ownerC.id);
      const dracAct = legal.find(
        (a) =>
          a.type === "transform" &&
          a.transformationSource === "draconic-polymorph" &&
          a.formId === "war-troll" &&
          a.preparedEntryId === DOM6_ENTRY_ID,
      );
      expect(dracAct).toBeDefined();

      loaded!.combat = applyPlayerAction(loaded!.combat, dracAct!, { autoMonsters: false });
      loaded!.log.push(dracAct!);
      const saved = await arenasMod.saveArena(loaded!);
      expect(saved.ok).toBe(true);

      const reloaded = await arenasMod.loadArena(arenaId);
      expect(reloaded).not.toBeNull();
      const ownerView = arenaPayload(reloaded!, owner.id);
      const rivalView = arenaPayload(reloaded!, rival.id);

      const ownerHero = ownerView.combat.combatants.find((c) => c.id === prepped.build.id)!;
      expect(ownerHero.activeTransformation).toMatchObject({
        sourceKind: "draconic-polymorph",
        formId: "war-troll",
        remainingDurationSeconds: 780,
      });
      expect(ownerHero.abilities).toMatchObject({ str: 39, dex: 16, con: 31 });
      expect(ownerHero.preparedEntries?.find((e) => e.entryId === DOM6_ENTRY_ID)?.spent).toBe(true);
      // Privacidade PvP: rival jamais recebe preparo secreto de Anyspell
      expect(rivalView.builds.find((b) => b.id === prepped.build.id)?.grimoire?.anyspellPreparations).toBeUndefined();
    });
  },
);
