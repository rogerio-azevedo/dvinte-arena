"use client";

import { useState } from "react";
import { getRace } from "@/lib/data/srd";
import {
  EYE_SWATCHES,
  GENDER_PRESETS,
  HAIR_SWATCHES,
  SIZE_HINT_PT,
  SIZE_LABEL_PT,
  SKIN_SWATCHES,
  ageCategoryPt,
  racePhysicalRanges,
  rollPhysicalFromPhb,
  type SwatchOption,
} from "@/lib/rules/physical";
import type { CharacterPhysicalProfile } from "@/lib/rules/types";

export interface PhysicalProfileFormProps {
  raceId: string;
  classId: string;
  profile: CharacterPhysicalProfile;
  onChange: (next: CharacterPhysicalProfile) => void;
  compact?: boolean;
}

function SwatchField({
  id,
  label,
  value,
  placeholder,
  swatches,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  swatches: readonly SwatchOption[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-[#d4a054]">
        {label}
      </label>
      <div className="flex flex-wrap gap-1.5">
        {swatches.map((swatch) => {
          const active = value.trim().toLowerCase() === swatch.label.toLowerCase();
          return (
            <button
              key={swatch.label}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(swatch.label)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${
                active
                  ? "border-[#c45c26] bg-[#2f1d14] text-[#f3e6d0]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-full border border-white/25"
                style={{
                  backgroundColor: swatch.color,
                  borderStyle: swatch.ring === "dashed" ? "dashed" : "solid",
                }}
              />
              {swatch.label}
            </button>
          );
        })}
      </div>
      <input
        id={id}
        name={id}
        type="text"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        maxLength={60}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-sm text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
      />
    </div>
  );
}

function HeightSilhouette({
  heightCm,
  raceName,
}: {
  heightCm: number | undefined;
  raceName: string;
}) {
  const refHuman = 175;
  const effective = heightCm && heightCm >= 30 ? heightCm : refHuman;
  const maxScale = Math.max(210, effective + 15);
  const heroPct = Math.max(25, Math.min(100, (effective / maxScale) * 100));
  const humanPct = (refHuman / maxScale) * 100;

  return (
    <div className="flex items-end justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-[#d4a054]">Escala comparativa</p>
        <p className="mt-0.5 text-xs text-[#f3e6d0]">
          {heightCm ? `${heightCm} cm` : "Altura não definida"}
        </p>
        <p className="text-[10px] text-[#9b866e]">
          {raceName} vs. humano médio (175 cm)
        </p>
      </div>
      <div className="flex h-16 items-end gap-3 pr-1" aria-hidden="true">
        <div className="flex flex-col items-center justify-end h-full">
          <svg
            viewBox="0 0 24 60"
            className="w-5 text-[#5b4735]"
            style={{ height: `${humanPct}%` }}
            fill="currentColor"
          >
            <circle cx="12" cy="8" r="5" />
            <path d="M7 16h10l2 22h-3l-1 20h-2.5l-.5-16-.5 16H9l-1-20H5z" />
          </svg>
          <span className="text-[9px] text-[#7a6855]">175</span>
        </div>
        <div className="flex flex-col items-center justify-end h-full">
          <svg
            viewBox="0 0 24 60"
            className="w-5 text-[#d4a054] transition-all duration-200"
            style={{ height: `${heroPct}%` }}
            fill="currentColor"
          >
            <circle cx="12" cy="8" r="5" />
            <path d="M7 16h10l2 22h-3l-1 20h-2.5l-.5-16-.5 16H9l-1-20H5z" />
          </svg>
          <span className="text-[9px] font-medium text-[#d4a054]">{effective}</span>
        </div>
      </div>
    </div>
  );
}

export function PhysicalProfileForm({
  raceId,
  classId,
  profile,
  onChange,
  compact = false,
}: PhysicalProfileFormProps) {
  const [rollNote, setRollNote] = useState<string | null>(null);
  const [showNarrative, setShowNarrative] = useState(
    Boolean(profile.title || profile.distinguishingMarks || profile.biography),
  );
  const race = getRace(raceId);
  const ranges = racePhysicalRanges(raceId, profile.gender);
  const ageCategory =
    profile.age !== undefined && profile.age > 0 ? ageCategoryPt(raceId, profile.age) : null;

  function patch(partial: Partial<CharacterPhysicalProfile>) {
    onChange({ ...profile, ...partial });
  }

  function rollAll() {
    const rolled = rollPhysicalFromPhb(raceId, classId, profile.gender);
    patch({
      age: rolled.age,
      heightCm: rolled.heightCm,
      weightKg: rolled.weightKg,
    });
    setRollNote(
      `PHB 3.5: Idade (${rolled.ageFormula}) = ${rolled.age} anos (${rolled.ageCategory}) · ${rolled.heightCm} cm · ${rolled.weightKg} kg`,
    );
  }

  function rollAgeOnly() {
    const rolled = rollPhysicalFromPhb(raceId, classId, profile.gender);
    patch({ age: rolled.age });
    setRollNote(`Idade PHB 3.5 (${rolled.ageFormula}): ${rolled.age} anos (${rolled.ageCategory}).`);
  }

  function rollBodyOnly() {
    const rolled = rollPhysicalFromPhb(raceId, classId, profile.gender);
    patch({ heightCm: rolled.heightCm, weightKg: rolled.weightKg });
    setRollNote(`Porte PHB 3.5 (${rolled.bodyFormula}): ${rolled.heightCm} cm · ${rolled.weightKg} kg.`);
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110c] px-3 py-2.5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
            Características físicas
          </p>
          <p className="text-[11px] text-[#b9a48a]">
            Tamanho: <strong className="text-[#f3e6d0]">{SIZE_LABEL_PT[race.size]}</strong>{" "}
            <span className="text-[#9b866e]">({SIZE_HINT_PT[race.size]})</span>
          </p>
        </div>
        <button
          type="button"
          onClick={rollAll}
          className="rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-3 py-1.5 text-xs font-medium text-[#f5cf82] transition hover:border-[#d4a054] hover:bg-[#382418]"
        >
          🎲 Rolar PHB 3.5
        </button>
      </div>

      {rollNote && (
        <p role="status" className="rounded-lg border border-[#d4a054]/30 bg-[#22170f] px-3 py-1.5 text-xs text-[#efc383]">
          {rollNote}
        </p>
      )}

      {/* Gênero */}
      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-[#d4a054]">Gênero</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {GENDER_PRESETS.map((preset) => {
            const active = (profile.gender ?? "").toLowerCase() === preset.toLowerCase();
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => patch({ gender: preset })}
                className={`rounded-full border px-3 py-1 text-xs transition ${
                  active
                    ? "border-[#c45c26] bg-[#2f1d14] text-[#f3e6d0]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
                }`}
              >
                {preset}
              </button>
            );
          })}
          <input
            id="profile-gender"
            name="profileGender"
            type="text"
            aria-label="Gênero personalizado"
            value={profile.gender ?? ""}
            placeholder="Ou digite..."
            maxLength={40}
            onChange={(e) => patch({ gender: e.target.value || undefined })}
            className="min-w-[8rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-xs text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
          />
        </div>
      </div>

      {/* Idade, Altura, Peso */}
      <div className={`grid gap-3 ${compact ? "sm:grid-cols-3" : "sm:grid-cols-3"}`}>
        <div className="grid gap-1 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
          <div className="flex items-center justify-between gap-1">
            <label htmlFor="profile-age" className="text-xs font-medium text-[#d4a054]">
              Idade (anos)
            </label>
            <button
              type="button"
              title="Rolar idade inicial pela tabela PHB 3.5"
              onClick={rollAgeOnly}
              className="rounded px-1.5 py-0.5 text-[10px] text-[#d4a054] hover:bg-[#2a1c14]"
            >
              🎲 PHB
            </button>
          </div>
          <input
            id="profile-age"
            type="number"
            min={1}
            max={1500}
            value={profile.age ?? ""}
            placeholder={`Ex.: ${ranges.ageAdult + 5}`}
            onChange={(e) => {
              const raw = e.target.value.trim();
              patch({ age: raw ? Number(raw) : undefined });
            }}
            className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2.5 py-1.5 text-sm text-[#f3e6d0] focus:border-[#c45c26] focus:outline-none"
          />
          <p className="text-[10px] text-[#9b866e]">
            {ageCategory ? (
              <span className="text-[#efc383]">{ageCategory}</span>
            ) : (
              `Adulto: ${ranges.ageAdult} · Meia-idade: ${ranges.ageMiddle}`
            )}
          </p>
        </div>

        <div className="grid gap-1 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
          <div className="flex items-center justify-between gap-1">
            <label htmlFor="profile-height" className="text-xs font-medium text-[#d4a054]">
              Altura (cm)
            </label>
            <button
              type="button"
              title="Rolar altura e peso pela tabela PHB 3.5"
              onClick={rollBodyOnly}
              className="rounded px-1.5 py-0.5 text-[10px] text-[#d4a054] hover:bg-[#2a1c14]"
            >
              🎲 PHB
            </button>
          </div>
          <input
            id="profile-height"
            type="number"
            min={30}
            max={350}
            value={profile.heightCm ?? ""}
            placeholder={`${ranges.minHeightCm}–${ranges.maxHeightCm}`}
            onChange={(e) => {
              const raw = e.target.value.trim();
              patch({ heightCm: raw ? Number(raw) : undefined });
            }}
            className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2.5 py-1.5 text-sm text-[#f3e6d0] focus:border-[#c45c26] focus:outline-none"
          />
          <p className="text-[10px] text-[#9b866e]">
            Típico ({race.name}): {ranges.minHeightCm}–{ranges.maxHeightCm} cm
          </p>
        </div>

        <div className="grid gap-1 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
          <div className="flex items-center justify-between gap-1">
            <label htmlFor="profile-weight" className="text-xs font-medium text-[#d4a054]">
              Peso (kg)
            </label>
            <span className="text-[10px] text-[#9b866e]">kg</span>
          </div>
          <input
            id="profile-weight"
            type="number"
            min={3}
            max={600}
            step="0.5"
            value={profile.weightKg ?? ""}
            placeholder={`${ranges.minWeightKg}–${ranges.maxWeightKg}`}
            onChange={(e) => {
              const raw = e.target.value.trim();
              patch({ weightKg: raw ? Number(raw) : undefined });
            }}
            className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2.5 py-1.5 text-sm text-[#f3e6d0] focus:border-[#c45c26] focus:outline-none"
          />
          <p className="text-[10px] text-[#9b866e]">
            Típico ({race.name}): {ranges.minWeightKg}–{ranges.maxWeightKg} kg
          </p>
        </div>
      </div>

      <HeightSilhouette heightCm={profile.heightCm} raceName={race.name} />

      {/* Olhos, Cabelo, Pele */}
      <div className="grid gap-4">
        <SwatchField
          id="profile-eyes"
          label="Olhos"
          value={profile.eyes ?? ""}
          placeholder="Ex.: Castanhos"
          swatches={EYE_SWATCHES}
          onChange={(eyes) => patch({ eyes: eyes || undefined })}
        />
        <SwatchField
          id="profile-hair"
          label="Cabelo"
          value={profile.hair ?? ""}
          placeholder="Ex.: Brancos, trançados"
          swatches={HAIR_SWATCHES}
          onChange={(hair) => patch({ hair: hair || undefined })}
        />
        <SwatchField
          id="profile-skin"
          label="Pele"
          value={profile.skin ?? ""}
          placeholder="Ex.: Branca"
          swatches={SKIN_SWATCHES}
          onChange={(skin) => patch({ skin: skin || undefined })}
        />
      </div>

      {/* Toque Narrativo Opcional */}
      <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
        <button
          type="button"
          onClick={() => setShowNarrative((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-medium text-[#d4a054]"
        >
          <span>Título, marcas distintas e história (opcional)</span>
          <span className="text-[#9b866e]">{showNarrative ? "− Ocultar" : "+ Expandir"}</span>
        </button>
        {showNarrative && (
          <div className="grid gap-3 border-t border-[#2a1f16] p-3">
            <label htmlFor="profile-title" className="grid gap-1 text-xs text-[#d4a054]">
              Título / Epíteto
              <input
                id="profile-title"
                name="profileTitle"
                type="text"
                maxLength={80}
                value={profile.title ?? ""}
                placeholder="Ex.: Arauto de Pelor, Lâmina de Valdória"
                onChange={(e) => patch({ title: e.target.value || undefined })}
                className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-3 py-1.5 text-sm text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
              />
            </label>
            <label htmlFor="profile-marks" className="grid gap-1 text-xs text-[#d4a054]">
              Marcas distintas
              <input
                id="profile-marks"
                name="profileMarks"
                type="text"
                maxLength={180}
                value={profile.distinguishingMarks ?? ""}
                placeholder="Ex.: Barba longa, cicatriz no rosto, amuleto solar"
                onChange={(e) => patch({ distinguishingMarks: e.target.value || undefined })}
                className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-3 py-1.5 text-sm text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
              />
            </label>
            <label htmlFor="profile-bio" className="grid gap-1 text-xs text-[#d4a054]">
              História e personalidade
              <textarea
                id="profile-bio"
                name="profileBiography"
                rows={3}
                maxLength={2000}
                value={profile.biography ?? ""}
                placeholder="De onde veio, o que busca, como se porta no grupo..."
                onChange={(e) => patch({ biography: e.target.value || undefined })}
                className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-3 py-2 text-sm text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
