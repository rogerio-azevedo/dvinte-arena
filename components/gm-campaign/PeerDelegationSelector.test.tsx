/**
 * @vitest-environment jsdom
 */
import { useCallback, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  buildPublishedRevision,
  initialHeroVitals,
  startEncounterFromRevision,
} from "@/lib/game/gm-campaign/engine";
import { DEFAULT_GM_PC_RESOURCE_PERMISSIONS } from "@/lib/game/gm-campaign/pc-control";
import {
  computePeerDelegationPermissions,
  describeActionResourceSpend,
  type PeerDelegationLeaseRecord,
  type PublicPeerDelegationInviteView,
  type PublicPeerDelegationLeaseView,
} from "@/lib/game/gm-campaign/peer-delegation";
import {
  projectEncounterForSelectedActor,
  resolveControllableActorsForPlayer,
} from "@/lib/game/gm-campaign/peer-delegation-projection";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEncounterDraft,
  type GmEncounterRunData,
  type GmHeroMemberView,
} from "@/lib/game/gm-campaign/types";
import type { CombatAction } from "@/lib/rules/types";
import {
  PeerDelegationActorBadge,
  PeerDelegationActorSelector,
  PeerDelegationSessionSheetCard,
  PeerDelegationSpendConfirmation,
} from "./PeerDelegationActorSelector";
import { PeerDelegationBanner } from "./PeerDelegationBanner";
import { PeerDelegationInviteModal } from "./PeerDelegationInviteModal";
import {
  usePeerDelegationActorSelection,
  type ConfirmedPeerActionSubmission,
} from "./usePeerDelegationActorSelection";

const NOW_MS = 1_750_000_000_000;

function makeUiEncounterFixture() {
  const nowIso = new Date(NOW_MS).toISOString();
  const fighterBase = generateCharacter({ classId: "fighter", level: 5, seed: 101 });
  const ramzaBuild = {
    ...fighterBase,
    id: "hero-ramza",
    name: "Ramza",
    ownerId: "user-jardel",
  };
  const clericBase = generateCharacter({ classId: "cleric", level: 5, seed: 202 });
  const summitBuild = {
    ...clericBase,
    id: "hero-summit",
    name: "Summit",
    ownerId: "user-andre",
  };

  const heroes: GmHeroMemberView[] = [
    {
      heroId: "hero-ramza",
      userId: "user-jardel",
      alias: "Jardel",
      build: ramzaBuild,
      vitals: initialHeroVitals(ramzaBuild, nowIso),
    },
    {
      heroId: "hero-summit",
      userId: "user-andre",
      alias: "André",
      build: summitBuild,
      vitals: initialHeroVitals(summitBuild, nowIso),
    },
  ];

  const draft: GmEncounterDraft = {
    schemaVersion: 1,
    title: "Salão Bipartido",
    objective: "Teste de seletor desktop e celular",
    publicDescription: "Duas alas",
    mapPresetId: "blank:grid:12x10",
    mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
    aiDifficulty: "adventurer",
    units: [
      {
        unitId: "enemy-west",
        label: "Orc Oeste",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 2, y: 2 },
        control: "auto",
      },
      {
        unitId: "enemy-east",
        label: "Goblin Leste",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 9, y: 2 },
        control: "auto",
      },
    ],
    partySpawns: [
      { x: 1, y: 2 },
      { x: 8, y: 2 },
    ],
  };

  const rev = buildPublishedRevision({
    encounterId: "enc-ui",
    revisionNumber: 1,
    draft,
    creatures: {},
    publishedAt: nowIso,
  });
  rev.map.walls = Array.from({ length: 10 }, (_, y) => `5,${y}`);

  const run = startEncounterFromRevision({
    revisionId: "rev-ui",
    revision: rev,
    heroes,
    seed: 777,
  });

  const ramza = run.combat.combatants.find((c) => c.id === "hero-ramza")!;
  const summit = run.combat.combatants.find((c) => c.id === "hero-summit")!;
  ramza.position = { x: 1, y: 2 };
  ramza.hp = 48;
  ramza.maxHp = 52;
  summit.position = { x: 8, y: 2 };
  summit.hp = 31;
  summit.maxHp = 39;

  // Turno inicialmente em Ramza
  run.combat.turnIndex = run.combat.initiative.findIndex((i) => i.id === "hero-ramza");
  run.vision = {
    schemaVersion: 1,
    enabled: true,
    mode: "individual",
    ambientLight: "bright",
    lightSources: [],
    gmOverride: { forcedVisible: [], forcedHidden: [] },
    exploredByKey: {},
    stealthedUnits: {},
  };

  return { run, heroes };
}

