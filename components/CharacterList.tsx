"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import {
  EMPTY_CHARACTERS,
  deleteCharacter,
  ensureCharacters,
  loadCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { formatDeityLabelPt } from "@/lib/data/srd";
import { summarizeBuild } from "@/lib/game/build-character";

export function CharacterList() {
  const characters = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );

  useEffect(() => {
    void ensureCharacters();
  }, []);

  async function remove(id: string) {
    await deleteCharacter(id);
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl text-[#d4a054]">Personagens</h1>
        <div className="flex gap-2">
          <Link
            href="/characters/quick"
            className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm text-[#d4a054]"
          >
            Partida rápida
          </Link>
          <Link
            href="/characters/new"
            className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
          >
            Criar herói
          </Link>
        </div>
      </div>
      {characters.length === 0 ? (
        <p className="text-[#b9a48a]">
          Nenhum personagem ainda. Gere um na partida rápida ou abra o wizard.
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {characters.map((character) => {
            const summary = summarizeBuild(character);
            return (
              <li
                key={character.id}
                className="flex items-start gap-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 transition hover:border-[#d4a054]/50"
              >
                <CharacterAvatar
                  name={character.name}
                  portrait={character.portrait}
                  characterId={character.id}
                  tokenId={character.tokenId}
                  size="lg"
                  shape="rounded"
                  framed
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="truncate text-xl font-semibold text-[#f3e6d0]">{character.name}</h2>
                    {character.abilityMethod === "rolled-4d6" && (
                      <span className="rounded-full border border-[#d4a054]/35 bg-[#1a120e] px-2 py-0.5 text-[10px] text-[#efc383]">
                        4d6
                      </span>
                    )}
                  </div>
                  {character.profile?.title && (
                    <p className="text-xs italic text-[#c9af8c]">“{character.profile.title}”</p>
                  )}
                  <p className="mt-0.5 text-sm text-[#b9a48a]">
                    {summary.race.name} {summary.cls.name} {character.level}
                    {formatDeityLabelPt(character.deityId)
                      ? ` · ${formatDeityLabelPt(character.deityId)}`
                      : ""}{" "}
                    · PV {summary.hp} · CA {summary.ac} · XP {character.xp}
                  </p>
                  {(character.profile?.gender ||
                    character.profile?.age !== undefined ||
                    character.profile?.heightCm !== undefined) && (
                    <p className="mt-1 text-xs text-[#9b866e]">
                      {[
                        character.profile.gender,
                        character.profile.age !== undefined ? `${character.profile.age} anos` : null,
                        character.profile.heightCm !== undefined ? `${character.profile.heightCm} cm` : null,
                        character.profile.weightKg !== undefined ? `${character.profile.weightKg} kg` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  <div className="mt-3 flex gap-4">
                    <Link href={`/characters/${character.id}`} className="text-sm font-medium text-[#d4a054] hover:text-[#f0c36a]">
                      Ver ficha
                    </Link>
                    <button
                      type="button"
                      className="text-sm text-[#c45c26] hover:text-[#e2713a]"
                      onClick={() => void remove(character.id)}
                    >
                      Remover
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
