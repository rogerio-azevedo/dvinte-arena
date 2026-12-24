"use client";

import { useMemo, useState } from "react";
import { ARMORS, CLASSES, RACES, SHIELDS, WEAPONS } from "@/lib/data/srd";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import type { TacticalProfile } from "@/lib/rules/types";
import { CreatureSheetView } from "./CreatureSheetView";
import { gmFetch } from "./client-api";

interface CreatureBuilderProps {
  campaignId: string;
  creatures: GmCreatureSpec[];
  initialCreatureId?: string;
  onChanged: () => Promise<void>;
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

  const [selectedCreatureId, setSelectedCreatureId] = useState<string | null>(
    () => initialCreatureId ?? null,
  );
  const [startEditingSelected, setStartEditingSelected] = useState(false);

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

  function openSheet(cr: GmCreatureSpec, startEditing = false) {
    setSelectedCreatureId(cr.id);
    setStartEditingSelected(startEditing);
    setError(null);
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
          <CreatureSheetView
            campaignId={campaignId}
            creature={selectedCreature}
            startEditing={startEditingSelected}
            onChanged={onChanged}
            onClose={() => {
              setSelectedCreatureId(null);
              setStartEditingSelected(false);
            }}
          />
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
