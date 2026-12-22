"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatSpeed } from "@/lib/game/labels";
import { remainingMoveFeet, swapCost } from "@/lib/rules/combat/engine";
import { getCatalogItem } from "@/lib/data/srd";
import { getSpell } from "@/lib/rules/spells/catalog";
import { stanceCap } from "@/lib/rules/combat/feats";
import type { CombatAction, Combatant } from "@/lib/rules/types";
import { BottomSheet } from "./BottomSheet";

export type AttackChoice = "normal" | "full" | "rapid-shot" | "manyshot" | "whirlwind";

const ATTACK_CHOICES: { id: AttackChoice; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "full", label: "Total" },
  { id: "rapid-shot", label: "Tiro Rápido" },
  { id: "manyshot", label: "Tiro Múltiplo" },
  { id: "whirlwind", label: "Giratório" },
];

export function attackChoiceAvailable(legal: CombatAction[], choice: AttackChoice): boolean {
  if (choice === "normal") {
    return legal.some((action) => (action.type === "attack" && !action.style) || action.type === "charge");
  }
  if (choice === "manyshot") return legal.some((action) => action.type === "attack" && action.style === "manyshot");
  if (choice === "full") return legal.some((action) => action.type === "full-attack" && !action.style);
  return legal.some((action) => action.type === "full-attack" && action.style === choice);
}

export function matchesAttackChoice(action: CombatAction, choice: AttackChoice, targetId?: string): boolean {
  if (targetId && action.targetId !== targetId) return false;
  if (choice === "normal") return (action.type === "attack" && !action.style) || action.type === "charge";
  if (choice === "manyshot") return action.type === "attack" && action.style === "manyshot";
  if (choice === "full") return action.type === "full-attack" && !action.style;
  return action.type === "full-attack" && action.style === choice;
}

const FACE_SEND_MS = 180;

const MODES = [
  ["move", "Mover", "M"],
  ["attack", "Atacar", "A"],
  ["cast", "Magia", "G"],
] as const;

function normalizeFacing(value: number): number {
  return ((value % 360) + 360) % 360;
}

