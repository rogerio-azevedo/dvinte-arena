import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  buildPublishedRevision,
  initialHeroVitals,
  startEncounterFromRevision,
} from "@/lib/game/gm-campaign/engine";
import {
  DEFAULT_CONSERVATIVE_ACTION_KINDS,
  DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
  DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  isActionPermittedByLease,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
} from "@/lib/game/gm-campaign/pc-control";
import type { GmEncounterDraft, GmHeroMemberView } from "@/lib/game/gm-campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";
import { addCondition } from "@/lib/rules/conditions";
import {
  chooseAiAooReaction,
  chooseMonsterAction,
  playAiUnitTurn,
  stepAiAction,
} from "./tactics";

function makeWizardAndFighterCombat() {
  const nowIso = "2026-12-24T12:00:00.000Z";
  const wizardBase = generateCharacter({ classId: "wizard", level: 5, seed: 303 });
  const wizardBuild = {
    ...wizardBase,
    id: "pc-wizard",
    name: "Mago Ausente",
    ownerId: "u-wiz",
    bag: ["potion-cure-light-wounds"],
  };
  const fighterBase = generateCharacter({ classId: "fighter", level: 6, seed: 101 });
  const fighterBuild = {
    ...fighterBase,
    id: "pc-fighter",
    name: "Kael Ausente",
    ownerId: "u-kael",
  };
  const heroes: GmHeroMemberView[] = [
    {
      heroId: "pc-wizard",
      userId: "u-wiz",
      alias: "WizPlayer",
      build: wizardBuild,
      vitals: initialHeroVitals(wizardBuild, nowIso),
    },
    {
      heroId: "pc-fighter",
      userId: "u-kael",
      alias: "André",
      build: fighterBuild,
      vitals: initialHeroVitals(fighterBuild, nowIso),
    },
  ];
  const draft: GmEncounterDraft = {
    schemaVersion: 1,
    title: "Teste IA Conservadora",
    objective: "Validar filtros",
    publicDescription: "",
    mapPresetId: "blank:grid:12x10",
    mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
    aiDifficulty: "adventurer",
    units: [
      {
        unitId: "orc-1",
        label: "Orc 1",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 2, y: 2 },
        control: "auto",
      },
    ],
    partySpawns: [
      { x: 1, y: 2 }, // wizard adjacente
      { x: 2, y: 3 }, // fighter adjacente
    ],
  };
  const rev = buildPublishedRevision({
    encounterId: "enc-ai",
    revisionNumber: 1,
    draft,
    creatures: {},
    publishedAt: nowIso,
  });
  const run = startEncounterFromRevision({
    revisionId: "rev-ai",
    revision: rev,
    heroes,
    seed: 777,
  });
  return { run };
}

function makeConservativeLease(
  combatantId: string,
  overrides: Partial<GmPcControlLeaseRecord> = {},
): GmPcControlLeaseRecord {
  const now = Date.now();
  return {
    id: "lease-ai-1",
    campaignId: "camp-1",
    sessionId: "sess-1",
    encounterRunId: "run-1",
    gmHeroId: combatantId,
    combatantId,
    ownerUserId: "u-owner",
    grantedByGmUserId: "u-gm",
    controller: "game_ai",
    authorizedClientId: null,
    authorizedGrantId: null,
    reason: "Ausência",
    policyVersion: 1,
    scopeKind: "single_turn",
    allowedActionKinds: [...DEFAULT_CONSERVATIVE_ACTION_KINDS],
    allowedResourceKinds: [...DEFAULT_CONSERVATIVE_RESOURCE_KINDS],
    aiTactic: "balanced",
    startRound: 1,
    startTurnIndex: 0,
    maxRound: null,
    status: "active",
    revocationReason: null,
    revokedByUserId: null,
    revision: 1,
    createdAtMs: now,
    expiresAtMs: now + 60_000,
    revokedAtMs: null,
    completedAtMs: null,
    ...overrides,
  };
}

