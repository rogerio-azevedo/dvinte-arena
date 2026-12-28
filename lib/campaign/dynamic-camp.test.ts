import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import {
  closeDynamicCamp,
  computeCampRiskProfile,
  confirmDynamicCampNight,
  getDynamicCampEligibility,
  openDynamicCamp,
  resolveDynamicCampChoice,
  resolveDynamicCampWatchCheck,
  resumeDynamicCampRest,
  retryDynamicCampCombat,
  setDynamicCampPlayerReady,
  updateDynamicCampCombat,
  updateDynamicCampPlan,
} from "@/lib/campaign/dynamic-camp";
import {
  CAMP_SAFETY_BANDS,
  DYNAMIC_CAMP_EVENTS,
  listEligibleDynamicCampEvents,
  QUIET_NIGHT_EVENT,
} from "@/lib/campaign/dynamic-camp-catalog";
import { buildCampaignChapterCombat, validateEncounterLayout } from "@/lib/campaign/encounter";
import { DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "@/lib/campaign/adaptive";
import { computeUnbuffedBaseMaxHp, buildClockFromElapsed } from "@/lib/campaign/journey-resources";
import {
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  expireCoopPendingRolls,
  initialSave,
  projectCoopStateForPlayer,
  restore,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";

const T0 = "2026-12-26T22:00:00.000Z";
const T1 = "2026-12-27T01:00:00.000Z";
const T2 = "2026-12-27T07:00:00.000Z";

function makeParty() {
  const gunther: CharacterBuild = {
    ...generateCharacter({ level: 13, classId: "fighter", seed: 1301 }),
    id: "hero-gunther",
    ownerId: "u1",
    name: "Gunther",
  };
  const ramza: CharacterBuild = {
    ...generateCharacter({ level: 13, classId: "cleric", seed: 1302 }),
    id: "hero-ramza",
    ownerId: "u2",
    name: "Ramza",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:good"],
    skillRanks: { listen: 16, spot: 16, survival: 16, intimidate: 16 },
  };
  return { gunther, ramza };
}

describe("Fatia D/P3 — Acampamento dinâmico opcional, 3 protótipos verticais, rolagem oculta e Co-op", () => {
  test("all prototype night encounters have valid layouts and risk bands stay within approved authoring ranges", () => {
    expect(CAMP_SAFETY_BANDS.safe.baseChancePct).toBeGreaterThanOrEqual(0);
    expect(CAMP_SAFETY_BANDS.safe.baseChancePct).toBeLessThanOrEqual(10);
    expect(CAMP_SAFETY_BANDS.wild.baseChancePct).toBeGreaterThanOrEqual(20);
    expect(CAMP_SAFETY_BANDS.wild.baseChancePct).toBeLessThanOrEqual(30);
    expect(CAMP_SAFETY_BANDS.hostile.baseChancePct).toBeGreaterThanOrEqual(35);
    expect(CAMP_SAFETY_BANDS.hostile.baseChancePct).toBeLessThanOrEqual(50);

    for (const ev of DYNAMIC_CAMP_EVENTS) {
      expect(ev.sceneImageUrl).toMatch(/^\/(maps|campaign)\//);
      if (ev.combatEncounter) {
        expect(validateEncounterLayout(ev.combatEncounter)).toEqual({ valid: true, errors: [] });
      }
    }

    const basePlan = {
      mode: "night-8h" as const,
      campfireLit: false,
      watchHeroIds: ["h1"],
      longTermCareHealerId: null,
      includeSpellPreparation: true,
      retreatedToSafety: false,
    };
    const litRisk = computeCampRiskProfile("wild", { ...basePlan, campfireLit: true }, "adventurer");
    const darkRisk = computeCampRiskProfile("wild", basePlan, "adventurer");
    expect(litRisk.chancePct).toBeGreaterThan(darkRisk.chancePct);
  });

  test("Gunther 2 HP interrupted by camp-wolf-ring fights at exact 2 HP (no premature heal), wins with anti-farm XP, resumes rest to 15 HP", () => {
    const { gunther, ramza } = makeParty();
    const guntherMax = computeUnbuffedBaseMaxHp(gunther);
    let save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1), // 22:00 Dia 1
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: guntherMax,
          conditions: [],
          updatedAt: T0,
        },
        [ramza.id]: {
          currentHp: computeUnbuffedBaseMaxHp(ramza),
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          spentPreparedEntryIds: ["prep:cleric:1:0:bless"],
          updatedAt: T0,
        },
      },
    };

    save = openDynamicCamp(save, T0);
    save = updateDynamicCampPlan(
      save,
      { watchHeroIds: [ramza.id], includeSpellPreparation: false },
      T0,
    );
    // Força o protótipo 1 (`camp-wolf-ring`) para provar o fluxo completo de interrupção -> combate -> retomada
    save = confirmDynamicCampNight(save, T1, { forcedEventId: "camp-wolf-ring" });
    expect(save.dynamicCamp?.phase).toBe("event_cue");
    expect(save.dynamicCamp?.revealedEventId).toBe("camp-wolf-ring");
    // Interrupção SEM cura prematura: Gunther ainda tem 2 PV!
    expect(save.partyVitals![gunther.id]!.currentHp).toBe(2);

    // Reload não troca evento nem rerrola
    const reloadedCue = parseCampaignSave(JSON.stringify(save)).save;
    expect(reloadedCue.dynamicCamp?.revealedEventId).toBe("camp-wolf-ring");
    expect(confirmDynamicCampNight(reloadedCue, T1)).toBe(reloadedCue);

    // Vigia (Ramza) testa Ouvir e detecta a matilha antes da emboscada
    save = resolveDynamicCampWatchCheck(
      reloadedCue,
      { heroId: ramza.id, skillId: "listen", d20Override: 18 },
      T1,
    );
    expect(save.dynamicCamp?.watchCheck?.detected).toBe(true);

    // Escolhe defender o acampamento em combate tático real
    save = resolveDynamicCampChoice(save, { choiceId: "defend-camp", heroId: gunther.id }, T1);
    expect(save.dynamicCamp?.phase).toBe("event_combat");
    const nightCombat = save.dynamicCamp!.nightCombat!;
    // Gunther entra no combate noturno com 2 PV exatos (não 15 PV!) e grupo em alerta (não caído!)
    const guntherNight = nightCombat.combatants.find((c) => c.id === gunther.id)!;
    expect(guntherNight.hp).toBe(2);
    expect(guntherNight.conditions).not.toContain("prone");

    // Derrota + retry na emboscada noturna restaura 2 PV sem XP
    const lostNight = { ...nightCombat, status: "party_lost" as const };
    const afterLoss = updateDynamicCampCombat(save, lostNight, T1);
    expect(afterLoss.dynamicCamp?.nightCombat?.status).toBe("party_lost");
    const retried = retryDynamicCampCombat(afterLoss, T1);
    expect(retried.dynamicCamp?.nightCombat?.combatants.find((c) => c.id === gunther.id)?.hp).toBe(2);

    // Vitória no combate noturno concede XP proporcional 1x e vai para `post_event`
    const wonNight = {
      ...retried.dynamicCamp!.nightCombat!,
      round: 3,
      status: "party_won" as const,
      combatants: retried.dynamicCamp!.nightCombat!.combatants.map((c) =>
        c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead" as const] } : c,
      ),
    };
    save = updateDynamicCampCombat(retried, wonNight, T1);
    expect(save.dynamicCamp?.phase).toBe("post_event");
    expect(save.dynamicCamp?.nightCombatRewardGranted).toBe(true);
    expect(save.partyVitals![gunther.id]!.currentHp).toBe(2);

    // Retomar descanso restante: AGORA sim Gunther recupera +13 PV (2 -> 15)!
    save = resumeDynamicCampRest(save, T2);
    expect(save.dynamicCamp?.phase).toBe("completed_summary");
    expect(save.partyVitals![gunther.id]!.currentHp).toBe(15);

    // Levantar acampamento retorna intacto para `chapter_intro`
    save = closeDynamicCamp(save, T2);
    expect(save.dynamicCamp).toBeNull();
    expect(save.phase).toBe("chapter_intro");
    expect(save.partyVitals![gunther.id]!.currentHp).toBe(15);
  });

  test("camp-storm interrupts without enemies, camp-goblin-thieves can be resolved without combat, and quiet night completes directly", () => {
    const { gunther, ramza } = makeParty();
    const baseSave = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro" as const,
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: [],
          updatedAt: T0,
        },
      },
    };

    // 1) Tempestade (sem inimigos): aguardar passagem (+2h) resolve sem combate e depois retoma descanso
    let storm = openDynamicCamp(baseSave, T0);
    storm = confirmDynamicCampNight(storm, T1, { forcedEventId: "camp-storm" });
    expect(storm.dynamicCamp?.revealedEventKind).toBe("hazard");
    const clockBeforeDelay = storm.journeyClock!.elapsedSeconds;
    storm = resolveDynamicCampChoice(
      storm,
      { choiceId: "wait-out-storm", heroId: ramza.id },
      T1,
    );
    expect(storm.dynamicCamp?.phase).toBe("post_event");
    expect(storm.journeyClock!.elapsedSeconds).toBe(clockBeforeDelay + 120 * 60);
    storm = resumeDynamicCampRest(storm, T2);
    expect(storm.partyVitals![gunther.id]!.currentHp).toBe(15);

    // 2) Batedores goblins evitados com Intimidar sem combate
    let gobs = openDynamicCamp(baseSave, T0);
    gobs = confirmDynamicCampNight(gobs, T1, { forcedEventId: "camp-goblin-thieves" });
    gobs = resolveDynamicCampChoice(
      gobs,
      { choiceId: "catch-and-intimidate", heroId: ramza.id, d20Override: 19 },
      T1,
    );
    expect(gobs.dynamicCamp?.phase).toBe("post_event");
    expect(gobs.dynamicCamp?.choiceResolution?.success).toBe(true);

    // 3) Noite tranquila resolve imediatamente sem gastar encontro
    let quiet = openDynamicCamp(baseSave, T0);
    quiet = confirmDynamicCampNight(quiet, T1, { forcedEventId: QUIET_NIGHT_EVENT.id });
    expect(quiet.dynamicCamp?.phase).toBe("quiet_resolved");
    expect(quiet.partyVitals![gunther.id]!.currentHp).toBe(15);
  });

  test("preserves Chapter 5 canonical camp stage and hides secretDraw/seed in Co-op projection", () => {
    const { gunther, ramza } = makeParty();
    const ch1to4 = [
      FIRST_CHAPTER_ID,
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    let ch5Save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: T0, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    ch5Save = openChapterIntro(ch5Save, "ch05-ponte-dos-exilados", T0);
    // Na cena canônica `bridge-camp` do Cap. 5, o acampamento dinâmico opcional NÃO sobrescreve a cena!
    expect(ch5Save.activeCamp?.stageId).toBe("bridge-camp");
    expect(getDynamicCampEligibility(ch5Save).allowed).toBe(false);

    // Co-op: abrir -> recuar para local seguro -> pronto (u2) -> projeção oculta seed e secretDraw
    let coop: CampaignSaveV1 = {
      ...initialSave(
        gunther,
        { version: 1, difficulty: "adventurer", startingLevel: 13 },
        T0,
        { allowAnyLevel: true },
      ),
      party: [gunther, ramza],
      phase: "chapter_intro",
    };
    coop = transition(coop, "u1", true, { type: "dcamp-open" }, T0);
    coop = transition(
      coop,
      "u1",
      true,
      { type: "dcamp-plan", patch: { retreatedToSafety: true, watchHeroIds: [ramza.id] } },
      T0,
    );
    expect(coop.dynamicCamp?.safetyTier).toBe("safe");
    expect(coop.journeyClock?.elapsedSeconds).toBe(30 * 60);

    // Jogador u2 confirma prontidão (u1 não pode forçar pronto por u2)
    coop = transition(coop, "u2", false, { type: "dcamp-ready", ready: true }, T0);
    expect(coop.dynamicCamp?.readyUserIds).toContain("u2");
    expect(setDynamicCampPlayerReady(coop, "u2", true, T0)).toBe(coop);

    // Projeção Co-op remove seed e secretDraw
    const projected = projectCoopStateForPlayer(coop, "u2");
    expect(projected.progress.dynamicCamp?.seed).toBe(0);
    expect(projected.progress.dynamicCamp?.secretDraw).toBeNull();

    // Sobrevive a snapshot/restore estrito do Co-op
    const restored = restore(JSON.parse(JSON.stringify(snapshot(coop))), coop.revision, [
      { userId: "u1", classId: "fighter", hero: coop.party[0]! },
      { userId: "u2", classId: "cleric", hero: coop.party[1]! },
    ]);
    expect(restored.dynamicCamp?.campInstanceId).toBe(coop.dynamicCamp?.campInstanceId);

    // Disponível também após vitória de combate antes de avançar capítulo
    let afterWin = startChapterCombat(createInitialCampaignSave([gunther, ramza], T0), FIRST_CHAPTER_ID, T0);
    afterWin = updateActiveCombat(
      afterWin,
      {
        ...afterWin.activeCombat!,
        status: "party_won",
        combatants: afterWin.activeCombat!.combatants.map((c) =>
          c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
        ),
      },
      T1,
    );
    expect(getDynamicCampEligibility(afterWin).allowed).toBe(true);
    const finished = finishChapterScreen(afterWin, T1);
    expect(getDynamicCampEligibility(finished).allowed).toBe(true);
  });

  test("Fatia E — all 12 reusable night encounters have verified assets, valid adaptive combat tokens, strict biome gating, social/hazard paths and zero spoilers", () => {
    const expectedIds = [
      "camp-wolf-ring",
      "camp-goblin-thieves",
      "camp-storm",
      "camp-orc-patrol",
      "camp-spider-web",
      "camp-undead-watch",
      "camp-bat-roost",
      "camp-river-flood",
      "camp-ruin-sentinel",
      "camp-travelers",
      "camp-predator",
      "camp-cult-watch",
    ];
    expect(DYNAMIC_CAMP_EVENTS.map((e) => e.id)).toEqual(expectedIds);

    const ch1 = getCampaignChapter(FIRST_CHAPTER_ID)!;
    const { gunther, ramza } = makeParty();
    const lowParty = [
      generateCharacter({ level: 1, classId: "fighter", seed: 501 }),
      generateCharacter({ level: 1, classId: "cleric", seed: 502 }),
    ];

    for (const ev of DYNAMIC_CAMP_EVENTS) {
      // Todos os fundos realistas existem em public/ (zero 404)
      const imgDisk = path.join(process.cwd(), "public", ev.sceneImageUrl.replace(/^\//, ""));
      expect(existsSync(imgDisk)).toBe(true);
      expect(ev.choices.length).toBeGreaterThanOrEqual(2);
      // Sem spoilers tardios em nenhum encontro noturno
      expect(`${ev.titlePt} ${ev.signalPromptPt}`).not.toMatch(/Odran|13ª nota|décima terceira/i);

      if (ev.combatEncounter) {
        expect(validateEncounterLayout(ev.combatEncounter)).toEqual({ valid: true, errors: [] });
        const mapDisk = path.join(
          process.cwd(),
          "public",
          ev.combatEncounter.map.background.replace(/^\//, ""),
        );
        expect(existsSync(mapDisk)).toBe(true);

        // Escala adaptativa válida em nível baixo e alto + 4 dificuldades com tokens GLB reais
        for (const diff of DIFFICULTIES) {
          for (const party of [lowParty, [gunther, ramza]]) {
            const built = buildCampaignChapterCombat({
              chapter: ch1,
              party,
              encounter: ev.combatEncounter,
              journeyResourcesVersion: 1,
              settings: { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: diff.id },
            });
            const enemies = built.combat.combatants.filter((c) => c.team === "monsters");
            expect(enemies.length).toBeGreaterThan(0);
            expect(enemies.every((m) => Boolean(resolveMonsterToken(m.miniId ?? m.templateId)))).toBe(
              true,
            );
          }
        }
      }
    }

    // Gating estrito por bioma: mortos-vivos NÃO aparecem em clareira/floresta aberta!
    const forestIds = listEligibleDynamicCampEvents("forest-road", 13).map((e) => e.id);
    expect(forestIds).not.toContain("camp-undead-watch");
    expect(forestIds).not.toContain("camp-cult-watch");
    expect(forestIds).toContain("camp-travelers");
    const cryptIds = listEligibleDynamicCampEvents("crypt", 13).map((e) => e.id);
    expect(cryptIds).toContain("camp-undead-watch");

    // Prova encontro social (`camp-travelers`) e perigo de cheia (`camp-river-flood`) sem forçar combate
    const base = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro" as const,
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
    };
    let social = confirmDynamicCampNight(openDynamicCamp(base, T0), T1, {
      forcedEventId: "camp-travelers",
    });
    expect(social.dynamicCamp?.revealedEventKind).toBe("social");
    social = resolveDynamicCampChoice(
      social,
      { choiceId: "share-fire-rumor", heroId: ramza.id, d20Override: 15 },
      T1,
    );
    expect(social.dynamicCamp?.phase).toBe("post_event");
    expect(social.dynamicCamp?.nightCombat).toBeNull();

    let flood = confirmDynamicCampNight(openDynamicCamp(base, T0), T1, {
      forcedEventId: "camp-river-flood",
    });
    expect(flood.dynamicCamp?.revealedEventKind).toBe("hazard");
    flood = resolveDynamicCampChoice(
      flood,
      { choiceId: "cross-high-bank", heroId: gunther.id },
      T1,
    );
    expect(flood.dynamicCamp?.phase).toBe("post_event");
    expect(flood.dynamicCamp?.nightCombat).toBeNull();
  }, 20000);
});

describe("Auditoria independente de Jornada: contratos de combate, saúde e segredo", () => {
  function nightSave() {
    const {gunther, ramza} = makeParty();
    let save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
      partyVitals:{ [gunther.id]:{currentHp:2,maxHpSnapshot:computeUnbuffedBaseMaxHp(gunther),conditions:[],updatedAt:T0} },
    };
    save=openDynamicCamp(save,T0);
    save=updateDynamicCampPlan(save,{watchHeroIds:[ramza.id],includeSpellPreparation:false},T0);
    save=confirmDynamicCampNight(save,T1,{forcedEventId:"camp-wolf-ring"});
    return {save,gunther,ramza};
  }

  test("combate noturno ativo não permite preparação fora de combate", async()=>{
    const {canPreparePartyOutOfCombat}=await import("@/lib/campaign/out-of-combat");
    const {save,gunther}=nightSave();
    const active=resolveDynamicCampChoice(save,{choiceId:"defend-camp",heroId:gunther.id},T1);
    expect(active.dynamicCamp?.nightCombat?.status).toBe("active");
    expect(canPreparePartyOutOfCombat(active)).toBe(false);
  });

  test("combate noturno ativo não permite iniciar o capítulo pelo comando Coop",()=>{
    const {save,gunther}=nightSave();
    const active=resolveDynamicCampChoice(save,{choiceId:"defend-camp",heroId:gunther.id},T1);
    expect(active.dynamicCamp?.nightCombat?.status).toBe("active");
    expect(()=>transition(active,"u1",true,{type:"start"},T1)).toThrow();
  });

  test("derrota noturna não permite descartar morte e recuperar PV sem retry",()=>{
    const {save,gunther}=nightSave();
    const active=resolveDynamicCampChoice(save,{choiceId:"defend-camp",heroId:gunther.id},T1);
    const combat=active.dynamicCamp!.nightCombat!;
    const defeated=updateDynamicCampCombat(active,{
      ...combat,
      status:"party_lost",
      combatants:combat.combatants.map(c=>c.team==="party"?{...c,hp:-10,conditions:["dead"]}:c),
    },T1);
    expect(defeated.dynamicCamp?.nightCombat?.combatants.find(c=>c.id===gunther.id)?.hp).toBe(-10);
    // Contrato: impedir fechamento descartável ou preservar vitais de derrota.
    let escaped: CampaignSaveV1 | undefined;
    try {escaped=closeDynamicCamp(defeated,T1)}catch {return}
    expect(escaped.partyVitals?.[gunther.id]?.currentHp).toBeLessThanOrEqual(-10);
  });

  test("ameaça revelada não pode sumir por fechar acampamento sem escolha/manejo",()=>{
    const {save}=nightSave();
    expect(save.dynamicCamp?.phase).toBe("event_cue");
    expect(()=>closeDynamicCamp(save,T1)).toThrow();
  });

  test("herói morto não pode ser selecionado para vigília nem detectar inimigos",()=>{
    const {gunther,ramza}=makeParty();
    let save:CampaignSaveV1={...createInitialCampaignSave([gunther,ramza],T0),phase:"chapter_intro",partyVitals:{
      [ramza.id]:{currentHp:-10,maxHpSnapshot:computeUnbuffedBaseMaxHp(ramza),conditions:["dead"],updatedAt:T0},
    }};
    save=openDynamicCamp(save,T0);
    save=updateDynamicCampPlan(save,{watchHeroIds:[ramza.id]},T0);
    save=confirmDynamicCampNight(save,T1,{forcedEventId:"camp-wolf-ring"});
    let detected:CampaignSaveV1|undefined;
    try{detected=resolveDynamicCampWatchCheck(save,{heroId:ramza.id,skillId:"listen",d20Override:20},T1)}catch{return}
    expect(detected.dynamicCamp?.watchCheck?.detected).not.toBe(true);
  });

  test("dano de evento não ressuscita morto nem permite que cadáver role perícia",()=>{
    const {gunther,ramza}=makeParty();
    let save:CampaignSaveV1={...createInitialCampaignSave([gunther,ramza],T0),phase:"chapter_intro",partyVitals:{
      [gunther.id]:{currentHp:-10,maxHpSnapshot:computeUnbuffedBaseMaxHp(gunther),conditions:["dead"],updatedAt:T0},
    }};
    save=openDynamicCamp(save,T0);
    save=confirmDynamicCampNight(save,T1,{forcedEventId:"camp-storm"});
    let after:CampaignSaveV1|undefined;
    try {after=resolveDynamicCampChoice(save,{heroId:gunther.id,choiceId:"fortify-shelter",d20Override:1},T1)}catch{return}
    expect(after.dynamicCamp?.choiceResolution).toBeNull();
    expect(after.partyVitals?.[gunther.id]?.currentHp).toBeLessThanOrEqual(-10);
  });

  test("seed oculto Coop não é reconstruível de campInstanceId, revisão e IDs públicos",()=>{
    const {gunther,ramza}=makeParty();
    const before:CampaignSaveV1={...createInitialCampaignSave([gunther,ramza],T0),phase:"chapter_intro"};
    const opened=openDynamicCamp(before,T0);
    const projected=projectCoopStateForPlayer(opened,"u2");
    expect(projected.progress.dynamicCamp?.seed).toBe(0);
    const known = `${projected.progress.dynamicCamp!.campInstanceId}:${before.revision}:${before.party.map(h=>h.id).join(",")}`;
    let h=0x811c9dc5;
    for(let i=0;i<known.length;i++){h^=known.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}
    const reconstructed=h===0?0x9e3779b9:h;
    expect(reconstructed).not.toBe(opened.dynamicCamp!.seed);
  });
});

