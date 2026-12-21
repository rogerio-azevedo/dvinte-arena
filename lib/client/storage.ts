import type { CharacterBuild } from "@/lib/rules/types";

const KEY = "dvinte.characters";
const EVENT = "dvinte-characters";
export const EMPTY_CHARACTERS: CharacterBuild[] = [];
const EMPTY: CharacterBuild[] = EMPTY_CHARACTERS;
let cachedRaw = "";
let cachedList: CharacterBuild[] = EMPTY;

export function loadLocalCharacters(): CharacterBuild[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY) ?? "[]";
    if (raw === cachedRaw) return cachedList;
    cachedRaw = raw;
    cachedList = JSON.parse(raw) as CharacterBuild[];
    return cachedList;
  } catch {
    return EMPTY;
  }
}

export function saveLocalCharacters(characters: CharacterBuild[]): void {
  window.localStorage.setItem(KEY, JSON.stringify(characters));
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeLocalCharacters(onStoreChange: () => void): () => void {
  window.addEventListener(EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function upsertLocalCharacter(character: CharacterBuild): CharacterBuild[] {
  const list = loadLocalCharacters();
  const index = list.findIndex((item) => item.id === character.id);
  if (index >= 0) list[index] = character;
  else list.push(character);
  saveLocalCharacters(list);
  return list;
}
