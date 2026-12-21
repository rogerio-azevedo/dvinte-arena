"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArenaClient } from "./ArenaClient";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { applyPlayerAction, settleVictory, startArenaCombat } from "@/lib/game/arena-session";
import { currentActor } from "@/lib/rules/combat/engine";
import { canAct } from "@/lib/rules/conditions";
import { MAX_STAGE } from "@/lib/game/progression";
import { moveAnimationMs } from "@/lib/game/move-animation";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";

function monstersActing(combat: CombatState | null): boolean {
  if (!combat || combat.status !== "active" || combat.pendingAoo) return false;
  const actor = currentActor(combat);
  return actor.team === "monsters" && canAct(actor);
}

export function LocalArena() {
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
  const [error, setError] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const busy = monstersActing(combat);

  useEffect(() => {
    void ensureCharacters();
  }, []);

  function toggle(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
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
    setCombat(started.combat);
  }

  function begin() {
    const party = roster.filter((c) => selected.includes(c.id));
    if (party.length === 0) return;
    setBuilds(party);
    start(1, party);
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
    const delay = Math.max(700, moveAnimationMs(combat.lastMove?.path) + 500);
    const timer = window.setTimeout(() => {
      setCombat((current) =>
        current ? stepMonsterAction(current, { aooMode: "prompt" }) : current,
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [combat, presenting]);

  async function nextStage() {
    if (!combat) return;
    const preview = settleVictory(builds, combat);
    const res = await fetch("/api/arena/local/settle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ builds, combat, stage }),
    });
    const body = (await res.json()) as { builds?: CharacterBuild[]; error?: string };
    if (!res.ok || !body.builds) {
      setError(body.error ?? "Não foi possível salvar a progressão.");
      return;
    }
    const updated = body.builds.length ? body.builds : preview;
    setBuilds(updated);
    await refreshCharacters();
    if (stage >= MAX_STAGE) return;
    start(stage + 1, updated);
  }

  if (!combat) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl text-[#d4a054]">Arena local</h1>
        <p className="mt-2 text-[#b9a48a]">
          Escolha até três personagens. Todos jogam no mesmo navegador, em hotseat.
        </p>
        <ul className="mt-6 space-y-2">
          {roster.map((character) => (
            <li key={character.id}>
              <label className="flex items-center gap-2">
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
      </main>
    );
  }

  return (
    <>
      {error && <p className="px-4 pt-4 text-sm text-[#e08a7a]">{error}</p>}
      <ArenaClient
        title={title}
        combat={combat}
        builds={builds}
        stage={stage}
        canControl={() => true}
        busy={busy}
        onAction={handleAction}
        onNextStage={() => void nextStage()}
        onPresentingChange={setPresenting}
      />
    </>
  );
}
