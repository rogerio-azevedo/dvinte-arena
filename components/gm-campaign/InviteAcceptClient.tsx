"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CLASSES } from "@/lib/data/srd";
import { gmFetch, newIdempotencyKey } from "./client-api";

interface ClaimableRosterItem {
  id: string;
  name: string;
  classId: string;
  level: number;
  expectedPlayerAlias: string;
}

interface InvitePreview {
  valid: boolean;
  campaignTitle?: string;
  role?: "player";
  expiresAt?: string;
  claimableRoster?: ClaimableRosterItem[];
}

interface SavedCharacterItem {
  id: string;
  name: string;
  classId: string;
  level: number;
}

export function InviteAcceptClient({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [characters, setCharacters] = useState<SavedCharacterItem[]>([]);
  const [mode, setMode] = useState<"roster" | "existing" | "quick">("quick");
  const [rosterId, setRosterId] = useState("");
  const [characterId, setCharacterId] = useState("");
  const [alias, setAlias] = useState("");
  const [quickName, setQuickName] = useState("");
  const [quickClassId, setQuickClassId] = useState("fighter");
  const [quickLevel, setQuickLevel] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [inv, chars] = await Promise.all([
          gmFetch<InvitePreview>(`/api/mesa/convite/${encodeURIComponent(token)}`),
          fetch("/api/characters", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => []),
        ]);
        setPreview(inv);
        const list = Array.isArray(chars) ? (chars as SavedCharacterItem[]) : [];
        setCharacters(list);
        const openRoster = inv.claimableRoster ?? [];
        if (openRoster.length > 0) {
          setMode("roster");
          setRosterId(openRoster[0]!.id);
        } else if (list.length > 0) {
          setMode("existing");
          setCharacterId(list[0]!.id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Falha ao validar convite.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [token]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await gmFetch<{ campaignId: string }>(`/api/mesa/convite/${encodeURIComponent(token)}`, {
        method: "POST",
        json: {
          alias: alias.trim() || undefined,
          ...(mode === "roster" && rosterId
            ? { rosterId }
            : mode === "existing" && characterId
              ? { characterId }
              : {
                  quickClassId,
                  quickLevel,
                  quickName: quickName.trim() || undefined,
                }),
          idempotencyKey: newIdempotencyKey("acc"),
        },
      });
      router.push(`/mesa/${res.campaignId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível aceitar o convite.");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-sm text-[#b9a48a]">
        Verificando convite...
      </main>
    );
  }

  if (!preview?.valid) {
    return (
      <main className="mx-auto max-w-xl space-y-4 px-4 py-12">
        <div className="rounded-2xl border border-red-800/50 bg-[#221812] p-6">
          <h1 className="text-xl font-semibold text-[#f3e6d0]">Convite inválido ou expirado</h1>
          <p className="mt-2 text-sm text-[#b9a48a]">
            Peça ao mestre um novo link de convite para esta campanha.
          </p>
          <Link
            href="/mesa"
            className="mt-4 inline-block rounded-lg bg-[#3a2a1c] px-4 py-2 text-sm text-[#f3e6d0]"
          >
            Ir para minhas campanhas
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <div className="rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-[#d4a054]">Convite de mesa</p>
        <h1 className="mt-1 text-2xl font-semibold text-[#f3e6d0]">{preview.campaignTitle}</h1>
        <p className="mt-1 text-xs text-[#b9a48a]">
          Papel autorizado: <strong className="text-[#f0c36a]">Jogador</strong> · Seu herói entra
          como cópia dedicada à campanha (sua ficha global não será alterada).
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleAccept} className="mt-5 space-y-4">
          <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
            Seu apelido na mesa
            <input
              maxLength={30}
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Como o grupo te conhece"
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            {(preview.claimableRoster?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setMode("roster")}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium ${
                  mode === "roster"
                    ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                    : "border-[#3a2a1c] bg-[#16100c] text-[#b9a48a]"
                }`}
              >
                Reivindicar ficha da campanha ({preview.claimableRoster!.length})
              </button>
            )}
            {characters.length > 0 && (
              <button
                type="button"
                onClick={() => setMode("existing")}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium ${
                  mode === "existing"
                    ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                    : "border-[#3a2a1c] bg-[#16100c] text-[#b9a48a]"
                }`}
              >
                Usar herói salvo ({characters.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode("quick")}
              className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium ${
                mode === "quick"
                  ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                  : "border-[#3a2a1c] bg-[#16100c] text-[#b9a48a]"
              }`}
            >
              Criar herói rápido para a mesa
            </button>
          </div>

          {mode === "roster" && (preview.claimableRoster?.length ?? 0) > 0 ? (
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Escolha sua ficha pré-cadastrada pelo mestre
              <select
                value={rosterId}
                onChange={(e) => setRosterId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              >
                {preview.claimableRoster!.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · Nv {r.level} ({r.classId})
                    {r.expectedPlayerAlias ? ` · para ${r.expectedPlayerAlias}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : mode === "existing" && characters.length > 0 ? (
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Escolha o personagem (cópia independente para esta campanha)
              <select
                value={characterId}
                onChange={(e) => setCharacterId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              >
                {characters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} · Nv {ch.level} ({ch.classId})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a] sm:col-span-3">
                Nome do herói
                <input
                  maxLength={40}
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Deixe vazio para gerar"
                  className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a] sm:col-span-2">
                Classe
                <select
                  value={quickClassId}
                  onChange={(e) => setQuickClassId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
                >
                  {CLASSES.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Nível (1–20)
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={quickLevel}
                  onChange={(e) => setQuickLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                  className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
                />
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#c45c26] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
          >
            {submitting ? "Entrando na mesa..." : "Aceitar convite e entrar"}
          </button>
        </form>
      </div>
    </main>
  );
}
