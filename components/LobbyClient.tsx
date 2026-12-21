"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  EMPTY_CHARACTERS,
  loadLocalCharacters,
  subscribeLocalCharacters,
} from "@/lib/client/storage";
import type { CharacterBuild } from "@/lib/rules/types";

interface LobbyPayload {
  id: string;
  code: string;
  hostId: string;
  playerIds: string[];
  characterIds: Record<string, string>;
  status: string;
  arenaId?: string;
  you: string;
}

export function LobbyClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [user, setUser] = useState<{ id: string; name: string } | null>(null);
  const [code, setCode] = useState("");
  const [lobby, setLobby] = useState<LobbyPayload | null>(null);
  const characters = useSyncExternalStore(
    subscribeLocalCharacters,
    loadLocalCharacters,
    () => EMPTY_CHARACTERS,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/me")
      .then((res) => res.json())
      .then((body) => {
        if (!cancelled) setUser(body.user);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!lobby) return;
    const timer = window.setInterval(() => {
      void fetch(`/api/lobby/${lobby.id}`)
        .then((res) => res.json())
        .then((body) => {
          setLobby(body);
          if (body.arenaId) router.push(`/arena/${body.arenaId}`);
        });
    }, 1500);
    return () => window.clearInterval(timer);
  }, [lobby, router]);

  async function login() {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const body = await res.json();
    setUser(body.user);
  }

  async function createLobby() {
    const res = await fetch("/api/lobby", { method: "POST" });
    if (!res.ok) {
      setError("Entre com um nome antes de criar o lobby.");
      return;
    }
    setLobby(await res.json());
  }

  async function joinLobby() {
    const res = await fetch("/api/lobby/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) {
      setError("Não foi possível entrar nesse lobby.");
      return;
    }
    setLobby(await res.json());
  }

  async function pickCharacter(character: CharacterBuild) {
    if (!lobby || !user) return;
    await fetch("/api/characters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...character, ownerId: user.id }),
    });
    const res = await fetch(`/api/lobby/${lobby.id}/character`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ characterId: character.id }),
    });
    setLobby(await res.json());
  }

  async function start() {
    if (!lobby) return;
    const res = await fetch(`/api/lobby/${lobby.id}/start`, { method: "POST" });
    const body = await res.json();
    if (body.arenaId) router.push(`/arena/${body.arenaId}`);
    else setError(body.error ?? "Não foi possível começar.");
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-3xl text-[#d4a054]">Lobby cooperativo</h1>
      <p className="mt-2 text-sm text-[#b9a48a]">
        Autenticação local por apelido, estado autoritativo no servidor e
        sincronia por SSE. Sem Supabase neste MVP: o arquivo `.data/store.json`
        guarda lobbies e arenas enquanto o processo Next estiver no ar.
      </p>
      {!user ? (
        <div className="mt-6 flex gap-2">
          <input
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
            placeholder="Seu nome na mesa"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="rounded-full bg-[#c45c26] px-4 py-2 text-white" onClick={login}>
            Entrar
          </button>
        </div>
      ) : (
        <p className="mt-4 text-sm">Conectado como {user.name}</p>
      )}
      {user && !lobby && (
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="rounded-full bg-[#c45c26] px-4 py-2 text-white" onClick={createLobby}>
            Criar lobby
          </button>
          <input
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
            placeholder="Código"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button className="rounded-full border border-[#3a2a1c] px-4 py-2" onClick={joinLobby}>
            Entrar com código
          </button>
        </div>
      )}
      {lobby && (
        <section className="mt-8 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
          <p>
            Código <strong>{lobby.code}</strong> · {lobby.playerIds.length}/3 jogadores
          </p>
          <h2 className="mt-4 text-[#d4a054]">Escolha seu personagem</h2>
          <ul className="mt-2 space-y-2">
            {characters.map((character) => (
              <li key={character.id}>
                <button
                  className="text-left text-sm hover:text-[#d4a054]"
                  onClick={() => pickCharacter(character)}
                >
                  {character.name} · {character.classId}
                  {lobby.characterIds[lobby.you] === character.id ? " (escolhido)" : ""}
                </button>
              </li>
            ))}
          </ul>
          {lobby.hostId === lobby.you && (
            <button
              className="mt-4 rounded-full bg-[#c45c26] px-4 py-2 text-white"
              onClick={start}
            >
              Começar arena
            </button>
          )}
        </section>
      )}
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
    </main>
  );
}
