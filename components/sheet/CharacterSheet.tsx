"use client";

import { useRef, useState } from "react";
import { changeEquipment, type EquipmentCommand } from "@/lib/client/equipment";
import { changeFeats } from "@/lib/client/feats";
import { changeToken } from "@/lib/client/token";
import type { CompendiumCharacterContext } from "@/lib/data/compendium/display";
import { summarizeBuild } from "@/lib/game/build-character";
import type { FeatSelection } from "@/lib/game/feats";
import { compareItem, equippedItem, type ItemComparison } from "@/lib/game/inventory";
import { ALIGNMENT_LABEL, formatSigned } from "@/lib/game/labels";
import { effectiveCasterProgressions, formatClassSummaryPt } from "@/lib/game/multiclass";
import { formatCp } from "@/lib/game/shop";
import { defaultTokenForClass } from "@/lib/minis/kaykit";
import { abilityModifier } from "@/lib/rules/character";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";
import { BagPanel } from "./BagPanel";
import { ClassesPanel } from "./ClassesPanel";
import { FeatsPanel } from "./FeatsPanel";
import { ItemCompare } from "./ItemCompare";
import { PaperDoll } from "./PaperDoll";
import { SkillsPanel } from "./SkillsPanel";
import { SpellsPanel } from "./SpellsPanel";
import { StatBlock } from "./StatBlock";
import { TokenPanel } from "./TokenPanel";
import { UniversalShopPanel } from "@/components/UniversalShopPanel";

type Tab = "bag" | "shop" | "classes" | "feats" | "skills" | "spells" | "token";

export interface SheetCombat {
  hp: number;
  maxHp: number;
  spells: { id: string; remaining: number }[];
}