function makeActiveLease(
  overrides: Partial<PeerDelegationLeaseRecord> = {},
): PeerDelegationLeaseRecord {
  const resources = overrides.allowedResources ?? {
    allowConsumables: false,
    allowSpellSlots: true,
    allowDailyAbilities: false,
    allowArtifactPowers: false,
  };
  const perms = computePeerDelegationPermissions(resources);
  return {
    id: "lease-ui-1",
    inviteId: "inv-ui-1",
    campaignId: "camp-1",
    sessionId: "sess-ui-1",
    encounterRunId: "run-ui-1",
    gmHeroId: "hero-summit",
    combatantId: "hero-summit",
    heroName: "Summit",
    grantedByUserId: "user-andre",
    ownerUserId: "user-andre",
    ownerAlias: "André",
    recipientUserId: "user-jardel",
    recipientAlias: "Jardel",
    controller: "peer_player",
    grantOrigin: "voluntary_peer",
    scopeKind: "until_encounter_end",
    allowedResources: resources,
    allowedActionKinds: perms.allowedActionKinds,
    allowedResourceKinds: perms.allowedResourceKinds,
    note: null,
    startRound: 1,
    startTurnIndex: 0,
    maxRound: null,
    status: "active",
    terminationReason: null,
    terminatedByUserId: null,
    revision: 1,
    createdAtMs: NOW_MS - 1_000,
    expiresAtMs: NOW_MS + 60 * 60_000,
    revokedAtMs: null,
    completedAtMs: null,
    ...overrides,
  };
}

/**
 * Harness isolado de Mesa para validar o seletor de ator efetivo junto à ficha,
 * alvos, prévia de movimento, barra de ações, pedidos de rolagem e confirmação de gasto.
 */
