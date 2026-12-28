"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { fetchCompanionsForOwner } from "@/lib/client/companion-equipment";
import { changeEquipment } from "@/lib/client/equipment";
import type { ProjectedCompanionView } from "@/lib/server/companions/store";
import { CharacterSheet } from "./CharacterSheet";
import { CompanionPanel } from "./CompanionPanel";

export function CharacterSheetPage({ id }: { id: string }) {
  const characters = useSyncExternalStore(subscribeCharacters, loadCharacters, () => EMPTY_CHARACTERS);
  const [ready, setReady] = useState(false);
  const [companions, setCompanions] = useState<ProjectedCompanionView[]>([]);

  useEffect(() => {
    void ensureCharacters().finally(() => setReady(true));
  }, []);

  const build = characters.find((item) => item.id === id);
  const buildId = build?.id ?? null;

  useEffect(() => {
    if (!buildId) return;
    let cancelled = false;
    void fetchCompanionsForOwner({ ownerContext: "character", ownerEntityId: buildId }).then(
      (list) => {
        if (!cancelled) setCompanions(list);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [buildId]);

  const ownerCompanions = buildId
    ? companions.filter((c) => c.ownerEntityId === buildId)
    : [];
  const activeCompanion =
    ownerCompanions.find((c) => c.status === "active") ?? ownerCompanions[0] ?? null;

  const handleCompanionUpdated = useCallback((next: ProjectedCompanionView) => {
    setCompanions((prev) => prev.map((c) => (c.id === next.id ? next : c)));
  }, []);
  const handleOwnerEconomyChanged = useCallback(() => {
    void refreshCharacters();
  }, []);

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
        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 sm:p-6">
            <CharacterSheet build={build} editable performClasp={changeEquipment} />
          </div>
          {activeCompanion && (
            <CompanionPanel
              companion={activeCompanion}
              onCompanionUpdated={handleCompanionUpdated}
              onOwnerEconomyChanged={handleOwnerEconomyChanged}
            />
          )}
        </div>
      )}
    </main>
  );
}
