"use client";

import { useState, useSyncExternalStore } from "react";
import {
  importLegacyCharacters,
  loadLegacyCharacters,
} from "@/lib/client/characters";
import { authClient } from "@/lib/auth-client";

function subscribeLegacy(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function legacyCount(): number {
  return loadLegacyCharacters().length;
}

export function CharacterImportBanner() {
  const { data } = authClient.useSession();
  const count = useSyncExternalStore(subscribeLegacy, legacyCount, () => 0);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!data?.user || count === 0 || hidden) return null;

  async function importNow() {
    setBusy(true);
    setError(null);
    try {
      await importLegacyCharacters();
      setHidden(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível importar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-[#3a2a1c] bg-[#221812] px-6 py-3 text-sm text-[#f3e6d0]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <p>
          Encontramos {count} {count === 1 ? "herói" : "heróis"} neste navegador.
          Importar para sua conta?
        </p>
        <button
          type="button"
          className="rounded-full bg-[#c45c26] px-4 py-1.5 text-white disabled:opacity-40"
          onClick={() => void importNow()}
          disabled={busy}
        >
          Importar
        </button>
      </div>
      {error && <p className="mx-auto mt-2 max-w-6xl text-red-400">{error}</p>}
    </div>
  );
}