describe("Auditoria independente de Jornada: expiração de PV reais e dano letal",()=>{
  test("Força dos Justos expira ao passar o tempo fora do combate, reduz PV reais e causa morte se necessário",async()=>{
    const {advanceJourneyGameTime}=await import("@/lib/campaign/journey-resources");
    const {gunther}=makeParty();
    const base=computeUnbuffedBaseMaxHp(gunther);
    const effect={
      id:"growth-effect",effectSpecId:"spell:righteous-might",appliedRound:1,
      durationRounds:10,remainingRounds:1,durationKind:"rounds" as const,conditions:[],
      sizeGrowthSnapshot:{previousSize:"medium" as const,newSize:"large" as const,
        previousReachFeet:5,newReachFeet:10,previousPosition:{x:1,y:1},constrainedSpace:false,bonusHpGranted:13}
    };
    const save:CampaignSaveV1={...createInitialCampaignSave([gunther],T0),phase:"chapter_intro",partyVitals:{
      [gunther.id]:{currentHp:3,maxHpSnapshot:base,conditions:[],activeEffects:[effect],updatedAt:T0}
    }};
    const advanced=advanceJourneyGameTime(save,60,T1);
    expect(advanced.partyVitals?.[gunther.id]?.activeEffects).toEqual([]);
    expect(advanced.partyVitals?.[gunther.id]?.currentHp).toBe(-10);
    expect(advanced.partyVitals?.[gunther.id]?.conditions).toContain("dead");
  });

  test("dano de perigo em herói crítico não pode truncar morte em -9 nem limpar condição vital",()=>{
    const {gunther,ramza}=makeParty();
    let save:CampaignSaveV1={...createInitialCampaignSave([gunther,ramza],T0),phase:"chapter_intro",partyVitals:{
      [gunther.id]:{currentHp:-9,maxHpSnapshot:computeUnbuffedBaseMaxHp(gunther),conditions:["stable","unconscious"],updatedAt:T0}
    }};
    save=openDynamicCamp(save,T0);
    save=confirmDynamicCampNight(save,T1,{forcedEventId:"camp-storm"});
    // A opção exige ação consciente. Se recusada, é o comportamento correto.
    let after:CampaignSaveV1|undefined;
    try {after=resolveDynamicCampChoice(save,{heroId:gunther.id,choiceId:"fortify-shelter",d20Override:1},T1)}catch{return}
    expect(after.dynamicCamp?.choiceResolution).toBeNull();
    expect(after.partyVitals?.[gunther.id]?.currentHp).toBe(-9);
  });
});

