"use client";
import { MassCastPicker } from "./MassCastPicker";
import { useMassCastSelection,type MassCastSelection } from "./useMassCastSelection";
import { NaturalManeuverControls, type useNaturalManeuverControls } from "./NaturalManeuverControls";
import { mercifulActive } from "@/lib/rules/equipment-property-runtime/weapon-v9-runtime";
import { ELEMENT_COMMAND_LABEL,isElementCommandProperty } from "@/lib/rules/equipment-property-runtime/weapon-property-state";
import { effectiveBab } from "@/lib/rules/base-attack";

import { metamagicCost, validateDivineMetamagic, type DurationMetamagic } from "@/lib/rules/spells/metamagic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatSpeed } from "@/lib/game/labels";
import {
  canUseAttackWhileProne,
  moveActionRemainingFeet,
  remainingMoveFeet,
  swapCost,
  type FlightSquarePreview,
  type MoveSquarePreview,
} from "@/lib/rules/combat/engine";
import { MovePreviewHud } from "./MovePreviewHud";
import type { FlightStallWarning } from "./FlightControls";
import { computeFlightFallDamageDice, combatantRelativeAltitudeFeet, hasFeatherFallActive } from "@/lib/rules/flight";
import { previewWildShapeImpact, type FallImpactFootprint } from "@/lib/rules/combat/fall-impact";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { getCatalogItem } from "@/lib/data/srd";
import { canPayAbilityDamageCost, combatantHasNoConScore, effectiveAbilityScoreDetailed } from "@/lib/rules/ability-damage";
import { getVestige } from "@/lib/rules/binder";
import { getSpell, type SpellTarget } from "@/lib/rules/spells/catalog";
import { SPELL_LIST_PT } from "@/lib/data/compendium/glossary";
import {
  ENERGY_PROTECTION_LABEL_PT,
  ENERGY_PROTECTION_TYPES,
  spellImmunityMaxCount,
} from "@/lib/rules/spells/p1a-rules";
import { hasFeat, stanceCap } from "@/lib/rules/combat/feats";
import {
  getWarlockInvocation,
  hellfireBlastExtraDice,
  warlockEldritchBlastDice,
} from "@/lib/rules/warlock";
import {
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  getArmorDailyChargeState,
  getArmorOfDragonshapeVariant,
  listDragonshapeFormsForArmor,
  resolveArmorDragonshapeEnergyResistance,
} from "@/lib/rules/armor-dragonshape";
import {
  canCastSpellInCurrentForm,
  deriveTransformedAttacks,
  formatTransformationDurationPt,
  listEligibleTransformationForms,
} from "@/lib/rules/transformation";
import {
  canUseMultimorph,
  listMorphicWeaponOptions,
  morphicHealingConcentrationDc,
} from "@/lib/rules/warshaper";
import { MONSTERS } from "@/lib/data/srd/monsters";
import { ANIMAL_COMPANION_TRICKS } from "@/lib/rules/companions";
import { ANYSPELL_RULE_SPECS, ARCANE_LIST_LABEL_PT, isAnyspellSpellId } from "@/lib/rules/anyspell";
import { abilityModifier } from "@/lib/rules/character";
import {
  ABILITY_LABEL_PT,
  ALL_ABILITY_KEYS,
  getP1bMaxSpreadFeet,
  getP1bMaxTargets,
  isP1bMultiTargetSpell,
} from "@/lib/rules/spells/p1b-rules";
import { isP7WavesSpellId } from "@/lib/rules/spells/p7-control/runtime-ids";
import { P2_POINT_CAST_SPELL_IDS } from "@/lib/rules/spells/p2-rules";
import { P6_DAMAGE_FRIENDLY_FIRE_AREA_SPELL_IDS } from "@/lib/rules/spells/p6-damage/runtime-adapter";
import {FleshrakerAttackPrompt,type FleshrakerPrompt,type FleshrakerRequest} from "./FleshrakerAttackChoice";
import { isR2InflictMassSpellId } from "@/lib/rules/spells/r2-damage/specs";
import { spellMandatoryResourceBlockReason } from "@/lib/rules/spells/runtime-contract";
import type { Ability, AnyspellPreparationMeta, AttackSequenceSummary, ArenaMap, CombatAction, CombatState, Combatant, EnergyProtectionType, Size } from "@/lib/rules/types";
import { BottomSheet } from "./BottomSheet";

/** Each DMM preparation owns its own explicit multi-target selection. No cast
 * is dispatched by a target chip: the confirmation carries the exact slot,
 * chosen targetIds and DMM cost in one canonical action. */
function DivineMetamagicMassTargets({combat,actor,casts,entryId,spellId,meta,phone,disabled,defensive,onAction}: {
  combat:CombatState|null; actor:Combatant; casts:CombatAction[]; entryId:string;
  spellId:string; meta:DurationMetamagic; phone:boolean; disabled:boolean;
  defensive:boolean; onAction:(action:CombatAction)=>void;
}) {
  const {selection}=useMassCastSelection({combat,actor,legal:casts,
    visibleTargets:(combat?.combatants??[]).filter(c=>casts.some(a=>a.targetId===c.id)),
    enabled:!disabled,spellId,preparedEntryId:entryId,defensive});
  if(!selection)return <p className="text-[#b9a48a]">Seleção múltipla indisponível neste contexto.</p>;
  return <MassCastPicker selection={selection} phone={phone} disabled={disabled}
    onAction={action=>onAction({...action,preparedEntryId:entryId,metamagic:meta})}/>;
}

export interface SpellCastOptions {
  energyType?: EnergyProtectionType;
  targetWeaponId?: string;
  magicFangMode?: "single" | "all";
  spellImmunityIds?: string[];
  targetIds?: string[];
  restorationAbility?: Ability;
  restorationMode?: "cure-damage" | "dispel-penalty";
  cleanseChoice?: "blinded" | "deafened";
  blindnessDeafnessChoice?: "blinded" | "deafened";
  dispelMode?: "targeted" | "area";
}

const QUICK_IMMUNITY_SPELLS: readonly { id: string; label: string }[] = [
  { id: "magic-missile", label: "Mísseis Mágicos" },
  { id: "fireball", label: "Bola de Fogo" },
  { id: "lightning-bolt", label: "Relâmpago" },
  { id: "scorching-ray", label: "Raio Ardente" },
  { id: "hold-person", label: "Imobilizar Pessoa" },
  { id: "slow", label: "Lentidão" },
  { id: "inflict-light-wounds", label: "Infligir Leves" },
  { id: "sound-burst", label: "Explosão Sonora" },
];

const QUICK_GREATER_IMMUNITY_SPELLS: readonly { id: string; label: string }[] = [
  { id: "horrid-wilting", label: "Murchar Horrendo (8º)" },
  { id: "polar-ray", label: "Raio Polar (8º)" },
  { id: "sunburst", label: "Explosão Solar (8º)" },
  { id: "harm", label: "Doença Plena (6º)" },
  { id: "chain-lightning", label: "Relâmpago em Cadeia (6º)" },
  { id: "cone-of-cold", label: "Cone Glacial (5º)" },
  { id: "flame-strike", label: "Coluna de Chamas (5º)" },
  { id: "hold-monster", label: "Imobilizar Monstro (5º)" },
  { id: "fireball", label: "Bola de Fogo (3º)" },
  { id: "magic-missile", label: "Mísseis Mágicos (1º)" },
];

function formatSignedBonus(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

export type AttackChoice = "normal" | "full" | "rapid-shot" | "manyshot" | "whirlwind";

type DrawerKind = "spells" | "invocations" | "tactics" | "swap" | "items" | "transform";

const SIZE_LABEL_PT: Partial<Record<Size, string>> = {
  tiny: "Miúdo",
  small: "Pequeno",
  medium: "Médio",
  large: "Grande",
  huge: "Enorme",
};

const ATTACK_CHOICES: { id: AttackChoice; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "full", label: "Total" },
  { id: "rapid-shot", label: "Tiro Rápido" },
  { id: "manyshot", label: "Tiro Múltiplo" },
  { id: "whirlwind", label: "Giratório" },
];

const SPELL_TARGET_LABEL: Record<SpellTarget, string> = {
  self: "Próprio",
  ally: "Aliado",
  enemy: "Inimigo",
  area: "Área",
};

export function attackChoiceAvailable(legal: CombatAction[], choice: AttackChoice): boolean {
  if (choice === "normal") {
    return legal.some((action) => (action.type === "attack" && !action.style) || action.type === "charge");
  }
  if (choice === "manyshot") return legal.some((action) => action.type === "attack" && action.style === "manyshot");
  if (choice === "full") return legal.some((action) => action.type === "full-attack" && !action.style);
  return legal.some((action) => action.type === "full-attack" && action.style === choice);
}

export function matchesAttackChoice(
  action: CombatAction,
  choice: AttackChoice,
  targetId?: string,
  damageMode?: "lethal" | "nonlethal",
): boolean {
  if (targetId && action.targetId !== targetId) return false;
  if (damageMode && (action.damageMode ?? "lethal") !== damageMode) return false;
  if (choice === "normal") return (action.type === "attack" && !action.style) || action.type === "charge";
  if (choice === "manyshot") return action.type === "attack" && action.style === "manyshot";
  if (choice === "full") return action.type === "full-attack" && !action.style;
  return action.type === "full-attack" && action.style === choice;
}

/** A defensiva é compartilhada por magias e invocações Sp. */
export function canCastDefensively(legal: readonly CombatAction[]): boolean {
  return legal.some(action => Boolean(action.defensive) &&
    ["cast", "eldritch-blast", "eldritch-glaive", "warlock-invocation"].includes(action.type));
}

/** Retorna verdadeiro apenas para combatentes que realmente possuem conjuração ou magias na ficha. */
export function actorHasMagic(actor: Combatant | null): boolean {
  if (!actor) return false;
  const spells = actor.spells ?? [];
  const spellSlots = actor.spellSlots ?? [];
  if (spells.length > 0) return true;
  return actor.spellcasting !== "none" && spellSlots.some((slot) => slot.max > 0);
}

// These host-verified routes require an exact occurrence, even for targeting.
const EXACT_PREPARED_TARGET_SPELLS = new Set(["ray-of-exhaustion", "touch-of-idiocy", "enervation"]);

export interface ReadySpellEntry {
  id: string;
  /** Chave única da entrada (para Anyspell, usa `entryId` exato do slot de domínio). */
  entryKey?: string;
  preparedEntryId?: string;
  /** Equivalent ordinary occurrences for an exact-target host route. */
  exactPreparedGroupIds?: readonly string[];
  /** Ordinary self-cast requires choosing an occurrence before auto-casting. */
  explicitSelfSlot?: boolean;
  viaAnyspell?: AnyspellPreparationMeta;
  name: string;
  level: number;
  target: SpellTarget;
  remaining: number;
  spontaneous: boolean;
}

export function readySpells(actor: Combatant | null): ReadySpellEntry[] {
  if (!actor) return [];
  const preparedEntries = actor.preparedEntries ?? [];
  const anyspellEntries =
    actor.spellcasting !== "spontaneous"
      ? preparedEntries.filter((e) => Boolean(e.viaAnyspell || e.preparedMetamagic) && e.executable && !e.spent)
      : [];
  const anyspellCountById = new Map<string, number>();
  const entries: ReadySpellEntry[] = [];

  for (const entry of anyspellEntries) {
    let def;
    try {
      def = getSpell(entry.spellId);
    } catch {
      continue;
    }
    anyspellCountById.set(entry.spellId, (anyspellCountById.get(entry.spellId) ?? 0) + 1);
    entries.push({
      id: entry.spellId,
      entryKey: entry.entryId,
      preparedEntryId: entry.entryId,
      viaAnyspell: entry.viaAnyspell,
      name: entry.preparedMetamagic ? `${def.name} (${entry.preparedMetamagic.featId === "persistent-spell" ? "Persistente" : "Estendida"})` : def.name,
      level: entry.viaAnyspell?.arcaneCircle ?? entry.circle,
      target: def.target,
      remaining: 1,
      spontaneous: false,
    });
  }

  const grouped = new Map<string, number>();
  for (const spell of actor.spells ?? []) {
    grouped.set(spell.id, (grouped.get(spell.id) ?? 0) + spell.remaining);
  }
  const spellSlots = actor.spellSlots ?? [];
  for (const [id, preparedRemaining] of grouped) {
    let def;
    try {
      def = getSpell(id);
    } catch {
      continue;
    }
    if (actor.spellcasting === "spontaneous") {
      const usableSlots = spellSlots.filter((slot) => slot.level >= def.level && slot.remaining > 0);
      if (usableSlots.length === 0) continue;
      const exactSlot = usableSlots.find((slot) => slot.level === def.level);
      const remaining = exactSlot
        ? exactSlot.remaining
        : usableSlots.reduce((sum, slot) => sum + slot.remaining, 0);
      entries.push({
        id,
        entryKey: id,
        name: def.name,
        level: def.level,
        target: def.target,
        remaining,
        spontaneous: true,
      });
    } else {
      const nonAnyspellRemaining = Math.max(0, preparedRemaining - (anyspellCountById.get(id) ?? 0));
      if (nonAnyspellRemaining > 0) {
        const matchingNormalEntries = preparedEntries.filter(
          (e) => e.spellId === id && !e.spent && e.executable && !e.viaAnyspell && !e.preparedMetamagic,
        );
        // Personal spells cast immediately on selection. A grouped row would
        // silently spend the normal slot before the player can choose Domain.
        // Keep targeted spells grouped and special preparations separate as before.
        if (def.target === "self" && matchingNormalEntries.length > 1) {
          for (const [idx, entry] of matchingNormalEntries.entries()) {
            const source = entry.domainRestricted ? "Domínio" : "Normal";
            const list = SPELL_LIST_PT[entry.progressionId] ?? entry.progressionId;
            entries.push({
              id, entryKey: entry.entryId, preparedEntryId: entry.entryId,
              explicitSelfSlot: true,
              name: `${def.name} · ${source} ${entry.circle}º · ${list} (#${idx + 1})`,
              level: entry.circle, target: def.target, remaining: 1, spontaneous: false,
            });
          }
          continue;
        }
        if (EXACT_PREPARED_TARGET_SPELLS.has(id) && matchingNormalEntries.length > 0) {
          // Group only equivalent ordinary occurrences; distinct list/circle or
          // domain source must remain explicit. Anyspell/metamagic already have
          // their own rows and never join this group.
          const groups = new Map<string, typeof matchingNormalEntries>();
          for (const entry of matchingNormalEntries) {
            const key = JSON.stringify([entry.progressionId, entry.circle, entry.domainRestricted, entry.nativeDomainCircle ?? null]);
            groups.set(key, [...(groups.get(key) ?? []), entry]);
          }
          for (const group of groups.values()) {
            const first = group[0]!;
            const source = first.domainRestricted ? "Domínio" : "Normal";
            const list = SPELL_LIST_PT[first.progressionId] ?? first.progressionId;
            entries.push({ id, entryKey: first.entryId,
              exactPreparedGroupIds: group.map((e) => e.entryId),
              name: groups.size > 1 ? `${def.name} · ${source} ${first.circle}º · ${list}` : def.name,
              level: first.circle, target: def.target, remaining: group.length, spontaneous: false });
          }
          continue;
        }
        const circles = Array.from(new Set(matchingNormalEntries.map((e) => e.circle)));
        const displayLevel = circles.length === 1 ? circles[0]! : def.level;
        entries.push({
          id,
          entryKey: id,
          name: def.name,
          level: displayLevel,
          target: def.target,
          remaining: nonAnyspellRemaining,
          spontaneous: false,
        });
      }
    }
  }
  return entries.sort(
    (a, b) =>
      a.level - b.level ||
      a.name.localeCompare(b.name, "pt-BR") ||
      Number(Boolean(a.viaAnyspell)) - Number(Boolean(b.viaAnyspell)),
  );
}

/** The picker groups ordinary copies for readability; an explicitly selected
 * occurrence still belongs to the actor's authoritative prepared entries. For
 * Mass Inflict we also bind the default occurrence (normal before domain), so
 * the multi-target action always carries the slot shown by the selector.
 * Spontaneous casts and legacy builds without entries keep the engine fallback.
 */
export function resolveReadyPreparedEntryId(
  actor: Combatant | null,
  spellId: string | null,
  requestedEntryId: string | null,
): string | null {
  if (!actor || !spellId || actor.spellcasting === "spontaneous") return null;
  const entries = (actor.preparedEntries ?? []).filter(
    (entry) => entry.spellId === spellId && entry.executable && !entry.spent,
  );
  if (requestedEntryId) {
    return entries.find((entry) => entry.entryId === requestedEntryId)?.entryId ?? null;
  }
  if (!isP1bMultiTargetSpell(spellId)) return null;
  const normal = entries.filter((entry) => !entry.viaAnyspell && !entry.preparedMetamagic);
  return (normal.find((entry) => !entry.domainRestricted) ?? normal[0])?.entryId ?? null;
}

/** Ordinary prepared spells share a generic legal action; special preparations
 * (Anyspell/metamagia) have individual legal actions and must match exactly. */
export function matchesReadyPreparedSlot(
  actor: Combatant | null,
  selectedEntryId: string | null,
  action: CombatAction,
): boolean {
  if (!selectedEntryId) return !action.preparedEntryId;
  if (action.preparedEntryId) return action.preparedEntryId === selectedEntryId;
  const entry = actor?.preparedEntries?.find((candidate) =>
    candidate.entryId === selectedEntryId && candidate.executable && !candidate.spent &&
    candidate.spellId === action.spellId,
  );
  return Boolean(entry && !entry.viaAnyspell && !entry.preparedMetamagic);
}

function normalizeSpellSearch(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").trim();
}

/** Pesquisa local das magias já disponíveis na ficha, sem alterar regras de conjuração. */
function SpellPickerSearch({ spells, phone, onClose, children }: {
  spells: ReadySpellEntry[];
  phone: boolean;
  onClose: () => void;
  children: (filtered: ReadySpellEntry[]) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [circle, setCircle] = useState("all");
  const listRef = useRef<HTMLDivElement>(null);
  const scrollToStart = () => { if (listRef.current) listRef.current.scrollTop = 0; };
  const terms = normalizeSpellSearch(query).split(/\s+/).filter(Boolean);
  const circles = [...new Set(spells.map((spell) => spell.level))].sort((a, b) => a - b);
  const filtered = spells.filter((spell) => {
    const searchable = normalizeSpellSearch(
      `${spell.name} ${spell.id.replace(/-/g, " ")}${spell.viaAnyspell ? ` anyspell dominio ${spell.viaAnyspell.domainSlotCircle}` : ""}`,
    );
    return (circle === "all" || spell.level === Number(circle)) && terms.every((term) => searchable.includes(term));
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {spells.length > 0 && (
        <div className="shrink-0 space-y-1 border-b border-[#d4a054]/15 bg-[#1a120e] pb-3 pt-0.5">
          <div className="flex items-center gap-1.5">
            <input
              type="search"
              aria-label="Buscar magia"
              placeholder="Buscar magia…"
              autoFocus={!phone}
              value={query}
              onChange={(event) => { setQuery(event.target.value); scrollToStart(); }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  onClose();
                }
              }}
              className={`min-w-0 flex-1 rounded-lg border border-[#d4a054]/30 bg-[#231912] px-2.5 text-[#f3e6d0] placeholder:text-[#b9a48a] focus:border-[#f0c36a] focus:outline-none ${phone ? "min-h-11 text-base" : "h-10 text-sm"}`}
            />
            <select
              aria-label="Filtrar por círculo"
              value={circle}
              onChange={(event) => { setCircle(event.target.value); scrollToStart(); }}
              className={`max-w-[7.5rem] shrink-0 rounded-lg border border-[#d4a054]/30 bg-[#231912] px-1.5 text-[#f3e6d0] focus:border-[#f0c36a] focus:outline-none ${phone ? "min-h-11 text-base" : "h-10 text-sm"}`}
            >
              <option value="all">Todos</option>
              {circles.map((level) => <option key={level} value={level}>{level === 0 ? "Truques" : `Nv ${level}`}</option>)}
            </select>
          </div>
          <p aria-live="polite" className="px-1 text-[11px] text-[#b9a48a]">{filtered.length} de {spells.length} magias</p>
        </div>
      )}
      <div
        ref={listRef}
        role="region"
        aria-label="Lista de magias"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2 pr-1 [scrollbar-gutter:stable]"
      >
        {children(filtered)}
      </div>
    </div>
  );
}

const FACE_SEND_MS = 180;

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
    : actor.weaponThrownEmptyHand ? `sacar ${name.toLowerCase()}`
    : action.drop
      ? `largar ${current.toLowerCase()}`
      : `guardar ${current.toLowerCase()}`;
  const cost = swapCost(actor, action.itemId, Boolean(action.drop));
  const pace = cost.stillAttacks ? "ainda ataca" : "gasta o turno";
  return `${name} · ${verb} · ${pace}`;
}

function UrgentButton({
  label,
  hotkey,
  title,
  accent = "crimson",
  phone,
  disabled,
  onClick,
}: {
  label: string;
  hotkey?: string;
  title?: string;
  accent?: "crimson" | "neutral" | "amber";
  phone: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      className={`shrink-0 rounded-xl px-3 text-sm font-medium transition-colors ${
        phone ? "h-10" : "py-1.5 text-xs shadow-lg"
      } ${
        accent === "crimson"
          ? "border border-[#e08a7a]/45 bg-[#8a2a1c] text-white hover:bg-[#a23424]"
          : accent === "amber"
            ? "border border-[#f0c36a]/65 bg-[#92400e] text-[#fff7ed] hover:bg-[#b45309]"
            : "border border-[#d4a054]/25 bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4a3625]"
      }`}
      onClick={onClick}
    >
      {label}
      {hotkey && !phone && <span className="ml-1 text-[10px] opacity-75">{hotkey}</span>}
    </button>
  );
}

