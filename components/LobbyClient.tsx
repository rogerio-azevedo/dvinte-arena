"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { roomMessage, roomRequest } from "@/lib/client/lobby";
import {
  ARENA_DIFFICULTIES,
  arenaDifficultyLabel,
  DEFAULT_ARENA_DIFFICULTY,
  type ArenaDifficulty,
} from "@/lib/game/arena-difficulty";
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
  difficulty: [
    "Dificuldade",
    {
      all: "Todas",
      explorer: "Explorador",
      adventurer: "Aventureiro",
      heroic: "Heroico",
      nightmare: "Pesadelo",
    },
  ],
  status: [
    "Status",
    {
      all: "Ativas",
      open: "Aguardando",
      full: "Cheia",
      running: "Em andamento",
      paused: "Pausada",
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

function stageBadge(room: RoomSummary): string | null {
  if (room.arenaMode === "pvp") {
    return room.arenaStatus && room.arenaStatus !== "active"
      ? "PvP · finalizada"
      : "PvP";
  }
  if (room.stage == null) return null;
  const label = room.maxStage
    ? `Etapa ${room.stage}/${room.maxStage}`
    : `Etapa ${room.stage}`;
  if (room.arenaStatus === "party_lost") return `${label} · derrota`;
  if (
    room.arenaStatus === "party_won" &&
    room.maxStage &&
    room.stage >= room.maxStage
  ) {
    return `${label} · vitória`;
  }
  if (room.arenaStatus === "party_won") return `${label} vencida`;
  return label;
}

function difficultyClass(difficulty: ArenaDifficulty): string {
  switch (difficulty) {
    case "explorer":
      return styles.diffExplorer;
    case "heroic":
      return styles.diffHeroic;
    case "nightmare":
      return styles.diffNightmare;
    default:
      return styles.diffAdventurer;
  }
}

function RoomRow({
  room,
  deleting,
  onDelete,
}: {
  room: RoomSummary;
  deleting: boolean;
  onDelete: (room: RoomSummary) => void;
}) {
  const canEnter =
    room.status !== "closed" && (room.member || room.status === "open");
  const inArena = room.status === "running" || room.status === "paused";
  const onlineNow = room.onlineCount;
  const partyTotal = room.partySize ?? room.capacity;
  const badge = stageBadge(room);
  const statusClass =
    room.status === "open"
      ? styles.statusOpen
      : room.status === "paused"
        ? styles.statusPaused
        : room.status === "closed"
          ? styles.statusClosed
          : styles.statusBusy;
  const playersLabel =
    room.status === "closed"
      ? "—"
      : inArena
        ? `${onlineNow}/${partyTotal} na arena`
        : `${onlineNow}/${room.capacity} ${onlineNow === 1 ? "jogador" : "jogadores"}`;
  const enterLabel = !room.member
    ? "Entrar"
    : room.status === "paused"
      ? "Continuar"
      : "Retomar";
  return (
    <article className={styles.roomRow}>
      <div className={styles.roomInfo}>
        <div className={styles.roomTitleRow}>
          <h3 className={styles.roomName}>{room.name}</h3>
          {badge && <span className={styles.stageBadge}>{badge}</span>}
        </div>
        <p className={styles.roomMeta}>
          {room.arenaMode === "pvp"
            ? "PvP · Azul × Vermelho"
            : "Arena de Desafios"}{" "}
          ·{" "}
          {room.protected ? (
            <>
              <span aria-hidden>🔒</span> Com senha
            </>
          ) : (
            "Sem senha · Anfitrião " + room.hostAlias
          )}
        </p>
      </div>
      <span className={styles.roomDifficulty}>
        {room.arenaMode === "pvp" ? (
          <span className={styles.diffMuted}>—</span>
        ) : (
          <span
            className={`${styles.diffBadge} ${difficultyClass(room.difficulty)}`}
          >
            {arenaDifficultyLabel(room.difficulty)}
          </span>
        )}
      </span>
      <span className={styles.roomCode}>{room.code}</span>
      <span
        className={`${styles.roomPlayers} ${onlineNow === 0 ? styles.roomPlayersEmpty : ""}`}
      >
        {room.status !== "closed" && onlineNow > 0 && (
          <span className={styles.onlineDot} aria-hidden="true" />
        )}
        {playersLabel}
      </span>
      <span className={`${styles.roomStatus} ${statusClass}`}>
        {filters.status[1][room.status]}
      </span>
      <div className={styles.roomAction}>
        {canEnter && (
          <Link
            className={styles.action}
            prefetch={false}
            href={"/lobby/" + room.code}
          >
            {enterLabel}
          </Link>
        )}
        {room.isHost && (
          <button
            type="button"
            className={styles.dangerAction}
            disabled={deleting}
            aria-label={`Excluir sala ${room.name}`}
            onClick={() => onDelete(room)}
          >
            {deleting ? "Excluindo…" : "Excluir"}
          </button>
        )}
      </div>
    </article>
  );
}

function RoomList() {
  const [query, setQuery] = useState(initial);
  const [result, setResult] = useState<Directory>();
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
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
  }, [query, refreshTick]);
  function update(next: typeof query) {
    setResult(undefined);
    setError("");
    setActionError("");
    setQuery({ ...next });
    if (next.page !== query.page) document.getElementById("salas")?.focus();
  }
  async function handleDelete(room: RoomSummary) {
    if (deletingCode) return;
    const details =
      room.status === "running" || room.status === "paused"
        ? " A arena e o progresso da etapa atual serão removidos."
        : "";
    if (!window.confirm(`Excluir a sala "${room.name}"?${details}`)) return;
    setDeletingCode(room.code);
    setActionError("");
    try {
      await roomRequest<{ deleted: true; code: string }>(
        "/code/" + room.code,
        undefined,
        undefined,
        "DELETE",
      );
      const wasLastOnPage =
        result !== undefined && result.rooms.length <= 1 && page > 1;
      if (wasLastOnPage) {
        update({ ...query, page: String(page - 1) });
      } else {
        setResult((previous) =>
          previous
            ? {
                ...previous,
                rooms: previous.rooms.filter((item) => item.code !== room.code),
              }
            : previous,
        );
        setRefreshTick((tick) => tick + 1);
      }
    } catch (err) {
      setActionError(roomMessage(err));
    } finally {
      setDeletingCode(null);
    }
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
      {actionError && <p role="alert">{actionError}</p>}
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
          <div className={styles.roomList}>
            <div className={styles.roomListHeader} aria-hidden="true">
              <span>Sala</span>
              <span>Dificuldade</span>
              <span>Código</span>
              <span>Jogadores</span>
              <span>Status</span>
              <span />
            </div>
            {result.rooms.map((room) => (
              <RoomRow
                key={room.code}
                room={room}
                deleting={deletingCode === room.code}
                onDelete={(target) => void handleDelete(target)}
              />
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
  const [difficulty, setDifficulty] = useState<ArenaDifficulty>(
    DEFAULT_ARENA_DIFFICULTY,
  );
  const [locked, setLocked] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const selectedDifficulty =
    ARENA_DIFFICULTIES.find((item) => item.id === difficulty) ??
    ARENA_DIFFICULTIES[1];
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
        difficulty,
        ...(locked ? { password: fields.get("password") } : {}),
      });
      form.reset();
      setDifficulty(DEFAULT_ARENA_DIFFICULTY);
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
      <section
        aria-labelledby="arena-local-title"
        className="mb-4 flex flex-col gap-3 rounded-2xl border border-[#946a43]/65 bg-[#291d15] p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <h2 id="arena-local-title">Arena Local</h2>
          <p>Treine sozinho, selecione personagens e escolha um cenário sem criar sala multiplayer.</p>
        </div>
        <Link className={styles.primary + " w-full shrink-0 sm:w-auto"} href="/arena/local">
          Entrar na Arena Local →
        </Link>
      </section>
      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr]">
        <form className={styles.card} method="post" onSubmit={create}>
          <h2>Criar sala</h2>
          <p>Arena de Desafios · escolha nome e dificuldade</p>
          <div className="my-3 grid gap-3 sm:grid-cols-[1.35fr_1fr]">
            <label>
              Nome da sala (opcional)
              <input
                name="name"
                autoComplete="off"
                maxLength={48}
                placeholder="Ex. Guardiões do vale"
                aria-describedby="notice"
              />
            </label>
            <label>
              Dificuldade da arena
              <select
                name="difficulty"
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as ArenaDifficulty)
                }
                aria-describedby="difficulty-hint"
              >
                {ARENA_DIFFICULTIES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p id="difficulty-hint" className="mb-2">
            {selectedDifficulty.description}
          </p>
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
