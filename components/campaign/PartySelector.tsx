"use client";

import { useState } from "react";
import { summarizeBuild } from "@/lib/game/build-character";
import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import type { CampaignSettings } from "@/lib/campaign/types";
import { PILOT_CLASS_OPTIONS } from "@/lib/campaign/party";
import type { CharacterBuild } from "@/lib/rules/types";

export function PartySelector({
  roster,
  locked = false,
  settings,
  setupLocked,
  onSettings,
  legacyRoster,
  selectedParty,
  encounterPreview,
  onChangeParty,
  onGenerateHero,
  onImportLegacyHero,
}: {
  roster: CharacterBuild[];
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
  onChangeParty: (party: CharacterBuild[]) => void;
  onGenerateHero: (classId: string) => void;
  onImportLegacyHero: (hero: CharacterBuild) => void;
}) {
  const [newClassId, setNewClassId] = useState<string>("fighter");
  const selectedIds = new Set(selectedParty.map((hero) => hero.id));

  function toggleHero(hero: CharacterBuild) {
    if (locked) return;
    if (selectedIds.has(hero.id)) {
      if (selectedParty.length <= 1) return;
      onChangeParty(selectedParty.filter((item) => item.id !== hero.id));
      return;
    }
    if (selectedParty.length >= MAX_PARTY_SIZE) return;
    onChangeParty([...selectedParty, hero]);
  }

  return (
    <section
      aria-labelledby="campaign-party-heading"
      className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#c45c26]">Seleção de grupo</p>
          <h2 id="campaign-party-heading" className="mt-1 text-xl font-semibold text-[#d4a054]">
            Grupo para Valdória ({selectedParty.length}/{MAX_PARTY_SIZE})
          </h2>
          <p className="mt-1 text-sm text-[#b9a48a]">
            Escolha de 1 a {MAX_PARTY_SIZE} heróis para jogar em hotseat local. As fichas ficam isoladas
            nesta campanha e não alteram XP nem inventário global. {locked && "Grupo fixado para preservar a progressão."}
          </p>
        </div>

        <div className="rounded-xl border border-[#d4a054]/25 bg-[#1a120e] px-4 py-3 text-xs">
          <p className="font-medium text-[#d4a054]">Encontro determinístico (Cap. 1)</p>
          <p className="mt-1 text-[#f3e6d0]">{encounterPreview.summaryLabel}</p>
          <p className="mt-0.5 text-[#b9a48a]">{encounterPreview.difficultyLabel}</p>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-[#57402a] p-4">
        <h3 className="font-semibold text-[#d4a054]">Configuração da campanha</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DIFFICULTIES.map(d => <button key={d.id} type="button" disabled={setupLocked} aria-pressed={settings.difficulty===d.id}
            onClick={()=>onSettings({...settings,difficulty:d.id})} className="rounded-xl border border-[#57402a] bg-[#140f0c] p-3 text-left text-xs text-[#e6d7be] aria-pressed:border-[#c45c26] aria-pressed:bg-[#2b1c14] disabled:opacity-75">
            <span className="block text-sm font-semibold">{d.label}</span><span className="mt-1 block text-[#b9a48a]">{d.description}</span>
          </button>)}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm text-[#e6d7be]">Nível dos heróis gerados
          <select aria-label="Nível inicial" disabled={setupLocked} value={settings.startingLevel} onChange={e=>onSettings({...settings,startingLevel:Number(e.target.value)})}
            className="rounded border border-[#57402a] bg-[#140f0c] p-2">{Array.from({length:20},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select>
        </label>
        <p className="text-xs text-[#b9a48a]">As fichas copiadas mantêm seu nível real. As forças dos inimigos são estimadas pelo grupo completo; dificuldades e níveis iniciais ficam fixos após iniciar.</p>
        {Math.max(...selectedParty.map(h=>h.level))-Math.min(...selectedParty.map(h=>h.level))>=3&&<p className="text-xs text-[#e2aa62]">Atenção: grupo com níveis muito diferentes. Heróis de nível baixo podem enfrentar inimigos fortes.</p>}
        {setupLocked&&<p className="text-xs text-[#d4a054]">Configuração bloqueada nesta campanha. Reiniciar o piloto inicia uma campanha nova.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roster.map((hero) => {
          const summary = summarizeBuild(hero);
          const active = selectedIds.has(hero.id);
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
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-[#f3e6d0]">{hero.name}</span>
                  <span className="shrink-0 rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[11px] text-[#d4a054]">
                    Nv {hero.level}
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

      {legacyRoster.length > 0 && (
        <div className="space-y-2 border-t border-[#3a2a1c] pt-4">
          <p className="text-xs text-[#b9a48a]">
            Heróis salvos localmente neste navegador (importados como cópia isolada — a ficha original
            não é alterada):
          </p>
          <div className="flex flex-wrap gap-2">
            {legacyRoster.map((hero) => (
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
