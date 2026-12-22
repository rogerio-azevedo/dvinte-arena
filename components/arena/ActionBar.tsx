"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatSpeed } from "@/lib/game/labels";
import { remainingMoveFeet } from "@/lib/rules/combat/engine";
import { getCatalogItem } from "@/lib/data/srd";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { CombatAction, Combatant } from "@/lib/rules/types";
import { BottomSheet } from "./BottomSheet";

const FACE_SEND_MS = 180;

const MODES = [
  ["move", "Mover", "M"],
  ["attack", "Atacar", "A"],
  ["cast", "Magia", "G"],
] as const;

function normalizeFacing(value: number): number {
  return ((value % 360) + 360) % 360;
}

function readySpells(actor: Combatant | null): { id: string; remaining: number }[] {
  if (!actor) return [];
  const grouped = new Map<string, number>();
  for (const spell of actor.spells) {
    grouped.set(spell.id, (grouped.get(spell.id) ?? 0) + spell.remaining);
  }
  return [...grouped]
    .filter(([id, remaining]) => {
      if (actor.spellcasting === "spontaneous") {
        try {
          const level = getSpell(id).level;
          return actor.spellSlots.some((slot) => slot.level === level && slot.remaining > 0);
        } catch {
          return false;
        }
      }
      return remaining > 0;
    })
    .map(([id, remaining]) => ({ id, remaining }));
}

function ExtraButton({
  label,
  hotkey,
  special = false,
  phone,
  disabled,
  onClick,
}: {
  label: string;
  hotkey?: string;
  special?: boolean;
  phone: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={`rounded-xl px-3 text-sm ${phone ? "h-11 shrink-0" : "py-2"} ${
        special ? "bg-[#8a2a1c] text-white" : "bg-[#3a2a1c]"
      }`}
      onClick={onClick}
    >
      {label}
      {hotkey && !phone && <span className="text-[10px] opacity-70"> {hotkey}</span>}
    </button>
  );
}

