import { expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { currentActor } from "@/lib/rules/combat/engine";
import { journeyStage } from "@/lib/campaign/journey";
import { getNextChapter } from "@/lib/campaign/valdoria";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import {
  initialSave,
  newHero,
  projectCoopStateForPlayer,
  selectRoster,
  transition,
  snapshot,
  restore,
  settlements,
  type GameCommand,
} from "./rules";
import { createInput, onlineInput } from "./input";

const key = crypto.randomUUID();
const command = (command: unknown) => ({
  command,
  key,
  sessionId: key,
  expectedRevision: 1,
});
test("commands cannot supply an identity, save, reward or unrequested invitation", () => {
  for (const input of [
    { ...command({ type: "close" }), actorId: "admin" },
    { ...command({ type: "open" }), snapshot: {} },
    command({ type: "invite", userId: "victim" }),
    command({ type: "pass", actorId: "victim" }),
    command({ type: "roster", userIds: ["pc"], xp: 999 }),
    command({
      type: "act",
      action: { type: "move", actorId: "pc", path: [{ x: 1, y: -1 }] },
    }),
    command({
      type: "act",
      action: { type: "attack", actorId: "pc", damage: 100 },
    }),
    { type: "request", alias: "private@example.invalid" },
    { type: "presence", sessionId: key, lastSeenAt: "now" },
  ])
    expect(onlineInput.safeParse(input).success).toBe(false);
  const valid = {
    key,
    alias: "Íris",
    title: "A vigília",
    classId: "fighter",
    settings: { version: 1, startingLevel: 1, difficulty: "explorer" },
  };
  expect(createInput.safeParse(valid).success).toBe(true);
  expect(createInput.safeParse({ ...valid, ownerId: "u" }).success).toBe(false);
  expect(
    createInput.safeParse({
      key,
      alias: "Íris",
      title: "A vigília",
      characterId: "pc_hero_1",
      settings: { version: 1, startingLevel: 3, difficulty: "explorer" },
    }).success,
  ).toBe(true);
  expect(
    createInput.safeParse({ ...valid, characterId: "pc_hero_1" }).success,
  ).toBe(false);
  expect(
    createInput.safeParse({
      key,
      alias: "Íris",
      title: "A vigília",
      settings: { version: 1, startingLevel: 1, difficulty: "explorer" },
    }).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(
      command({ type: "accept", inviteId: key, characterId: "pc_hero_1" }),
    ).success,
  ).toBe(true);
  expect(
    onlineInput.safeParse(
      command({
        type: "accept",
        inviteId: key,
        classId: "fighter",
        characterId: "pc_hero_1",
      }),
    ).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(command({ type: "accept", inviteId: key })).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(command({ type: "token", tokenId: "solar-fighter-f" })).success,
  ).toBe(true);
  expect(
    onlineInput.safeParse(command({ type: "token", tokenId: "solar-fighter-f", heroId: "x" }))
      .success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(command({ type: "light", itemId: "torch", active: true })).success,
  ).toBe(true);
  expect(
    onlineInput.safeParse(command({ type: "light", itemId: "fake-lamp", active: true })).success,
  ).toBe(false);
  expect(
    onlineInput.safeParse(command({ type: "light", itemId: "torch", active: true, heroId: "u1" }))
      .success,
  ).toBe(false);
});

test("all four chapters survive wire validation, settlement and restoration after every command", () => {
  const now = "2026-12-22T12:00:00.000Z";
  const party = Array.from({ length: 6 }, (_, i) =>
    newHero(
      { userId: "u" + i, classId: "fighter", hero: null },
      5,
      "fixture-0-" + i,
      101 + i,
    ),
  );
  let save: CampaignSaveV1 = {
    ...initialSave(
      party[0],
      { version: 1, startingLevel: 5, difficulty: "explorer" },
      now,
    ),
    party,
  };
  const granted = new Set<string>();
  for (let i = 0; i < 600 && save.completedChapterIds.length < 4; i++) {
    const combat = save.activeCombat,
      stage = journeyStage(save);
    let cmd: GameCommand = { type: "advance" },
      owner = "u0";
    if (save.phase === "chapter_complete") {
      cmd = {
        type: "chapter",
        chapterId: getNextChapter(save.activeChapterId)!.id,
      };
    } else if (combat?.status === "active") {
      const unit = combat.pendingAoo
        ? combat.combatants.find((m) => m.id === combat.pendingAoo!.reactorId)!
        : currentActor(combat);
      cmd = {
        type: "act",
        action: combat.pendingAoo
          ? { type: "aoo", actorId: unit.id }
          : chooseMonsterAction(combat),
      };
      owner = unit.ownerId!;
    } else if (
      !combat &&
      (save.phase === "chapter_intro" || stage?.kind === "encounter")
    )
      cmd = { type: "start" };
    else if (stage?.kind === "choice")
      cmd = { type: "choice", optionId: stage.options[0].id };
    onlineInput.parse(command(cmd));
    const next = transition(save, owner, owner === "u0", cmd, now);
    expect(next.activeCombat?.status).not.toBe("party_lost");
    for (const entry of settlements(save, next)) {
      const k = entry.encounterId + "/" + entry.heroId;
      expect(granted.has(k)).toBe(false);
      granted.add(k);
    }
    save = restore(
      JSON.parse(JSON.stringify(snapshot(next))),
      i + 2,
      next.party.map((hero) => ({
        userId: hero.ownerId!,
        hero,
        classId: "fighter",
      })),
    );
  }
  expect(save.phase).toBe("chapter_complete");
  expect(save.completedChapterIds).toEqual([
    "ch01-caravana-perdida",
    "ch02-moinho-abandonado",
    "ch03-minas-de-cobre",
    "ch04-cripta-sem-descanso",
  ]);
  expect(granted.size).toBe(48);
}, 20000);

test("chapter 5 coop authoritative projection hides enemies, syncs hero lights across two players, and allows a guest joining between encounters", () => {
  const now = "2026-12-23T20:00:00.000Z";
  const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 4, "coop-h1", 101);
  const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 4, "coop-h2", 202);
  const ch1to4 = [
    "ch01-caravana-perdida",
    "ch02-moinho-abandonado",
    "ch03-minas-de-cobre",
    "ch04-cripta-sem-descanso",
  ];
  let save: CampaignSaveV1 = {
    ...initialSave(heroA, { version: 1, startingLevel: 4, difficulty: "adventurer" }, now),
    party: [heroA, heroB],
    prologueCompleted: true,
    phase: "chapter_complete",
    activeChapterId: "ch04-cripta-sem-descanso",
    completedChapterIds: ch1to4,
    claimedRewards: Object.fromEntries(
      ch1to4.map((id) => [
        id,
        { chapterId: id, grantedAt: now, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
      ]),
    ),
  };

  const persistAndReload = (next: CampaignSaveV1, rev: number) =>
    restore(
      JSON.parse(JSON.stringify(snapshot(next))),
      rev,
      next.party.map((h) => ({ userId: h.ownerId!, classId: h.classId, hero: h })),
    );

  // Abrir Cap 5 -> acampamento -> vigília -> emboscada ou chegada -> escolha Galeria (Brena empresta tocha para p1) -> iniciar combate
  save = persistAndReload(transition(save, "p1", true, { type: "chapter", chapterId: "ch05-ponte-dos-exilados" }, now), 2);
  expect(save.activeCamp?.stageId).toBe("bridge-camp");
  // Simula save já avançado para bridge-arrival para exercitar projeção da Galeria das Correntes
  save = persistAndReload(
    {
      ...save,
      activeCamp: null,
      journeys: {
        ...save.journeys,
        "ch05-ponte-dos-exilados": {
          ...save.journeys!["ch05-ponte-dos-exilados"]!,
          stageId: "bridge-arrival",
          completedStageIds: ["bridge-camp"],
        },
      },
    },
    3,
  );
  save = persistAndReload(transition(save, "p1", true, { type: "advance" }, now), 4);
  save = persistAndReload(transition(save, "p1", true, { type: "choice", optionId: "route-gallery" }, now), 5);
  expect(save.party[0]!.bag).toContain("torch");
  save = persistAndReload(transition(save, "p1", true, { type: "start" }, now), 6);
  expect(save.activeCombatVision?.enabled).toBe(true);
  expect(save.activeCombatVision?.mode).toBe("party");

  // Projeção do servidor para p1 e p2: esconde todos os orcs ocultos atrás da curva em L e zera seed/actionLog/rawVision
  const viewP1 = projectCoopStateForPlayer(save, "p1");
  const viewP2 = projectCoopStateForPlayer(save, "p2");
  expect(viewP1.combatVision?.enabled).toBe(true);
  expect(viewP2.combatVision?.enabled).toBe(true);
  expect(viewP1.progress.activeCombat!.combatants.filter((c) => c.team === "monsters")).toHaveLength(0);
  expect(viewP2.progress.activeCombat!.combatants.filter((c) => c.team === "monsters")).toHaveLength(0);
  expect(viewP1.progress.activeCombat!.seed).toBe(0);
  expect(viewP1.progress.activeCombat!.actionLog).toEqual([]);
  expect(viewP1.progress.activeCombatVision).toBeNull();
  expect(viewP1.activeLightIds).toEqual([]);

  // Jogador p2 (sem tocha) não consegue acender luz falsa; jogador p1 acende sua tocha e ambos compartilham a luz no modo party
  expect(() =>
    transition(save, "p2", false, { type: "light", itemId: "torch", active: true }, now),
  ).toThrow();
  save = persistAndReload(
    transition(save, "p1", false, { type: "light", itemId: "torch", active: true }, now),
    6,
  );
  const litP1 = projectCoopStateForPlayer(save, "p1");
  const litP2 = projectCoopStateForPlayer(save, "p2");
  expect(litP1.activeLightIds).toEqual(["torch"]);
  expect(litP2.activeLightIds).toEqual([]);
  expect(litP2.combatVision?.visibleLightSources.some((l) => l.id === `hero-light:${heroA.id}:torch`)).toBe(true);

  // Apagar tocha
  save = persistAndReload(
    transition(save, "p1", false, { type: "light", itemId: "torch", active: false }, now),
    7,
  );
  expect(projectCoopStateForPlayer(save, "p1").activeLightIds).toEqual([]);

  // Em combate ativo não permite pular; após derrota (party_lost), permite retry ou recuar para o Posto da Ponte
  expect(() => transition(save, "p1", true, { type: "skip" }, now)).toThrow("invalid");
  const lostGallery: CampaignSaveV1 = {
    ...save,
    activeCombat: { ...save.activeCombat!, status: "party_lost" },
  };
  const retried = persistAndReload(
    transition(lostGallery, "p1", true, { type: "retry" }, now),
    8,
  );
  expect(retried.checkpoint?.attempt).toBe(2);
  expect(projectCoopStateForPlayer(retried, "p1").activeLightIds).toEqual([]);

  // Recuar da galeria após derrota (sem recompensa) e incluir novo convidado (p3) entre encontros
  save = persistAndReload(transition(lostGallery, "p1", true, { type: "skip" }, now), 9);
  expect(journeyStage(save)?.id).toBe("bridge-blockade");
  expect(save.activeCombatVision).toBeNull();
  const guestC = newHero({ userId: "p3", classId: "wizard", hero: null }, 4, "coop-h3", 303);
  save = selectRoster(
    save,
    [
      { userId: "p1", classId: heroA.classId, hero: save.party[0]! },
      { userId: "p2", classId: heroB.classId, hero: save.party[1]! },
      { userId: "p3", classId: guestC.classId, hero: guestC },
    ],
    (m, level) => newHero(m, level, "gen-" + m.userId, 909),
  );
  expect(save.party).toHaveLength(3);
  save = persistAndReload(transition(save, "p1", true, { type: "start" }, now), 10);
  expect(save.activeCombat?.combatants.filter((c) => c.team === "party")).toHaveLength(3);
  expect(projectCoopStateForPlayer(save, "p3").combatVision?.ambientLight).toBe("dim");
});

test("Coop transport accepts explicit DMM and rejects client-specified price or non-DMM casting",()=>{
  const meta={featId:"persistent-spell",paidWithDmm:true};
  const fields={actorId:"hero1",spellId:"divine-favor",targetId:"hero1",preparedEntryId:"prep1"};
  for(const [type,discriminator] of [["act",{type:"cast"}],["prepare-action",{kind:"cast"}]] as const){
    expect(onlineInput.safeParse(command({type,action:{...fields,...discriminator,metamagic:meta}})).success).toBe(true);
    expect(onlineInput.safeParse(command({type,action:{...fields,...discriminator,metamagic:{...meta,turnUndeadSpent:0}}})).success).toBe(false);
    expect(onlineInput.safeParse(command({type,action:{...fields,...discriminator,metamagic:{...meta,paidWithDmm:false}}})).success).toBe(false);
  }
});
