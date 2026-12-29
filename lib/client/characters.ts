import type { CharacterBuild } from "@/lib/rules/types";

const LEGACY_KEY = "dvinte.characters";
const EVENT = "dvinte-characters";
export const EMPTY_CHARACTERS: CharacterBuild[] = [];

export type CharactersAuthStatus = "unknown" | "authenticated" | "guest";

export class CharacterRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CharacterRequestError";
  }
}

let cache: CharacterBuild[] = EMPTY_CHARACTERS;
let authStatus: CharactersAuthStatus = "unknown";
let loaded = false;
let pending: Promise<CharacterBuild[]> | null = null;

function emit() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(EVENT));
  }
}

export function loadCharacters(): CharacterBuild[] {
  return cache;
}

export function getCharactersAuthStatus(): CharactersAuthStatus {
  return authStatus;
}

export function isCharactersLoaded(): boolean {
  return loaded;
}

export function resetCharactersCache(): void {
  cache = EMPTY_CHARACTERS;
  authStatus = "unknown";
  loaded = false;
  pending = null;
  emit();
}

export function subscribeCharacters(onStoreChange: () => void): () => void {
  window.addEventListener(EVENT, onStoreChange);
  return () => window.removeEventListener(EVENT, onStoreChange);
}

export async function refreshCharacters(): Promise<CharacterBuild[]> {
  if (pending) return pending;
  pending = fetch("/api/characters", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return cache;
      const body = (await res.json()) as {
        characters?: CharacterBuild[];
        authenticated?: boolean;
      };
      cache = Array.isArray(body.characters) ? body.characters : [];
      authStatus =
        typeof body.authenticated === "boolean"
          ? body.authenticated
            ? "authenticated"
            : "guest"
          : cache.length > 0
            ? "authenticated"
            : "unknown";
      loaded = true;
      emit();
      return cache;
    })
    .catch(() => cache)
    .finally(() => {
      pending = null;
    });
  return pending;
}

// A list request started before the PUT may still contain the previous token.
export async function applySavedToken(character: CharacterBuild): Promise<void> {
  if (pending) await pending;
  if (!cache.some((item) => item.id === character.id)) {
    await refreshCharacters();
    return;
  }
  cache = cache.map((item) => item.id === character.id
    ? { ...item, tokenId: character.tokenId }
    : item);
  emit();
}

export async function ensureCharacters(): Promise<CharacterBuild[]> {
  if (loaded) return cache;
  return refreshCharacters();
}

export async function upsertCharacter(character: CharacterBuild): Promise<CharacterBuild> {
  const res = await fetch("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(character),
  });
  const body = (await res.json().catch(() => ({}))) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new CharacterRequestError(
      body.error ?? "Não foi possível salvar o personagem.",
      res.status,
    );
  }
  await refreshCharacters();
  return body.character;
}

export async function deleteCharacter(id: string): Promise<void> {
  const res = await fetch(`/api/characters/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new CharacterRequestError(
      body.error ?? "Não foi possível remover o personagem.",
      res.status,
    );
  }
  await refreshCharacters();
}

export function loadLegacyCharacters(): CharacterBuild[] {
  if (typeof window === "undefined") return EMPTY_CHARACTERS;
  try {
    return JSON.parse(window.localStorage.getItem(LEGACY_KEY) ?? "[]") as CharacterBuild[];
  } catch {
    return EMPTY_CHARACTERS;
  }
}

export function clearLegacyCharacters(): void {
  window.localStorage.removeItem(LEGACY_KEY);
}

export async function importLegacyCharacters(): Promise<number> {
  const characters = loadLegacyCharacters();
  if (characters.length === 0) return 0;
  const res = await fetch("/api/characters/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ characters }),
  });
  const body = (await res.json()) as { imported?: number; error?: string };
  if (!res.ok) throw new Error(body.error ?? "Não foi possível importar.");
  clearLegacyCharacters();
  await refreshCharacters();
  return body.imported ?? 0;
}
