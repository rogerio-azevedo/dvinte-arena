"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { arenaDifficultyLabel } from "@/lib/game/arena-difficulty";
import {
  SANDBOX_GLOBAL_NOTICE,
  SANDBOX_TRAINING_BADGE,
  sameHeroRef,
  type PlayableHeroRef,
  type SelectableCampaignHeroSummary,
} from "@/lib/game/arena-sandbox";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { validTeams } from "@/lib/game/pvp";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CharacterAvatar } from "./CharacterAvatar";
import { fetchPlayableCampaignHeroes } from "@/lib/client/arena-sandbox";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { getClass } from "@/lib/data/srd";
import type { FormEvent } from "react";
import type { LobbyView } from "@/lib/server/lobby-view";
import type { RoomSummary } from "@/lib/server/lobby-directory";
import { roomMessage, roomRequest, RoomRequestError } from "@/lib/client/lobby";
import { LOBBY_HEARTBEAT_MS } from "@/lib/server/lobby-presence";
import styles from "./Lobby.module.css";

function classLabel(classId: string): string {
  try {
    return getClass(classId).name;
  } catch {
    return classId;
  }
}

function countdownValue(deadline: number, now: number): number {
  const remaining = deadline - now;
  if (remaining <= 0) return 0;
  return Math.max(1, Math.min(3, Math.ceil(remaining / 1000)));
}