export function ActionBar({
  actor,
  mode,
  spellId,
  legal,
  hint,
  result,
  disabled,
  hotkeysEnabled = true,
  phone = false,
  targets = [],
  onTarget,
  onMode,
  onSpell,
  onAction,
  onPreviewFacing,
}: {
  actor: Combatant | null;
  mode: "move" | "attack" | "cast";
  spellId: string | null;
  legal: CombatAction[];
  hint: string;
  /** Phone only: takes the hint's place while the dice are being read. */
  result?: ReactNode;
  disabled: boolean;
  hotkeysEnabled?: boolean;
  phone?: boolean;
  targets?: { id: string; name: string }[];
  onTarget?: (id: string) => void;
  onMode: (mode: "move" | "attack" | "cast") => void;
  onSpell: (id: string) => void;
  onAction: (action: CombatAction) => void;
  onPreviewFacing?: (facing: number | null) => void;
}) {
  const [spellsOpen, setSpellsOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const spells = readySpells(actor);
  const pendingFacing = useRef<number | null>(null);
  const faceTimer = useRef<number | null>(null);
  const actorId = actor?.id;
  const actorFacing = actor?.facing ?? 0;

  useEffect(() => {
    pendingFacing.current = null;
    if (faceTimer.current !== null) {
      window.clearTimeout(faceTimer.current);
      faceTimer.current = null;
    }
    onPreviewFacing?.(null);
  }, [actorId, onPreviewFacing]);

  useEffect(() => {
    return () => {
      if (faceTimer.current !== null) window.clearTimeout(faceTimer.current);
    };
  }, []);

  function rotate(delta: number) {
    if (!actor || disabled) return;
    const next = normalizeFacing((pendingFacing.current ?? actorFacing) + delta);
    pendingFacing.current = next;
    onPreviewFacing?.(next);
    if (faceTimer.current !== null) window.clearTimeout(faceTimer.current);
    faceTimer.current = window.setTimeout(() => {
      const facing = pendingFacing.current;
      pendingFacing.current = null;
      faceTimer.current = null;
      if (facing === null) return;
      onAction({ type: "face", actorId: actor.id, facing });
    }, FACE_SEND_MS);
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!hotkeysEnabled || disabled || !actor) return;
      const key = event.key.toLowerCase();
      if (key === "m") onMode("move");
      if (key === "a") onMode("attack");
      if (key === "g") {
        onMode("cast");
        setSpellsOpen(true);
      }
      if (key === "d" && legal.some((action) => action.type === "total-defense")) {
        onAction({ type: "total-defense", actorId: actor.id });
      }
      if (key === "l" && legal.some((action) => action.type === "stand-up")) {
        onAction({ type: "stand-up", actorId: actor.id });
      }
      if (key === "q" || key === "e") {
        const delta = key === "q" ? -45 : 45;
        const next = normalizeFacing((pendingFacing.current ?? actorFacing) + delta);
        pendingFacing.current = next;
        onPreviewFacing?.(next);
        if (faceTimer.current !== null) window.clearTimeout(faceTimer.current);
        faceTimer.current = window.setTimeout(() => {
          const facing = pendingFacing.current;
          pendingFacing.current = null;
          faceTimer.current = null;
          if (facing === null) return;
          onAction({ type: "face", actorId: actor.id, facing });
        }, FACE_SEND_MS);
      }
      if (key === "enter") onAction({ type: "end-turn", actorId: actor.id });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actor, actorFacing, disabled, hotkeysEnabled, legal, onAction, onMode, onPreviewFacing]);

  const can = (type: CombatAction["type"]) => legal.some((action) => action.type === type);
  const layOnHands = legal.find((action) => action.type === "lay-on-hands");
  const swaps = legal.filter((action) => action.type === "swap-weapon");
  const items = legal.filter((action) => action.type === "use-item");
  const chip = { phone, disabled };

  const modeButtons = MODES.map(([id, label, hotkey]) => (
    <button
      key={id}
      type="button"
      disabled={disabled}
      className={`rounded-xl text-sm ${phone ? "h-14 font-semibold" : "px-3 py-2"} ${
        mode === id ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c]"
      }`}
      onClick={() => {
        onMode(id);
        if (id === "cast") setSpellsOpen((value) => (phone ? true : !value));
      }}
    >
      {label} {!phone && <span className="text-[10px] opacity-70">{hotkey}</span>}
    </button>
  ));
  const extraButtons = actor && (
    <>
      {can("rage") && (
        <ExtraButton {...chip} special label="Fúria" onClick={() => onAction({ type: "rage", actorId: actor.id })} />
      )}
      {can("smite") && (
        <ExtraButton
          {...chip}
          special
          label="Destruir o Mal"
          onClick={() => onAction({ type: "smite", actorId: actor.id })}
        />
      )}
      {layOnHands && (
        <ExtraButton {...chip} special label="Cura pelas Mãos" onClick={() => onAction(layOnHands)} />
      )}
      {can("stand-up") && (
        <ExtraButton
          {...chip}
          special
          label="Levantar"
          hotkey="L"
          onClick={() => onAction({ type: "stand-up", actorId: actor.id })}
        />
      )}
      <ExtraButton {...chip} label={phone ? "Girar ↺" : "Girar"} hotkey="Q" onClick={() => rotate(-45)} />
      <ExtraButton {...chip} label={phone ? "Girar ↻" : "Girar"} hotkey="E" onClick={() => rotate(45)} />
      {can("total-defense") && (
        <ExtraButton
          {...chip}
          label="Defesa total"
          hotkey="D"
          onClick={() => onAction({ type: "total-defense", actorId: actor.id })}
        />
      )}
      {swaps.length > 0 && (
        <ExtraButton {...chip} label="Trocar arma" onClick={() => setSwapOpen((value) => !value)} />
      )}
      {items.length > 0 && (
        <ExtraButton {...chip} label="Itens" onClick={() => setItemsOpen((value) => !value)} />
      )}
    </>
  );
  const swapList = (
    <>
      {swaps.map((action) => (
        <button
          key={action.itemId}
          type="button"
          className={`block w-full rounded text-left text-sm ${phone ? "mb-2 min-h-12 px-4" : "px-2 py-1"} bg-[#3a2a1c]`}
          onClick={() => {
            onAction(action);
            setSwapOpen(false);
          }}
        >
          {getCatalogItem(action.itemId)?.name ?? action.itemId}
        </button>
      ))}
    </>
  );
  const itemChoices = items.filter(
    (action, index, list) => list.findIndex((other) => other.itemId === action.itemId && other.targetId === action.targetId) === index,
  );
  const itemList = (
    <>
      {itemChoices.map((action) => (
        <button
          key={`${action.itemId}:${action.targetId}`}
          type="button"
          className={`block w-full rounded text-left text-sm ${phone ? "mb-2 min-h-12 px-4" : "px-2 py-1"} bg-[#3a2a1c]`}
          onClick={() => {
            onAction(action);
            setItemsOpen(false);
          }}
        >
          {getCatalogItem(action.itemId)?.name ?? action.itemId}
          {action.targetId && action.targetId !== actor?.id
            ? ` · ${targets.find((target) => target.id === action.targetId)?.name ?? action.targetId}`
            : ""}
        </button>
      ))}
    </>
  );
  const budget = actor && (
    <div className="flex shrink-0 gap-1 text-[10px] text-[#b9a48a]">
      <span className={remainingMoveFeet(actor) < 5 ? "opacity-40" : ""}>
        Mov {formatSpeed(remainingMoveFeet(actor))}
      </span>
      <span className={actor.usedStandard ? "opacity-40" : ""}>Pad</span>
      <span className={actor.fiveFootStepUsed ? "opacity-40" : ""}>Passo</span>
    </div>
  );
  const spellList = (
    <>
      {spells.length === 0 && <p className="px-2 py-1 text-xs text-[#b9a48a]">Sem magias prontas.</p>}
      {spells.map((spell) => (
        <button
          key={spell.id}
          type="button"
          className={`block w-full rounded text-left text-sm ${phone ? "mb-2 min-h-12 px-4" : "px-2 py-1"} ${
            spellId === spell.id ? "bg-[#c45c26]" : "bg-[#3a2a1c]"
          }`}
          onClick={() => {
            onSpell(spell.id);
            if (phone) setSpellsOpen(false);
          }}
        >
          {getSpell(spell.id).name} · {spell.remaining}
        </button>
      ))}
    </>
  );
  const endTurn = () => actor && onAction({ type: "end-turn", actorId: actor.id });

  if (phone) {
    return (
      <div className="px-2 pb-2">
        <div className="flex min-h-8 items-center justify-between gap-2 px-1 text-xs text-[#b9a48a]">
          {result ?? (
            <>
              <p>{hint}</p>
              {budget}
            </>
          )}
        </div>
        <div className={disabled ? "opacity-45" : ""}>
          <div className="mb-2 flex h-11 gap-2 overflow-x-auto [scrollbar-width:none]">
            {targets.map((target) => (
              <button
                key={target.id}
                type="button"
                disabled={disabled}
                className="h-11 shrink-0 rounded-xl border border-[#e08a7a]/60 bg-[#5c1f1f] px-4 text-sm text-white"
                onClick={() => onTarget?.(target.id)}
              >
                {target.name}
              </button>
            ))}
            {extraButtons}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {modeButtons}
            <button
              type="button"
              disabled={disabled}
              className="h-14 rounded-xl border border-[#c45c26] text-sm font-semibold text-[#f0c36a]"
              onClick={endTurn}
            >
              Encerrar
            </button>
          </div>
        </div>
        {spellsOpen && mode === "cast" && !disabled && (
          <BottomSheet title="Magias" onClose={() => setSpellsOpen(false)}>
            {spellList}
          </BottomSheet>
        )}
        {swapOpen && !disabled && (
          <BottomSheet title="Trocar arma" onClose={() => setSwapOpen(false)}>
            {swapList}
          </BottomSheet>
        )}
        {itemsOpen && !disabled && (
          <BottomSheet title="Itens" onClose={() => setItemsOpen(false)}>
            {itemList}
          </BottomSheet>
        )}
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2">
      <div
        className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/80 px-3 py-2 shadow-2xl backdrop-blur-md ${
          disabled ? "opacity-55" : ""
        }`}
      >
        {modeButtons}
        {extraButtons}
        {actor && (
          <button
            type="button"
            disabled={disabled}
            className="rounded-xl bg-[#c45c26] px-3 py-2 text-sm text-white"
            onClick={endTurn}
          >
            Encerrar turno
          </button>
        )}
        {budget}
      </div>
      {spellsOpen && mode === "cast" && (
        <div className="pointer-events-auto w-64 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/90 p-2 shadow-2xl">
          {spellList}
        </div>
      )}
      {swapOpen && (
        <div className="pointer-events-auto w-64 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/90 p-2 shadow-2xl">
          {swapList}
        </div>
      )}
      {itemsOpen && (
        <div className="pointer-events-auto w-64 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/90 p-2 shadow-2xl">
          {itemList}
        </div>
      )}
      <p className="rounded-full bg-[#1a120e]/70 px-3 py-1 text-xs text-[#b9a48a]">{hint}</p>
    </div>
  );
}
