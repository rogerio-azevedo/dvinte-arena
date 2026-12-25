"use client";

import { useEffect, useMemo, useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { SPELL_LIST_PT } from "@/lib/data/compendium/glossary";
import {
  CLASSES,
  DEITY_CAUSE_ID,
  FEATS,
  PRESTIGE_CLASSES,
  RACES,
  SPELLS,
  WEAPONS,
  getCatalogItem,
  getClericDomain,
  getDeity,
  getSkillLabel,
} from "@/lib/data/srd";
import { focusedWeaponId, summarizeBuild } from "@/lib/game/build-character";
import { spellSchoolsInGame } from "@/lib/game/feats";
import type { GmRosterHero } from "@/lib/game/gm-campaign/organizer";
import type { GmPrestigeAlignmentExceptionSummary } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import { ALIGNMENT_LABEL } from "@/lib/game/labels";
import {
  formatClassSummaryPt,
  justiciarUnlockedFeatures,
  normalizedClasses,
  resolveClassStack,
  totalCharacterLevel,
} from "@/lib/game/multiclass";
import { formatCp } from "@/lib/game/shop";
import { abilityModifier } from "@/lib/rules/character";
import type { CharacterBuild } from "@/lib/rules/types";
import { gmFetch, newIdempotencyKey } from "./client-api";

export type RosterDrawerTab = "story" | "sheet" | "inventory";

export interface CampaignJoinedMember {
  userId: string;
  role: "gm" | "player";
  alias: string;
  hero: {
    id: string;
    name: string;
    classId: string;
    level: number;
    revision?: number;
    vitals: {
      currentHp: number;
      maxHpSnapshot?: number;
      nonlethalDamage?: number;
      conditions?: string[];
    };
    build?: CharacterBuild;
  } | null;
}

export interface CampaignRosterEntry {
  key: string;
  source: "joined" | "roster" | "linked";
  rosterId: string | null;
  heroId: string | null;
  ownerUserId: string | null;
  heroRevision?: number;
  name: string;
  playerLabel: string;
  isConnected: boolean;
  raceId: string;
  classId: string;
  level: number;
  build: CharacterBuild | null;
  vitals: {
    currentHp: number;
    maxHpSnapshot?: number;
    nonlethalDamage?: number;
    conditions?: string[];
  };
  publicSummary: string;
  privateNotes?: string;
  revision?: number;
  rosterItem: GmRosterHero | null;
}

export interface RosterHeroPresentation {
  raceName: string;
  compactClassLabel: string;
  fullClassLabel: string;
  totalLevel: number;
  isMulticlass: boolean;
  summary: ReturnType<typeof summarizeBuild> | null;
  maxHp: number | null;
  ac: number | null;
  bab: number | null;
}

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

const WEAPON_CONTEXT_FEATS = new Set([
  "weapon-focus",
  "weapon-specialization",
  "greater-weapon-focus",
  "greater-weapon-specialization",
  "improved-critical",
]);

function signed(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

export function safeRaceName(raceId: string): string {
  return RACES.find((r) => r.id === raceId)?.name ?? raceId;
}

export function safeClassName(classId: string): string {
  return (
    CLASSES.find((c) => c.id === classId)?.name ??
    PRESTIGE_CLASSES.find((p) => p.id === classId)?.name ??
    classId
  );
}

export function buildCampaignRosterEntries(
  joinedMembers: CampaignJoinedMember[],
  roster: GmRosterHero[],
): CampaignRosterEntry[] {
  const joinedByHeroId = new Map<string, CampaignJoinedMember>();
  for (const member of joinedMembers) {
    if (member.hero) {
      joinedByHeroId.set(member.hero.id, member);
    }
  }

  const matchedJoinedHeroIds = new Set<string>();
  const entries: CampaignRosterEntry[] = [];

  // 1. Pré-cadastrados (unificados quando já vinculados a um herói conectado)
  for (const item of roster) {
    const linkedMember = item.linkedHeroId
      ? joinedByHeroId.get(item.linkedHeroId) ?? null
      : null;

    if (linkedMember?.hero) {
      matchedJoinedHeroIds.add(linkedMember.hero.id);
      const effectiveBuild = linkedMember.hero.build ?? item.build;
      entries.push({
        key: item.id,
        source: "linked",
        rosterId: item.id,
        heroId: linkedMember.hero.id,
        ownerUserId: linkedMember.userId,
        heroRevision: linkedMember.hero.revision,
        name: linkedMember.hero.name || item.name,
        playerLabel: linkedMember.alias || item.playerLabel,
        isConnected: true,
        raceId: effectiveBuild?.raceId ?? item.raceId,
        classId: linkedMember.hero.classId || item.classId,
        level: linkedMember.hero.level || item.level,
        build: effectiveBuild,
        vitals: linkedMember.hero.vitals,
        publicSummary: item.publicSummary,
        privateNotes: item.privateNotes,
        revision: item.revision,
        rosterItem: item,
      });
      continue;
    }

    entries.push({
      key: item.id,
      source: "roster",
      rosterId: item.id,
      heroId: item.linkedHeroId,
      ownerUserId: item.claimedByUserId,
      name: item.name,
      playerLabel: item.playerLabel,
      isConnected: false,
      raceId: item.build?.raceId ?? item.raceId,
      classId: item.classId,
      level: item.level,
      build: item.build,
      vitals: item.vitals,
      publicSummary: item.publicSummary,
      privateNotes: item.privateNotes,
      revision: item.revision,
      rosterItem: item,
    });
  }

  // 2. Heróis conectados criados diretamente sem pré-cadastro no elenco
  for (const member of joinedMembers) {
    if (!member.hero || matchedJoinedHeroIds.has(member.hero.id)) continue;
    const h = member.hero;
    entries.push({
      key: `joined-${member.userId}`,
      source: "joined",
      rosterId: null,
      heroId: h.id,
      ownerUserId: member.userId,
      heroRevision: h.revision,
      name: h.name,
      playerLabel: member.alias,
      isConnected: true,
      raceId: h.build?.raceId ?? "",
      classId: h.classId,
      level: h.level,
      build: h.build ?? null,
      vitals: h.vitals,
      publicSummary: h.build?.profile?.biography ?? h.build?.profile?.title ?? "",
      rosterItem: null,
    });
  }

  return entries;
}

export function describeRosterHero(entry: CampaignRosterEntry): RosterHeroPresentation {
  const build = entry.build;
  if (build) {
    let summary: ReturnType<typeof summarizeBuild> | null = null;
    try {
      summary = summarizeBuild(build);
    } catch {
      summary = null;
    }
    const rawClasses = normalizedClasses(build);
    const stack = resolveClassStack(build);
    const total = totalCharacterLevel(build);
    const full = formatClassSummaryPt(build);
    const isMulticlass = rawClasses.length > 1;
    const compact =
      stack.length <= 2
        ? full
        : `${stack
            .slice(0, 2)
            .map((e) => `${e.name} ${e.level}`)
            .join(" / ")} +${stack.length - 2}`;

    return {
      raceName: summary?.race.name ?? safeRaceName(build.raceId),
      compactClassLabel: compact,
      fullClassLabel: isMulticlass ? `${full} (Nível total ${total})` : full,
      totalLevel: total,
      isMulticlass,
      summary,
      maxHp: entry.vitals.maxHpSnapshot ?? summary?.hp ?? null,
      ac: summary?.ac ?? null,
      bab: summary?.bab ?? null,
    };
  }

  const clsName = safeClassName(entry.classId);
  const label = `${clsName} ${entry.level}`;
  return {
    raceName: entry.raceId ? safeRaceName(entry.raceId) : "",
    compactClassLabel: label,
    fullClassLabel: label,
    totalLevel: entry.level,
    isMulticlass: false,
    summary: null,
    maxHp: entry.vitals.maxHpSnapshot ?? null,
    ac: null,
    bab: null,
  };
}

interface BuildInventoryItem {
  slotLabel: string;
  name: string;
  quantity: number;
  itemId: string;
}

function extractBuildInventory(
  build: CharacterBuild | null,
  summary: ReturnType<typeof summarizeBuild> | null,
): {
  equipped: BuildInventoryItem[];
  gear: BuildInventoryItem[];
  bag: BuildInventoryItem[];
  goldCp: number | null;
} {
  if (!build) {
    return { equipped: [], gear: [], bag: [], goldCp: null };
  }

  const equipped: BuildInventoryItem[] = [];
  if (build.weaponId && build.weaponId !== "unarmed") {
    equipped.push({
      slotLabel: "Arma principal",
      name: summary?.weaponLabel ?? getCatalogItem(build.weaponId)?.name ?? build.weaponId,
      quantity: 1,
      itemId: build.weaponId,
    });
  }
  if (build.secondaryWeaponId) {
    equipped.push({
      slotLabel: "Arma secundária",
      name: getCatalogItem(build.secondaryWeaponId)?.name ?? build.secondaryWeaponId,
      quantity: 1,
      itemId: build.secondaryWeaponId,
    });
  }
  if (build.armorId && build.armorId !== "none") {
    equipped.push({
      slotLabel: "Armadura",
      name: summary?.armorLabel ?? getCatalogItem(build.armorId)?.name ?? build.armorId,
      quantity: 1,
      itemId: build.armorId,
    });
  }
  if (build.shieldId && build.shieldId !== "none") {
    equipped.push({
      slotLabel: "Escudo",
      name: summary?.shieldLabel ?? getCatalogItem(build.shieldId)?.name ?? build.shieldId,
      quantity: 1,
      itemId: build.shieldId,
    });
  }

  const gear: BuildInventoryItem[] = [];
  if (build.gear) {
    for (const [slot, itemId] of Object.entries(build.gear)) {
      if (!itemId) continue;
      gear.push({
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
  const bag: BuildInventoryItem[] = Array.from(bagCounts.entries()).map(
    ([itemId, quantity]) => ({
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

function groupFeats(ids: string[]): Array<{ id: string; count: number }> {
  const counts = new Map<string, number>();
  for (const id of ids) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([id, count]) => ({ id, count }));
}

interface RosterHeroDetailDrawerProps {
  campaignId: string;
  isGm: boolean;
  entry: CampaignRosterEntry | null;
  activeTab: RosterDrawerTab;
  startEditing?: boolean;
  busy?: boolean;
  alignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
  onTabChange: (tab: RosterDrawerTab) => void;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onArchiveRoster?: (item: GmRosterHero) => Promise<void> | void;
}

export function RosterHeroDetailDrawer({
  campaignId,
  isGm,
  entry,
  activeTab,
  startEditing = false,
  busy = false,
  alignmentExceptions = [],
  onTabChange,
  onClose,
  onRefresh,
  onArchiveRoster,
}: RosterHeroDetailDrawerProps) {
  const canEditRoster = Boolean(isGm && entry?.rosterItem);

  const [editing, setEditing] = useState(Boolean(startEditing && canEditRoster));
  const [editName, setEditName] = useState(entry?.name ?? "");
  const [editPlayerLabel, setEditPlayerLabel] = useState(entry?.playerLabel ?? "");
  const [editCurrentHp, setEditCurrentHp] = useState(
    String(entry?.vitals.currentHp ?? 0),
  );
  const [editPublicSummary, setEditPublicSummary] = useState(entry?.publicSummary ?? "");
  const [editPrivateNotes, setEditPrivateNotes] = useState(entry?.privateNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const syncKey = `${entry?.key ?? "none"}:${entry?.revision ?? 0}:${startEditing ? "1" : "0"}`;
  const [syncedKey, setSyncedKey] = useState(syncKey);
  if (syncKey !== syncedKey) {
    setSyncedKey(syncKey);
    setEditing(Boolean(startEditing && isGm && entry?.rosterItem));
    setEditName(entry?.name ?? "");
    setEditPlayerLabel(entry?.playerLabel ?? "");
    setEditCurrentHp(String(entry?.vitals.currentHp ?? 0));
    setEditPublicSummary(entry?.publicSummary ?? "");
    setEditPrivateNotes(entry?.privateNotes ?? "");
    setError(null);
    setFeedback(null);
  }

  useEffect(() => {
    if (!entry) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entry, onClose]);

  const info = useMemo(() => (entry ? describeRosterHero(entry) : null), [entry]);
  const inventory = useMemo(
    () => extractBuildInventory(entry?.build ?? null, info?.summary ?? null),
    [entry?.build, info?.summary],
  );

  if (!entry || !info) return null;

  const build = entry.build;
  const summary = info.summary;
  const classStack = build ? resolveClassStack(build) : [];
  const justiciarLvl =
    classStack.find((c) => c.classId === "justiciar")?.level ?? 0;
  const justiciarFeatures = justiciarUnlockedFeatures(justiciarLvl);
  const nonlethal = Math.max(0, entry.vitals.nonlethalDamage ?? 0);
  const deity = build?.deityId ? getDeity(build.deityId) : undefined;
  const deityLabel =
    build?.deityId === DEITY_CAUSE_ID
      ? "Causa / Ideal"
      : deity?.name ?? null;
  const focusWeaponName = build
    ? WEAPONS.find((w) => w.id === focusedWeaponId(build))?.name
    : undefined;
  const skillFocusName = build?.skillFocusId
    ? getSkillLabel(build.skillFocusId)
    : undefined;
  const spellFocusName = build?.spellFocusSchool
    ? spellSchoolsInGame().find((s) => s.id === build.spellFocusSchool)?.name
    : undefined;
  const divineMetamagicName = build?.divineMetamagicFeatId
    ? FEATS.find((f) => f.id === build.divineMetamagicFeatId)?.name
    : undefined;

  const hasAnyInventory =
    inventory.equipped.length > 0 ||
    inventory.gear.length > 0 ||
    inventory.bag.length > 0 ||
    (inventory.goldCp !== null && inventory.goldCp > 0);

  function beginEdit() {
    if (!canEditRoster || !entry) return;
    setEditName(entry.name);
    setEditPlayerLabel(entry.playerLabel);
    setEditCurrentHp(String(entry.vitals.currentHp));
    setEditPublicSummary(entry.publicSummary);
    setEditPrivateNotes(entry.privateNotes ?? "");
    setError(null);
    setFeedback(null);
    setEditing(true);
    onTabChange("story");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!entry?.rosterItem) return;
    const trimmedName = editName.trim();
    if (trimmedName.length < 2) {
      setError("Informe um nome com pelo menos 2 caracteres.");
      return;
    }
    const parsedHp = Number(editCurrentHp);
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/roster/${entry.rosterItem.id}`, {
        method: "PATCH",
        json: {
          name: trimmedName,
          playerLabel: editPlayerLabel.trim(),
          publicSummary: editPublicSummary.trim(),
          privateNotes: editPrivateNotes,
          ...(Number.isFinite(parsedHp) ? { currentHp: Math.round(parsedHp) } : {}),
          expectedRevision: entry.rosterItem.revision,
        },
      });
      setEditing(false);
      setFeedback("Personagem atualizado no elenco.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar personagem.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevokeAlignmentException(exceptionId: string) {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/alignment-exceptions`, {
        method: "DELETE",
        json: {
          exceptionId,
          reason: "Revogada pelo Mestre no painel da ficha da campanha.",
          idempotencyKey: newIdempotencyKey("align_rev"),
        },
      });
      setFeedback("Exceção individual de tendência revogada.");
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao revogar exceção individual de tendência.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${entry.name}`}
      className="fixed inset-0 z-40 flex justify-end bg-black/70 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full flex-col border-l border-[#3a2a1c] bg-[#18110d] shadow-2xl sm:max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho do Drawer */}
        <header className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] bg-[#211711] px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <CharacterAvatar
              name={entry.name}
              portrait={build?.portrait}
              characterId={entry.heroId ?? entry.rosterId ?? undefined}
              tokenId={build?.tokenId}
              size="md"
              framed={true}
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-base font-semibold text-[#f3e6d0] sm:text-lg">
                  {entry.name}
                </h3>
                {entry.isConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800/60 bg-emerald-950/45 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                    <span aria-hidden="true">●</span>
                    Conectado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-700/60 bg-amber-950/45 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    <span aria-hidden="true">◌</span>
                    {entry.playerLabel ? `Elenco · ${entry.playerLabel}` : "Pré-cadastrado"}
                  </span>
                )}
                {build?.alignment && (
                  <span className="rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                    {build.alignment}
                  </span>
                )}
                {isGm && entry.revision !== undefined && (
                  <span className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#8f7b65]">
                    rev {entry.revision}
                  </span>
                )}
              </div>

              <p className="text-xs text-[#d6c3a9]">
                {[info.raceName || null, info.fullClassLabel].filter(Boolean).join(" · ")}
              </p>

              <p className="text-[11px] text-[#8f7b65]">
                {[
                  entry.playerLabel ? `Jogador: ${entry.playerLabel}` : "Sem jogador atribuído",
                  deityLabel ? `Divindade: ${deityLabel}` : null,
                  build?.pointBuyBudget ? `Compra ${build.pointBuyBudget} pts` : null,
                  build?.goldCp !== undefined ? formatCp(build.goldCp) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canEditRoster && (
              <button
                type="button"
                onClick={() => (editing ? setEditing(false) : beginEdit())}
                className="rounded-lg border border-[#d4a054]/55 px-2.5 py-1 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
              >
                {editing ? "Cancelar" : "Editar"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel lateral"
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:border-[#d4a054] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              ✕
            </button>
          </div>
        </header>

        {/* Sub-abas do Drawer */}
        <div
          role="tablist"
          aria-label="Seções do personagem"
          className="flex items-center gap-1 border-b border-[#3a2a1c] bg-[#1c140f] px-4 sm:px-5"
        >
          {(
            [
              ["story", "História"],
              ["sheet", build ? "Ficha" : "Ficha (restrita)"],
              ["inventory", "Inventário"],
            ] as const
          ).map(([id, label]) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(id)}
                className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d4a054] ${
                  selected
                    ? "border-[#c45c26] text-[#f0c36a]"
                    : "border-transparent text-[#b9a48a] hover:border-[#3a2a1c] hover:text-[#f3e6d0]"
                }`}
              >
                <span>{label}</span>
                {id === "story" && isGm && entry.privateNotes?.trim() && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-purple-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-5">
          {error && (
            <div className="mb-4 rounded-xl border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}
          {feedback && (
            <div className="mb-4 rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              {feedback}
            </div>
          )}

          {isGm && alignmentExceptions.length > 0 && (
            <div
              data-testid="drawer-gm-alignment-exceptions"
              className="mb-4 space-y-2 rounded-xl border border-amber-600/60 bg-amber-950/30 p-3 text-xs text-amber-100"
            >
              <p className="font-semibold text-[#f0c36a]">
                Exceção individual de tendência do Mestre ({alignmentExceptions.length})
              </p>
              <ul className="space-y-1.5">
                {alignmentExceptions.map((ex) => (
                  <li
                    key={ex.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-700/40 bg-[#16100c] px-2.5 py-2 text-[11px]"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#f3e6d0]">
                        {ex.prestigeClassName} · {ex.allowedAlignment} (
                        {ALIGNMENT_LABEL[ex.allowedAlignment] ?? ex.allowedAlignment})
                        {ex.stale && (
                          <span className="ml-1.5 rounded bg-red-950/80 px-1.5 py-0.5 text-[10px] text-red-200">
                            Alteração detectada — exige nova aprovação
                          </span>
                        )}
                      </p>
                      <p className="text-[#c9b498]">Motivo: {ex.reason}</p>
                      <p className="text-[10px] text-[#8f7b65]">
                        Concedida em {new Date(ex.grantedAt).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving || busy}
                      onClick={() => void handleRevokeAlignmentException(ex.id)}
                      className="rounded border border-red-700/60 px-2.5 py-1 text-[11px] text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                    >
                      Revogar exceção
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ABA 1: HISTÓRIA, STATUS E NOTAS PRIVADAS */}
          {activeTab === "story" && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2.5 py-1 text-[#f0c36a]">
                  PV:{" "}
                  <strong>
                    {entry.vitals.currentHp}/{info.maxHp ?? "?"}
                  </strong>
                  {nonlethal > 0 ? ` · Contusão ${nonlethal}` : ""}
                </span>
                {info.ac !== null && (
                  <span className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2.5 py-1 text-[#d6c3a9]">
                    CA: <strong>{info.ac}</strong>
                  </span>
                )}
                {build?.alignment && (
                  <span className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2.5 py-1 text-[#d6c3a9]">
                    Tendência:{" "}
                    <strong>{ALIGNMENT_LABEL[build.alignment] ?? build.alignment}</strong>
                  </span>
                )}
                {entry.vitals.conditions && entry.vitals.conditions.length > 0 && (
                  <span className="rounded-full border border-amber-700/60 bg-amber-950/35 px-2.5 py-1 text-amber-200">
                    Condições: {entry.vitals.conditions.join(", ")}
                  </span>
                )}
              </div>

              {editing && canEditRoster && (
                <form
                  onSubmit={handleSaveEdit}
                  className="space-y-3 rounded-xl border border-[#c45c26]/55 bg-[#140f0c] p-4"
                >
                  <div>
                    <h4 className="text-sm font-semibold text-[#f0c36a]">
                      Editar registro do elenco
                    </h4>
                    <p className="text-[11px] text-[#8f7b65]">
                      Atualiza identificação, PV atual, resumo público e notas privadas preservando a ficha mecânica completa.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Nome do personagem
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
                      Jogador responsável
                      <input
                        maxLength={40}
                        value={editPlayerLabel}
                        onChange={(e) => setEditPlayerLabel(e.target.value)}
                        placeholder="Ex.: André Alvares"
                        className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      PV atual
                      <input
                        type="number"
                        min={-20}
                        max={2000}
                        value={editCurrentHp}
                        onChange={(e) => setEditCurrentHp(e.target.value)}
                        className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    Informação pública (visível para o grupo)
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={editPublicSummary}
                      onChange={(e) => setEditPublicSummary(e.target.value)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-purple-200">
                    Notas privadas do Mestre (Só Mestre)
                    <textarea
                      rows={5}
                      maxLength={4000}
                      value={editPrivateNotes}
                      onChange={(e) => setEditPrivateNotes(e.target.value)}
                      className="rounded-lg border border-purple-900/60 bg-[#1b140f] px-2.5 py-1.5 text-[#f3e6d0]"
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
                      className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                    >
                      {saving ? "Salvando..." : "Salvar alterações"}
                    </button>
                  </div>
                </form>
              )}

              {/* Bloco 1: Informação pública */}
              <section className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#201610] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#f0c36a]">
                    Informação pública
                  </h4>
                  <span className="text-[10px] uppercase tracking-wider text-[#8f7b65]">
                    Visível ao grupo
                  </span>
                </div>
                {entry.publicSummary.trim() ? (
                  <p className="whitespace-pre-wrap leading-relaxed text-[#e6d7c1]">
                    {entry.publicSummary}
                  </p>
                ) : (
                  <p className="italic text-[#8f7b65]">
                    Nenhum resumo público cadastrado para este personagem.
                  </p>
                )}
              </section>

              {/* Bloco 2: Notas privadas do Mestre (estritamente GM) */}
              {isGm && (
                <section className="space-y-2.5 rounded-xl border border-purple-900/55 bg-purple-950/20 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-purple-200">
                      Notas privadas do Mestre (Só Mestre)
                    </h4>
                    <span className="rounded-full bg-purple-950/80 px-2 py-0.5 text-[10px] font-medium text-purple-200">
                      Confidencial
                    </span>
                  </div>
                  {entry.privateNotes?.trim() ? (
                    <p className="whitespace-pre-wrap leading-relaxed text-purple-100">
                      {entry.privateNotes}
                    </p>
                  ) : (
                    <p className="italic text-purple-300/60">
                      Nenhuma nota privada registrada para este personagem.
                    </p>
                  )}
                </section>
              )}

              {isGm && entry.rosterItem && onArchiveRoster && (
                <div className="flex items-center justify-between gap-2 border-t border-[#2c2016] pt-3">
                  <p className="text-[11px] text-[#8f7b65]">
                    {entry.isConnected
                      ? "Personagem já vinculado a uma conta de jogador."
                      : "Aguardando o jogador aceitar o convite e assumir a ficha."}
                  </p>
                  <button
                    type="button"
                    disabled={busy || saving}
                    onClick={() => {
                      const item = entry.rosterItem;
                      if (!item) return;
                      void Promise.resolve(onArchiveRoster(item)).then(() => onClose());
                    }}
                    className="rounded-lg border border-red-900/60 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40 disabled:opacity-50"
                  >
                    Arquivar do elenco
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ABA 2: FICHA MECÂNICA D&D 3.5 */}
          {activeTab === "sheet" && (
            <div className="space-y-4 text-xs">
              {build && summary ? (
                <>
                  {/* Faixa de combate */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                    <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                      <p className="text-[10px] uppercase text-[#8f7b65]">PV</p>
                      <p className="text-base font-bold text-[#f3e6d0]">
                        {entry.vitals.currentHp}/{summary.hp}
                      </p>
                      {nonlethal > 0 && (
                        <p className="text-[10px] text-amber-300">Contusão {nonlethal}</p>
                      )}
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
                      <p className="text-[10px] uppercase text-[#8f7b65]">
                        Testes de Resistência
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[#f3e6d0]">
                        Fort {signed(summary.saves.fort)} · Ref {signed(summary.saves.ref)} · Von{" "}
                        {signed(summary.saves.will)}
                      </p>
                    </div>
                  </div>

                  {/* Atributos */}
                  <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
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

                  {/* Classes e Progressão */}
                  <section className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold text-[#f0c36a]">
                        Classes & Progressão
                      </h4>
                      <span className="text-[11px] text-[#8f7b65]">
                        {info.raceName} · Nível total {info.totalLevel}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {classStack.map((cls) => (
                        <span
                          key={cls.classId}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#2f2218] bg-[#1b130f] px-2.5 py-1 text-[#f3e6d0]"
                        >
                          <span className="font-medium">
                            {cls.name} {cls.level}
                          </span>
                          {cls.isPrestige && (
                            <span className="rounded-full border border-[#a67c37] bg-[#362414] px-1.5 py-0 text-[10px] text-[#f5cf82]">
                              Prestígio
                            </span>
                          )}
                        </span>
                      ))}
                    </div>

                    {justiciarFeatures.length > 0 && (
                      <div className="mt-2 space-y-1.5 border-t border-[#2a1f16] pt-2.5">
                        <p className="text-[11px] font-semibold text-[#d4a054]">
                          Capacidades do Justiciar (nv {justiciarLvl})
                        </p>
                        <p className="text-[11px] text-[#b9a48a]">
                          Com <strong>Sob Custódia</strong>, a arma principal ({summary.weaponLabel}) alterna entre ataque letal e não letal sem penalidade de −4.
                        </p>
                        <ul className="grid gap-1.5">
                          {justiciarFeatures.map((feat) => (
                            <li
                              key={feat.id}
                              className="flex items-start justify-between gap-2 rounded-lg border border-[#2a1f16] bg-[#18110c] px-2.5 py-1.5 text-[11px]"
                            >
                              <div>
                                <span className="font-medium text-[#f0e2c0]">
                                  Nv {feat.level} · {feat.name}
                                </span>
                                <p className="text-[10px] text-[#b9a48a]">{feat.summaryPt}</p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${
                                  feat.status === "executable"
                                    ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                                    : feat.status === "sheet-only"
                                      ? "border-sky-700/60 bg-sky-950/40 text-sky-200"
                                      : "border-amber-700/60 bg-amber-950/40 text-amber-200"
                                }`}
                              >
                                {feat.status === "executable"
                                  ? "Executável"
                                  : feat.status === "sheet-only"
                                    ? "Ficha"
                                    : "Manual"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>

                  {/* Talentos e Perícias */}
                  <div className="grid gap-3 md:grid-cols-2">
                    <section className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
                      <h4 className="font-semibold text-[#f0c36a]">
                        Talentos ({build.feats.length})
                      </h4>
                      {build.feats.length === 0 ? (
                        <p className="text-[#8f7b65]">Nenhum talento registrado.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {groupFeats(build.feats).map(({ id, count }) => {
                            const feat = FEATS.find((f) => f.id === id);
                            let context = "";
                            if (WEAPON_CONTEXT_FEATS.has(id) && focusWeaponName) {
                              context = ` (${focusWeaponName})`;
                            } else if (id === "skill-focus" && skillFocusName) {
                              context = ` (${skillFocusName})`;
                            } else if (id === "spell-focus" && spellFocusName) {
                              context = ` (${spellFocusName})`;
                            } else if (id === "divine-metamagic" && divineMetamagicName) {
                              context = ` (${divineMetamagicName})`;
                            }
                            return (
                              <li
                                key={id}
                                className="rounded-lg border border-[#2a1f16] bg-[#1a120e] px-2.5 py-1.5 text-[#e6d5bd]"
                              >
                                <span className="font-medium text-[#f3e6d0]">
                                  {feat?.name ?? id}
                                  {count > 1 ? ` ×${count}` : ""}
                                  {context}
                                </span>
                                {feat?.summary && (
                                  <p className="mt-0.5 text-[10px] text-[#9b866e]">
                                    {feat.summary}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>

                    <section className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
                      <h4 className="font-semibold text-[#f0c36a]">Perícias treinadas</h4>
                      {(() => {
                        const trained = summary.skills
                          .filter((sk) => sk.ranks > 0)
                          .sort((a, b) => b.total - a.total);
                        if (trained.length === 0) {
                          return <p className="text-[#8f7b65]">Nenhuma graduação registrada.</p>;
                        }
                        return (
                          <ul className="divide-y divide-[#2a1e15] rounded-lg border border-[#2f2218] bg-[#1a120e]">
                            {trained.map((sk) => (
                              <li
                                key={sk.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                              >
                                <span className="text-[#e6d5bd]">
                                  {sk.name}{" "}
                                  <span className="text-[10px] text-[#8f7b65]">
                                    ({sk.ranks} grad.)
                                  </span>
                                </span>
                                <span className="font-semibold tabular-nums text-[#f0c36a]">
                                  {signed(sk.total)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        );
                      })()}
                    </section>
                  </div>

                  {/* Magias & Grimório */}
                  {(build.spells.length > 0 ||
                    build.grimoire ||
                    (build.domains && build.domains.length > 0)) && (
                    <section className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
                      <h4 className="font-semibold text-[#f0c36a]">Magias & Grimório</h4>
                      {build.domains && build.domains.length > 0 && (
                        <p className="text-[#cbb89e]">
                          <strong>Domínios:</strong>{" "}
                          {build.domains
                            .map((d) => getClericDomain(d)?.name ?? SPELL_LIST_PT[d] ?? d)
                            .join(", ")}
                        </p>
                      )}
                      {build.spells.length > 0 && (
                        <p className="text-[#d6c3a9]">
                          <strong>Combate (motor):</strong>{" "}
                          {Array.from(new Set(build.spells))
                            .map((id) => SPELLS.find((sp) => sp.id === id)?.name ?? id)
                            .join(", ")}
                        </p>
                      )}
                      {build.grimoire?.spellSnapshots && (
                        <p className="text-[#b9a48a]">
                          <strong>Grimório (0º–9º):</strong>{" "}
                          {Object.values(build.grimoire.spellSnapshots)
                            .slice(0, 18)
                            .map((s) => `${s.namePt} (${s.circle}º)`)
                            .join(", ")}
                        </p>
                      )}
                    </section>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#1e1510] p-5 text-center text-[#b9a48a]">
                  Ficha mecânica completa visível apenas para o Mestre e o jogador responsável.
                </div>
              )}
            </div>
          )}

          {/* ABA 3: INVENTÁRIO */}
          {activeTab === "inventory" && (
            <div className="space-y-4 text-xs">
              <section className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-[#f0c36a]">
                      Equipamento e itens da ficha
                    </h4>
                    <p className="text-[11px] text-[#8f7b65]">
                      Armas, defesas, itens mágicos e mochila sincronizados com a ficha D&D 3.5.
                    </p>
                  </div>
                  {build && (
                    <button
                      type="button"
                      onClick={() => onTabChange("sheet")}
                      className="rounded-lg border border-[#d4a054]/50 px-2.5 py-1 text-[11px] text-[#f0c36a] hover:bg-[#d4a054]/10"
                    >
                      Ver ficha completa
                    </button>
                  )}
                </div>

                {!build ? (
                  <div className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#1b130f] p-4 text-center text-[#8f7b65]">
                    Inventário detalhado visível apenas para o Mestre e o jogador responsável.
                  </div>
                ) : !hasAnyInventory ? (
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
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
