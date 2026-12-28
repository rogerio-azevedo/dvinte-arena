"use client";

import { tokenLabel } from "@/lib/minis/personal";
import { useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { TokenPreview, type StageLighting } from "@/components/TokenPreview";
import { DEITY_CAUSE_ID, FEATS, getClericDomain, getDeity } from "@/lib/data/srd";
import type { BuildSummary } from "@/lib/game/build-character";
import { ABILITIES, ALIGNMENT_LABEL, formatSigned, formatSpeed } from "@/lib/game/labels";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
import { abilityModifier } from "@/lib/rules/character";
import { SIZE_LABEL_PT } from "@/lib/rules/physical";
import type {
  AbilityGenerationMethod,
  Alignment,
  CharacterPhysicalProfile,
  CharacterPortrait,
  PointBuyBudget,
} from "@/lib/rules/types";

export interface HeroStageProps {
  name: string;
  level: number;
  classId: string;
  alignment: Alignment;
  deityId?: string;
  domains: string[];
  tokenId: string;
  weaponId: string;
  shield: boolean;
  spells: string[];
  feats: string[];
  divineMetamagicFeatId?: string;
  ranksUsed: number;
  skillBudget: number;
  abilityMethod: AbilityGenerationMethod;
  pointBuyBudget: PointBuyBudget;
  profile: CharacterPhysicalProfile;
  portrait?: CharacterPortrait;
  preview: BuildSummary | null;
  hideInline3D?: boolean;
}

const LIGHTING_OPTIONS: readonly { id: StageLighting; label: string; icon: string }[] = [
  { id: "campfire", label: "Fogueira", icon: "🔥" },
  { id: "forge", label: "Forja", icon: "⚒️" },
  { id: "arena", label: "Arena", icon: "⚔️" },
];

function formatMod(score: number): string {
  const mod = abilityModifier(score);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export function HeroStage({
  name,
  level,
  classId,
  alignment,
  deityId,
  domains,
  tokenId,
  weaponId,
  shield,
  spells,
  feats,
  divineMetamagicFeatId,
  ranksUsed,
  skillBudget,
  abilityMethod,
  pointBuyBudget,
  profile,
  portrait,
  preview,
  hideInline3D = false,
}: HeroStageProps) {
  const [view, setView] = useState<"sheet" | "3d">("3d");
  const [lighting, setLighting] = useState<StageLighting>("campfire");
  const deity = getDeity(deityId);
  const isCause = classId === "cleric" && deityId === DEITY_CAUSE_ID;
  const selectedToken = HERO_TOKENS.find((t) => t.id === tokenId);
  const activeView = hideInline3D ? "sheet" : view;

  return (
    <aside className="h-fit rounded-2xl border border-[#4a3523] bg-gradient-to-b from-[#1f1510] to-[#150f0b] p-4 text-sm shadow-[0_12px_36px_rgba(0,0,0,0.45)] lg:sticky lg:top-5">
      {/* Alternador Ficha Viva / Miniatura 3D */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d4a054]">
          Palco do Herói
        </span>
        {!hideInline3D && (
          <div className="flex shrink-0 rounded-full border border-[#3a2a1c] bg-[#120d0a] p-0.5 text-[11px]">
            <button
              type="button"
              aria-pressed={activeView === "sheet"}
              onClick={() => setView("sheet")}
              className={`whitespace-nowrap rounded-full px-2.5 py-0.5 transition ${
                activeView === "sheet"
                  ? "bg-[#c45c26] font-medium text-white"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              Retrato & Ficha
            </button>
            <button
              type="button"
              aria-pressed={activeView === "3d"}
              onClick={() => setView("3d")}
              className={`whitespace-nowrap rounded-full px-2.5 py-0.5 transition ${
                activeView === "3d"
                  ? "bg-[#c45c26] font-medium text-white"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              Mini 3D
            </button>
          </div>
        )}
      </div>

      {/* Palco 3D opcional persistente */}
      {activeView === "3d" ? (
        <div className="mb-3 space-y-2">
          <TokenPreview
            classId={classId}
            spells={spells}
            tokenId={tokenId}
            weaponId={weaponId}
            shield={shield}
            lighting={lighting}
          />
          <div className="space-y-1.5">
            <p className="text-[11px] leading-snug text-[#c9af8c]">
              {selectedToken?.label ?? tokenLabel(tokenId)}
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Iluminação do palco">
              {LIGHTING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={`Iluminação: ${opt.label}`}
                  aria-pressed={lighting === opt.id}
                  onClick={() => setLighting(opt.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] transition ${
                    lighting === opt.id
                      ? "border-[#d4a054] bg-[#2f1d14] text-[#f5cf82]"
                      : "border-[#3a2a1c] bg-[#140f0c] text-[#9b866e] hover:text-[#f3e6d0]"
                  }`}
                >
                  <span>{opt.icon}</span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Cabeçalho com Retrato + Identidade */}
      <div className="flex items-start gap-3">
        <CharacterAvatar
          name={name.trim() || "Herói"}
          portrait={portrait}
          tokenId={tokenId}
          size="lg"
          shape="rounded"
          framed
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-[#f3e6d0]">
            {name.trim() || "Sem nome"}
          </p>
          {profile.title && (
            <p className="truncate text-[11px] italic text-[#c9af8c]">“{profile.title}”</p>
          )}
          {preview && (
            <p className="mt-0.5 text-xs text-[#b9a48a]">
              {preview.race.name} {preview.cls.name} {level}
            </p>
          )}
          <p className="text-[11px] text-[#d4a054]">{ALIGNMENT_LABEL[alignment]}</p>
          {(deity || isCause) && (
            <p className="mt-0.5 text-[11px] leading-snug text-[#efc383]">
              {deity
                ? `Divindade: ${deity.name} (${deity.alignment}) · ${deity.favoredWeaponPt}`
                : "Religião: Causa ou Ideal"}
            </p>
          )}
          {domains.length > 0 && (
            <p className="mt-0.5 text-[11px] leading-snug text-[#d4a054]">
              Domínios: {domains.map((id) => getClericDomain(id)?.shortName ?? id).join(" · ")}
            </p>
          )}
        </div>
      </div>

      {/* Resumo Físico compacto */}
      {preview && (
        <div className="mt-3 flex flex-wrap gap-1 text-[10px] text-[#c9af8c]">
          <span className="rounded-md bg-[#120c09] px-1.5 py-0.5">
            {SIZE_LABEL_PT[preview.race.size]}
          </span>
          {profile.gender && (
            <span className="rounded-md bg-[#120c09] px-1.5 py-0.5">{profile.gender}</span>
          )}
          {profile.age !== undefined && (
            <span className="rounded-md bg-[#120c09] px-1.5 py-0.5">{profile.age} anos</span>
          )}
          {profile.heightCm !== undefined && (
            <span className="rounded-md bg-[#120c09] px-1.5 py-0.5">{profile.heightCm} cm</span>
          )}
          {profile.weightKg !== undefined && (
            <span className="rounded-md bg-[#120c09] px-1.5 py-0.5">{profile.weightKg} kg</span>
          )}
        </div>
      )}

      {/* Bloco Tático ao Vivo */}
      {preview ? (
        <div className="mt-3 space-y-2.5 text-[#b9a48a]">
          <ul className="grid grid-cols-2 gap-1.5 text-xs">
            <li className="rounded-lg border border-[#2f2217] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]">
              PV {preview.hp}
            </li>
            <li className="rounded-lg border border-[#2f2217] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]">
              CA {preview.ac}
            </li>
            <li className="rounded-lg border border-[#2f2217] bg-[#120d0a] px-2.5 py-1.5">
              BBA +{preview.bab} · Inic {formatSigned(preview.initiative)}
            </li>
            <li className="truncate rounded-lg border border-[#2f2217] bg-[#120d0a] px-2.5 py-1.5">
              {formatSpeed(preview.speed)}
            </li>
          </ul>

          <div className="grid grid-cols-3 gap-1.5 text-center">
            {ABILITIES.map((ability) => (
              <div
                key={ability.id}
                className="rounded-lg border border-[#2a1f15] bg-[#120d0a] px-1 py-1.5"
              >
                <div className="text-[9px] uppercase tracking-wider text-[#9b866e]">
                  {ability.label}
                </div>
                <div className="text-sm font-semibold text-[#f3e6d0]">
                  {preview.scores[ability.id]}
                </div>
                <div className="text-[11px] font-medium text-[#d4a054]">
                  {formatMod(preview.scores[ability.id])}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
            <div className="rounded-lg bg-[#120d0a] py-1">
              <span className="text-[#9b866e]">Fort </span>
              <strong className="text-[#f3e6d0]">{formatSigned(preview.saves.fort)}</strong>
            </div>
            <div className="rounded-lg bg-[#120d0a] py-1">
              <span className="text-[#9b866e]">Ref </span>
              <strong className="text-[#f3e6d0]">{formatSigned(preview.saves.ref)}</strong>
            </div>
            <div className="rounded-lg bg-[#120d0a] py-1">
              <span className="text-[#9b866e]">Von </span>
              <strong className="text-[#f3e6d0]">{formatSigned(preview.saves.will)}</strong>
            </div>
          </div>

          <div className="space-y-1 border-t border-[#2c2016] pt-2 text-xs">
            <p className="leading-snug text-[#e6d7be]">
              {preview.weapon.name} ({formatSigned(preview.attack)}) · {preview.armor.name}
              {preview.shield.id !== "none" ? ` · ${preview.shield.name}` : ""}
            </p>
            {feats.length > 0 && (
              <p className="text-[11px]">
                Talentos:{" "}
                {Array.from(
                  feats.reduce(
                    (map, id) => map.set(id, (map.get(id) ?? 0) + 1),
                    new Map<string, number>(),
                  ),
                )
                  .map(([id, count]) => {
                    const base = FEATS.find((feat) => feat.id === id)?.name ?? id;
                    const suffix =
                      id === "divine-metamagic" && divineMetamagicFeatId
                        ? ` (${FEATS.find((feat) => feat.id === divineMetamagicFeatId)?.name ?? divineMetamagicFeatId})`
                        : "";
                    return `${base}${count > 1 ? ` ×${count}` : ""}${suffix}`;
                  })
                  .join(", ")}
              </p>
            )}
            {preview.turnUndeadPerDay !== undefined && (
              <p className="text-[11px] text-[#efc383]">
                Expulsões/dia: {preview.turnUndeadPerDay}
              </p>
            )}
            {preview.greaterTurningPerDay !== undefined && (
              <p className="text-[11px] text-[#efc383]">
                Expulsões Maiores/dia: {preview.greaterTurningPerDay}
              </p>
            )}
            <div className="flex items-center justify-between text-[11px] text-[#9b866e]">
              <span>
                Perícias: {ranksUsed}/{skillBudget}
              </span>
              <span>
                {abilityMethod === "rolled-4d6"
                  ? "Modo 4d6"
                  : `Compra ${pointBuyBudget} pts`}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#b9a48a]">Complete os atributos para ver a ficha.</p>
      )}
    </aside>
  );
}
