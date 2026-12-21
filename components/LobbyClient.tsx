"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LobbyClient() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function createLobby() {
    const res = await fetch("/api/lobby", { method: "POST" });
    if (!res.ok) {
      setError("Entre na sua conta antes de criar o lobby.");
      return;
    }
    const lobby = (await res.json()) as { code: string };
    router.push(`/lobby/${lobby.code}`);
  }

  async function joinLobby() {
    const res = await fetch("/api/lobby/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body.error ?? "Não foi possível entrar nesse lobby.");
      return;
    }
    router.push(`/lobby/${body.code}`);
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <p className="text-sm uppercase tracking-[0.3em] text-[#c45c26]">Cooperativo</p>
      <h1 className="mt-3 text-3xl text-[#d4a054]">Lobby da arena</h1>
      <p className="mt-2 text-sm text-[#b9a48a]">
        Crie uma sala, mande o convite no WhatsApp e esperem juntos até todo mundo estar pronto.
      </p>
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
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
    </main>
  );
}
