import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { combatantFromBuild } from "@/lib/game/build-character";
import { authorizeRollResolution, resolveRollControllerForCombatant } from "@/lib/rules/interactive-rolls";
import { buildCombatantFromUnit } from "./creatures";
import { hasCondition } from "@/lib/rules/conditions";
import { CELL_VISION_CODE } from "@/lib/rules/vision";
import { fireSceneCue } from "@/lib/tabletop/scene";
import { evaluateEncounterDifficulty } from "./difficulty";
import {
  applyGmIntervention,
  applyHeroVitalsToCombatant,
  applyVisionCommandToState,
  adjudicateObservedStealth,
  buildPublishedRevision,
  buildSessionSceneState,
  combatConcealmentForAttack,
  combatantVisionObserver,
  extractHeroVitals,
  initialHeroVitals,
  pauseRunClock,
  reconcileCombatConsumablesOnBuild,
  resolveAdHocCheck,
  publicTrapSearchCheck,
  advanceHeroVitalsGameTime,
  resolveCombatActionWithFogBump,
  resumeRunClock,
  startEncounterFromRevision,
  syncRunAooClock,
  syncRunVisionMemory,
  toggleHeroLightInVision,
  validateEncounterDraft,
} from "./engine";
import {
  DEFAULT_BLANK_GRID_MAP_REF,
  DEFAULT_THEATER_MAP_REF,
  MapResolutionError,
  clonePresetAsIndependentMap,
  normalizeMapRef,
  resolveMapRef,
} from "./map-ref";
import { GM_MAP_PRESETS, findGmMapPreset, getGmMapPreset } from "./presets";
import { projectSessionSnapshot } from "./projection";
import { encounterDraftSchema, gmSessionCommandSchema } from "./schemas";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmCreatureSpec,
  type GmEncounterDraft,
  type GmEventEntry,
  type GmHeroMemberView,
} from "./types";

function makeParty(level = 5): GmHeroMemberView[] {
  const now = "2026-12-23T12:00:00.000Z";
  const fighter = { ...generateCharacter({ classId: "fighter", level, seed: 11 }), name: "Alden" };
  const rogue = { ...generateCharacter({ classId: "rogue", level, seed: 22 }), name: "Lyra" };
  return [
    {
      heroId: "hero-a",
      userId: "user-a",
      alias: "Alice",
      build: fighter,
      vitals: { ...initialHeroVitals(fighter, now), currentHp: 18 }, // ferido carregado entre cenas!
    },
    {
      heroId: "hero-b",
      userId: "user-b",
      alias: "Bruno",
      build: rogue,
      vitals: initialHeroVitals(rogue, now),
    },
  ];
}

function makeCreatures(): Record<string, GmCreatureSpec> {
  const now = "2026-12-23T12:00:00.000Z";
  const bossBuild = { ...generateCharacter({ classId: "fighter", level: 6, seed: 99 }), name: "Capitão Vane" };
  return {
    "cr-boss": {
      id: "cr-boss",
      name: "Capitão Vane",
      kind: "npc-class",
      teamDefault: "monsters",
      build: bossBuild,
      privateNotes: "SEGREDO: Ele tem a chave do portão norte.",
      createdAt: now,
      updatedAt: now,
    },
    "cr-guard": {
      id: "cr-guard",
      name: "Guarda de Pedra Alta",
      kind: "monster-override",
      teamDefault: "monsters",
      monsterOverride: {
        baseTemplateId: "hobgoblin-1st-level-warrior",
        hp: 26,
        cr: 2,
        attackBonusDelta: 2,
        tacticalProfile: "soldier",
      },
      privateNotes: "SEGREDO: Recua se o Capitão cair.",
      createdAt: now,
      updatedAt: now,
    },
  };
}

