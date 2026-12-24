"use client";

import { useMemo, useState } from "react";
import {
  getCatalogItem,
  getClericDomain,
  getFeat,
  listCatalogItems,
} from "@/lib/data/srd";
import { SPELL_LIST_PT } from "@/lib/data/compendium/glossary";
import { summarizeBuild } from "@/lib/game/build-character";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import {
  formatClassSummaryPt,
  normalizedClasses,
  resolveClassStack,
  totalCharacterLevel,
} from "@/lib/game/multiclass";
import { formatCp } from "@/lib/game/shop";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
import { abilityModifier } from "@/lib/rules/character";
import { SPELLS } from "@/lib/rules/spells/catalog";
import type { Alignment, CharacterBuild } from "@/lib/rules/types";
import { gmFetch } from "./client-api";

const ALIGNMENTS: Alignment[] = ["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"];

const GEAR_SLOT_LABELS: Record<string, string> = {
  head: "Cabeça",
  neck: "Pescoço",
  shoulders: "Ombros",
  body: "Corpo / Manto",
  torso: "Torso",
  waist: "Cintura",
  arms: "Braços / Pulsos",
  hands: "Mãos",
  ring1: "Anel 1",
  ring2: "Anel 2",
  feet: "Pés",
};

function signed(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

export interface CreatureClassLevelInfo {
  hasSheet: boolean;
  isMonsterOverride: boolean;
  isMulticlass: boolean;
  totalLevel: number | null;
  cr: number | null;
  compactLabel: string;
  fullLabel: string;
  parts: Array<{ name: string; level: number; isPrestige: boolean }>;
}

/**
 * Resume classe e nível diretamente da ficha combatente vinculada sem inventar valores.
 */
export function describeCreatureClassLevel(
  creature: GmCreatureSpec | null | undefined,
): CreatureClassLevelInfo {
  if (!creature) {
    return {
      hasSheet: false,
      isMonsterOverride: false,
      isMulticlass: false,
      totalLevel: null,
      cr: null,
      compactLabel: "Narrativo",
      fullLabel: "Sem ficha combatente vinculada",
      parts: [],
    };
  }

  if (creature.build) {
    const rawEntries = normalizedClasses(creature.build);
    const stack = resolveClassStack(creature.build);
    const total = totalCharacterLevel(creature.build);
    const full = formatClassSummaryPt(creature.build);
    const isMulticlass = rawEntries.length > 1;
    const compact =
      stack.length <= 2
        ? full
        : `${stack
            .slice(0, 2)
            .map((e) => `${e.name} ${e.level}`)
            .join(" / ")} +${stack.length - 2}`;
    return {
      hasSheet: true,
      isMonsterOverride: false,
      isMulticlass,
      totalLevel: total,
      cr: null,
      compactLabel: compact,
      fullLabel: isMulticlass ? `${full} (Nível total ${total})` : full,
      parts: stack.map((e) => ({
        name: e.name,
        level: e.level,
        isPrestige: e.isPrestige,
      })),
    };
  }

  const cr = creature.monsterOverride?.cr ?? null;
  const baseId = creature.monsterOverride?.baseTemplateId ?? "Monstro SRD";
  const label = cr !== null ? `Monstro · ND ${cr}` : `Monstro · ${baseId}`;
  return {
    hasSheet: true,
    isMonsterOverride: true,
    isMulticlass: false,
    totalLevel: null,
    cr,
    compactLabel: label,
    fullLabel: `${label} (${baseId})`,
    parts: [],
  };
}

export interface CreatureInventoryItem {
  category: "weapon" | "defense" | "gear" | "bag";
  slotLabel: string;
  name: string;
  quantity: number;
  itemId: string;
}

/**
 * Extrai os itens mecânicos reais da ficha combatente vinculada (nunca mistura notas narrativas).
 */
export function extractCreatureInventory(creature: GmCreatureSpec | null | undefined): {
  equipped: CreatureInventoryItem[];
  gear: CreatureInventoryItem[];
  bag: CreatureInventoryItem[];
  goldCp: number | null;
} {
  if (!creature?.build) {
    return { equipped: [], gear: [], bag: [], goldCp: null };
  }
  const build = creature.build;
  let summary: ReturnType<typeof summarizeBuild> | null = null;
  try {
    summary = summarizeBuild(build);
  } catch {
    summary = null;
  }

  const equipped: CreatureInventoryItem[] = [];
  if (build.weaponId && build.weaponId !== "unarmed") {
    equipped.push({
      category: "weapon",
      slotLabel: "Arma principal",
      name:
        summary?.weaponLabel ??
        getCatalogItem(build.weaponId)?.name ??
        build.weaponId,
      quantity: 1,
      itemId: build.weaponId,
    });
  }
  if (build.secondaryWeaponId) {
    equipped.push({
      category: "weapon",
      slotLabel: "Arma secundária",
      name: getCatalogItem(build.secondaryWeaponId)?.name ?? build.secondaryWeaponId,
      quantity: 1,
      itemId: build.secondaryWeaponId,
    });
  }
  if (build.armorId && build.armorId !== "none") {
    equipped.push({
      category: "defense",
      slotLabel: "Armadura",
      name:
        summary?.armorLabel ??
        getCatalogItem(build.armorId)?.name ??
        build.armorId,
      quantity: 1,
      itemId: build.armorId,
    });
  }
  if (build.shieldId && build.shieldId !== "none") {
    equipped.push({
      category: "defense",
      slotLabel: "Escudo",
      name:
        summary?.shieldLabel ??
        getCatalogItem(build.shieldId)?.name ??
        build.shieldId,
      quantity: 1,
      itemId: build.shieldId,
    });
  }

  const gear: CreatureInventoryItem[] = [];
  if (build.gear) {
    for (const [slot, itemId] of Object.entries(build.gear)) {
      if (!itemId) continue;
      gear.push({
        category: "gear",
        slotLabel: GEAR_SLOT_LABELS[slot] ?? slot,
        name: getCatalogItem(itemId)?.name ?? itemId,
        quantity: 1,
        itemId,
      });
    }
  }

  const bagCounts = new Map<string, number>();
  for (const itemId of build.bag ?? []) {
    if (!itemId) continue;
    bagCounts.set(itemId, (bagCounts.get(itemId) ?? 0) + 1);
  }
  const bag: CreatureInventoryItem[] = Array.from(bagCounts.entries()).map(
    ([itemId, quantity]) => ({
      category: "bag",
      slotLabel: "Mochila",
      name: getCatalogItem(itemId)?.name ?? itemId,
      quantity,
      itemId,
    }),
  );

  return {
    equipped,
    gear,
    bag,
    goldCp: typeof build.goldCp === "number" ? build.goldCp : null,
  };
}

interface CreatureSheetViewProps {
  campaignId: string;
  creature: GmCreatureSpec;
  onChanged: () => Promise<void>;
  onClose?: () => void;
  onOpenFullLibrary?: (creatureId: string) => void;
  startEditing?: boolean;
  compactHeader?: boolean;
}

export function CreatureSheetView({
  campaignId,
  creature,
  onChanged,
  onClose,
  onOpenFullLibrary,
  startEditing = false,
  compactHeader = false,
}: CreatureSheetViewProps) {
  const allCatalogItems = useMemo(() => listCatalogItems(), []);
  const weaponChoices = useMemo(
    () => allCatalogItems.filter((item) => item.slot === "weapon"),
    [allCatalogItems],
  );
  const armorChoices = useMemo(
    () => allCatalogItems.filter((item) => item.slot === "armor"),
    [allCatalogItems],
  );
  const shieldChoices = useMemo(
    () => allCatalogItems.filter((item) => item.slot === "shield"),
    [allCatalogItems],
  );
  const monsterCatalog = useMemo(() => listMonsterCatalog(), []);

  const [editing, setEditing] = useState(startEditing);
  const [editName, setEditName] = useState(creature.name);
  const [editTeam, setEditTeam] = useState<"monsters" | "party">(creature.teamDefault);
  const [editAlignment, setEditAlignment] = useState<Alignment>(
    creature.build?.alignment ?? "N",
  );
  const [editWeaponId, setEditWeaponId] = useState(creature.build?.weaponId ?? "");
  const [editSecondaryWeaponId, setEditSecondaryWeaponId] = useState(
    creature.build?.secondaryWeaponId ?? "",
  );
  const [editArmorId, setEditArmorId] = useState(creature.build?.armorId ?? "");
  const [editShieldId, setEditShieldId] = useState(creature.build?.shieldId ?? "");
  const [editTokenId, setEditTokenId] = useState(creature.build?.tokenId ?? "");
  const [editNotes, setEditNotes] = useState(creature.privateNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [syncedKey, setSyncedKey] = useState(
    `${creature.id}:${creature.revision ?? 1}:${startEditing ? "1" : "0"}`,
  );
  const currentKey = `${creature.id}:${creature.revision ?? 1}:${startEditing ? "1" : "0"}`;
  if (currentKey !== syncedKey) {
    setSyncedKey(currentKey);
    setEditing(startEditing);
    setEditName(creature.name);
    setEditTeam(creature.teamDefault);
    setEditAlignment(creature.build?.alignment ?? "N");
    setEditWeaponId(creature.build?.weaponId ?? "");
    setEditSecondaryWeaponId(creature.build?.secondaryWeaponId ?? "");
    setEditArmorId(creature.build?.armorId ?? "");
    setEditShieldId(creature.build?.shieldId ?? "");
    setEditTokenId(creature.build?.tokenId ?? "");
    setEditNotes(creature.privateNotes ?? "");
    setError(null);
    setFeedback(null);
  }

  const summary = useMemo(() => {
    if (!creature.build) return null;
    try {
      return summarizeBuild(creature.build);
    } catch {
      return null;
    }
  }, [creature]);

  const monsterBase = useMemo(() => {
    if (!creature.monsterOverride?.baseTemplateId) return null;
    return (
      monsterCatalog.find((m) => m.id === creature.monsterOverride!.baseTemplateId) ??
      null
    );
  }, [creature, monsterCatalog]);

  function beginEdit() {
    if (!creature.build) return;
    setEditName(creature.name);
    setEditTeam(creature.teamDefault);
    setEditAlignment(creature.build.alignment);
    setEditWeaponId(creature.build.weaponId);
    setEditSecondaryWeaponId(creature.build.secondaryWeaponId ?? "");
    setEditArmorId(creature.build.armorId ?? "");
    setEditShieldId(creature.build.shieldId ?? "");
    setEditTokenId(creature.build.tokenId ?? "");
    setEditNotes(creature.privateNotes ?? "");
    setError(null);
    setFeedback(null);
    setEditing(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!creature.build) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const nextBuild: CharacterBuild = {
        ...structuredClone(creature.build),
        name: editName.trim() || creature.name,
        alignment: editAlignment,
        weaponId: editWeaponId || creature.build.weaponId,
        secondaryWeaponId: editSecondaryWeaponId || null,
        armorId: editArmorId || null,
        shieldId: editShieldId || null,
        ...(editTokenId ? { tokenId: editTokenId } : {}),
        ownerId: undefined,
      };
      await gmFetch(`/api/mesa/${campaignId}/creatures/${creature.id}`, {
        method: "PATCH",
        json: {
          name: editName.trim() || creature.name,
          teamDefault: editTeam,
          build: nextBuild,
          privateNotes: editNotes.trim(),
          ...(creature.revision !== undefined
            ? { expectedRevision: creature.revision }
            : {}),
        },
      });
      setEditing(false);
      setFeedback("Ficha combatente atualizada.");
      await onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao salvar alterações da ficha.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {!compactHeader && (
              <h3 className="text-lg font-semibold text-[#f3e6d0]">{creature.name}</h3>
            )}
            {creature.build && (
              <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#f0c36a]">
                {summary?.race.name ?? creature.build.raceId} ·{" "}
                {formatClassSummaryPt(creature.build)} · {creature.build.alignment}
              </span>
            )}
            {creature.monsterOverride && !creature.build && (
              <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#f0c36a]">
                {monsterBase?.name ?? creature.monsterOverride.baseTemplateId} · ND{" "}
                {creature.monsterOverride.cr ?? monsterBase?.cr ?? "?"}
              </span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] ${
                creature.teamDefault === "party"
                  ? "bg-emerald-950/60 text-emerald-300"
                  : "bg-red-950/60 text-red-300"
              }`}
            >
              {creature.teamDefault === "party" ? "Aliado (padrão)" : "Inimigo (padrão)"}
            </span>
            <span className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
              rev {creature.revision ?? 1}
            </span>
          </div>
          {creature.build?.tokenId && (
            <p className="text-[11px] text-[#8f7b65]">
              Token 3D: <code className="text-[#cbb89e]">{creature.build.tokenId}</code>
              {creature.build.pointBuyBudget
                ? ` · Compra ${creature.build.pointBuyBudget} pts`
                : ""}
              {creature.build.goldCp !== undefined
                ? ` · Moedas ${formatCp(creature.build.goldCp)}`
                : ""}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {creature.build && (
            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : beginEdit())}
              className="rounded-lg border border-[#d4a054]/60 px-3 py-1 text-[#f0c36a] hover:bg-[#d4a054]/10"
            >
              {editing ? "Cancelar edição" : "Editar ficha"}
            </button>
          )}
          {onOpenFullLibrary && (
            <button
              type="button"
              onClick={() => onOpenFullLibrary(creature.id)}
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f3e6d0]"
            >
              Abrir em Vilões & Monstros →
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[#b9a48a] hover:text-white"
            >
              Fechar
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {creature.build && summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-6">
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">PV</p>
              <p className="text-base font-bold text-[#f3e6d0]">{summary.hp}</p>
            </div>
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">CA</p>
              <p className="text-base font-bold text-[#f3e6d0]">{summary.ac}</p>
              <p className="text-[10px] text-[#8f7b65]">
                Toq {summary.touchAc} / Sur {summary.flatFootedAc}
              </p>
            </div>
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">BBA / Atq</p>
              <p className="text-base font-bold text-[#f3e6d0]">
                {signed(summary.bab)} / {signed(summary.attack)}
              </p>
              <p className="text-[10px] text-[#8f7b65]">
                {summary.weapon.damageMedium}
                {signed(summary.damage)}
              </p>
            </div>
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">Inic / Desl</p>
              <p className="text-base font-bold text-[#f3e6d0]">
                {signed(summary.initiative)}
              </p>
              <p className="text-[10px] text-[#8f7b65]">{summary.speed} pés</p>
            </div>
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 sm:col-span-2">
              <p className="text-[10px] uppercase text-[#8f7b65]">Testes de Resistência</p>
              <p className="mt-1 text-sm font-semibold text-[#f3e6d0]">
                Fort {signed(summary.saves.fort)} · Ref {signed(summary.saves.ref)} · Von{" "}
                {signed(summary.saves.will)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
            {(
              [
                ["FOR", summary.scores.str],
                ["DES", summary.scores.dex],
                ["CON", summary.scores.con],
                ["INT", summary.scores.int],
                ["SAB", summary.scores.wis],
                ["CAR", summary.scores.cha],
              ] as const
            ).map(([lbl, val]) => (
              <div
                key={lbl}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5"
              >
                <p className="text-[10px] text-[#8f7b65]">{lbl}</p>
                <p className="font-semibold text-[#f3e6d0]">
                  {val} ({signed(abilityModifier(val))})
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 text-xs md:grid-cols-2">
            <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
              <p className="font-semibold text-[#f0c36a]">Equipamento & Itens Mágicos</p>
              <p className="text-[#d6c3a9]">
                <strong>Arma:</strong> {summary.weaponLabel}
                {creature.build.secondaryWeaponId
                  ? ` · Secundária: ${
                      getCatalogItem(creature.build.secondaryWeaponId)?.name ??
                      creature.build.secondaryWeaponId
                    }`
                  : ""}
              </p>
              <p className="text-[#d6c3a9]">
                <strong>Defesas:</strong> {summary.armorLabel}
                {summary.shield.id !== "none" ? ` + ${summary.shieldLabel}` : ""}
              </p>
              {creature.build.gear && Object.keys(creature.build.gear).length > 0 && (
                <p className="text-[#cbb89e]">
                  <strong>Gear mágico:</strong>{" "}
                  {Object.entries(creature.build.gear)
                    .map(([slot, id]) => `${GEAR_SLOT_LABELS[slot] ?? slot}: ${getCatalogItem(id)?.name ?? id}`)
                    .join(" · ")}
                </p>
              )}
              {creature.build.bag && creature.build.bag.length > 0 && (
                <p className="text-[#b9a48a]">
                  <strong>Mochila:</strong>{" "}
                  {creature.build.bag
                    .map((id) => getCatalogItem(id)?.name ?? id)
                    .join(", ")}
                </p>
              )}
            </div>

            <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
              <p className="font-semibold text-[#f0c36a]">
                Talentos ({creature.build.feats.length}) & Perícias treinadas
              </p>
              <p className="text-[#d6c3a9]">
                {creature.build.feats.map((id) => getFeat(id).name).join(", ") || "—"}
              </p>
              <p className="text-[#b9a48a]">
                <strong>Perícias:</strong>{" "}
                {summary.skills
                  .filter((sk) => sk.ranks > 0)
                  .sort((a, b) => b.total - a.total)
                  .slice(0, 10)
                  .map((sk) => `${sk.name} ${signed(sk.total)} (${sk.ranks})`)
                  .join(" · ") || "—"}
              </p>
            </div>
          </div>

          {(creature.build.spells.length > 0 ||
            creature.build.grimoire ||
            creature.build.domains?.length) && (
            <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
              <p className="font-semibold text-[#f0c36a]">Magias & Grimório</p>
              {creature.build.domains && creature.build.domains.length > 0 && (
                <p className="text-[#cbb89e]">
                  <strong>Domínios:</strong>{" "}
                  {creature.build.domains
                    .map((d) => getClericDomain(d)?.name ?? SPELL_LIST_PT[d] ?? d)
                    .join(", ")}
                </p>
              )}
              {creature.build.spells.length > 0 && (
                <p className="text-[#d6c3a9]">
                  <strong>Combate (motor):</strong>{" "}
                  {Array.from(new Set(creature.build.spells))
                    .map((id) => SPELLS.find((sp) => sp.id === id)?.name ?? id)
                    .join(", ")}
                </p>
              )}
              {creature.build.grimoire?.spellSnapshots && (
                <p className="text-[#b9a48a]">
                  <strong>Grimório (0º–9º):</strong>{" "}
                  {Object.values(creature.build.grimoire.spellSnapshots)
                    .slice(0, 18)
                    .map((s) => `${s.namePt} (${s.circle}º)`)
                    .join(", ")}
                </p>
              )}
            </div>
          )}

          {creature.privateNotes && !editing && (
            <div className="rounded-xl border border-purple-900/40 bg-purple-950/20 p-3 text-xs text-purple-200">
              <p className="font-semibold text-purple-100">Notas privadas da ficha</p>
              <p className="mt-1 whitespace-pre-wrap">{creature.privateNotes}</p>
            </div>
          )}

          {editing && (
            <form
              onSubmit={handleSaveEdit}
              className="space-y-3 rounded-xl border border-[#c45c26]/50 bg-[#140f0c] p-4 text-xs"
            >
              <p className="font-semibold text-[#f0c36a]">
                Editar ficha combatente (rev {creature.revision ?? 1})
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Nome
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Equipe padrão
                  <select
                    value={editTeam}
                    onChange={(e) => setEditTeam(e.target.value as "monsters" | "party")}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="monsters">Inimigo</option>
                    <option value="party">Aliado</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Tendência
                  <select
                    value={editAlignment}
                    onChange={(e) => setEditAlignment(e.target.value as Alignment)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    {ALIGNMENTS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Arma principal
                  <select
                    value={editWeaponId}
                    onChange={(e) => setEditWeaponId(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    {weaponChoices.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Arma secundária
                  <select
                    value={editSecondaryWeaponId}
                    onChange={(e) => setEditSecondaryWeaponId(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="">Nenhuma</option>
                    {weaponChoices.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Token 3D
                  <select
                    value={editTokenId}
                    onChange={(e) => setEditTokenId(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="">Padrão da classe</option>
                    {HERO_TOKENS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label} ({t.id})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Armadura
                  <select
                    value={editArmorId}
                    onChange={(e) => setEditArmorId(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="">Sem armadura</option>
                    {armorChoices.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[#b9a48a]">
                  Escudo
                  <select
                    value={editShieldId}
                    onChange={(e) => setEditShieldId(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="">Sem escudo</option>
                    {shieldChoices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Notas privadas do mestre
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-medium text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  {saving ? "Salvando..." : "Salvar alterações"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {!creature.build && creature.monsterOverride && (
        <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4 text-xs">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[#3a2a1c] bg-[#1b130f] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">PV</p>
              <p className="text-base font-bold text-[#f3e6d0]">
                {creature.monsterOverride.hp ?? monsterBase?.hp ?? "—"}
              </p>
            </div>
            <div className="rounded-lg border border-[#3a2a1c] bg-[#1b130f] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">ND</p>
              <p className="text-base font-bold text-[#f3e6d0]">
                {creature.monsterOverride.cr ?? monsterBase?.cr ?? "—"}
              </p>
            </div>
            <div className="rounded-lg border border-[#3a2a1c] bg-[#1b130f] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">CA Base</p>
              <p className="text-base font-bold text-[#f3e6d0]">
                {monsterBase?.ac ?? "—"}
              </p>
            </div>
            <div className="rounded-lg border border-[#3a2a1c] bg-[#1b130f] p-2.5">
              <p className="text-[10px] uppercase text-[#8f7b65]">Perfil IA</p>
              <p className="text-sm font-semibold text-[#f3e6d0]">
                {creature.monsterOverride.tacticalProfile ?? "Padrão"}
              </p>
            </div>
          </div>
          {creature.privateNotes && (
            <p className="whitespace-pre-wrap text-[#cbb89e]">{creature.privateNotes}</p>
          )}
        </div>
      )}
    </div>
  );
}

interface CreatureInventoryViewProps {
  creature: GmCreatureSpec | null | undefined;
  narrativeInventoryNotes?: string;
  onEditNpc?: () => void;
  onOpenSheet?: () => void;
}

/**
 * Inventário real da ficha vinculada, separado das notas narrativas de inventário do mestre.
 */
export function CreatureInventoryView({
  creature,
  narrativeInventoryNotes,
  onEditNpc,
  onOpenSheet,
}: CreatureInventoryViewProps) {
  const inventory = useMemo(() => extractCreatureInventory(creature), [creature]);
  const hasAnyMechanicalItems =
    inventory.equipped.length > 0 ||
    inventory.gear.length > 0 ||
    inventory.bag.length > 0 ||
    (inventory.goldCp !== null && inventory.goldCp > 0);

  return (
    <div className="space-y-5 text-xs">
      {/* 1. Itens reais da ficha combatente vinculada */}
      <section className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-[#f0c36a]">
              Equipamento e itens da ficha vinculada
            </h4>
            <p className="text-[11px] text-[#8f7b65]">
              Fonte mecânica real da ficha combatente (sem duplicação com notas narrativas).
            </p>
          </div>
          {creature && onOpenSheet && (
            <button
              type="button"
              onClick={onOpenSheet}
              className="rounded-lg border border-[#d4a054]/50 px-2.5 py-1 text-[11px] text-[#f0c36a] hover:bg-[#d4a054]/10"
            >
              Ver ficha combatente
            </button>
          )}
        </div>

        {!creature ? (
          <div className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#1b130f] p-4 text-center text-[#8f7b65]">
            Nenhuma ficha combatente vinculada a este NPC. Vincule uma ficha na aba{" "}
            <strong className="text-[#d6c3a9]">Ficha</strong> para exibir itens equipados.
          </div>
        ) : !creature.build ? (
          <div className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#1b130f] p-4 text-center text-[#8f7b65]">
            Ficha baseada em monstro SRD ({creature.monsterOverride?.baseTemplateId ?? "custom"}): não possui slots de inventário de personagem.
          </div>
        ) : !hasAnyMechanicalItems ? (
          <div className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#1b130f] p-4 text-center text-[#8f7b65]">
            Nenhum item equipado ou registrado na mochila desta ficha.
          </div>
        ) : (
          <div className="space-y-3">
            {inventory.equipped.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#b9a48a]">
                  Equipamento principal
                </p>
                <ul className="divide-y divide-[#2a1e15] rounded-lg border border-[#2f2218] bg-[#1a120e]">
                  {inventory.equipped.map((item) => (
                    <li
                      key={`${item.slotLabel}-${item.itemId}`}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="text-[#8f7b65]">{item.slotLabel}</span>
                      <span className="font-medium text-[#f3e6d0]">{item.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {inventory.gear.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#b9a48a]">
                  Itens mágicos equipados
                </p>
                <ul className="divide-y divide-[#2a1e15] rounded-lg border border-[#2f2218] bg-[#1a120e]">
                  {inventory.gear.map((item) => (
                    <li
                      key={`${item.slotLabel}-${item.itemId}`}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="text-[#8f7b65]">{item.slotLabel}</span>
                      <span className="font-medium text-[#f0c36a]">{item.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {inventory.bag.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#b9a48a]">
                  Mochila
                </p>
                <ul className="divide-y divide-[#2a1e15] rounded-lg border border-[#2f2218] bg-[#1a120e]">
                  {inventory.bag.map((item) => (
                    <li
                      key={item.itemId}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="text-[#f3e6d0]">{item.name}</span>
                      {item.quantity > 1 && (
                        <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                          ×{item.quantity}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {inventory.goldCp !== null && (
              <div className="flex items-center justify-between rounded-lg border border-[#2f2218] bg-[#1a120e] px-3 py-2">
                <span className="text-[#8f7b65]">Moedas na ficha</span>
                <span className="font-semibold text-[#f0c36a]">
                  {formatCp(inventory.goldCp)}
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Notas narrativas de inventário (separadas da ficha mecânica) */}
      <section className="space-y-2.5 rounded-xl border border-purple-900/45 bg-purple-950/15 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-purple-200">
              Notas narrativas de inventário (Só Mestre)
            </h4>
            <p className="text-[11px] text-purple-300/75">
              Anotações de história e posse narrativa; mantidas separadas do equipamento mecânico.
            </p>
          </div>
          {onEditNpc && (
            <button
              type="button"
              onClick={onEditNpc}
              className="rounded-lg border border-purple-800/60 px-2.5 py-1 text-[11px] text-purple-200 hover:bg-purple-900/30"
            >
              Editar notas
            </button>
          )}
        </div>

        {narrativeInventoryNotes?.trim() ? (
          <p className="whitespace-pre-wrap leading-relaxed text-purple-100">
            {narrativeInventoryNotes}
          </p>
        ) : (
          <p className="italic text-purple-300/70">
            Nenhuma nota narrativa de inventário registrada.
          </p>
        )}
      </section>
    </div>
  );
}
