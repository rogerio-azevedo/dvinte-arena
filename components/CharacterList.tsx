"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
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
                className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5"
              >
                <h2 className="text-xl">{character.name}</h2>
                <p className="text-sm text-[#b9a48a]">
                  {summary.race.name} {summary.cls.name} {character.level}
                  {formatDeityLabelPt(character.deityId)
                    ? ` · ${formatDeityLabelPt(character.deityId)}`
                    : ""}{" "}
                  · PV {summary.hp} · CA {summary.ac} · XP {character.xp}
                </p>
                <div className="mt-3 flex gap-3">
                  <Link href={`/characters/${character.id}`} className="text-sm text-[#d4a054]">
                    Ver ficha
                  </Link>
                  <button
                    type="button"
                    className="text-sm text-[#c45c26]"
                    onClick={() => void remove(character.id)}
                  >
                    Remover
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
