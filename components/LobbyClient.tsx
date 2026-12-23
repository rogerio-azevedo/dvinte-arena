"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { roomMessage, roomRequest } from "@/lib/client/lobby";
import type { Directory, RoomSummary } from "@/lib/server/lobby-directory";
import styles from "./Lobby.module.css";

const filters = {
  mode: [
    "Modalidade",
    {
      all: "Todas",
      arena: "Arena de Desafios",
      coop: "Campanha cooperativa",
    },
  ],
  difficulty: ["Dificuldade", { all: "Todas", standard: "Padrão da arena" }],
  status: [
    "Status",
    {
      all: "Todos",
      open: "Aguardando",
      full: "Cheia",
      running: "Em andamento",
      closed: "Encerrada",
    },
  ],
  occupancy: [
    "Ocupação",
    { all: "Qualquer", available: "Com vagas para entrar", full: "Sem vagas" },
  ],
} as const;
const initial = {
  mode: "all",
  difficulty: "all",
  status: "all",
  occupancy: "all",
  page: "1",
};

function RoomCard({ room }: { room: RoomSummary }) {
  const canEnter =
    room.status !== "closed" && (room.member || room.status === "open");
  return (
    <article className={styles.card}>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span
          className={
            room.status === "open" ? "text-[#9cd5aa]" : "text-[#d4a054]"
          }
        >
          {filters.status[1][room.status]}
        </span>
        <span>
          {room.onlineCount !== null && room.onlineCount !== undefined && <>{room.onlineCount} online · </>}{room.occupancy}/{room.capacity} vagas ocupadas
        </span>
      </div>
      <h3 className="mt-4 text-xl">{room.name}</h3>
      <p>Arena de Desafios · Padrão da arena</p>
      <p className="mb-5">
        {room.protected ? (
          <>
            <span aria-hidden>🔒</span> Com senha
          </>
        ) : (
          "Sem senha · Anfitrião " + room.hostAlias
        )}
      </p>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#483425] pt-3">
        <span className="font-mono tracking-[.2em] text-[#ebbe79]">
          {room.code}
        </span>
        {canEnter && (
          <Link
            className={styles.action}
            prefetch={false}
            href={"/lobby/" + room.code}
          >
            {room.member ? "Retomar" : "Entrar"}
          </Link>
        )}
      </div>
    </article>
  );
}

function RoomList() {
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<Directory>();
  const [error, setError] = useState("");
  const page = Number(query.page);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
      try {
        const data = await roomRequest<Directory>("?" + new URLSearchParams(query), undefined, signal);
        if (!controller.signal.aborted) { setResult(data); setError(""); }
      } catch (err) {
        if (!controller.signal.aborted) setError(roomMessage(err));
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 20_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [query]);
  function update(next: typeof query) {
    setResult(undefined);
    setError("");
    setQuery({ ...next });
    if (next.page !== query.page) document.getElementById("salas")?.focus();
  }
  return (
    <section className="mt-9">
      <div className="flex items-center justify-between gap-2">
        <h2 id="salas" tabIndex={-1}>
          Lista de salas
        </h2>
        <button
          type="button"
          className={styles.action}
          onClick={() => update(query)}
        >
          Atualizar
        </button>
      </div>
      <div className="my-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Object.entries(filters).map(([key, [label, options]]) => (
          <label key={key}>
            {label}
            <select
              value={query[key as keyof typeof filters]}
              onChange={(e) =>
                update({ ...query, [key]: e.target.value, page: "1" })
              }
            >
              {Object.entries(options).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div aria-live="polite">
        {error ? (
          <p role="alert">{error}</p>
        ) : !result ? (
          <p>Buscando salas…</p>
        ) : !result.rooms.length ? (
          <p>
            {query.mode === "coop" ? (
              <Link className={styles.action} href="/lobby/campanhas">
                Abrir minhas campanhas privadas
              </Link>
            ) : (
              "Nenhuma sala para esses filtros."
            )}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.rooms.map((room) => (
              <RoomCard key={room.code} room={room} />
            ))}
          </div>
        )}
      </div>
      {(page > 1 || result?.hasNext) && (
        <nav
          aria-label="Páginas de salas"
          className="my-5 flex items-center justify-center gap-3"
        >
          <button
            className={styles.action}
            disabled={page <= 1}
            onClick={() => update({ ...query, page: String(page - 1) })}
          >
            Anterior
          </button>
          <span>Página {page}</span>
          <button
            className={styles.action}
            disabled={!result?.hasNext}
            onClick={() => update({ ...query, page: String(page + 1) })}
          >
            Próxima
          </button>
        </nav>
      )}
    </section>
  );
}