function IsolatedPeerWorkbench({
  run,
  heroes,
  leases,
  sessionRevision,
  phone = false,
  onSubmitted,
  onClearSpy,
}: {
  run: GmEncounterRunData;
  heroes: GmHeroMemberView[];
  leases: PeerDelegationLeaseRecord[];
  sessionRevision: number;
  phone?: boolean;
  onSubmitted: (submission: ConfirmedPeerActionSubmission) => void;
  onClearSpy?: (reason: string) => void;
}) {
  const [preparedAction, setPreparedAction] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [movePreview, setMovePreview] = useState<string | null>(null);
  const [pendingSpendAction, setPendingSpendAction] = useState<CombatAction | null>(null);
  const [rejectedStaleCount, setRejectedStaleCount] = useState(0);

  const handleClearTransient = useCallback(
    (reason: string) => {
      setPreparedAction(null);
      setSelectedTargetId(null);
      setMovePreview(null);
      setPendingSpendAction(null);
      onClearSpy?.(reason);
    },
    [onClearSpy],
  );

  // Primeira passagem: opções controláveis (sem acoplar à escolha)
  const initialResolution = resolveControllableActorsForPlayer({
    viewerUserId: "user-jardel",
    viewerAlias: "Jardel",
    ownHero: { heroId: "hero-ramza", heroName: "Ramza" },
    activePeerLeases: leases,
    nowMs: NOW_MS,
    encounterRunId: "run-ui-1",
    combat: run.combat,
    paused: false,
    featureEnabled: true,
    preferredSelectedActorId: null,
  });

  const selection = usePeerDelegationActorSelection({
    sessionId: "sess-ui-1",
    viewerUserId: "user-jardel",
    sessionRevision,
    ownHeroId: "hero-ramza",
    options: initialResolution.options,
    otherActorUrgency: null,
    onClearTransientState: handleClearTransient,
  });

  // Projeção estritamente isolada para o ator selecionado pelo hook
  const projected = projectEncounterForSelectedActor({
    runId: "run-ui-1",
    run,
    viewerUserId: "user-jardel",
    viewerAlias: "Jardel",
    ownHero: { heroId: "hero-ramza", heroName: "Ramza" },
    partyBuilds: heroes.map((h) => ({ ...h.build, id: h.heroId })),
    settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
    paused: false,
    nowMs: NOW_MS,
    featureEnabled: true,
    activePeerLeases: leases,
    preferredSelectedActorId: selection.selectedActorId,
  });

  const dispatchAction = (action: CombatAction) => {
    const confirmed = selection.buildConfirmedActionSubmission(action);
    if (!confirmed) {
      setRejectedStaleCount((c) => c + 1);
      return;
    }
    onSubmitted(confirmed);
  };

  const castAction = projected.legalActions.find((a) => a.type === "cast") ?? null;
  const attackAction = projected.legalActions.find((a) => a.type === "attack") ?? null;

  return (
    <div>
      <PeerDelegationActorSelector
        options={projected.options}
        selectedActorId={projected.selectedActorId}
        shouldShowSelector={projected.shouldShowSelector}
        otherActorUrgency={projected.otherActorUrgency}
        fellBackToOwnHero={selection.fellBackToOwnHero}
        phone={phone}
        onSelectActor={selection.selectActor}
        onJumpToUrgentActor={() => {
          if (projected.otherActorUrgency) {
            selection.selectActor(projected.otherActorUrgency.actorId);
          }
        }}
      />

      {projected.actorSheet && (
        <PeerDelegationSessionSheetCard sheet={projected.actorSheet} phone={phone} />
      )}

      {projected.selectedOption && (
        <div data-testid="workbench-action-bar">
          <PeerDelegationActorBadge
            option={projected.selectedOption}
            context="action_bar"
            compact={phone}
          />
          <PeerDelegationActorBadge
            option={projected.selectedOption}
            context="roll_prompt"
            compact={phone}
          />
        </div>
      )}

      {/* Alvos legais isolados */}
      <div data-testid="workbench-targets">
        {projected.legalTargetIds.map((tid) => (
          <button
            key={tid}
            type="button"
            data-testid={`target-${tid}`}
            onClick={() => setSelectedTargetId(tid)}
          >
            Alvo {tid}
          </button>
        ))}
      </div>

      {/* Estado transitório para comprovar limpeza na troca */}
      <div data-testid="transient-state">
        <span data-testid="prepared-action">{preparedAction ?? "none"}</span>
        <span data-testid="selected-target">{selectedTargetId ?? "none"}</span>
        <span data-testid="move-preview">{movePreview ?? "none"}</span>
        <span data-testid="rejected-stale-count">{rejectedStaleCount}</span>
      </div>

      <button
        type="button"
        data-testid="prepare-transient-btn"
        onClick={() => {
          setPreparedAction("attack-ready");
          setSelectedTargetId(projected.legalTargetIds[0] ?? "enemy-west");
          setMovePreview("2,3");
        }}
      >
        Preparar ação e prévia
      </button>

      {attackAction && (
        <button
          type="button"
          data-testid="send-attack-btn"
          onClick={() => dispatchAction(attackAction)}
        >
          Atacar
        </button>
      )}

      {/* Botão simulando clique rápido atrasado com ação do personagem anterior (Ramza) */}
      <button
        type="button"
        data-testid="rapid-stale-ramza-action"
        onClick={() =>
          dispatchAction({
            type: "attack",
            actorId: "hero-ramza",
            targetId: "enemy-west",
          })
        }
      >
        Envio atrasado de Ramza
      </button>

      {castAction && projected.selectedOption && (
        <button
          type="button"
          data-testid="open-spend-confirm-btn"
          onClick={() => setPendingSpendAction(castAction)}
        >
          Preparar magia
        </button>
      )}

      {pendingSpendAction && projected.selectedOption && (
        <PeerDelegationSpendConfirmation
          option={projected.selectedOption}
          actionLabel={`Conjurar ${pendingSpendAction.spellId ?? "magia"}`}
          resourceKind={
            describeActionResourceSpend(pendingSpendAction).resourceKind === "none"
              ? "spell_slots"
              : (describeActionResourceSpend(pendingSpendAction).resourceKind as
                  | "spell_slots"
                  | "consumables"
                  | "daily_abilities"
                  | "artifact_powers")
          }
          sessionRevision={sessionRevision}
          onConfirm={() => {
            dispatchAction(pendingSpendAction);
            setPendingSpendAction(null);
          }}
          onCancel={() => setPendingSpendAction(null)}
        />
      )}

      {/* Ordem de iniciativa preservada */}
      <ol data-testid="initiative-order">
        {projected.initiativeOrder.map((entry) => (
          <li key={entry.id}>{entry.id}</li>
        ))}
      </ol>
    </div>
  );
}