describe("Fatia C — IA local conservadora para PC ausente", () => {
  it("nunca gasta slots de magia, poções/cargas, usos diários ou artefatos fora da política conservadora", () => {
    const { run } = makeWizardAndFighterCombat();
    const wizIdx = run.combat.initiative.findIndex((i) => i.id === "pc-wizard");
    run.combat.turnIndex = wizIdx;
    const wizard = run.combat.combatants.find((c) => c.id === "pc-wizard")!;
    // Garante que o mago tenha magia forte preparada e poção com cargas
    wizard.spells = [{ id: "magic-missile", remaining: 3 }];
    wizard.spellSlots = [{ level: 1, remaining: 3, max: 3 }];
    wizard.consumableInstances = [
      {
        instanceId: "pot-1",
        itemId: "potion-cure-light-wounds",
        namePt: "Poção de Curar Ferimentos Leves",
        kind: "potion",
        spellId: "cure-light-wounds",
        casterLevel: 1,
        charges: 1,
        maxCharges: 1,
      },
    ];
    wizard.hp = Math.max(1, Math.floor(wizard.maxHp * 0.4));
    // Afasta o orc para que o mago só tenha magias/consumíveis ou defesa/encerrar se não quiser correr para melee
    const orc = run.combat.combatants.find((c) => c.id === "orc-1")!;
    orc.position = { x: 9, y: 8 };

    const ownerPref: GmMemberAbsencePreference = {
      ...DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
      policyVersion: 1,
      allowLocalAi: true,
      resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
    };
    const lease = makeConservativeLease("pc-wizard", { aiTactic: "defensive" });

    const afterTurn = playAiUnitTurn(run.combat, "pc-wizard", {
      pcPolicy: {
        tactic: "defensive",
        isActionAllowed: (act) => isActionPermittedByLease(act, wizard, ownerPref, lease).ok,
      },
    });

    const wizAfter = afterTurn.combatants.find((c) => c.id === "pc-wizard")!;
    // Slots de magia e cargas de poção permanecem 100% intactos!
    expect(wizAfter.spells[0]!.remaining).toBe(3);
    expect(wizAfter.spellSlots[0]!.remaining).toBe(3);
    expect(wizAfter.consumableInstances?.[0]!.charges).toBe(1);
    // Nenhuma ação proibida entrou no actionLog
    const wizActions = afterTurn.actionLog.filter((a) => a.actorId === "pc-wizard");
    expect(wizActions.length).toBeGreaterThan(0);
    expect(
      wizActions.every(
        (a) =>
          a.type !== "cast" &&
          a.type !== "use-item" &&
          a.type !== "artifact-cast" &&
          a.type !== "swap-weapon",
      ),
    ).toBe(true);
    // Turno avançou com segurança sem travar
    expect(currentActor(afterTurn).id).not.toBe("pc-wizard");
  });

  it("cai em fallback seguro (total-defense ou end-turn) quando não há ação ofensiva permitida", () => {
    const { run } = makeWizardAndFighterCombat();
    const wizIdx = run.combat.initiative.findIndex((i) => i.id === "pc-wizard");
    run.combat.turnIndex = wizIdx;
    const wizard = run.combat.combatants.find((c) => c.id === "pc-wizard")!;
    // Bloqueia ataques e movimento para simular restrição total (restam apenas defesa e encerrar)
    const chosen = chooseMonsterAction(run.combat, {
      pcPolicy: {
        tactic: "defensive",
        isActionAllowed: (act) =>
          act.type === "total-defense" || act.type === "end-turn",
      },
    });
    expect(chosen.type).toBe("total-defense");

    const afterOne = stepAiAction(run.combat, wizard.id, {
      singleAction: true,
      pcPolicy: {
        tactic: "defensive",
        isActionAllowed: (act) =>
          act.type === "total-defense" || act.type === "end-turn",
      },
    });
    expect(afterOne.combatants.find((c) => c.id === wizard.id)?.usedStandard).toBe(true);
  });

  it("tática protect_allies prioriza estabilizar aliado morrendo adjacente sem gastar recursos", () => {
    const { run } = makeWizardAndFighterCombat();
    const fighterIdx = run.combat.initiative.findIndex((i) => i.id === "pc-fighter");
    run.combat.turnIndex = fighterIdx;
    const fighter = run.combat.combatants.find((c) => c.id === "pc-fighter")!;
    const wizard = run.combat.combatants.find((c) => c.id === "pc-wizard")!;
    const orc = run.combat.combatants.find((c) => c.id === "orc-1")!;
    fighter.position = { x: 2, y: 2 };
    wizard.position = { x: 2, y: 3 };
    wizard.hp = -3;
    addCondition(wizard, "dying");
    orc.position = { x: 9, y: 8 }; // distante

    const ownerPref: GmMemberAbsencePreference = {
      ...DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
      policyVersion: 1,
      allowLocalAi: true,
    };
    const lease = makeConservativeLease("pc-fighter", { aiTactic: "protect_allies" });

    const chosen = chooseMonsterAction(run.combat, {
      pcPolicy: {
        tactic: "protect_allies",
        isActionAllowed: (act) => isActionPermittedByLease(act, fighter, ownerPref, lease).ok,
      },
    });
    expect(chosen.type).toBe("stabilize");
    expect(chosen.targetId).toBe("pc-wizard");
  });

  it("chooseAiAooReaction executa AoO contra inimigo quando permitido e recusa quando bloqueado pela política", () => {
    const { run } = makeWizardAndFighterCombat();
    const fighter = run.combat.combatants.find((c) => c.id === "pc-fighter")!;
    run.combat.pendingAoo = {
      reactorId: fighter.id,
      moverId: "orc-1",
      from: { x: 2, y: 2 },
      reason: "movement",
      remainingPath: [{ x: 3, y: 2 }],
      remainingReactorIds: [],
      interrupted: {
        type: "move",
        actorId: "orc-1",
        destination: { x: 3, y: 2 },
        path: [
          { x: 2, y: 2 },
          { x: 3, y: 2 },
        ],
      },
      moveOpts: {},
    };

    const allowedReaction = chooseAiAooReaction(run.combat, fighter.id, {
      pcPolicy: {
        tactic: "balanced",
        isActionAllowed: () => true,
      },
    });
    expect(allowedReaction?.type).toBe("aoo");

    const blockedReaction = chooseAiAooReaction(run.combat, fighter.id, {
      pcPolicy: {
        tactic: "defensive",
        isActionAllowed: (act) => act.type !== "aoo",
      },
    });
    expect(blockedReaction?.type).toBe("decline-aoo");
  });
});