export function LobbyClient({
  passwordsEnabled = false,
}: {
  passwordsEnabled?: boolean;
}) {
  const router = useRouter();
  const [locked, setLocked] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError("");
    const form = event.currentTarget;
    const fields = new FormData(form);
    try {
      const room = await roomRequest<{ code: string }>("", {
        mode: "arena",
        name: fields.get("name"),
        ...(locked ? { password: fields.get("password") } : {}),
      });
      form.reset();
      setLocked(false);
      setCreating(false);
      router.push("/lobby/" + room.code);
    } catch (err) {
      setError(roomMessage(err));
      setCreating(false);
    }
  }
  return (
    <main className={styles.lobby}>
      <div className="flex items-center justify-between">
        <span className={styles.eyebrow}>Multiplayer</span>
        <a className="py-3 text-sm underline md:hidden" href="#salas">
          Ver salas ↓
        </a>
      </div>
      <h1 className="mb-6 mt-1 text-3xl text-[#ebbe79] sm:text-4xl">
        Lobby da arena
      </h1>
      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr]">
        <form className={styles.card} method="post" onSubmit={create}>
          <h2>Criar sala</h2>
          <p>Arena de Desafios · Padrão da arena</p>
          <label className="my-3">
            Nome da sala (opcional)
            <input
              name="name"
              autoComplete="off"
              maxLength={48}
              placeholder="Ex. Guardiões do vale"
              aria-describedby="notice"
            />
          </label>
          <p id="notice">
            A sala e o nome aparecem para quem tem conta, mesmo com senha. Evite
            dados pessoais e segredos.
          </p>
          {passwordsEnabled && (
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                checked={locked}
                onChange={(event) => setLocked(event.target.checked)}
              />
              Exigir senha
            </label>
          )}
          {locked && (
            <label className="mb-4">
              Senha da sala
              <input
                autoComplete="new-password"
                name="password"
                type="password"
                required
                minLength={6}
                aria-describedby="requirements"
              />
              <span id="requirements">
                6 a 64 caracteres, até 128 bytes, sem caracteres de controle.
              </span>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className={styles.primary} disabled={creating}>
            {creating ? "Criando…" : "Criar sala"}
          </button>
        </form>
        <form
          className={styles.card}
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(
              new FormData(e.currentTarget).get("code"),
            ).toUpperCase();
            router.push("/lobby/" + code);
          }}
        >
          <h2>Entrar com código</h2>
          <label className="my-4">
            Código do convite
            <input
              className="uppercase tracking-[.25em]"
              name="code"
              required
              pattern="[0-9A-Za-z]{4}"
              title="Quatro letras ou números"
              maxLength={4}
              autoComplete="off"
              placeholder="ABCD"
            />
          </label>
          <button className={styles.action + " md:mb-6"}>
            Entrar com código
          </button>
          <p className="mt-6 border-t border-[#483425] pt-4 md:mt-auto">
            <Link className={styles.action} href="/lobby/campanhas">
              Campanha cooperativa →
            </Link>
          </p>
        </form>
      </div>
      <RoomList />
    </main>
  );
}
