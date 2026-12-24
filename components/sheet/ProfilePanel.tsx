"use client";

import { useState } from "react";
import { PhysicalProfileForm } from "@/components/character-creator/PhysicalProfileForm";
import { PortraitStudio } from "@/components/character-creator/PortraitStudio";
import type { ProfileUpdateInput } from "@/lib/game/profile";
import { getRace } from "@/lib/data/srd";
import { SIZE_LABEL_PT, ageCategoryPt } from "@/lib/rules/physical";
import type {
  CharacterBuild,
  CharacterPhysicalProfile,
  CharacterPortrait,
} from "@/lib/rules/types";

export function ProfilePanel({
  build,
  editable,
  busy,
  onSave,
}: {
  build: CharacterBuild;
  editable: boolean;
  busy: boolean;
  onSave: (input: ProfileUpdateInput) => Promise<boolean>;
}) {
  const [name, setName] = useState(build.name);
  const [profile, setProfile] = useState<CharacterPhysicalProfile>(build.profile ?? {});
  const [portrait, setPortrait] = useState<CharacterPortrait | undefined>(build.portrait);
  const [section, setSection] = useState<"physical" | "portrait">("physical");
  const [savedNotice, setSavedNotice] = useState(false);

  const race = getRace(build.raceId);

  async function handleSave() {
    setSavedNotice(false);
    const ok = await onSave({
      name: name.trim() || build.name,
      profile: Object.keys(profile).length > 0 ? profile : null,
      portrait: portrait ?? null,
    });
    if (ok) setSavedNotice(true);
  }

  if (!editable) {
    return (
      <div className="grid gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4 text-xs text-[#b9a48a]">
        <p className="text-sm font-semibold text-[#d4a054]">Dados Físicos & História</p>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div>
            <dt className="text-[10px] uppercase text-[#9b866e]">Tamanho</dt>
            <dd className="text-[#f3e6d0]">{SIZE_LABEL_PT[race.size]}</dd>
          </div>
          {build.profile?.gender && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Gênero</dt>
              <dd className="text-[#f3e6d0]">{build.profile.gender}</dd>
            </div>
          )}
          {build.profile?.age !== undefined && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Idade</dt>
              <dd className="text-[#f3e6d0]">
                {build.profile.age} anos ({ageCategoryPt(build.raceId, build.profile.age)})
              </dd>
            </div>
          )}
          {build.profile?.heightCm !== undefined && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Altura</dt>
              <dd className="text-[#f3e6d0]">{build.profile.heightCm} cm</dd>
            </div>
          )}
          {build.profile?.weightKg !== undefined && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Peso</dt>
              <dd className="text-[#f3e6d0]">{build.profile.weightKg} kg</dd>
            </div>
          )}
          {build.profile?.eyes && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Olhos</dt>
              <dd className="text-[#f3e6d0]">{build.profile.eyes}</dd>
            </div>
          )}
          {build.profile?.hair && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Cabelo</dt>
              <dd className="text-[#f3e6d0]">{build.profile.hair}</dd>
            </div>
          )}
          {build.profile?.skin && (
            <div>
              <dt className="text-[10px] uppercase text-[#9b866e]">Pele</dt>
              <dd className="text-[#f3e6d0]">{build.profile.skin}</dd>
            </div>
          )}
        </dl>
        {build.profile?.distinguishingMarks && (
          <p>
            <strong className="text-[#d4a054]">Marcas:</strong> {build.profile.distinguishingMarks}
          </p>
        )}
        {build.profile?.biography && (
          <p className="whitespace-pre-line leading-5 text-[#e6d7be]">{build.profile.biography}</p>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSection("physical")}
            className={`rounded-full px-3 py-1 text-xs ${
              section === "physical"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] text-[#b9a48a]"
            }`}
          >
            Características físicas
          </button>
          <button
            type="button"
            onClick={() => setSection("portrait")}
            className={`rounded-full px-3 py-1 text-xs ${
              section === "portrait"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] text-[#b9a48a]"
            }`}
          >
            Retrato (Portrait)
          </button>
        </div>
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={() => void handleSave()}
          className="rounded-full bg-[#c45c26] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-40"
        >
          {busy ? "Salvando..." : "Salvar perfil"}
        </button>
      </div>

      {savedNotice && (
        <p role="status" className="text-xs text-emerald-400">
          Perfil e retrato salvos na ficha!
        </p>
      )}

      {section === "physical" ? (
        <div className="grid gap-4">
          <label className="grid gap-1 text-xs font-medium text-[#d4a054]">
            Nome do personagem
            <input
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSavedNotice(false);
              }}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0] focus:border-[#c45c26] focus:outline-none"
            />
          </label>
          <PhysicalProfileForm
            raceId={build.raceId}
            classId={build.classId}
            profile={profile}
            onChange={(next) => {
              setProfile(next);
              setSavedNotice(false);
            }}
            compact
          />
        </div>
      ) : (
        <PortraitStudio
          name={name}
          raceId={build.raceId}
          classId={build.classId}
          gender={profile.gender}
          characterId={build.id}
          tokenId={build.tokenId}
          portrait={portrait}
          onChange={(next) => {
            setPortrait(next);
            setSavedNotice(false);
          }}
          onApplySuggestedAppearance={(appearance) => {
            setProfile((prev) => ({
              ...prev,
              eyes: appearance.eyes,
              hair: appearance.hair,
              skin: appearance.skin,
            }));
            setSavedNotice(false);
          }}
        />
      )}
    </div>
  );
}
