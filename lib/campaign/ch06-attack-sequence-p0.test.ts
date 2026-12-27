import { describe, expect, test } from "vitest";
import { FOREST_PREDATOR_ENCOUNTER } from "./ch06";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
} from "./journey";
import { buildPilotRoster } from "./party";
import {
  configureCampaign,
  createInitialCampaignSave,
  openChapterIntro,
  parseCampaignSave,
  startChapterCombat,
  updateActiveCombat,
} from "./storage";
import type { CampaignSaveV1 } from "./types";
import { FIRST_CHAPTER_ID } from "./valdoria";
import {
  createCampaignEncounterVision,
  projectCampaignCombatForViewer,
  resolveCampaignActionWithFogBump,
  syncCampaignCombatVision,
} from "./vision";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { projectCombatForPlayer, projectEncounterRunForPlayer } from "@/lib/game/gm-campaign/projection";
import {
  applyAction,
  canStartFullAttack,
  getAttackSequenceSummary,
  getLegalActions,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { combatDistanceFeet, elevationAt } from "@/lib/rules/terrain";
import type { AttackProfile, Combatant, CombatState } from "@/lib/rules/types";
import { arenaPayload } from "@/lib/server/arena-payload";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";

const GUNTHER_SWORD: AttackProfile = {
  id: "greatsword-plus-3",
  name: "Espada larga +3",
  kind: "melee",
  damage: "2d6",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 5, // +3 arma + Foco/Foco Maior (+2) -> arma +5
  damageBonus: 10,
  twoHanded: true,
};

function makeGuntherLv15(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  const base = makeCombatant({
    id: "pc-gunther",
    name: "Gunther Valorin",
    team: "party",
    kind: "pc",
    position: { x: 3, y: 5 },
    abilities: { str: 24, dex: 14, con: 18, int: 10, wis: 12, cha: 12 }, // FOR +7
    hp: 165,
    level: 15,
    bab: 15, // +15/+10/+5
    speed: 30,
    attacks: [GUNTHER_SWORD],
    ...overrides,
  });
  return {
    ...base,
    freedomOfMovement: true,
    activeEffects: [
      ...(base.activeEffects ?? []),
      {
        id: "buff:bencao-5",
        effectSpecId: "spell:bless",
        label: "Bênção",
        appliedRound: 1,
        conditions: [],
        attackBonus: 5,
        remainingRounds: 10,
      },
      {
        id: "buff:velocidade-extra",
        effectSpecId: "spell:haste",
        label: "Velocidade (+1 extra)",
        appliedRound: 1,
        conditions: [],
        extraAttack: true,
        remainingRounds: 10,
      },
      {
        id: "buff:movimentacao-livre",
        effectSpecId: "spell:freedom-of-movement",
        label: "Movimentação Livre",
        appliedRound: 1,
        conditions: [],
        grantsFreedomOfMovement: true,
        remainingRounds: 100,
      },
    ],
  };
}

function makeSpider(
  id: string,
  name: string,
  pos: { x: number; y: number },
  hp = 260,
  size: Combatant["size"] = "medium",
): Combatant {
  return makeCombatant({
    id,
    name,
    team: "monsters",
    kind: "monster",
    size,
    position: pos,
    abilities: { str: 16, dex: 16, con: 14, int: 2, wis: 10, cha: 4 },
    hp,
    armorBonus: 10, // CA 23 com DES +3
    bab: 10,
    speed: 30,
    attacks: [
      {
        id: "bite",
        name: "Mordida",
        kind: "natural",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: size === "large" ? 10 : 5,
        attackBonus: 4,
        damageBonus: 4,
      },
    ],
  });
}

function buildCh06PredatorFixture(opts?: {
  guntherPos?: { x: number; y: number };
  targetSpiderPos?: { x: number; y: number };
  targetSpiderHp?: number;
  hiddenSpidersBeforeGunther?: boolean;
  guntherOverrides?: Partial<Parameters<typeof makeCombatant>[0]>;
}) {
  const gunther = makeGuntherLv15({
    position: opts?.guntherPos ?? { x: 3, y: 5 },
    ...opts?.guntherOverrides,
  });
  const visibleSpider4 = makeSpider(
    "valdoria-ch06-predator-enemy-4",
    "Caçadora da Teia Ancestral 4",
    opts?.targetSpiderPos ?? { x: 4, y: 6 }, // Diagonal adjacente (1,5 m) na mesma altitude 0
    opts?.targetSpiderHp ?? 260,
  );
  // Aranhas escondidas na penumbra / atrás das raízes opacas do mapa real do Cap. 6
  const hiddenSpider1 = makeSpider(
    "valdoria-ch06-predator-enemy-1",
    "A Tecelã das Raízes",
    { x: 14, y: 5 },
    320,
    "large",
  );
  const hiddenSpider2 = makeSpider(
    "valdoria-ch06-predator-enemy-2",
    "Caçadora da Teia Ancestral 2",
    { x: 16, y: 10 },
    260,
  );

  const raw = startCombat({
    seed: 2712,
    party: [gunther],
    monsters: [hiddenSpider1, hiddenSpider2, visibleSpider4],
    map: structuredClone(FOREST_PREDATOR_ENCOUNTER.map),
    rulesVersion: "tactics-v2",
  });

  // Ordem de iniciativa determinística: inimigos ocultos ANTES de Gunther (dispara deslocamento de turnIndex na projeção!)
  const initiative = opts?.hiddenSpidersBeforeGunther === false
    ? [
        { id: gunther.id, total: 24, dex: gunther.abilities.dex },
        { id: visibleSpider4.id, total: 18, dex: visibleSpider4.abilities.dex },
        { id: hiddenSpider1.id, total: 14, dex: hiddenSpider1.abilities.dex },
        { id: hiddenSpider2.id, total: 10, dex: hiddenSpider2.abilities.dex },
      ]
    : [
        { id: hiddenSpider1.id, total: 24, dex: hiddenSpider1.abilities.dex },
        { id: hiddenSpider2.id, total: 21, dex: hiddenSpider2.abilities.dex },
        { id: visibleSpider4.id, total: 18, dex: visibleSpider4.abilities.dex },
        { id: gunther.id, total: 15, dex: gunther.abilities.dex },
      ];

  const combat: CombatState = {
    ...raw,
    initiative,
    turnIndex: initiative.findIndex((entry) => entry.id === gunther.id),
  };

  const vision = createCampaignEncounterVision(FOREST_PREDATOR_ENCOUNTER, combat);
  return { combat, vision, guntherId: gunther.id, targetId: visibleSpider4.id, hiddenIds: [hiddenSpider1.id, hiddenSpider2.id] };
}

function buildCh06StorySaveAtPredator(): CampaignSaveV1 {
  const win = (s: CampaignSaveV1): CampaignSaveV1 =>
    updateActiveCombat(s, {
      ...s.activeCombat!,
      status: "party_won",
      combatants: s.activeCombat!.combatants.map((c) =>
        c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
      ),
    });

  const party = buildPilotRoster(15).slice(0, 1);
  const base = configureCampaign(createInitialCampaignSave(party), {
    version: 1,
    difficulty: "adventurer",
    startingLevel: 15,
  });
  const unlocked: CampaignSaveV1 = {
    ...base,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5],
  };

  const arrival = openChapterIntro(unlocked, CH6);
  const approach = advanceJourneyScene(arrival);
  const scouts = chooseJourneyOption(approach, "flank-roots");
  const afterScouts = advanceJourneyEncounter(win(startChapterCombat(scouts)));
  const rescue = chooseJourneyOption(afterScouts, "rescue-healer");
  const healer = advanceJourneyEncounter(win(startChapterCombat(rescue)));
  const nestClue = advanceJourneyScene(healer);
  const predatorChoice = chooseJourneyOption(nestClue, "approach-high-roots");
  return startChapterCombat(predatorChoice);
}