export function CharacterSheet({
  build,
  editable,
  featsEditable = editable,
  tokenEditable = editable,
  combat,
  party,
  onSelectHero,
  onChanged,
  perform = changeEquipment,
  performFeats = changeFeats,
  performToken = changeToken,
}: {
  build: CharacterBuild;
  editable: boolean;
  featsEditable?: boolean;
  tokenEditable?: boolean;
  combat?: SheetCombat | null;
  party?: { id: string; name: string }[];
  onSelectHero?: (id: string) => void;
  onChanged?: (build: CharacterBuild) => void;
  perform?: (id: string, command: EquipmentCommand) => Promise<CharacterBuild>;
  performFeats?: (id: string, selection: FeatSelection) => Promise<CharacterBuild>;
  performToken?: (id: string, tokenId: string) => Promise<CharacterBuild>;
}) {
  const [tab, setTab] = useState<Tab>("bag");
  const [selectedSlot, setSelectedSlot] = useState<EquipSlot | null>(null);
  const [selectedBagId, setSelectedBagId] = useState<string | null>(null);
  const [draftToken, setDraftToken] = useState<{ heroId: string; tokenId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const summary = summarizeBuild(build);
  const primaryProgression =
    effectiveCasterProgressions(build).find((p) => p.listId === build.classId) ??
    effectiveCasterProgressions(build)[0];
  const spellAbility = primaryProgression?.spellAbility ?? summary.cls.spellAbility;
  const characterContext: CompendiumCharacterContext = {
    name: build.name,
    classId: primaryProgression?.listId ?? build.classId,
    level: primaryProgression?.effectiveTableLevel ?? build.level,
    casterLevel: primaryProgression?.casterLevel ?? build.level,
    ...(spellAbility ? { spellAbilityMod: abilityModifier(summary.scores[spellAbility]) } : {}),
    ...(build.spellFocusSchool ? { spellFocusSchool: build.spellFocusSchool } : {}),
  };
  const comparison = selectedView(build, selectedSlot, selectedBagId);
  const savedTokenId = build.tokenId ?? defaultTokenForClass(build.classId);
  const pendingTokenId =
    draftToken && draftToken.heroId === build.id && draftToken.tokenId !== savedTokenId
      ? draftToken.tokenId
      : null;
  const previewTokenId = tab === "token" && pendingTokenId ? pendingTokenId : savedTokenId;

  async function save(change: Promise<CharacterBuild>, fallback: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const next = await change;
      onChanged?.(next);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function run(command: EquipmentCommand) {
    const saved = await save(perform(build.id, command), "Não foi possível mudar o equipamento.");
    if (saved) setSelectedBagId(null);
  }

  async function saveToken() {
    if (!pendingTokenId) return;
    const saved = await save(
      performToken(build.id, pendingTokenId),
      "Não foi possível mudar o token.",
    );
    if (saved) setDraftToken(null);
  }

  return (
    <section className="grid gap-4 text-[#f3e6d0] lg:grid-cols-[minmax(0,1fr)_minmax(280px,1fr)]">
      <div className="grid gap-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl text-[#d4a054]">{build.name}</h2>
            <p className="text-sm text-[#b9a48a]">
              {summary.race.name} {formatClassSummaryPt(build)} · {ALIGNMENT_LABEL[build.alignment]}
            </p>
          </div>
          <p className="text-sm text-[#f3e6d0]">
            PV {combat ? `${combat.hp}/${combat.maxHp}` : summary.hp} · CA {summary.ac} · XP{" "}
            {build.xp.toLocaleString("pt-BR")}
            {build.goldCp !== undefined ? ` · ${formatCp(build.goldCp)}` : ""}
          </p>
        </header>
        {party && party.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {party.map((hero) => (
              <button
                key={hero.id}
                type="button"
                className={`rounded-full px-3 py-1 text-xs ${
                  hero.id === build.id ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c] text-[#b9a48a]"
                }`}
                onClick={() => {
                  setSelectedSlot(null);
                  setSelectedBagId(null);
                  setDraftToken(null);
                  setError(null);
                  onSelectHero?.(hero.id);
                }}
              >
                {hero.name}
              </button>
            ))}
          </div>
        )}
        <PaperDoll
          build={build}
          selectedSlot={selectedSlot}
          editable={editable}
          tokenId={previewTokenId}
          choosing={tab === "token"}
          previewing={Boolean(tab === "token" && pendingTokenId)}
          onSelect={(slot) => {
            setSelectedSlot(slot);
            setSelectedBagId(null);
            setDraftToken(null);
            setTab("bag");
          }}
          onDropItem={(itemId, slot) => {
            if (!editable) return;
            void run({ action: "equip", itemId, slot });
          }}
          onEditToken={
            tokenEditable && tab !== "token"
              ? () => {
                  setTab("token");
                  setError(null);
                  panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                }
              : undefined
          }
        />
        <StatBlock summary={summary} />
      </div>
      <div ref={panelRef} className="grid content-start gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["bag", "Mochila"],
              ["shop", "Loja"],
              ["classes", "Classes"],
              ["feats", "Talentos"],
              ["skills", "Perícias"],
              ["spells", "Magias"],
              ["token", "Token"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-full px-3 py-1 text-xs ${tab === id ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"}`}
              onClick={() => {
                setTab(id);
                if (id !== "token") setDraftToken(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "bag" && (
          <BagPanel
            build={build}
            ids={build.bag ?? []}
            selectedId={selectedBagId}
            editable={editable}
            onSelect={(id) => {
              setSelectedBagId(id);
              setSelectedSlot(null);
            }}
            onUse={(id) => void run({ action: "equip", itemId: id })}
          />
        )}
        {tab === "shop" && (
          <UniversalShopPanel
            build={build}
            editable={editable}
            onChanged={onChanged}
            onEquipItem={(itemId) => void run({ action: "equip", itemId })}
          />
        )}
        {tab === "classes" && (
          <ClassesPanel build={build} editable={editable} onChanged={onChanged} />
        )}
        {tab === "feats" && (
          <FeatsPanel
            key={build.id}
            build={build}
            editable={featsEditable}
            busy={busy}
            onSave={(selection) =>
              save(performFeats(build.id, selection), "Não foi possível mudar os talentos.")
            }
          />
        )}
        {tab === "skills" && <SkillsPanel skills={summary.skills} />}
        {tab === "spells" && (
          <SpellsPanel
            spells={build.spells}
            remaining={combat?.spells}
            character={characterContext}
            build={build}
            editable={editable}
            onChanged={onChanged}
          />
        )}
        {tab === "token" && (
          <TokenPanel
            key={build.id}
            build={build}
            selectedTokenId={previewTokenId}
            editable={tokenEditable}
            busy={busy}
            onSelect={(nextTokenId) => {
              if (busy) return;
              setError(null);
              setDraftToken(
                nextTokenId === savedTokenId ? null : { heroId: build.id, tokenId: nextTokenId },
              );
            }}
            onCancel={() => {
              setError(null);
              setDraftToken(null);
            }}
            onSave={() => void saveToken()}
          />
        )}
        {tab === "bag" && (
          <ItemCompare
            comparison={comparison}
            editable={editable}
            busy={busy}
            equippedSlot={Boolean(selectedSlot && equippedItem(build, selectedSlot))}
            onEquip={(slot) => {
              if (!selectedBagId) return;
              void run({ action: "equip", itemId: selectedBagId, slot: slot ?? comparison?.slot ?? undefined });
            }}
            onUnequip={() => {
              if (!selectedSlot || selectedSlot === "weapon") return;
              void run({ action: "unequip", slot: selectedSlot });
            }}
          />
        )}
        <p className="text-xs text-[#b9a48a]">
          {summary.weaponLabel} · {formatSigned(summary.attack)} · {summary.armorLabel}
          {summary.shield.id !== "none" ? ` · ${summary.shieldLabel}` : ""}
        </p>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {!editable && <p className="text-xs text-[#b9a48a]">Durante a luta a ficha fica só para consulta.</p>}
      </div>
    </section>
  );
}

function selectedView(
  build: CharacterBuild,
  slot: EquipSlot | null,
  bagId: string | null,
): ItemComparison | null {
  if (bagId) return compareItem(build, bagId);
  if (!slot) return null;
  const item = equippedItem(build, slot);
  if (!item) return null;
  const summary = summarizeBuild(build);
  return {
    ok: true,
    item,
    slot,
    equipped: item,
    ac: { from: summary.ac, to: summary.ac },
    attack: { from: summary.attack, to: summary.attack },
  };
}
