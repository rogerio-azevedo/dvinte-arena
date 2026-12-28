"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { changeEquipment } from "@/lib/client/equipment";
import { CharacterSheet } from "./CharacterSheet";

export function CharacterSheetPage({ id }: { id: string }) {
  const characters = useSyncExternalStore(subscribeCharacters, loadCharacters, () => EMPTY_CHARACTERS);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void ensureCharacters().finally(() => setReady(true));
  }, []);
  const build = characters.find((item) => item.id === id);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link href="/characters" className="text-sm text-[#d4a054]">
        Voltar aos personagens
      </Link>
      {!ready ? (
        <p className="mt-6 text-[#b9a48a]">Carregando a ficha...</p>
      ) : !build ? (
        <p className="mt-6 text-[#b9a48a]">Personagem não encontrado.</p>
      ) : (
        <div className="mt-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 sm:p-6">
          <CharacterSheet build={build} editable performClasp={changeEquipment} />
        </div>
      )}
    </main>
  );
}