function swapLabel(actor: Combatant | null, action: CombatAction): string {
  const name = getCatalogItem(action.itemId)?.name ?? action.itemId ?? "Arma";
  if (!actor) return name;
  const current = getCatalogItem(actor.weaponItemId)?.name ?? "arma";
  const onGround = actor.droppedWeapons?.some((weapon) => weapon.itemId === action.itemId);
  const verb = onGround
    ? `pegar ${name.toLowerCase()}`
    : action.drop
      ? `largar ${current.toLowerCase()}`
      : `guardar ${current.toLowerCase()}`;
  const cost = swapCost(actor, action.itemId, Boolean(action.drop));
  const pace = cost.stillAttacks ? "ainda ataca" : "gasta o turno";
  return `${name} · ${verb} · ${pace}`;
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
  title,
  special = false,
  phone,
  disabled,
  onClick,
}: {
  label: string;
  hotkey?: string;
  title?: string;
  special?: boolean;
  phone: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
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
  attackChoice = "normal",
  defensiveCast = false,
  onTarget,
  onMode,
  onSpell,
  onAction,
  onPreviewFacing,
  onAttackChoice,
  onDefensiveCast,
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
  attackChoice?: AttackChoice;
  defensiveCast?: boolean;
  onTarget?: (id: string) => void;
  onMode: (mode: "move" | "attack" | "cast") => void;
  onSpell: (id: string) => void;
  onAction: (action: CombatAction) => void;
  onPreviewFacing?: (facing: number | null) => void;
  onAttackChoice?: (choice: AttackChoice) => void;
  onDefensiveCast?: (value: boolean) => void;
}) {
  const [spellsOpen, setSpellsOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [grappleOpen, setGrappleOpen] = useState(false);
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
      if (key === "s") {
        const escape = legal.find((action) => action.type === "grapple-escape");
        if (escape) onAction(escape);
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
  const escapeGrapple = legal.find(
    (action) => action.type === "grapple-escape" && action.escapeMethod === "grapple",
  );
  const escapeArtist = legal.find(
    (action) => action.type === "grapple-escape" && action.escapeMethod === "escape-artist",
  );
  const escapeStrength = legal.find(
    (action) => action.type === "grapple-escape" && action.escapeMethod === "strength",
  );
  const grappleDamages = legal.filter((action) => action.type === "grapple-damage");
  const grappleReleases = legal.filter((action) => action.type === "grapple-release");
  const grappleStarts = legal.filter((action) => action.type === "grapple-start");
  const isActorGrappled = Boolean(actor?.conditions.includes("grappled"));
  const canMoveLegal = legal.some((a) => a.type === "move" || a.type === "five-foot-step");
  const canCastLegal = legal.some((a) => a.type === "cast");
  const chip = { phone, disabled };
  const attackChoices = ATTACK_CHOICES.filter((choice) => attackChoiceAvailable(legal, choice.id));
  const powerNow = actor?.powerAttack ?? 0;
  const expertiseNow = actor?.combatExpertise ?? 0;
  const powerMax = actor?.bab ?? 0;
  const expertiseMax = actor ? stanceCap(actor.bab) : 0;
  const canDefensive = legal.some((action) => action.type === "cast" && action.defensive);
  const stanceButton = (label: string, onClick: () => void, active = false) => (
    <button
      type="button"
      disabled={disabled}
      className={`rounded-xl px-3 text-sm ${phone ? "h-11 shrink-0" : "py-2"} ${
        active ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c]"
      }`}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const stanceControls = actor && (
    <>
      {can("power-attack") && (
        <>
          {stanceButton("Poder −", () =>
            onAction({ type: "power-attack", actorId: actor.id, amount: Math.max(0, powerNow - 1) }),
          )}
          {stanceButton(
            `Poderoso ${powerNow}`,
            () =>
              onAction({
                type: "power-attack",
                actorId: actor.id,
                amount: powerNow >= powerMax ? 0 : powerNow + 1,
              }),
            powerNow > 0,
          )}
          {stanceButton("Poder +", () =>
            onAction({ type: "power-attack", actorId: actor.id, amount: Math.min(powerMax, powerNow + 1) }),
          )}
        </>
      )}
      {can("combat-expertise") && (
        <>
          {stanceButton("Esp. −", () =>
            onAction({ type: "combat-expertise", actorId: actor.id, amount: Math.max(0, expertiseNow - 1) }),
          )}
          {stanceButton(
            `Especialização ${expertiseNow}`,
            () =>
              onAction({
                type: "combat-expertise",
                actorId: actor.id,
                amount: expertiseNow >= expertiseMax ? 0 : expertiseNow + 1,
              }),
            expertiseNow > 0,
          )}
          {stanceButton("Esp. +", () =>
            onAction({
              type: "combat-expertise",
              actorId: actor.id,
              amount: Math.min(expertiseMax, expertiseNow + 1),
            }),
          )}
        </>
      )}
    </>
  );
  const styleControls =
    mode === "attack" && attackChoices.length > 1
      ? attackChoices.map((choice) => (
          <span key={choice.id}>
            {stanceButton(choice.label, () => onAttackChoice?.(choice.id), attackChoice === choice.id)}
          </span>
        ))
      : null;
  const defensiveControl =
    mode === "cast" && canDefensive
      ? stanceButton("Na defensiva", () => onDefensiveCast?.(!defensiveCast), defensiveCast)
      : null;

  const modeButtons = MODES.map(([id, label, hotkey]) => {
    const modeBlocked =
      isActorGrappled &&
      ((id === "move" && !canMoveLegal) || (id === "cast" && !canCastLegal));
    const blockedReason =
      modeBlocked && id === "move"
        ? "Bloqueado: agarrado (use Soltar-se antes de se mover)"
        : modeBlocked && id === "cast"
          ? "Bloqueado: agarrado (magias com gestos ou voz bloqueados)"
          : undefined;
    return (
      <button
        key={id}
        type="button"
        disabled={disabled || modeBlocked}
        title={blockedReason}
        className={`rounded-xl text-sm ${phone ? "h-14 font-semibold" : "px-3 py-2"} ${
          modeBlocked
            ? "cursor-not-allowed bg-[#2a1f16] text-[#8d7a64] opacity-55"
            : mode === id
              ? "bg-[#c45c26] text-white"
              : "bg-[#3a2a1c]"
        }`}
        onClick={() => {
          onMode(id);
          if (id === "cast") setSpellsOpen((value) => (phone ? true : !value));
        }}
      >
        {label} {!phone && <span className="text-[10px] opacity-70">{hotkey}</span>}
      </button>
    );
  });
  const extraButtons = actor && (
    <>
      {escapeGrapple && (
        <ExtraButton
          {...chip}
          special
          label="Soltar-se"
          hotkey="S"
          title="Ação padrão · Teste oposto de Agarrar para se libertar"
          onClick={() => onAction(escapeGrapple)}
        />
      )}
      {escapeArtist && (
        <ExtraButton
          {...chip}
          special
          label="Arte da Fuga"
          title="Ação padrão · Teste oposto de Arte da Fuga (com bônus e penalidade de armadura reais)"
          onClick={() => onAction(escapeArtist)}
        />
      )}
      {escapeStrength && (
        <ExtraButton
          {...chip}
          special
          label="Soltar-se (Força CD 16)"
          hotkey="S"
          title="Ação padrão · Teste de Força CD 16 para romper o adesivo"
          onClick={() => onAction(escapeStrength)}
        />
      )}
      {grappleDamages.length > 0 && (
        <ExtraButton
          {...chip}
          special
          label="Dano no agarrar"
          title="Ação padrão · Teste oposto de Agarrar para causar dano ou constrição"
          onClick={() => onAction(grappleDamages[0]!)}
        />
      )}
      {grappleReleases.length > 0 && (
        <ExtraButton
          {...chip}
          label="Largar"
          title="Ação livre · Solta o alvo agarrado sem causar dano extra"
          onClick={() => onAction(grappleReleases[0]!)}
        />
      )}
      {grappleStarts.length > 0 && (
        <ExtraButton
          {...chip}
          label="Agarrar"
          title="Ação padrão · Inicia manobra de Agarrar (ataque de toque + teste oposto)"
          onClick={() => {
            if (grappleStarts.length === 1) onAction(grappleStarts[0]!);
            else setGrappleOpen((value) => !value);
          }}
        />
      )}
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
          title="Ação de movimento · Levanta da condição Caído (pode provocar AoO)"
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
  const grappleTargetList = (
    <>
      {grappleStarts.map((action) => (
        <button
          key={action.targetId}
          type="button"
          className={`block w-full rounded text-left text-sm ${phone ? "mb-2 min-h-12 px-4" : "px-2 py-1"} bg-[#3a2a1c]`}
          onClick={() => {
            onAction(action);
            setGrappleOpen(false);
          }}
        >
          Agarrar {targets.find((target) => target.id === action.targetId)?.name ?? action.targetId}
        </button>
      ))}
    </>
  );
  const swapList = (
    <>
      {swaps.map((action) => (
        <button
          key={`${action.itemId}:${action.drop ? "drop" : "sheathe"}`}
          type="button"
          className={`block w-full rounded text-left text-sm ${phone ? "mb-2 min-h-12 px-4" : "px-2 py-1"} bg-[#3a2a1c]`}
          onClick={() => {
            onAction(action);
            setSwapOpen(false);
          }}
        >
          {swapLabel(actor, action)}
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
            {stanceControls}
            {styleControls}
            {defensiveControl}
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
        {grappleOpen && grappleStarts.length > 0 && !disabled && (
          <BottomSheet title="Agarrar alvo" onClose={() => setGrappleOpen(false)}>
            {grappleTargetList}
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
        {stanceControls}
        {styleControls}
        {defensiveControl}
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
      {grappleOpen && grappleStarts.length > 0 && (
        <div className="pointer-events-auto w-64 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/90 p-2 shadow-2xl">
          {grappleTargetList}
        </div>
      )}
      <p className="rounded-full bg-[#1a120e]/70 px-3 py-1 text-xs text-[#b9a48a]">{hint}</p>
    </div>
  );
}
