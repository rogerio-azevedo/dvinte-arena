"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArenaClient } from "./ArenaClient";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { defaultPilotParty } from "@/lib/campaign/party";
import {
  applyPlayerAction,
  startArenaCombat,
  startTacticalScenarioCombat,
  TACTICAL_SCENARIOS,
  type TacticalScenarioId,
} from "@/lib/game/arena-session";
import { mergeTally, tallyDamage, type DamageTally } from "@/lib/game/damage-meter";
import { currentActor } from "@/lib/rules/combat/engine";
import { canAct } from "@/lib/rules/conditions";
import { MAX_PARTY_SIZE, MAX_STAGE } from "@/lib/game/progression";
import type { AiDifficulty, CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

function monstersActing(combat: CombatState | null): boolean {
  if (!combat || combat.status !== "active" || combat.pendingAoo) return false;
  const actor = currentActor(combat);
  return actor.team === "monsters" && canAct(actor);
}

export function LocalArena() {
  const router = useRouter();
  const roster = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [builds, setBuilds] = useState<CharacterBuild[]>([]);
  const [stage, setStage] = useState(1);
  const [title, setTitle] = useState("");
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [reward, setReward] = useState<StageReward | null>(null);
  const [damageHistory, setDamageHistory] = useState<DamageTally>({});
  const [error, setError] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [labDifficulty, setLabDifficulty] = useState<AiDifficulty>("heroic");
  const [tacticalMode, setTacticalMode] = useState(false);
  const [scenarioId, setScenarioId] = useState<TacticalScenarioId | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const busy = monstersActing(combat);
  const claimed = useRef<string | null>(null);

  useEffect(() => {
    void ensureCharacters();
  }, []);

  function toggle(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_PARTY_SIZE) return current;
      return [...current, id];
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
    resetPresentation();
  }

  function returnToLobby() {
    returnToSelection();
    router.push("/lobby");
  }

  function start(nextStage = 1, party = builds) {
    const seed = Date.now() % 100000;
    const started = startArenaCombat({
      builds: party,
      stage: nextStage,
      seed,
      autoMonsters: false,
    });
    setStage(nextStage);
    setTitle(started.title);
    setError(null);
    setReward(null);
    setTacticalMode(false);
    setScenarioId(null);
    resetPresentation();
    setCombat(started.combat);
  }

  function begin() {
    const party = roster.filter((c) => selected.includes(c.id));
    if (party.length === 0) return;
    setBuilds(party);
    setDamageHistory({});
    start(1, party);
  }

  function startTactical(scenarioId: TacticalScenarioId, retryParty?: CharacterBuild[]) {
    const chosen = roster.filter((c) => selected.includes(c.id));
    const party = retryParty ?? (chosen.length > 0 ? chosen : defaultPilotParty().slice(0, 2));
    const seed = retryParty ? ((combat?.seed ?? 0) + 1) % 100000 : 4201 + TACTICAL_SCENARIOS.findIndex((s) => s.id === scenarioId) * 17;
    const started = startTacticalScenarioCombat({
      scenarioId,
      builds: party,
      seed,
      difficulty: labDifficulty,
      autoMonsters: false,
    });
    setBuilds(party);
    setDamageHistory({});
    setStage(1);
    setTitle(started.title);
    setError(null);
    setReward(null);
    setTacticalMode(true);
    setScenarioId(scenarioId);
    resetPresentation();
    setCombat(started.combat);
  }

  function rematch() {
    if (!combat || combat.status !== "party_lost") return;
    if (scenarioId) {
      startTactical(scenarioId, builds);
    } else {
      setDamageHistory({});
      start(1, builds);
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

  useEffect(() => {
    if (!combat || !monstersActing(combat) || presenting) return;
    const delay = 700;
    const timer = window.setTimeout(() => {
      setCombat((current) =>
        current === combat && monstersActing(current) ? stepMonsterAction(current, { aooMode: "prompt" }) : current,
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [combat, presenting]);

  useEffect(() => {
    if (!combat || combat.status !== "party_won" || tacticalMode) return;
    const key = `${stage}:${combat.seed}`;
    if (claimed.current === key) return;
    claimed.current = key;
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
  }, [builds, combat, stage, tacticalMode]);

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
    start(stage + 1, builds);
  }

  if (!combat) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl text-[#d4a054]">Arena local</h1>
        <p className="mt-2 text-[#b9a48a]">
          Escolha até seis personagens. Todos jogam no mesmo navegador, em hotseat.
        </p>
        <ul className="mt-6 space-y-2">
          {roster.map((character) => (
            <li key={character.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#3a2a1c] bg-[#221812] px-4 py-3 text-[#f3e6d0] transition hover:border-[#d4a054] has-checked:border-[#d4a054] has-checked:bg-[#2a1c12]">
                <input
                  type="checkbox"
                  checked={selected.includes(character.id)}
                  onChange={() => toggle(character.id)}
                />
                {character.name} · nv {character.level}
              </label>
            </li>
          ))}
        </ul>
        {roster.length === 0 && (
          <p className="mt-4 text-sm text-[#c45c26]">Crie um personagem antes de entrar.</p>
        )}
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
        <button
          className="mt-6 rounded-full bg-[#c45c26] px-5 py-2 text-white"
          onClick={begin}
        >
          Entrar na arena
        </button>

        <details className="mt-10 rounded-2xl border border-[#3a2a1c] bg-[#1a120e]/85 p-5">
          <summary className="cursor-pointer text-sm font-semibold text-[#d4a054]">Treino tático avançado (opcional)</summary>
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
                onClick={() => startTactical(scenario.id)}
                className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-3 text-left transition hover:border-[#d4a054]"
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
        shell={{ exitLabel: "Voltar à seleção", onExit: returnToSelection }}
        onReturn={returnToLobby}
        onRematch={rematch}
        title={title}
        combat={combat}
        builds={builds}
        stage={stage}
        damageHistory={damageHistory}
        canControl={() => true}
        busy={busy}
        onAction={handleAction}
        reward={reward}
        canEditBuild={() => true}
        onBuildChange={(next) =>
          setBuilds((current) => current.map((build) => (build.id === next.id ? next : build)))
        }
        onNextStage={stage < MAX_STAGE ? nextStage : undefined}
        onPresentingChange={setPresenting}
      />
    </>
  );
}