describe("Domínio puro · Campanha com Mestre", () => {
  it("presença cega em snapshots de dois jogadores: sem ID, posição, luz ou ação contra inimigo oculto", () => {
    const heroes = makeParty(5).map(h => ({ ...h, build: { ...h.build, raceId: "human" as const } }));
    const settings = { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "individual" as const, enforceIlluminationConcealment: true };
    const draft: GmEncounterDraft = { schemaVersion: 1, title: "Sentidos", objective: "", publicDescription: "",
      mapPresetId: "blank:grid", mapRef: DEFAULT_BLANK_GRID_MAP_REF, aiDifficulty: "adventurer",
      partySpawns: [{ x: 1, y: 2 }, { x: 2, y: 4 }], units: [
        { unitId: "sense-ally", label: "Aliado morcego", source: { kind: "srd", templateId: "dire-bat" }, team: "party", position: { x: 2, y: 2 }, control: "manual" },
        { unitId: "enemy-unseen-SENTIDOS-001", label: "SEGREDO_INIMIGO_SENTIDOS_001", source: { kind: "srd", templateId: "wolf" }, team: "monsters", position: { x: 6, y: 2 }, control: "auto" },
        { unitId: "secret-reinforcement-001", label: "REFORCO_SECRETO_SENTIDOS", source: { kind: "srd", templateId: "wolf" }, team: "monsters", position: { x: 3, y: 4 }, control: "auto", hidden: true },
      ] };
    const rev = buildPublishedRevision({ encounterId: "enc-sense", revisionNumber: 1, draft, creatures: {}, publishedAt: "2026-12-26T00:00:00.000Z" });
    const run = startEncounterFromRevision({ revisionId: "rev-sense", revision: rev, heroes, seed: 4, settings });
    run.vision = applyVisionCommandToState(run.vision, run.combat.map, { type: "vision_configure", enabled: true, mode: "individual", ambientLight: "darkness", enforceConcealment: true }).vision;
    const observer = run.combat.combatants.find(c => c.id === "sense-ally")!;
    // Fixture de um aliado de catálogo controlado por A. Nenhuma ficha real é alterada.
    observer.companionMeta = { companionId: "synthetic-sense", ownerCombatantId: "hero-a", kind: "familiar", speciesId: "dire-bat" };
    observer.ownerId = "user-a";
    const target = run.combat.combatants.find(c => c.id === "enemy-unseen-SENTIDOS-001")!;
    observer.position = { x: 2, y: 2 };
    target.position = { x: 6, y: 2 };
    run.combat.turnIndex = run.combat.initiative.findIndex(i => i.id === "hero-a");
    const scene = buildSessionSceneState(DEFAULT_BLANK_GRID_MAP_REF, heroes, 4);
    const members = heroes.map(h => ({ userId: h.userId, role: "player" as const, alias: h.alias, heroId: h.heroId,
      heroName: h.build.name, heroLevel: h.build.level, vitals: h.vitals, online: true }));
    const snapshot = (viewerUserId: string) => projectSessionSnapshot({ campaignId: "c1", campaignTitle: "Mesa", sessionId: "s1", phase: "combat", revision: 1,
      viewerRole: "player", viewerUserId, settings, members, scene, run, publishedEncounters: [], events: [], nowMs: 1000 });
    expect(combatantVisionObserver(run.combat.map, observer).profile.blindsenseFeet).toBe(40);
    const a = snapshot("user-a"); const b = snapshot("user-b");
    expect(a.encounter?.vision?.unseenPresence).toBe(true);
    expect(b.encounter?.vision?.unseenPresence).toBeUndefined();
    for (const snap of [a, b]) {
      const json = JSON.stringify(snap);
      expect(json).not.toContain(target.id);
      expect(json).not.toContain("SEGREDO_INIMIGO_SENTIDOS_001");
      expect(json).not.toContain("REFORCO_SECRETO_SENTIDOS");
      expect(snap.encounter?.vision?.cells[target.position.y * run.combat.map.width + target.position.x]).toBeLessThan(2);
      expect(snap.encounter?.legalActions.some(action => action.targetId === target.id)).toBe(false);
    }
    // Sinal agregado não muda nem divulga coordenadas se o alvo se desloca no alcance.
    target.position = { x: 5, y: 2 };
    expect(snapshot("user-a").encounter?.vision).toEqual(a.encounter?.vision);
    // Luz plena não revela invisibilidade adjudicada; apenas a perspectiva com Ver o Invisível.
    run.vision!.ambientLight = "bright";
    target.activeEffects = [{ id: "SYNTHETIC_INVISIBLE", effectSpecId: "spell:invisibility", appliedRound: 1, conditions: [] }];
    const heroB = run.combat.combatants.find(c => c.id === "hero-b")!;
    heroB.activeEffects = [{ id: "SYNTHETIC_SEE", effectSpecId: "spell:see-invisibility", appliedRound: 1, conditions: [] }];
    expect(JSON.stringify(snapshot("user-a"))).not.toContain(target.id);
    expect(snapshot("user-a").encounter?.vision?.unseenPresence).toBe(true);
    expect(snapshot("user-b").encounter?.combat.combatants.some(c => c.id === target.id)).toBe(true);
    // Campo secreto afeta apenas o detector dentro da emanação, sem mostrar quem o sustenta.
    const hiddenField = {...structuredClone(target),id:"secret-amf-holder",name:"Campo secreto",position:{x:3,y:4}};
    run.combat.combatants.push(hiddenField);
    run.vision!.gmOverride.forcedHidden=["3,4"];
    hiddenField.activeEffects = [{ id:"SECRET_AMF",effectSpecId:"spell:antimagic-field",antimagicFieldRadiusFeet:10,
      appliedRound:1,remainingRounds:6,conditions:[] }];
    const suppressed = snapshot("user-b");
    expect(JSON.stringify(suppressed)).not.toMatch(/SECRET_AMF|secret-amf-holder|enemy-unseen-SENTIDOS-001/);
    hiddenField.position = {x:9,y:7};
    run.vision!.gmOverride.forcedHidden=["9,7"];
    expect(snapshot("user-b").encounter?.combat.combatants.some(c=>c.id===target.id)).toBe(true);
    expect(hiddenField.activeEffects[0]?.remainingRounds).toBe(6);
    run.combat.combatants = run.combat.combatants.filter(c=>c.id!==hiddenField.id);
    run.vision!.gmOverride.forcedHidden=[];
    run.vision!.mode = "party";
    expect(snapshot("user-a").encounter?.combat.combatants.some(c => c.id === target.id)).toBe(true);
    run.vision!.mode = "individual";
    heroB.activeEffects = [];
    target.activeEffects = [];
    run.vision!.ambientLight = "darkness";
    // Presença partilhada só no modo de grupo.
    run.vision!.mode = "party";
    expect(snapshot("user-b").encounter?.vision?.unseenPresence).toBe(true);
    run.vision!.mode = "individual";
    // Escuridão mágica ancorada no oculto não divulga a fonte/ID.
    run.vision!.stealthedUnits = { [target.id]: { hideTotal: 99 } };
    target.activeEffects = [{ id: "SECRET_LIGHT_SENSE_01", effectSpecId: "spell:darkness", appliedRound: 1, conditions: [] }];
    const stealth = snapshot("user-a");
    expect(stealth.encounter?.vision?.unseenPresence).toBe(true);
    expect(JSON.stringify(stealth)).not.toMatch(/SECRET_LIGHT_SENSE_01|enemy-unseen-SENTIDOS-001/);
    target.activeEffects = [];
    // Ocultação manual do Mestre tem precedência sobre percepção.
    run.vision!.gmOverride.forcedHidden = ["5,2"];
    expect(snapshot("user-a").encounter?.vision?.unseenPresence).toBeUndefined();
    run.vision!.gmOverride.forcedHidden = [];
    observer.conditions.push("sleeping");
    expect(snapshot("user-a").encounter?.vision?.unseenPresence).toBeUndefined();
    observer.conditions = ["blinded"];
    // Blindsight de criatura de catálogo detecta precisamente, mesmo cega, com linha de efeito.
    observer.templateId = "grimlock";
    expect(combatantVisionObserver(run.combat.map, observer).profile.blindsightFeet).toBe(40);
    const precise = snapshot("user-a");
    expect(precise.encounter?.combat.combatants.some(c => c.id === target.id)).toBe(true);
    expect(precise.encounter?.vision?.unseenPresence).toBeUndefined();
    run.combat.map.walls = Array.from({ length: run.combat.map.height }, (_, y) => `4,${y}`);
    // A criatura grande não atravessa parede: usar tamanho da criatura sensora agora médio.
    observer.size = "medium";
    expect(JSON.stringify(snapshot("user-a"))).not.toContain(target.id);
  });

  it("adjudicação de Observar é individual, revogável, não rola dados nem atravessa parede, invisibilidade ou sigilo GM", () => {
    const heroes=makeParty(5);
    const settings={...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"individual" as const};
    const draft:GmEncounterDraft={schemaVersion:1,title:"Detecção adjudicada",objective:"",publicDescription:"",
      mapPresetId:"blank:grid",mapRef:DEFAULT_BLANK_GRID_MAP_REF,aiDifficulty:"adventurer",
      partySpawns:[{x:2,y:3},{x:2,y:4}],units:[
        {unitId:"qa-spot-companion",label:"Familiar",source:{kind:"srd",templateId:"owl"},team:"party",position:{x:3,y:3},control:"manual"},
        {unitId:"qa-spot-hidden",label:"INIMIGO FURTIVO QA",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:5,y:3},control:"manual"},
      ]};
    const rev=buildPublishedRevision({encounterId:"qa-spot",revisionNumber:1,draft,creatures:{},publishedAt:"2026-12-26T00:00:00.000Z"});
    const run=startEncounterFromRevision({revisionId:"qa-spot-rev",revision:rev,heroes,seed:71,settings});
    run.vision=applyVisionCommandToState(run.vision,run.combat.map,{type:"vision_configure",enabled:true,mode:"individual",ambientLight:"bright"}).vision;
    const companion=run.combat.combatants.find(c=>c.id==="qa-spot-companion")!;
    companion.companionMeta={companionId:"qa-owl",ownerCombatantId:"hero-a",kind:"familiar",speciesId:"owl"};
    const foe=run.combat.combatants.find(c=>c.id==="qa-spot-hidden")!;
    run.vision=applyVisionCommandToState(run.vision,run.combat.map,{type:"vision_set_stealth",combatantId:foe.id,stealthed:true,hideTotal:60}).vision;
    const a=run.combat.combatants.find(c=>c.id==="hero-a")!;
    const b=run.combat.combatants.find(c=>c.id==="hero-b")!;
    const scene=buildSessionSceneState(DEFAULT_BLANK_GRID_MAP_REF,heroes,71);
    const members=heroes.map(h=>({userId:h.userId,role:"player" as const,alias:h.alias,heroId:h.heroId,heroName:h.build.name,heroLevel:h.build.level,vitals:h.vitals,online:true}));
    const events:GmEventEntry[]=[{id:"qa-secret-event",seq:1,visibility:"gm-secret",kind:"scene",summary:"DETECCAO_SECRETA_QA",createdAt:"2026-12-26T00:00:00.000Z"}];
    const snap=(viewerUserId:string,viewerRole:"player"|"gm"="player")=>projectSessionSnapshot({campaignId:"qa-camp",campaignTitle:"QA",sessionId:"qa-session",phase:"combat",revision:1,viewerRole,viewerUserId,settings,members,scene,run,publishedEncounters:[],events,nowMs:1000});
    const sees=(uid:string)=>snap(uid).encounter?.combat.combatants.some(c=>c.id===foe.id);
    const cmd={type:"vision_set_spotted" as const,combatantId:foe.id,observerId:a.id,spotted:true};
    expect(gmSessionCommandSchema.parse(cmd)).toEqual(cmd);
    expect(gmSessionCommandSchema.safeParse({...cmd,hideTotal:0}).success).toBe(false);
    expect(sees("user-a")).toBe(false); expect(sees("user-b")).toBe(false);
    const before=JSON.stringify(run.combat);
    const applied=adjudicateObservedStealth(run,cmd);
    expect(run.vision.stealthedUnits?.[foe.id]?.spottedByHeroIds).toEqual([]);
    run.vision=applied.vision;
    expect(JSON.stringify(run.combat)).toBe(before);
    expect(sees("user-a")).toBe(true); expect(sees("user-b")).toBe(false);
    expect(JSON.stringify(snap("user-b"))).not.toMatch(/qa-spot-hidden|INIMIGO FURTIVO QA|DETECCAO_SECRETA_QA/);
    expect(JSON.stringify(snap("gm","gm"))).toContain("DETECCAO_SECRETA_QA");
    run.vision.mode="party"; expect(sees("user-b")).toBe(true);
    run.vision.mode="individual";
    run.vision=adjudicateObservedStealth(run,{...cmd,spotted:false}).vision;
    expect(sees("user-a")).toBe(false);
    run.vision=adjudicateObservedStealth(run,{...cmd,observerId:companion.id}).vision;
    expect(sees("user-a")).toBe(true); expect(sees("user-b")).toBe(false);
    run.vision=adjudicateObservedStealth(run,{...cmd,observerId:companion.id,spotted:false}).vision;
    expect(sees("user-a")).toBe(false);
    expect(()=>adjudicateObservedStealth(run,{...cmd,observerId:foe.id})).toThrow("indisponível");
    expect(()=>adjudicateObservedStealth(run,{...cmd,combatantId:b.id})).toThrow("indisponível");
    foe.activeEffects=[{id:"invis",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[]}];
    expect(()=>adjudicateObservedStealth(run,cmd)).toThrow("sem visão precisa");
    foe.activeEffects=[];
    run.combat.map.walls=Array.from({length:run.combat.map.height},(_,y)=>`4,${y}`);
    run.vision.gmOverride.forcedVisible=["5,3"];
    expect(()=>adjudicateObservedStealth(run,cmd)).toThrow("sem visão precisa");
    run.combat.map.walls=[]; run.vision.gmOverride.forcedVisible=[];
    run.vision.gmOverride.forcedHidden=["5,3"];
    expect(()=>adjudicateObservedStealth(run,cmd)).toThrow("sem visão precisa");
    run.vision.gmOverride.forcedHidden=[];
    a.activeEffects=[{id:"see",effectSpecId:"spell:see-invisibility",appliedRound:1,conditions:[]}];
    foe.activeEffects=[{id:"invis",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[]}];
    run.vision=adjudicateObservedStealth(run,cmd).vision;
    expect(sees("user-a")).toBe(true); expect(sees("user-b")).toBe(false);
  });

  it("monta encontro com vilão de classe, monstro customizado, verticalidade e calcula NE advisory", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Cerco de Pedra Alta",
      objective: "Tomar o patamar dos arqueiros",
      publicDescription: "Sentinelas observam do alto do patamar.",
      privateNotes: "NOTA_PRIVADA_GM_123",
      mapPresetId: "vertical-arena",
      aiDifficulty: "heroic",
      units: [
        {
          unitId: "u-boss",
          label: "Capitão Vane",
          source: { kind: "creature", creatureId: "cr-boss" },
          team: "monsters",
          position: { x: 9, y: 2 }, // patamar 5 pés
          control: "manual",
        },
        {
          unitId: "u-guard",
          label: "Guarda 1",
          source: { kind: "creature", creatureId: "cr-guard" },
          team: "monsters",
          position: { x: 8, y: 6 },
          control: "auto",
        },
        {
          unitId: "u-reinforcement",
          label: "Emboscador Oculto",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 10, y: 8 }, // torre 10 pés
          control: "auto",
          hidden: true,
          wave: 2,
          privateNotes: "SEGREDO_REFORCO_999",
        },
      ],
    };

    expect(validateEncounterDraft(draft, creatures)).toEqual([]);

    const preset = getGmMapPreset("vertical-arena");
    const assessment = evaluateEncounterDifficulty(
      draft,
      heroes.map((h) => h.build),
      creatures,
      preset.map,
    );
    expect(assessment.visibleEnemyCount).toBe(2);
    expect(assessment.hiddenEnemyCount).toBe(1);
    expect(assessment.visibleEl).not.toBeNull();
    expect(assessment.warnings.some((w) => w.code === "verticality")).toBe(true);
    expect(assessment.warnings.some((w) => w.code === "reinforcements")).toBe(true);
  });

  it("transiciona cena de acampamento para combate preservando HeroVitals, facing, prone de quem dorme e ocultando reforços", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const scene = buildSessionSceneState("camp-night", heroes, 7701);

    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Emboscada no Acampamento",
      objective: "Sobreviver à noite",
      publicDescription: "Sombras surgem da mata.",
      privateNotes: "SEGREDO_MESTRE",
      mapPresetId: "camp-night",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-boss",
          label: "Capitão Vane",
          source: { kind: "creature", creatureId: "cr-boss" },
          team: "monsters",
          position: { x: 5, y: 0 },
          control: "manual",
        },
        {
          unitId: "u-hidden",
          label: "Lobo Secreto",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 9, y: 0 },
          control: "auto",
          hidden: true,
        },
      ],
    };

    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft,
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });

    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 4444,
      currentScene: scene,
      fromCurrentScene: true,
    });

    expect(run.combat.endPolicy).toBe("manual-gm");
    expect(run.combat.rulesVersion).toBe("checks-v3");
    // Hero A tinha 18 PV em HeroVitals -> carregado para o combate!
    const combatantA = run.combat.combatants.find((c) => c.id === "hero-a")!;
    expect(combatantA.hp).toBe(18);
    // Quem estava dormindo no acampamento começa Caído (prone)
    const sleepingHeroId = Object.values(scene.sceneState.placements).find(
      (p) => p.stance === "sleeping",
    )?.heroId;
    expect(sleepingHeroId).toBeDefined();
    const sleepingCombatant = run.combat.combatants.find((c) => c.id === sleepingHeroId)!;
    expect(hasCondition(sleepingCombatant, "prone")).toBe(true);
    // Reforço oculto NÃO entra em combat.combatants ainda
    expect(run.combat.combatants.some((c) => c.id === "u-hidden")).toBe(false);
    expect(run.hiddenUnits).toHaveLength(1);
    expect(run.unitControl["u-boss"]).toBe("manual");
  });

  it("executa Intervenção do Mestre (PV, condição, movimento e revelar reforço) e testes ad-hoc checks-v3", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Pátio",
      objective: "",
      publicDescription: "",
      mapPresetId: "vertical-arena",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-guard",
          label: "Guarda",
          source: { kind: "creature", creatureId: "cr-guard" },
          team: "monsters",
          position: { x: 8, y: 6 },
          control: "auto",
        },
        {
          unitId: "u-hidden",
          label: "Reforço Lobo",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 10, y: 6 },
          control: "auto",
          hidden: true,
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft,
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    let run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 9001,
    });

    // Ajustar PV
    const hpRes = applyGmIntervention(
      run,
      { kind: "adjust_hp", combatantId: "u-guard", delta: -10, reason: "Óleo flamejante" },
      "2026-12-23T12:05:00.000Z",
    );
    run = hpRes.run;
    expect(run.combat.combatants.find((c) => c.id === "u-guard")!.hp).toBe(16);

    // Revelar reforço oculto
    const revRes = applyGmIntervention(
      run,
      { kind: "reveal_unit", unitId: "u-hidden", reason: "Segunda onda" },
      "2026-12-23T12:06:00.000Z",
    );
    run = revRes.run;
    expect(run.hiddenUnits).toHaveLength(0);
    expect(run.combat.combatants.some((c) => c.id === "u-hidden")).toBe(true);
    expect(run.combat.initiative.some((i) => i.id === "u-hidden")).toBe(true);

    // Teste ad-hoc de resistência via checks-v3
    const saveRes = resolveAdHocCheck({
      check: {
        mode: "save",
        targetId: "hero-a",
        saveType: "ref",
        dc: 14,
        sourceLabel: "Explosão de barril",
        visibility: "public",
        failDamage: 6,
      },
      seed: 1234,
      combat: run.combat,
      heroes,
    });
    expect(saveRes.outcome.kind).toBe("save");
    expect(saveRes.outcome.saveType).toBe("ref");
    expect(saveRes.outcome.rulesVersion).toBe("checks-v3");
  });

  it("projeção do jogador bloqueia rigorosamente segredos, notas, reforços, seed, PV exato e cues de quem dorme", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const scene = buildSessionSceneState("camp-night", heroes, 7701);
    const fired = fireSceneCue(scene.sceneState, "camp-twig-snap", 10_000);
    scene.sceneState = fired.state;

    const sleepingHeroId = Object.values(scene.sceneState.placements).find(
      (p) => p.stance === "sleeping",
    )!.heroId;
    const sleepingUserId = heroes.find((h) => h.heroId === sleepingHeroId)!.userId;

    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Emboscada",
      objective: "",
      publicDescription: "Público",
      privateNotes: "TOP_SECRET_GM_NOTE",
      mapPresetId: "camp-night",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-guard",
          label: "Guarda de Pedra Alta",
          source: { kind: "creature", creatureId: "cr-guard" },
          team: "monsters",
          position: { x: 5, y: 0 },
          control: "auto",
        },
        {
          unitId: "u-secret-assassin",
          label: "ASSASSINO_OCULTO_XYZ",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 9, y: 0 },
          control: "manual",
          hidden: true,
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft,
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 887766,
      currentScene: scene,
      fromCurrentScene: true,
    });

    const events: GmEventEntry[] = [
      { id: "e1", seq: 1, visibility: "public", kind: "system", summary: "Sessão aberta", createdAt: "2026-12-23T12:00:00Z" },
      { id: "e2", seq: 2, visibility: "gm-secret", kind: "check", summary: "ROLAGEM_SECRETA_MESTRE", createdAt: "2026-12-23T12:01:00Z" },
      { id: "e3", seq: 3, visibility: "public", kind: "combat", summary: "Iniciativa rolada", createdAt: "2026-12-23T12:02:00Z" },
    ];

    const playerSnap = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Cerco de Pedra Alta",
      privateNotes: "TOP_SECRET_GM_NOTE",
      sessionId: "sess-1",
      phase: "combat",
      revision: 3,
      viewerRole: "player",
      viewerUserId: sleepingUserId,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members: heroes.map((h) => ({
        userId: h.userId,
        role: "player" as const,
        alias: h.alias,
        heroId: h.heroId,
        heroName: h.build.name,
        heroLevel: h.build.level,
        vitals: h.vitals,
        online: true,
      })),
      scene,
      runId: "run-fog-1",
      run,
      publishedEncounters: [],
      events,
      nowMs: 12_000,
    });

    const serialized = JSON.stringify(playerSnap);
    expect(serialized).not.toContain("TOP_SECRET_GM_NOTE");
    expect(serialized).not.toContain("ASSASSINO_OCULTO_XYZ");
    expect(serialized).not.toContain("u-secret-assassin");
    expect(serialized).not.toContain("ROLAGEM_SECRETA_MESTRE");
    expect(serialized).not.toContain("887766");
    // Jogador dormindo NÃO recebe o cue filtrado para vigia
    expect(playerSnap.scene.liveCue).toBeNull();
    // Eventos públicos vêm sem buraco de sequência (1, 2 em vez de 1, 3)
    expect(playerSnap.events.map((e) => e.seq)).toEqual([1, 2]);
    // Encontro expõe runId e seq monotônico no combat.log para cursor de dados 3D
    expect(playerSnap.encounter!.runId).toBe("run-fog-1");
    expect(playerSnap.encounter!.combat.log.every((ev) => typeof ev.seq === "number")).toBe(true);
    // PV real (26) do guarda NÃO vaza para o jogador
    const guardView = playerSnap.encounter!.combat.combatants.find((c) => c.id === "u-guard")!;
    expect(guardView.hp).toBe(100);
    expect(guardView.maxHp).toBe(100);
    expect(playerSnap.viewerRole).toBe("player");
    if (playerSnap.viewerRole === "player") {
      expect(playerSnap.encounter!.enemyVitality["u-guard"]?.band).toBe("unhurt");
    }
  });

  it("resolve MapRef (blank theater, blank grid, preset legado e custom) sem fallback silencioso para Arena Vertical", () => {
    // 1) Nunca faz fallback silencioso para vertical-arena em ID desconhecido
    expect(findGmMapPreset("nao-existe")).toBeNull();
    expect(() => getGmMapPreset("nao-existe")).toThrow(/desconhecido/i);
    expect(() =>
      resolveMapRef({ kind: "preset", presetId: "nao-existe" }),
    ).toThrow(MapResolutionError);

    // 2) Mapa customizado indisponível dispara erro explícito, nunca vertical-arena
    expect(() =>
      resolveMapRef({ kind: "custom", mapId: "map-123", revisionId: "rev-9" }),
    ).toThrow(/Mapa customizado indisponível/);

    // 3) Espaço livre (teatro da mente) resolve para cena, mas é bloqueado como mapa tático de combate
    const theater = resolveMapRef(DEFAULT_THEATER_MAP_REF);
    expect(theater.sceneMode).toBe("theater");
    expect(theater.map.walls).toEqual([]);
    expect(theater.scenePreset).toBeUndefined();
    expect(() =>
      resolveMapRef(DEFAULT_THEATER_MAP_REF, { requireTactical: true }),
    ).toThrow(MapResolutionError);

    // 4) Quadro tático vazio com dimensões livres
    const grid = resolveMapRef({
      kind: "blank",
      mode: "grid",
      width: 24,
      height: 18,
      title: "Masmorra Limpa",
    });
    expect(grid.sceneMode).toBe("tactical");
    expect(grid.map.width).toBe(24);
    expect(grid.map.height).toBe(18);
    expect(grid.map.walls).toEqual([]);
    expect(grid.legacyMapPresetId).toBe("blank:grid:24x18");

    // 5) Cópia independente de preset não muta o modelo global
    const cloned = clonePresetAsIndependentMap("valdoria-ch02-ambush", "Estrada Custom");
    const originalPreset = GM_MAP_PRESETS.find((p) => p.id === "valdoria-ch02-ambush")!;
    cloned.map.walls.push("0,0");
    expect(originalPreset.map.walls).not.toContain("0,0");
    expect(cloned.title).toBe("Estrada Custom");
  });

  it("permite abrir sessão em espaço livre (0 heróis), validar rascunho em quadro vazio e transicionar para combate tático", () => {
    const emptyTheaterScene = buildSessionSceneState(DEFAULT_THEATER_MAP_REF, [], 101);
    expect(emptyTheaterScene.sceneMode).toBe("theater");
    expect(emptyTheaterScene.mapPresetId).toBe("blank:theater");
    expect(emptyTheaterScene.activeAmbientLoops).toEqual([]);
    expect(emptyTheaterScene.sceneState.party).toEqual([]);

    const heroes = makeParty(4);
    const partyTheaterScene = buildSessionSceneState(DEFAULT_THEATER_MAP_REF, heroes, 202);
    expect(partyTheaterScene.sceneMode).toBe("theater");

    const parsedDraft = encounterDraftSchema.parse({
      title: "Emboscada em Quadro Vazio",
      mapRef: { kind: "blank", mode: "grid", width: 20, height: 14 },
      units: [
        {
          unitId: "u-wolf-1",
          label: "Lobo 1",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 15, y: 6 },
          control: "auto",
        },
      ],
    });
    expect(parsedDraft.mapPresetId).toBe("blank:grid:20x14");
    expect(validateEncounterDraft(parsedDraft, {}, { requireUnits: true })).toEqual([]);

    // Rascunho sem unidades pode ser salvo, mas não publicado/ensaiado
    const emptyUnitsDraft = encounterDraftSchema.parse({
      title: "Rascunho Inicial",
      mapRef: DEFAULT_BLANK_GRID_MAP_REF,
      units: [],
    });
    expect(validateEncounterDraft(emptyUnitsDraft, {})).toEqual([]);
    expect(validateEncounterDraft(emptyUnitsDraft, {}, { requireUnits: true })).toHaveLength(1);

    // Transição de cena theater para combate usa automaticamente o mapa tático do encontro
    const rev = buildPublishedRevision({
      encounterId: "enc-blank",
      revisionNumber: 1,
      draft: parsedDraft,
      creatures: {},
      publishedAt: "2026-12-23T15:00:00.000Z",
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-blank-1",
      revision: rev,
      heroes,
      seed: 5555,
      currentScene: partyTheaterScene,
      fromCurrentScene: true,
    });
    expect(run.combat.map.width).toBe(20);
    expect(run.combat.map.height).toBe(14);
    expect(run.mapRef).toEqual({
      kind: "blank",
      mode: "grid",
      width: 20,
      height: 14,
    });

    // Compatibilidade legada em scene_set_map e normalizeMapRef
    expect(normalizeMapRef({ mapPresetId: "valdoria-ch04-skeletons" })).toEqual({
      kind: "preset",
      presetId: "valdoria-ch04-skeletons",
    });
    expect(
      gmSessionCommandSchema.safeParse({
        type: "scene_set_map",
        mapRef: { kind: "blank", mode: "theater" },
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "scene_set_map",
        mapPresetId: "camp-night",
      }).success,
    ).toBe(true);
  });

  it("Cloud of War (F2): projeta inimigos no escuro apenas para quem enxerga (Anão vs Humano), bloqueia ?asHeroId de jogador e libera para GM", () => {
    const now = "2026-12-23T18:00:00.000Z";
    const humanBuild = {
      ...generateCharacter({ classId: "fighter", level: 4, seed: 101 }),
      name: "Alden",
      raceId: "human",
      bag: ["torch"],
    };
    const dwarfBuild = {
      ...generateCharacter({ classId: "fighter", level: 4, seed: 202 }),
      name: "Thorin",
      raceId: "dwarf",
    };
    const elfBuild = {
      ...generateCharacter({ classId: "ranger", level: 4, seed: 303 }),
      name: "Lyra",
      raceId: "elf",
    };

    const heroes: GmHeroMemberView[] = [
      {
        heroId: "hero-human",
        userId: "user-human",
        alias: "João",
        build: humanBuild,
        vitals: initialHeroVitals(humanBuild, now),
      },
      {
        heroId: "hero-dwarf",
        userId: "user-dwarf",
        alias: "Davi",
        build: dwarfBuild,
        vitals: initialHeroVitals(dwarfBuild, now),
      },
      {
        heroId: "hero-elf",
        userId: "user-elf",
        alias: "Elena",
        build: elfBuild,
        vitals: initialHeroVitals(elfBuild, now),
      },
    ];

    const fogSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      fogOfWarDefaultMode: "individual" as const,
    };
    const scene = buildSessionSceneState("camp-night", heroes, 7701, { settings: fogSettings });
    // Todos acordados e posicionados perto da fogueira (7,3 / 8,3 / 6,3)
    scene.sceneState.placements["hero-human"] = {
      heroId: "hero-human",
      position: { x: 7, y: 3 },
      facing: 90,
      stance: "watch",
    };
    scene.sceneState.placements["hero-dwarf"] = {
      heroId: "hero-dwarf",
      position: { x: 8, y: 3 },
      facing: 90,
      stance: "watch",
    };
    scene.sceneState.placements["hero-elf"] = {
      heroId: "hero-elf",
      position: { x: 6, y: 3 },
      facing: 90,
      stance: "watch",
    };

    // Inimigo escondido na orla leste escura (14,5): 35 pés da fogueira (breu p/ Humano, penumbra p/ Elfa, darkvision p/ Anão!)
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Sombra na Orla",
      objective: "",
      publicDescription: "",
      mapPresetId: "camp-night",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-lurker",
          label: "ESPREITADOR_LESTE_SECRETO",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 14, y: 5 },
          control: "auto",
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-fog",
      revisionNumber: 1,
      draft,
      creatures: {},
      publishedAt: now,
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-fog",
      revision: rev,
      heroes,
      seed: 12345,
      currentScene: scene,
      fromCurrentScene: true,
      settings: fogSettings,
    });

    const members = [
      {
        userId: "user-gm",
        role: "gm" as const,
        alias: "Mestre",
        heroId: null,
        heroName: null,
        heroLevel: null,
        vitals: null,
        online: true,
      },
      ...heroes.map((h) => ({
        userId: h.userId,
        role: "player" as const,
        alias: h.alias,
        heroId: h.heroId,
        heroName: h.build.name,
        heroLevel: h.build.level,
        vitals: h.vitals,
        online: true,
      })),
    ];

    // 1) Anão enxerga o inimigo em Visão no Escuro (código 2)
    const dwarfSnap = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 2,
      viewerRole: "player",
      viewerUserId: "user-dwarf",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    expect(dwarfSnap.encounter!.combat.combatants.some((c) => c.id === "u-lurker")).toBe(true);
    expect(dwarfSnap.encounter!.vision!.cells[5 * 16 + 14]).toBe(
      CELL_VISION_CODE["visible-darkvision"],
    );

    // 2) Elfa (Visão na Penumbra ×2) enxerga o inimigo na penumbra estendida da fogueira
    const elfSnap = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 2,
      viewerRole: "player",
      viewerUserId: "user-elf",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    expect(elfSnap.encounter!.combat.combatants.some((c) => c.id === "u-lurker")).toBe(true);

    // 3) Humano NÃO recebe o inimigo em lugar nenhum do JSON — mesmo tentando forjar inspectHeroId do Anão!
    const humanSnap = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 2,
      viewerRole: "player",
      viewingAsPlayer: true,
      inspectHeroId: "hero-dwarf", // tentativa de escalada por jogador deve ser ignorada!
      viewerUserId: "user-human",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    const humanJson = JSON.stringify(humanSnap);
    expect(humanJson).not.toContain("ESPREITADOR_LESTE_SECRETO");
    expect(humanJson).not.toContain("u-lurker");

    // 4) Mestre usando ?viewAs=player&asHeroId=... enxerga exatamente o que cada herói vê
    const gmAsDwarf = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 2,
      viewerRole: "gm",
      viewingAsPlayer: true,
      inspectHeroId: "hero-dwarf",
      viewerUserId: "user-gm",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    const gmAsHuman = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 2,
      viewerRole: "gm",
      viewingAsPlayer: true,
      inspectHeroId: "hero-human",
      viewerUserId: "user-gm",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    expect(gmAsDwarf.encounter!.combat.combatants.some((c) => c.id === "u-lurker")).toBe(true);
    expect(gmAsHuman.encounter!.combat.combatants.some((c) => c.id === "u-lurker")).toBe(false);

    // 5) Estímulo visual na orla leste escura (14,5) é omitido para Humano e entregue para Elfa (×2)
    const visualInDark = fireSceneCue(
      scene.sceneState,
      {
        id: "dark-bush",
        version: 1,
        labelInternal: "Arbusto no breu",
        kind: "silhouette_pass",
        visual: {
          effect: "silhouette_pass",
          from: { x: 14, y: 5 },
          to: { x: 14, y: 6 },
          durationMs: 1200,
        },
        origin: { x: 14, y: 5 },
        defaultAudience: { kind: "all" },
        eligibleSkills: ["spot"],
        baseDc: 13,
        noticeWindowMs: 25_000,
        accessibleAmbientText: "Sombra no canto",
        successNarrative: "ok",
        failureNarrative: "fail",
      },
      2000,
    );
    const sceneWithCue = { ...scene, sceneState: visualInDark.state };
    const humanCueSnap = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "scene",
      revision: 3,
      viewerRole: "player",
      viewerUserId: "user-human",
      settings: fogSettings,
      members,
      scene: sceneWithCue,
      run: null,
      publishedEncounters: [],
      events: [],
      nowMs: 3000,
    });
    const elfCueSnap = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "scene",
      revision: 3,
      viewerRole: "player",
      viewerUserId: "user-elf",
      settings: fogSettings,
      members,
      scene: sceneWithCue,
      run: null,
      publishedEncounters: [],
      events: [],
      nowMs: 3000,
    });
    expect(humanCueSnap.scene.liveCue).toBeNull();
    expect(elfCueSnap.scene.liveCue?.visual?.effect).toBe("silhouette_pass");
  });

  it("Cloud of War (F2): evita vazamento de 'buraco' no movimento e aplica bump-reveal ao esbarrar em inimigo oculto", () => {
    const now = "2026-12-23T18:10:00.000Z";
    const humanBuild = {
      ...generateCharacter({ classId: "fighter", level: 4, seed: 404 }),
      name: "Alden",
      raceId: "human",
      bag: ["torch"],
    };
    const heroes: GmHeroMemberView[] = [
      {
        heroId: "hero-h",
        userId: "user-h",
        alias: "João",
        build: humanBuild,
        vitals: initialHeroVitals(humanBuild, now),
      },
    ];
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Corredor Escuro",
      objective: "",
      publicDescription: "",
      mapPresetId: "blank:grid",
      mapRef: DEFAULT_BLANK_GRID_MAP_REF,
      aiDifficulty: "adventurer",
      partySpawns: [{ x: 2, y: 2 }],
      units: [
        {
          unitId: "u-ambusher",
          label: "Emboscador no Breu",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 4, y: 2 },
          control: "auto",
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-bump",
      revisionNumber: 1,
      draft,
      creatures: {},
      publishedAt: now,
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-bump",
      revision: rev,
      heroes,
      seed: 555,
      settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "individual" },
    });
    // Colocar em escuridão total e garantir turno do Humano
    run.vision = applyVisionCommandToState(run.vision, run.combat.map, {
      type: "vision_configure",
      enabled: true,
      mode: "individual",
      ambientLight: "darkness",
    }).vision;
    run.combat.turnIndex = run.combat.initiative.findIndex((i) => i.id === "hero-h");

    const scene = buildSessionSceneState(DEFAULT_BLANK_GRID_MAP_REF, heroes, 555);
    const snap = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 1,
      viewerRole: "player",
      viewerUserId: "user-h",
      settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "individual" },
      members: [
        {
          userId: "user-h",
          role: "player",
          alias: "João",
          heroId: "hero-h",
          heroName: "Alden",
          heroLevel: 4,
          vitals: heroes[0]!.vitals,
          online: true,
        },
      ],
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });

    // Não vaza o inimigo nem cria buraco vazio em (4,2) nas ações legais de movimento!
    expect(snap.encounter!.combat.combatants.some((c) => c.id === "u-ambusher")).toBe(false);
    expect(snap.encounter!.legalActions.some((a) => a.type === "attack")).toBe(false);
    const moveIntoAmbusher = snap.encounter!.legalActions.find(
      (a) => a.type === "move" && a.destination?.x === 4 && a.destination?.y === 2,
    );
    expect(moveIntoAmbusher).toBeDefined();

    // Ao tentar andar até (4,2), o servidor interrompe em (3,2) e registra o esbarrão!
    const bumpResult = resolveCombatActionWithFogBump({
      combat: run.combat,
      action: moveIntoAmbusher!,
      vision: run.vision,
      applyOpts: { aooMode: "auto" },
    });
    expect(bumpResult.bumped).toBe(true);
    expect(bumpResult.bumpedEnemyName).toBe("Emboscador no Breu");
    const movedHero = bumpResult.combat.combatants.find((c) => c.id === "hero-h")!;
    expect(movedHero.position).toEqual({ x: 3, y: 2 });
    expect(bumpResult.combat.log.some((e) => e.message.includes("esbarra subitamente"))).toBe(true);

    // Acender Tocha no herói abre o fog e valida schemas dos comandos de visão
    const lit = toggleHeroLightInVision(run.vision, "hero-h", "Alden", "torch", true);
    expect(lit.vision.lightSources.some((s) => s.id === "hero-light:hero-h:torch")).toBe(true);
    const synced = syncRunVisionMemory({ ...run, combat: bumpResult.combat, vision: lit.vision });
    expect(synced.vision!.exploredByKey["hero-h"]).toBeTruthy();

    expect(
      gmSessionCommandSchema.safeParse({
        type: "vision_configure",
        enabled: true,
        mode: "individual",
        ambientLight: "darkness",
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "vision_gm_brush",
        action: "reveal",
        cells: [{ x: 4, y: 2 }],
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "hero_toggle_light",
        heroId: "hero-h",
        itemId: "torch",
        active: true,
      }).success,
    ).toBe(true);
  });

  it("Cloud of War (F3): magias Luz/Visão no Escuro, furtividade (Observar vs Esconder-se) e camuflagem 3.5 em combate", () => {
    const now = "2026-12-23T18:45:00.000Z";
    const humanWizBuild = {
      ...generateCharacter({ classId: "wizard", level: 4, seed: 707 }),
      name: "Merlin",
      raceId: "human",
      skillRanks: { spot: 0 },
      bag: ["lantern-bullseye"],
    };
    const elfRangerBuild = {
      ...generateCharacter({ classId: "ranger", level: 4, seed: 808 }),
      name: "Sylva",
      raceId: "elf",
      skillRanks: { spot: 7 }, // +2 elfo +7 ranks + sabedoria -> Observar alto!
    };
    const heroes: GmHeroMemberView[] = [
      {
        heroId: "hero-wiz",
        userId: "user-wiz",
        alias: "Mago",
        build: humanWizBuild,
        vitals: initialHeroVitals(humanWizBuild, now),
      },
      {
        heroId: "hero-elf",
        userId: "user-elf",
        alias: "Elfa",
        build: elfRangerBuild,
        vitals: initialHeroVitals(elfRangerBuild, now),
      },
    ];
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Câmara Sombria",
      objective: "",
      publicDescription: "",
      mapPresetId: "blank:grid",
      mapRef: DEFAULT_BLANK_GRID_MAP_REF,
      aiDifficulty: "adventurer",
      partySpawns: [
        { x: 2, y: 5 },
        { x: 2, y: 6 },
      ],
      units: [
        {
          unitId: "u-sneak",
          label: "LADINO_FURTIVO_XYZ",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 5, y: 5 }, // 15 pés de distância
          control: "auto",
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-f3",
      revisionNumber: 1,
      draft,
      creatures: {},
      publishedAt: now,
    });
    const fogSettings = {
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      fogOfWarDefaultMode: "individual" as const,
      enforceIlluminationConcealment: true,
    };
    const run = startEncounterFromRevision({
      revisionId: "rev-f3",
      revision: rev,
      heroes,
      seed: 999,
      settings: fogSettings,
    });
    // Garantir magias light e darkvision preparadas no Mago para o teste
    const wiz = run.combat.combatants.find((c) => c.id === "hero-wiz")!;
    wiz.spells = [
      { id: "light", remaining: 1 },
      { id: "darkvision", remaining: 1 },
    ];
    wiz.preparedEntries = [
      {
        entryId: "prep:wizard:0:0:light",
        spellId: "light",
        progressionId: "wizard",
        circle: 0,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:wizard:2:0:darkvision",
        spellId: "darkvision",
        progressionId: "wizard",
        circle: 2,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
    ];
    run.combat.turnIndex = run.combat.initiative.findIndex((i) => i.id === "hero-wiz");

    // 1) Em escuridão total, Mago humano não vê o inimigo em (5,5); ao conjurar "Luz", o inimigo se revela!
    run.vision = applyVisionCommandToState(run.vision, run.combat.map, {
      type: "vision_configure",
      enabled: true,
      mode: "individual",
      ambientLight: "darkness",
      enforceConcealment: true,
    }).vision;

    const scene = buildSessionSceneState(DEFAULT_BLANK_GRID_MAP_REF, heroes, 999);
    const members = heroes.map((h) => ({
      userId: h.userId,
      role: "player" as const,
      alias: h.alias,
      heroId: h.heroId,
      heroName: h.build.name,
      heroLevel: h.build.level,
      vitals: h.vitals,
      online: true,
    }));

    const beforeLight = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 1,
      viewerRole: "player",
      viewerUserId: "user-wiz",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    expect(beforeLight.encounter!.combat.combatants.some((c) => c.id === "u-sneak")).toBe(false);

    // Mago conjura "Luz" em si mesmo -> gera ActiveEffect spell:light e ilumina 20/40 pés!
    run.combat = applyAction(run.combat, {
      type: "cast",
      actorId: "hero-wiz",
      spellId: "light",
      targetId: "hero-wiz",
    });
    const afterLight = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 2,
      viewerRole: "player",
      viewerUserId: "user-wiz",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    expect(afterLight.encounter!.combat.combatants.some((c) => c.id === "u-sneak")).toBe(true);

    // 2) Mestre marca o inimigo como Furtivo (Esconder-se 16): Mago (Observar baixo) deixa de vê-lo,
    //    mas Elfa Patrulheira (Observar alto) continua enxergando!
    run.vision = applyVisionCommandToState(run.vision, run.combat.map, {
      type: "vision_set_stealth",
      combatantId: "u-sneak",
      stealthed: true,
      hideTotal: 16,
    }).vision;

    const wizVsStealth = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 3,
      viewerRole: "player",
      viewerUserId: "user-wiz",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    const elfVsStealth = projectSessionSnapshot({
      campaignId: "c1",
      campaignTitle: "Mesa",
      sessionId: "s1",
      phase: "combat",
      revision: 3,
      viewerRole: "player",
      viewerUserId: "user-elf",
      settings: fogSettings,
      members,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: 1000,
    });
    expect(wizVsStealth.encounter!.combat.combatants.some((c) => c.id === "u-sneak")).toBe(false);
    expect(elfVsStealth.encounter!.combat.combatants.some((c) => c.id === "u-sneak")).toBe(true);

    // A luz originada de um inimigo furtivo ilumina o terreno, mas não entrega
    // seu ID/posição por meio de visibleLightSources do snapshot.
    const hiddenLightBearer = run.combat.combatants.find((c) => c.id === "u-sneak")!;
    const originalEffects = hiddenLightBearer.activeEffects;
    hiddenLightBearer.activeEffects = [
      ...(originalEffects ?? []),
      { id: "secret-light", effectSpecId: "spell:light", appliedRound: 1, conditions: [] },
    ];
    const hiddenLightSnap = projectSessionSnapshot({
      campaignId: "c1", campaignTitle: "Mesa", sessionId: "s1", phase: "combat",
      revision: 4, viewerRole: "player", viewerUserId: "user-wiz",
      settings: fogSettings, members, scene, run, publishedEncounters: [], events: [], nowMs: 1000,
    });
    expect(hiddenLightSnap.encounter!.combat.combatants.some((c) => c.id === "u-sneak")).toBe(false);
    expect(hiddenLightSnap.encounter!.vision!.visibleLightSources.some((source) => source.id.includes("secret-light"))).toBe(false);
    expect(JSON.stringify(hiddenLightSnap)).not.toContain("secret-light");
    hiddenLightBearer.activeEffects = originalEffects;

    // Visão compartilhada não dá ao Mago a perícia Observar da Elfa quando
    // ela não tem linha de visão pessoal para o alvo.
    const partyRun = structuredClone(run);
    partyRun.vision!.mode = "party";
    const partyElf = partyRun.combat.combatants.find(c => c.id === "hero-elf")!;
    partyElf.position = { x: 2, y: 9 };
    partyRun.combat.map.walls = Array.from({ length: partyRun.combat.map.width }, (_, x) => `${x},7`);
    const partySnap = projectSessionSnapshot({
      campaignId: "c1", campaignTitle: "Mesa", sessionId: "s1", phase: "combat",
      revision: 5, viewerRole: "player", viewerUserId: "user-wiz",
      settings: { ...fogSettings, fogOfWarDefaultMode: "party" as const },
      members, scene, run: partyRun, publishedEncounters: [], events: [], nowMs: 1000,
    });
    expect(partySnap.encounter!.combat.combatants.some(c => c.id === "u-sneak")).toBe(false);

    // 3) Camuflagem 3.5 em combate: mover alvo para a penumbra da magia Luz (30 pés -> x=8, y=5)
    //    dá 20% de camuflagem para o Mago humano e 0% para a Elfa (Visão na Penumbra)!
    const sneak = run.combat.combatants.find((c) => c.id === "u-sneak")!;
    sneak.position = { x: 8, y: 5 };
    const elfCombatant = run.combat.combatants.find((c) => c.id === "hero-elf")!;
    expect(combatConcealmentForAttack(run, wiz, sneak, fogSettings)).toBe(20);
    expect(combatConcealmentForAttack(run, elfCombatant, sneak, fogSettings)).toBe(0);

    // Testar rolagem d% de camuflagem no motor de ataque (forçando 100% para acerto sempre falhar na camuflagem)
    const adjCombat = structuredClone(run.combat);
    const adjWiz = adjCombat.combatants.find((c) => c.id === "hero-wiz")!;
    const adjEnemy = adjCombat.combatants.find((c) => c.id === "u-sneak")!;
    adjWiz.usedStandard = false;
    adjWiz.bab = 20; // garante acerto na CA
    adjEnemy.position = { x: 3, y: 5 };
    const beforeEnemyHp = adjEnemy.hp;
    const legalAtk = getLegalActions(adjCombat, "hero-wiz").find(
      (a) => a.type === "attack" && a.targetId === "u-sneak",
    );
    expect(legalAtk).toBeDefined();
    const concealedResult = applyAction(adjCombat, legalAtk!, {
      getConcealmentPercent: () => 100,
    });
    expect(concealedResult.combatants.find((c) => c.id === "u-sneak")!.hp).toBe(beforeEnemyHp);
    expect(
      concealedResult.log.some((e) => e.message.includes("Camuflagem") && e.type === "miss"),
    ).toBe(true);

    // Schemas F3 aceitam lantern-bullseye e vision_set_stealth
    expect(
      gmSessionCommandSchema.safeParse({
        type: "hero_toggle_light",
        heroId: "hero-wiz",
        itemId: "lantern-bullseye",
        active: true,
      }).success,
    ).toBe(true);
    expect(
      gmSessionCommandSchema.safeParse({
        type: "vision_set_stealth",
        combatantId: "u-sneak",
        stealthed: true,
        hideTotal: 18,
      }).success,
    ).toBe(true);
  });

  it("relógio opcional de AoO fica desligado por padrão, congela na pausa e retoma pelo saldo restante", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const rev = buildPublishedRevision({
      encounterId: "enc-aoo",
      revisionNumber: 1,
      draft: {
        schemaVersion: 1,
        title: "Teste AoO",
        objective: "",
        publicDescription: "",
        privateNotes: "",
        mapPresetId: "camp-night",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-guard",
            label: "Guarda",
            source: { kind: "creature", creatureId: "cr-guard" },
            team: "monsters",
            position: { x: 5, y: 2 },
            control: "manual",
          },
        ],
      },
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-aoo",
      revision: rev,
      heroes,
      seed: 4242,
    });
    run.combat.pendingAoo = {
      reactorId: "hero-a",
      moverId: "u-guard",
      from: { x: 5, y: 2 },
      reason: "saiu de quadrado ameaçado",
      remainingPath: [{ x: 6, y: 2 }],
      remainingReactorIds: [],
      interrupted: { type: "move", actorId: "u-guard", destination: { x: 6, y: 2 } },
      moveOpts: {},
    };

    const t0 = new Date("2026-12-24T12:00:00.000Z");

    // 1. Padrão: aooTimerSeconds === null -> nenhum deadline criado
    expect(DEFAULT_GM_CAMPAIGN_SETTINGS.aooTimerSeconds).toBeNull();
    const withoutTimer = syncRunAooClock(run, DEFAULT_GM_CAMPAIGN_SETTINGS, t0);
    expect(withoutTimer.clock?.aooDeadlineAt).toBeUndefined();
    expect(withoutTimer.clock?.aooRemainingMs).toBeUndefined();

    // 2. Com timer opcional de 15s: cria deadline t0 + 15s
    const withTimerSettings = { ...DEFAULT_GM_CAMPAIGN_SETTINGS, aooTimerSeconds: 15 };
    const started = syncRunAooClock(run, withTimerSettings, t0);
    expect(started.clock?.aooRemainingMs).toBe(15_000);
    expect(started.clock?.aooDeadlineAt).toBe(new Date(t0.getTime() + 15_000).toISOString());

    // 3. Pausa após 4s -> congela em 11s restantes e remove deadline
    const tPause = new Date(t0.getTime() + 4_000);
    const pausedRun = pauseRunClock(started, tPause);
    expect(pausedRun.clock?.pausedAt).toBe(tPause.toISOString());
    expect(pausedRun.clock?.aooDeadlineAt).toBeUndefined();
    expect(pausedRun.clock?.aooRemainingMs).toBe(11_000);

    // 4. Retoma 60s depois -> recalcula deadline = tResume + 11s (não expira durante a pausa!)
    const tResume = new Date(tPause.getTime() + 60_000);
    const resumedRun = resumeRunClock(pausedRun, withTimerSettings, tResume);
    expect(resumedRun.clock?.pausedAt).toBeUndefined();
    expect(resumedRun.clock?.aooRemainingMs).toBe(11_000);
    expect(resumedRun.clock?.aooDeadlineAt).toBe(new Date(tResume.getTime() + 11_000).toISOString());

    // 5. Resolvido o AoO -> limpa campos de AoO do relógio
    resumedRun.combat.pendingAoo = undefined;
    const cleared = syncRunAooClock(resumedRun, withTimerSettings, new Date(tResume.getTime() + 2_000));
    expect(cleared.clock?.aooKey).toBeUndefined();
    expect(cleared.clock?.aooDeadlineAt).toBeUndefined();
    expect(cleared.clock?.aooRemainingMs).toBeUndefined();
  });

  it("projeção da Fatia 3 respeita legendas CC opt-in, CD oculta em pedidos de teste, ACL de handouts e testes abertos", () => {
    const heroes = makeParty(5);
    const scene = buildSessionSceneState("camp-night", heroes, 5501);
    const fired = fireSceneCue(scene.sceneState, "camp-twig-snap", 20_000);
    scene.sceneState = fired.state;

    const watcher = heroes.find(
      (h) => scene.sceneState.placements[h.heroId]?.stance === "watch",
    )!;
    const sleeper = heroes.find((h) => h.heroId !== watcher.heroId)!;

    scene.sceneClues = [
      { id: "cl-1", title: "Pegadas na lama", text: "Seguem para o norte.", cell: "7,2", revealed: true },
      { id: "cl-2", title: "Segredo oculto", text: "Não revelar", cell: "9,2", revealed: false },
    ];
    scene.pendingCheckRequests = [
      {
        id: "req-1",
        mode: "save",
        saveType: "ref",
        dc: 16,
        showDcToPlayers: false,
        failDamage: 8,
        label: "Chuva de flechas",
        targetHeroIds: [watcher.heroId],
        fulfilledHeroIds: [],
        createdAt: "2026-12-24T12:00:00Z",
      },
    ];
    scene.activeHandout = {
      id: "ho-1",
      title: "Carta Lacrada",
      caption: "Somente o vigia encontrou.",
      audienceUserIds: [watcher.userId],
      presentedAt: "2026-12-24T12:00:00Z",
    };

    const members = heroes.map((h) => ({
      userId: h.userId,
      role: "player" as const,
      alias: h.alias,
      heroId: h.heroId,
      heroName: h.build.name,
      heroLevel: h.build.level,
      vitals: h.vitals,
      online: true,
    }));

    // Vigia COM CC ligado recebe legenda acessível, pista com célula, pedido sem CD/dano e handout privado
    const watcherSnap = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Cerco",
      sessionId: "sess-1",
      phase: "scene",
      revision: 4,
      viewerRole: "player",
      viewerUserId: watcher.userId,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members,
      scene,
      run: null,
      publishedEncounters: [],
      includeAmbientCaptions: true,
      events: [],
      nowMs: 21_000,
    });
    expect(watcherSnap.scene.liveCue?.accessibleAmbientText).toContain("galho");
    expect(watcherSnap.scene.sceneClues).toEqual([
      { id: "cl-1", title: "Pegadas na lama", text: "Seguem para o norte.", cell: "7,2", revealed: true },
    ]);
    expect(watcherSnap.scene.pendingCheckRequests).toHaveLength(1);
    expect(watcherSnap.scene.pendingCheckRequests![0]!.dc).toBe(0);
    expect(watcherSnap.scene.pendingCheckRequests![0]!.failDamage).toBeUndefined();
    expect(watcherSnap.scene.activeHandout?.title).toBe("Carta Lacrada");

    // Vigia SEM CC não recebe accessibleAmbientText
    const watcherNoCc = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Cerco",
      sessionId: "sess-1",
      phase: "scene",
      revision: 4,
      viewerRole: "player",
      viewerUserId: watcher.userId,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members,
      scene,
      run: null,
      publishedEncounters: [],
      includeAmbientCaptions: false,
      events: [],
      nowMs: 21_000,
    });
    expect(watcherNoCc.scene.liveCue?.accessibleAmbientText).toBeUndefined();

    // Outro jogador NÃO recebe pedido nem handout restritos ao vigia
    const sleeperSnap = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Cerco",
      sessionId: "sess-1",
      phase: "scene",
      revision: 4,
      viewerRole: "player",
      viewerUserId: sleeper.userId,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members,
      scene,
      run: null,
      publishedEncounters: [],
      includeAmbientCaptions: true,
      events: [],
      nowMs: 21_000,
    });
    expect(sleeperSnap.scene.pendingCheckRequests).toBeUndefined();
    expect(sleeperSnap.scene.activeHandout).toBeNull();

    // Teste aberto sem CD via resolveAdHocCheck
    const openSkill = resolveAdHocCheck({
      check: {
        mode: "skill",
        targetId: watcher.heroId,
        skillId: "spot",
        sourceLabel: "Observar",
        visibility: "public",
      },
      seed: 9911,
      heroes,
    });
    expect(openSkill.outcome.dc).toBeUndefined();
    expect(openSkill.summary).not.toContain("vs CD");
  });

  it("Fatia 4: persiste slots espontâneos, recursos diários de classe e consumíveis sem dupla dedução entre encontros", () => {
    const paladinBuild = {
      ...generateCharacter({ classId: "paladin", level: 4, seed: 44 }),
      id: "hero-pal",
      name: "Serina",
      bag: ["potion-cure-light-wounds", "wand-magic-missile"],
      inventoryInstances: [
        {
          instanceId: "inst-pot-1",
          itemId: "potion-cure-light-wounds",
          quantity: 1,
          charges: 1,
          identified: true,
          origin: "loot" as const,
          rulesVersion: "compendium-v1",
        },
        {
          instanceId: "inst-wand-1",
          itemId: "wand-magic-missile",
          quantity: 1,
          charges: 10,
          identified: true,
          origin: "loot" as const,
          rulesVersion: "compendium-v1",
        },
      ],
    };

    const sorcererBuild = {
      ...generateCharacter({ classId: "sorcerer", level: 3, seed: 55 }),
      id: "hero-sorc",
      name: "Vael",
    };

    const nowIso = "2026-12-24T12:00:00Z";
    const palInitVitals = initialHeroVitals(paladinBuild, nowIso);
    const rev = buildPublishedRevision({
      encounterId: "enc-f4",
      revisionNumber: 1,
      draft: {
        schemaVersion: 1,
        title: "Teste Recursos",
        objective: "",
        publicDescription: "",
        privateNotes: "",
        mapPresetId: "camp-night",
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-wolf",
            label: "Lobo",
            source: { kind: "srd", templateId: "wolf" },
            team: "monsters",
            position: { x: 8, y: 2 },
            control: "auto",
          },
        ],
      },
      creatures: {},
      publishedAt: nowIso,
    });

    const run = startEncounterFromRevision({
      revisionId: "rev-f4",
      revision: rev,
      heroes: [
        { heroId: "hero-pal", userId: "u1", alias: "J1", build: paladinBuild, vitals: palInitVitals },
        {
          heroId: "hero-sorc",
          userId: "u2",
          alias: "J2",
          build: sorcererBuild,
          vitals: initialHeroVitals(sorcererBuild, nowIso),
        },
      ],
      seed: 777,
    });

    const palC = run.combat.combatants.find((c) => c.id === "hero-pal")!;
    const sorcC = run.combat.combatants.find((c) => c.id === "hero-sorc")!;
    const initialLayOnHands = palC.layOnHands;
    const lvl1Slot = sorcC.spellSlots.find((s) => s.level === 1)!;
    const initialLvl1Max = lvl1Slot.max;

    // Simula gasto em combate: Smite, Lay on Hands, 1 slot espontâneo, 1 poção e 1 carga de varinha
    palC.smiteRemaining = 0;
    palC.layOnHands = Math.max(0, initialLayOnHands - 2);
    palC.usedItemInstances = [
      { instanceId: "inst-pot-1", itemId: "potion-cure-light-wounds", chargesSpent: 1 },
      { instanceId: "inst-wand-1", itemId: "wand-magic-missile", chargesSpent: 1 },
    ];
    palC.usedItems = ["potion-cure-light-wounds"];
    lvl1Slot.remaining = Math.max(0, lvl1Slot.remaining - 1);

    const runKey = "enc-f4:rev-f4:777";
    const step1 = reconcileCombatConsumablesOnBuild(paladinBuild, palC, palInitVitals, runKey);
    expect(step1.changed).toBe(true);
    expect(step1.build.bag).not.toContain("potion-cure-light-wounds");
    expect(step1.build.inventoryInstances?.find((i) => i.instanceId === "inst-pot-1")).toBeUndefined();
    expect(step1.build.inventoryInstances?.find((i) => i.instanceId === "inst-wand-1")?.charges).toBe(9);

    // Chamar novamente no mesmo encontro (mesmo usedItemInstances) NÃO reduz a varinha duas vezes!
    const palVitalsAfter1 = extractHeroVitals(palC, nowIso, palInitVitals);
    palVitalsAfter1.consumableSyncCursor = step1.nextCursor;
    const step2 = reconcileCombatConsumablesOnBuild(step1.build, palC, palVitalsAfter1, runKey);
    expect(step2.changed).toBe(false);
    expect(step2.build.inventoryInstances?.find((i) => i.instanceId === "inst-wand-1")?.charges).toBe(9);

    // 2ª carga da varinha no mesmo encontro decrementa 9 -> 8
    palC.usedItemInstances.push({
      instanceId: "inst-wand-1",
      itemId: "wand-magic-missile",
      chargesSpent: 1,
    });
    const step3 = reconcileCombatConsumablesOnBuild(step2.build, palC, palVitalsAfter1, runKey);
    expect(step3.changed).toBe(true);
    expect(step3.build.inventoryInstances?.find((i) => i.instanceId === "inst-wand-1")?.charges).toBe(8);

    // Encontro 2 no mesmo dia (sem descanso): recursos diários e slots espontâneos permanecem gastos
    const sorcVitalsAfter = extractHeroVitals(sorcC, nowIso);
    expect(sorcVitalsAfter.spentSpontaneousSlots?.["1"]).toBe(1);
    expect(palVitalsAfter1.dailyClassResources?.smiteRemaining).toBe(0);

    const run2 = startEncounterFromRevision({
      revisionId: "rev-f4",
      revision: rev,
      heroes: [
        { heroId: "hero-pal", userId: "u1", alias: "J1", build: step3.build, vitals: palVitalsAfter1 },
        { heroId: "hero-sorc", userId: "u2", alias: "J2", build: sorcererBuild, vitals: sorcVitalsAfter },
      ],
      seed: 888,
    });
    const pal2 = run2.combat.combatants.find((c) => c.id === "hero-pal")!;
    const sorc2 = run2.combat.combatants.find((c) => c.id === "hero-sorc")!;
    expect(pal2.smiteRemaining).toBe(0);
    expect(pal2.layOnHands).toBe(Math.max(0, initialLayOnHands - 2));
    expect(sorc2.spellSlots.find((s) => s.level === 1)!.remaining).toBe(initialLvl1Max - 1);

    // Após descanso (sem spentSpontaneousSlots/dailyClassResources), aplica-se normalmente com máximo
    const freshSorc = structuredClone(sorc2);
    freshSorc.spellSlots.find((s) => s.level === 1)!.remaining = initialLvl1Max;
    applyHeroVitalsToCombatant(freshSorc, {
      ...sorcVitalsAfter,
      spentSpontaneousSlots: undefined,
      dailyClassResources: undefined,
    });
    expect(freshSorc.spellSlots.find((s) => s.level === 1)!.remaining).toBe(initialLvl1Max);
  });
});

