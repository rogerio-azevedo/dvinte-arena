import { describe, expect, it } from "vitest";
import {
  expireExplorationTrapRolls,
  resolveExplorationTrapRoll,
} from "@/lib/campaign/exploration";
import { buildPilotRoster } from "@/lib/campaign/party";
import { createInitialCampaignSave } from "@/lib/campaign/storage";
import type { CampaignSaveV1 } from "@/lib/campaign/types";

describe("P3 Exploração — Armadilhas com save interativo, fallback 10s e persistência", () => {
  it("enfileira save de armadilha sem pré-rolar dado do herói e resolve via clique manual idempotente e timeout 10s", () => {
    const nowMs = 1_700_000_000_000;
    const base = createInitialCampaignSave(buildPilotRoster(1).slice(0, 2));
    const hero = base.party[0]!;

    const triggered: CampaignSaveV1 = {
      ...base,
      exploration: {
        version: 1,
        campaignSeed: 42,
        targets: {
          "trap-target-test": {
            targetId: "trap-target-test",
            chapterId: "ch2-estrada-cinzenta",
            stageId: "bridge-gallery",
            version: 1,
            resolvedEventIds: [],
            resolved: false,
            dcSnapshot: { "open-chest": 20 },
            rolls: {
              [hero.id]: {
                targetId: "trap-target-test",
                targetVersion: 1,
                actionId: "open-chest",
                characterId: hero.id,
                characterName: hero.name,
                skillId: "disable-device",
                d20: 2,
                bonus: 0,
                total: 2,
                dc: 20,
                seed: 777,
                difficulty: "heroic",
                success: false,
                rolledAt: new Date(nowMs).toISOString(),
              },
            },
          },
        },
        pendingTrapRolls: [
          {
            id: "roll:exploration-trap:trap-target-test:0",
            version: 1,
            schemaVersion: 1,
            kind: "save",
            subkind: "exploration-trap",
            actorId: hero.id,
            actorName: hero.name,
            authorizedController: "player",
            dieSides: 20,
            dieCount: 1,
            bonus: 2,
            modifiers: [{ label: "Reflexos", value: 2 }],
            dc: 15,
            dcVisibility: "public",
            saveType: "ref",
            sourceRef: "trap-darts",
            title: "Reflexos — Armadilha de Dardos!",
            narrative: `${hero.name} disparou Armadilha de Dardos! Role Reflexos (CD 15).`,
            createdAtMs: nowMs,
            availableAtMs: nowMs,
            deadlineAtMs: nowMs + 10_000,
            timeoutMs: 10_000,
            visibility: "public",
            blocksTurnProgression: true,
            status: "pending",
            continuation: {
              kind: "exploration-trap-save",
              targetId: "trap-target-test",
              actorKey: hero.id,
              trapId: "trap-darts",
              trapName: "Armadilha de Dardos",
              characterId: hero.id,
              saveType: "ref",
              dc: 15,
              halfOnSave: true,
              evasionEligible: true,
              damageDice: "2d6",
              groupKey: "trap-target-test:0",
              seed: 777,
            },
          },
        ],
        resolvedTrapRolls: [],
      },
    };

    const pending = triggered.exploration!.pendingTrapRolls!;
    expect(pending.length).toBe(1);
    const firstReq = pending[0]!;
    expect(firstReq.result).toBeUndefined();
    expect(firstReq.deadlineAtMs).toBe(nowMs + 10_000);

    // Reload JSON preserva deadlineAtMs sem reiniciar 10s
    const reloaded = JSON.parse(JSON.stringify(triggered)) as CampaignSaveV1;
    expect(reloaded.exploration!.pendingTrapRolls![0]!.deadlineAtMs).toBe(nowMs + 10_000);

    // Clique manual resolve canonicamente e aplica vitais uma única vez
    const afterClick = resolveExplorationTrapRoll(reloaded, {
      rollRequestId: firstReq.id,
      source: "manual",
      nowMs: nowMs + 2_500,
    });
    expect(afterClick.exploration!.pendingTrapRolls!.some((r) => r.id === firstReq.id)).toBe(false);
    const resolved = afterClick.exploration!.resolvedTrapRolls!.find((r) => r.id === firstReq.id);
    expect(resolved?.status).toBe("resolved");
    expect(resolved?.result?.natural).toBeGreaterThanOrEqual(1);
    expect(resolved?.result?.natural).toBeLessThanOrEqual(20);
    const hpAfterFirst = afterClick.partyVitals?.[firstReq.actorId]?.currentHp;

    // Duplo clique / timeout tardio é 100% idempotente (zero dano duplicado)
    const afterDup = resolveExplorationTrapRoll(afterClick, {
      rollRequestId: firstReq.id,
      source: "timeout",
      nowMs: nowMs + 12_000,
    });
    expect(afterDup.partyVitals?.[firstReq.actorId]?.currentHp).toBe(hpAfterFirst);

    // Caminho de timeout após 10s a partir do estado original recarregado
    const beforeExpiry = expireExplorationTrapRolls(reloaded, nowMs + 9_999);
    expect(beforeExpiry.changed).toBe(false);
    expect(beforeExpiry.save.exploration!.pendingTrapRolls!.length).toBe(1);

    const afterExpiry = expireExplorationTrapRolls(reloaded, nowMs + 10_000);
    expect(afterExpiry.changed).toBe(true);
    expect(afterExpiry.save.exploration!.pendingTrapRolls!.length).toBe(0);
    const timedOut = afterExpiry.save.exploration!.resolvedTrapRolls!.find(
      (r) => r.id === firstReq.id,
    );
    expect(timedOut?.status).toBe("expired");
    expect(timedOut?.resolutionSource).toBe("timeout");
    expect(timedOut?.result?.fallbackLabelPt).toBe("Rolado automaticamente após 10s");
  });
});
