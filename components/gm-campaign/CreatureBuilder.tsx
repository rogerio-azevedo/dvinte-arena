"use client";

import { useMemo, useState } from "react";
import {
  ARMORS,
  CLASSES,
  RACES,
  SHIELDS,
  WEAPONS,
  getCatalogItem,
  getClericDomain,
  getFeat,
  listCatalogItems,
} from "@/lib/data/srd";
import { SPELL_LIST_PT } from "@/lib/data/compendium/glossary";
import { summarizeBuild } from "@/lib/game/build-character";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { formatCp } from "@/lib/game/shop";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
import { abilityModifier } from "@/lib/rules/character";
import { SPELLS } from "@/lib/rules/spells/catalog";
import type { Alignment, CharacterBuild, TacticalProfile } from "@/lib/rules/types";
import { gmFetch } from "./client-api";

interface CreatureBuilderProps {
  campaignId: string;
  creatures: GmCreatureSpec[];
  initialCreatureId?: string;
  onChanged: () => Promise<void>;
}

const ALIGNMENTS: Alignment[] = ["LB", "NB", "CB", "LN", "N", "CN", "LM", "NM", "CM"];

function signed(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

const SUPPORT_BADGE: Record<string, string> = {
  executable: "border-emerald-700/60 bg-emerald-950/50 text-emerald-300",
  partial: "border-amber-700/60 bg-amber-950/50 text-amber-200",
  pending: "border-stone-600/60 bg-stone-900/60 text-stone-300",
};

export function CreatureBuilder({
  campaignId,
  creatures,
  initialCreatureId,
  onChanged,
}: CreatureBuilderProps) {
  const catalog = useMemo(() => listMonsterCatalog(), []);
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

  const [selectedCreatureId, setSelectedCreatureId] = useState<string | null>(
    () => initialCreatureId ?? null,
  );
  const [editingCreatureId, setEditingCreatureId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editTeam, setEditTeam] = useState<"monsters" | "party">("monsters");
  const [editAlignment, setEditAlignment] = useState<Alignment>("N");
  const [editWeaponId, setEditWeaponId] = useState("");
  const [editSecondaryWeaponId, setEditSecondaryWeaponId] = useState("");
  const [editArmorId, setEditArmorId] = useState("");
  const [editShieldId, setEditShieldId] = useState("");
  const [editTokenId, setEditTokenId] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editFeedback, setEditFeedback] = useState<string | null>(null);

  const [kind, setKind] = useState<"npc-class" | "monster-override">("npc-class");
  const [name, setName] = useState("");
  const [teamDefault, setTeamDefault] = useState<"monsters" | "party">("monsters");
  const [privateNotes, setPrivateNotes] = useState("");

  // Vilão com ficha de classe
  const [classId, setClassId] = useState("fighter");
  const [raceId, setRaceId] = useState("human");
  const [level, setLevel] = useState(5);
  const [weaponId, setWeaponId] = useState("");
  const [armorId, setArmorId] = useState("");
  const [shieldId, setShieldId] = useState("");

  // Monstro customizado / reskin SRD
  const [monsterSearch, setMonsterSearch] = useState("");
  const [baseTemplateId, setBaseTemplateId] = useState("hobgoblin-1st-level-warrior");
  const [overrideHp, setOverrideHp] = useState("");
  const [overrideCr, setOverrideCr] = useState("");
  const [overrideNaturalArmor, setOverrideNaturalArmor] = useState("");
  const [atkDelta, setAtkDelta] = useState(0);
  const [dmgDelta, setDmgDelta] = useState(0);
  const [tacticalProfile, setTacticalProfile] = useState<TacticalProfile | "">("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredCatalog = useMemo(() => {
    const q = monsterSearch.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q) ||
            m.typeLabel.toLowerCase().includes(q),
        )
      : catalog;
    return list.slice(0, 60);
  }, [catalog, monsterSearch]);

  const selectedBase = useMemo(
    () => catalog.find((m) => m.id === baseTemplateId) ?? catalog[0],
    [catalog, baseTemplateId],
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const payload =
        kind === "npc-class"
          ? {
              name: name.trim(),
              kind: "npc-class" as const,
              teamDefault,
              privateNotes: privateNotes.trim() || undefined,
              classSpec: {
                classId,
                raceId,
                level,
                ...(weaponId ? { weaponId } : {}),
                ...(armorId ? { armorId } : {}),
                ...(shieldId ? { shieldId } : {}),
              },
            }
          : {
              name: name.trim(),
              kind: "monster-override" as const,
              teamDefault,
              privateNotes: privateNotes.trim() || undefined,
              monsterOverride: {
                baseTemplateId,
                ...(overrideHp ? { hp: Number(overrideHp) } : {}),
                ...(overrideCr ? { cr: Number(overrideCr) } : {}),
                ...(overrideNaturalArmor ? { naturalArmor: Number(overrideNaturalArmor) } : {}),
                ...(atkDelta !== 0 ? { attackBonusDelta: atkDelta } : {}),
                ...(dmgDelta !== 0 ? { damageBonusDelta: dmgDelta } : {}),
                ...(tacticalProfile ? { tacticalProfile } : {}),
              },
            };

      await gmFetch(`/api/mesa/${campaignId}/creatures`, {
        method: "POST",
        json: payload,
      });
      setName("");
      setPrivateNotes("");
      setOverrideHp("");
      setOverrideCr("");
      setOverrideNaturalArmor("");
      setAtkDelta(0);
      setDmgDelta(0);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar criatura.");
    } finally {
      setSaving(false);
    }
  }

  const selectedCreature = useMemo(
    () =>
      selectedCreatureId
        ? creatures.find((c) => c.id === selectedCreatureId) ?? null
        : null,
    [creatures, selectedCreatureId],
  );

  const selectedSummary = useMemo(() => {
    if (!selectedCreature?.build) return null;
    try {
      return summarizeBuild(selectedCreature.build);
    } catch {
      return null;
    }
  }, [selectedCreature]);

  function openSheet(cr: GmCreatureSpec, startEditing = false) {
    setSelectedCreatureId(cr.id);
    setEditFeedback(null);
    setError(null);
    if (startEditing && cr.build) {
      setEditingCreatureId(cr.id);
      setEditName(cr.name);
      setEditTeam(cr.teamDefault);
      setEditAlignment(cr.build.alignment);
      setEditWeaponId(cr.build.weaponId);
      setEditSecondaryWeaponId(cr.build.secondaryWeaponId ?? "");
      setEditArmorId(cr.build.armorId ?? "");
      setEditShieldId(cr.build.shieldId ?? "");
      setEditTokenId(cr.build.tokenId ?? "");
      setEditNotes(cr.privateNotes ?? "");
    } else {
      setEditingCreatureId(null);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCreature?.build) return;
    setSaving(true);
    setError(null);
    setEditFeedback(null);
    try {
      const nextBuild: CharacterBuild = {
        ...structuredClone(selectedCreature.build),
        name: editName.trim() || selectedCreature.name,
        alignment: editAlignment,
        weaponId: editWeaponId || selectedCreature.build.weaponId,
        secondaryWeaponId: editSecondaryWeaponId || null,
        armorId: editArmorId || null,
        shieldId: editShieldId || null,
        ...(editTokenId ? { tokenId: editTokenId } : {}),
        ownerId: undefined,
      };
      await gmFetch(`/api/mesa/${campaignId}/creatures/${selectedCreature.id}`, {
        method: "PATCH",
        json: {
          name: editName.trim() || selectedCreature.name,
          teamDefault: editTeam,
          build: nextBuild,
          privateNotes: editNotes.trim(),
          ...(selectedCreature.revision !== undefined
            ? { expectedRevision: selectedCreature.revision }
            : {}),
        },
      });
      setEditingCreatureId(null);
      setEditFeedback("Ficha combatente atualizada.");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar alterações da ficha.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(creatureId: string) {
    try {
      await gmFetch(`/api/mesa/${campaignId}/creatures/${creatureId}`, {
        method: "DELETE",
      });
      if (selectedCreatureId === creatureId) setSelectedCreatureId(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao remover criatura.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Ficha completa & Editor de criatura selecionada (incluindo deep link ?section=creatures&creatureId=...) */}
      {selectedCreature && (
        <section className="space-y-4 rounded-2xl border border-[#d4a054]/50 bg-[#1c140f] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold text-[#f3e6d0]">
                  {selectedCreature.name}
                </h3>
                {selectedCreature.build && (
                  <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#f0c36a]">
                    {selectedSummary?.race.name ?? selectedCreature.build.raceId} ·{" "}
                    {formatClassSummaryPt(selectedCreature.build)} ·{" "}
                    {selectedCreature.build.alignment}
                  </span>
                )}
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    selectedCreature.teamDefault === "party"
                      ? "bg-emerald-950/60 text-emerald-300"
                      : "bg-red-950/60 text-red-300"
                  }`}
                >
                  {selectedCreature.teamDefault === "party" ? "Aliado (padrão)" : "Inimigo (padrão)"}
                </span>
                <span className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                  rev {selectedCreature.revision ?? 1}
                </span>
              </div>
              {selectedCreature.build?.tokenId && (
                <p className="text-[11px] text-[#8f7b65]">
                  Token 3D: <code className="text-[#cbb89e]">{selectedCreature.build.tokenId}</code>
                  {selectedCreature.build.pointBuyBudget
                    ? ` · Compra ${selectedCreature.build.pointBuyBudget} pts`
                    : ""}
                  {selectedCreature.build.goldCp !== undefined
                    ? ` · Troco ${formatCp(selectedCreature.build.goldCp)}`
                    : ""}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              {selectedCreature.build && (
                <button
                  type="button"
                  onClick={() =>
                    editingCreatureId === selectedCreature.id
                      ? setEditingCreatureId(null)
                      : openSheet(selectedCreature, true)
                  }
                  className="rounded-lg border border-[#d4a054]/60 px-3 py-1 text-[#f0c36a] hover:bg-[#d4a054]/10"
                >
                  {editingCreatureId === selectedCreature.id ? "Cancelar edição" : "Editar ficha"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedCreatureId(null);
                  setEditingCreatureId(null);
                }}
                className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[#b9a48a] hover:text-white"
              >
                Fechar
              </button>
            </div>
          </div>

          {editFeedback && (
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              {editFeedback}
            </div>
          )}

          {selectedCreature.build && selectedSummary && (
            <div className="space-y-4">
              {/* Bloco tático */}
              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-6">
                <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                  <p className="text-[10px] uppercase text-[#8f7b65]">PV</p>
                  <p className="text-base font-bold text-[#f3e6d0]">{selectedSummary.hp}</p>
                </div>
                <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                  <p className="text-[10px] uppercase text-[#8f7b65]">CA</p>
                  <p className="text-base font-bold text-[#f3e6d0]">{selectedSummary.ac}</p>
                  <p className="text-[10px] text-[#8f7b65]">
                    Toq {selectedSummary.touchAc} / Sur {selectedSummary.flatFootedAc}
                  </p>
                </div>
                <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                  <p className="text-[10px] uppercase text-[#8f7b65]">BBA / Atq</p>
                  <p className="text-base font-bold text-[#f3e6d0]">
                    {signed(selectedSummary.bab)} / {signed(selectedSummary.attack)}
                  </p>
                  <p className="text-[10px] text-[#8f7b65]">
                    {selectedSummary.weapon.damageMedium}
                    {signed(selectedSummary.damage)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                  <p className="text-[10px] uppercase text-[#8f7b65]">Inic / Desl</p>
                  <p className="text-base font-bold text-[#f3e6d0]">
                    {signed(selectedSummary.initiative)}
                  </p>
                  <p className="text-[10px] text-[#8f7b65]">{selectedSummary.speed} pés</p>
                </div>
                <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 sm:col-span-2">
                  <p className="text-[10px] uppercase text-[#8f7b65]">Testes de Resistência</p>
                  <p className="mt-1 text-sm font-semibold text-[#f3e6d0]">
                    Fort {signed(selectedSummary.saves.fort)} · Ref{" "}
                    {signed(selectedSummary.saves.ref)} · Von {signed(selectedSummary.saves.will)}
                  </p>
                </div>
              </div>

              {/* Atributos finais */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
                {(
                  [
                    ["FOR", selectedSummary.scores.str],
                    ["DES", selectedSummary.scores.dex],
                    ["CON", selectedSummary.scores.con],
                    ["INT", selectedSummary.scores.int],
                    ["SAB", selectedSummary.scores.wis],
                    ["CAR", selectedSummary.scores.cha],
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

              {/* Equipamento, Talentos, Perícias e Grimório */}
              <div className="grid gap-3 text-xs md:grid-cols-2">
                <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
                  <p className="font-semibold text-[#f0c36a]">Equipamento & Itens Mágicos</p>
                  <p className="text-[#d6c3a9]">
                    <strong>Arma:</strong> {selectedSummary.weaponLabel}
                    {selectedCreature.build.secondaryWeaponId
                      ? ` · Secundária: ${
                          getCatalogItem(selectedCreature.build.secondaryWeaponId)?.name ??
                          selectedCreature.build.secondaryWeaponId
                        }`
                      : ""}
                  </p>
                  <p className="text-[#d6c3a9]">
                    <strong>Defesas:</strong> {selectedSummary.armorLabel}
                    {selectedSummary.shield.id !== "none"
                      ? ` + ${selectedSummary.shieldLabel}`
                      : ""}
                  </p>
                  {selectedCreature.build.gear &&
                    Object.keys(selectedCreature.build.gear).length > 0 && (
                      <p className="text-[#cbb89e]">
                        <strong>Gear mágico:</strong>{" "}
                        {Object.entries(selectedCreature.build.gear)
                          .map(([slot, id]) => `${slot}: ${getCatalogItem(id)?.name ?? id}`)
                          .join(" · ")}
                      </p>
                    )}
                  {selectedCreature.build.bag && selectedCreature.build.bag.length > 0 && (
                    <p className="text-[#b9a48a]">
                      <strong>Mochila:</strong>{" "}
                      {selectedCreature.build.bag
                        .map((id) => getCatalogItem(id)?.name ?? id)
                        .join(", ")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
                  <p className="font-semibold text-[#f0c36a]">
                    Talentos ({selectedCreature.build.feats.length}) & Perícias treinadas
                  </p>
                  <p className="text-[#d6c3a9]">
                    {selectedCreature.build.feats.map((id) => getFeat(id).name).join(", ") || "—"}
                  </p>
                  <p className="text-[#b9a48a]">
                    <strong>Perícias:</strong>{" "}
                    {selectedSummary.skills
                      .filter((sk) => sk.ranks > 0)
                      .sort((a, b) => b.total - a.total)
                      .slice(0, 10)
                      .map((sk) => `${sk.name} ${signed(sk.total)} (${sk.ranks})`)
                      .join(" · ") || "—"}
                  </p>
                </div>
              </div>

              {(selectedCreature.build.spells.length > 0 ||
                selectedCreature.build.grimoire ||
                selectedCreature.build.domains?.length) && (
                <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
                  <p className="font-semibold text-[#f0c36a]">Magias & Grimório</p>
                  {selectedCreature.build.domains && selectedCreature.build.domains.length > 0 && (
                    <p className="text-[#cbb89e]">
                      <strong>Domínios:</strong>{" "}
                      {selectedCreature.build.domains
                        .map((d) => getClericDomain(d)?.name ?? SPELL_LIST_PT[d] ?? d)
                        .join(", ")}
                    </p>
                  )}
                  {selectedCreature.build.spells.length > 0 && (
                    <p className="text-[#d6c3a9]">
                      <strong>Combate (motor):</strong>{" "}
                      {Array.from(new Set(selectedCreature.build.spells))
                        .map((id) => SPELLS.find((sp) => sp.id === id)?.name ?? id)
                        .join(", ")}
                    </p>
                  )}
                  {selectedCreature.build.grimoire?.spellSnapshots && (
                    <p className="text-[#b9a48a]">
                      <strong>Grimório (0º–9º):</strong>{" "}
                      {Object.values(selectedCreature.build.grimoire.spellSnapshots)
                        .slice(0, 18)
                        .map((s) => `${s.namePt} (${s.circle}º)`)
                        .join(", ")}
                    </p>
                  )}
                </div>
              )}

              {/* Formulário de edição direta pelo Mestre */}
              {editingCreatureId === selectedCreature.id && (
                <form
                  onSubmit={handleSaveEdit}
                  className="space-y-3 rounded-xl border border-[#c45c26]/50 bg-[#140f0c] p-4 text-xs"
                >
                  <p className="font-semibold text-[#f0c36a]">
                    Editar ficha combatente (rev {selectedCreature.revision ?? 1})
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
                      onClick={() => setEditingCreatureId(null)}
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
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[#f0c36a]">
            Novo Vilão ou Monstro da Campanha
          </h3>
          <div className="inline-flex rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setKind("npc-class")}
              className={`rounded-md px-2.5 py-1 font-medium ${
                kind === "npc-class" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
              }`}
            >
              Vilão c/ Classe
            </button>
            <button
              type="button"
              onClick={() => setKind("monster-override")}
              className={`rounded-md px-2.5 py-1 font-medium ${
                kind === "monster-override" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
              }`}
            >
              Monstro SRD Custom
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs text-[#b9a48a] sm:col-span-2">
            Nome exibido na mesa *
            <input
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                kind === "npc-class" ? "Ex.: Capitão Vane, o Traidor" : "Ex.: Guarda de Elite de Pedra Alta"
              }
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
            Lado padrão
            <select
              value={teamDefault}
              onChange={(e) => setTeamDefault(e.target.value as "monsters" | "party")}
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
            >
              <option value="monsters">Adversário</option>
              <option value="party">Aliado (NPC)</option>
            </select>
          </label>
        </div>

        {kind === "npc-class" ? (
          <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3.5">
            <p className="text-xs text-[#d4a054]">
              Gera ficha 3.5 real com atributos, talentos, resistências e equipamento de classe:
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Classe
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                >
                  {CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Raça
                <select
                  value={raceId}
                  onChange={(e) => setRaceId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                >
                  {RACES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Nível / ND (1–20)
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={level}
                  onChange={(e) => setLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Arma (opcional)
                <select
                  value={weaponId}
                  onChange={(e) => setWeaponId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  <option value="">Padrão da classe</option>
                  {WEAPONS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Armadura (opcional)
                <select
                  value={armorId}
                  onChange={(e) => setArmorId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  <option value="">Padrão da classe</option>
                  {ARMORS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Escudo (opcional)
                <select
                  value={shieldId}
                  onChange={(e) => setShieldId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  <option value="">Padrão da classe</option>
                  {SHIELDS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3.5">
            <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
              Buscar criatura base no SRD (681 monstros)
              <input
                value={monsterSearch}
                onChange={(e) => setMonsterSearch(e.target.value)}
                placeholder="Ex.: ogro, lobo, dragão, carniçal, hobgoblin..."
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
              Monstro base
              <select
                value={baseTemplateId}
                onChange={(e) => setBaseTemplateId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              >
                {filteredCatalog.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · ND {m.cr} · PV {m.hp} · CA {m.ac} ({m.supportStatus})
                  </option>
                ))}
              </select>
            </label>

            {selectedBase && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`rounded-full border px-2 py-0.5 ${SUPPORT_BADGE[selectedBase.supportStatus] ?? ""}`}
                >
                  Motor: {selectedBase.supportLabel}
                </span>
                <span className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[#b9a48a]">
                  Token 3D: {selectedBase.token === "unique" ? "Exclusivo" : "Genérico"}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                PV (base: {selectedBase?.hp ?? "-"})
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={overrideHp}
                  onChange={(e) => setOverrideHp(e.target.value)}
                  placeholder="Manter"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                ND (base: {selectedBase?.cr ?? "-"})
                <input
                  type="number"
                  step="0.25"
                  min={0.125}
                  max={30}
                  value={overrideCr}
                  onChange={(e) => setOverrideCr(e.target.value)}
                  placeholder="Manter"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Armadura Natural
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={overrideNaturalArmor}
                  onChange={(e) => setOverrideNaturalArmor(e.target.value)}
                  placeholder="Manter"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Ajuste Ataque (+/-)
                <input
                  type="number"
                  min={-15}
                  max={20}
                  value={atkDelta}
                  onChange={(e) => setAtkDelta(Number(e.target.value) || 0)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Ajuste Dano (+/-)
                <input
                  type="number"
                  min={-15}
                  max={30}
                  value={dmgDelta}
                  onChange={(e) => setDmgDelta(Number(e.target.value) || 0)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Perfil IA
                <select
                  value={tacticalProfile}
                  onChange={(e) => setTacticalProfile(e.target.value as TacticalProfile | "")}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  <option value="">Padrão</option>
                  <option value="soldier">Soldado</option>
                  <option value="brute">Brutamontes</option>
                  <option value="pack">Matilha (flanco)</option>
                  <option value="skirmisher">Escaramuçador</option>
                  <option value="controller">Controlador</option>
                  <option value="caster">Conjurador</option>
                  <option value="mindless">Sem mente</option>
                </select>
              </label>
            </div>
          </div>
        )}

        <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
          Notas privadas do mestre (personalidade, tática, segredos)
          <textarea
            rows={2}
            value={privateNotes}
            onChange={(e) => setPrivateNotes(e.target.value)}
            placeholder="Só visível para o mestre..."
            className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl bg-[#c45c26] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#d9692f] disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Salvar na biblioteca da campanha"}
        </button>
      </form>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-[#d4a054]">
          Biblioteca da Campanha ({creatures.length})
        </h3>
        {creatures.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1a120e] p-6 text-sm text-[#8f7b65]">
            Crie seus vilões com ficha de classe ou monstros customizados à esquerda para usá-los nos encontros.
          </div>
        ) : (
          <div className="space-y-2.5">
            {creatures.map((cr) => (
              <div
                key={cr.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#f3e6d0]">{cr.name}</span>
                    <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                      {cr.kind === "npc-class"
                        ? `Classe · ${cr.build?.classId ?? ""} Nv ${cr.build?.level ?? 1}`
                        : `Custom SRD · ${cr.monsterOverride?.baseTemplateId ?? ""}`}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] ${
                        cr.teamDefault === "party"
                          ? "bg-emerald-950/60 text-emerald-300"
                          : "bg-red-950/60 text-red-300"
                      }`}
                    >
                      {cr.teamDefault === "party" ? "Aliado" : "Inimigo"}
                    </span>
                  </div>
                  {cr.monsterOverride && (
                    <p className="text-[11px] text-[#b9a48a]">
                      {cr.monsterOverride.hp ? `PV ${cr.monsterOverride.hp} · ` : ""}
                      {cr.monsterOverride.cr ? `ND ${cr.monsterOverride.cr} · ` : ""}
                      {cr.monsterOverride.attackBonusDelta
                        ? `Atq ${cr.monsterOverride.attackBonusDelta > 0 ? "+" : ""}${cr.monsterOverride.attackBonusDelta} · `
                        : ""}
                      {cr.monsterOverride.tacticalProfile ? `IA ${cr.monsterOverride.tacticalProfile}` : ""}
                    </p>
                  )}
                  {cr.privateNotes && (
                    <p className="text-[11px] italic text-[#8f7b65]">{cr.privateNotes}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  {cr.kind === "npc-class" && cr.build && (
                    <button
                      type="button"
                      onClick={() => openSheet(cr, false)}
                      className="rounded-lg border border-[#d4a054]/60 px-2.5 py-1 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
                    >
                      Ver / Editar ficha
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(cr.id)}
                    className="rounded-lg border border-red-900/50 px-2.5 py-1 text-xs text-red-300 hover:bg-red-950/50"
                  >
                    Remover
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
