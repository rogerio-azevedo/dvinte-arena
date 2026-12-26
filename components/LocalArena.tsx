"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArenaClient } from "./ArenaClient";
import { CharacterAvatar } from "./CharacterAvatar";
import {
  fetchPlayableCampaignHeroes,
  requestLocalSandboxSnapshots,
} from "@/lib/client/arena-sandbox";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import type { EquipmentCommand } from "@/lib/client/equipment";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { defaultPilotParty } from "@/lib/campaign/party";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  SANDBOX_GLOBAL_NOTICE,
  SANDBOX_TRAINING_BADGE,
  deriveLobbyProgressionPolicy,
  heroRefKey,
  isMixedSandboxComposition,
  type PlayableHeroRef,
  type SelectableCampaignHeroSummary,
} from "@/lib/game/arena-sandbox";
import {
  applyPlayerAction,
  startArenaCombat,
  startTacticalScenarioCombat,
  TACTICAL_SCENARIOS,
  type TacticalScenarioId,
} from "@/lib/game/arena-session";
import { mergeTally, tallyDamage, type DamageTally } from "@/lib/game/damage-meter";
import { equipItem, unequipItem } from "@/lib/game/inventory";
import { rollLoot } from "@/lib/game/loot";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { MAX_PARTY_SIZE, MAX_STAGE, mergeProgress, partyXpGain } from "@/lib/game/progression";
import { currentActor } from "@/lib/rules/combat/engine";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import { canAct } from "@/lib/rules/conditions";
import type { AiDifficulty, CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

function monstersActing(combat: CombatState | null): boolean {
  if (!combat || combat.status !== "active" || combat.pendingAoo) return false;
  const actor = currentActor(combat);
  return actor.team === "monsters" && canAct(actor);
}

function nextCombatSeed(): number {
  return Date.now() % 100000;
}

export function LocalArena() {
  const router = useRouter();
  const roster = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );
  const [campaignHeroes, setCampaignHeroes] = useState<
    SelectableCampaignHeroSummary[]
  >([]);
  const [accountCompanions, setAccountCompanions] = useState<
    AnimalCompanionRecord[]
  >([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [selectedRefs, setSelectedRefs] = useState<PlayableHeroRef[]>([]);
  const [activeSandboxRefs, setActiveSandboxRefs] = useState<PlayableHeroRef[]>([]);
  const [runIsSandbox, setRunIsSandbox] = useState(false);
  const [builds, setBuilds] = useState<CharacterBuild[]>([]);
  const [companions, setCompanions] = useState<AnimalCompanionRecord[]>([]);
  const [placementWarnings, setPlacementWarnings] = useState<string[]>([]);
  const [stage, setStage] = useState(1);
  const [title, setTitle] = useState("");
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [reward, setReward] = useState<StageReward | null>(null);
  const [damageHistory, setDamageHistory] = useState<DamageTally>({});
  const [error, setError] = useState<string | null>(null);
  const [loadingSandbox, setLoadingSandbox] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [labDifficulty, setLabDifficulty] = useState<AiDifficulty>("heroic");
  const [tacticalMode, setTacticalMode] = useState(false);
  const [scenarioId, setScenarioId] = useState<TacticalScenarioId | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const busy = monstersActing(combat);
  const claimed = useRef<string | null>(null);

  useEffect(() => {
    void ensureCharacters();
    void fetchPlayableCampaignHeroes()
      .then((res) => {
        setSandboxEnabled(res.sandboxEnabled);
        setCampaignHeroes(res.campaignHeroes);
        setAccountCompanions(res.accountCompanions ?? []);
      })
      .catch(() => {
        setSandboxEnabled(false);
        setCampaignHeroes([]);
        setAccountCompanions([]);
      });
  }, []);

  const selectionIsSandbox =
    deriveLobbyProgressionPolicy(selectedRefs) === "sandbox";
  const selectionIsMixed = isMixedSandboxComposition(selectedRefs);

  function isSelected(ref: PlayableHeroRef): boolean {
    const key = heroRefKey(ref);
    return selectedRefs.some((item) => heroRefKey(item) === key);
  }

  function toggleRef(ref: PlayableHeroRef) {
    const key = heroRefKey(ref);
    setSelectedRefs((current) => {
      if (current.some((item) => heroRefKey(item) === key)) {
        return current.filter((item) => heroRefKey(item) !== key);
      }
      if (current.length >= MAX_PARTY_SIZE) return current;
      return [...current, ref];
    });
  }

  function resetPresentation() {
    setPresenting(false);
    setSessionId((id) => id + 1);
  }

  function returnToSelection() {
    setCombat(null);
    setReward(null);
    setError(null);
    setStage(1);
    setDamageHistory({});
    setTacticalMode(false);
    setScenarioId(null);
    setRunIsSandbox(false);
    setActiveSandboxRefs([]);
    setBuilds([]);
    setCompanions([]);
    setPlacementWarnings([]);
    claimed.current = null;
    resetPresentation();
  }

  function returnToLobby() {
    returnToSelection();
    router.push("/lobby");
  }

  function start(
    nextStage = 1,
    party = builds,
    partyCompanions: AnimalCompanionRecord[] = companions,
  ) {
    const seed = nextCombatSeed();
    const started = startArenaCombat({
      builds: party,
      companions: partyCompanions,
      stage: nextStage,
      seed,
      autoMonsters: false,
    });
    setStage(nextStage);
    setTitle(started.title);
    setError(null);
    setPlacementWarnings(started.warnings);
    setReward(null);
    setTacticalMode(false);
    setScenarioId(null);
    claimed.current = null;
    resetPresentation();
    setCombat(started.combat);
  }

  async function begin() {
    if (selectedRefs.length === 0 || loadingSandbox) return;
    if (selectionIsSandbox) {
      setLoadingSandbox(true);
      setError(null);
      try {
        const snapshot = await requestLocalSandboxSnapshots(selectedRefs);
        const snapCompanions = snapshot.companions ?? [];
        setActiveSandboxRefs(selectedRefs);
        setRunIsSandbox(true);
        setBuilds(snapshot.builds);
        setCompanions(snapCompanions);
        setDamageHistory({});
        start(1, snapshot.builds, snapCompanions);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível preparar a instância de treino.",
        );
      } finally {
        setLoadingSandbox(false);
      }
      return;
    }

    const selectedAccountIds = new Set(
      selectedRefs
        .filter(
          (ref): ref is { kind: "account-character"; characterId: string } =>
            ref.kind === "account-character",
        )
        .map((ref) => ref.characterId),
    );
    const party = roster.filter((c) => selectedAccountIds.has(c.id));
    if (party.length === 0) return;
    const partyCompanions = accountCompanions.filter((c) =>
      selectedAccountIds.has(c.ownerEntityId),
    );
    setRunIsSandbox(false);
    setActiveSandboxRefs([]);
    setBuilds(party);
    setCompanions(partyCompanions);
    setDamageHistory({});
    start(1, party, partyCompanions);
  }

  async function startTactical(
    targetScenarioId: TacticalScenarioId,
    retryParty?: CharacterBuild[],
    retryCompanions?: AnimalCompanionRecord[],
  ) {
    if (loadingSandbox) return;
    let party = retryParty;
    let partyCompanions: AnimalCompanionRecord[] = retryCompanions ?? companions;
    let nextSandbox = runIsSandbox;
    if (!party) {
      if (selectionIsSandbox) {
        setLoadingSandbox(true);
        setError(null);
        try {
          const snapshot = await requestLocalSandboxSnapshots(selectedRefs);
          party = snapshot.builds;
          partyCompanions = snapshot.companions ?? [];
          nextSandbox = true;
          setActiveSandboxRefs(selectedRefs);
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível preparar a instância de treino.",
          );
          setLoadingSandbox(false);
          return;
        } finally {
          setLoadingSandbox(false);
        }
      } else {
        const selectedAccountIds = new Set(
          selectedRefs
            .filter(
              (ref): ref is { kind: "account-character"; characterId: string } =>
                ref.kind === "account-character",
            )
            .map((ref) => ref.characterId),
        );
        const chosen = roster.filter((c) => selectedAccountIds.has(c.id));
        if (chosen.length > 0) {
          party = chosen;
        } else if (targetScenarioId === "aerial-dragon") {
          // Grupo de demonstração pronto para o critério jogável (Dragão a 12 m):
          // Guerreiro (corpo a corpo bloqueado), Arqueiro (arco longo 3D) e Valandil Mago (Voo + Mísseis + Queda Suave + Dissipar).
          const fighter = generateCharacter({ level: 6, classId: "fighter", seed: 6101 });
          const ranger = generateCharacter({ level: 6, classId: "ranger", seed: 6202 });
          const wizard = generateCharacter({ level: 6, classId: "wizard", seed: 6303 });
          party = [
            {
              ...fighter,
              id: "aerial-demo-fighter",
              name: "Aldric",
              tokenId: "solar-fighter-m",
              weaponId: "longsword",
              armorId: "full-plate",
              shieldId: "heavy-steel-shield",
            },
            {
              ...ranger,
              id: "aerial-demo-archer",
              name: "Theren",
              tokenId: "solar-ranger-m",
              weaponId: "longbow",
              armorId: "studded-leather",
              shieldId: null,
            },
            {
              ...wizard,
              id: "aerial-demo-wizard",
              name: "Valandil",
              tokenId: "solar-wizard-m",
              weaponId: "quarterstaff",
              armorId: null,
              shieldId: null,
              spells: Array.from(
                new Set(["fly", "magic-missile", "feather-fall", "dispel-magic", ...wizard.spells]),
              ),
            },
          ];
        } else {
          party = defaultPilotParty().slice(0, 2);
        }
        partyCompanions =
          chosen.length > 0
            ? accountCompanions.filter((c) => selectedAccountIds.has(c.ownerEntityId))
            : [];
        nextSandbox = false;
        setActiveSandboxRefs([]);
      }
    }

    const seed = retryParty
      ? ((combat?.seed ?? 0) + 1) % 100000
      : 4201 + TACTICAL_SCENARIOS.findIndex((s) => s.id === targetScenarioId) * 17;
    const started = startTacticalScenarioCombat({
      scenarioId: targetScenarioId,
      builds: party,
      companions: partyCompanions,
      seed,
      difficulty: labDifficulty,
      autoMonsters: false,
    });
    setRunIsSandbox(nextSandbox);
    setBuilds(party);
    setCompanions(partyCompanions);
    setPlacementWarnings(started.warnings);
    setDamageHistory({});
    setStage(1);
    setTitle(started.title);
    setError(null);
    setReward(null);
    setTacticalMode(true);
    setScenarioId(targetScenarioId);
    claimed.current = null;
    resetPresentation();
    setCombat(started.combat);
  }

  async function rematch() {
    if (!combat || combat.status !== "party_lost") return;
    if (runIsSandbox && activeSandboxRefs.length > 0) {
      setLoadingSandbox(true);
      setError(null);
      try {
        const fresh = await requestLocalSandboxSnapshots(activeSandboxRefs);
        const freshCompanions = fresh.companions ?? [];
        setBuilds(fresh.builds);
        setCompanions(freshCompanions);
        setDamageHistory({});
        if (scenarioId) {
          await startTactical(scenarioId, fresh.builds, freshCompanions);
        } else {
          start(1, fresh.builds, freshCompanions);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível reiniciar a cópia de treino.",
        );
      } finally {
        setLoadingSandbox(false);
      }
      return;
    }
    if (scenarioId) {
      await startTactical(scenarioId, builds, companions);
    } else {
      setDamageHistory({});
      start(1, builds, companions);
    }
  }

  function handleAction(action: CombatAction) {
    if (!combat) return;
    const reacting = action.type === "aoo" || action.type === "decline-aoo";
    if (busy && !reacting) return;
    try {
      setCombat(applyPlayerAction(combat, action, { autoMonsters: false }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ação ilegal");
    }
  }

  async function handleLocalSandboxEquipment(
    buildId: string,
    command: EquipmentCommand,
  ): Promise<CharacterBuild> {
    const current = builds.find((b) => b.id === buildId);
    if (!current) {
      throw new Error("Instância não encontrada.");
    }
    const result =
      command.action === "equip"
        ? equipItem(current, command.itemId, command.slot)
        : unequipItem(current, command.slot);
    if (!result.ok) throw new Error(result.error);
    const next = { ...result.build, id: current.id, ownerId: current.ownerId };
    setBuilds((list) => list.map((item) => (item.id === buildId ? next : item)));
    return next;
  }

  useEffect(() => {
    if (!combat || !monstersActing(combat) || presenting) return;
    const delay = 700;
    const timer = window.setTimeout(() => {
      setCombat((current) =>
        current === combat && monstersActing(current)
          ? stepMonsterAction(current, { aooMode: "prompt" })
          : current,
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [combat, presenting]);

  useEffect(() => {
    if (!combat || combat.status !== "party_won" || tacticalMode) return;
    const key = `${stage}:${combat.seed}`;
    if (claimed.current === key) return;
    claimed.current = key;

    // Arena Sandbox local: calcula recompensa e consumo EXCLUSIVAMENTE em memória
    // sobre os snapshots sbx_*. Nunca chama /api/arena/local/settle nem refreshCharacters().
    if (runIsSandbox) {
      let cancelled = false;
      let applied = false;
      void Promise.resolve().then(() => {
        if (cancelled) return;
        const monsters = combat.combatants.filter((c) => c.team === "monsters");
        const xpEach = partyXpGain(
          builds.map((build) => build.level),
          monsters.map((monster) => monster.cr),
        );
        const seed = combat.seed ?? 1;
        const items: Record<string, string[]> = {};
        const nextBuilds = builds.map((build, index) => {
          const loot = rollLoot({ build, stage, seed, index });
          items[build.id] = loot;
          const unit = combat.combatants.find((c) => c.id === build.id);
          return {
            ...mergeProgress(
              build,
              xpEach,
              loot,
              unit?.usedItems ?? [],
              unit?.usedItemInstances ?? [],
            ),
            id: build.id,
            ownerId: build.ownerId,
          };
        });
        applied = true;
        setBuilds(nextBuilds);
        setReward({ stage, xpEach, items });
      });
      return () => {
        cancelled = true;
        if (!applied) claimed.current = null;
      };
    }

    let cancelled = false;
    let applied = false;
    void (async () => {
      const res = await fetch("/api/arena/local/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ builds, combat, stage }),
      });
      const body = (await res.json()) as {
        builds?: CharacterBuild[];
        reward?: StageReward;
        error?: string;
      };
      if (cancelled) return;
      if (!res.ok || !body.builds || !body.reward) {
        claimed.current = null;
        setError(body.error ?? "Não foi possível salvar a progressão.");
        return;
      }
      applied = true;
      setBuilds(body.builds);
      setReward(body.reward);
      await refreshCharacters();
    })();
    return () => {
      cancelled = true;
      if (!applied) claimed.current = null;
    };
  }, [builds, combat, runIsSandbox, stage, tacticalMode]);

  function nextStage() {
    if (!reward || !combat || stage >= MAX_STAGE) return;
    setDamageHistory((history) =>
      mergeTally(
        history,
        tallyDamage(
          combat.log,
          builds.map((build) => build.id),
        ),
      ),
    );
    start(stage + 1, builds, companions);
  }

  if (!combat) {
    const hasAnyHero = roster.length > 0 || (sandboxEnabled && campaignHeroes.length > 0);
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl text-[#d4a054]">Arena local</h1>
        <p className="mt-2 text-[#b9a48a]">
          Escolha até seis personagens. Todos jogam no mesmo navegador, em hotseat.
        </p>

        {selectionIsSandbox && (
          <section
            role="status"
            aria-label="Aviso de Arena Sandbox"
            className="mt-5 rounded-2xl border border-amber-500/45 bg-amber-950/40 p-4 text-amber-100"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-amber-200">
                Arena Sandbox
              </span>
              {selectionIsMixed && (
                <span className="rounded-full border border-amber-400/35 px-2.5 py-0.5 text-xs text-amber-200">
                  Grupo misto · modo isolado para todos
                </span>
              )}
            </div>
            <p className="mt-2 text-sm">{SANDBOX_GLOBAL_NOTICE}</p>
          </section>
        )}

        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
            Meus personagens
          </h2>
          <ul className="mt-3 space-y-2">
            {roster.map((character) => {
              const ref: PlayableHeroRef = {
                kind: "account-character",
                characterId: character.id,
              };
              return (
                <li key={character.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#3a2a1c] bg-[#221812] px-4 py-3 text-[#f3e6d0] transition hover:border-[#d4a054] has-checked:border-[#d4a054] has-checked:bg-[#2a1c12]">
                    <input
                      type="checkbox"
                      checked={isSelected(ref)}
                      onChange={() => toggleRef(ref)}
                    />
                    <span>
                      {character.name} · nv {character.level}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {!hasAnyHero && (
            <p className="mt-4 text-sm text-[#c45c26]">
              Crie um personagem antes de entrar.
            </p>
          )}
        </section>

        {sandboxEnabled && campaignHeroes.length > 0 && (
          <section className="mt-8 border-t border-[#3a2a1c] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-200">
                Personagens de campanha
              </h2>
              <span className="rounded-full border border-amber-500/35 bg-amber-950/40 px-2.5 py-0.5 text-[11px] text-amber-200">
                {SANDBOX_TRAINING_BADGE}
              </span>
            </div>
            <ul className="mt-3 space-y-2">
              {campaignHeroes.map((hero) => {
                const classSummary = formatClassSummaryPt({
                  classId: hero.classId,
                  level: hero.level,
                  classes: hero.classes,
                });
                return (
                  <li key={`${hero.ref.campaignId}:${hero.ref.heroId}`}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#3a2a1c] bg-[#221812] px-4 py-3 text-[#f3e6d0] transition hover:border-amber-400 has-checked:border-amber-400 has-checked:bg-amber-950/40">
                      <input
                        type="checkbox"
                        checked={isSelected(hero.ref)}
                        onChange={() => toggleRef(hero.ref)}
                      />
                      <CharacterAvatar
                        name={hero.name}
                        portrait={hero.portrait}
                        tokenId={hero.tokenId}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {hero.name} · {classSummary} · nv {hero.level}
                        </span>
                        <span className="block text-xs text-amber-200/85">
                          {hero.campaignTitle} · {SANDBOX_TRAINING_BADGE}
                        </span>
                        {hero.activeCompanion && (
                          <span className="mt-0.5 block text-xs text-emerald-300/90">
                            + Companheiro: {hero.activeCompanion.name} ({hero.activeCompanion.speciesLabelPt})
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        <button
          className="mt-6 rounded-full bg-[#c45c26] px-5 py-2 text-white disabled:opacity-50"
          disabled={loadingSandbox}
          onClick={() => void begin()}
        >
          {loadingSandbox ? "Preparando cópia isolada…" : "Entrar na arena"}
        </button>

        <details className="mt-10 rounded-2xl border border-[#3a2a1c] bg-[#1a120e]/85 p-5">
          <summary className="cursor-pointer text-sm font-semibold text-[#d4a054]">
            Treino tático avançado (opcional)
          </summary>
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#d4a054]">
                  Cenários de treino tático
                </h2>
                <p className="mt-1 text-xs text-[#b9a48a]">
                  Usa seus heróis selecionados (ou 2 heróis piloto se nenhum estiver marcado). Não altera saves da campanha.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#b9a48a]">
                IA:
                <select
                  value={labDifficulty}
                  onChange={(event) => setLabDifficulty(event.target.value as AiDifficulty)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#221812] px-2 py-1 text-xs text-[#f3e6d0]"
                >
                  {DIFFICULTIES.map((diff) => (
                    <option key={diff.id} value={diff.id}>
                      {diff.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {TACTICAL_SCENARIOS.map((scenario) => (
                <button
                  key={scenario.id}
                  type="button"
                  disabled={loadingSandbox}
                  onClick={() => void startTactical(scenario.id)}
                  className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-3 text-left transition hover:border-[#d4a054] disabled:opacity-50"
                >
                  <p className="text-sm font-semibold text-[#f3e6d0]">{scenario.title}</p>
                  <p className="mt-1 text-xs text-[#b9a48a]">{scenario.subtitle}</p>
                </button>
              ))}
            </div>
          </div>
        </details>
      </main>
    );
  }

  return (
    <>
      {error && <p className="px-4 pt-4 text-sm text-[#e08a7a]">{error}</p>}
      <ArenaClient
        key={sessionId}
        shell={{
          exitLabel: "Voltar à seleção",
          onExit: returnToSelection,
          badge: runIsSandbox ? "Arena Sandbox" : undefined,
        }}
        topBanner={
          placementWarnings.length > 0 ? (
            <div
              role="status"
              className="pointer-events-auto rounded-xl border border-amber-500/45 bg-amber-950/90 px-3 py-1.5 text-xs text-amber-100 shadow-lg"
            >
              {placementWarnings.join(" · ")}
            </div>
          ) : undefined
        }
        onReturn={returnToLobby}
        onRematch={() => void rematch()}
        title={title}
        combat={combat}
        builds={builds}
        stage={stage}
        damageHistory={damageHistory}
        canControl={() => true}
        busy={busy}
        onAction={handleAction}
        reward={reward}
        sandbox={runIsSandbox}
        canEditBuild={() => true}
        onSandboxEquipment={runIsSandbox ? handleLocalSandboxEquipment : undefined}
        onBuildChange={(next) =>
          setBuilds((current) => current.map((build) => (build.id === next.id ? next : build)))
        }
        onNextStage={stage < MAX_STAGE ? nextStage : undefined}
        onPresentingChange={setPresenting}
      />
    </>
  );
}
