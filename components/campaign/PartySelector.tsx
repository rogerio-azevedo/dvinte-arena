"use client";

import Link from "next/link";
import { useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import type { CharactersAuthStatus } from "@/lib/client/characters";
import { summarizeBuild } from "@/lib/game/build-character";
import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import type { StoryAuthorizedCompanionSource } from "@/lib/campaign/companions";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import type { CampaignSettings } from "@/lib/campaign/types";
import {
  campaignHeroCopyId,
  isValidCampaignHero,
  PILOT_CLASS_OPTIONS,
} from "@/lib/campaign/party";
import type { CharacterBuild } from "@/lib/rules/types";

function safeSummarize(hero: CharacterBuild) {
  try {
    return summarizeBuild(hero);
  } catch {
    return null;
  }
}

export function PartySelector({
  roster,
  accountCharacters = [],
  accountCompanions = [],
  localCustomHeroes = [],
  authStatus = "unknown",
  locked = false,
  settings,
  setupLocked,
  onSettings,
  legacyRoster,
  selectedParty,
  encounterPreview,
  notice,
  onChangeParty,
  onToggleAccountHero,
  onUseMyCharacters,
  onOpenWizard,
  onGenerateHero,
  onImportLegacyHero,
}: {
  roster: CharacterBuild[];
  accountCharacters?: CharacterBuild[];
  accountCompanions?: StoryAuthorizedCompanionSource[];
  localCustomHeroes?: CharacterBuild[];
  authStatus?: CharactersAuthStatus;
  locked?: boolean;
  settings: CampaignSettings;
  setupLocked: boolean;
  onSettings: (settings: CampaignSettings) => void;
  legacyRoster: CharacterBuild[];
  selectedParty: CharacterBuild[];
  encounterPreview: {
    summaryLabel: string;
    difficultyLabel: string;
  };
  notice?: string | null;
  onChangeParty: (party: CharacterBuild[]) => void;
  onToggleAccountHero?: (hero: CharacterBuild) => void;
  onUseMyCharacters?: (heroes: CharacterBuild[]) => void;
  onOpenWizard?: () => void;
  onGenerateHero: (classId: string) => void;
  onImportLegacyHero: (hero: CharacterBuild) => void;
}) {
  const [newClassId, setNewClassId] = useState<string>("fighter");
  const selectedById = new Map(selectedParty.map((hero) => [hero.id, hero]));
  const companionBySourceCharId = new Map(
    accountCompanions.map((entry) => [entry.sourceCharacterId, entry]),
  );

  const validAccountCharacters = accountCharacters.filter(isValidCampaignHero);
  const validLocalCustomHeroes = localCustomHeroes.filter(isValidCampaignHero);
  const myHeroEntries = [
    ...validAccountCharacters.map((hero) => ({
      sourceHero: hero,
      campaignId: campaignHeroCopyId(hero.id),
      badge: "Sua conta",
    })),
    ...validLocalCustomHeroes.map((hero) => ({
      sourceHero: hero,
      campaignId: hero.id,
      badge: "Nesta partida",
    })),
  ];

  const myHeroCampaignIds = new Set(myHeroEntries.map((entry) => entry.campaignId));
  const pilotRoster = roster.filter((hero) => !myHeroCampaignIds.has(hero.id));
  const remainingLegacy = legacyRoster.filter(
    (hero) => !myHeroCampaignIds.has(campaignHeroCopyId(hero.id)),
  );

  function toggleHero(hero: CharacterBuild) {
    if (locked) return;
    if (selectedById.has(hero.id)) {
      if (selectedParty.length <= 1) return;
      onChangeParty(selectedParty.filter((item) => item.id !== hero.id));
      return;
    }
    if (selectedParty.length >= MAX_PARTY_SIZE) return;
    onChangeParty([...selectedParty, hero]);
  }

  function handleToggleMyHero(sourceHero: CharacterBuild, campaignId: string) {
    if (locked) return;
    if (onToggleAccountHero) {
      onToggleAccountHero(sourceHero);
      return;
    }
    toggleHero({ ...sourceHero, id: campaignId });
  }

  return (
    <section
      aria-labelledby="campaign-party-heading"
      className="space-y-5 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#c45c26]">Seleção de grupo</p>
          <h2 id="campaign-party-heading" className="mt-1 text-xl font-semibold text-[#d4a054]">
            Grupo para Valdória ({selectedParty.length}/{MAX_PARTY_SIZE})
          </h2>
          <p className="mt-1 text-sm text-[#b9a48a]">
            Escolha de 1 a {MAX_PARTY_SIZE} heróis para jogar em hotseat local. As fichas ficam isoladas
            nesta campanha e não alteram XP nem inventário global.{" "}
            {locked && "Grupo fixado para preservar a progressão."}
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a054]/25 bg-[#1a120e] px-4 py-3 text-xs">
          <p className="font-medium text-[#d4a054]">Encontro determinístico (Cap. 1)</p>
          <p className="mt-1 text-[#f3e6d0]">{encounterPreview.summaryLabel}</p>
          <p className="mt-0.5 text-[#b9a48a]">{encounterPreview.difficultyLabel}</p>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-[#d4a054]/35 bg-[#2a1d14] px-4 py-2.5 text-xs text-[#f0d8a8]"
        >
          {notice}
        </p>
      )}

      <div className="space-y-3 rounded-xl border border-[#57402a] p-4">
        <h3 className="font-semibold text-[#d4a054]">Configuração da campanha</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              type="button"
              disabled={setupLocked}
              aria-pressed={settings.difficulty === d.id}
              onClick={() => onSettings({ ...settings, difficulty: d.id })}
              className="rounded-xl border border-[#57402a] bg-[#140f0c] p-3 text-left text-xs text-[#e6d7be] aria-pressed:border-[#c45c26] aria-pressed:bg-[#2b1c14] disabled:opacity-75"
            >
              <span className="block text-sm font-semibold">{d.label}</span>
              <span className="mt-1 block text-[#b9a48a]">{d.description}</span>
            </button>
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm text-[#e6d7be]">
          Nível dos heróis gerados
          <select
            aria-label="Nível inicial"
            disabled={setupLocked}
            value={settings.startingLevel}
            onChange={(e) => onSettings({ ...settings, startingLevel: Number(e.target.value) })}
            className="rounded border border-[#57402a] bg-[#140f0c] p-2"
          >
            {Array.from({ length: 20 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-[#b9a48a]">
          As fichas copiadas mantêm seu nível real. As forças dos inimigos são estimadas pelo grupo
          completo; dificuldades e níveis iniciais ficam fixos após iniciar.
        </p>
        {Math.max(...selectedParty.map((h) => h.level)) -
          Math.min(...selectedParty.map((h) => h.level)) >=
          3 && (
          <p className="text-xs text-[#e2aa62]">
            Atenção: grupo com níveis muito diferentes. Heróis de nível baixo podem enfrentar inimigos
            fortes.
          </p>
        )}
        {setupLocked && (
          <p className="text-xs text-[#d4a054]">
            Configuração bloqueada nesta campanha. Reiniciar o piloto inicia uma campanha nova.
          </p>
        )}
      </div>

      {/* Meus personagens + Criar no wizard */}
      <div className="space-y-3 rounded-xl border border-[#d4a054]/30 bg-[#1a120e] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-[#d4a054]">Meus personagens</h3>
            <p className="mt-0.5 text-xs text-[#b9a48a]">
              Escolha seus próprios heróis (cópia isolada, sem alterar a ficha original) ou crie um
              novo passo a passo no wizard.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {myHeroEntries.length > 0 && onUseMyCharacters && !locked && (
              <button
                type="button"
                onClick={() => onUseMyCharacters(myHeroEntries.map((entry) => entry.sourceHero))}
                className="rounded-full border border-[#d4a054]/45 bg-[#2a1d15] px-3.5 py-1.5 text-xs font-medium text-[#f0d8a8] hover:border-[#d4a054]"
              >
                Usar só meus personagens
              </button>
            )}
            {onOpenWizard && (
              <button
                type="button"
                disabled={locked}
                onClick={onOpenWizard}
                className="rounded-full bg-[#c45c26] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-40"
              >
                + Criar herói no wizard
              </button>
            )}
          </div>
        </div>

        {myHeroEntries.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {myHeroEntries.map(({ sourceHero, campaignId, badge }) => {
              const activeHero = selectedById.get(campaignId);
              const displayHero = activeHero ?? sourceHero;
              const summary = safeSummarize(displayHero);
              if (!summary) return null;
              const active = Boolean(activeHero);
              const disableUncheck = active && selectedParty.length <= 1;
              const disableCheck = !active && selectedParty.length >= MAX_PARTY_SIZE;

              return (
                <label
                  key={campaignId}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                    active
                      ? "border-[#c45c26] bg-[#2b1c14]"
                      : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/50"
                  } ${disableCheck ? "opacity-60" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    disabled={locked || disableUncheck || disableCheck}
                    onChange={() => handleToggleMyHero(sourceHero, campaignId)}
                    className="mt-1 h-4 w-4 accent-[#c45c26]"
                  />
                  <CharacterAvatar
                    name={displayHero.name}
                    portrait={displayHero.portrait}
                    characterId={sourceHero.id}
                    tokenId={displayHero.tokenId}
                    size="sm"
                    shape="rounded"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#f3e6d0]">
                        {displayHero.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[11px] text-[#d4a054]">
                        Nv {displayHero.level}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#b9a48a]">
                      {summary.race.name} · {summary.cls.name} ·{" "}
                      <span className="text-[#d4a054]">{badge}</span>
                    </p>
                    <p className="mt-1.5 text-xs text-[#e6d7be]">
                      PV {summary.hp} · CA {summary.ac} · {summary.weaponLabel}
                    </p>
                    {companionBySourceCharId.has(sourceHero.id) && (() => {
                      const comp = companionBySourceCharId.get(sourceHero.id)!;
                      return (
                        <p className="mt-1 text-[11px] font-medium text-[#9de6b1]">
                          Companheiro: {comp.companion.name}
                          {comp.speciesLabelPt ? ` · ${comp.speciesLabelPt}` : ""}
                        </p>
                      );
                    })()}
                  </div>
                </label>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[#b9a48a]">
            {authStatus === "guest" ? (
              <>
                Você está jogando sem conta conectada. Crie um herói personalizado no wizard para
                esta partida ou{" "}
                <Link
                  href="/entrar?next=/campaign"
                  className="text-[#d4a054] underline hover:text-[#f3e6d0]"
                >
                  entre na sua conta
                </Link>{" "}
                para escolher os personagens já salvos.
              </>
            ) : (
              "Você ainda não tem personagens salvos. Clique em “+ Criar herói no wizard” para montar seu próprio aventureiro."
            )}
          </p>
        )}
      </div>

      {/* Heróis prontos da campanha */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-[#d4a054]">Heróis prontos da campanha</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {pilotRoster.map((hero) => {
            const displayHero = selectedById.get(hero.id) ?? hero;
            const summary = safeSummarize(displayHero);
            if (!summary) return null;
            const active = selectedById.has(hero.id);
            const disableUncheck = active && selectedParty.length <= 1;
            const disableCheck = !active && selectedParty.length >= MAX_PARTY_SIZE;

            return (
              <label
                key={hero.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  active
                    ? "border-[#c45c26] bg-[#2b1c14]"
                    : "border-[#3a2a1c] bg-[#1a120e] hover:border-[#d4a054]/40"
                } ${disableCheck ? "opacity-60" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  disabled={locked || disableUncheck || disableCheck}
                  onChange={() => toggleHero(hero)}
                  className="mt-1 h-4 w-4 accent-[#c45c26]"
                />
                <CharacterAvatar
                  name={displayHero.name}
                  portrait={displayHero.portrait}
                  characterId={hero.id}
                  tokenId={displayHero.tokenId}
                  size="sm"
                  shape="rounded"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-[#f3e6d0]">
                      {displayHero.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[11px] text-[#d4a054]">
                      Nv {displayHero.level}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#b9a48a]">
                    {summary.race.name} · {summary.cls.name}
                  </p>
                  <p className="mt-1.5 text-xs text-[#e6d7be]">
                    PV {summary.hp} · CA {summary.ac} · {summary.weaponLabel}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-[#3a2a1c] pt-4">
        <label htmlFor="pilot-new-class" className="text-xs text-[#b9a48a]">
          Adicionar herói piloto (nível {settings.startingLevel}):
        </label>
        <select
          id="pilot-new-class"
          disabled={locked}
          value={newClassId}
          onChange={(event) => setNewClassId(event.target.value)}
          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-sm text-[#f3e6d0]"
        >
          {PILOT_CLASS_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={locked}
          onClick={() => onGenerateHero(newClassId)}
          className="rounded-full border border-[#d4a054]/40 bg-[#2a1d15] px-4 py-1.5 text-xs font-medium text-[#d4a054] hover:border-[#d4a054]"
        >
          + Gerar herói nível {settings.startingLevel}
        </button>
      </div>

      {remainingLegacy.length > 0 && (
        <div className="space-y-2 border-t border-[#3a2a1c] pt-4">
          <p className="text-xs text-[#b9a48a]">
            Heróis salvos localmente neste navegador (importados como cópia isolada — a ficha original
            não é alterada):
          </p>
          <div className="flex flex-wrap gap-2">
            {remainingLegacy.map((hero) => (
              <button
                key={hero.id}
                type="button"
                disabled={locked || selectedParty.length >= MAX_PARTY_SIZE}
                onClick={() => onImportLegacyHero(hero)}
                className="rounded-full border border-[#3a2a1c] bg-[#1a120e] px-3 py-1 text-xs text-[#f3e6d0] hover:border-[#c45c26] disabled:opacity-40"
              >
                + Copiar {hero.name} (nv {hero.level})
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
