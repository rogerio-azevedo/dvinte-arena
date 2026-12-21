"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { buildAttackFx, type AttackFx } from "@/lib/game/attack-fx";
import type { CharacterBuild, CombatAction, CombatEvent, CombatState, Position } from "@/lib/rules/types";
import { getSpell } from "@/lib/rules/spells/catalog";

const ArenaBoard3D = dynamic(
  () => import("./ArenaBoard3D").then((mod) => mod.ArenaBoard3D),
  { ssr: false, loading: () => <p className="text-[#b9a48a]">Carregando tabuleiro...</p> },
);

const Dice3D = dynamic(
  () => import("./Dice3D").then((mod) => mod.Dice3D),
  { ssr: false },
);

function playDiceSound() {
  const audio = new Audio("/dice-roll.mp3");
  audio.volume = 0.6;
  void audio.play().catch(() => {});
}

function latestDiceEvent(events: CombatEvent[]): CombatEvent | null {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].rolls && events[i].rolls!.length > 0) return events[i];
  }
  return null;
}

export function ArenaClient({
  title,
  combat,
  builds,
  stage,
  canControl,
  busy,
  onAction,
  onNextStage,
}: {
  title: string;
  combat: CombatState;
  builds: CharacterBuild[];
  stage: number;
  canControl: (actorId: string) => boolean;
  busy?: boolean;
  onAction: (action: CombatAction) => void;
  onNextStage?: () => void;
}) {
  const actor = combat.status === "active" ? currentActor(combat) : null;
  const pending = combat.pendingAoo;
  const reactor = pending
    ? combat.combatants.find((c) => c.id === pending.reactorId)
    : null;
  const canReact = Boolean(pending && reactor && canControl(reactor.id) && !busy);
  const playerTurn = Boolean(actor && canControl(actor.id) && !busy && !pending);
  const legal = playerTurn && actor ? getLegalActions(combat, actor.id) : [];
  const [mode, setMode] = useState<"move" | "attack" | "cast">("move");
  const [spellId, setSpellId] = useState<string | null>(null);
  const [diceThrows, setDiceThrows] = useState<CombatEvent[]>([]);
  const [animating, setAnimating] = useState(false);
  const [fx, setFx] = useState<AttackFx[]>([]);
  const [aooLeftMs, setAooLeftMs] = useState(2500);
  const seenLog = useRef(0);
  const dice = diceThrows[diceThrows.length - 1] ?? null;
  const diceResults = diceThrows.map((entry) => entry.rolls?.[0] ?? 0).filter((value) => value > 0);

  useEffect(() => {
    if (combat.log.length < seenLog.current) {
      seenLog.current = 0;
      setDiceThrows([]);
      setFx([]);
    }
    if (combat.log.length <= seenLog.current) {
      seenLog.current = combat.log.length;
      return;
    }
    const fresh = combat.log.slice(seenLog.current);
    seenLog.current = combat.log.length;
    const attacks = buildAttackFx(fresh, combat.combatants);
    if (attacks.length > 0) setFx((queue) => [...queue, ...attacks]);
    const rolled = latestDiceEvent(fresh);
    if (!rolled) return;
    setDiceThrows((current) => [...current, rolled]);
    playDiceSound();
  }, [combat.log, combat.combatants]);

  const handleFxDone = () => setFx((queue) => queue.slice(1));

  useEffect(() => {
    if (!pending || animating || !canReact || !reactor) return;
    setAooLeftMs(2500);
    const started = Date.now();
    const tick = window.setInterval(() => {
      setAooLeftMs(Math.max(0, 2500 - (Date.now() - started)));
    }, 100);
    const timer = window.setTimeout(() => {
      onAction({ type: "decline-aoo", actorId: reactor.id });
    }, 2500);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [pending?.reactorId, pending?.moverId, animating, canReact, reactor?.id]);

  const highlights =
    mode === "move"
      ? legal
          .filter((a) => a.type === "move" || a.type === "five-foot-step")
          .map((a) => a.destination)
          .filter((p): p is Position => Boolean(p))
      : [];

  function tryMove(pos: Position): boolean {
    if (!playerTurn) return false;
    const step = legal.find(
      (a) =>
        a.type === "five-foot-step" &&
        a.destination?.x === pos.x &&
        a.destination?.y === pos.y,
    );
    const move = legal.find(
      (a) =>
        a.type === "move" && a.destination?.x === pos.x && a.destination?.y === pos.y,
    );
    if (step) {
      onAction(step);
      return true;
    }
    if (move) {
      onAction(move);
      return true;
    }
    return false;
  }

  function handleSquare(pos: Position) {
    if (mode !== "move") return;
    tryMove(pos);
  }

  function handleToken(id: string) {
    if (!playerTurn || !actor) return;
    if (mode === "cast" && spellId) {
      const cast = legal.find(
        (a) => a.type === "cast" && a.spellId === spellId && a.targetId === id,
      );
      if (cast) onAction(cast);
      return;
    }
    const attack = legal.find((a) => a.type === "attack" && a.targetId === id);
    const charge = legal.find((a) => a.type === "charge" && a.targetId === id);
    if (attack) onAction(attack);
    else if (charge) onAction(charge);
  }

  const spells = actor?.spells.filter((s) => s.remaining > 0) ?? [];
  const turnLabel =
    combat.status !== "active"
      ? combat.status === "party_won"
        ? "O grupo venceu"
        : "O grupo caiu"
      : busy || (actor && actor.team === "monsters")
        ? `Turno de ${actor?.name ?? "monstro"}`
        : actor
          ? `Sua vez — ${actor.name}`
          : "Aguardando";
  const canMove = legal.some((a) => a.type === "move" || a.type === "five-foot-step");
  const canAttack = legal.some((a) => a.type === "attack" || a.type === "charge");
  const turnHint = pending
    ? canReact
      ? "Clique em Ataque de oportunidade antes que o tempo acabe"
      : "Aguardando reação de ataque de oportunidade"
    : animating
      ? "Movimento em andamento"
      : !playerTurn
        ? "Os monstros estão agindo"
        : canMove
          ? "Arraste a miniatura até um quadrado verde"
          : canAttack
            ? "Clique em Atacar e depois no inimigo"
            : "Encerre o turno quando terminar";

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[1fr_320px]">
      <section>
        <h1 className="mb-2 text-2xl text-[#d4a054]">{title}</h1>
        <div
          className={`mb-4 rounded-xl border px-4 py-3 ${
            playerTurn
              ? "border-[#d4a054] bg-[#2a2114]"
              : "border-[#6b2a2a] bg-[#241414]"
          }`}
        >
          <p className="text-lg text-[#f3e6d0]">{turnLabel}</p>
          <p className="text-sm text-[#b9a48a]">
            Etapa {stage} · Rodada {combat.round}
            {` · ${turnHint}`}
          </p>
        </div>
        <ol className="mb-3 flex flex-wrap gap-2">
          {combat.initiative.map((entry) => {
            const unit = combat.combatants.find((c) => c.id === entry.id);
            if (!unit || unit.conditions.includes("dead") || unit.hp <= -10) return null;
            const active = actor?.id === unit.id;
            return (
              <li
                key={entry.id}
                className={`rounded-full px-3 py-1 text-xs ${
                  active
                    ? "bg-[#d4a054] text-[#1a120e]"
                    : unit.team === "party"
                      ? "bg-[#1d4560] text-[#f3e6d0]"
                      : "bg-[#5c1f1f] text-[#f3e6d0]"
                }`}
              >
                {unit.name} · {entry.total}
              </li>
            );
          })}
        </ol>
        <div className="relative max-w-full overflow-x-auto">
          <ArenaBoard3D
            combat={combat}
            selectedId={actor?.id}
            currentId={actor?.id}
            highlights={highlights}
            canDragCurrent={playerTurn && mode === "move" && !animating}
            fx={fx}
            onSquare={handleSquare}
            onToken={handleToken}
            onDrop={tryMove}
            onAnimatingChange={setAnimating}
            onFxDone={handleFxDone}
          />
          {dice && diceResults.length > 0 && (
            <div className="pointer-events-none absolute left-2 top-2 z-10 w-[300px]">
              <div className="h-[300px] w-[300px]">
                <Dice3D results={diceResults} />
              </div>
              <div className="rounded-xl border border-[#d4a054] bg-[#1a120e]/88 px-3 py-2 text-center shadow-xl">
                <p className="text-2xl font-semibold text-[#f0c36a]">{dice.rolls?.[0]}</p>
                <p className="text-sm text-[#f3e6d0]">{dice.message}</p>
              </div>
            </div>
          )}
        </div>
      </section>
      <aside className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
        <div className="flex flex-wrap gap-2">
          <button
            className={`rounded px-3 py-1 text-sm ${mode === "move" ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c]"}`}
            onClick={() => setMode("move")}
          >
            Mover
          </button>
          <button
            className={`rounded px-3 py-1 text-sm ${mode === "attack" ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c]"}`}
            onClick={() => setMode("attack")}
          >
            Atacar
          </button>
          <button
            className={`rounded px-3 py-1 text-sm ${mode === "cast" ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c]"}`}
            onClick={() => setMode("cast")}
          >
            Magia
          </button>
        </div>
        {pending && canReact && reactor && !animating && (
          <div className="space-y-2 rounded-lg border border-[#c45c26] bg-[#2a1810] p-3">
            <p className="text-sm text-[#f0c36a]">
              {reactor.name} pode atacar {combat.combatants.find((c) => c.id === pending.moverId)?.name}.
            </p>
            <p className="text-xs text-[#b9a48a]">
              Janela: {(aooLeftMs / 1000).toFixed(1)}s
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded bg-[#c45c26] px-3 py-1 text-sm text-white"
                onClick={() =>
                  onAction({ type: "aoo", actorId: reactor.id, targetId: pending.moverId })
                }
              >
                Ataque de oportunidade
              </button>
              <button
                className="rounded bg-[#3a2a1c] px-3 py-1 text-sm"
                onClick={() => onAction({ type: "decline-aoo", actorId: reactor.id })}
              >
                Deixar passar
              </button>
            </div>
          </div>
        )}
        {playerTurn && actor && !animating && (
          <div className="flex flex-wrap gap-2">
            {legal.some((a) => a.type === "total-defense") && (
              <button
                className="rounded bg-[#3a2a1c] px-3 py-1 text-sm"
                onClick={() => onAction({ type: "total-defense", actorId: actor.id })}
              >
                Defesa total
              </button>
            )}
            <button
              className="rounded bg-[#c45c26] px-3 py-1 text-sm text-white"
              onClick={() => onAction({ type: "end-turn", actorId: actor.id })}
            >
              Encerrar turno
            </button>
          </div>
        )}
        {mode === "cast" && playerTurn && (
          <div className="space-y-1 text-sm">
            {spells.map((spell) => (
              <button
                key={spell.id}
                className={`block w-full rounded px-2 py-1 text-left ${
                  spellId === spell.id ? "bg-[#c45c26]" : "bg-[#3a2a1c]"
                }`}
                onClick={() => {
                  setSpellId(spell.id);
                  const self = legal.find(
                    (a) => a.type === "cast" && a.spellId === spell.id && a.targetId === actor?.id,
                  );
                  if (self && getSpell(spell.id).target === "self") onAction(self);
                }}
              >
                {getSpell(spell.id).name}
              </button>
            ))}
          </div>
        )}
        <div>
          <h2 className="text-[#d4a054]">Grupo</h2>
          <ul className="mt-2 space-y-1 text-sm text-[#b9a48a]">
            {builds.map((build) => (
              <li key={build.id}>
                {build.name} nv{build.level} · {build.xp} XP
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-[#d4a054]">Registro</h2>
          <ol className="mt-2 max-h-64 space-y-1 overflow-auto text-xs text-[#b9a48a]">
            {combat.log.slice(-30).map((entry, index) => (
              <li
                key={`${entry.type}-${index}`}
                className={
                  entry.type === "turn" || entry.type === "round"
                    ? "font-semibold text-[#d4a054]"
                    : entry.type === "hit"
                      ? "text-[#f0c36a]"
                      : entry.type === "miss"
                        ? "text-[#c9b8a0]"
                        : undefined
                }
              >
                {entry.rolls?.length ? `🎲 ${entry.message}` : entry.message}
              </li>
            ))}
          </ol>
        </div>
        {combat.status !== "active" && (
          <div className="rounded-lg bg-[#1a120e] p-3">
            <p className="text-[#d4a054]">
              {combat.status === "party_won" ? "Vitória do grupo." : "O grupo caiu."}
            </p>
            {combat.status === "party_won" && onNextStage && (
              <button
                className="mt-3 rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
                onClick={onNextStage}
              >
                Próxima etapa
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