describe("P0 Cap. 6 A Tecelã das Raízes — ataque único / sequência de ataque e alvo adjacente sob Fog", () => {
  test("Reproduz bug P0 exato: inimigo oculto antes de Gunther na iniciativa NÃO pode derrubar attackSequence após 1º golpe normal (1→4 golpes)", () => {
    let { combat, vision } = buildCh06PredatorFixture({ hiddenSpidersBeforeGunther: true });
    const guntherId = "pc-gunther";
    const targetId = "valdoria-ch06-predator-enemy-4";

    // Confirma geometria diagonal adjacente e Fog ativo do Cap. 6 ocultando aranha distante antes de Gunther
    const initialProj = projectCampaignCombatForViewer({ combat, vision });
    expect(initialProj.hiddenEnemyIds).toContain("valdoria-ch06-predator-enemy-2");
    expect(initialProj.hiddenEnemyIds).not.toContain(targetId);
    expect(combat.turnIndex).toBe(3); // [tecela, hidden2, spider4, gunther]
    expect(initialProj.combat.turnIndex).toBeLessThan(combat.turnIndex); // deslocado pelo Fog!

    // 1º ataque normal na Caçadora da Teia Ancestral 4 (diagonal adjacente, 1,5 m)
    const step1 = resolveCampaignActionWithFogBump({
      combat,
      vision,
      action: {
        type: "attack",
        actorId: guntherId,
        targetId,
        attackId: GUNTHER_SWORD.id,
        sequenceCursor: 0,
      },
      applyOpts: { aooMode: "prompt" },
    });
    combat = step1.combat;
    vision = syncCampaignCombatVision(vision, combat) ?? vision;

    // Estado real (não projetado) abriu sequência 1/4 com 3 golpes extras (+32, +27, +22)
    const rawGunther1 = combat.combatants.find((c) => c.id === guntherId)!;
    expect(rawGunther1.usedStandard).toBe(true);
    expect(rawGunther1.usedMove).toBe(false);
    expect(rawGunther1.attackSequence?.cursor).toBe(1);
    expect(rawGunther1.attackSequence?.slots).toHaveLength(4);

    // Projeção do Modo História (o que o ArenaClient recebe): DEVE manter sequência 1/4 e alvo legal!
    const projAfter1 = projectCampaignCombatForViewer({ combat, vision });
    const projGunther1 = projAfter1.combat.combatants.find((c) => c.id === guntherId)!;
    expect(projGunther1.attackSequence?.turnIndex).toBe(projAfter1.combat.turnIndex);

    const summary1 = getAttackSequenceSummary(projAfter1.combat, projGunther1);
    expect(summary1).not.toBeNull();
    expect(summary1?.active).toBe(true);
    expect(summary1?.completedCount).toBe(1);
    expect(summary1?.totalCount).toBe(4);
    expect(summary1?.remainingCount).toBe(3);
    expect(summary1?.committed).toBe(false);
    expect(summary1?.canSwitchToMove).toBe(true);
    expect(summary1?.remainingSlots.map((s) => s.totalBonus)).toEqual([32, 27, 22]);

    const legalAfter1 = getLegalActions(projAfter1.combat, guntherId);
    expect(legalAfter1.some((a) => a.type === "attack" && a.targetId === targetId)).toBe(true);
    expect(legalAfter1.some((a) => a.type === "full-attack" && a.targetId === targetId)).toBe(true);
    expect(legalAfter1.some((a) => a.type === "move")).toBe(true);
    expect(legalAfter1.some((a) => a.type === "five-foot-step")).toBe(true);
    // Nunca vaza inimigos ocultos como alvos
    expect(legalAfter1.some((a) => a.targetId === "valdoria-ch06-predator-enemy-2")).toBe(false);

    // Golpes 2, 3 e 4 na sequência manual (1 → 2 → 3 → 4)
    for (let cursor = 1; cursor <= 3; cursor++) {
      combat = resolveCampaignActionWithFogBump({
        combat,
        vision,
        action: {
          type: "attack",
          actorId: guntherId,
          targetId,
          attackId: GUNTHER_SWORD.id,
          sequenceCursor: cursor,
        },
        applyOpts: { aooMode: "prompt" },
      }).combat;
      vision = syncCampaignCombatVision(vision, combat) ?? vision;

      const proj = projectCampaignCombatForViewer({ combat, vision });
      const projG = proj.combat.combatants.find((c) => c.id === guntherId)!;
      const summary = getAttackSequenceSummary(proj.combat, projG);
      if (cursor < 3) {
        expect(summary?.active).toBe(true);
        expect(summary?.committed).toBe(true);
        expect(summary?.completedCount).toBe(cursor + 1);
        expect(summary?.totalCount).toBe(4);
        // Após 2º golpe, Mover está bloqueado (rodada completa comprometida), mas Passo 1,5 m continua legal
        const legal = getLegalActions(proj.combat, guntherId);
        expect(legal.some((a) => a.type === "move")).toBe(false);
        expect(legal.some((a) => a.type === "five-foot-step")).toBe(true);
        expect(legal.some((a) => a.type === "attack" && a.targetId === targetId)).toBe(true);
      } else {
        // Após 4º golpe, sequência encerrada e rodada completa gasta
        expect(summary).toBeNull();
        expect(projG.usedFullRound).toBe(true);
        const legal = getLegalActions(proj.combat, guntherId);
        expect(legal.some((a) => a.type === "attack" || a.type === "full-attack")).toBe(false);
      }
    }

    const attacksLogged = combat.log.filter(
      (ev) => (ev.type === "hit" || ev.type === "miss") && ev.actorId === guntherId && ev.targetId === targetId,
    );
    expect(attacksLogged).toHaveLength(4);
  });

  test("Ataque Total (lote completo) executa todos os 4 golpes e pausa com golpes restantes quando alvo cai cedo sob Fog", () => {
    const { combat, vision, guntherId, targetId } = buildCh06PredatorFixture({
      hiddenSpidersBeforeGunther: true,
      targetSpiderHp: 500,
    });
    const afterFull = resolveCampaignActionWithFogBump({
      combat,
      vision,
      action: {
        type: "full-attack",
        actorId: guntherId,
        targetId,
        attackId: GUNTHER_SWORD.id,
        sequenceCursor: 0,
      },
      applyOpts: { aooMode: "prompt" },
    }).combat;

    const fullAttacks = afterFull.log.filter(
      (ev) => (ev.type === "hit" || ev.type === "miss") && ev.actorId === guntherId && ev.targetId === targetId,
    );
    expect(fullAttacks).toHaveLength(4);
    expect(afterFull.combatants.find((c) => c.id === guntherId)!.usedFullRound).toBe(true);

    // Quando o alvo cai no 1º golpe de um Ataque Total, pausa e mantém 3 golpes restantes mesmo após projeção Fog
    const weakFixture = buildCh06PredatorFixture({
      hiddenSpidersBeforeGunther: true,
      targetSpiderHp: 1,
    });
    const afterKill = resolveCampaignActionWithFogBump({
      combat: weakFixture.combat,
      vision: weakFixture.vision,
      action: {
        type: "full-attack",
        actorId: guntherId,
        targetId,
        attackId: GUNTHER_SWORD.id,
        sequenceCursor: 0,
      },
      applyOpts: { aooMode: "prompt" },
    }).combat;

    const projAfterKill = projectCampaignCombatForViewer({
      combat: afterKill,
      vision: weakFixture.vision,
    });
    const projG = projAfterKill.combat.combatants.find((c) => c.id === guntherId)!;
    const summary = getAttackSequenceSummary(projAfterKill.combat, projG);
    expect(summary?.active).toBe(true);
    expect(summary?.pausedAfterTargetDown).toBe(true);
    expect(summary?.remainingCount).toBeGreaterThanOrEqual(1);
  });

  test("F5 / persistência e normalização Story preservam attackSequence após 1º golpe e após 2º golpe", () => {
    let save = buildCh06StorySaveAtPredator();
    expect(save.phase).toBe("combat");
    expect(save.activeCombat).toBeTruthy();
    expect(save.activeCombatVision?.enabled).toBe(true);

    // Injeta Gunther nv15 + Caçadora adjacente + inimigos ocultos no combate real do Cap. 6
    const fixture = buildCh06PredatorFixture({ hiddenSpidersBeforeGunther: true });
    const baseCombat: CombatState = {
      ...fixture.combat,
      seed: save.activeCombat!.seed,
    };
    save = updateActiveCombat(save, baseCombat);

    // 1º golpe normal + commit + F5 (JSON.stringify -> parseCampaignSave)
    const after1 = resolveCampaignActionWithFogBump({
      combat: save.activeCombat!,
      vision: save.activeCombatVision,
      action: {
        type: "attack",
        actorId: fixture.guntherId,
        targetId: fixture.targetId,
        attackId: GUNTHER_SWORD.id,
        sequenceCursor: 0,
      },
      applyOpts: { aooMode: "prompt" },
    }).combat;
    save = updateActiveCombat(save, after1);

    const reloaded1 = parseCampaignSave(JSON.stringify(save)).save;
    expect(reloaded1.activeCombat?.combatants.find((c) => c.id === fixture.guntherId)?.attackSequence?.cursor).toBe(1);

    const projReloaded1 = projectCampaignCombatForViewer({
      combat: reloaded1.activeCombat!,
      vision: reloaded1.activeCombatVision,
    });
    const gReloaded1 = projReloaded1.combat.combatants.find((c) => c.id === fixture.guntherId)!;
    expect(getAttackSequenceSummary(projReloaded1.combat, gReloaded1)?.completedCount).toBe(1);
    expect(
      getLegalActions(projReloaded1.combat, fixture.guntherId).some(
        (a) => a.type === "attack" && a.targetId === fixture.targetId,
      ),
    ).toBe(true);

    // 2º golpe após F5 + novo F5
    const after2 = resolveCampaignActionWithFogBump({
      combat: reloaded1.activeCombat!,
      vision: reloaded1.activeCombatVision,
      action: {
        type: "attack",
        actorId: fixture.guntherId,
        targetId: fixture.targetId,
        attackId: GUNTHER_SWORD.id,
        sequenceCursor: 1,
      },
      applyOpts: { aooMode: "prompt" },
    }).combat;
    const reloaded2 = parseCampaignSave(JSON.stringify(updateActiveCombat(reloaded1, after2))).save;
    const projReloaded2 = projectCampaignCombatForViewer({
      combat: reloaded2.activeCombat!,
      vision: reloaded2.activeCombatVision,
    });
    const gReloaded2 = projReloaded2.combat.combatants.find((c) => c.id === fixture.guntherId)!;
    const summary2 = getAttackSequenceSummary(projReloaded2.combat, gReloaded2);
    expect(summary2?.active).toBe(true);
    expect(summary2?.committed).toBe(true);
    expect(summary2?.completedCount).toBe(2);
    expect(summary2?.remainingCount).toBe(2);
  });

  test("Geometria real Cap. 6: diagonal plana (1,5 m), ortogonal ao terraço +1,5 m (1,5 m) e diagonal 3D +1,5 m (3 m fora de alcance)", () => {
    // 1) Diagonal no mesmo plano (elevação 0 -> 0): (5,2) -> (4,1) = 5 pés (1,5 m) -> alcançável
    const flatDiag = buildCh06PredatorFixture({
      guntherPos: { x: 5, y: 2 },
      targetSpiderPos: { x: 4, y: 1 },
    });
    expect(elevationAt(flatDiag.combat.map, { x: 5, y: 2 })).toBe(0);
    expect(elevationAt(flatDiag.combat.map, { x: 4, y: 1 })).toBe(0);
    expect(
      combatDistanceFeet(
        flatDiag.combat,
        flatDiag.combat.combatants.find((c) => c.id === flatDiag.guntherId)!,
        flatDiag.combat.combatants.find((c) => c.id === flatDiag.targetId)!,
      ),
    ).toBe(5);
    expect(
      getLegalActions(flatDiag.combat, flatDiag.guntherId).some(
        (a) => a.type === "attack" && a.targetId === flatDiag.targetId,
      ),
    ).toBe(true);

    // 2) Ortogonal rampa (5,2 elev 0) -> terraço norte (6,2 elev 5): distância 3D = 5 pés (1,5 m) -> alcançável
    const orthoLedge = buildCh06PredatorFixture({
      guntherPos: { x: 5, y: 2 },
      targetSpiderPos: { x: 6, y: 2 },
    });
    expect(elevationAt(orthoLedge.combat.map, { x: 5, y: 2 })).toBe(0);
    expect(elevationAt(orthoLedge.combat.map, { x: 6, y: 2 })).toBe(5);
    expect(
      combatDistanceFeet(
        orthoLedge.combat,
        orthoLedge.combat.combatants.find((c) => c.id === orthoLedge.guntherId)!,
        orthoLedge.combat.combatants.find((c) => c.id === orthoLedge.targetId)!,
      ),
    ).toBe(5);
    expect(
      getLegalActions(orthoLedge.combat, orthoLedge.guntherId).some(
        (a) => a.type === "attack" && a.targetId === orthoLedge.targetId,
      ),
    ).toBe(true);

    // 3) Diagonal 3D rampa (5,2 elev 0) -> terraço (6,1 elev 5): dx=1, dy=1, dz=1 => 10 pés (3 m) -> fora do alcance 1,5 m
    const diag3dLedge = buildCh06PredatorFixture({
      guntherPos: { x: 5, y: 2 },
      targetSpiderPos: { x: 6, y: 1 },
    });
    expect(elevationAt(diag3dLedge.combat.map, { x: 6, y: 1 })).toBe(5);
    expect(
      combatDistanceFeet(
        diag3dLedge.combat,
        diag3dLedge.combat.combatants.find((c) => c.id === diag3dLedge.guntherId)!,
        diag3dLedge.combat.combatants.find((c) => c.id === diag3dLedge.targetId)!,
      ),
    ).toBe(10);
    expect(
      getLegalActions(diag3dLedge.combat, diag3dLedge.guntherId).some(
        (a) => a.type === "attack" && a.targetId === diag3dLedge.targetId,
      ),
    ).toBe(false);

    // 4) Mesmo terraço elevado (6,2 elev 5) -> diagonal (7,1 elev 5): distância 5 pés (1,5 m) -> alcançável
    const sameLedgeDiag = buildCh06PredatorFixture({
      guntherPos: { x: 6, y: 2 },
      targetSpiderPos: { x: 7, y: 1 },
    });
    expect(
      combatDistanceFeet(
        sameLedgeDiag.combat,
        sameLedgeDiag.combat.combatants.find((c) => c.id === sameLedgeDiag.guntherId)!,
        sameLedgeDiag.combat.combatants.find((c) => c.id === sameLedgeDiag.targetId)!,
      ),
    ).toBe(5);
    expect(
      getLegalActions(sameLedgeDiag.combat, sameLedgeDiag.guntherId).some(
        (a) => a.type === "attack" && a.targetId === sameLedgeDiag.targetId,
      ),
    ).toBe(true);
  });

  test("Passo 1,5 m antes/depois preserva ataque total; movimento normal antes/depois consome ação corretamente", () => {
    // A) Passo 1,5 m ANTES do 1º golpe -> ainda abre sequência de 4 ataques
    const preStep = buildCh06PredatorFixture({
      guntherPos: { x: 2, y: 5 },
      targetSpiderPos: { x: 4, y: 6 },
    });
    const stepAction = getLegalActions(preStep.combat, preStep.guntherId).find(
      (a) => a.type === "five-foot-step" && a.destination?.x === 3 && a.destination?.y === 5,
    );
    expect(stepAction).toBeTruthy();
    let st = applyAction(preStep.combat, stepAction!);
    expect(canStartFullAttack(st.combatants.find((c) => c.id === preStep.guntherId)!).allowed).toBe(true);
    st = applyAction(st, {
      type: "attack",
      actorId: preStep.guntherId,
      targetId: preStep.targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });
    const projPreStep = projectCampaignCombatForViewer({ combat: st, vision: preStep.vision });
    expect(
      getAttackSequenceSummary(
        projPreStep.combat,
        projPreStep.combat.combatants.find((c) => c.id === preStep.guntherId)!,
      )?.remainingCount,
    ).toBe(3);

    // B) Passo 1,5 m DEPOIS do 1º golpe -> preserva sequência (cursor 1)
    const postStep = buildCh06PredatorFixture();
    let st2 = applyAction(postStep.combat, {
      type: "attack",
      actorId: postStep.guntherId,
      targetId: postStep.targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });
    const afterStep = getLegalActions(st2, postStep.guntherId).find(
      (a) => a.type === "five-foot-step" && a.destination?.x === 3 && a.destination?.y === 6,
    );
    expect(afterStep).toBeTruthy();
    st2 = applyAction(st2, afterStep!);
    const projPostStep = projectCampaignCombatForViewer({ combat: st2, vision: postStep.vision });
    const summaryPostStep = getAttackSequenceSummary(
      projPostStep.combat,
      projPostStep.combat.combatants.find((c) => c.id === postStep.guntherId)!,
    );
    expect(summaryPostStep?.active).toBe(true);
    expect(summaryPostStep?.completedCount).toBe(1);
    expect(summaryPostStep?.remainingCount).toBe(3);

    // C) Movimento normal ANTES de atacar -> bloqueia ataque total (ação padrão única após mover)
    const movedBefore = buildCh06PredatorFixture({
      guntherPos: { x: 2, y: 5 },
      targetSpiderPos: { x: 4, y: 6 },
    });
    const walkAction = getLegalActions(movedBefore.combat, movedBefore.guntherId).find(
      (a) => a.type === "move" && a.destination?.x === 3 && a.destination?.y === 5,
    );
    expect(walkAction).toBeTruthy();
    let st3 = applyAction(movedBefore.combat, walkAction!);
    expect(canStartFullAttack(st3.combatants.find((c) => c.id === movedBefore.guntherId)!).allowed).toBe(false);
    st3 = applyAction(st3, {
      type: "attack",
      actorId: movedBefore.guntherId,
      targetId: movedBefore.targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });
    const g3 = st3.combatants.find((c) => c.id === movedBefore.guntherId)!;
    expect(g3.usedStandard).toBe(true);
    expect(g3.attackSequence).toBeUndefined();
    expect(getLegalActions(st3, movedBefore.guntherId).some((a) => a.type === "attack")).toBe(false);

    // D) Movimento normal DEPOIS do 1º golpe (não comprometido) -> encerra golpes extras (regra 3.5)
    const movedAfter = buildCh06PredatorFixture();
    let st4 = applyAction(movedAfter.combat, {
      type: "attack",
      actorId: movedAfter.guntherId,
      targetId: movedAfter.targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });
    const moveAway = getLegalActions(st4, movedAfter.guntherId).find((a) => a.type === "move");
    expect(moveAway).toBeTruthy();
    st4 = applyAction(st4, moveAway!);
    const g4 = st4.combatants.find((c) => c.id === movedAfter.guntherId)!;
    expect(g4.attackSequence).toBeUndefined();
    expect(g4.usedStandard).toBe(true);
  });

  test("Buffs + Movimentação Livre em teia do Cap. 6 + crescimento de alcance (Força dos Justos) mantêm sequência", () => {
    // Gunther sobre teia do Cap. 6 (6,7) com Movimentação Livre + Lentidão neutralizada por Movimentação Livre
    const webFixture = buildCh06PredatorFixture({
      guntherPos: { x: 6, y: 7 }, // dentro de ch06-predator-web-west
      targetSpiderPos: { x: 7, y: 8 }, // diagonal adjacente 1,5 m
    });
    const gWeb = webFixture.combat.combatants.find((c) => c.id === webFixture.guntherId)!;
    gWeb.activeEffects = [
      ...(gWeb.activeEffects ?? []),
      {
        id: "debuff:slow",
        effectSpecId: "spell:slow",
        label: "Lentidão",
        appliedRound: 1,
        conditions: [],
        slowed: true,
        remainingRounds: 3,
      },
    ];
    expect(canStartFullAttack(gWeb).allowed).toBe(true);
    const afterWeb1 = applyAction(webFixture.combat, {
      type: "attack",
      actorId: webFixture.guntherId,
      targetId: webFixture.targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });
    const projWeb = projectCampaignCombatForViewer({ combat: afterWeb1, vision: webFixture.vision });
    const summaryWeb = getAttackSequenceSummary(
      projWeb.combat,
      projWeb.combat.combatants.find((c) => c.id === webFixture.guntherId)!,
    );
    expect(summaryWeb?.active).toBe(true);
    expect(summaryWeb?.totalCount).toBe(4);

    // Crescimento mágico (Força dos Justos): attack.reachFeet=5 mas alcance efetivo=10 pés (3 m)
    const grownFixture = buildCh06PredatorFixture({
      guntherPos: { x: 3, y: 5 },
      targetSpiderPos: { x: 5, y: 5 }, // 10 pés (3 m)
    });
    const gGrown = grownFixture.combat.combatants.find((c) => c.id === grownFixture.guntherId)!;
    gGrown.size = "large";
    gGrown.reachFeet = 10;
    gGrown.activeEffects = [
      ...(gGrown.activeEffects ?? []),
      {
        id: "spell:righteous-might",
        effectSpecId: "spell:righteous-might",
        label: "Força dos Justos",
        appliedRound: 1,
        conditions: [],
        remainingRounds: 10,
        sizeGrowthSnapshot: {
          previousSize: "medium",
          newSize: "large",
          previousReachFeet: 5,
          newReachFeet: 10,
          previousPosition: { x: 3, y: 5 },
          constrainedSpace: false,
        },
      },
    ];
    // 1º ataque a 3 m é legal e 2º ataque na sequência TAMBÉM deve ser legal a 3 m!
    expect(
      getLegalActions(grownFixture.combat, grownFixture.guntherId).some(
        (a) => a.type === "attack" && a.targetId === grownFixture.targetId,
      ),
    ).toBe(true);
    const afterGrown1 = applyAction(grownFixture.combat, {
      type: "attack",
      actorId: grownFixture.guntherId,
      targetId: grownFixture.targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });
    expect(
      getLegalActions(afterGrown1, grownFixture.guntherId).some(
        (a) => a.type === "attack" && a.targetId === grownFixture.targetId,
      ),
    ).toBe(true);
  });

  test("Projeções GM Mesa (projectCombatForPlayer / legalActions) e Arena (PvE / PvP) remapeiam attackSequence.turnIndex com ocultos na iniciativa", () => {
    const { combat, vision, guntherId, targetId } = buildCh06PredatorFixture({ hiddenSpidersBeforeGunther: true });
    const after1 = applyAction(combat, {
      type: "attack",
      actorId: guntherId,
      targetId,
      attackId: GUNTHER_SWORD.id,
      sequenceCursor: 0,
    });

    const hiddenSet = new Set(["valdoria-ch06-predator-enemy-1", "valdoria-ch06-predator-enemy-2"]);

    // 1) GM Mesa — projectCombatForPlayer
    const gmProj = projectCombatForPlayer(
      after1,
      DEFAULT_GM_CAMPAIGN_SETTINGS,
      hiddenSet,
      [guntherId],
    );
    const gmGunther = gmProj.combat.combatants.find((c) => c.id === guntherId)!;
    expect(gmGunther.attackSequence?.turnIndex).toBe(gmProj.combat.turnIndex);
    expect(getAttackSequenceSummary(gmProj.combat, gmGunther)?.active).toBe(true);
    expect(
      getLegalActions(gmProj.combat, guntherId).some(
        (a) => a.type === "attack" && a.targetId === targetId,
      ),
    ).toBe(true);

    // 2) GM Mesa — projectEncounterRunForPlayer (usa stripHiddenCombatantsForLegalActions!)
    const gmCombat = structuredClone(after1);
    gmCombat.combatants.find((c) => c.id === guntherId)!.ownerId = "user-gunther";
    const gmSnap = projectEncounterRunForPlayer({
      runId: "run-ch06-p0",
      run: {
        schemaVersion: 1,
        encounterId: "enc-1",
        revisionId: "rev-1",
        revisionNumber: 1,
        title: "A Tecelã das Raízes",
        mapPresetId: "valdoria-ch06-predator",
        combat: gmCombat,
        creatureSnapshots: {},
        unitControl: { [guntherId]: "manual" },
        hiddenUnits: [],
        ...(vision ? { vision } : {}),
      },
      viewerUserId: "user-gunther",
      viewerHeroIds: [guntherId],
      partyBuilds: [],
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      paused: false,
      yourHeroId: guntherId,
    });
    expect(gmSnap.hiddenIds.has("valdoria-ch06-predator-enemy-2")).toBe(true);
    expect(gmSnap.encounter.legalActions.some((a) => a.type === "attack" && a.targetId === targetId)).toBe(true);
    expect(gmSnap.encounter.legalActions.some((a) => a.type === "full-attack" && a.targetId === targetId)).toBe(true);

    // 3) Arena PvE — arenaPayload com inimigo invisível antes de Gunther na iniciativa
    const pveCombat = structuredClone(after1);
    pveCombat.combatants.find((c) => c.id === guntherId)!.ownerId = "user-gunther";
    for (const hid of hiddenSet) {
      const u = pveCombat.combatants.find((c) => c.id === hid)!;
      u.activeEffects = [
        ...(u.activeEffects ?? []),
        {
          id: `eff:inv:${hid}`,
          effectSpecId: "spell:invisibility",
          label: "Invisibilidade",
          appliedRound: 1,
          conditions: [],
          remainingRounds: 10,
        },
      ];
    }
    const pvePayload = arenaPayload(
      {
        id: "arena-pve-p0",
        title: "PvE Fog",
        mode: "multiplayer",
        lobbyId: "lob-pve",
        seed: 2712,
        stage: 1,
        settledStage: 0,
        builds: [],
        combat: pveCombat,
        version: 2,
        reward: null,
        damageHistory: {},
        trades: [],
        log: [],
        updatedAt: new Date("2026-12-27T12:00:00.000Z"),
      },
      "user-gunther",
    );
    expect(pvePayload.combat.turnIndex).toBeLessThan(pveCombat.turnIndex);
    const pveGunther = pvePayload.combat.combatants.find((c) => c.id === guntherId)!;
    expect(pveGunther.attackSequence?.turnIndex).toBe(pvePayload.combat.turnIndex);
    expect(getAttackSequenceSummary(pvePayload.combat, pveGunther)?.active).toBe(true);
    expect(
      getLegalActions(pvePayload.combat, guntherId).some(
        (a) => a.type === "attack" && a.targetId === targetId,
      ),
    ).toBe(true);

    // 4) Arena PvP — arenaPayload com inimigo invisível antes de Gunther na iniciativa
    const pvpPayload = arenaPayload(
      {
        id: "arena-pvp-p0",
        title: "PvP Fog",
        mode: "pvp",
        lobbyId: "lob-pvp",
        seed: 2712,
        stage: 1,
        settledStage: 0,
        builds: [],
        combat: pveCombat,
        version: 2,
        reward: null,
        damageHistory: {},
        trades: [],
        log: [],
        updatedAt: new Date("2026-12-27T12:00:00.000Z"),
      },
      "user-gunther",
    );
    expect(pvpPayload.combat.turnIndex).toBeLessThan(pveCombat.turnIndex);
    const pvpGunther = pvpPayload.combat.combatants.find((c) => c.id === guntherId)!;
    expect(pvpGunther.attackSequence?.turnIndex).toBe(pvpPayload.combat.turnIndex);
    expect(getAttackSequenceSummary(pvpPayload.combat, pvpGunther)?.active).toBe(true);
    expect(
      getLegalActions(pvpPayload.combat, guntherId).some(
        (a) => a.type === "attack" && a.targetId === targetId,
      ),
    ).toBe(true);
  });
});