describe("Contratos evoluídos — guarda central, derrota real, dano canônico, relógio/cuidados e rolagens humanas", () => {
  test("guarda central bloqueia start, equip, token, advance, choice, roster e descanso enquanto acampamento dinâmico está aberto", async () => {
    const {
      changeJourneyEquipment,
      changeJourneyToken,
      advanceJourneyScene,
    } = await import("@/lib/campaign/journey");
    const { startChapterCombat } = await import("@/lib/campaign/storage");
    const { applyCompletedJourneyRest } = await import("@/lib/campaign/rest");
    const { selectRoster } = await import("@/lib/server/campaign/rules");
    const { gunther, ramza } = makeParty();
    let save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
    };
    save = openDynamicCamp(save, T0);
    save = confirmDynamicCampNight(save, T1, { forcedEventId: "camp-wolf-ring" });
    const inNightFight = resolveDynamicCampChoice(
      save,
      { choiceId: "defend-camp", heroId: gunther.id },
      T1,
    );

    // Solo domain guards
    expect(() => startChapterCombat(inNightFight, inNightFight.activeChapterId, T1)).toThrow();
    expect(() =>
      changeJourneyEquipment(inNightFight, gunther.id, { action: "unequip", slot: "weapon" }, T1),
    ).toThrow();
    expect(() => changeJourneyToken(inNightFight, gunther.id, "solar-fighter-m", T1)).toThrow();
    expect(() => advanceJourneyScene(inNightFight, T1)).toThrow();
    expect(() =>
      applyCompletedJourneyRest(inNightFight, { mode: "night-8h" }, T1),
    ).toThrow();

    // Co-op central transition guards
    expect(() => transition(inNightFight, "u1", true, { type: "start" }, T1)).toThrow();
    expect(() => transition(inNightFight, "u1", true, { type: "advance" }, T1)).toThrow();
    expect(() =>
      transition(inNightFight, "u1", true, { type: "choice", optionId: "any" }, T1),
    ).toThrow();
    expect(() =>
      transition(
        inNightFight,
        "u1",
        true,
        { type: "equipment", equipment: { action: "unequip", slot: "weapon" } },
        T1,
      ),
    ).toThrow();
    expect(() =>
      transition(inNightFight, "u1", true, { type: "token", tokenId: "solar-fighter-m" }, T1),
    ).toThrow();
    expect(() =>
      selectRoster(inNightFight, [{ userId: "u1", classId: "fighter", hero: gunther }], () => gunther),
    ).toThrow();
  });

  test("acceptDynamicCampDefeat consolida derrota real (-10/dead, relógio, sem ressurreição) enquanto retry reinicia do checkpoint", async () => {
    const { acceptDynamicCampDefeat, retryDynamicCampCombat } = await import(
      "@/lib/campaign/dynamic-camp"
    );
    const { gunther, ramza } = makeParty();
    let save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
      partyVitals: {
        [gunther.id]: {
          currentHp: 2,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(gunther),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    save = openDynamicCamp(save, T0);
    save = confirmDynamicCampNight(save, T1, { forcedEventId: "camp-wolf-ring" });
    const active = resolveDynamicCampChoice(save, { choiceId: "defend-camp", heroId: gunther.id }, T1);
    const combat = active.dynamicCamp!.nightCombat!;
    const defeated = updateDynamicCampCombat(
      active,
      {
        ...combat,
        round: 3,
        status: "party_lost",
        combatants: combat.combatants.map((c) =>
          c.team === "party" ? { ...c, hp: -10, conditions: ["dead"] } : c,
        ),
      },
      T1,
    );

    // Retry consciente restaura 2 PV do checkpoint pré-luta
    const retried = retryDynamicCampCombat(defeated, T1);
    expect(retried.dynamicCamp?.nightCombat?.status).toBe("active");
    expect(retried.dynamicCamp?.nightCombat?.combatants.find((c) => c.id === gunther.id)?.hp).toBe(2);

    // Aceitar derrota consolida -10/dead e fecha o acampamento sem ressurreição
    const accepted = acceptDynamicCampDefeat(defeated, T1);
    expect(accepted.dynamicCamp).toBeNull();
    expect(accepted.partyVitals?.[gunther.id]?.currentHp).toBe(-10);
    expect(accepted.partyVitals?.[gunther.id]?.conditions).toContain("dead");
  });

  test.each(["party_won", "party_lost"] as const)("night casualty %s records a fresh death only on settlement", async (status) => {
    const {acceptDynamicCampDefeat} = await import("./dynamic-camp");
    const {createStoryCompanionSnapshot} = await import("./companions");
    const {gunther,ramza} = makeParty();
    const druid = {...generateCharacter({level:13,classId:"druid",seed:1303}),id:"night-ward-owner",ownerId:"u3"};
    const companion = createStoryCompanionSnapshot({
      ownerHero:druid, ownerUserId:"u3", timestamp:T0,
      sourceCompanion: {
        id:"night-ward-source",ownerContext:"character",ownerEntityId:druid.id,ownerUserId:"u3",
        kind:"animal-companion",name:"Dino QA",speciesId:"fleshraker",miniId:"fleshraker-dino",status:"active",
        knownTricks:["attack","defend","heel"],bonusTricks:["come"],feats:[],skillRanks:{},
        vitals:{currentHp:22,maxHp:26,nonlethalDamage:0,conditions:[],updatedAt:T0},revision:1,createdAt:T0,updatedAt:T0,
      },
    })!;
    expect(companion).toBeTruthy();
    let save:CampaignSaveV1={...createInitialCampaignSave([gunther,ramza,druid],T0),phase:"chapter_intro",companions:[companion],
      journeyClock:buildClockFromElapsed(14*3600,8*60,1)};
    save=confirmDynamicCampNight(openDynamicCamp(save,T0),T1,{forcedEventId:"camp-wolf-ring"});
    const active=resolveDynamicCampChoice(save,{choiceId:"defend-camp",heroId:gunther.id},T1);
    const combat=active.dynamicCamp!.nightCombat!;
    expect(combat.combatants.find(c=>c.companionMeta?.companionId===companion.id)).toBeDefined();
    // Reducer fixture only: terminal state delivered by the combat subsystem;
    // the PG suites exercise actual legal turns, not this synthetic outcome.
    const terminal=updateDynamicCampCombat(active,{...combat,round:3,status,combatants:combat.combatants.map(c=>
      (c.companionMeta?.companionId===companion.id || (status==="party_lost" && c.team==="party") || (status==="party_won" && c.team==="monsters"))
        ? {...c,hp:-10,conditions:["dead"]}:c)},T1);
    if(status==="party_lost"){
      expect(terminal.companionReturnState?.deathMetadataByCompanionId[companion.id]).toBeUndefined();
      const retry=retryDynamicCampCombat(terminal,T1);
      expect(retry.companions?.find(c=>c.id===companion.id)?.status).toBe("active");
      expect(retry.companionReturnState?.deathMetadataByCompanionId[companion.id]).toBeUndefined();
    }
    const settled=status==="party_lost"?acceptDynamicCampDefeat(terminal,T1):terminal;
    expect(settled.companions?.find(c=>c.id===companion.id)?.status).toBe("dead");
    expect(settled.companionReturnState?.deathMetadataByCompanionId[companion.id]).toMatchObject({
      deathAtElapsedSeconds:settled.journeyClock!.elapsedSeconds,deathCause:"hp-damage",bodyState:"whole",
    });
    const reloaded=parseCampaignSave(JSON.stringify(settled),settled.party).save;
    expect(reloaded.companionReturnState?.deathMetadataByCompanionId[companion.id]).toEqual(settled.companionReturnState?.deathMetadataByCompanionId[companion.id]);
  });

  test("dano canônico fora de combate mata herói -9 -> -11/dead sem truncar em -9, absorve PV temporários e não ressuscita cadáver", async () => {
    const { applyCanonicalOutOfCombatDamageToHeroVitals } = await import(
      "@/lib/campaign/journey-resources"
    );
    const { gunther } = makeParty();
    const base = computeUnbuffedBaseMaxHp(gunther);

    // -9 estável recebe 2 de dano -> -11 e dead (nunca truncado em -9)
    const lethal = applyCanonicalOutOfCombatDamageToHeroVitals(
      gunther,
      { currentHp: -9, maxHpSnapshot: base, conditions: ["stable", "unconscious"], updatedAt: T0 },
      2,
      T1,
    );
    expect(lethal.vitals.currentHp).toBe(-11);
    expect(lethal.vitals.conditions).toContain("dead");
    expect(lethal.vitals.conditions).not.toContain("stable");

    // Cadáver -12 recebendo dano permanece -12/dead
    const corpse = applyCanonicalOutOfCombatDamageToHeroVitals(
      gunther,
      { currentHp: -12, maxHpSnapshot: base, conditions: ["dead"], updatedAt: T0 },
      5,
      T1,
    );
    expect(corpse.vitals.currentHp).toBe(-12);
    expect(corpse.vitals.conditions).toContain("dead");

    // PV temporário absorve antes dos PV reais
    const shielded = applyCanonicalOutOfCombatDamageToHeroVitals(
      gunther,
      {
        currentHp: 5,
        maxHpSnapshot: base,
        tempHp: 4,
        tempHpSources: [{ sourceId: "spell:aid", remaining: 4, effectId: "eff-aid" }],
        activeEffects: [
          {
            id: "eff-aid",
            effectSpecId: "spell:aid",
            appliedRound: 1,
            durationRounds: 130,
            remainingRounds: 130,
            durationSeconds: 780,
            remainingSeconds: 780,
            durationKind: "minutes",
            conditions: [],
          },
        ],
        conditions: [],
        updatedAt: T0,
      },
      6,
      T1,
    );
    expect(shielded.vitals.tempHp ?? 0).toBe(0);
    expect(shielded.vitals.currentHp).toBe(3);
  });

  test("expiração de Corpo Mórfico / Força dos Justos preserva efeitos sobreviventes e tempHp por fonte, e descanso interrompido não conta tempo duas vezes", async () => {
    const { advanceJourneyGameTime } = await import("@/lib/campaign/journey-resources");
    const { applyCompletedJourneyRest } = await import("@/lib/campaign/rest");
    const { gunther, ramza } = makeParty();
    const base = computeUnbuffedBaseMaxHp(gunther);

    // Expiração simultânea de Força dos Justos (+13, 1 rod.) com Bênção 24h e Auxílio tempHp sobreviventes
    const saveMixed: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
      partyVitals: {
        [gunther.id]: {
          currentHp: 20,
          maxHpSnapshot: base,
          tempHp: 11,
          tempHpSources: [{ sourceId: "spell:aid", remaining: 11, effectId: "eff-aid" }],
          conditions: [],
          activeEffects: [
            {
              id: "growth-effect",
              effectSpecId: "spell:righteous-might",
              appliedRound: 1,
              durationRounds: 10,
              remainingRounds: 1,
              durationKind: "rounds",
              conditions: [],
              sizeGrowthSnapshot: {
                previousSize: "medium",
                newSize: "large",
                previousReachFeet: 5,
                newReachFeet: 10,
                previousPosition: { x: 1, y: 1 },
                constrainedSpace: false,
                bonusHpGranted: 13,
              },
            },
            {
              id: "eff-aid",
              effectSpecId: "spell:aid",
              appliedRound: 1,
              durationRounds: 130,
              remainingRounds: 130,
              durationSeconds: 780,
              remainingSeconds: 780,
              durationKind: "minutes",
              conditions: [],
            },
          ],
          updatedAt: T0,
        },
      },
    };
    const after60 = advanceJourneyGameTime(saveMixed, 60, T1);
    expect(after60.partyVitals?.[gunther.id]?.currentHp).toBe(7); // 20 - 13
    expect(after60.partyVitals?.[gunther.id]?.tempHp).toBe(11); // Auxílio preservado!
    expect(after60.partyVitals?.[gunther.id]?.activeEffects?.map((e) => e.id)).toEqual(["eff-aid"]);

    // Cuidados Prolongados em noite de 8h: curandeiro não ganha sono simultâneo (0 PV) enquanto paciente ganha 2x
    const careSave: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
      partyVitals: {
        [gunther.id]: { currentHp: 2, maxHpSnapshot: base, conditions: [], updatedAt: T0 },
        [ramza.id]: {
          currentHp: 50,
          maxHpSnapshot: computeUnbuffedBaseMaxHp(ramza),
          conditions: [],
          updatedAt: T0,
        },
      },
    };
    const afterCare = applyCompletedJourneyRest(
      careSave,
      {
        mode: "night-8h",
        longTermCareHealerId: ramza.id,
        includeSpellPreparation: false,
        healRollD20Override: 20,
      },
      T1,
    );
    expect(afterCare.save.partyVitals?.[gunther.id]?.currentHp).toBe(2 + 26); // 2x de 13 PV!
    expect(afterCare.save.partyVitals?.[ramza.id]?.currentHp).toBe(50); // curandeiro em atividade leve não dormiu 8h!

    // Retomar descanso interrompido não soma novamente as horas já passadas antes da interrupção
    let campSave: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
    };
    campSave = openDynamicCamp(campSave, T0);
    campSave = updateDynamicCampPlan(
      campSave,
      { watchHeroIds: [ramza.id], includeSpellPreparation: true },
      T0,
    );
    const startElapsed = campSave.journeyClock!.elapsedSeconds;
    campSave = confirmDynamicCampNight(campSave, T1, { forcedEventId: "camp-storm" });
    const interruptMins = campSave.dynamicCamp!.interruptAfterMinutes!;
    campSave = resolveDynamicCampChoice(
      campSave,
      { choiceId: "fortify-shelter", heroId: gunther.id, d20Override: 20 },
      T1,
    );
    const waitDelta = campSave.journeyClock!.elapsedSeconds - startElapsed - interruptMins * 60;
    const resumed = resumeDynamicCampRest(campSave, T1);
    const totalRestDeltaMin = Math.round(
      (resumed.journeyClock!.elapsedSeconds - startElapsed - waitDelta) / 60,
    );
    // Noite planejada 11h (660m) + 1h de reagrupamento pós-interrupção = 720m, nunca 660 + interruptMins
    expect(totalRestDeltaMin).toBeLessThanOrEqual(720);
  });

  test("integração de rolagens humanas: vigília, escolha, cuidados e combate noturno com ACL, sigilo de CD e timeout", async () => {
    const {
      resolveDynamicCampPendingRoll,
      orderDynamicCampChoices,
    } = await import("@/lib/campaign/dynamic-camp");
    const { getDynamicCampEventById } = await import("@/lib/campaign/dynamic-camp-catalog");
    const { gunther, ramza } = makeParty();
    let save: CampaignSaveV1 = {
      ...createInitialCampaignSave([gunther, ramza], T0),
      phase: "chapter_intro",
      journeyClock: buildClockFromElapsed(14 * 3600, 8 * 60, 1),
    };
    save = openDynamicCamp(save, T0);
    save = updateDynamicCampPlan(save, { watchHeroIds: [ramza.id] }, T0);
    save = confirmDynamicCampNight(save, T1, { forcedEventId: "camp-wolf-ring" });

    // 1) Vigília com interactiveRolls.enabled fica pendente (fail-closed, sem auto-rolar!)
    const nowMs = Date.parse(T1);
    const interactive = { enabled: true as const, defaultTimeoutMs: 10_000, nowMs };
    const watchPending = transition(
      save,
      "u2",
      false,
      { type: "dcamp-watch-check", skillId: "listen" },
      T1,
      { interactiveRolls: interactive },
    );
    expect(watchPending.dynamicCamp?.watchCheck).toBeNull();
    expect(watchPending.dynamicCamp?.pendingRoll?.status).toBe("pending");
    expect(watchPending.dynamicCamp?.pendingRoll?.dcVisibility).toBe("hidden");

    // Projeção Co-op oculta CD e continuação interna do pedido pendente!
    const projU1 = projectCoopStateForPlayer(watchPending, "u1");
    expect(projU1.progress.dynamicCamp?.pendingRoll?.dc).toBeUndefined();
    expect(projU1.progress.dynamicCamp?.seed).toBe(0);
    expect(projU1.progress.dynamicCamp?.secretDraw).toBeNull();

    // Outro jogador (u1) NÃO pode resolver a rolagem de vigília de Ramza (u2)!
    const reqId = watchPending.dynamicCamp!.pendingRoll!.id;
    expect(() =>
      transition(
        watchPending,
        "u1",
        true,
        { type: "dcamp-resolve-roll", rollRequestId: reqId, expectedRollVersion: 1 },
        T1,
        { interactiveRolls: interactive },
      ),
    ).toThrow();

    // Dono legítimo (u2) resolve manualmente a vigília
    const afterWatch = transition(
      watchPending,
      "u2",
      false,
      { type: "dcamp-resolve-roll", rollRequestId: reqId, expectedRollVersion: 1 },
      T1,
      { interactiveRolls: interactive },
    );
    expect(afterWatch.dynamicCamp?.watchCheck?.rolled).toBe(true);
    expect(afterWatch.dynamicCamp?.pendingRoll).toBeNull();
    expect(projectCoopStateForPlayer(afterWatch, "u1").progress.dynamicCamp?.watchCheck?.dc).toBeUndefined();

    // 2) Escolha de combate inicia nightCombat em fase de iniciativa interativa (monstros não jogam antes!)
    let freshHookCalls=0;
    const prepareFreshStoryCombat=(_before:CampaignSaveV1,after:CampaignSaveV1)=>{
      freshHookCalls++;expect(after.dynamicCamp?.nightCombat?.interactiveRolls?.phase).toBe("initiative");return after;
    };
    const inNightCombat = transition(
      afterWatch,
      "u1",
      true,
      { type: "dcamp-choice", choiceId: "defend-camp" },
      T1,
      { interactiveRolls: interactive,prepareFreshStoryCombat },
    );
    expect(inNightCombat.dynamicCamp?.nightCombat?.interactiveRolls?.phase).toBe("initiative");
    expect(freshHookCalls).toBe(1);
    const initPending = inNightCombat.dynamicCamp!.nightCombat!.interactiveRolls!.pending;
    expect(initPending.length).toBeGreaterThanOrEqual(2);

    // Jogador não pode atacar/mover enquanto iniciativa está pendente
    expect(() =>
      transition(
        inNightCombat,
        "u1",
        true,
        { type: "dcamp-act", action: { type: "end-turn", actorId: gunther.id } },
        T1,
      ),
    ).toThrow();

    // Timeout de 10s resolve rolagens vencidas do combate noturno com transparência
    const expired = expireCoopPendingRolls(inNightCombat, nowMs + 11_000, T1, {
      interactiveRolls: interactive,prepareFreshStoryCombat,
    });
    expect(expired.changed).toBe(true);
    expect(expired.save.dynamicCamp?.nightCombat?.interactiveRolls?.phase).toBe("combat");
    expect(freshHookCalls).toBe(1); // existing initiative timeout must never rehydrate
    const defeated=updateDynamicCampCombat(inNightCombat,{...inNightCombat.dynamicCamp!.nightCombat!,status:"party_lost"},T1);
    const retry=transition(defeated,"u1",true,{type:"dcamp-retry"},T1,{interactiveRolls:interactive,prepareFreshStoryCombat});
    expect(retry.dynamicCamp?.nightCombat?.status).toBe("active");
    expect(freshHookCalls).toBe(2);

    // Skill-failure path: choose a deterministic seed producing failure using
    // the real host roll, not a supplied result. Both manual and timeout launch
    // a fresh fight; the hook runs before AI and night initiative expiry.
    const choicePending=transition(afterWatch,"u1",true,{type:"dcamp-choice",choiceId:"douse-and-withdraw"},T1,{interactiveRolls:interactive});
    const choiceReq=choicePending.dynamicCamp!.pendingRoll!;
    let failing:CampaignSaveV1|undefined;
    for(let seed=1;seed<=128;seed++){
      const candidate={...choicePending,dynamicCamp:{...choicePending.dynamicCamp!,seed}};
      const trial=resolveDynamicCampPendingRoll(candidate,{rollRequestId:choiceReq.id,source:"manual",actorUserId:"u1",nowMs,interactiveRolls:interactive},T1);
      if(trial.dynamicCamp?.phase==="event_combat"){failing=candidate;break;}
    }
    expect(failing).toBeDefined();
    const manual=transition(failing!,"u1",true,{type:"dcamp-resolve-roll",rollRequestId:choiceReq.id,expectedRollVersion:choiceReq.version},T1,{interactiveRolls:interactive,prepareFreshStoryCombat});
    expect(manual.dynamicCamp?.nightCombat?.status).toBe("active");expect(freshHookCalls).toBe(3);
    const timed=expireCoopPendingRolls(failing!,choiceReq.deadlineAtMs!+1,T1,{interactiveRolls:interactive,prepareFreshStoryCombat});
    expect(timed.changed).toBe(true);expect(timed.save.dynamicCamp?.nightCombat?.status).toBe("active");expect(freshHookCalls).toBe(4);

    // 3) Alternativas embaralhadas deterministicamente por campInstanceId
    const wolfSpec = getDynamicCampEventById("camp-wolf-ring")!;
    const o1 = orderDynamicCampChoices(wolfSpec.choices, save.dynamicCamp!.campInstanceId);
    const o2 = orderDynamicCampChoices(wolfSpec.choices, save.dynamicCamp!.campInstanceId);
    expect(o1.map((c) => c.id)).toEqual(o2.map((c) => c.id));
    expect(resolveDynamicCampPendingRoll).toBeTypeOf("function");
  });
});