describe("Seletor de Ator Efetivo, Modal de Convite e Banner (Desktop e Celular)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("oculta o seletor sem delegação aceita e exibe em desktop e celular quando há delegação válida", () => {
    const { run, heroes } = makeUiEncounterFixture();
    const submitted: ConfirmedPeerActionSubmission[] = [];

    // Sem delegação ativa -> seletor não aparece
    const { rerender } = render(
      <IsolatedPeerWorkbench
        run={run}
        heroes={heroes}
        leases={[]}
        sessionRevision={3}
        phone={false}
        onSubmitted={(s) => submitted.push(s)}
      />,
    );
    expect(screen.queryByTestId("peer-actor-selector")).toBeNull();

    // Com delegação ativa no desktop
    const lease = makeActiveLease();
    rerender(
      <IsolatedPeerWorkbench
        run={run}
        heroes={heroes}
        leases={[lease]}
        sessionRevision={4}
        phone={false}
        onSubmitted={(s) => submitted.push(s)}
      />,
    );
    const desktopSelector = screen.getByTestId("peer-actor-selector");
    expect(desktopSelector.getAttribute("data-layout")).toBe("desktop");
    expect(screen.getByTestId("peer-actor-tab-hero-ramza").textContent).toContain(
      "Meu personagem · Ramza",
    );
    expect(screen.getByTestId("peer-actor-tab-hero-summit").textContent).toContain(
      "Delegado · Summit",
    );

    // No celular (`phone={true}`)
    rerender(
      <IsolatedPeerWorkbench
        run={run}
        heroes={heroes}
        leases={[lease]}
        sessionRevision={4}
        phone={true}
        onSubmitted={(s) => submitted.push(s)}
      />,
    );
    expect(screen.getByTestId("peer-actor-selector").getAttribute("data-layout")).toBe(
      "mobile",
    );
  });

  it("limpa preparo/alvo/prévia ao alternar, atualiza ficha e alvos isolados, preserva iniciativa e bloqueia envio rápido cruzado", () => {
    const { run, heroes } = makeUiEncounterFixture();
    const submitted: ConfirmedPeerActionSubmission[] = [];
    const clearSpy = vi.fn();
    const lease = makeActiveLease();

    const originalInitOrder = run.combat.initiative.map((e) => e.id);

    const { rerender } = render(
      <IsolatedPeerWorkbench
        run={run}
        heroes={heroes}
        leases={[lease]}
        sessionRevision={7}
        phone={false}
        onSubmitted={(s) => submitted.push(s)}
        onClearSpy={clearSpy}
      />,
    );

    // Inicialmente em Ramza (seu turno): vê PV 48/52 e alvo Orc Oeste (não Goblin Leste)
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("48/52");
    expect(screen.getByTestId("target-enemy-west")).toBeTruthy();
    expect(screen.queryByTestId("target-enemy-east")).toBeNull();
    expect(screen.getByTestId("peer-actor-badge-action_bar").textContent).toContain(
      "Meu personagem · Ramza",
    );

    // Prepara ação, seleciona alvo e prévia de movimento em Ramza
    fireEvent.click(screen.getByTestId("prepare-transient-btn"));
    expect(screen.getByTestId("prepared-action").textContent).toBe("attack-ready");
    expect(screen.getByTestId("selected-target").textContent).toBe("enemy-west");
    expect(screen.getByTestId("move-preview").textContent).toBe("2,3");

    // Alterna manualmente para Summit -> limpa preparo, alvo e prévia, atualiza ficha para PV 31/39
    fireEvent.click(screen.getByTestId("peer-actor-tab-hero-summit"));
    expect(clearSpy).toHaveBeenCalledWith("actor_switch");
    expect(screen.getByTestId("prepared-action").textContent).toBe("none");
    expect(screen.getByTestId("selected-target").textContent).toBe("none");
    expect(screen.getByTestId("move-preview").textContent).toBe("none");
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("31/39");
    expect(screen.getByTestId("peer-sheet-readonly-badge")).toBeTruthy();
    expect(screen.getByTestId("peer-actor-badge-action_bar").textContent).toContain(
      "Delegado · Summit",
    );
    expect(screen.getByTestId("peer-actor-badge-roll_prompt").textContent).toContain(
      "Delegado · Summit",
    );

    // Envio rápido atrasado de Ramza logo após alternar para Summit é BLOQUEADO (não vaza para o servidor!)
    fireEvent.click(screen.getByTestId("rapid-stale-ramza-action"));
    expect(submitted).toHaveLength(0);
    expect(screen.getByTestId("rejected-stale-count").textContent).toBe("1");

    // Escolha manual continua em Summit mesmo quando é o turno de Ramza -> destaca "Ir para o turno de Ramza"
    expect(screen.getByTestId("peer-jump-to-urgent-actor").textContent).toContain(
      "Ir para o turno de Ramza",
    );

    // Passa o turno para Summit mantendo escolha em Ramza para testar o destaque de Summit + confirmação de gasto
    fireEvent.click(screen.getByTestId("peer-jump-to-urgent-actor"));
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("48/52");

    const summitTurnRun = structuredClone(run);
    summitTurnRun.combat.turnIndex = summitTurnRun.combat.initiative.findIndex(
      (i) => i.id === "hero-summit",
    );

    rerender(
      <IsolatedPeerWorkbench
        run={summitTurnRun}
        heroes={heroes}
        leases={[lease]}
        sessionRevision={8}
        phone={false}
        onSubmitted={(s) => submitted.push(s)}
        onClearSpy={clearSpy}
      />,
    );

    // Não troca automaticamente de Ramza para Summit; destaca "Ir para o turno de Summit"
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("48/52");
    expect(screen.getByTestId("peer-jump-to-urgent-actor").textContent).toContain(
      "Ir para o turno de Summit",
    );

    // Clica no destaque -> vai para Summit, vê Goblin Leste (sem Orc Oeste!) e confirma gasto vinculado a Summit + revisão 8
    fireEvent.click(screen.getByTestId("peer-jump-to-urgent-actor"));
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("31/39");
    expect(screen.getByTestId("target-enemy-east")).toBeTruthy();
    expect(screen.queryByTestId("target-enemy-west")).toBeNull();

    if (screen.queryByTestId("open-spend-confirm-btn")) {
      fireEvent.click(screen.getByTestId("open-spend-confirm-btn"));
      const confirmBox = screen.getByTestId("peer-spend-confirmation");
      expect(confirmBox.getAttribute("data-actor-id")).toBe("hero-summit");
      expect(confirmBox.getAttribute("data-revision")).toBe("8");
      expect(confirmBox.textContent).toContain("Delegado · Summit");

      fireEvent.click(screen.getByTestId("peer-spend-confirm-button"));
      expect(submitted).toHaveLength(1);
      expect(submitted[0]).toMatchObject({
        actingAsCombatantId: "hero-summit",
        expectedRevision: 8,
      });
      expect(submitted[0]!.action.actorId).toBe("hero-summit");
    } else {
      fireEvent.click(screen.getByTestId("send-attack-btn"));
      expect(submitted).toHaveLength(1);
      expect(submitted[0]).toMatchObject({
        actingAsCombatantId: "hero-summit",
        expectedRevision: 8,
      });
    }

    // Ordem de iniciativa preservada
    const renderedInit = Array.from(
      screen.getByTestId("initiative-order").querySelectorAll("li"),
    ).map((li) => li.textContent);
    expect(renderedInit).toEqual(originalInitOrder);
  });

  it("retorna automaticamente ao personagem próprio e limpa seleções quando a delegação termina (inclusive no mobile e após recarga)", async () => {
    const { run, heroes } = makeUiEncounterFixture();
    const clearSpy = vi.fn();
    const lease = makeActiveLease();

    const { rerender } = render(
      <IsolatedPeerWorkbench
        run={run}
        heroes={heroes}
        leases={[lease]}
        sessionRevision={10}
        phone={true}
        onSubmitted={vi.fn()}
        onClearSpy={clearSpy}
      />,
    );

    // Seleciona Summit e prepara seleção transitória
    fireEvent.click(screen.getByTestId("peer-actor-tab-hero-summit"));
    fireEvent.click(screen.getByTestId("prepare-transient-btn"));
    expect(screen.getByTestId("prepared-action").textContent).toBe("attack-ready");
    expect(window.sessionStorage.getItem("dvinte:peer-actor:sess-ui-1:user-jardel")).toBe(
      "hero-summit",
    );

    // Delegação encerra (retomada/devolução/revogação)
    rerender(
      <IsolatedPeerWorkbench
        run={run}
        heroes={heroes}
        leases={[]}
        sessionRevision={11}
        phone={true}
        onSubmitted={vi.fn()}
        onClearSpy={clearSpy}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("48/52");
    });
    expect(screen.getByTestId("prepared-action").textContent).toBe("none");
    expect(screen.getByTestId("selected-target").textContent).toBe("none");
    expect(screen.getByTestId("peer-selector-fallback-notice")).toBeTruthy();
    expect(clearSpy).toHaveBeenCalledWith("delegation_ended");
  });

  it("destaca reação pendente (AoO) do outro personagem sem troca forçada e restaura/valida seleção após recarga", () => {
    const { run, heroes } = makeUiEncounterFixture();
    const lease = makeActiveLease();

    // Simula recarga de página com Summit já salvo em sessionStorage
    window.sessionStorage.setItem(
      "dvinte:peer-actor:sess-ui-1:user-jardel",
      "hero-summit",
    );

    const aooRun = structuredClone(run);
    aooRun.combat.pendingAoo = {
      reactorId: "hero-ramza",
      moverId: "enemy-west",
      from: { x: 2, y: 2 },
      reason: "movement",
      remainingPath: [{ x: 3, y: 2 }],
      remainingReactorIds: [],
      interrupted: { type: "move", actorId: "enemy-west", destination: { x: 3, y: 2 } },
      moveOpts: {},
    };

    render(
      <IsolatedPeerWorkbench
        run={aooRun}
        heroes={heroes}
        leases={[lease]}
        sessionRevision={12}
        phone={false}
        onSubmitted={vi.fn()}
      />,
    );

    // Após recarga, mantém escolha manual em Summit (não troca automaticamente para Ramza!)
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("31/39");
    // Destaca botão para ir à reação de Ramza
    expect(screen.getByTestId("peer-jump-to-urgent-actor").textContent).toContain(
      "Ir para a reação de Ramza",
    );

    // Clica para ir à reação -> alterna para Ramza
    fireEvent.click(screen.getByTestId("peer-jump-to-urgent-actor"));
    expect(screen.getByTestId("peer-sheet-hp").textContent).toContain("48/52");
  });

  it("PeerDelegationInviteModal filtra candidatos elegíveis, inicia conservador e envia oferta correta", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <PeerDelegationInviteModal
        heroId="hero-summit"
        heroName="Summit"
        ownerUserId="user-andre"
        members={[
          { userId: "user-gm", alias: "Mestre", role: "gm", online: true },
          { userId: "user-andre", alias: "André", role: "player", heroName: "Summit", online: true },
          { userId: "user-jardel", alias: "Jardel", role: "player", heroName: "Ramza", online: true },
          { userId: "user-carla", alias: "Carla", role: "player", heroName: "Lina", online: true },
        ]}
        inActiveCombat={true}
        onSubmit={onSubmit}
        onClose={onClose}
      />,
    );

    // Apenas Jardel e Carla aparecem (nunca o Mestre nem o próprio dono)
    const select = screen.getByTestId("peer-invite-recipient-select") as HTMLSelectElement;
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toEqual(["user-jardel", "user-carla"]);

    // Todos os recursos extras começam desmarcados (conservador)
    const spellCheckbox = screen.getByTestId(
      "peer-invite-resource-spell_slots",
    ) as HTMLInputElement;
    const itemCheckbox = screen.getByTestId(
      "peer-invite-resource-consumables",
    ) as HTMLInputElement;
    expect(spellCheckbox.checked).toBe(false);
    expect(itemCheckbox.checked).toBe(false);

    // Habilita apenas slots de magia e seleciona Carla
    fireEvent.change(select, { target: { value: "user-carla" } });
    fireEvent.click(spellCheckbox);
    fireEvent.click(screen.getByTestId("peer-invite-submit"));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          gmHeroId: "hero-summit",
          recipientUserId: "user-carla",
          scopeKind: "until_encounter_end",
          allowedResources: {
            allowConsumables: false,
            allowSpellSlots: true,
            allowDailyAbilities: false,
            allowArtifactPowers: false,
          },
        }),
      );
    });
  });

  it("PeerDelegationBanner renderiza ações de aceite/recusa, retomada pelo dono com aba aberta, devolução pelo colega e revogação pelo Mestre", () => {
    const invite: PublicPeerDelegationInviteView = {
      id: "inv-b1",
      encounterRunId: "run-1",
      gmHeroId: "hero-summit",
      combatantId: "hero-summit",
      heroName: "Summit",
      ownerUserId: "user-andre",
      ownerAlias: "André",
      recipientUserId: "user-jardel",
      recipientAlias: "Jardel",
      grantOrigin: "voluntary_peer",
      scopeKind: "until_encounter_end",
      maxRoundsCount: null,
      ttlMinutes: 60,
      allowedResources: DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
      allowedResourceKinds: ["none"],
      note: "Segura a linha de frente",
      status: "pending",
      createdAt: new Date(NOW_MS).toISOString(),
      expiresAt: new Date(NOW_MS + 300_000).toISOString(),
      revision: 1,
    };

    const activeLease: PublicPeerDelegationLeaseView = {
      id: "lease-b1",
      inviteId: "inv-b1",
      encounterRunId: "run-1",
      gmHeroId: "hero-summit",
      combatantId: "hero-summit",
      heroName: "Summit",
      ownerUserId: "user-andre",
      ownerAlias: "André",
      recipientUserId: "user-jardel",
      recipientAlias: "Jardel",
      controller: "peer_player",
      grantOrigin: "voluntary_peer",
      scopeKind: "until_encounter_end",
      allowedResources: DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
      allowedResourceKinds: ["none"],
      note: null,
      startRound: 1,
      maxRound: null,
      expiresAt: new Date(NOW_MS + 3_600_000).toISOString(),
      revision: 1,
    };

    const onAccept = vi.fn();
    const onDecline = vi.fn();
    const onCancel = vi.fn();
    const onReclaim = vi.fn();
    const onReturn = vi.fn();
    const onRevoke = vi.fn();

    // 1) Visão do Colega (convite pendente + delegação ativa)
    const { rerender } = render(
      <PeerDelegationBanner
        viewerUserId="user-jardel"
        viewerRole="player"
        pendingIncomingInvites={[invite]}
        pendingOutgoingInvites={[]}
        activePeerLeases={[activeLease]}
        onAcceptInvite={onAccept}
        onDeclineInvite={onDecline}
        onReturnDelegation={onReturn}
      />,
    );

    fireEvent.click(screen.getByTestId("peer-accept-invite-inv-b1"));
    fireEvent.click(screen.getByTestId("peer-decline-invite-inv-b1"));
    fireEvent.click(screen.getByTestId("peer-return-lease-lease-b1"));
    expect(onAccept).toHaveBeenCalledWith("inv-b1");
    expect(onDecline).toHaveBeenCalledWith("inv-b1");
    expect(onReturn).toHaveBeenCalledWith("lease-b1");

    // 2) Visão do Dono (aba pode ficar aberta + Retomar controle + Cancelar convite)
    rerender(
      <PeerDelegationBanner
        viewerUserId="user-andre"
        viewerRole="player"
        pendingIncomingInvites={[]}
        pendingOutgoingInvites={[invite]}
        activePeerLeases={[activeLease]}
        onCancelInvite={onCancel}
        onReclaimDelegation={onReclaim}
      />,
    );

    expect(screen.getByTestId("peer-owner-active-lease-lease-b1").textContent).toContain(
      "Sua aba pode permanecer aberta",
    );
    fireEvent.click(screen.getByTestId("peer-cancel-invite-inv-b1"));
    fireEvent.click(screen.getByTestId("peer-reclaim-lease-lease-b1"));
    expect(onCancel).toHaveBeenCalledWith("inv-b1");
    expect(onReclaim).toHaveBeenCalledWith("lease-b1");

    // 3) Visão do Mestre (visibilidade + Encerrar delegação)
    rerender(
      <PeerDelegationBanner
        viewerUserId="user-gm"
        viewerRole="gm"
        pendingIncomingInvites={[]}
        pendingOutgoingInvites={[]}
        activePeerLeases={[activeLease]}
        onRevokeDelegation={onRevoke}
      />,
    );

    expect(screen.getByTestId("peer-gm-active-lease-lease-b1").textContent).toContain(
      "Delegação voluntária",
    );
    fireEvent.click(screen.getByTestId("peer-gm-revoke-lease-lease-b1"));
    expect(onRevoke).toHaveBeenCalledWith("lease-b1");
  });
});
