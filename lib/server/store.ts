import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";

export interface UserRecord {
  id: string;
  name: string;
}

export interface LobbyRecord {
  id: string;
  code: string;
  hostId: string;
  playerIds: string[];
  characterIds: Record<string, string>;
  status: "open" | "running" | "closed";
  arenaId?: string;
}

export interface ArenaRecord {
  id: string;
  mode: "hotseat" | "multiplayer";
  lobbyId?: string;
  stage: number;
  seed: number;
  builds: CharacterBuild[];
  combat: CombatState;
  title: string;
  log: CombatAction[];
}

interface StoreShape {
  users: UserRecord[];
  characters: CharacterBuild[];
  lobbies: LobbyRecord[];
  arenas: ArenaRecord[];
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "store.json");

const memory: StoreShape = {
  users: [],
  characters: [],
  lobbies: [],
  arenas: [],
};

let loaded = false;

async function load(): Promise<StoreShape> {
  if (loaded) return memory;
  try {
    const raw = await readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as StoreShape;
    memory.users = parsed.users ?? [];
    memory.characters = parsed.characters ?? [];
    memory.lobbies = parsed.lobbies ?? [];
    memory.arenas = parsed.arenas ?? [];
  } catch {
    // first run
  }
  loaded = true;
  return memory;
}

async function persist(): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(memory, null, 2), "utf8");
}

export async function getStore(): Promise<StoreShape> {
  return load();
}

export async function saveStore(): Promise<void> {
  await persist();
}

export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function newCode(): string {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}
