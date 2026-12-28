"use client";

import { tokenLabel } from "@/lib/minis/personal";
import { useState } from "react";
import { HeroPicker } from "@/components/HeroPicker";
import { TokenPreview, type StageLighting } from "@/components/TokenPreview";
import { getCatalogItem } from "@/lib/data/srd";
import { formatCp } from "@/lib/game/shop";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
import { bowOffer, visualRole } from "@/lib/minis/token-gear";
import { suggestHeroName } from "@/lib/rules/physical";
import type { CharacterPhysicalProfile, CharacterPortrait } from "@/lib/rules/types";
import { PhysicalProfileForm } from "./PhysicalProfileForm";
import { PortraitStudio } from "./PortraitStudio";

type SubTab = "physical" | "portrait" | "mini";

const LIGHTING_OPTIONS: readonly { id: StageLighting; label: string; icon: string }[] = [
  { id: "campfire", label: "Fogueira", icon: "🔥" },
  { id: "forge", label: "Forja", icon: "⚒️" },
  { id: "arena", label: "Arena", icon: "⚔️" },
];

export function AppearanceStep({
  name,
  raceId,
  classId,
  level,
  weaponId,
  armorId,
  shieldId,
  bag,
  spells,
  tokenId,
  profile,
  portrait,
  allowLocalFallback,
  onName,
  onProfile,
  onPortrait,
  onToken,
  onAcceptBowOffer,
}: {
  name: string;
  raceId: string;
  classId: string;
  level: number;
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  bag: string[];
  spells: string[];
  tokenId: string;
  profile: CharacterPhysicalProfile;
  portrait?: CharacterPortrait;
  allowLocalFallback?: boolean;
  onName: (name: string) => void;
  onProfile: (next: CharacterPhysicalProfile) => void;
  onPortrait: (next: CharacterPortrait | undefined) => void;
  onToken: (tokenId: string) => void;
  onAcceptBowOffer: (offer: { weaponId: string; bag: string[] }) => void;
}) {
  const [subTab, setSubTab] = useState<SubTab>("physical");
  const [lighting, setLighting] = useState<StageLighting>("campfire");

  const selectedToken = HERO_TOKENS.find((t) => t.id === tokenId);
  const archer = visualRole(tokenId) === "ranger";
  const offer = archer
    ? bowOffer({ classId, level, weaponId, armorId, shieldId, bag })
    : null;

  return (
    <div className="grid gap-5">
      {/* Nome do Herói com Gerador Temático */}
      <div className="rounded-xl border border-[#4a3523] bg-[#16100c] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="appearance-hero-name" className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
            Nome do personagem
          </label>
          <button
            type="button"
            onClick={() => onName(suggestHeroName(raceId, profile.gender))}
            className="rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-3 py-1 text-xs font-medium text-[#f5cf82] hover:border-[#d4a054]"
          >
            🎲 Sugerir nome
          </button>
        </div>
        <input
          id="appearance-hero-name"
          type="text"
          maxLength={80}
          value={name}
          placeholder="Ex.: Gaspar Stronghorn"
          onChange={(e) => onName(e.target.value)}
          className="mt-2 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-base font-medium text-[#f3e6d0] placeholder:text-[#705e4d] focus:border-[#c45c26] focus:outline-none"
        />
      </div>

      {/* Sub-abas: Características Físicas | Retrato | Miniatura 3D */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Personalização visual">
        {(
          [
            ["physical", "Características físicas"],
            ["portrait", "Retrato (Galeria & Upload)"],
            ["mini", "Miniatura 3D (Token)"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              subTab === id
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === "physical" && (
        <PhysicalProfileForm
          raceId={raceId}
          classId={classId}
          profile={profile}
          onChange={onProfile}
        />
      )}

      {subTab === "portrait" && (
        <PortraitStudio
          name={name}
          raceId={raceId}
          classId={classId}
          gender={profile.gender}
          tokenId={tokenId}
          portrait={portrait}
          allowLocalGuestFallback={allowLocalFallback}
          onChange={onPortrait}
          onApplySuggestedAppearance={(appearance) =>
            onProfile({
              ...profile,
              eyes: appearance.eyes,
              hair: appearance.hair,
              skin: appearance.skin,
            })
          }
        />
      )}

      {subTab === "mini" && (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-[#efc383]">{selectedToken?.label ?? tokenLabel(tokenId)}</p>
              <div className="flex gap-1" role="group" aria-label="Iluminação da miniatura">
                {LIGHTING_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={lighting === opt.id}
                    onClick={() => setLighting(opt.id)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] ${
                      lighting === opt.id
                        ? "border-[#d4a054] bg-[#2f1d14] text-[#f5cf82]"
                        : "border-[#3a2a1c] bg-[#140f0c] text-[#9b866e]"
                    }`}
                  >
                    {opt.icon} {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <TokenPreview
              choosing
              suggestedBow={offer?.weaponId}
              classId={classId}
              spells={spells}
              tokenId={tokenId}
              weaponId={weaponId}
              shield={Boolean(shieldId && shieldId !== "none")}
              lighting={lighting}
            />
            {offer ? (
              <div className="rounded-xl border border-[#64472c] bg-[#1a120e] p-3 text-xs text-[#dec6a4]">
                <p>
                  {offer.owned
                    ? "O arco vem da mochila. O equipamento substituído vai para ela."
                    : `A troca retira ${getCatalogItem(weaponId)?.name}${
                        shieldId && shieldId !== "none"
                          ? " e " + getCatalogItem(shieldId)?.name
                          : ""
                      } da compra.`}{" "}
                  Sobram {formatCp(offer.left)} após a troca.
                </p>
                <button
                  type="button"
                  className="mt-2 rounded-lg bg-[#efbc71] px-3 py-2 font-semibold text-[#29190e]"
                  onClick={() => onAcceptBowOffer({ weaponId: offer.weaponId, bag: offer.bag })}
                >
                  Equipar {getCatalogItem(offer.weaponId)?.name} na ficha
                </button>
              </div>
            ) : (
              <p className="text-xs text-[#c9af8c]">
                {archer &&
                !["longbow", "shortbow"].includes(getCatalogItem(weaponId)?.baseId ?? weaponId)
                  ? "Confira a classe e o orçamento em Equipamento para usar um arco."
                  : "A miniatura define seu boneco 3D no tabuleiro. Em combate vale o equipamento da ficha."}
              </p>
            )}
          </div>
          <HeroPicker
            value={tokenId}
            role={classId}
            weapon={weaponId}
            onChange={onToken}
          />
        </div>
      )}
    </div>
  );
}
