"use client";

import { useMemo, useState } from "react";
import { ARMORS, CLASSES, RACES, SHIELDS, WEAPONS, getClass } from "@/lib/data/srd";
import { EXPLICIT_WEAPONS, explicitWeaponsForClass } from "@/lib/data/srd/equipment";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import type { TacticalProfile } from "@/lib/rules/types";
import { gmFetch } from "./client-api";

const SUPPORT_BADGE: Record<string, string> = {
  executable: "border-emerald-700/60 bg-emerald-950/50 text-emerald-300",
  partial: "border-amber-700/60 bg-amber-950/50 text-amber-200",
  pending: "border-stone-600/60 bg-stone-900/60 text-stone-300",
};

interface CreatureCreateFormProps {
  campaignId: string;
  defaultKind?: "npc-class" | "monster-override";
  defaultName?: string;
  defaultTeam?: "monsters" | "party";
  title?: string;
  submitLabel?: string;
  onCreated: (created: GmCreatureSpec) => Promise<void> | void;
  onCancel?: () => void;
}

export function CreatureCreateForm({
  campaignId,
  defaultKind = "monster-override",
  defaultName = "",
  defaultTeam = "monsters",
  title = "Nova Ficha de Combate",
  submitLabel = "Salvar ficha combatente",
  onCreated,
  onCancel,
}: CreatureCreateFormProps) {
  const catalog = useMemo(() => listMonsterCatalog(), []);

  const [kind, setKind] = useState<"npc-class" | "monster-override">(defaultKind);
  const [name, setName] = useState(defaultName);
  const [teamDefault, setTeamDefault] = useState<"monsters" | "party">(defaultTeam);
  const [privateNotes, setPrivateNotes] = useState("");

  // Vilão / NPC com ficha de classe 3.5
  const [classId, setClassId] = useState("fighter");
  const [raceId, setRaceId] = useState("human");
  const [level, setLevel] = useState(5);
  const [weaponId, setWeaponId] = useState("");
  const weaponOptions = [...WEAPONS,...explicitWeaponsForClass(getClass(classId))];
  const [armorId, setArmorId] = useState("");
  const [shieldId, setShieldId] = useState("");

  // Monstro SRD customizado / tropa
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

  async function handleSubmit(e: React.FormEvent) {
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
                ...(overrideNaturalArmor
                  ? { naturalArmor: Number(overrideNaturalArmor) }
                  : {}),
                ...(atkDelta !== 0 ? { attackBonusDelta: atkDelta } : {}),
                ...(dmgDelta !== 0 ? { damageBonusDelta: dmgDelta } : {}),
                ...(tacticalProfile ? { tacticalProfile } : {}),
              },
            };

      const created = await gmFetch<GmCreatureSpec>(
        `/api/mesa/${campaignId}/creatures`,
        {
          method: "POST",
          json: payload,
        },
      );
      setName(defaultName);
      setPrivateNotes("");
      setOverrideHp("");
      setOverrideCr("");
      setOverrideNaturalArmor("");
      setAtkDelta(0);
      setDmgDelta(0);
      await onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar ficha combatente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-[#d4a054]/45 bg-[#221812] p-5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#f0c36a]">{title}</h3>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setKind("monster-override")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                kind === "monster-override"
                  ? "bg-[#c45c26] text-white"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              Monstro SRD Custom
            </button>
            <button
              type="button"
              onClick={() => setKind("npc-class")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                kind === "npc-class"
                  ? "bg-[#c45c26] text-white"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              Classe 3.5
            </button>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Fechar formulário de criação de ficha"
              className="rounded px-2 py-1 text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-2">
          Nome exibido na mesa *
          <input
            required
            minLength={2}
            maxLength={60}
            name="creatureName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              kind === "npc-class"
                ? "Ex.: Capitão Vane, o Traidor"
                : "Ex.: Guarda de Elite de Pedra Alta"
            }
            className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[#b9a48a]">
          Lado padrão
          <select
            name="creatureTeam"
            value={teamDefault}
            onChange={(e) => setTeamDefault(e.target.value as "monsters" | "party")}
            className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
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
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Classe
              <select
                name="creatureClass"
                value={classId}
                onChange={(e) => {
                  const nextClass = e.target.value;
                  setClassId(nextClass);
                  if(EXPLICIT_WEAPONS.some(w=>w.id===weaponId)&&!explicitWeaponsForClass(getClass(nextClass)).some(w=>w.id===weaponId)){
                    setWeaponId("");
                  }
                }}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              >
                {CLASSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Raça
              <select
                name="creatureRace"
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
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Nível (1–20)
              <input
                name="creatureLevel"
                type="number"
                min={1}
                max={20}
                value={level}
                onChange={(e) =>
                  setLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                }
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Arma (opcional)
              <select
                name="creatureWeapon"
                value={weaponId}
                onChange={(e) => setWeaponId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="">Padrão da classe</option>
                {weaponOptions.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Armadura (opcional)
              <select
                name="creatureArmor"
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
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Escudo (opcional)
              <select
                name="creatureShield"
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
          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Buscar criatura base no SRD ({catalog.length} monstros)
            <input
              name="monsterSearch"
              value={monsterSearch}
              onChange={(e) => setMonsterSearch(e.target.value)}
              placeholder="Ex.: ogro, lobo, dragão, carniçal, hobgoblin..."
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Monstro base
            <select
              name="monsterBaseTemplate"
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
                name="overrideHp"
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
                name="overrideCr"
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
                name="overrideNaturalArmor"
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
                name="atkDelta"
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
                name="dmgDelta"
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
                name="tacticalProfile"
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

      <label className="flex flex-col gap-1 text-[#b9a48a]">
        Notas privadas do mestre (tática, adjudicação, segredos)
        <textarea
          name="creaturePrivateNotes"
          rows={2}
          value={privateNotes}
          onChange={(e) => setPrivateNotes(e.target.value)}
          placeholder="Só visível para o mestre..."
          className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
        />
      </label>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
        >
          {saving ? "Salvando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