it("NPC de classe aliado mantém ficha/PV de PC mas tem rolagem GM somente por origem e controle explícitos",()=>{
  const build={...generateCharacter({classId:"cleric",level:5,seed:727}),name:"Curador QA",id:"global-qa",ownerId:undefined};
  const npc=buildCombatantFromUnit({unitId:"npc-cleric-qa",label:"Curador QA",source:{kind:"creature",creatureId:"qa-creature"},team:"party",position:{x:2,y:2},control:"manual"},{
    "qa-creature":{id:"qa-creature",name:"Curador QA",kind:"npc-class",teamDefault:"party",build,createdAt:"2026-12-28T00:00:00Z",updatedAt:"2026-12-28T00:00:00Z"}
  });
  const unmapped= combatantFromBuild({...build,id:"unmapped-pc"}, {x:3,y:2});
  const owned= combatantFromBuild({...build,id:"owned-pc",ownerId:"real-owner-qa"}, {x:3,y:3});
  const foe=buildCombatantFromUnit({unitId:"foe",label:"Orc QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:5,y:5},control:"auto"},{});
  expect(npc).toMatchObject({team:"party",kind:"pc",gmNpcClass:true,hp:unmapped.hp,maxHp:unmapped.maxHp,casterLevel:unmapped.casterLevel});
  expect(npc.ownerId).toBeUndefined();
  const state=startCombat({party:[npc,unmapped,owned],monsters:[foe],map:{width:10,height:10,walls:[]},seed:727,
    endPolicy:"manual-gm",interactiveRolls:{enabled:true,defaultTimeoutMs:10_000,nowMs:1000,gmUnitControl:{[npc.id]:"gm",foe:"ai"}}});
  const ir=state.interactiveRolls!;
  const req=ir.pending.find(r=>r.actorId===npc.id)!;
  const pcReq=ir.pending.find(r=>r.actorId===unmapped.id)!;
  const ownedReq=ir.pending.find(r=>r.actorId===owned.id)!;
  expect(req.authorizedController).toBe("gm");
  expect(pcReq.authorizedController).toBe("player");
  expect(ownedReq.authorizedController).toBe("player");
  expect(resolveRollControllerForCombatant(npc,{gmUnitControl:{[npc.id]:"ai"}})).toBe("ai");
  expect(resolveRollControllerForCombatant(npc,{})).toBe("player");
  expect(resolveRollControllerForCombatant(unmapped,{gmUnitControl:{[unmapped.id]:"gm"}})).toBe("player");
  expect(authorizeRollResolution({request:req,actorCombatant:npc,requesterRole:"gm",liveUnitControl:"manual"})).toEqual({ok:true,source:"manual"});
  expect(authorizeRollResolution({request:req,actorCombatant:npc,requesterRole:"gm",liveUnitControl:"auto"}).ok).toBe(false);
  expect(authorizeRollResolution({request:req,actorCombatant:npc,requesterRole:"gm"}).ok).toBe(false);
  expect(authorizeRollResolution({request:req,actorCombatant:npc,requesterRole:"player",requesterUserId:"real-owner-qa",liveUnitControl:"manual"}).ok).toBe(false);
  expect(authorizeRollResolution({request:pcReq,actorCombatant:unmapped,requesterRole:"gm",liveUnitControl:"manual"}).ok).toBe(false);
  const badMarker={...owned,gmNpcClass:true as const};
  expect(resolveRollControllerForCombatant(badMarker,{gmUnitControl:{[owned.id]:"gm"}})).toBe("player");
  expect(authorizeRollResolution({request:ownedReq,actorCombatant:badMarker,requesterRole:"gm",liveUnitControl:"manual"}).ok).toBe(false);
  const companion={...npc,companionMeta:{companionId:"comp",ownerCombatantId:owned.id,kind:"animal-companion" as const,speciesId:"wolf"}};
  expect(resolveRollControllerForCombatant(companion,{gmUnitControl:{[npc.id]:"gm"}})).toBe("player");
  expect(authorizeRollResolution({request:req,actorCombatant:companion,requesterRole:"gm",liveUnitControl:"manual"}).ok).toBe(false);
});


describe("Encontrar Armadilhas · Procurar contextual na Mesa",()=>{
  const now="2026-12-28T00:00:00Z";
  it("aplica somente intuição máxima ativa do próprio herói, sem empilhar nem estender bônus a perícia genérica",()=>{
    const heroes=makeParty(13),hero=heroes[0]!;
    const fx=(id:string,cl:number,remainingSeconds:number,sourceActorId=hero.heroId)=>({id,effectSpecId:"spell:find-traps",sourceActorId,appliedRound:1,conditions:[],durationKind:"minutes" as const,casterLevel:cl,remainingSeconds});
    hero.vitals.activeEffects=[fx("valid",13,780),fx("small",3,180),fx("not-own",20,100,"other"),fx("expired",20,0)];
    const run=(skillId:string,verified:boolean)=>resolveAdHocCheck({heroes,seed:444,trapSearchVerified:verified,check:{mode:"skill",targetId:hero.heroId,skillId,dc:27,sourceLabel:"Procurar armadilhas",visibility:"gm-secret"}}).outcome;
    const generic=run("search",false),specific=run("search",true);
    expect(specific.dice).toEqual(generic.dice);expect(specific.bonus).toBe(generic.bonus!+6);expect(specific.total).toBe(generic.total+6);
    expect(specific.modifiers).toContainEqual({label:"Encontrar Armadilhas (intuição)",value:6});
    for(const skill of ["spot","disable-device"])expect(run(skill,true)).toEqual(run(skill,false));
    hero.vitals.activeEffects.push(fx("high",25,100));expect(run("search",true).bonus).toBe(generic.bonus!+10);
    hero.vitals=advanceHeroVitalsGameTime(hero.vitals,780,now);expect(run("search",true)).toEqual(run("search",false));
  });
  it("suprime na ausência de prova espacial de antimagia; projeção de resultado nunca divulga CD/sucesso",()=>{
    const heroes=makeParty(13),hero=heroes[0]!;
    hero.vitals.activeEffects=[{id:"valid",effectSpecId:"spell:find-traps",sourceActorId:hero.heroId,appliedRound:1,conditions:[],durationKind:"minutes",casterLevel:13,remainingSeconds:780}];
    const check={mode:"skill" as const,targetId:hero.heroId,skillId:"search",dc:47,sourceLabel:"Armadilha secreta interna",visibility:"gm-secret" as const};
    const normal=resolveAdHocCheck({heroes,check,seed:444});
    const verified=resolveAdHocCheck({heroes,check,seed:444,trapSearchVerified:true});
    expect(verified.outcome.total).toBe(normal.outcome.total+6);
    const projected=publicTrapSearchCheck(verified);expect(projected.outcome.total).toBe(verified.outcome.total);
    expect(projected.outcome.status).toBe("no-check");expect(projected.outcome.dc).toBeUndefined();expect(JSON.stringify(projected)).not.toContain("Armadilha secreta interna");
    heroes[1]!.vitals.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],remainingRounds:10,antimagicFieldRadiusFeet:10}];
    expect(resolveAdHocCheck({heroes,check,seed:444,trapSearchVerified:true})).toEqual(normal);
  });
});
