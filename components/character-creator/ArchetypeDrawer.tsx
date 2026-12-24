"use client";

import { useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { HERO_ARCHETYPES, type HeroArchetype } from "@/lib/game/archetypes";
import { getClass, getRace } from "@/lib/data/srd";

export function ArchetypeDrawer({
  activeArchetypeId,
  onSelectArchetype,
  onRollDestiny,
}: {
  activeArchetypeId: string | null;
  onSelectArchetype: (archetype: HeroArchetype) => void;
  onRollDestiny: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-[#4a3523] bg-gradient-to-r from-[#231710] via-[#1d140f] to-[#19120e] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#f0c36a]">
            Quer inspiração instantânea?
          </p>
          <p className="text-[11px] text-[#b9a48a]">
            Parta de um arquétipo pronto ou role um herói completo — tudo continua 100% editável.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRollDestiny}
            className="rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-3 py-1.5 text-xs font-medium text-[#f5cf82] transition hover:border-[#d4a054] hover:bg-[#382418]"
          >
            🎲 Rolar destino
          </button>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="rounded-full border border-[#c45c26]/70 bg-[#2c1a12] px-3 py-1.5 text-xs font-medium text-[#f3e6d0] transition hover:bg-[#3b2217]"
          >
            {open ? "Fechar arquétipos" : `Arquétipos prontos (${HERO_ARCHETYPES.length})`}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-3 grid gap-2.5 border-t border-[#3a2a1c] pt-3 sm:grid-cols-2">
          {HERO_ARCHETYPES.map((arch) => {
            const race = getRace(arch.raceId);
            const cls = getClass(arch.classId);
            const active = activeArchetypeId === arch.id;
            return (
              <button
                key={arch.id}
                type="button"
                onClick={() => {
                  onSelectArchetype(arch);
                  setOpen(false);
                }}
                className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                  active
                    ? "border-[#c45c26] bg-[#2f1d14]"
                    : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/70"
                }`}
              >
                <CharacterAvatar
                  name={arch.defaultName}
                  portrait={arch.portrait}
                  tokenId={arch.tokenId}
                  size="md"
                  shape="rounded"
                  framed={active}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-sm font-semibold text-[#f3e6d0]">
                      {arch.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">
                      {arch.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#efc383]">
                    {race.name} · {cls.name}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-[#b9a48a]">
                    {arch.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