test("integração P3/Jornada: solicitações reais de exploração pendentes não permitem iniciar acampamento, preparar ou sincronizar grimório", async () => {
  const { requestExplorationCheck } = await import("@/lib/campaign/exploration");
  const { canPreparePartyOutOfCombat } = await import("@/lib/campaign/out-of-combat");
  const { evaluateGrimoireSyncEligibility } = await import("@/lib/campaign/grimoire-sync");
  const { gunther, ramza } = makeParty();
  const start = startChapterCombat(createInitialCampaignSave([gunther, ramza], T0), FIRST_CHAPTER_ID, T0);
  const won = updateActiveCombat(start, {
    ...start.activeCombat!,
    status: "party_won",
    combatants: start.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: -10, conditions: ["dead"] } : c,
    ),
  }, T0);
  const completed = finishChapterScreen(won, T0);
  const requested = requestExplorationCheck(completed, {
    targetId: "caravan-wagon-marks",
    actionId: "inspect-caravan-seal",
    characterId: gunther.id,
    interactiveTraps: true,
    nowMs: Date.parse(T0),
  }, T0);
  expect(requested.exploration?.pendingRolls).toHaveLength(1);
  expect(getDynamicCampEligibility(requested).allowed).toBe(false);
  expect(() => openDynamicCamp(requested, T0)).toThrow();
  expect(canPreparePartyOutOfCombat(requested)).toBe(false);
  expect(evaluateGrimoireSyncEligibility(requested, ramza).blockCode).toBe("exploration-roll-pending");
  const pending = requested.exploration!.pendingRolls![0]!;
  expect(pending.status).toBe("pending");
  expect(requested.journeyClock).toEqual(completed.journeyClock);
});