function StanceStepper({
  name,
  subtitle,
  value,
  max,
  canIncrease,
  canDecrease,
  disabled,
  phone,
  onChange,
}: {
  name: string;
  subtitle: string;
  value: number;
  max: number;
  canIncrease: boolean;
  canDecrease: boolean;
  disabled: boolean;
  phone: boolean;
  onChange: (next: number) => void;
}) {
  const active = value > 0;
  const btnSize = phone ? "h-10 w-10 text-base" : "h-8 w-8 text-sm";
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${
        active
          ? "border-[#c45c26]/60 bg-[#2b1a12]"
          : "border-[#d4a054]/15 bg-[#231912]"
      }`}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#f3e6d0]">{name}</p>
        <p className={`text-xs ${active ? "text-[#f0c36a]" : "text-[#b9a48a]"}`}>{subtitle}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          aria-label={`Diminuir ${name}`}
          disabled={disabled || !canDecrease || value <= 0}
          onClick={() => onChange(Math.max(0,Math.min(max,value - 1)))}
          className={`${btnSize} rounded-lg bg-[#3a2a1c] font-semibold text-[#f3e6d0] hover:bg-[#4c3826] disabled:cursor-not-allowed disabled:opacity-40`}
        >
          −
        </button>
        <span
          aria-label={`Valor de ${name}`}
          className={`min-w-7 text-center text-sm font-semibold tabular-nums ${
            active ? "text-[#f0c36a]" : "text-[#b9a48a]"
          }`}
        >
          {value}
        </span>
        <button
          type="button"
          aria-label={`Aumentar ${name}`}
          disabled={disabled || !canIncrease || value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className={`${btnSize} rounded-lg bg-[#3a2a1c] font-semibold text-[#f3e6d0] hover:bg-[#4c3826] disabled:cursor-not-allowed disabled:opacity-40`}
        >
          +
        </button>
      </div>
    </div>
  );
}

export type ActionMode = "move" | "step" | "fly" | "attack" | "cast";

export function ActionBar({
  actor,
  mode,
  spellId,
  spellEntryId,
  legal,
  hint,
  result,
  disabled,
  hotkeysEnabled = true,
  phone = false,
  targets = [],
  accessibleTargets = false,
  combatantNames,
  attackChoice = "normal",
  fleshrakerPrompt,
  onFleshrakerChoice,
  naturalManeuver,
  attackSequence = null,
  fullAttackBlockedReason = null,
  emptyAttackTargetsMessage,
  damageMode = "lethal",
  defensiveCast = false,
  climbLabel,
  onOpenClimb,
  onTarget,
  onMode,
  onSpell,
  onCastManualAnyspell,
  onAction,
  onPreviewFacing,
  onAttackChoice,
  onDamageMode,
  onDefensiveCast,
  spellCastOptions,
  onSpellCastOptions,
  massCastSelection,
  massCastCombat,
  movePreview = null,
  flightPreview = null,
  canFlyMode = false,
  flightSlot,
  fallImpactMap,
  onFallImpactPreview,
  flightStallWarning = null,
  flameStrikePreviewNote = null,
  extraContextSlot,
}: {
  actor: Combatant | null;
  mode: ActionMode;
  spellId: string | null;
  spellEntryId?: string | null;
  legal: CombatAction[];
  hint: string;
  /** Phone only: takes the hint's place while the dice are being read. */
  result?: ReactNode;
  disabled: boolean;
  hotkeysEnabled?: boolean;
  phone?: boolean;
  targets?: { id: string; name: string; altitudeLabel?: string }[];
  /** Desktop only: renders target quick-select pills cleanly above the action bar. */
  accessibleTargets?: boolean;
  /** Mapa opcional id -> nome para rotular alvos de Agarrar/Itens fora dos modos de ataque/magia. */
  combatantNames?: Record<string, string>;
  attackChoice?: AttackChoice;
  fleshrakerPrompt?: FleshrakerPrompt;
  onFleshrakerChoice?: (request:FleshrakerRequest)=>void;
  naturalManeuver?: ReturnType<typeof useNaturalManeuverControls>;
  attackSequence?: AttackSequenceSummary | null;
  fullAttackBlockedReason?: string | null;
  emptyAttackTargetsMessage?: string;
  damageMode?: "lethal" | "nonlethal";
  defensiveCast?: boolean;
  climbLabel?: string;
  onOpenClimb?: () => void;
  onTarget?: (id: string) => void;
  onMode: (mode: ActionMode) => void;
  onSpell: (id: string, preparedEntryId?: string) => void;
  onCastManualAnyspell?: (entryId: string, prep: AnyspellPreparationMeta) => void;
  onAction: (action: CombatAction) => void;
  onPreviewFacing?: (facing: number | null) => void;
  onAttackChoice?: (choice: AttackChoice) => void;
  onDamageMode?: (mode: "lethal" | "nonlethal") => void;
  onDefensiveCast?: (value: boolean) => void;
  spellCastOptions?: SpellCastOptions;
  onSpellCastOptions?: (next: SpellCastOptions) => void;
  massCastSelection?: MassCastSelection|null;
  massCastCombat?: CombatState|null;
  movePreview?: MoveSquarePreview | null;
  flightPreview?: FlightSquarePreview | null;
  canFlyMode?: boolean;
  flightSlot?: ReactNode;
  /** Map only when the optional fall impact rule is enabled authoritative-side. */
  fallImpactMap?: ArenaMap;
  /** Preview geometry only; never a combat command or predicted victim list. */
  onFallImpactPreview?: (preview: FallImpactFootprint | null) => void;
  flightStallWarning?: FlightStallWarning | null;
  /** Preview estritamente visual de fogo amigo percebido em Coluna de Chamas (nunca filtra nem poupa aliados). */
  flameStrikePreviewNote?: string | null;
  /** Botões contextuais opcionais (ex.: poderes de artefato da campanha). */
  extraContextSlot?: ReactNode;
}) {
  const actorId = actor?.id;
  const actorFacing = actor?.facing ?? 0;
  const [drawerState, setDrawerState] = useState<{ actorId: string | undefined; kind: DrawerKind } | null>(null);
  const [stallConfirmKey, setStallConfirmKey] = useState<string | null>(null);
  const [transformSearch, setTransformSearch] = useState("");
  const [cureConversionChoice, setCureConversionChoice] = useState<{ actorId: string; entryId: string; spellId: string } | null>(null);
  const [inflictConversionChoice, setInflictConversionChoice] = useState<{ actorId: string; entryId: string; spellId: string; targetIds: string[] } | null>(null);
  const [impactChoice, setImpactChoice] = useState<{ actorId: string; formId: string } | null>(null);
  const [hellfireArmed, setHellfireArmed] = useState(false);
  const [selectedEssenceId, setSelectedEssenceId] = useState<string | null>(null);
  const [useSpearShape, setUseSpearShape] = useState(false);
  const activeDrawer: DrawerKind | null =
    actorId &&
    drawerState &&
    drawerState.actorId === actorId &&
    !(drawerState.kind === "spells" && mode === "fly")
      ? drawerState.kind
      : null;

  const setDrawer = (kind: DrawerKind | null) => {
    setImpactChoice(null);
    setDrawerState(kind ? { actorId, kind } : null);
  };
  const toggleDrawer = (kind: DrawerKind) => {
    setDrawer(activeDrawer === kind ? null : kind);
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const pendingFacing = useRef<number | null>(null);
  const faceTimer = useRef<number | null>(null);

  const hasMagic = actorHasMagic(actor);
  const spells = readySpells(actor);
  const can = (type: CombatAction["type"]) => legal.some((action) => action.type === type);
  const layOnHands = legal.find((action) => action.type === "lay-on-hands");
  const turnUndead = legal.find((action) => action.type === "turn-undead");
  const greaterTurning = legal.find((action) => action.type === "greater-turn-undead");
  const divineWholeness = legal.find((action) => action.type === "divine-wholeness");
  const swaps = legal.filter((action) => action.type === "swap-weapon");
  const weaponCommands=legal.filter(a=>a.type==="weapon-element-command"&&isElementCommandProperty(a.abilityId)&&typeof a.armed==="boolean");
  const throwActions=legal.filter(a=>a.type==="throw-weapon");
  const defendingActions=legal.filter(a=>a.type==="weapon-defending-allocation");
  const dancingActions=legal.filter(a=>a.type==="dancing-practice-launch"||a.type==="dancing-practice-retrieve");
  const hasWeaponDrawer=swaps.length>0||weaponCommands.length>0||defendingActions.length>0||throwActions.length>0||dancingActions.length>0;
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
  const grapplePins = legal.filter((action) => action.type === "grapple-pin");
  const grappleHogTies = legal.filter((action) => action.type === "grapple-hog-tie");
  const grappleReleases = legal.filter((action) => action.type === "grapple-release");
  const grappleStarts = legal.filter((action) => action.type === "grapple-start");
  const monsterAbilities = legal.filter((action) => action.type === "monster-ability");
  const stabilizes = legal.filter((action) => action.type === "stabilize");
  const wakes = legal.filter((action) => action.type === "wake-ally");
  const blastActions = legal.filter((action) => action.type === "eldritch-blast");
  const glaiveActions = legal.filter((action) => action.type === "eldritch-glaive");
  const utilityInvocationActions = legal.filter((action) => action.type === "warlock-invocation");
  const knownInvocations = (actor?.warlockInvocations ?? []).flatMap((id) => {
    const inv = getWarlockInvocation(id);
    return inv ? [inv] : [];
  });
  const fiendishResilienceAction = legal.find((action) => action.type === "fiendish-resilience");
  const hellfireInfusionAction = legal.find((action) => action.type === "hellfire-infusion");
  const toggleShieldAction = legal.find((action) => action.type === "toggle-hellfire-shield");
  const reactShieldAction = legal.find((action) => action.type === "hellfire-shield-react");
  const declineShieldAction = legal.find((action) => action.type === "decline-hellfire-shield");
  const effInvLevel = actor ? (actor.effectiveInvokingLevel ?? actor.warlockClassLevel ?? 0) : 0;
  const hellfireLvl = actor?.hellfireWarlockLevel ?? 0;
  const hasWarlockPowers = Boolean(
    actor &&
      (effInvLevel > 0 ||
        blastActions.length > 0 ||
        glaiveActions.length > 0 ||
        fiendishResilienceAction ||
        hellfireInfusionAction ||
        toggleShieldAction),
  );
  const hellfireCostCheck = actor && hellfireLvl > 0 ? canPayAbilityDamageCost(actor, "con", 1) : null;
  const canPayHellfire = Boolean(hellfireCostCheck?.ok);
  const hellfireBlockedReason =
    hellfireCostCheck && !hellfireCostCheck.ok ? hellfireCostCheck.reason : null;
  const effectiveHellfire = hellfireArmed && canPayHellfire;
  const baseBlastDice = warlockEldritchBlastDice(effInvLevel);
  const hfExtraDice = hellfireBlastExtraDice(hellfireLvl);
  const availableEssenceIds = Array.from(
    new Set(
      [
        ...knownInvocations.filter((inv) => inv.category === "eldritch-essence" && inv.support === "executable").map((inv) => inv.id),
        ...[...blastActions, ...glaiveActions].map((a) => a.essenceId).filter((id): id is string => Boolean(id)),
      ],
    ),
  );
  const activeEssenceId =
    selectedEssenceId && availableEssenceIds.includes(selectedEssenceId)
      ? selectedEssenceId
      : null;
  const hasSpearOption = knownInvocations.some((inv) => inv.id === "eldritch-spear") || blastActions.some((a) => a.shapeId === "eldritch-spear");
  const activeSpearShape = useSpearShape && hasSpearOption;
  const canInvocationDefensive = [...blastActions, ...glaiveActions, ...utilityInvocationActions].some((a) => a.defensive);
  const matchedBlastTargets = Array.from(
    new Map(
      blastActions
        .filter(
          (a) =>
            Boolean(a.hellfire) === effectiveHellfire &&
            (a.essenceId ?? null) === activeEssenceId &&
            (a.shapeId === "eldritch-spear") === activeSpearShape &&
            Boolean(a.defensive) === (defensiveCast && canInvocationDefensive),
        )
        .map((a) => [a.targetId ?? "", a]),
    ).values(),
  );
  const matchedGlaiveTargets = Array.from(
    new Map(
      glaiveActions
        .filter(
          (a) =>
            Boolean(a.hellfire) === effectiveHellfire &&
            (a.essenceId ?? null) === activeEssenceId &&
            Boolean(a.defensive) === (defensiveCast && canInvocationDefensive),
        )
        .map((a) => [a.targetId ?? "", a]),
    ).values(),
  );
  const actorNoCon = actor ? combatantHasNoConScore(actor) : false;
  const actorConDmg = actor?.abilityDamage?.con ?? 0;
  const actorConDrain = actor?.abilityDrain?.con ?? 0;
  const actorEffCon = actor ? effectiveAbilityScoreDetailed(actor, "con") : null;
  const actorBoundVestiges = actor?.boundVestiges ?? [];
  const transformActions = legal.filter((action) => action.type === "transform");
  const revertFormAction = legal.find((action) => action.type === "revert-form");
  const morphicWeaponActions = legal.filter((action) => action.type === "morphic-weapon");
  const morphicHealAction = legal.find((action) => action.type === "morphic-heal");
  const activeForm = actor?.activeTransformation;
  const formCastCheck = actor ? canCastSpellInCurrentForm(actor) : { allowed: true };
  const morphicWeaponOptions =
    actor && activeForm && (actor.warshaperLevel ?? 0) >= 1
      ? listMorphicWeaponOptions(actor)
      : [];
  const morphicHealDc = actor ? morphicHealingConcentrationDc(actor) : 0;
  const dragonshapeActions = transformActions.filter(
    (action) => action.transformationSource === ARMOR_DRAGONSHAPE_SOURCE_KIND,
  );
  const wildShapeActions = transformActions.filter(
    (action) =>
      action.transformationSource !== "polymorph" &&
      action.transformationSource !== "draconic-polymorph" &&
      action.transformationSource !== ARMOR_DRAGONSHAPE_SOURCE_KIND,
  );
  const polymorphActions = transformActions.filter(
    (action) =>
      action.transformationSource === "polymorph" ||
      action.transformationSource === "draconic-polymorph",
  );
  const dragonshapeVariant = actor?.armorDragonshapeInstance
    ? getArmorOfDragonshapeVariant(actor.armorDragonshapeInstance.itemId)
    : null;
  const dragonshapeCharge = actor?.armorDragonshapeInstance
    ? getArmorDailyChargeState(actor.armorDragonshapeCharges, actor.armorDragonshapeInstance)
    : null;
  const dragonshapeResistance = actor?.armorDragonshapeInstance
    ? resolveArmorDragonshapeEnergyResistance({
        equippedArmorInstance: actor.armorDragonshapeInstance,
        isArmorEquippedInArmorSlot: true,
        isArmorMelded: Boolean(actor.meldedEquipment),
        activeTransformationSourceKind: activeForm?.sourceKind ?? null,
        policy: actor.dragonshapePolicy,
      })
    : null;
  const dragonshapeCatalog =
    actor && actor.armorDragonshapeInstance && dragonshapeVariant
      ? listDragonshapeFormsForArmor({
          actor: {
            druidLevel: actor.druidLevel ?? 0,
            characterLevel: actor.level,
            isCompanion: Boolean(actor.companionMeta),
            familiarDragonFormIds: actor.familiarDragonFormIds,
            familiarDragonColors: actor.familiarDragonColors,
          },
          equippedArmorInstance: actor.armorDragonshapeInstance,
          policy: actor.dragonshapePolicy,
        })
      : null;
  const dragonshapeActionByFormId = new Map(
    dragonshapeActions
      .filter((action): action is typeof action & { formId: string } => Boolean(action.formId))
      .map((action) => [action.formId, action] as const),
  );
  const transformForms =
    actor && (wildShapeActions.length > 0 || (actor.druidLevel ?? 0) >= 5)
      ? listEligibleTransformationForms(actor, "wild-shape", { search: transformSearch })
      : [];
  const transformableFormIds = new Set(wildShapeActions.map((a) => a.formId).filter(Boolean));
  const previewForm = activeDrawer === "transform" && !disabled && actor && impactChoice?.actorId === actor.id
    ? transformForms.find((form) => form.id === impactChoice.formId && form.id !== activeForm?.formId
      && (transformableFormIds.has(form.id) || wildShapeActions.length > 0))
    : undefined;
  const previewSize = previewForm?.size;
  const previewFlySpeed = previewForm?.flySpeed;
  const impactPreview = actor && fallImpactMap && previewSize
    ? previewWildShapeImpact(fallImpactMap, actor, { size: previewSize, flySpeed: previewFlySpeed })
    : null;
  // Stable terrain-only signature, so selecting/viewing the preview cannot
  // cause a render loop even if the host delivers a new projected actor.
  const impactPreviewKey = impactPreview ? JSON.stringify(impactPreview) : null;
  useEffect(() => {
    if (!onFallImpactPreview) return;
    onFallImpactPreview(impactPreviewKey ? JSON.parse(impactPreviewKey) as FallImpactFootprint : null);
    return () => onFallImpactPreview(null);
  }, [impactPreviewKey, onFallImpactPreview]);
  const polymorphFormsByKey = new Map<string, ReturnType<typeof listEligibleTransformationForms>>();
  const polymorphOptions = actor ? polymorphActions.flatMap((action) => {
    const sourceKind = action.transformationSource === "draconic-polymorph" ? "draconic-polymorph" : "polymorph";
    const entry = actor.preparedEntries?.find((entry) => entry.entryId === action.preparedEntryId);
    const casterLevel = entry?.viaAnyspell?.casterLevel ?? actor.casterLevel;
    const cacheKey = `${sourceKind}:${casterLevel}`;
    let forms = polymorphFormsByKey.get(cacheKey);
    if (!forms) {
      forms = listEligibleTransformationForms(actor, sourceKind, { casterLevel, limit: 24 });
      polymorphFormsByKey.set(cacheKey, forms);
    }
    const form = forms.find((candidate) => candidate.id === action.formId);
    if (!form) return [];
    const baseSourceLabel = sourceKind === "draconic-polymorph"
      ? entry?.viaAnyspell
        ? `Metamorfose Dracônica · Anyspell Maior · domínio ${entry.viaAnyspell.domainSlotCircle}º · V apenas (sem ASF)`
        : "Metamorfose Dracônica · 5º círculo · V apenas (sem ASF)"
      : entry?.viaAnyspell
        ? `Anyspell Maior · domínio ${entry.viaAnyspell.domainSlotCircle}º`
        : "Metamorfose · 4º círculo";
    const sourceLabel = action.defensive ? `${baseSourceLabel} · Defensiva` : baseSourceLabel;
    return [{ form, action, sourceKind, sourceLabel }];
  }) : [];
  const hasTransformDrawer = Boolean(
    actor &&
      (transformActions.length > 0 ||
        revertFormAction ||
        activeForm ||
        dragonshapeVariant ||
        morphicWeaponActions.length > 0 ||
        morphicHealAction),
  );
  const hasNonlethalToggle =
    Boolean(onDamageMode) && legal.some((action) => action.damageMode === "nonlethal");
  const isJusticiar = (actor?.justiciarLevel ?? 0) >= 1;
  const isActorGrappled = Boolean(actor?.conditions.includes("grappled"));
  const isActorProne = Boolean(actor?.conditions.includes("prone"));
  const canWalkLegal = legal.some((a) => a.type === "move" || a.type === "climb" || a.type === "hop-up" || a.type === "jump-down" || a.type === "long-jump");
  const canStepLegal = legal.some((a) => a.type === "five-foot-step");
  const canCastLegal = legal.some(
    (a) => a.type === "cast" || a.type === "convert-cleric-cure" || a.type === "convert-cleric-inflict",
  );
  const cureConversions = legal.filter(a => a.type === "convert-cleric-cure" && a.preparedEntryId && a.spellId);
  const conversionSourceIds = new Set(cureConversions.map(a=>a.preparedEntryId));
  const conversionSources = (actor?.preparedEntries ?? []).filter(e=>conversionSourceIds.has(e.entryId));
  const cureChoice = cureConversionChoice && cureConversionChoice.actorId === actorId && conversionSourceIds.has(cureConversionChoice.entryId)
    ? cureConversionChoice : null;
  const conversionChoices = cureChoice
    ? cureConversions.filter(a=>a.preparedEntryId === cureChoice.entryId)
    : [];
  const conversionSpellIds = [...new Set(conversionChoices.map(a=>a.spellId!))];
  const selectedConversionActions = cureChoice
    ? conversionChoices.filter(a=>a.spellId===cureChoice.spellId)
    : [];
  const conversionMass=useMassCastSelection({combat:massCastCombat??null,actor,legal:selectedConversionActions,
    visibleTargets:(massCastCombat?.combatants??[]).filter(c=>c.team===actor?.team&&selectedConversionActions.some(a=>a.targetId===c.id)),
    enabled:!disabled&&activeDrawer==="spells",spellId:cureChoice?.spellId??null,preparedEntryId:cureChoice?.entryId??null,
    defensive:defensiveCast&&selectedConversionActions.some(a=>a.defensive),actionType:"convert-cleric-cure"});
  const inflictConversions = legal.filter(a => a.type === "convert-cleric-inflict" && a.preparedEntryId && a.spellId);
  const inflictSourceIds = new Set(inflictConversions.map(a => a.preparedEntryId));
  const inflictSources = (actor?.preparedEntries ?? []).filter(e => inflictSourceIds.has(e.entryId));
  const inflictChoice =
    inflictConversionChoice &&
    inflictConversionChoice.actorId === actorId &&
    inflictSourceIds.has(inflictConversionChoice.entryId)
      ? inflictConversionChoice
      : null;
  const inflictChoicesForEntry = inflictChoice
    ? inflictConversions.filter(a => a.preparedEntryId === inflictChoice.entryId)
    : [];
  const inflictConversionSpellIds = [...new Set(inflictChoicesForEntry.map(a => a.spellId!))];
  const selectedInflictConversionActions = inflictChoice
    ? inflictChoicesForEntry.filter(a => a.spellId === inflictChoice.spellId)
    : [];
  const canAttackLegal = legal.some(
    (a) => a.type === "attack" || a.type === "charge" || a.type === "full-attack",
  );
  const allAttacksBlockedByProne = Boolean(
    actor &&
      isActorProne &&
      actor.attacks.length > 0 &&
      actor.attacks.every((attack) => !canUseAttackWhileProne(actor, attack)),
  );
  const moveBlockedByFullAttack = Boolean(
    attackSequence?.active && attackSequence.committed && !canWalkLegal,
  );
  const moveBlocked = ((isActorGrappled || isActorProne) && !canWalkLegal) || moveBlockedByFullAttack;
  const attackBlockedByProne = allAttacksBlockedByProne && !canAttackLegal;
  const rawAttackChoices = ATTACK_CHOICES.filter((choice) => attackChoiceAvailable(legal, choice.id));
  const attackChoices =
    attackSequence?.active && attackSequence.remainingCount <= 1
      ? rawAttackChoices.filter((choice) => choice.id === "normal")
      : rawAttackChoices;
  const hasPowerAttack = Boolean(actor && hasFeat(actor,"power-attack"));
  const hasCombatExpertise = Boolean(actor && hasFeat(actor,"combat-expertise"));
  const powerNow = hasPowerAttack ? actor?.powerAttack ?? 0 : 0;
  const expertiseNow = hasCombatExpertise ? actor?.combatExpertise ?? 0 : 0;
  const powerMax = actor ? effectiveBab(actor) : 0;
  const expertiseMax = actor ? stanceCap(effectiveBab(actor)) : 0;
  const canDefensive = legal.some((action) => action.type === "cast" && action.defensive);

  const meleeAttacks = (actor?.attacks ?? []).filter(
    (attack) => attack.kind !== "ranged" && attack.kind !== "ranged-touch" && attack.kind !== "touch",
  );
  const powerAttackEligible = meleeAttacks.some((attack) => !attack.light);
  const powerTwoHanded = meleeAttacks.some((attack) => !attack.light && attack.twoHanded);
  const expertiseEligible = meleeAttacks.length > 0;

  // Presence follows the effective actor/feat; legal actions only authorize a change.
  const stanceAction=(type:"power-attack"|"combat-expertise",amount:number)=>legal.find(a=>a.type===type&&a.actorId===actor?.id&&a.amount===amount);
  const changeStance=(type:"power-attack"|"combat-expertise",amount:number)=>{const action=stanceAction(type,amount);if(!disabled&&action)onAction(action);};
  const hasClassAbilities = Boolean(
    actor &&
      (can("rage") ||
        can("smite") ||
        layOnHands ||
        divineWholeness ||
        (actor.turnUndeadMax !== undefined && actor.turnUndeadRemaining !== undefined) ||
        monsterAbilities.length > 0 ||
        fiendishResilienceAction ||
        hellfireInfusionAction ||
        toggleShieldAction),
  );
  const hasManeuvers = Boolean(
    actor &&
      (can("total-defense") ||
        can("withdraw") ||
        grappleStarts.length > 0 ||
        stabilizes.length > 0 || wakes.length > 0),
  );
  const hasTactics = Boolean(
    actor && (hasPowerAttack || hasCombatExpertise || hasClassAbilities || hasManeuvers),
  );

  const selectedSpellDef = (() => {
    if (!spellId) return null;
    try {
      return getSpell(spellId);
    } catch {
      return null;
    }
  })();

  const nameFor = (id?: string) => {
    if (!id) return "";
    return combatantNames?.[id] ?? targets.find((target) => target.id === id)?.name ?? id;
  };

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

  useEffect(() => {
    if (phone || !activeDrawer) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(event.target as Node)) {
        setDrawerState(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [phone, activeDrawer]);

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
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.key === "Escape" && activeDrawer) {
        event.stopPropagation();
        setDrawerState(null);
        return;
      }
      if (key === "m" && !moveBlocked) {
        setDrawerState(null);
        onMode("move");
      }
      if (key === "p" && canStepLegal) {
        setDrawerState(null);
        onMode("step");
      }
      if (key === "v" && canFlyMode) {
        setDrawerState(null);
        onMode(mode === "fly" ? "move" : "fly");
      }
      if (key === "a" && !attackBlockedByProne) {
        setDrawerState(null);
        onMode("attack");
      }
      if (key === "g" && hasMagic && spells.length > 0 && !(isActorGrappled && !canCastLegal)) {
        onMode("cast");
        setDrawerState({ actorId: actor.id, kind: "spells" });
      }
      if (key === "t" && hasTactics) {
        setDrawerState((current) =>
          current && current.actorId === actor.id && current.kind === "tactics"
            ? null
            : { actorId: actor.id, kind: "tactics" },
        );
      }
      if (key === "d" && legal.some((action) => action.type === "total-defense")) {
        setDrawerState(null);
        onAction({ type: "total-defense", actorId: actor.id });
      }
      if (key === "l" && legal.some((action) => action.type === "stand-up")) {
        setDrawerState(null);
        onAction({ type: "stand-up", actorId: actor.id });
      }
      if (key === "u" && legal.some((action) => action.type === "climb" || action.type === "hop-up" || action.type === "jump-down" || action.type === "long-jump") && onOpenClimb) {
        setDrawerState(null);
        onOpenClimb();
      }
      if (key === "s") {
        const escape = legal.find((action) => action.type === "grapple-escape");
        if (escape) {
          setDrawerState(null);
          onAction(escape);
        }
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
      if (key === "enter") {
        setDrawerState(null);
        onAction({ type: "end-turn", actorId: actor.id });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    actor,
    actorFacing,
    activeDrawer,
    attackBlockedByProne,
    canCastLegal,
    canFlyMode,
    canStepLegal,
    disabled,
    hasMagic,
    hasTactics,
    hotkeysEnabled,
    isActorGrappled,
    legal,
    mode,
    moveBlocked,
    onAction,
    onMode,
    onOpenClimb,
    onPreviewFacing,
    spells.length,
  ]);

  const climbActions = legal.filter((action) => action.type === "climb" || action.type === "hop-up" || action.type === "jump-down" || action.type === "long-jump");

  const urgentItems = actor
    ? [
        reactShieldAction && (
          <UrgentButton
            key="hellfire-shield-react"
            phone={phone}
            disabled={disabled}
            accent="crimson"
            label="Ativar Escudo Infernal (−1 CON)"
            title="Ação imediata · Retalia ataque corpo a corpo (acerto automático, Ref metade; custa 1 dano CON e a ação rápida do próximo turno)"
            onClick={() => onAction(reactShieldAction)}
          />
        ),
        declineShieldAction && (
          <UrgentButton
            key="decline-hellfire-shield"
            phone={phone}
            disabled={disabled}
            accent="neutral"
            label="Recusar Escudo"
            title="Não ativa Escudo Infernal (economiza 1 dano de Constituição e ação imediata)"
            onClick={() => onAction(declineShieldAction)}
          />
        ),
        climbActions.length > 0 && onOpenClimb && (
          <UrgentButton
            key="climb"
            phone={phone}
            disabled={disabled}
            accent="amber"
            label={`▲ ${climbLabel ?? "Subir / Descer"}`}
            hotkey="U"
            title="Movimento · Escalar ou Saltar para patamar adjacente"
            onClick={() => {
              setDrawerState(null);
              onOpenClimb();
            }}
          />
        ),
        escapeGrapple && (
          <UrgentButton
            key="escape-grapple"
            phone={phone}
            disabled={disabled}
            label="Soltar-se"
            hotkey="S"
            title="Ação padrão · Teste oposto de Agarrar para se libertar"
            onClick={() => onAction(escapeGrapple)}
          />
        ),
        escapeArtist && (
          <UrgentButton
            key="escape-artist"
            phone={phone}
            disabled={disabled}
            label={
              actor.restraint
                ? `Arte da Fuga (CD ${actor.restraint.useRopeDc})`
                : "Arte da Fuga"
            }
            title={
              actor.restraint
                ? `Ação padrão · Teste de Arte da Fuga CD ${actor.restraint.useRopeDc} para escapar de ${actor.restraint.label}`
                : "Ação padrão · Teste oposto de Arte da Fuga (com bônus e penalidade de armadura reais)"
            }
            onClick={() => onAction(escapeArtist)}
          />
        ),
        escapeStrength && (
          <UrgentButton
            key="escape-strength"
            phone={phone}
            disabled={disabled}
            label={
              actor.restraint
                ? `Escapar (Força CD ${actor.restraint.strengthDc})`
                : "Soltar-se (Força CD 16)"
            }
            hotkey="S"
            title={
              actor.restraint
                ? `Ação padrão · Teste de Força CD ${actor.restraint.strengthDc} para arrebentar ${actor.restraint.label}`
                : "Ação padrão · Teste de Força CD 16 para romper o adesivo"
            }
            onClick={() => onAction(escapeStrength)}
          />
        ),
        grappleDamages.length > 0 && (
          <UrgentButton
            key="grapple-damage"
            phone={phone}
            disabled={disabled}
            label="Dano no agarrar"
            title="Ação padrão · Teste oposto de Agarrar para causar dano ou constrição"
            onClick={() => onAction(grappleDamages[0]!)}
          />
        ),
        grapplePins.length > 0 && (
          <UrgentButton
            key="grapple-pin"
            phone={phone}
            disabled={disabled}
            accent="amber"
            label={`Imobilizar ${nameFor(grapplePins[0]!.targetId)}`}
            title="Ação padrão · Teste oposto de Agarrar para imobilizar o oponente (condição Imobilizado)"
            onClick={() => onAction(grapplePins[0]!)}
          />
        ),
        ...grappleHogTies.map((hogTie) => {
          const restLabel =
            actor.restraints?.find((r) => r.kind === hogTie.restraintKind)?.label ??
            hogTie.restraintKind ??
            "amarras";
          return (
            <UrgentButton
              key={`hog-tie-${hogTie.holdId}-${hogTie.restraintKind ?? "default"}`}
              phone={phone}
              disabled={disabled}
              accent="amber"
              label={`Algemar (${restLabel})`}
              title={`Ação padrão · Algemar ${nameFor(hogTie.targetId)} com ${restLabel} (teste oposto de Agarrar/Usar Cordas vs Agarrar/Arte da Fuga)`}
              onClick={() => onAction(hogTie)}
            />
          );
        }),
        grappleReleases.length > 0 && (
          <UrgentButton
            key="grapple-release"
            phone={phone}
            disabled={disabled}
            accent="neutral"
            label="Largar"
            title="Ação livre · Solta o alvo agarrado sem causar dano extra"
            onClick={() => onAction(grappleReleases[0]!)}
          />
        ),
        can("extinguish-brimstone") && (
          <UrgentButton
            key="extinguish-brimstone"
            phone={phone}
            disabled={disabled}
            accent="amber"
            label="Apagar chamas"
            title="Rodada completa · Extingue as Chamas de Enxofre sem novo teste"
            onClick={() => onAction({ type: "extinguish-brimstone", actorId: actor.id })}
          />
        ),
        can("stand-up") && (
          <UrgentButton
            key="stand-up"
            phone={phone}
            disabled={disabled}
            label="Levantar"
            hotkey="L"
            title="Ação de movimento · Levanta da condição Caído (pode provocar AoO)"
            onClick={() => onAction({ type: "stand-up", actorId: actor.id })}
          />
        ),
      ].filter(Boolean)
    : [];

  const tacticsBadge =
    powerNow > 0 && expertiseNow > 0
      ? `P${powerNow}/E${expertiseNow}`
      : powerNow > 0
        ? `Poder ${powerNow}`
        : expertiseNow > 0
          ? `Esp. ${expertiseNow}`
          : null;

  const tacticsContent = actor && (
    <div className="space-y-3">
      {(hasPowerAttack || hasCombatExpertise) && (
        <section className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
            Talentos de postura
          </p>
          {hasPowerAttack && (
              <StanceStepper
                name="Ataque Poderoso"
                subtitle={
                  !powerAttackEligible
                    ? powerNow>0?"Arma atual não ganha dano · zere para remover":"Requer arma corpo a corpo não leve"
                    : powerNow > 0
                      ? `−${powerNow} ataque · +${powerNow * (powerTwoHanded ? 2 : 1)} dano${powerTwoHanded ? " (2 mãos)" : ""}`
                      : `Troca ataque por dano corpo a corpo (até ${powerMax})`
                }
                value={powerNow}
                max={powerMax}
                canIncrease={powerAttackEligible&&Boolean(stanceAction("power-attack",Math.min(powerMax,powerNow+1)))}
                canDecrease={Boolean(stanceAction("power-attack",Math.max(0,Math.min(powerMax,powerNow-1))))}
                disabled={disabled}
                phone={phone}
                onChange={(amount) => changeStance("power-attack",amount)}
              />
          )}
          {hasCombatExpertise && (
              <StanceStepper
                name="Especialização em Combate"
                subtitle={
                  !expertiseEligible
                    ? expertiseNow>0?"Arma atual à distância · zere para remover":"Requer arma corpo a corpo"
                    : expertiseNow > 0
                      ? `−${expertiseNow} ataque · +${expertiseNow} CA`
                      : `Troca ataque corpo a corpo por CA (até ${expertiseMax})`
                }
                value={expertiseNow}
                max={expertiseMax}
                canIncrease={expertiseEligible&&Boolean(stanceAction("combat-expertise",Math.min(expertiseMax,expertiseNow+1)))}
                canDecrease={Boolean(stanceAction("combat-expertise",Math.max(0,Math.min(expertiseMax,expertiseNow-1))))}
                disabled={disabled}
                phone={phone}
                onChange={(amount) => changeStance("combat-expertise",amount)}
              />
          )}
        </section>
      )}

      {hasClassAbilities && (
        <section className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
            Habilidades de classe
          </p>
          {can("rage") && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border border-[#e08a7a]/35 bg-[#6e2418] px-3 text-left text-sm text-white hover:bg-[#852c1e] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction({ type: "rage", actorId: actor.id });
                setDrawer(null);
              }}
            >
              <span className="font-medium">Fúria</span>
              <span className="text-xs text-[#f8cfc4]">+For / +Con · −2 CA</span>
            </button>
          )}
          {can("smite") && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border border-[#e08a7a]/35 bg-[#6e2418] px-3 text-left text-sm text-white hover:bg-[#852c1e] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction({ type: "smite", actorId: actor.id });
                setDrawer(null);
              }}
            >
              <span className="font-medium">Destruir o Mal</span>
              <span className="text-xs text-[#f8cfc4]">+Car ataque · +Nv dano</span>
            </button>
          )}
          {layOnHands && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border border-[#e08a7a]/35 bg-[#6e2418] px-3 text-left text-sm text-white hover:bg-[#852c1e] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(layOnHands);
                setDrawer(null);
              }}
            >
              <span className="font-medium">Cura pelas Mãos</span>
              <span className="text-xs text-[#f8cfc4]">Ação padrão</span>
            </button>
          )}
          {actor.turnUndeadMax !== undefined && actor.turnUndeadRemaining !== undefined && (
            <div className="rounded-xl border border-[#d4a054]/45 bg-[#4d3414] p-3 text-sm text-white">
              <div className="flex justify-between gap-2">
                <span className="font-medium">Expulsão de mortos-vivos</span>
                <span>{actor.turnUndeadRemaining}/{actor.turnUndeadMax}</span>
              </div>
              {turnUndead ? (
                <button type="button" className="mt-2 w-full rounded-lg bg-[#66451b] p-2 text-white"
                  disabled={disabled} onClick={() => { onAction(turnUndead); setDrawer(null); }}>
                  {actor.turnUndeadMode === "rebuke" ? "Repreender — acovardar · ação padrão" : "Expulsar — destruição · ação padrão"}
                </button>
              ) : (
                <p className="mt-1 text-xs text-[#f6deb0]">
                  A automação cobre destruição pela expulsão normal ou repreensão sem comando, em condições elegíveis.
                  {actor.turnUndeadMode === "rebuke" ? " Comandar, alvos aéreos ou sem dados completos ainda exigem o Mestre." : !actor.turnUndeadHasHolySymbol ? " Requer símbolo sagrado no inventário." : " Fuga e alvos sem dados completos ainda exigem o Mestre."}
                </p>
              )}
              {actor.greaterTurningMax !== undefined && actor.greaterTurningRemaining !== undefined && (
                <div className="mt-2 border-t border-[#d4a054]/35 pt-2">
                  <div className="flex justify-between gap-2"><span>Expulsão Maior</span><span>{actor.greaterTurningRemaining}/{actor.greaterTurningMax}</span></div>
                  {greaterTurning ? (
                    <button type="button" className="mt-2 w-full rounded-lg bg-[#66451b] p-2 text-white"
                      disabled={disabled} onClick={() => { onAction(greaterTurning); setDrawer(null); }}>
                      Expulsão Maior — destruir · ação padrão
                    </button>
                  ) : (
                    <p className="mt-1 text-xs text-[#f6deb0]">Indisponível: requer tentativa normal, uso solar, ação padrão e contexto elegível.</p>
                  )}
                  <p className="mt-1 text-xs text-[#f6deb0]">Custa 1 tentativa normal + 1 uso maior; destrói os mortos-vivos que seriam expulsos.</p>
                </div>
              )}
              <p className="mt-1 text-xs text-[#f6deb0]">Compartilha tentativas com Metamagia Divina.</p>
            </div>
          )}
          {divineWholeness && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border border-[#d4a054]/45 bg-[#4d3414] px-3 text-left text-sm text-white hover:bg-[#66451b] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(divineWholeness);
                setDrawer(null);
              }}
            >
              <span className="font-medium">Plenitude Divina</span>
              <span className="text-xs text-[#f6deb0]">
                {actor.divineWholenessRemaining ?? 0}
                {actor.divineWholenessMax ? `/${actor.divineWholenessMax}` : ""} PV · Cura própria
              </span>
            </button>
          )}
          {monsterAbilities.map((action, idx) => {
            const spec = actor.abilitiesSpec?.find((s) => s.id === action.abilityId);
            const label = spec?.name ?? action.abilityId ?? "Habilidade especial";
            const targetLabel = action.targetId ? ` → ${nameFor(action.targetId)}` : "";
            return (
              <button
                key={`monster-ability-${action.abilityId ?? idx}-${action.targetId ?? ""}-${idx}`}
                type="button"
                disabled={disabled}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border border-[#d4a054]/40 bg-[#4b2318] px-3 text-left text-sm text-white hover:bg-[#612c1d] ${
                  phone ? "min-h-12 py-2.5" : "py-2"
                }`}
                onClick={() => {
                  onAction(action);
                  setDrawer(null);
                }}
              >
                <span className="truncate font-medium">
                  {label}
                  {targetLabel}
                </span>
                <span className="shrink-0 text-xs text-[#f8cfc4]">Especial</span>
              </button>
            );
          })}
          {fiendishResilienceAction && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-950/75 px-3 text-left text-sm text-emerald-100 hover:bg-emerald-900/75 ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(fiendishResilienceAction);
                setDrawer(null);
              }}
            >
              <span className="font-medium">Resiliência Infernal</span>
              <span className="text-xs text-emerald-200">
                Ação livre · Cura {actor.fiendishResilienceHeal ?? 1}/rod ({actor.fiendishResilienceRemaining ?? 1}×)
              </span>
            </button>
          )}
          {hellfireInfusionAction && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border border-orange-500/40 bg-orange-950/75 px-3 text-left text-sm text-orange-100 hover:bg-orange-900/75 ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(hellfireInfusionAction);
                setDrawer(null);
              }}
            >
              <span className="font-medium">Infusão Infernal</span>
              <span className="text-xs text-orange-200">
                Ação rápida ({actor.hellfireInfusionRemaining ?? 1}×)
              </span>
            </button>
          )}
          {toggleShieldAction && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between rounded-xl border px-3 text-left text-sm ${
                phone ? "min-h-12 py-2.5" : "py-2"
              } ${
                actor.hellfireShieldArmed
                  ? "border-red-500/70 bg-red-950/80 text-red-100 hover:bg-red-900/80"
                  : "border-[#d4a054]/30 bg-[#2a1f16] text-[#f3e6d0] hover:bg-[#3a2a1c]"
              }`}
              onClick={() => {
                onAction(toggleShieldAction);
                setDrawer(null);
              }}
            >
              <span className="font-medium">
                Escudo Infernal ({actor.hellfireShieldArmed ? "Armado" : "Desarmado"})
              </span>
              <span className="text-xs opacity-85">
                {actor.hellfireShieldArmed ? "Pede confirmação · −1 CON" : "Ação imediata"}
              </span>
            </button>
          )}
        </section>
      )}

      {hasManeuvers && (
        <section className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
            Manobras
          </p>
          {can("total-defense") && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between gap-2 rounded-xl bg-[#3a2a1c] px-3 text-left text-sm text-[#f3e6d0] hover:bg-[#4c3826] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction({ type: "total-defense", actorId: actor.id });
                setDrawer(null);
              }}
            >
              <div>
                <p className="font-medium">
                  Defesa total {!phone && <span className="text-[10px] opacity-70">D</span>}
                </p>
                <p className="text-xs text-[#b9a48a]">+4 CA até o próximo turno · ação padrão</p>
              </div>
            </button>
          )}
          {can("withdraw") && (
            <button
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between gap-2 rounded-xl bg-[#3a2a1c] px-3 text-left text-sm text-[#f3e6d0] hover:bg-[#4c3826] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                const withdrawAct = legal.find((a) => a.type === "withdraw");
                if (withdrawAct) onAction(withdrawAct);
                setDrawer(null);
              }}
            >
              <div>
                <p className="font-medium">Retirada</p>
                <p className="text-xs text-[#b9a48a]">Recua sem provocar AoO na saída · rodada completa</p>
              </div>
            </button>
          )}
          {wakes.map((action) => (
            <button key={`wake-${action.targetId}`} type="button" disabled={disabled}
              className={`flex w-full items-center justify-between gap-2 rounded-xl bg-[#1f422d] px-3 text-left text-sm text-[#e8fff0] hover:bg-[#275439] ${phone ? "min-h-12 py-2.5" : "py-2"}`}
              onClick={() => { onAction(action); setDrawer(null); }}>
              <div>
                <p className="font-medium">Acordar · {nameFor(action.targetId)}</p>
                <p className="text-xs text-[#a5e0ba]">Despertar do Sono mágico · ação padrão</p>
              </div>
            </button>
          ))}
          {stabilizes.map((action) => (
            <button
              key={`stabilize-${action.targetId}`}
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between gap-2 rounded-xl bg-[#1f422d] px-3 text-left text-sm text-[#e8fff0] hover:bg-[#275439] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(action);
                setDrawer(null);
              }}
            >
              <div>
                <p className="font-medium">Estabilizar · {nameFor(action.targetId)}</p>
                <p className="text-xs text-[#a5e0ba]">Teste de Cura CD 15 · ação padrão</p>
              </div>
            </button>
          ))}
          {grappleStarts.map((action) => (
            <button
              key={action.targetId}
              type="button"
              disabled={disabled}
              title="Ação padrão · Inicia manobra de Agarrar (ataque de toque + teste oposto)"
              className={`flex w-full items-center justify-between gap-2 rounded-xl bg-[#3a2a1c] px-3 text-left text-sm text-[#f3e6d0] hover:bg-[#4c3826] ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(action);
                setDrawer(null);
              }}
            >
              <div>
                <p className="font-medium">
                  {grappleStarts.length === 1
                    ? `Agarrar · ${nameFor(action.targetId)}`
                    : `Agarrar ${nameFor(action.targetId)}`}
                </p>
                <p className="text-xs text-[#b9a48a]">Toque + teste oposto · ação padrão</p>
              </div>
            </button>
          ))}
        </section>
      )}
    </div>
  );

  const swapList = (
    <div className="space-y-1.5">
      {dancingActions.map(action=><button key={action.type} type="button" disabled={disabled} className="block w-full min-h-10 rounded-xl bg-[#3a2a1c] text-left text-sm text-[#f3e6d0] px-3 py-2" onClick={()=>{onAction(action);setDrawer(null);}}>{action.type==="dancing-practice-launch"?"Liberar arma dançarina":"Recuperar arma dançarina"}<span className="block text-xs text-[#b9a48a]">{action.type==="dancing-practice-launch"?"Treino · ação padrão · luta por quatro rodadas":"Treino · ação livre · relançar após quatro rodadas"}</span></button>)}
      {throwActions.map(action=><button key={`throw:${action.itemId}:${action.targetId}`} type="button" disabled={disabled} className="block w-full min-h-10 rounded-xl bg-[#3a2a1c] text-left text-sm text-[#f3e6d0] px-3 py-2" onClick={()=>{onAction(action);setDrawer(null);}}>Arremessar em {combatantNames?.[action.targetId??""]??"alvo"}<span className="block text-xs text-[#b9a48a]">Ação padrão · perde a arma da mão</span></button>)}
      {defendingActions.map(action=><button key={`defending:${action.itemId}:${action.amount}`} type="button" disabled={disabled} className="block w-full min-h-10 rounded-xl bg-[#3a2a1c] text-left text-sm text-[#f3e6d0] px-3 py-2" onClick={()=>{onAction(action);setDrawer(null);}}>Defensora +{action.amount} CA <span className="block text-xs text-[#b9a48a]">–{action.amount} ataque e dano · ação livre até próximo turno</span></button>)}
      {weaponCommands.map(action=>isElementCommandProperty(action.abilityId)&&(
        <button key={`${action.itemId}:${action.abilityId}`} type="button" disabled={disabled}
          className={`block w-full rounded-xl bg-[#3a2a1c] text-left text-sm text-[#f3e6d0] hover:bg-[#4c3826] disabled:opacity-45 ${phone?"min-h-12 px-4 py-2.5":"px-3 py-2"}`}
          onClick={()=>{onAction(action);setDrawer(null);}}>
          {action.armed?"Ativar":"Desativar"} {ELEMENT_COMMAND_LABEL[action.abilityId]}
          <span className="block text-xs text-[#b9a48a]">Palavra de comando · ação padrão</span>
        </button>
      ))}
      {swaps.map((action) => (
        <button
          key={`${action.itemId}:${action.drop ? "drop" : "sheathe"}`}
          type="button"
          disabled={disabled}
          className={`block w-full rounded-xl bg-[#3a2a1c] text-left text-sm text-[#f3e6d0] hover:bg-[#4c3826] disabled:opacity-45 ${
            phone ? "min-h-12 px-4 py-2.5" : "px-3 py-2"
          }`}
          onClick={() => {
            onAction(action);
            setDrawer(null);
          }}
        >
          {swapLabel(actor, action)}
        </button>
      ))}
    </div>
  );

  const itemChoices = items.filter(
    (action, index, list) =>
      list.findIndex((other) => other.itemId === action.itemId && other.targetId === action.targetId) === index,
  );
  const itemList = (
    <div className="space-y-1.5">
      {itemChoices.map((action) => (
        <button
          key={`${action.itemId}:${action.targetId}`}
          type="button"
          disabled={disabled}
          className={`block w-full rounded-xl bg-[#3a2a1c] text-left text-sm text-[#f3e6d0] hover:bg-[#4c3826] disabled:opacity-45 ${
            phone ? "min-h-12 px-4 py-2.5" : "px-3 py-2"
          }`}
          onClick={() => {
            onAction(action);
            setDrawer(null);
          }}
        >
          {getCatalogItem(action.itemId)?.name ?? action.itemId}
          {action.targetId && action.targetId !== actor?.id ? ` · ${nameFor(action.targetId)}` : ""}
        </button>
      ))}
    </div>
  );

  const invocationsContent = actor && hasWarlockPowers && (
    <div className="space-y-3">
      <div className="rounded-xl border border-purple-700/40 bg-[#1f1426] px-3 py-2 text-xs text-purple-100">
        <p className="font-semibold text-purple-200">
          Bruxo efetivo nv {effInvLevel} · NC {actor.invocationCasterLevel ?? effInvLevel} · Rajada{" "}
          {effectiveHellfire ? `${baseBlastDice + hfExtraDice}d6 (Infernal)` : `${baseBlastDice}d6`}
        </p>
        {(actorNoCon || actorConDmg > 0 || actorConDrain > 0) && (
          <p className="mt-1 text-[11px] text-rose-200">
            {actorNoCon
              ? "Sem Constituição (Constructo/Imune): Fogo Infernal bloqueado."
              : `CON ${actorEffCon}/${actor.abilities.con}${actorConDmg > 0 ? ` · −${actorConDmg} dano` : ""}${actorConDrain > 0 ? ` · −${actorConDrain} dreno` : ""}`}
          </p>
        )}
        {actorBoundVestiges.length > 0 && (
          <p className="mt-1 text-[11px] text-teal-200">
            Pacto ativo:{" "}
            {actorBoundVestiges
              .map((p) => {
                const v = getVestige(p.vestigeId);
                return `${v?.namePt ?? p.vestigeId} (${p.pactQuality === "good" ? "Bom" : "Ruim"})`;
              })
              .join(", ")}{" "}
            · sinal/influência manuais
          </p>
        )}
      </div>

      {hellfireLvl > 0 && (
        <button
          type="button"
          disabled={disabled || !canPayHellfire}
          aria-pressed={effectiveHellfire}
          title={
            hellfireBlockedReason ??
            `Adiciona +${hfExtraDice}d6 de dano infernal (ignora resistência/imunidade a fogo) ao custo de 1 ponto de dano de CON`
          }
          className={`flex w-full items-center justify-between rounded-xl border px-3 text-left text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            phone ? "min-h-11 py-2" : "py-2"
          } ${
            effectiveHellfire
              ? "border-red-500 bg-red-950/85 text-red-100"
              : "border-[#d4a054]/25 bg-[#231912] text-[#e6d7be] hover:bg-[#2f2218]"
          }`}
          onClick={() => setHellfireArmed((v) => !v)}
        >
          <div>
            <p className="font-semibold">Fogo Infernal (+{hfExtraDice}d6 · −1 CON)</p>
            <p className="text-[11px] opacity-80">
              {hellfireBlockedReason ?? "Energia infernal não-fogo · paga 1 dano CON na ativação"}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-black/35 px-2 py-0.5 text-[11px]">
            {effectiveHellfire ? "Ativo" : "Desligado"}
          </span>
        </button>
      )}

      {availableEssenceIds.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
            Essência mística
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={disabled}
              aria-pressed={activeEssenceId === null}
              onClick={() => setSelectedEssenceId(null)}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                activeEssenceId === null
                  ? "border-purple-400 bg-purple-800 text-white"
                  : "border-[#3a2a1c] bg-[#231912] text-[#e6d7be]"
              }`}
            >
              Normal
            </button>
            {availableEssenceIds.map((essId) => {
              const inv = getWarlockInvocation(essId);
              const selected = activeEssenceId === essId;
              return (
                <button
                  key={essId}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => setSelectedEssenceId(essId)}
                  className={`rounded-full border px-2.5 py-1 text-xs ${
                    selected
                      ? "border-purple-400 bg-purple-800 text-white"
                      : "border-[#3a2a1c] bg-[#231912] text-[#e6d7be]"
                  }`}
                >
                  {inv?.namePt ?? essId}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(hasSpearOption || canInvocationDefensive) && (
        <div className="flex flex-wrap gap-1.5">
          {hasSpearOption && (
            <button
              type="button"
              disabled={disabled}
              aria-pressed={activeSpearShape}
              onClick={() => setUseSpearShape((v) => !v)}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                activeSpearShape
                  ? "border-purple-400 bg-purple-800 text-white"
                  : "border-[#3a2a1c] bg-[#231912] text-[#e6d7be]"
              }`}
            >
              Lança Mística (75 m)
            </button>
          )}
          {canInvocationDefensive && (
            <button
              type="button"
              disabled={disabled}
              aria-pressed={defensiveCast}
              onClick={() => onDefensiveCast?.(!defensiveCast)}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                defensiveCast
                  ? "border-[#c45c26] bg-[#c45c26] text-white"
                  : "border-[#3a2a1c] bg-[#231912] text-[#e6d7be]"
              }`}
            >
              Na defensiva
            </button>
          )}
        </div>
      )}

      <section className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
          Rajada Mística (toque à distância · {activeSpearShape ? "75 m" : "18 m"})
        </p>
        {matchedBlastTargets.length > 0 ? (
          matchedBlastTargets.map((act) => (
            <button
              key={`blast-${act.targetId}`}
              type="button"
              disabled={disabled}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border border-purple-500/45 bg-purple-950/85 px-3 text-left text-sm text-white hover:bg-purple-900 ${
                phone ? "min-h-12 py-2.5" : "py-2"
              }`}
              onClick={() => {
                onAction(act);
                setDrawer(null);
              }}
            >
              <span className="font-medium">
                {effectiveHellfire ? "Rajada Infernal" : "Rajada Mística"} → {nameFor(act.targetId)}
              </span>
              <span className="shrink-0 text-xs text-purple-200">
                {effectiveHellfire ? `${baseBlastDice + hfExtraDice}d6` : `${baseBlastDice}d6`}
              </span>
            </button>
          ))
        ) : (
          <p className="text-xs text-[#b9a48a]">Nenhum alvo ao alcance ou ação padrão indisponível.</p>
        )}
      </section>

      {(actor.warlockInvocations?.includes("eldritch-glaive") || glaiveActions.length > 0) && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
              Glaive Mística (rodada completa · 3 m)
            </p>
            {actor.eldritchGlaiveActive && (
              <span className="rounded-full bg-purple-800/80 px-2 py-0.5 text-[10px] text-purple-100">
                Ativa (AoO)
              </span>
            )}
          </div>
          {matchedGlaiveTargets.length > 0 ? (
            matchedGlaiveTargets.map((act) => (
              <button
                key={`glaive-${act.targetId}`}
                type="button"
                disabled={disabled}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border border-fuchsia-500/45 bg-fuchsia-950/80 px-3 text-left text-sm text-white hover:bg-fuchsia-900 ${
                  phone ? "min-h-12 py-2.5" : "py-2"
                }`}
                onClick={() => {
                  onAction(act);
                  setDrawer(null);
                }}
              >
                <span className="font-medium">
                  {effectiveHellfire ? "Glaive Infernal" : "Glaive Mística"} → {nameFor(act.targetId)}
                </span>
                <span className="shrink-0 text-xs text-fuchsia-200">Toque · iterativos</span>
              </button>
            ))
          ) : (
            <p className="text-xs text-[#b9a48a]">
              {actor.usedStandard || actor.usedMove || actor.usedFullRound || actor.movedThisTurn
                ? "Rodada completa indisponível neste turno. Use a Glaive antes de gastar movimento ou ação padrão."
                : "Requer inimigo percebido a até 3 m e sem cobertura total."}
            </p>
          )}
        </section>
      )}

      {knownInvocations.some((inv) => inv.category === "utility") && (
        <section aria-label="Invocações utilitárias" className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
            Invocações utilitárias · à vontade
          </p>
          {knownInvocations.filter((inv) => inv.category === "utility").map((inv) => {
            const active = actor.activeEffects?.some((eff) => eff.effectSpecId === `invocation:${inv.id}` &&
              (eff.remainingRounds == null || eff.remainingRounds > 0) &&
              (eff.remainingSeconds == null || eff.remainingSeconds > 0));
            const act = utilityInvocationActions.find((a) => a.abilityId === inv.id &&
              Boolean(a.defensive) === (defensiveCast && canInvocationDefensive));
            const hint = inv.support !== "executable"
              ? (inv.support === "manual" ? "Arbitragem do Mestre" : "Somente na ficha")
              : !act ? "Temporariamente indisponível" : "Ação padrão · sem slot";
            return (
              <button
                key={inv.id}
                type="button"
                disabled={disabled || !act}
                title={inv.summaryPt}
                onClick={() => { if (act) { onAction(act); setDrawer(null); } }}
                className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-purple-500/45 bg-purple-950/70 p-2.5 text-left text-sm text-purple-100 disabled:opacity-55"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{inv.namePt}{active ? " · Ativa" : ""}</span>
                  <span className="block text-xs text-purple-200">{hint}</span>
                </span>
              </button>
            );
          })}
        </section>
      )}
      {(hellfireLvl >= 2 || (actor.fiendishResilienceHeal ?? 0) > 0) && (
        <section aria-label="Habilidades infernais" className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">Habilidades infernais</p>
          {(actor.fiendishResilienceHeal ?? 0) > 0 && (
            <button type="button" disabled={disabled || !fiendishResilienceAction}
              onClick={() => { if (fiendishResilienceAction) { onAction(fiendishResilienceAction); setDrawer(null); } }}
              className="w-full rounded-xl border border-emerald-500/50 bg-emerald-950/75 px-3 py-2 text-left text-sm text-emerald-100 disabled:opacity-55">
              <span className="block font-medium">Resiliência Infernal</span>
              <span className="block text-xs">Ação livre · Cura Acelerada {actor.fiendishResilienceHeal}/rod durante 2 min · {actor.fiendishResilienceRemaining ?? 0} uso(s) restante(s)</span>
            </button>
          )}
          {hellfireLvl >= 2 && (
            <div className="rounded-xl border border-[#d4a054]/30 bg-[#201912] px-3 py-2 text-xs text-[#e6d7be]">
              {legal.some(a=>a.type==="hellfire-practice-enlarge"||a.type==="hellfire-practice-stow") ? <>
                <p className="font-medium">Infusão Infernal · Treino local</p>
                <p>Ampliar Alcance · Enganar Item (Take 10 voluntário). Sacar movimento + Infusão rápida + ativar padrão. 1 carga e 1 uso diário.</p>
                {legal.filter(a=>a.type==="hellfire-practice-enlarge"||a.type==="hellfire-practice-stow").map(a=>{
                  const wand=actor.consumableInstances?.find(i=>i.instanceId===a.consumableInstanceId);
                  const name=combatantNames?.[a.targetId??""]??targets.find(t=>t.id===a.targetId)?.name;
                  return <button key={`${a.type}:${a.consumableInstanceId}:${a.targetId}`} type="button" disabled={disabled} className="mt-2 block w-full min-h-10 rounded-lg border border-amber-500/40 p-2 text-left text-sm" onClick={()=>{onAction(a);setDrawer(null);}}>{a.type==="hellfire-practice-stow"?"Guardar varinha (movimento)":`Sacar e infundir ${wand?.namePt??"Varinha"} (${wand?.charges??0} cargas) → ${name??"Alvo"}`}<span className="block text-xs opacity-80">Instância: {a.consumableInstanceId?.slice(-8)}</span></button>;
                })}
              </> : massCastCombat?.localHellfireWandPractice?.actorId===actor.id ? <>
                <p className="font-medium">Infusão Infernal · Treino local</p>
                <p>{massCastCombat.localHellfireWandPractice.heldInstanceId?"Varinha permanece empunhada. Guarde-a com ação de movimento quando disponível.":"Sem ativação elegível neste turno."} {actor.hellfireInfusionRemaining??0} uso(s) diário(s) restante(s).</p>
              </> : <p className="font-medium">Infusão Infernal · Arbitragem do Mestre</p>}
              {!massCastCombat?.localHellfireWandPractice&&!legal.some(a=>a.type==="hellfire-practice-enlarge"||a.type==="hellfire-practice-stow")&&<p>Exige item com cargas e metamagia. Fora do piloto elegível, nenhum uso é consumido.</p>}
            </div>
          )}
          {hellfireLvl >= 3 && (
            <button type="button" disabled={disabled || !toggleShieldAction}
              onClick={() => { if (toggleShieldAction) { onAction(toggleShieldAction); setDrawer(null); } }}
              aria-pressed={Boolean(actor.hellfireShieldArmed)}
              className="w-full rounded-xl border border-red-500/50 bg-red-950/70 px-3 py-2 text-left text-sm text-red-100 disabled:opacity-55">
              <span className="block font-medium">Escudo Infernal ({actor.hellfireShieldArmed ? "Armado" : "Desarmado"})</span>
              <span className="block text-xs">Confirmação reativa a ataque corpo a corpo · ação imediata · −1 CON se ativado</span>
            </button>
          )}
        </section>
      )}
      {knownInvocations.length === 0 && (
        <p role="status" className="text-xs text-[#b9a48a]">Nenhuma invocação conhecida consta nesta ficha de combate. Confira a seleção na ficha e inicie um combate novo.</p>
      )}
    </div>
  );

  const spellStandardSpent = Boolean(actor && (actor.usedStandard || actor.usedFullRound));
  const spellCastBlockBanner =
    !actor
      ? null
      : !formCastCheck.allowed
        ? formCastCheck.reason ?? "Conjuração bloqueada na forma atual (exige Magia Natural)."
        : isActorGrappled && !canCastLegal
          ? "Agarrado: magias com componentes gestuais/materiais estão bloqueadas."
          : spellStandardSpent && !canCastLegal
            ? "Ação padrão já gasta neste turno (ex.: após transformar) — magias disponíveis no próximo turno."
            : null;

  const manualAnyspellEntries = (actor?.preparedEntries ?? []).filter(
    (entry) => Boolean(entry.viaAnyspell?.requiresManualAdjudication) && !entry.spent,
  );
  const unpreparedAnyspellEntries = (actor?.preparedEntries ?? []).filter(
    (entry) => isAnyspellSpellId(entry.spellId) && !entry.viaAnyspell && !entry.spent,
  );
  const actorAsfPercent = Math.max(0, Math.min(100, actor?.arcaneSpellFailurePercent ?? 0));
  const actorWisMod = actor ? abilityModifier(actor.abilities.wis) : 0;

  const spellList = (
    <SpellPickerSearch key={actorId} spells={spells} phone={phone} onClose={() => setDrawer(null)}>
      {(filteredSpells) => <div className="space-y-2">
      {spellCastBlockBanner && (
        <p
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-950/55 px-3 py-2 text-xs text-amber-100"
        >
          {spellCastBlockBanner}
        </p>
      )}
      {canDefensive && (
        <div className="space-y-1">
          <button
            type="button"
            disabled={disabled}
            title="Faz teste de Concentração (CD 15 + círculo) para não provocar ataque de oportunidade ao conjurar"
            className={`flex w-full items-center justify-between rounded-xl border px-3 text-left text-xs font-medium ${
              phone ? "min-h-11 py-2" : "py-2"
            } ${
              defensiveCast
                ? "border-[#c45c26] bg-[#c45c26]/25 text-[#f0c36a]"
                : "border-[#d4a054]/20 bg-[#231912] text-[#e6d7be] hover:bg-[#2f2218]"
            }`}
            onClick={() => onDefensiveCast?.(!defensiveCast)}
          >
            <span>Conjurar na defensiva</span>
            <span className="rounded-full bg-[#1a120e]/80 px-2 py-0.5 text-[11px]">
              {defensiveCast ? "Ativo" : "Desligado"}
            </span>
          </button>
          <p className="px-1 text-[11px] text-[#b9a48a]">
            Ameaçado: conjurar provoca AoO; ative defensiva para teste de Concentração (CD 15 + círculo).
          </p>
        </div>
      )}
      {spells.length === 0 ? (
        <p className="px-2 py-2 text-xs text-[#b9a48a]">
          Sem magias preparadas ou espaços disponíveis neste combate.
        </p>
      ) : filteredSpells.length === 0 ? (
        <p className="px-2 py-3 text-xs text-[#b9a48a]">Nenhuma magia encontrada. Tente outro nome ou círculo.</p>
      ) : (
        <div className={phone ? "grid grid-cols-1 gap-2" : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-2"}>
          {filteredSpells.map((spell) => {
            const exactRoute = EXACT_PREPARED_TARGET_SPELLS.has(spell.id);
            // An exact candidate must come from the host-provided legal list,
            // not be synthesized from the grimoire or an unavailable action.
            const exactIds = spell.exactPreparedGroupIds ?? (spell.preparedEntryId ? [spell.preparedEntryId] : []);
            const exactLegal = exactRoute ? exactIds.find((entryId) => legal.some((action) =>
              action.type === "cast" && !action.continueCast && action.actorId === actor?.id &&
              action.spellId === spell.id && action.preparedEntryId === entryId &&
              actor?.preparedEntries?.some((entry) => entry.entryId === entryId && entry.spellId === spell.id && entry.executable && !entry.spent),
            )) : undefined;
            const selected =
              spellId === spell.id &&
              (spell.exactPreparedGroupIds ? Boolean(spellEntryId && spell.exactPreparedGroupIds.includes(spellEntryId)) : spell.preparedEntryId
                ? spellEntryId === spell.preparedEntryId || (!spell.explicitSelfSlot && !spellEntryId)
                : !spellEntryId || Boolean(actor?.preparedEntries?.some((entry) =>
                    entry.entryId === spellEntryId && entry.spellId === spell.id &&
                    !entry.viaAnyspell && !entry.preparedMetamagic,
                  )));
            const isTransformSpell = spell.id === "polymorph" || spell.id === "draconic-polymorph";
            const legalForSpell = exactRoute ? Boolean(exactLegal) : isTransformSpell
              ? polymorphActions.some((action) =>
                  action.transformationSource === spell.id &&
                  (spell.preparedEntryId
                    ? action.preparedEntryId === spell.preparedEntryId
                    : !action.preparedEntryId ||
                      !actor?.preparedEntries?.find((entry) => entry.entryId === action.preparedEntryId)?.viaAnyspell),
                )
              : legal.some(
              (act) =>
                act.type === "cast" &&
                act.spellId === spell.id &&
                (spell.preparedEntryId
                  ? spell.explicitSelfSlot
                    ? matchesReadyPreparedSlot(actor, spell.preparedEntryId, act)
                    : act.preparedEntryId === spell.preparedEntryId
                  : !act.preparedEntryId),
            );
            const unavailableReason = legalForSpell
              ? null
              : !formCastCheck.allowed
                ? "Exige Magia Natural"
                : spellStandardSpent
                  ? "Ação padrão gasta"
                  : isActorGrappled
                    ? "Bloqueada agarrado"
                    : spell.id === "polymorph" || spell.id === "draconic-polymorph"
                      ? "Requer conjuração livre e espaço para forma"
                      : spell.id === "spikes"
                        ? "Exige arma de madeira equipada no toque"
                        : spell.id === "luminous-armor-greater"
                          ? "Exige conjurador e alvo Bondosos"
                          : spell.id === "magic-vestment"
                            ? "Exige NC 4+ e alvo no toque"
                            : spell.id === "magic-weapon"
                              ? "Exige arma manufaturada no toque"
                              : spell.id === "magic-weapon-greater"
                                ? "Exige NC 4+ e arma manufaturada no alcance Curto"
                                : spell.id === "magic-fang" || spell.id === "magic-fang-greater"
                                  ? "Exige criatura viva com arma natural no alcance"
                                  : spell.id === "shield-other"
                                    ? "Exige outro aliado voluntário no alcance Curto"
                                    : spell.id === "death-ward"
                                      ? "Exige criatura viva no toque"
                                      : spell.id === "spell-immunity" || spell.id === "spell-immunity-greater"
                                        ? "Exige NC 4+ e alvo no toque"
                                        : spell.id === "restoration-lesser"
                                          ? "Exige ação de rodada completa (3 rodadas) e aliado vivo no toque"
                                          : spell.id === "break-enchantment"
                                            ? "Exige ação de rodada completa (1 minuto / 10 rodadas) e alvo no alcance Curto"
                                            : spell.id === "remove-paralysis"
                                              ? "Exige até 4 aliados elegíveis no alcance Curto"
                                              : spell.id === "remove-blindness-deafness"
                                                ? "Exige aliado no toque"
                                                : spell.id === "remove-disease"
                                                  ? "Exige aliado vivo no toque"
                                                  : spell.id === "dispel-magic-greater"
                                                    ? "Exige alvo no alcance Médio"
                                                    : spell.id === "spell-resistance"
                                                      ? "Exige aliado no toque"
                                                      : "Sem alvo elegível no alcance";
            const anyspell = spell.viaAnyspell;
            const anyspellDc = anyspell ? 10 + anyspell.arcaneCircle + actorWisMod : null;
            return (
              <button
                key={spell.entryKey ?? spell.id}
                type="button"
                disabled={disabled || (exactRoute && !legalForSpell)}
                title={
                  unavailableReason
                    ? `${spell.name} — indisponível agora (${unavailableReason})`
                    : anyspell
                      ? `${spell.name} via ${ANYSPELL_RULE_SPECS[anyspell.anyspellSpellId].namePt} (Domínio ${anyspell.domainSlotCircle}º · ${ARCANE_LIST_LABEL_PT[anyspell.arcaneListId]} ${anyspell.arcaneCircle}º · NC ${anyspell.casterLevel} · CD ${anyspellDc} SAB · ${anyspell.hasSomaticComponent && actorAsfPercent > 0 ? `Falha arcana ${actorAsfPercent}%` : "Sem ASF"})`
                      : isP1bMultiTargetSpell(spell.id)
                        ? `${spell.name} — selecione os alvos e confirme em Conjurar`
                        : spell.target === "ally"
                        ? `${spell.name} — clique no próprio token ou aliado ao alcance`
                        : undefined
                }
                className={`flex min-w-0 w-full items-center justify-between gap-3 rounded-xl text-left text-sm transition-colors disabled:opacity-45 ${
                  phone ? "min-h-12 px-3.5 py-2.5" : "min-h-12 px-3 py-2"
                } ${
                  selected
                    ? "bg-[#c45c26] text-white"
                    : unavailableReason
                      ? "bg-[#2a1f16] text-[#a9947b] hover:bg-[#35271c]"
                      : anyspell
                        ? "border border-violet-500/45 bg-[#2a1f33] text-[#f3e6d0] hover:bg-[#362842]"
                        : "bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4c3826]"
                }`}
                onClick={() => {
                  if (spell.id === "polymorph" || spell.id === "draconic-polymorph") {
                    if (legalForSpell) setDrawer("transform");
                    return;
                  }
                  if (exactRoute) {
                    if (!exactLegal) return;
                    onSpell(spell.id, exactLegal);
                  } else if (spell.preparedEntryId) onSpell(spell.id, spell.preparedEntryId);
                  else onSpell(spell.id);
                  setDrawer(null);
                }}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="min-w-0 whitespace-normal break-words font-medium">{spell.name}</p>
                    {anyspell && (
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0 text-[10px] font-semibold ${
                          selected
                            ? "bg-black/25 text-white"
                            : "border border-violet-400/50 bg-violet-950/80 text-violet-200"
                        }`}
                      >
                        Anyspell · Dom {anyspell.domainSlotCircle}º
                      </span>
                    )}
                  </div>
                  <p className={`text-[11px] ${selected ? "text-white/80" : "text-[#b9a48a]"}`}>
                    {anyspell
                      ? `Arcana ${anyspell.arcaneCircle}º · ${SPELL_TARGET_LABEL[spell.target]} · NC ${anyspell.casterLevel} · CD ${anyspellDc}${
                          anyspell.hasSomaticComponent && actorAsfPercent > 0
                            ? ` · ASF ${actorAsfPercent}%`
                            : ""
                        }`
                      : `${spell.level === 0 ? "Truque" : `Nv ${spell.level}`} · ${SPELL_TARGET_LABEL[spell.target]}`}
                    {unavailableReason ? ` · ${unavailableReason}` : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    selected ? "bg-black/25 text-white" : "bg-[#1a120e]/70 text-[#d4a054]"
                  }`}
                >
                  ×{spell.remaining}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {actor?.pendingSpellCast &&
        (() => {
          const contPlain = legal.find(
            (act) => act.type === "cast" && act.continueCast && !act.defensive,
          );
          const contDef = legal.find(
            (act) => act.type === "cast" && act.continueCast && act.defensive,
          );
          const contAction = defensiveCast ? (contDef ?? contPlain) : (contPlain ?? contDef);
          let pendingName = actor.pendingSpellCast.spellId;
          try {
            pendingName = getSpell(actor.pendingSpellCast.spellId).name;
          } catch {
            // mantém ID canônico
          }
          return (
            <section className="space-y-2 rounded-xl border border-amber-500/50 bg-amber-950/35 p-3 text-xs text-amber-100">
              <p className="font-semibold text-amber-200">
                Conjuração contínua: {pendingName} (rodada {actor.pendingSpellCast.roundsCompleted}/
                {actor.pendingSpellCast.roundsTotal})
              </p>
              <p className="text-[11px] text-amber-100/85">
                Exige ações de rodada completa consecutivas; outra ação ou falha de Concentração cancela a magia.
              </p>
              {contAction && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onAction(contAction);
                    setDrawer(null);
                  }}
                  className="rounded-lg border border-amber-400/70 bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  Continuar {pendingName} (rodada {actor.pendingSpellCast.roundsCompleted + 1}/
                  {actor.pendingSpellCast.roundsTotal})
                </button>
              )}
            </section>
          );
        })()}
      {(() => {
        const blockedPrepared = (actor?.preparedEntries ?? []).filter(
          (entry) => !entry.spent && Boolean(spellMandatoryResourceBlockReason(entry.spellId)),
        );
        if (blockedPrepared.length === 0) return null;
        const uniqueBlocked = Array.from(
          new Map(blockedPrepared.map((entry) => [entry.spellId, entry])).values(),
        );
        return (
          <section className="space-y-1.5 rounded-xl border border-amber-600/45 bg-amber-950/25 p-3 text-xs text-amber-100">
            <p className="font-semibold text-amber-200">
              Preparos bloqueados por componente/foco/XP obrigatório
            </p>
            <ul className="space-y-1">
              {uniqueBlocked.map((entry) => {
                let spellName = entry.spellId;
                try {
                  spellName = getSpell(entry.spellId).name;
                } catch {
                  // fallback
                }
                return (
                  <li key={entry.entryId} className="text-[11px] text-amber-100/90">
                    <strong className="text-amber-200">{spellName}:</strong>{" "}
                    {spellMandatoryResourceBlockReason(entry.spellId)}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })()}
      {actor?.clericCureConversionEnabled && (
        <section className="space-y-2 rounded-xl border border-emerald-600/40 bg-emerald-950/30 p-3 text-xs text-emerald-100">
          <p className="text-sm font-medium">Conversão espontânea de cura</p>
          <p>Perder uma magia preparada normal para curar, sem ocupar outro espaço.</p>
          {conversionSources.length === 0 ? <p>Sem preparo e alvo de toque elegíveis neste turno. Domínio, Anyspell e preparos metamágicos não entram nesta conversão.</p> : (
            <>
              <label className="block">Preparação a perder
                <select aria-label="Preparação a perder" className="mt-1 w-full rounded border border-emerald-500/50 bg-[#141e15] p-2"
                  value={cureChoice?.entryId ?? ""} onChange={event=>{conversionMass.clear();setCureConversionChoice({actorId:actor.id,entryId:event.target.value,spellId:""});}}>
                  <option value="">Escolher explicitamente</option>
                  {conversionSources.map((entry,i)=><option key={entry.entryId} value={entry.entryId}>
                    {getSpell(entry.spellId).name} · {entry.circle}º círculo · preparo {i+1}
                  </option>)}
                </select>
              </label>
              {cureChoice && (
                <label className="block">Cura a conjurar
                  <select aria-label="Cura a conjurar" className="mt-1 w-full rounded border border-emerald-500/50 bg-[#141e15] p-2"
                    value={conversionSpellIds.includes(cureChoice.spellId) ? cureChoice.spellId : ""}
                    onChange={event=>{conversionMass.clear();setCureConversionChoice({...cureChoice,spellId:event.target.value});}}>
                    <option value="">Selecionar magia de cura</option>
                    {conversionSpellIds.map(id=><option key={id} value={id}>{getSpell(id).name} · {getSpell(id).levelsByList?.cleric}º círculo</option>)}
                  </select>
                </label>
              )}
              {cureChoice?.spellId && isP1bMultiTargetSpell(cureChoice.spellId) && (
                conversionMass.selection ? <MassCastPicker selection={conversionMass.selection} phone={phone} disabled={disabled} onAction={action=>{onAction(action);setCureConversionChoice(null);setDrawer(null);}}/> : <p>Seleção múltipla indisponível neste contexto.</p>
              )}
              {selectedConversionActions.length > 0 && !isP1bMultiTargetSpell(cureChoice?.spellId??"") && (
                <div className="space-y-1">
                  {selectedConversionActions.some(a=>a.defensive) && <p>{selectedConversionActions.some(a=>!a.defensive)?"Escolha defensiva para evitar AoO ou normal para aceitar a reação.":"Conjuração na defensiva (teste de Concentração)."}</p>}
                  <div className="flex flex-wrap gap-2">
                    {selectedConversionActions.map(action=>{
                      const name=action.targetId===actor.id ? actor.name : combatantNames?.[action.targetId ?? ""] ?? targets.find(t=>t.id===action.targetId)?.name;
                      if (!name) return null;
                      return <button key={`${action.targetId}:${Boolean(action.defensive)}`} type="button" disabled={disabled}
                        className="min-h-10 rounded border border-emerald-500/60 px-3 py-2"
                        onClick={()=>{onAction(action);setCureConversionChoice(null);setDrawer(null);}}>
                        Curar {name}{selectedConversionActions.some(a=>a.defensive)&&selectedConversionActions.some(a=>!a.defensive)?action.defensive?" · Defensiva":" · Provoca AoO":""}
                      </button>;
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
      {actor?.clericInflictConversionEnabled && (
        <section className="space-y-2 rounded-xl border border-rose-600/40 bg-rose-950/30 p-3 text-xs text-rose-100">
          <p className="text-sm font-medium">Conversão espontânea de infligir</p>
          <p>Perder uma magia preparada normal para canalizar energia negativa (Clérigo que repreende mortos-vivos).</p>
          {inflictSources.length === 0 ? (
            <p>Sem preparo normal e alvo elegíveis neste turno. Domínio, Anyspell e preparos metamágicos não entram nesta conversão.</p>
          ) : (
            <>
              <label className="block">
                Preparação a perder (Infligir)
                <select
                  aria-label="Preparação a perder (Infligir)"
                  className="mt-1 w-full rounded border border-rose-500/50 bg-[#1e1214] p-2"
                  value={inflictChoice?.entryId ?? ""}
                  onChange={(event) =>
                    setInflictConversionChoice({
                      actorId: actor.id,
                      entryId: event.target.value,
                      spellId: "",
                      targetIds: [],
                    })
                  }
                >
                  <option value="">Escolher explicitamente</option>
                  {inflictSources.map((entry, i) => (
                    <option key={entry.entryId} value={entry.entryId}>
                      {getSpell(entry.spellId).name} · {entry.circle}º círculo · preparo {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              {inflictChoice && (
                <label className="block">
                  Infligir a conjurar
                  <select
                    aria-label="Infligir a conjurar"
                    className="mt-1 w-full rounded border border-rose-500/50 bg-[#1e1214] p-2"
                    value={inflictConversionSpellIds.includes(inflictChoice.spellId) ? inflictChoice.spellId : ""}
                    onChange={(event) =>
                      setInflictConversionChoice({
                        ...inflictChoice,
                        spellId: event.target.value,
                        targetIds: [],
                      })
                    }
                  >
                    <option value="">Selecionar magia de infligir</option>
                    {inflictConversionSpellIds.map((id) => (
                      <option key={id} value={id}>
                        {getSpell(id).name} · {getSpell(id).levelsByList?.cleric}º círculo
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {selectedInflictConversionActions.length > 0 && inflictChoice && (
                <div className="space-y-1.5">
                  {selectedInflictConversionActions.some((a) => a.defensive) && (
                    <p>{selectedInflictConversionActions.some(a=>!a.defensive)?"Escolha defensiva para evitar AoO ou normal para aceitar a reação.":"Conjuração na defensiva (teste de Concentração)."}</p>
                  )}
                  {isR2InflictMassSpellId(inflictChoice.spellId) ? (
                    (() => {
                      const eligibleIds = Array.from(
                        new Set(selectedInflictConversionActions.map((a) => a.targetId!).filter(Boolean)),
                      );
                      const maxT = getP1bMaxTargets(inflictChoice.spellId, actor.casterLevel) ?? eligibleIds.length;
                      const chosenIds = inflictChoice.targetIds.filter((id) => eligibleIds.includes(id));
                      const firstAction = selectedInflictConversionActions.find(
                        (a) => a.targetId === chosenIds[0],
                      );
                      return (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap gap-1.5">
                            {eligibleIds.map((tid) => {
                              const picked = chosenIds.includes(tid);
                              const label =
                                combatantNames?.[tid] ??
                                targets.find((t) => t.id === tid)?.name ??
                                tid;
                              return (
                                <button
                                  key={tid}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => {
                                    const nextIds = picked
                                      ? chosenIds.filter((x) => x !== tid)
                                      : chosenIds.length < maxT
                                        ? [...chosenIds, tid]
                                        : chosenIds;
                                    setInflictConversionChoice({ ...inflictChoice, targetIds: nextIds });
                                  }}
                                  className={`min-h-9 rounded border px-2.5 py-1 text-xs ${
                                    picked
                                      ? "border-rose-400 bg-rose-700 text-white"
                                      : "border-rose-500/50 bg-[#1e1214] text-rose-100"
                                  }`}
                                >
                                  {picked ? "✓ " : ""}
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                          {chosenIds.length > 0 && firstAction && (
                            <button
                              type="button"
                              disabled={disabled}
                              className="min-h-10 rounded border border-rose-400 bg-rose-600 px-3 py-2 font-semibold text-white"
                              onClick={() => {
                                onAction({
                                  ...firstAction,
                                  targetId: chosenIds[0],
                                  targetIds: chosenIds,
                                });
                                setInflictConversionChoice(null);
                                setDrawer(null);
                              }}
                            >
                              Converter em {getSpell(inflictChoice.spellId).name} ({chosenIds.length}/{maxT} · máx. 9 m)
                            </button>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selectedInflictConversionActions.map((action) => {
                        const name =
                          action.targetId === actor.id
                            ? actor.name
                            : (combatantNames?.[action.targetId ?? ""] ??
                              targets.find((t) => t.id === action.targetId)?.name);
                        if (!name) return null;
                        return (
                          <button
                            key={`${action.targetId}:${Boolean(action.defensive)}`}
                            type="button"
                            disabled={disabled}
                            className="min-h-10 rounded border border-rose-500/60 px-3 py-2"
                            onClick={() => {
                              onAction(action);
                              setInflictConversionChoice(null);
                              setDrawer(null);
                            }}
                          >
                            Infligir em {name}{selectedInflictConversionActions.some(a=>a.defensive)&&selectedInflictConversionActions.some(a=>!a.defensive)?action.defensive?" · Defensiva":" · Provoca AoO":""}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}
      {actor?.feats.includes("divine-metamagic") &&
        (actor.divineMetamagicFeatId === "persistent-spell" || actor.divineMetamagicFeatId === "extend-spell") && (
        <div className="space-y-2 border-t border-[#3a2a1c] pt-2">
          <p className="text-xs font-semibold text-amber-300">
            Metamagia Divina · {actor.turnUndeadRemaining ?? 0}/{actor.turnUndeadMax ?? 0} expulsões
          </p>
          {(actor.preparedEntries ?? []).filter(entry => !entry.spent && !entry.viaAnyspell).map(entry => {
            const meta: DurationMetamagic = {featId: actor.divineMetamagicFeatId as DurationMetamagic["featId"], paidWithDmm: true};
            const reason = validateDivineMetamagic(actor, entry, meta);
            const spell = filteredSpells.find(s => s.id === entry.spellId);
            if (!spell) return null;
            const casts = legal.filter(act => act.type === "cast" && act.spellId === entry.spellId &&
              (!act.preparedEntryId || act.preparedEntryId === entry.entryId) &&
              Boolean(act.defensive) === defensiveCast);
            return <div key={entry.entryId} className="rounded-xl bg-[#2a1f16] p-2 text-xs text-[#e6d7be]">
              <p>{spell.name} · {meta.featId === "persistent-spell" ? "Persistir (24h)" : "Estender (×2)"}
                {" · "}{metamagicCost(meta.featId)} expulsões</p>
              {reason ? <p className="text-[#b9a48a]">{reason}</p> : casts.length === 0
                ? <p className="text-[#b9a48a]">Sem alvo legal neste turno</p>
                : isP1bMultiTargetSpell(entry.spellId)
                  ? <DivineMetamagicMassTargets combat={massCastCombat??null} actor={actor} casts={casts}
                      entryId={entry.entryId} spellId={entry.spellId} meta={meta}
                      phone={phone} disabled={disabled} defensive={defensiveCast}
                      onAction={action=>{onAction(action);setDrawer(null);}}/>
                  : <div className="mt-1 flex flex-wrap gap-1">
                  {casts.map(act => {
                    const label = act.targetId === actor.id ? actor.name : combatantNames?.[act.targetId ?? ""] ??
                      targets.find(target => target.id === act.targetId)?.name;
                    if (!label) return null;
                    return <button key={act.targetId} disabled={disabled} type="button"
                      className="rounded-lg border border-amber-500/40 px-2 py-2 text-amber-100"
                      onClick={() => {onAction({...act, preparedEntryId: entry.entryId, metamagic: meta}); setDrawer(null);}}>
                      {label}
                    </button>;
                  })}
                </div>}
            </div>;
          })}
        </div>
      )}
      {manualAnyspellEntries.length > 0 && (
        <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            Anyspell — Arbitragem manual do Mestre
          </p>
          {manualAnyspellEntries.map((entry) => {
            const prep = entry.viaAnyspell!;
            const dc = 10 + prep.arcaneCircle + actorWisMod;
            return (
              <div
                key={entry.entryId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-100"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[#f3e6d0]">
                    {prep.arcaneSpellNamePt}{" "}
                    <span className="text-[10px] text-amber-200">
                      (Domínio {prep.domainSlotCircle}º · Arcana {prep.arcaneCircle}º)
                    </span>
                  </p>
                  <p className="text-[10px] text-amber-200/80">
                    Manual (GM) · NC {prep.casterLevel} · CD {dc} (SAB)
                    {prep.hasSomaticComponent && actorAsfPercent > 0 ? ` · ASF ${actorAsfPercent}%` : ""}
                  </p>
                </div>
                {onCastManualAnyspell && (
                  <button
                    type="button"
                    disabled={disabled || spellStandardSpent}
                    onClick={() => {
                      onCastManualAnyspell(entry.entryId, prep);
                      setDrawer(null);
                    }}
                    className="min-h-9 shrink-0 rounded-lg border border-amber-400/60 bg-amber-900/70 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-800 disabled:opacity-45"
                  >
                    Declarar (GM)
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {unpreparedAnyspellEntries.length > 0 && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#1a130e] px-2.5 py-2 text-[11px] text-[#b9a48a]">
          {unpreparedAnyspellEntries.map((entry) => {
            const spec = isAnyspellSpellId(entry.spellId) ? ANYSPELL_RULE_SPECS[entry.spellId] : null;
            return (
              <p key={entry.entryId}>
                <strong className="text-[#d4a054]">
                  {spec?.namePt ?? entry.spellId} (Domínio {entry.circle}º):
                </strong>{" "}
                exige 15 min de preparo fora de combate no Grimório antes de disponibilizar a magia arcana.
              </p>
            );
          })}
        </div>
      )}
    </div>}
    </SpellPickerSearch>
  );

  const visibleModes: ReadonlyArray<readonly ["move" | "attack" | "cast", string, string]> = hasMagic
    ? ([
        ["move", "Mover", "M"],
        ["attack", "Atacar", "A"],
        ["cast", "Magia", "G"],
      ] as const)
    : ([
        ["move", "Mover", "M"],
        ["attack", "Atacar", "A"],
      ] as const);

  const modeButtons = visibleModes.map(([id, label, hotkey]) => {
    const outOfSpells = id === "cast" && spells.length === 0;
    const modeBlocked =
      (id === "move" && moveBlocked) ||
      (id === "attack" && attackBlockedByProne) ||
      (isActorGrappled && id === "cast" && !canCastLegal) ||
      outOfSpells;
    const blockedReason =
      moveBlockedByFullAttack && id === "move"
        ? "Bloqueado: ataque total comprometido (apenas Passo 1,5 m permitido neste turno)"
        : isActorGrappled && id === "move" && !canWalkLegal
        ? "Bloqueado: agarrado (use Soltar-se antes de se mover)"
        : isActorProne && id === "move" && !canWalkLegal
          ? "Bloqueado: caído (use Levantar antes de se mover)"
          : attackBlockedByProne && id === "attack"
            ? "Bloqueado: caído (esta arma à distância não pode ser usada caído — levante ou troque de arma)"
            : id === "cast" && !formCastCheck.allowed
              ? `Bloqueado: ${formCastCheck.reason ?? "forma atual exige Magia Natural"}`
              : isActorGrappled && id === "cast" && !canCastLegal
                ? "Bloqueado: agarrado (magias com gestos ou voz bloqueados)"
                : id === "cast" && spellStandardSpent && !canCastLegal
                  ? "Ação padrão já gasta neste turno — disponível no próximo turno"
                  : outOfSpells
                    ? "Sem magias prontas (sem preparações ou espaços disponíveis neste combate)"
                    : id === "move" && attackSequence?.active && !attackSequence.committed && canWalkLegal
                      ? "Ação de movimento disponível (SRD 3.5): mover agora abandona os ataques iterativos restantes (M)"
                    : id === "move"
                      ? "Movimento normal (casa por casa ou destino) · não dispara Passo de ajuste automaticamente (M)"
                      : id === "attack" && isActorProne
                        ? "Caído: ataques corpo a corpo sofrem −4 na jogada (bestas disparam normalmente) (A)"
                        : undefined;
    const active = mode === id && !modeBlocked;
    return (
      <button
        key={id}
        type="button"
        disabled={disabled || modeBlocked}
        title={blockedReason}
        aria-expanded={id === "cast" ? activeDrawer === "spells" : undefined}
        className={`inline-flex items-center justify-center rounded-xl text-sm transition-colors ${
          phone ? "h-12 px-2 text-[13px] font-semibold" : "h-10 px-3"
        } ${
          modeBlocked
            ? "cursor-not-allowed bg-[#2a1f16] text-[#8d7a64] opacity-55"
            : active
              ? "bg-[#c45c26] text-white"
              : "bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4a3625]"
        }`}
        onClick={() => {
          onMode(id);
          if (id === "cast") {
            toggleDrawer("spells");
          } else {
            setDrawer(null);
          }
        }}
      >
        {label}
        {id === "cast" && outOfSpells && <span className="ml-1 text-[10px] opacity-80">0</span>}
        {!phone && !outOfSpells && <span className="ml-1 text-[10px] opacity-70">{hotkey}</span>}
      </button>
    );
  });

  const stepBlockedReason = isActorGrappled
    ? "Bloqueado: agarrado"
    : isActorProne
      ? "Indisponível enquanto estiver caído"
      : actor?.fiveFootStepUsed
        ? "Passo de ajuste já utilizado neste turno"
        : (actor?.movedFeet ?? 0) > 0 || actor?.movedThisTurn
          ? "Indisponível: não pode dar Passo de ajuste após se mover no turno"
          : "Indisponível neste turno";

  const stepButton = actor && (
    <button
      type="button"
      disabled={disabled || !canStepLegal}
      aria-pressed={mode === "step" && canStepLegal}
      title={
        canStepLegal
          ? "Passo de ajuste de 1,5 m · não provoca ataque de oportunidade e preserva Ataque Total, mas impede outro deslocamento neste turno (P)"
          : stepBlockedReason
      }
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-medium" : "h-10 px-3"
      } ${
        !canStepLegal
          ? "cursor-not-allowed border-transparent bg-[#2a1f16] text-[#8d7a64] opacity-50"
          : mode === "step"
            ? "border-[#7de4f0]/60 bg-[#236f7d] text-white"
            : "border-[#7de4f0]/25 bg-[#243235] text-[#d6f5f9] hover:bg-[#2c4449]"
      }`}
      onClick={() => {
        setDrawer(null);
        onMode(mode === "step" ? "move" : "step");
      }}
    >
      Passo 1,5 m
      {!phone && <span className="ml-1 text-[10px] opacity-75">P</span>}
    </button>
  );

  const flyModeButton = actor && canFlyMode && (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={mode === "fly"}
      title="Modo Voo 3D: escolha a camada de altitude e clique no tabuleiro para voar, decolar ou pousar (V)"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-medium" : "h-10 px-3"
      } ${
        mode === "fly"
          ? "border-sky-300/80 bg-sky-700 text-white shadow-md"
          : "border-sky-400/35 bg-[#102638] text-sky-100 hover:bg-[#163650]"
      }`}
      onClick={() => {
        setDrawer(null);
        onMode(mode === "fly" ? "move" : "fly");
      }}
    >
      Voar
      {!phone && <span className="ml-1 text-[10px] opacity-75">V</span>}
    </button>
  );

  const rotateControl = actor && (
    <div
      role="group"
      aria-label="Girar miniatura"
      className={`inline-flex shrink-0 items-center overflow-hidden rounded-xl border border-[#d4a054]/20 bg-[#2a1f16] ${
        phone ? "h-9" : "h-10"
      }`}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label="Girar à esquerda"
        title={phone ? "Girar à esquerda" : "Girar à esquerda (Q)"}
        className={`flex items-center justify-center text-sm text-[#e6d7be] hover:bg-[#3a2a1c] disabled:opacity-45 ${
          phone ? "h-9 w-9" : "h-full px-2.5"
        }`}
        onClick={() => rotate(-45)}
      >
        ↺{!phone && <span className="ml-0.5 text-[10px] opacity-65">Q</span>}
      </button>
      <span className="h-4 w-px bg-[#d4a054]/20" aria-hidden="true" />
      <button
        type="button"
        disabled={disabled}
        aria-label="Girar à direita"
        title={phone ? "Girar à direita" : "Girar à direita (E)"}
        className={`flex items-center justify-center text-sm text-[#e6d7be] hover:bg-[#3a2a1c] disabled:opacity-45 ${
          phone ? "h-9 w-9" : "h-full px-2.5"
        }`}
        onClick={() => rotate(45)}
      >
        ↻{!phone && <span className="ml-0.5 text-[10px] opacity-65">E</span>}
      </button>
    </div>
  );

  const invocationsButton = hasWarlockPowers && (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={activeDrawer === "invocations"}
      title="Invocações do Bruxo: Rajada Mística, Glaive Mística e Fogo Infernal"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-semibold" : "h-10 px-3 font-medium"
      } ${
        activeDrawer === "invocations"
          ? "border-purple-400 bg-purple-800 text-white"
          : effectiveHellfire
            ? "border-red-500/75 bg-red-950/85 text-red-100 hover:bg-red-900/85"
            : "border-purple-500/45 bg-purple-950/80 text-purple-100 hover:bg-purple-900/80"
      }`}
      onClick={() => toggleDrawer("invocations")}
    >
      Invocações · {effectiveHellfire ? `Infernal ${baseBlastDice + hfExtraDice}d6` : `Rajada ${baseBlastDice}d6`}
    </button>
  );

  const hellfireQuickToggle =
    hasWarlockPowers && hellfireLvl > 0 ? (
      <button
        type="button"
        disabled={disabled || !canPayHellfire}
        aria-pressed={effectiveHellfire}
        title={
          hellfireBlockedReason ??
          `Alternar Fogo Infernal (+${hfExtraDice}d6 não-fogo, −1 CON por ativação)`
        }
        className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
          phone ? "h-9 px-2.5" : "h-10 px-3"
        } ${
          effectiveHellfire
            ? "border-red-400 bg-red-800 text-white"
            : "border-red-700/45 bg-[#2a1514] text-red-200 hover:bg-[#3c1b19]"
        }`}
        onClick={() => setHellfireArmed((v) => !v)}
      >
        Fogo Infernal −1 CON
      </button>
    ) : null;

  const warlockStatusBadges =
    actor && (actorNoCon || actorConDmg > 0 || actorConDrain > 0 || actorBoundVestiges.length > 0) ? (
      <div className="flex shrink-0 items-center gap-1.5">
        {(actorNoCon || actorConDmg > 0 || actorConDrain > 0) && (
          <span
            role="status"
            className="shrink-0 rounded-full border border-rose-500/60 bg-rose-950/90 px-2.5 py-1 text-[11px] font-medium text-rose-100"
          >
            {actorNoCon
              ? "Sem CON"
              : `CON ${actorEffCon}/${actor.abilities.con}${actorConDmg > 0 ? ` (−${actorConDmg} dano)` : ""}${actorConDrain > 0 ? ` (−${actorConDrain} dreno)` : ""}`}
          </span>
        )}
        {actorBoundVestiges.length > 0 && (
          <span
            role="status"
            title="Recuperação Acelerada executável para Naberius; sinal/influência manuais."
            className="shrink-0 rounded-full border border-teal-500/60 bg-teal-950/90 px-2.5 py-1 text-[11px] font-medium text-teal-100"
          >
            ✦{" "}
            {actorBoundVestiges
              .map((p) => {
                const v = getVestige(p.vestigeId);
                return `${v?.namePt ?? p.vestigeId} (${p.pactQuality === "good" ? "Bom" : "Ruim"})`;
              })
              .join(", ")}
          </span>
        )}
      </div>
    ) : null;

  const transformContent = actor && hasTransformDrawer && (
    <div className="space-y-2.5">
      {activeForm && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3 py-2 text-xs text-emerald-100">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{activeForm.formNamePt}</span>
            <span className="text-emerald-300">
              {formatTransformationDurationPt(activeForm.remainingDurationSeconds)}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-emerald-200/80">
            {activeForm.sourceLabelPt} · {activeForm.formHd} DV
            {activeForm.visualAssetStatus === "fallback" ? " · Modelo provisório" : ""}
          </p>
          {actor.attacks.length > 0 && (
            <div className="mt-1.5 rounded-lg border border-emerald-400/20 bg-black/25 px-2 py-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-emerald-300/90">
                Ataques atuais da forma
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-100/90">
                {actor.attacks
                  .map((atk) => {
                    const hasPoison = actor.abilitiesSpec?.some(
                      (spec) =>
                        spec.effect.kind === "poison" &&
                        (!spec.attackIds || spec.attackIds.includes(atk.id)),
                    );
                    return `${atk.name} (${atk.damage}${hasPoison ? " · veneno" : ""})`;
                  })
                  .join(" · ")}
              </p>
            </div>
          )}
          {revertFormAction && (
            <button
              type="button"
              disabled={disabled}
              className="mt-2 w-full rounded-lg border border-sky-400/45 bg-sky-900/60 px-2.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-800/75 disabled:opacity-45"
              onClick={() => {
                onAction(revertFormAction);
                setDrawer(null);
              }}
            >
              Voltar à forma natural
            </button>
          )}
        </div>
      )}

      {activeForm && (actor.warshaperLevel ?? 0) >= 1 && (
        <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-950/25 px-3 py-2 text-xs text-amber-100">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-300">
            Metamorfo de Guerra Nv {actor.warshaperLevel}
          </p>
          <p className="text-[11px] text-amber-100/85">
            Imunidade a crítico/atordoamento
            {(actor.warshaperLevel ?? 0) >= 2 ? " · +4 FOR/+4 CON" : ""}
            {(actor.warshaperLevel ?? 0) >= 3 ? " · +1,5 m alcance" : ""}
            {(actor.warshaperLevel ?? 0) >= 4 ? " · Cura Acelerada 2" : ""}
            {(actor.warshaperLevel ?? 0) >= 5 &&
            (!activeForm || canUseMultimorph(actor, activeForm.sourceKind))
              ? " · Multiforme"
              : ""}
          </p>
          {morphicWeaponOptions.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] text-amber-200/80">
                Armas Mórficas — melhoria (+1 passo) ou nova arma natural (ação de movimento · limite MVP DVinte: 1 slot)
              </p>
              <div className="grid grid-cols-2 gap-1">
                {morphicWeaponOptions.map((opt) => {
                  const legalOpt = morphicWeaponActions.find(
                    (a) => a.morphicWeaponKind === opt.weaponKind,
                  );
                  return (
                    <button
                      key={opt.weaponKind}
                      type="button"
                      disabled={disabled || !legalOpt || opt.active}
                      className={`rounded-lg border px-2 py-1 text-left text-[11px] transition-colors ${
                        opt.active
                          ? "border-emerald-400/60 bg-emerald-900/50 text-emerald-100"
                          : "border-amber-400/30 bg-[#2a1e15] text-[#f3e6d0] hover:bg-[#3a2a1d] disabled:opacity-45"
                      }`}
                      onClick={() => {
                        if (legalOpt) {
                          onAction(legalOpt);
                          setDrawer(null);
                        }
                      }}
                    >
                      <span className="font-medium">{opt.labelPt}</span>{" "}
                      <span className="text-amber-300">{opt.resultingDamage}</span>
                      <span className="block text-[10px] opacity-75">
                        {opt.active ? "Ativa" : opt.mode === "upgraded" ? "Aprimorar" : "Nova arma"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {morphicHealAction && (
            <button
              type="button"
              disabled={disabled}
              className="w-full rounded-lg border border-emerald-400/45 bg-emerald-900/60 px-2.5 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-800/75 disabled:opacity-45"
              onClick={() => {
                onAction(morphicHealAction);
                setDrawer(null);
              }}
            >
              Cura Mórfica (+10 PV · Concentração CD {morphicHealDc} · rodada completa)
            </button>
          )}
        </div>
      )}

      {polymorphOptions.length > 0 && (
        <div className="space-y-1.5" data-testid="actionbar-polymorph-options">
          <div className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#d4a054]">
            {polymorphOptions.some((o) => o.sourceKind === "draconic-polymorph") &&
            !polymorphOptions.some((o) => o.sourceKind === "polymorph")
              ? "Metamorfose Dracônica"
              : "Metamorfose"}
          </div>
          {polymorphOptions.map(({ form, action, sourceKind, sourceLabel }) => (
            <button
              key={`${sourceKind}:${form.id}:${action.preparedEntryId ?? "normal"}:${action.defensive ? "def" : "std"}`}
              type="button"
              data-testid={`transform-option-${sourceKind}-${form.id}`}
              disabled={disabled}
              className="flex w-full flex-col gap-0.5 rounded-xl border border-[#d4a054]/20 bg-[#231912] px-3 py-2 text-left text-[#f3e6d0] disabled:opacity-45"
              onClick={() => { onAction(action); setDrawer(null); }}
            >
              <span className="font-medium text-sm">
                {form.name} · {form.hd} DV · FOR {form.abilities.str} / DES {form.abilities.dex} / CON {form.abilities.con}
              </span>
              <span className="text-xs text-[#b9a48a]">
                {sourceLabel} · ação padrão · {sourceKind === "draconic-polymorph" ? "pessoal · " : ""}dissipável
              </span>
            </button>
          ))}
        </div>
      )}
      {dragonshapeVariant && dragonshapeCatalog && (
        <div
          data-testid="actionbar-armor-dragonshape"
          className="space-y-2 rounded-xl border border-orange-500/35 bg-orange-950/25 px-3 py-2 text-xs text-orange-100"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold uppercase tracking-[0.1em] text-orange-300">
              {dragonshapeVariant.namePt}
            </span>
            <span className="shrink-0 text-[11px] font-medium text-orange-200">
              Carga diária: {dragonshapeCharge?.remaining ?? 0}/{dragonshapeCharge?.max ?? 1} · 7h
            </span>
          </div>
          <p className="text-[11px] text-orange-100/85">
            Não consome Forma Selvagem normal · Resistência {dragonshapeVariant.energyLabelPt} 5 (Ext):{" "}
            {dragonshapeResistance?.status === "active"
              ? "ativa"
              : dragonshapeResistance?.status === "suppressed"
                ? "suprimida (fundida)"
                : "inativa"}
            .
          </p>
          <p className="text-[10px] text-orange-200/75">
            Regras conservadoras: DV ≤ nível de Druida · familiaridade exigida · cura inicial 0 · sem sopro/Su/Sp · sem Multiforme.
          </p>
          {dragonshapeCatalog.eligibleForms.length > 0 && (
            <div className="space-y-1.5">
              {dragonshapeCatalog.eligibleForms.map((elig) => {
                const candidate = elig.candidate!;
                const monster = MONSTERS.find((m) => m.id === candidate.formId);
                const derivedAttacks = monster ? deriveTransformedAttacks(monster).attacks : [];
                const legalAction = dragonshapeActionByFormId.get(candidate.formId);
                const isCurrent = activeForm?.formId === candidate.formId;
                const canUseNow = Boolean(!isCurrent && !disabled && legalAction);
                const atkSummary = derivedAttacks
                  .map((a) => `${a.name} (${a.damage})`)
                  .join(", ");
                return (
                  <button
                    key={candidate.formId}
                    type="button"
                    data-testid={`dragonshape-form-${candidate.formId}`}
                    disabled={!canUseNow}
                    className={`flex w-full flex-col gap-0.5 rounded-lg border px-2.5 text-left transition-colors ${
                      phone ? "min-h-12 py-2" : "py-1.5"
                    } ${
                      isCurrent
                        ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-100"
                        : "border-orange-400/30 bg-[#2a1a12] text-[#f3e6d0] hover:border-orange-300/65 hover:bg-[#3a2417] disabled:opacity-45"
                    }`}
                    onClick={() => {
                      if (!legalAction) return;
                      onAction(legalAction);
                      setDrawer(null);
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium">
                        {candidate.namePt}
                        {isCurrent ? " (ativa)" : ""}
                      </span>
                      <span className="shrink-0 text-[11px] text-orange-300">
                        {SIZE_LABEL_PT[candidate.size] ?? candidate.size} · {candidate.hd} DV
                        {monster?.flySpeed ? ` · Voo ${formatSpeed(monster.flySpeed)}` : ""}
                      </span>
                    </div>
                    <span className="truncate text-[11px] text-orange-100/80">
                      {atkSummary || "Ataques naturais dracônicos"} (sem sopro)
                    </span>
                    {!legalAction && !isCurrent && (
                      <span className="text-[10px] text-amber-200/90">
                        {!dragonshapeCharge?.available
                          ? dragonshapeCharge?.reasonPt
                          : "Indisponível neste momento (ação padrão já gasta, sem espaço no grid ou rota sem persistência segura)."}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {dragonshapeCatalog.blockedForms.length > 0 && (
            <div className="space-y-1 border-t border-orange-400/20 pt-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-orange-200/75">
                Formas bloqueadas ({dragonshapeCatalog.blockedForms.length})
              </p>
              {dragonshapeCatalog.blockedForms.map((elig) => (
                <div
                  key={elig.formId}
                  data-testid={`dragonshape-blocked-${elig.formId}`}
                  className="rounded-lg border border-orange-500/15 bg-black/25 px-2.5 py-1.5 text-[11px] text-orange-100/70"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-orange-100/90">
                      {elig.candidate?.namePt ?? elig.formId}
                    </span>
                    {elig.candidate && (
                      <span className="shrink-0 text-[10px] text-orange-300/75">
                        {SIZE_LABEL_PT[elig.candidate.size] ?? elig.candidate.size} · {elig.candidate.hd} DV
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] text-orange-200/75">
                    {elig.primaryBlocker?.reasonPt ?? "Forma bloqueada pelas regras conservadoras."}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(actor.druidLevel ?? 0) >= 5 && (
        <div className="flex items-center justify-between px-0.5 text-[11px] text-[#b9a48a]">
          <span className="font-semibold uppercase tracking-[0.12em] text-[#d4a054]">
            Forma Selvagem
          </span>
          <span>
            Usos: {actor.wildShapeUsesRemaining ?? 0}/{actor.wildShapeUsesMax ?? 0}
          </span>
        </div>
      )}

      {(actor.druidLevel ?? 0) >= 5 && (
        <input type="search" aria-label="Buscar forma selvagem" placeholder="Buscar forma selvagem…"
          value={transformSearch} onChange={(event) => { setImpactChoice(null); setTransformSearch(event.target.value); }}
          className="w-full rounded-lg border border-[#d4a054]/25 bg-[#231912] px-3 py-2 text-sm text-[#f3e6d0]" />
      )}
      {transformForms.length > 0 ? (
        <div className="space-y-1.5">
          {transformForms.map((form) => {
            const isCurrent = activeForm?.formId === form.id;
            const canUseNow =
              !isCurrent &&
              !disabled &&
              (transformableFormIds.has(form.id) || wildShapeActions.length > 0);
            const impactAltitude = fallImpactMap && !form.flySpeed && !hasFeatherFallActive(actor)
              ? combatantRelativeAltitudeFeet(fallImpactMap, actor) : 0;
            const impactFootprint = fallImpactMap && canUseNow
              ? previewWildShapeImpact(fallImpactMap, actor, form)
              : null;
            const impactDice = impactFootprint?.impactDice ?? 0;
            const atkSummary = form.attacks
              .map((a) => `${a.name} (${a.damage})`)
              .slice(0, 3)
              .join(", ");
            return (
              <div key={form.id} className="space-y-1">
                <button
                  type="button"
                  disabled={!canUseNow}
                  className={`flex w-full flex-col gap-0.5 rounded-xl border px-3 text-left transition-colors ${
                    phone ? "min-h-12 py-2" : "py-2"
                  } ${
                    isCurrent
                      ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-100"
                      : "border-[#d4a054]/20 bg-[#231912] text-[#f3e6d0] hover:border-[#d4a054]/55 hover:bg-[#332419] disabled:opacity-45"
                  }`}
                  onClick={() => {
                    onAction({
                      type: "transform",
                      actorId: actor.id,
                      formId: form.id,
                      transformationSource: "wild-shape",
                    });
                    setDrawer(null);
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">
                      {form.name}
                      {isCurrent ? " (ativa)" : ""}
                    </span>
                    <span className="shrink-0 text-[11px] text-[#d4a054]">
                      {SIZE_LABEL_PT[form.size] ?? form.size} · {form.hd} DV
                    </span>
                  </div>
                  {impactAltitude >= 10 && (
                    <span className="text-[11px] text-amber-200">
                      Se perder voo: queda de {formatMeters(impactAltitude)} · {computeFlightFallDamageDice(impactAltitude)}d6 próprio{impactDice > 0
                        ? ` · até ${impactDice}d6 impacto no solo (aliados incluídos, Reflexos).`
                        : " · sem zona de impacto válida na projeção."}
                    </span>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#b9a48a]">
                    <span className="truncate">{atkSummary || "Ataques naturais"}</span>
                    {form.visualAssetStatus === "fallback" && (
                      <span className="shrink-0 rounded bg-amber-900/45 px-1.5 py-0.5 text-[10px] text-amber-200">
                        Provisório
                      </span>
                    )}
                  </div>
                </button>
                {impactFootprint && onFallImpactPreview && (
                  <button type="button"
                    className={`w-full rounded-lg border border-amber-500/35 bg-[#231912] px-2 text-left text-[11px] font-medium text-amber-200 hover:bg-amber-950/55 ${phone ? "min-h-11" : "py-1.5"}`}
                    onClick={() => setImpactChoice({ actorId: actor.id, formId: form.id })}
                    aria-label={`Ver zona de impacto: ${form.name}`}>
                    Ver zona de impacto no mapa
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        (transformSearch.trim() || (!activeForm && polymorphOptions.length === 0)) && (
          <p className="px-1 text-xs text-[#b9a48a]">
            {transformSearch.trim() ? "Nenhuma forma elegível encontrada." : "Nenhuma forma elegível disponível neste turno."}
          </p>
        )
      )}
    </div>
  );

  const compactImpactContent = actor && previewForm && impactPreview && (
    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 text-xs text-amber-100">
      <p className="font-semibold">Zona de impacto · {previewForm.name}</p>
      <p>Projeção condicional de {impactPreview.cells.length} quadrados no mapa: se perder voo, até {impactPreview.impactDice}d6 de impacto. Inclui aliados. Não prevê alvos; a resolução depende do motor.</p>
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" className="min-h-11 rounded-lg border border-amber-400/40 px-2 py-1" onClick={() => setImpactChoice(null)}>Voltar às formas</button>
        <button type="button" className="min-h-11 rounded-lg bg-amber-700 px-2 py-1 font-semibold hover:bg-amber-600" onClick={() => {
          onAction({ type: "transform", actorId: actor.id, formId: previewForm.id, transformationSource: "wild-shape" });
          setDrawer(null);
        }}>Transformar</button>
      </div>
    </div>
  );

  const transformButton = hasTransformDrawer && (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={activeDrawer === "transform"}
      title={
        activeForm
          ? `Forma ativa: ${activeForm.formNamePt} (${formatTransformationDurationPt(activeForm.remainingDurationSeconds)})`
          : "Transformar-se em forma elegível"
      }
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-medium" : "h-10 px-3"
      } ${
        activeDrawer === "transform"
          ? "border-emerald-400 bg-emerald-950/75 text-emerald-100"
          : activeForm
            ? "border-emerald-500/60 bg-emerald-950/45 text-emerald-200 hover:bg-emerald-900/55"
            : "border-transparent bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4a3625]"
      }`}
      onClick={() => toggleDrawer("transform")}
    >
      {activeForm ? `Forma: ${activeForm.formNamePt}` : "Transformar"}
    </button>
  );

  const activeFormChip =
    activeForm ? (
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={disabled}
          title={
            !formCastCheck.allowed
              ? formCastCheck.reason
              : `${activeForm.sourceLabelPt} · ${formatTransformationDurationPt(activeForm.remainingDurationSeconds)}`
          }
          className={`shrink-0 rounded-full border border-emerald-400/55 bg-emerald-950/90 px-3 text-xs font-medium text-emerald-100 shadow-lg hover:bg-emerald-900/90 ${
            phone ? "h-9" : "py-1.5"
          }`}
          onClick={() => toggleDrawer("transform")}
        >
          {activeForm.formNamePt} · {formatTransformationDurationPt(activeForm.remainingDurationSeconds)}
          {activeForm.visualAssetStatus === "fallback" ? " · provisório" : ""}
        </button>
        {revertFormAction && (
          <button
            type="button"
            disabled={disabled}
            className={`shrink-0 rounded-full border border-sky-400/55 bg-sky-950/90 px-3 text-xs font-medium text-sky-100 shadow-lg hover:bg-sky-900/90 ${
              phone ? "h-9" : "py-1.5"
            }`}
            onClick={() => {
              onAction(revertFormAction);
              setDrawer(null);
            }}
          >
            Voltar à forma natural
          </button>
        )}
      </div>
    ) : null;

  const commandCompanionActions = legal.filter(
    (action) => action.type === "command-companion" && action.targetId && action.trickId,
  );
  const companionCommandStrip =
    commandCompanionActions.length > 0 ? (
      <div
        aria-label="Comandar companheiro animal"
        className="flex shrink-0 items-center gap-1 rounded-full border border-amber-400/45 bg-amber-950/85 px-2.5 py-1 text-xs text-amber-100 shadow-lg"
      >
        <span className="font-semibold text-amber-300">
          {combatantNames?.[commandCompanionActions[0]!.targetId!] ?? "Companheiro"}:
        </span>
        {commandCompanionActions.slice(0, 4).map((cmd) => {
          const trickLabel =
            ANIMAL_COMPANION_TRICKS.find((t) => t.id === cmd.trickId)?.labelPt ?? cmd.trickId;
          return (
            <button
              key={`${cmd.targetId}:${cmd.trickId}`}
              type="button"
              disabled={disabled}
              className={`rounded-full border border-amber-400/35 bg-amber-900/60 px-2 font-medium text-amber-50 hover:bg-amber-800/80 disabled:opacity-45 ${
                phone ? "h-7 text-[11px]" : "py-0.5 text-[11px]"
              }`}
              onClick={() => onAction(cmd)}
            >
              {trickLabel}
            </button>
          );
        })}
      </div>
    ) : null;

  const tacticsButton = hasTactics && (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={activeDrawer === "tactics"}
      title={phone ? "Talentos, habilidades e manobras" : "Talentos, habilidades e manobras (T)"}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-medium" : "h-10 px-3"
      } ${
        activeDrawer === "tactics"
          ? "border-[#d4a054] bg-[#4a3423] text-[#f3e6d0]"
          : tacticsBadge
            ? "border-[#c45c26]/80 bg-[#3a2418] text-[#f0c36a]"
            : "border-transparent bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4a3625]"
      }`}
      onClick={() => toggleDrawer("tactics")}
    >
      Táticas
      {tacticsBadge && (
        <span className="ml-1.5 rounded-full bg-[#c45c26]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#f0c36a]">
          {tacticsBadge}
        </span>
      )}
      {!phone && !tacticsBadge && <span className="ml-1 text-[10px] opacity-70">T</span>}
    </button>
  );

  const swapButton = actor && hasWeaponDrawer && (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={activeDrawer === "swap"}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-medium" : "h-10 px-3"
      } ${
        activeDrawer === "swap"
          ? "border-[#d4a054] bg-[#4a3423] text-[#f3e6d0]"
          : "border-transparent bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4a3625]"
      }`}
      onClick={() => toggleDrawer("swap")}
    >
      {phone || (weaponCommands.length>0||defendingActions.length>0||throwActions.length>0||dancingActions.length>0) ? "Armas" : "Trocar arma"}
    </button>
  );

  const itemsButton = actor && items.length > 0 && (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={activeDrawer === "items"}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border text-sm transition-colors ${
        phone ? "h-9 px-3 text-xs font-medium" : "h-10 px-3"
      } ${
        activeDrawer === "items"
          ? "border-[#d4a054] bg-[#4a3423] text-[#f3e6d0]"
          : "border-transparent bg-[#3a2a1c] text-[#f3e6d0] hover:bg-[#4a3625]"
      }`}
      onClick={() => toggleDrawer("items")}
    >
      Itens
    </button>
  );

  const mercifulConfigured=Boolean(actor&&actor.attacks.some(a=>mercifulActive(actor,a)));
  const damageModeToggle =
    mode==="attack"&&mercifulConfigured ? (
      <span className="rounded-lg border border-sky-600/50 bg-sky-900/40 px-3 py-2 text-xs text-sky-100" title="O efeito pode ser suprimido por antimagia; para desligar, use Armas no seu turno.">Misericordiosa comandada · +1d6 não letal (se não suprimida)</span>
    ) : mode === "attack" && hasNonlethalToggle && onDamageMode ? (
      <div
        role="group"
        aria-label="Modo de dano do ataque"
        className="inline-flex shrink-0 overflow-hidden rounded-full border border-[#d4a054]/30 bg-[#221812]/95 shadow-lg"
      >
        <button
          type="button"
          disabled={disabled}
          aria-pressed={damageMode === "lethal"}
          onClick={() => onDamageMode("lethal")}
          className={`px-3 text-xs font-medium transition-colors ${phone ? "h-9" : "py-1.5"} ${
            damageMode === "lethal"
              ? "bg-[#c45c26] text-white"
              : "text-[#e6d7be] hover:bg-[#3a2a1c]"
          }`}
        >
          Letal
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={damageMode === "nonlethal"}
          title={
            isJusticiar
              ? "Sob Custódia: dano não letal com arma branca sem penalidade de −4; habilita Exaurir contra alvo exposto"
              : "Golpe não letal com arma letal: penalidade de −4 na jogada de ataque"
          }
          onClick={() => onDamageMode("nonlethal")}
          className={`px-3 text-xs font-medium transition-colors ${phone ? "h-9" : "py-1.5"} ${
            damageMode === "nonlethal"
              ? "bg-sky-700 text-white"
              : "text-[#e6d7be] hover:bg-[#3a2a1c]"
          }`}
        >
          {isJusticiar ? "Sob Custódia (não letal)" : "Não letal (−4)"}
        </button>
      </div>
    ) : null;

  const pendingCastBanner = (() => {
    if (!actor?.pendingSpellCast) return null;
    const contPlain = legal.find((act) => act.type === "cast" && act.continueCast && !act.defensive);
    const contDef = legal.find((act) => act.type === "cast" && act.continueCast && act.defensive);
    const contAction = defensiveCast ? (contDef ?? contPlain) : (contPlain ?? contDef);
    let pendingName = actor.pendingSpellCast.spellId;
    try {
      pendingName = getSpell(actor.pendingSpellCast.spellId).name;
    } catch {
      // mantém ID canônico
    }
    return (
      <div
        role="status"
        aria-label="Conjuração contínua em andamento"
        className={`flex shrink-0 items-center gap-1.5 rounded-full border border-amber-400/60 bg-[#2a190d]/95 px-3 text-xs text-amber-100 shadow-lg ${
          phone ? "h-9" : "py-1.5"
        }`}
      >
        <span className="font-semibold text-amber-300">
          {pendingName} ({actor.pendingSpellCast.roundsCompleted}/{actor.pendingSpellCast.roundsTotal})
        </span>
        {contAction && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction(contAction)}
            className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-45"
          >
            Continuar ({actor.pendingSpellCast.roundsCompleted + 1}/{actor.pendingSpellCast.roundsTotal})
          </button>
        )}
      </div>
    );
  })();

  const attackSequenceBanner =
    attackSequence?.active ? (
      <div
        role="status"
        aria-label="Sequência de ataque total"
        className={`flex shrink-0 items-center gap-1.5 rounded-full border border-amber-400/55 bg-[#2a170f]/95 px-3 text-xs text-amber-100 shadow-lg ${
          phone ? "h-9" : "py-1.5"
        }`}
      >
        <span className="font-semibold text-[#f0c36a]">
          Ataques: {attackSequence.completedCount}/{attackSequence.totalCount}
        </span>
        <span className="text-[#e6d7be]">
          ·{" "}
          {attackSequence.remainingCount === 1 ? "próximo " : "próximos "}
          {attackSequence.source === "natural-multiattack"
            ? attackSequence.remainingSlots
                .map((slot) => `${slot.attackName} ${formatSignedBonus(slot.totalBonus)}`)
                .join(", ")
            : attackSequence.remainingSlots
                .map((slot) => formatSignedBonus(slot.totalBonus))
                .join("/")}
        </span>
        {attackSequence.pausedAfterTargetDown && (
          <span className="rounded-full bg-amber-900/75 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
            Alvo caiu
          </span>
        )}
        {mode !== "attack" && canAttackLegal && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setDrawer(null);
              onAttackChoice?.("normal");
              onMode("attack");
            }}
            className="rounded-full bg-[#c45c26] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-45"
          >
            Continuar ataque total
          </button>
        )}
        {mode === "attack" && !attackSequence.committed && attackSequence.canSwitchToMove && canWalkLegal && (
          <button
            type="button"
            disabled={disabled}
            title="Usar sua ação de movimento agora e encerrar os ataques extras restantes (SRD 3.5)"
            onClick={() => {
              setDrawer(null);
              onMode("move");
            }}
            className="rounded-full border border-[#d4a054]/40 bg-[#3a2a1c] px-2 py-0.5 text-[11px] font-medium text-[#f3e6d0] hover:bg-[#4a3625] disabled:opacity-45"
          >
            Mover (encerra extras)
          </button>
        )}
      </div>
    ) : null;

  const fullAttackBlockedChip =
    mode === "attack" &&
    !attackSequence?.active &&
    fullAttackBlockedReason &&
    canAttackLegal &&
    activeDrawer !== "spells" ? (
      <div
        role="status"
        className={`shrink-0 rounded-full border border-[#d4a054]/25 bg-[#1a120e]/90 px-3 text-[11px] text-[#cbb89f] ${
          phone ? "flex h-9 items-center" : "py-1.5"
        }`}
      >
        Ataque único · {fullAttackBlockedReason}
      </div>
    ) : null;

  const naturalManeuverSlot = mode === "attack" && naturalManeuver?.show ? (
    <NaturalManeuverControls choice={naturalManeuver.choice} hasOff={naturalManeuver.hasOff}
      hasMember={naturalManeuver.hasMember} onChange={naturalManeuver.setChoice}
      disabled={disabled} phone={phone} />
  ) : null;

  const styleButtons =
    mode === "attack" && attackChoices.length > 1
      ? attackChoices.map((choice) => {
          const label = attackSequence?.active
            ? choice.id === "normal"
              ? `Continuar${attackSequence.nextSlot ? ` (${formatSignedBonus(attackSequence.nextSlot.totalBonus)})` : ""}`
              : choice.id === "full"
                ? `Total restante (×${attackSequence.remainingCount})`
                : choice.id === "rapid-shot"
                  ? `Tiro Rápido restante (×${attackSequence.remainingCount})`
                  : choice.label
            : choice.label;
          const title = attackSequence?.active
            ? choice.id === "normal"
              ? "Executa apenas o próximo ataque da sequência no alvo clicado"
              : "Automatiza somente os ataques restantes da sequência no alvo escolhido, sem repetir golpes já rolados"
            : undefined;
          return (
            <button
              key={choice.id}
              type="button"
              disabled={disabled}
              title={title}
              className={`shrink-0 rounded-full border px-3 text-xs font-medium transition-colors ${
                phone ? "h-9" : "py-1.5"
              } ${
                attackChoice === choice.id
                  ? "border-[#d4a054]/70 bg-[#c45c26] text-white"
                  : "border-[#d4a054]/25 bg-[#221812]/95 text-[#e6d7be] hover:bg-[#3a2a1c]"
              }`}
              onClick={() => onAttackChoice?.(choice.id)}
            >
              {label}
            </button>
          );
        })
      : null;

  const isMultiTargetCastActive = Boolean(mode === "cast" && selectedSpellDef && isP1bMultiTargetSpell(selectedSpellDef.id));
  const phoneMassTargetPicker = phone && isMultiTargetCastActive;

  const activeSpellChip =
    mode === "cast" && hasMagic && selectedSpellDef && activeDrawer !== "spells" ? (
      <div
        className={
          phoneMassTargetPicker
            ? "flex w-full min-w-0 flex-wrap items-center gap-1.5"
            : phone
              ? "flex shrink-0 items-center gap-1.5"
              : "flex max-w-full flex-wrap items-center justify-center gap-1.5"
        }
      >
        <button
          type="button"
          disabled={disabled}
          className={`shrink-0 rounded-full border border-[#d4a054]/50 bg-[#2a1d14]/95 px-3 text-xs font-medium text-[#f0c36a] shadow-lg hover:bg-[#3a2a1c] ${phoneMassTargetPicker ? "max-w-full" : ""} ${
            phone ? "h-9" : "py-1.5"
          }`}
          onClick={() => setDrawer("spells")}
        >
          {selectedSpellDef.name} ▾
        </button>
        {(() => {
          const matchingEntries = (actor?.preparedEntries ?? []).filter(
            (e) =>
              e.spellId === selectedSpellDef.id &&
              e.executable &&
              !e.spent &&
              !e.viaAnyspell &&
              !e.preparedMetamagic,
          );
          if (matchingEntries.length <= 1) return null;
          return (
            <select
              aria-label="Espaço preparado da magia"
              disabled={disabled}
              value={spellEntryId ?? matchingEntries[0]!.entryId}
              onChange={(event) => onSpell(selectedSpellDef.id, event.target.value || undefined)}
              className={`shrink-0 ${phoneMassTargetPicker ? "max-w-full" : ""} rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
                phone ? "h-9" : "py-1.5"
              }`}
            >
              {matchingEntries.map((entry, idx) => (
                <option key={entry.entryId} value={entry.entryId}>
                  {entry.domainRestricted
                    ? `Domínio · ${entry.circle}º círc. (#${idx + 1})`
                    : `Normal · ${entry.circle}º círc. (#${idx + 1})`}
                </option>
              ))}
            </select>
          );
        })()}
        {selectedSpellDef.id === "flame-strike" && (
          <span
            role="status"
            className="shrink-0 rounded-full border border-amber-500/50 bg-amber-950/90 px-2.5 py-1 text-[11px] font-medium text-amber-200 shadow-lg"
          >
            Cilindro 3 m × 12 m · 50% fogo + 50% divino · Afeta TODOS na área (incl. aliados e você)
            {flameStrikePreviewNote ? ` · ${flameStrikePreviewNote}` : ""}
          </span>
        )}
        {isP7WavesSpellId(selectedSpellDef.id) && (
          <span role="status" className="shrink-0 rounded-full border border-amber-500/50 bg-amber-950/90 px-2.5 py-1 text-[11px] font-medium text-amber-200 shadow-lg">
            {selectedSpellDef.id === "waves-of-fatigue" ? "Cone 9 m · Fadiga" : "Cone 18 m · Exaustão"} · Sem TR · RM · Atinge aliados no cone (exclui você)
          </span>
        )}
        {selectedSpellDef.id === "crushing-despair" && (
          <span
            role="status"
            className="shrink-0 rounded-full border border-amber-500/50 bg-amber-950/90 px-2.5 py-1 text-[11px] font-medium text-amber-200 shadow-lg"
          >
            Cone 9 m · −2 ataques/TRs/dano/perícias · Vontade anula · Atinge aliados no cone (exclui você)
          </span>
        )}
        {P6_DAMAGE_FRIENDLY_FIRE_AREA_SPELL_IDS.has(selectedSpellDef.id) && (
          <span
            role="status"
            className="shrink-0 rounded-full border border-amber-500/50 bg-amber-950/90 px-2.5 py-1 text-[11px] font-medium text-amber-200 shadow-lg"
          >
            {selectedSpellDef.id === "shout"
              ? "Cone 9 m · Sônico · Fortitude parcial · Atinge aliados no cone (exclui você)"
              : selectedSpellDef.id === "shout-greater"
                ? "Cone 18 m · Sônico · Fortitude parcial · Atinge aliados no cone (exclui você)"
                : selectedSpellDef.id === "sunburst"
                  ? "Explosão 24 m · Luz solar · Reflexos parcial · Afeta TODOS na área (incl. aliados e você)"
                  : selectedSpellDef.id === "delayed-blast-fireball"
                    ? "Dispersão 6 m · Fogo (detonação imediata) · Reflexos metade · Afeta TODOS (incl. aliados e você)"
                    : "Explosão 3 m · Frio (explosão imediata) · Reflexos metade · Afeta TODOS (incl. aliados e você)"}
          </span>
        )}
        {canDefensive && (
          <button
            type="button"
            disabled={disabled}
            title="Conjura na defensiva (teste de Concentração para não provocar ataque de oportunidade)"
            className={`shrink-0 rounded-full border px-3 text-xs font-medium shadow-lg ${
              phone ? "h-9" : "py-1.5"
            } ${
              defensiveCast
                ? "border-[#c45c26] bg-[#c45c26] text-white"
                : "border-[#d4a054]/30 bg-[#221812]/95 text-[#e6d7be] hover:bg-[#3a2a1c]"
            }`}
            onClick={() => onDefensiveCast?.(!defensiveCast)}
          >
            Na defensiva
          </button>
        )}
        {onSpellCastOptions &&
          (selectedSpellDef.id === "resist-energy" ||
            selectedSpellDef.id === "protection-from-energy") && (
            <select
              aria-label="Tipo de energia da magia"
              disabled={disabled}
              value={spellCastOptions?.energyType ?? "fire"}
              onChange={(event) =>
                onSpellCastOptions({
                  ...spellCastOptions,
                  energyType: event.target.value as EnergyProtectionType,
                })
              }
              className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
                phone ? "h-9" : "py-1.5"
              }`}
            >
              {ENERGY_PROTECTION_TYPES.map((energy) => (
                <option key={energy} value={energy}>
                  {ENERGY_PROTECTION_LABEL_PT[energy]}
                </option>
              ))}
            </select>
          )}
        {onSpellCastOptions && selectedSpellDef.id === "magic-fang-greater" && (
          <select
            aria-label="Modo de Presa Mágica Maior"
            disabled={disabled}
            value={spellCastOptions?.magicFangMode ?? "single"}
            onChange={(event) =>
              onSpellCastOptions({
                ...spellCastOptions,
                magicFangMode: event.target.value === "all" ? "all" : "single",
              })
            }
            className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
              phone ? "h-9" : "py-1.5"
            }`}
          >
            <option value="single">1 arma natural (+{Math.min(5, Math.floor((actor?.casterLevel ?? 4) / 4))})</option>
            <option value="all">Todas naturais (+1)</option>
          </select>
        )}
        {onSpellCastOptions &&
          (selectedSpellDef.id === "spell-immunity" ||
            selectedSpellDef.id === "spell-immunity-greater") && (
          <select
            aria-label={
              selectedSpellDef.id === "spell-immunity-greater"
                ? "Magia protegida em Imunidade à Magia Maior"
                : "Magia protegida em Imunidade à Magia"
            }
            disabled={disabled}
            value={spellCastOptions?.spellImmunityIds?.[0] ?? "magic-missile"}
            onChange={(event) =>
              onSpellCastOptions({
                ...spellCastOptions,
                spellImmunityIds: [event.target.value].slice(
                  0,
                  Math.max(1, spellImmunityMaxCount(actor?.casterLevel ?? 4)),
                ),
              })
            }
            className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
              phone ? "h-9" : "py-1.5"
            }`}
          >
            {(selectedSpellDef.id === "spell-immunity-greater"
              ? QUICK_GREATER_IMMUNITY_SPELLS
              : QUICK_IMMUNITY_SPELLS
            ).map((opt) => (
              <option key={opt.id} value={opt.id}>
                Imune: {opt.label}
              </option>
            ))}
          </select>
        )}
        {onSpellCastOptions && selectedSpellDef.id === "remove-blindness-deafness" && (
          <select
            aria-label="Condição a remover em Remover Cegueira/Surdez"
            disabled={disabled}
            value={spellCastOptions?.cleanseChoice ?? "blinded"}
            onChange={(event) =>
              onSpellCastOptions({
                ...spellCastOptions,
                cleanseChoice: event.target.value === "deafened" ? "deafened" : "blinded",
              })
            }
            className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
              phone ? "h-9" : "py-1.5"
            }`}
          >
            <option value="blinded">Curar Cegueira</option>
            <option value="deafened">Curar Surdez</option>
          </select>
        )}
        {onSpellCastOptions && selectedSpellDef.id === "blindness-deafness" && (
          <select
            aria-label="Condição em Cegueira/Surdez"
            disabled={disabled}
            value={spellCastOptions?.blindnessDeafnessChoice ?? "blinded"}
            onChange={(event) =>
              onSpellCastOptions({
                ...spellCastOptions,
                blindnessDeafnessChoice: event.target.value === "deafened" ? "deafened" : "blinded",
              })
            }
            className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
              phone ? "h-9" : "py-1.5"
            }`}
          >
            <option value="blinded">Infligir Cegueira</option>
            <option value="deafened">Infligir Surdez</option>
          </select>
        )}
        {onSpellCastOptions && selectedSpellDef.id === "restoration-lesser" && (
          <>
            <select
              aria-label="Modo de Restauração Menor"
              disabled={disabled}
              value={spellCastOptions?.restorationMode ?? "cure-damage"}
              onChange={(event) =>
                onSpellCastOptions({
                  ...spellCastOptions,
                  restorationMode:
                    event.target.value === "dispel-penalty" ? "dispel-penalty" : "cure-damage",
                })
              }
              className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
                phone ? "h-9" : "py-1.5"
              }`}
            >
              <option value="cure-damage">Curar 1d4 dano</option>
              <option value="dispel-penalty">Dissipar penalidade</option>
            </select>
            <select
              aria-label="Atributo alvo em Restauração Menor"
              disabled={disabled}
              value={spellCastOptions?.restorationAbility ?? "str"}
              onChange={(event) =>
                onSpellCastOptions({
                  ...spellCastOptions,
                  restorationAbility: event.target.value as Ability,
                })
              }
              className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
                phone ? "h-9" : "py-1.5"
              }`}
            >
              {ALL_ABILITY_KEYS.map((ab) => (
                <option key={ab} value={ab}>
                  {ABILITY_LABEL_PT[ab]}
                </option>
              ))}
            </select>
          </>
        )}
        {P2_POINT_CAST_SPELL_IDS.has(selectedSpellDef.id) &&
          (() => {
            const pointCast = legal.find(
              (act) =>
                act.type === "cast" &&
                !act.continueCast &&
                act.spellId === selectedSpellDef.id &&
                Boolean(act.destination) &&
                !act.targetId &&
                Boolean(act.defensive) === Boolean(defensiveCast),
            ) ??
              legal.find(
                (act) =>
                  act.type === "cast" &&
                  !act.continueCast &&
                  act.spellId === selectedSpellDef.id &&
                  Boolean(act.destination) &&
                  !act.targetId,
              );
            if (!pointCast) return null;
            return (
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onAction({
                    ...pointCast,
                    ...(spellEntryId ? { preparedEntryId: spellEntryId } : {}),
                  })
                }
                className={`shrink-0 rounded-full border border-sky-400/50 bg-sky-950/90 px-2.5 text-xs font-medium text-sky-100 shadow-lg hover:bg-sky-900 ${
                  phone ? "h-9" : "py-1.5"
                }`}
              >
                Conjurar na posição atual
              </button>
            );
          })()}
        {onSpellCastOptions && selectedSpellDef.id === "dispel-magic-greater" && (
          <select
            aria-label="Modo de Dissipar Magia Maior"
            disabled={disabled}
            value={spellCastOptions?.dispelMode ?? "targeted"}
            onChange={(event) =>
              onSpellCastOptions({
                ...spellCastOptions,
                dispelMode: event.target.value === "area" ? "area" : "targeted",
              })
            }
            className={`shrink-0 rounded-full border border-[#d4a054]/45 bg-[#221812]/95 px-2.5 text-xs font-medium text-[#f3e6d0] shadow-lg ${
              phone ? "h-9" : "py-1.5"
            }`}
          >
            <option value="targeted">Direcionada (todos efeitos)</option>
            <option value="area">Área 6 m (1/criatura)</option>
          </select>
        )}
        {massCastSelection && isMultiTargetCastActive && <MassCastPicker selection={massCastSelection} phone={phone} disabled={disabled} onAction={onAction}/>}
        {massCastSelection === undefined && onSpellCastOptions &&
          isP1bMultiTargetSpell(selectedSpellDef.id) &&
          (() => {
            const matchingCastActions = legal.filter(
              (act) =>
                act.type === "cast" &&
                !act.continueCast &&
                act.spellId === selectedSpellDef.id &&
                Boolean(act.targetId) && Boolean(act.defensive) === Boolean(defensiveCast) &&
                matchesReadyPreparedSlot(actor, spellEntryId ?? null, act),
            );
            const eligibleTargetIds = Array.from(
              new Set(matchingCastActions.map((a) => a.targetId!).filter(Boolean)),
            );
            if (eligibleTargetIds.length === 0) return null;
            const maxT = getP1bMaxTargets(selectedSpellDef.id, actor?.casterLevel ?? 1);
            const selectedIds = (spellCastOptions?.targetIds ?? []).filter((id) =>
              eligibleTargetIds.includes(id),
            );
            const toggleId = (tid: string) => {
              const nextIds = selectedIds.includes(tid)
                ? selectedIds.filter((x) => x !== tid)
                : maxT === null || selectedIds.length < maxT
                  ? [...selectedIds, tid]
                  : selectedIds;
              onSpellCastOptions({ ...spellCastOptions, targetIds: nextIds });
            };
            const firstCast =
              matchingCastActions.find(
                (a) => a.targetId === selectedIds[0] && Boolean(a.defensive) === Boolean(defensiveCast),
              ) ?? matchingCastActions.find((a) => a.targetId === selectedIds[0]);
            return (
              <div role="group" aria-label="Alvos múltiplos da magia" className={phoneMassTargetPicker ? "flex w-full min-w-0 items-start gap-1.5" : "flex flex-wrap items-center gap-1"}>
                <div className={phoneMassTargetPicker ? "flex min-w-0 flex-1 flex-wrap gap-1 overflow-y-auto max-h-24 [scrollbar-width:thin]" : "flex flex-wrap items-center gap-1"}>
                {eligibleTargetIds.map((tid) => {
                  const chosen = selectedIds.includes(tid);
                  const label =
                    combatantNames?.[tid] ??
                    targets.find((t) => t.id === tid)?.name ??
                    tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      disabled={disabled}
                      aria-pressed={chosen}
                      onClick={() => toggleId(tid)}
                      className={`shrink-0 rounded-full border px-2 text-[11px] font-medium ${
                        phoneMassTargetPicker ? "min-h-10 max-w-full whitespace-normal break-words" : phone ? "h-8" : "py-1"
                      } ${
                        chosen
                          ? "border-emerald-400 bg-emerald-800/80 text-white"
                          : "border-[#d4a054]/30 bg-[#221812]/95 text-[#e6d7be]"
                      }`}
                    >
                      {chosen ? "✓ " : ""}
                      {label}
                    </button>
                  );
                })}
                </div>
                {selectedIds.length > 0 && firstCast && (() => {
                  const spreadFt = getP1bMaxSpreadFeet(selectedSpellDef.id) || 30;
                  const spreadMeters = Math.round(spreadFt * 0.3);
                  return (
                    <button
                      type="button"
                      disabled={disabled}
                      title={`Distância máxima de ${spreadMeters} m (${spreadFt} pés) entre quaisquer dois alvos`}
                      onClick={() => {
                        onAction({
                          ...firstCast,
                          ...(spellEntryId ? { preparedEntryId: spellEntryId } : {}),
                          targetId: selectedIds[0],
                          targetIds: selectedIds,
                        });
                        onSpellCastOptions({ ...spellCastOptions, targetIds: [] });
                      }}
                      className={`shrink-0 rounded-full border border-emerald-400 bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 ${
                        phoneMassTargetPicker ? "min-h-11 self-start" : phone ? "h-8" : "py-1"
                      }`}
                    >
                      Conjurar ({selectedIds.length}
                      {maxT !== null ? `/${maxT}` : ""})
                    </button>
                  );
                })()}
              </div>
            );
          })()}
      </div>
    ) : null;

  const totalMoveFeet = actor ? remainingMoveFeet(actor) : 0;
  const primaryMoveFeet = actor ? moveActionRemainingFeet(actor) : 0;
  const budget = actor && (
    <div className="flex shrink-0 gap-1.5 text-[10px] text-[#b9a48a]">
      <span
        className={totalMoveFeet < 5 ? "opacity-40" : ""}
        title={
          isActorProne && !canWalkLegal && totalMoveFeet >= 5
            ? `Ação de movimento disponível para Levantar (${formatSpeed(primaryMoveFeet)} · deslocamento bloqueado enquanto caído)`
            : !actor.usedStandard && totalMoveFeet > primaryMoveFeet
              ? `Ação de movimento: ${formatSpeed(primaryMoveFeet)} restantes · até ${formatSpeed(totalMoveFeet)} usando a ação padrão como 2º movimento`
              : `Deslocamento restante: ${formatSpeed(totalMoveFeet)}`
        }
      >
        Mov {formatSpeed(totalMoveFeet)}
      </span>
      <span className={actor.usedStandard ? "opacity-40" : ""}>Pad</span>
      <span className={!canStepLegal ? "opacity-40" : ""}>Passo</span>
    </div>
  );

  const currentStallKey =
    actor && flightStallWarning
      ? `${actor.id}:${flightStallWarning.missingFeet}:${flightStallWarning.elevationFeet}`
      : null;
  const showingStallConfirm = Boolean(currentStallKey && stallConfirmKey === currentStallKey);

  const commitEndTurn = () => {
    setDrawer(null);
    setStallConfirmKey(null);
    if (actor) onAction({ type: "end-turn", actorId: actor.id });
  };

  const endTurn = () => {
    setDrawer(null);
    if (currentStallKey && !showingStallConfirm) {
      setStallConfirmKey(currentStallKey);
      return;
    }
    commitEndTurn();
  };

  const stallFallDice = flightStallWarning
    ? computeFlightFallDamageDice(flightStallWarning.relativeAltitudeFeet)
    : 0;
  const stallConfirmBanner =
    showingStallConfirm && flightStallWarning && !disabled ? (
      <div
        role="alertdialog"
        aria-label="Aviso de estol ao encerrar turno"
        className={`pointer-events-auto flex flex-col gap-1.5 rounded-xl border border-amber-400/65 bg-[#2a190d]/95 px-3 py-2 text-amber-100 shadow-2xl backdrop-blur-md ${
          phone ? "mb-1.5 w-full max-w-full" : "max-w-xl"
        }`}
      >
        <p className="text-xs leading-snug">
          <strong className="text-amber-300">
            ⚠ Sem pairar ({flightStallWarning.maneuverabilityLabelPt}):
          </strong>{" "}
          faltam <strong>{formatMeters(flightStallWarning.missingFeet)}</strong> para frente (mín.{" "}
          {formatMeters(flightStallWarning.minForwardFeet)}/turno).{" "}
          {flightStallWarning.relativeAltitudeFeet <= 5
            ? "Encerrar agora fará você pousar no solo."
            : stallFallDice > 0
              ? `Encerrar agora causará estol e queda de ${formatMeters(flightStallWarning.relativeAltitudeFeet)} (${stallFallDice}d6 de dano + caído).`
              : `Encerrar agora causará estol e descida forçada ao solo.`}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {canFlyMode && (
            <button
              type="button"
              className="rounded-lg border border-sky-400/60 bg-sky-800/85 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700"
              onClick={() => {
                setStallConfirmKey(null);
                onMode("fly");
              }}
            >
              Continuar voando
            </button>
          )}
          {flightStallWarning.quickLandAction && (
            <button
              type="button"
              className="rounded-lg border border-emerald-400/60 bg-emerald-800/85 px-2.5 py-1 text-xs font-semibold text-emerald-50 hover:bg-emerald-700"
              onClick={() => {
                const land = flightStallWarning.quickLandAction;
                setStallConfirmKey(null);
                if (land) onAction(land);
              }}
            >
              Pousar agora
            </button>
          )}
          <button
            type="button"
            className="rounded-lg border border-amber-400/50 bg-[#522914] px-2.5 py-1 text-xs font-semibold text-amber-100 hover:bg-[#6b361a]"
            onClick={commitEndTurn}
          >
            Encerrar mesmo assim
          </button>
          <button
            type="button"
            className="ml-auto rounded-lg px-2 py-1 text-xs text-amber-200/80 hover:bg-white/10"
            onClick={() => setStallConfirmKey(null)}
          >
            Cancelar
          </button>
        </div>
      </div>
    ) : null;

  if (phone) {
    const showPhoneTargets =
      !disabled &&
      (mode === "attack" || (mode === "cast" && !isMultiTargetCastActive)) &&
      targets.length > 0;
    const showPhoneEmptyAttackTargets =
      !disabled &&
      mode === "attack" &&
      targets.length === 0 &&
      Boolean(actor) &&
      (Boolean(attackSequence?.active) ||
        Boolean(emptyAttackTargetsMessage && emptyAttackTargetsMessage !== "Nenhum inimigo ao alcance"));
    const hasContextualRow = Boolean(
      urgentItems.length > 0 ||
        pendingCastBanner ||
        attackSequenceBanner ||
        fullAttackBlockedChip ||
        warlockStatusBadges ||
        activeFormChip ||
        companionCommandStrip ||
        showPhoneTargets ||
        showPhoneEmptyAttackTargets ||
        (!phoneMassTargetPicker && activeSpellChip) ||
        damageModeToggle ||
        styleButtons || naturalManeuverSlot ||
        extraContextSlot,
    );
    const hasUtilityRow = Boolean(actor);

    return (
      <div className="px-2 pb-2">
        {(movePreview || flightPreview) && !disabled && (
          <div className="mb-1.5 flex justify-center">
            <MovePreviewHud preview={movePreview} flightPreview={flightPreview} phone />
          </div>
        )}
        {stallConfirmBanner}
        {mode==="attack"&&fleshrakerPrompt&&<FleshrakerAttackPrompt prompt={fleshrakerPrompt} onChoose={onFleshrakerChoice} disabled={disabled}/>}
        {flightSlot && !disabled && (
          <div className="mb-1.5 w-full max-w-full">{flightSlot}</div>
        )}
        <div className="flex min-h-7 items-center justify-between gap-2 px-1 text-xs text-[#b9a48a]">
          {result ?? (
            <>
              <p className="min-w-0 truncate">{hint}</p>
              {budget}
            </>
          )}
        </div>

        <div className={`space-y-1.5 ${disabled ? "opacity-45" : ""}`}>
          {hasContextualRow && (
            <div
              aria-label="Ações contextuais e alvos"
              className="flex items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none]"
            >
              {urgentItems}
              {pendingCastBanner}
              {attackSequenceBanner}
              {fullAttackBlockedChip}
              {activeFormChip}
              {companionCommandStrip}
              {extraContextSlot}
              {warlockStatusBadges}
              {!phoneMassTargetPicker && activeSpellChip}
              {damageModeToggle}
              {showPhoneTargets &&
                targets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    disabled={disabled}
                    className="h-10 shrink-0 rounded-xl border border-[#e08a7a]/65 bg-[#5c1f1f] px-3.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={() => onTarget?.(target.id)}
                  >
                    {mode === "cast" ? `Alvo: ${target.name}` : target.name}
                    {target.altitudeLabel ? ` · ${target.altitudeLabel}` : ""}
                    {mode === "attack" && attackSequence?.active && attackSequence.nextSlot
                      ? ` (${formatSignedBonus(attackSequence.nextSlot.totalBonus)})`
                      : ""}
                  </button>
                ))}
              {showPhoneEmptyAttackTargets && (
                <span
                  role="status"
                  className="flex h-9 shrink-0 items-center rounded-xl border border-[#d4a054]/20 bg-[#1a120e]/85 px-3 text-xs text-[#b9a48a]"
                >
                  {emptyAttackTargetsMessage ?? "Nenhum inimigo ao alcance"}
                </span>
              )}
              {styleButtons}
              {naturalManeuverSlot}
            </div>
          )}

          {phoneMassTargetPicker && activeSpellChip && (
            <div className="w-full min-w-0 overflow-x-hidden" aria-label="Conjuração em massa">{activeSpellChip}</div>
          )}

          {hasUtilityRow && (
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {flyModeButton}
              {invocationsButton}
              {hellfireQuickToggle}
              {stepButton}
              {transformButton}
              {tacticsButton}
              {swapButton}
              {itemsButton}
              <div className="ml-auto shrink-0">{rotateControl}</div>
            </div>
          )}

          <div className={`grid gap-1.5 ${hasMagic ? "grid-cols-4" : "grid-cols-3"}`}>
            {modeButtons}
            <button
              type="button"
              disabled={disabled}
              title={
                flightStallWarning
                  ? `Faltam ${formatMeters(flightStallWarning.missingFeet)} para frente — encerrar agora causará ${
                      flightStallWarning.relativeAltitudeFeet <= 5 ? "pouso forçado" : "estol e queda"
                    }`
                  : undefined
              }
              className={`h-12 rounded-xl border px-2 text-[13px] font-semibold ${
                flightStallWarning
                  ? "border-amber-400 bg-amber-950/70 text-amber-200"
                  : "border-[#c45c26] text-[#f0c36a]"
              }`}
              onClick={endTurn}
            >
              {flightStallWarning ? "⚠ Encerrar" : "Encerrar"}
            </button>
          </div>
        </div>

        {activeDrawer === "spells" && hasMagic && (
          <BottomSheet title="Magias" variant="spell-picker" onClose={() => setDrawer(null)}>
            {spellList}
          </BottomSheet>
        )}
        {activeDrawer === "invocations" && hasWarlockPowers && (
          <BottomSheet title="Invocações do Bruxo" onClose={() => setDrawer(null)}>
            {invocationsContent}
          </BottomSheet>
        )}
        {activeDrawer === "tactics" && hasTactics && (
          <BottomSheet title="Talentos e táticas" onClose={() => setDrawer(null)}>
            {tacticsContent}
          </BottomSheet>
        )}
        {activeDrawer === "swap" && hasWeaponDrawer && (
          <BottomSheet title={(weaponCommands.length||defendingActions.length||throwActions.length)?"Armas":"Trocar arma"} onClose={() => setDrawer(null)}>
            {swapList}
          </BottomSheet>
        )}
        {activeDrawer === "items" && items.length > 0 && (
          <BottomSheet title="Itens" onClose={() => setDrawer(null)}>
            {itemList}
          </BottomSheet>
        )}
        {activeDrawer === "transform" && hasTransformDrawer && (
          <BottomSheet title="Transformação" compact={Boolean(compactImpactContent)} onClose={() => setDrawer(null)}>
            {compactImpactContent || transformContent}
          </BottomSheet>
        )}
      </div>
    );
  }

  const desktopPopoverTitle =
    activeDrawer === "spells"
      ? "Magias"
      : activeDrawer === "invocations"
        ? "Invocações do Bruxo"
        : activeDrawer === "tactics"
          ? "Talentos e táticas"
          : activeDrawer === "swap"
            ? ((weaponCommands.length||defendingActions.length||throwActions.length)?"Armas":"Trocar arma")
            : activeDrawer === "items"
              ? "Itens"
              : activeDrawer === "transform"
                ? "Transformação"
                : null;

  const desktopPopoverBody =
    activeDrawer === "spells" && hasMagic
      ? spellList
      : activeDrawer === "invocations" && hasWarlockPowers
        ? invocationsContent
        : activeDrawer === "tactics" && hasTactics
          ? tacticsContent
          : activeDrawer === "swap" && hasWeaponDrawer
            ? swapList
            : activeDrawer === "items" && items.length > 0
              ? itemList
              : activeDrawer === "transform" && hasTransformDrawer
                ? (compactImpactContent || transformContent)
                : null;

  const showDesktopTargets =
    accessibleTargets &&
    !disabled &&
    activeDrawer !== "spells" &&
    (mode === "attack" || (mode === "cast" && !isMultiTargetCastActive)) &&
    targets.length > 0;

  const showDesktopEmptyAttackTargets =
    accessibleTargets &&
    !disabled &&
    activeDrawer !== "spells" &&
    mode === "attack" &&
    targets.length === 0 &&
    Boolean(actor);

  const hasDesktopContextStrip = Boolean(
    urgentItems.length > 0 ||
      pendingCastBanner ||
      attackSequenceBanner ||
      fullAttackBlockedChip ||
      warlockStatusBadges ||
      activeFormChip ||
      companionCommandStrip ||
      activeSpellChip ||
      damageModeToggle ||
      styleButtons || naturalManeuverSlot ||
      showDesktopTargets ||
      showDesktopEmptyAttackTargets ||
      extraContextSlot,
  );

  return (
    <div
      ref={containerRef}
      className={`pointer-events-none absolute inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-4 md:pl-[276px] 2xl:pl-4 ${activeDrawer === "spells" ? "max-h-[calc(100%-1.5rem)]" : ""}`}
    >
      {(movePreview || flightPreview) && !disabled && !desktopPopoverBody && (
        <MovePreviewHud preview={movePreview} flightPreview={flightPreview} />
      )}
      {stallConfirmBanner}
      {mode==="attack"&&fleshrakerPrompt&&<FleshrakerAttackPrompt prompt={fleshrakerPrompt} onChoose={onFleshrakerChoice} disabled={disabled}/>}
      {flightSlot && !disabled && !desktopPopoverBody && flightSlot}

      {desktopPopoverBody && desktopPopoverTitle && (
        <section
          role="dialog"
          aria-label={desktopPopoverTitle}
          className={`panel-fade pointer-events-auto flex min-h-0 flex-col overflow-hidden rounded-2xl border border-[#d4a054]/30 bg-[#1a120e]/95 shadow-2xl backdrop-blur-md ${activeDrawer === "spells"
            ? "max-h-[min(70dvh,720px)] w-[48rem] max-w-full"
            : "max-h-[min(48vh,384px)] w-80 max-w-[calc(100vw-2rem)]"}`}
        >
          <div className={`flex shrink-0 items-center justify-between border-b border-[#d4a054]/15 ${activeDrawer === "spells" ? "px-4 py-2" : "px-3.5 py-2"}`}>
            <h2 className={`font-semibold uppercase tracking-[0.14em] text-[#d4a054] ${activeDrawer === "spells" ? "text-sm" : "text-xs"}`}>
              {desktopPopoverTitle}
            </h2>
            <button
              type="button"
              aria-label={`Fechar ${desktopPopoverTitle}`}
              className={`rounded-lg text-[#b9a48a] hover:bg-white/10 hover:text-[#f3e6d0] ${activeDrawer === "spells" ? "min-h-8 px-3 py-1 text-sm" : "px-2 py-0.5 text-xs"}`}
              onClick={() => setDrawer(null)}
            >
              Fechar
            </button>
          </div>
          <div className={`min-h-0 flex-1 ${activeDrawer === "spells" ? "flex flex-col overflow-hidden p-3" : "overflow-y-auto overscroll-contain p-2.5"}`}>
            {desktopPopoverBody}
          </div>
        </section>
      )}

      {hasDesktopContextStrip && (
        <div className={`pointer-events-auto flex max-w-[min(56rem,100%)] flex-wrap items-center justify-center gap-2 ${activeDrawer === "spells" ? "shrink-0" : ""}`}>
          {urgentItems}
          {pendingCastBanner}
          {attackSequenceBanner}
          {fullAttackBlockedChip}
          {activeFormChip}
          {companionCommandStrip}
          {extraContextSlot}
          {warlockStatusBadges}
          {activeSpellChip}
          {damageModeToggle}
          {styleButtons}
          {naturalManeuverSlot}
          {showDesktopTargets && (
            <div
              aria-label="Alvos ao alcance"
              className="flex max-h-24 max-w-full flex-wrap items-center justify-center gap-1.5 overflow-y-auto overscroll-contain px-1 py-0.5"
            >
              {targets.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onTarget?.(target.id)}
                  className="rounded-full border border-[#e08a7a]/70 bg-[#5c1f1f]/95 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg transition-colors hover:bg-[#7a2929] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {mode === "cast" ? "Alvo" : "Atacar"}: {target.name}
                  {target.altitudeLabel ? ` · ${target.altitudeLabel}` : ""}
                  {mode === "attack" && attackSequence?.active && attackSequence.nextSlot
                    ? ` (${formatSignedBonus(attackSequence.nextSlot.totalBonus)})`
                    : ""}
                </button>
              ))}
            </div>
          )}
          {showDesktopEmptyAttackTargets && (
            <div
              aria-label="Alvos ao alcance"
              role="status"
              className="rounded-full border border-[#d4a054]/20 bg-[#1a120e]/85 px-3 py-1 text-xs text-[#b9a48a]"
            >
              {emptyAttackTargetsMessage ?? "Nenhum inimigo ao alcance"}
            </div>
          )}
        </div>
      )}

      <div
        className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/85 px-3 py-2 shadow-2xl backdrop-blur-md ${
          disabled ? "opacity-55" : ""
        } ${activeDrawer === "spells" ? "shrink-0" : ""}`}
      >
        {modeButtons[0]}
        {flyModeButton}
        {stepButton}
        {modeButtons.slice(1)}
        {invocationsButton}
        {hellfireQuickToggle}
        {transformButton}
        {tacticsButton}
        {swapButton}
        {itemsButton}
        {rotateControl}
        {actor && (
          <button
            type="button"
            disabled={disabled}
            title={
              flightStallWarning
                ? `Faltam ${formatMeters(flightStallWarning.missingFeet)} para frente — encerrar agora causará ${
                    flightStallWarning.relativeAltitudeFeet <= 5 ? "pouso forçado" : "estol e queda"
                  }`
                : undefined
            }
            className={`inline-flex h-10 items-center justify-center rounded-xl px-3 text-sm font-medium text-white ${
              flightStallWarning
                ? "border border-amber-300/75 bg-amber-700 hover:bg-amber-600"
                : "bg-[#c45c26] hover:bg-[#d46b2c]"
            }`}
            onClick={endTurn}
          >
            {flightStallWarning ? "⚠ Encerrar turno" : "Encerrar turno"}
          </button>
        )}
        {budget}
      </div>

      <p className={`rounded-full bg-[#1a120e]/75 px-3 py-1 text-xs text-[#b9a48a] ${activeDrawer === "spells" ? "shrink-0" : ""}`}>{hint}</p>
    </div>
  );
}