export function LobbyRoom({ code }: { code: string }) {
  const router = useRouter();
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [deadline, setDeadline] = useState<number | null>(null);
  const canShare = useSyncExternalStore(
    () => () => {},
    () => typeof navigator.share === "function",
    () => false,
  );
  const characters = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );

  const inviteUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/lobby/${code}`;
  }, [code]);

  const inviteText = `Bora pra arena no Dvinte! Entra no meu grupo: ${inviteUrl}`;

  const [gate, setGate] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [campaignHeroes, setCampaignHeroes] = useState<
    SelectableCampaignHeroSummary[]
  >([]);
  const [campaignSandboxEnabled, setCampaignSandboxEnabled] = useState(false);

  const receive = useCallback((body: LobbyView) => {
    setLobby((previous) =>
      previous && (previous.version > body.version || (previous.version === body.version && previous.observedAt > body.observedAt)) ? previous : body,
    );
    setGate("");
    if (body.startsInMs === undefined) {
      if (body.status === "running" && body.arenaId) {
        const received = Date.now();
        setDeadline((current) => current ?? received);
        setNow(received);
        return;
      }
      setDeadline(null);
      return;
    }
    const received = Date.now();
    setDeadline((current) => current ?? received + body.startsInMs!);
    setNow(received);
  }, []);

  useEffect(() => {
    void ensureCharacters().catch(() =>
      setError("Não foi possível carregar os personagens. Atualize a página."),
    );
    void fetchPlayableCampaignHeroes()
      .then((res) => {
        setCampaignSandboxEnabled(res.sandboxEnabled);
        setCampaignHeroes(res.campaignHeroes);
      })
      .catch(() => {
        setCampaignSandboxEnabled(false);
        setCampaignHeroes([]);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(15000),
    ]);
    async function enter() {
      if (!/^[A-Z0-9]{4}$/.test(code))
        throw new RoomRequestError("Código inválido.", 400);
      const room = await roomRequest<
        LobbyView | Pick<RoomSummary, "name" | "protected" | "status">
      >("/code/" + code, undefined, signal);
      if (controller.signal.aborted) return;
      if ("id" in room) return receive(room);
      if (room.status !== "open") {
        setError(
          room.status === "closed"
            ? "Sala encerrada."
            : room.status === "full"
              ? "Sala cheia."
              : "Partida em andamento.",
        );
        return;
      }
      if (room.protected) return setGate(room.name);
      const joined = await roomRequest<LobbyView>("/join", { code }, signal);
      if (!controller.signal.aborted) receive(joined);
    }
    void enter().catch((err) => {
      if (!controller.signal.aborted) setError(roomMessage(err));
    });
    return () => controller.abort();
  }, [code, receive]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    try {
      receive(await roomRequest<LobbyView>("/join", { code, password }));
      form.reset();
      setError(null);
    } catch (err) {
      if (
        err instanceof RoomRequestError &&
        [401, 404, 409].includes(err.status)
      )
        setGate("");
      setError(roomMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const lobbyId =
    lobby?.status === "open" || (lobby?.status === "running" && !lobby.arenaId)
      ? lobby.id
      : undefined;
  useEffect(() => {
    if (!lobbyId) return;
    let active = true;
    let pending = false;
    let delay = 3000;
    let timer: number;
    let lastPing = 0;
    const path = "/" + lobbyId;
    const source =
      typeof EventSource !== "undefined"
        ? new EventSource("/api/lobby" + path + "/stream")
        : null;
    function stop() {
      active = false;
      source?.close();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    }
    async function refresh() {
      if (!active || pending) return;
      pending = true;
      window.clearTimeout(timer);
      try {
        const ping = Date.now() - lastPing >= LOBBY_HEARTBEAT_MS;
        const data = await roomRequest<LobbyView>(ping ? path + "/presence" : path, ping ? {} : undefined);
        if (ping) lastPing = Date.now();
        if (!active) return;
        receive(data);
        setOffline(false);
        delay = 3000;
      } catch (err) {
        if (!active) return;
        if (
          err instanceof RoomRequestError &&
          [401, 404].includes(err.status)
        ) {
          stop();
          setLobby(null);
          setError(roomMessage(err));
          return;
        }
        setOffline(true);
        delay = Math.min(delay * 2, 30000);
      } finally {
        pending = false;
        if (active) timer = window.setTimeout(refresh, delay);
      }
    }
    function resume() {
      if (!document.hidden) void refresh();
    }
    if (source) {
      source.onmessage = resume;
      source.addEventListener("presence", () => {
        // Server ticks keep connected background tabs present even when
        // the browser throttles timers; a genuinely frozen tab still expires.
        if (Date.now() - lastPing >= LOBBY_HEARTBEAT_MS) void refresh();
      });
    }
    void refresh();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return stop;
  }, [lobbyId, receive]);

  const arenaId = lobby?.arenaId;

  useEffect(() => {
    if (deadline === null || !arenaId) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [deadline, arenaId]);

  useEffect(() => {
    if (deadline === null || !arenaId) return;
    if (now >= deadline) router.replace(`/arena/${arenaId}`);
  }, [now, deadline, arenaId, router]);

  async function act(
    action: "character" | "leave" | "close" | "start" | "ready" | "pvp",
    payload?: unknown,
  ) {
    if (!lobby || busy) return;
    if (
      action === "close" &&
      !window.confirm("Encerrar esta sala para todos os participantes?")
    )
      return;
    setBusy(true);
    try {
      const body =
        action === "character"
          ? { heroRef: payload as PlayableHeroRef }
          : action === "pvp"
            ? { characterId: payload }
            : {};
      const data = await roomRequest<LobbyView | { left: true }>(
        `/${lobby.id}/${action}`,
        body,
      );
      if ("left" in data) {
        setBusy(false);
        router.replace("/lobby");
        return;
      }
      receive(data);
      setError(null);
    } catch (err) {
      setError(roomMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy(kind: "code" | "link", value: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error("clipboard unavailable");
      }
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      if (!ok) {
        setManualCopy(value);
        setError("Copie o texto abaixo.");
        return;
      }
    }
    setCopied(kind);
    setManualCopy(null);
    setError(null);
    window.setTimeout(() => setCopied(null), 2000);
  }

  async function shareInvite() {
    try {
      await navigator.share({
        title: "DVinte Arena",
        text: inviteText,
        url: inviteUrl,
      });
    } catch {
      // usuário cancelou
    }
  }

  const youReady = Boolean(lobby?.you && lobby.readyIds.includes(lobby.you));
  const youSelectedRef: PlayableHeroRef | undefined =
    lobby?.yourHeroRef ??
    (lobby?.you && lobby.characterIds[lobby.you]
      ? { kind: "account-character", characterId: lobby.characterIds[lobby.you] }
      : undefined);
  const youHaveCharacter = Boolean(youSelectedRef);
  const isSandboxRoom = lobby?.progressionPolicy === "sandbox";
  const showCampaignSection =
    (campaignSandboxEnabled || lobby?.sandboxEnabled) &&
    campaignHeroes.length > 0;
  const offlineMembers = lobby?.players.filter(player => !player.online).length ?? 0;
  const waitingReady = lobby
    ? lobby.players.filter((player) => !player.ready).length
    : 0;
  const canStart = Boolean(
    lobby && lobby.players.length > 0 && waitingReady === 0 && (!lobby.pvpTeams || validTeams(lobby.playerIds, lobby.pvpTeams)),
  );
  const startHint =
    offlineMembers > 0 ? "Aguardando a reconexão dos jogadores offline" : waitingReady === 1
      ? "Aguardando 1 jogador ficar pronto"
      : waitingReady > 1
        ? `Aguardando ${waitingReady} jogadores ficarem prontos`
        : null;
  const countdown =
    deadline !== null && arenaId ? countdownValue(deadline, now) : 0;
  const slots = lobby
    ? Array.from(
        { length: lobby.maxPlayers },
        (_, index) => lobby.players[index] ?? null,
      )
    : [];

  if (gate) {
    return (
      <main className={styles.lobby}>
        <form
          className={styles.card + " mx-auto max-w-md"}
          method="post"
          onSubmit={unlock}
        >
          <span className={styles.eyebrow}>🔒 Com senha · {code}</span>
          <h1 className="mt-2 text-2xl text-[#ebbe79]">{gate}</h1>
          <label className="my-4">
            Senha da sala
            <input
              name="password"
              type="password"
              autoComplete="off"
              required
              aria-describedby="join-error"
            />
          </label>
          <p role="alert" id="join-error">
            {error}
          </p>
          <button className={styles.primary} disabled={busy}>
            {busy ? "Entrando…" : "Entrar na sala"}
          </button>
          <Link className="mt-4 py-3 text-center underline" href="/lobby">
            Voltar ao lobby
          </Link>
        </form>
      </main>
    );
  }

  if (lobby?.status === "closed") {
    return (
      <main className={styles.lobby}>
        <h1 role="status" className="text-3xl text-[#d4a054]">
          Sala encerrada
        </h1>
        <p className="mt-2">
          {lobby.name} · {lobby.code}
        </p>
        <Link href="/lobby" className="mt-5 inline-block py-3 underline">
          Voltar ao lobby
        </Link>
      </main>
    );
  }
  if (error && !lobby) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="text-3xl text-[#d4a054]">Sala indisponível</h1>
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
        <Link
          href="/lobby"
          className="mt-6 inline-block text-sm text-[#d4a054] underline"
        >
          Voltar ao lobby
        </Link>
      </main>
    );
  }

  if (!lobby) {
    return <p className="p-8 text-[#b9a48a]">Entrando na sala...</p>;
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 [overflow-wrap:anywhere] [&_button]:min-h-11 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
      <p className="text-sm uppercase tracking-[0.3em] text-[#c45c26]">
        Sala de espera · {lobby.protected ? "🔒 Com senha" : "Sem senha"}
      </p>
      {offline && <p role="status">Conexão interrompida. Reconectando…</p>}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl text-[#d4a054]">{lobby.name}</h1>
          <p className="mt-1 text-sm text-[#b9a48a]">
            {lobby.players.length}/{lobby.maxPlayers}{" "}
            {lobby.players.length === 1 ? "jogador" : "jogadores"} · escolha o
            herói e marque pronto
          </p>
        </div>
        <button
          className="rounded-2xl border border-[#3a2a1c] bg-[#221812] px-5 py-3 text-left"
          onClick={() => copy("code", lobby.code)}
        >
          <span className="block text-xs uppercase tracking-[0.2em] text-[#b9a48a]">
            Código
          </span>
          <span className="text-3xl font-semibold tracking-[0.3em] text-[#f3e6d0]">
            {lobby.code}
          </span>
          <span className="mt-1 block text-xs text-[#d4a054]">
            {copied === "code" ? "Copiado!" : "Clique para copiar"}
          </span>
        </button>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <a
          className="rounded-full bg-[#11623a] px-4 py-2 text-sm font-medium text-white"
          href={`https://wa.me/?text=${encodeURIComponent(inviteText)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp
        </a>
        {canShare && (
          <button
            className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm"
            onClick={() => void shareInvite()}
          >
            Compartilhar
          </button>
        )}
        <button
          className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm"
          onClick={() => void copy("link", inviteUrl)}
        >
          {copied === "link" ? "Copiado!" : "Copiar link"}
        </button>
      </div>
      {manualCopy && (
        <input
          className="mt-3 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm"
          readOnly
          value={manualCopy}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}

      {isSandboxRoom && (
        <section
          role="status"
          aria-label="Aviso de Arena Sandbox"
          className="mt-6 rounded-2xl border border-amber-500/45 bg-amber-950/40 p-4 text-amber-100"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-amber-200">
              Arena Sandbox
            </span>
            {lobby.mixedSandbox && (
              <span className="rounded-full border border-amber-400/35 px-2.5 py-0.5 text-xs text-amber-200">
                Sala mista · modo isolado para todos
              </span>
            )}
          </div>
          <p className="mt-2 text-sm">{SANDBOX_GLOBAL_NOTICE}</p>
        </section>
      )}
      {lobby.compositionNotice && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-[#d4a054]/40 bg-[#241911] px-4 py-3 text-sm text-[#f0d8a8]"
        >
          {lobby.compositionNotice}
        </p>
      )}

      <section className="mt-6 rounded-xl border border-[#75583e] p-4" aria-label="Modo da sala">
        <h2 className="text-lg text-[#d4a054]">
          {lobby.pvpTeams
            ? "PvP · Azul × Vermelho"
            : `Arena de Desafios · ${arenaDifficultyLabel(lobby.difficulty)}`}
        </h2>
        {lobby.hostId === lobby.you && lobby.status === "open" && (
          <button className="my-2 rounded border px-3 py-2" disabled={busy} onClick={() => void act("pvp", lobby.pvpTeams ? "off" : "on")}>{lobby.pvpTeams ? "Voltar para Arena de Desafios" : "Ativar PvP"}</button>
        )}
        {lobby.pvpTeams && <>
          <p>2 jogadores: 1×1 · 4 jogadores: 2×2 · 6 jogadores: 3×3. Todos precisam confirmar que estão prontos após mudar os times.</p>
          {lobby.hostId === lobby.you && lobby.status === "open" && (
            <div className="my-2 flex flex-wrap gap-2">
              <button className="rounded border px-3 py-2 disabled:opacity-50" disabled={busy || ![2,4,6].includes(lobby.players.length)} onClick={() => void act("pvp", "random")}>Embaralhar times</button>
              <button className="rounded border px-3 py-2 disabled:opacity-50" disabled={busy || ![2,4,6].includes(lobby.players.length)} onClick={() => void act("pvp", "balanced")}>Sortear por nível</button>
            </div>
          )}
          <ul className="mt-2 space-y-2">{lobby.players.map(player => (
            <li key={player.id}>
              <label className="flex flex-wrap items-center gap-3">{player.name}
                {lobby.hostId === lobby.you && lobby.status === "open" ? (
                  <select className="rounded border bg-[#140f0c] p-2" disabled={busy} value={lobby.pvpTeams?.[player.id] ?? ""} onChange={e => void act("pvp", { playerId: player.id, side: e.target.value })}>
                    <option value="" disabled>Sem time</option><option value="azul">Azul</option><option value="vermelho">Vermelho</option>
                  </select>
                ) : <strong>{lobby.pvpTeams?.[player.id] ?? "Sem time"}</strong>}
              </label>
            </li>
          ))}</ul>
        </>}
      </section>

      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {slots.map((player, index) =>
          player ? (
            <li
              key={player.id}
              className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg text-[#f3e6d0]">{player.name}</p>
                  <p className="mt-1 text-xs text-[#b9a48a]">
                    {player.isHost ? "Anfitrião" : "Aventureiro"}
                    {player.id === lobby.you ? " · você" : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-1 text-xs ${
                    player.ready
                      ? "bg-[#c45c26] text-white"
                      : "border border-[#3a2a1c] text-[#b9a48a]"
                  }`}
                >
                  {!player.online ? "Offline" : player.ready ? "Pronto" : "Aguardando"}
                </span>
              </div>
              <div className="mt-4">
                <p className="text-sm text-[#d4a054]">
                  {player.character
                    ? `${player.character.name} · ${
                        player.character.classesSummary ??
                        `${classLabel(player.character.classId)} ${player.character.level}`
                      }`
                    : "Escolhendo o herói..."}
                </p>
                {player.character?.sourceKind === "campaign-hero" && (
                  <p className="mt-1 text-xs text-amber-200">
                    {player.character.campaignTitle
                      ? `Campanha: ${player.character.campaignTitle} · `
                      : ""}
                    {SANDBOX_TRAINING_BADGE}
                  </p>
                )}
              </div>
            </li>
          ) : (
            <li
              key={`empty-${index}`}
              className="lobby-slot-wait rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1a120e] p-5"
            >
              <p className="text-lg text-[#b9a48a]">
                Aguardando aventureiro...
              </p>
              <p className="mt-2 text-sm text-[#6f5d4c]">
                Vaga {index + 1} livre
              </p>
            </li>
          ),
        )}
      </ul>

      <section className="mt-8 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
        <h2 className="text-[#d4a054]">Escolha seu personagem</h2>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
            Meus personagens
          </h3>
          {characters.length === 0 ? (
            <p className="mt-2 text-sm text-[#b9a48a]">
              Nenhum herói avulso ainda.{" "}
              <Link href="/characters/quick" className="text-[#d4a054] underline">
                Gere um na partida rápida
              </Link>{" "}
              ou{" "}
              <Link href="/characters/new" className="text-[#d4a054] underline">
                abra o wizard
              </Link>
              .
            </p>
          ) : (
            <ul className="mt-3 grid gap-2 md:grid-cols-2">
              {characters.map((character) => {
                const ref: PlayableHeroRef = {
                  kind: "account-character",
                  characterId: character.id,
                };
                const selected = sameHeroRef(youSelectedRef, ref);
                return (
                  <li key={character.id}>
                    <button
                      type="button"
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm ${
                        selected
                          ? "border-[#c45c26] bg-[#2a1b12] text-[#f3e6d0]"
                          : "border-[#3a2a1c] hover:border-[#c45c26]"
                      }`}
                      onClick={() => void act("character", ref)}
                      disabled={busy || lobby.status !== "open"}
                    >
                      <CharacterAvatar
                        name={character.name}
                        portrait={character.portrait}
                        characterId={character.id}
                        tokenId={character.tokenId}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {character.name}
                          {selected ? " (escolhido)" : ""}
                        </span>
                        <span className="block truncate text-xs text-[#b9a48a]">
                          {formatClassSummaryPt(character)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {showCampaignSection && (
          <div className="mt-6 border-t border-[#3a2a1c] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200">
                Personagens de campanha
              </h3>
              <span className="rounded-full border border-amber-500/35 bg-amber-950/40 px-2.5 py-0.5 text-[11px] text-amber-200">
                {SANDBOX_TRAINING_BADGE}
              </span>
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              {campaignHeroes.map((hero) => {
                const selected = sameHeroRef(youSelectedRef, hero.ref);
                const classSummary = formatClassSummaryPt({
                  classId: hero.classId,
                  level: hero.level,
                  classes: hero.classes,
                });
                return (
                  <li key={`${hero.ref.campaignId}:${hero.ref.heroId}`} className="min-w-0">
                    <button
                      type="button"
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm ${
                        selected
                          ? "border-amber-400 bg-amber-950/45 text-[#f3e6d0]"
                          : "border-[#3a2a1c] hover:border-amber-400/70"
                      }`}
                      onClick={() => void act("character", hero.ref)}
                      disabled={busy || lobby.status !== "open"}
                    >
                      <CharacterAvatar
                        name={hero.name}
                        portrait={hero.portrait}
                        tokenId={hero.tokenId}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {hero.name}
                          {selected ? " (escolhido)" : ""}
                        </span>
                        <span className="block truncate text-xs text-[#d4a054]">
                          {classSummary} · Nv {hero.level}
                        </span>
                        <span className="block truncate text-[11px] text-amber-200/85">
                          {hero.campaignTitle} · {SANDBOX_TRAINING_BADGE}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          className="rounded-full bg-[#c45c26] px-4 py-2 text-white disabled:opacity-40"
          onClick={() => void act("ready")}
          disabled={busy || !youHaveCharacter || lobby.status !== "open"}
        >
          {youReady ? "Cancelar pronto" : "Estou pronto"}
        </button>
        {lobby.hostId === lobby.you && (
          <button
            className="rounded-full bg-[#d4a054] px-4 py-2 text-[#140f0c] disabled:opacity-40"
            onClick={() => void act("start")}
            disabled={busy || !canStart || lobby.status !== "open"}
          >
            Começar arena
          </button>
        )}
        <button
          className="rounded-full border border-[#3a2a1c] px-4 py-2"
          onClick={() => void act("leave")}
          disabled={busy || lobby.status !== "open"}
        >
          Sair
        </button>
        {lobby.hostId === lobby.you && lobby.status === "open" && (
          <button
            className="rounded-full border border-[#955244] px-4 py-2 text-[#ffb4a6]"
            disabled={busy}
            onClick={() => void act("close")}
          >
            Encerrar sala
          </button>
        )}
        {lobby.hostId === lobby.you && startHint && lobby.status === "open" && (
          <p className="text-sm text-[#b9a48a]">{startHint}</p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {error}
        </p>
      )}

      {countdown > 0 && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0c0908]/90">
          <p className="text-sm uppercase tracking-[0.4em] text-[#c45c26]">
            A arena começa em
          </p>
          <p
            key={countdown}
            className="lobby-countdown mt-4 text-8xl font-semibold text-[#d4a054]"
          >
            {countdown}
          </p>
        </div>
      )}
    </main>
  );
}
