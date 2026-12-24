"use client";
import Link from "next/link";
import {
  useState,
  useEffect,
  useEffectEvent,
  useCallback,
  useRef,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { CharacterWizard } from "@/components/CharacterWizard";
import {
  EMPTY_CHARACTERS,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { roomMessage, RoomRequestError } from "@/lib/client/lobby";
import { isValidCampaignHero, PILOT_CLASS_OPTIONS } from "@/lib/campaign/party";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { OnlinePresentationCursor } from "@/lib/game/online-presentation";
import { CampaignInventory } from "@/components/campaign/CampaignInventory";
import {
  api,
  Alias,
  CoopHeroPicker,
  root,
  type Entry,
  type TableState,
  type Presence,
  type Play,
} from "./shared";
import { Battle, Journey } from "./Journey";
import s from "./coop.module.css";

export function Table({ id }: { id: string }) {
  const path = "/" + encodeURIComponent(id);
  const [entry, identify] = useState<Entry | null>();
  const [state, set] = useState<TableState>();
  const [pulse, update] = useState<Presence>();
  const [requestId, requested] = useState("");
  const [error, fail] = useState("");
  const [offline, disconnect] = useState(false);
  const [busy, lock] = useState(false);
  const [group, show] = useState(false);
  const [heroMode, setHeroMode] = useState<"character" | "class">("class");
  const [modeTouched, setModeTouched] = useState(false);
  const [characterId, setCharacterId] = useState("");
  const [classId, setClassId] = useState("fighter");
  const [wizardOpen, setWizardOpen] = useState(false);
  const active = useRef(false);
  const generation = useRef(0);
  const presentation = useRef(new OnlinePresentationCursor());
  const [presentationEpoch, setPresentationEpoch] = useState(0);
  const characters = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );
  const validCharacters = characters.filter(isValidCampaignHero);
  const effectiveMode: "character" | "class" = modeTouched
    ? heroMode
    : validCharacters.length > 0
      ? "character"
      : "class";
  const effectiveCharacterId =
    validCharacters.find((c) => c.id === characterId)?.id ??
    validCharacters[0]?.id ??
    "";

  useEffect(() => {
    if (entry?.inviteId) void refreshCharacters();
  }, [entry?.inviteId]);
  const refresh = useCallback(async () => {
    const tick = ++generation.current;
    try {
      const mine = (await api<Entry[]>("")).find((e) => e.id === id);
      const data =
        mine && !mine.inviteId && (!mine.sessionId || mine.joined)
          ? await api<TableState>(path)
          : undefined;
      if (tick !== generation.current) return;
      identify(mine ?? null);
      if (data) {
        const next = presentation.current.accept(data.revision, document.hidden);
        setPresentationEpoch(next.epoch);
      } else presentation.current.suspend();
      set((last) =>
        data && last && (last.revision > data.revision || (last.revision === data.revision && last.you === data.you))
          ? last
          : data,
      );
      disconnect(false);
    } catch (e) {
      if (tick !== generation.current) return;
      presentation.current.suspend();
      if (e instanceof RoomRequestError) {
        set(undefined);
        identify(undefined);
        fail(roomMessage(e));
      }
      disconnect(!(e instanceof RoomRequestError));
    }
  }, [id, path]);
  const admitted = !!state;
  useEffect(() => {
    const load = () => void refresh();
    load();
    const suspend = () => presentation.current.suspend();
    const resume = () => {
      suspend();
      if (!document.hidden) load();
    };
    window.addEventListener("online", resume);
    window.addEventListener("offline", suspend);
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(load, admitted ? 30000 : 4000);
    return () => {
      clearInterval(timer);
      suspend();
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", suspend);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh, admitted]);
  const revision = state?.revision;
  const sessionId = state?.session?.id ?? null;
  const newer = useEffectEvent((version: number) => version > (revision ?? 0));
  useEffect(() => {
    if (!admitted) return;
    let alive = true;
    const stream = new EventSource("/api/coop" + path + "/stream");
    stream.onmessage = (e) => {
      if (alive && newer(Number(e.data))) void refresh();
    };
    stream.onerror = () => {
      if (alive) void refresh();
    };
    async function ping() {
      try {
        const data = await api<Presence>(path, { type: "presence", sessionId });
        if (!alive) return;
        if (newer(data.revision)) {
          void refresh();
          return;
        }
        update(data);
        disconnect(false);
      } catch {
        if (alive) void refresh();
      }
    }
    void ping();
    const timer = setInterval(ping, 8000);
    return () => {
      alive = false;
      stream.close();
      clearInterval(timer);
    };
  }, [path, refresh, admitted, sessionId]);
  async function send(body: object) {
    if (active.current) return;
    active.current = true;
    lock(true);
    fail("");
    try {
      const result = await api<{ requestId?: string }>(path, body);
      if (result.requestId) requested(result.requestId);
    } catch (e) {
      fail(roomMessage(e));
    } finally {
      await refresh();
      lock(false);
      active.current = false;
    }
  }
  const play: Play = async (command) => {
    if (!entry) return;
    if (command.type === "start" || command.type === "retry") show(false);
    await send({
      command,
      key: crypto.randomUUID(),
      sessionId: state ? sessionId : entry.sessionId,
      expectedRevision: revision ?? entry.revision,
    });
  };
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    if (entry?.inviteId) {
      if (effectiveMode === "character") {
        if (!effectiveCharacterId) {
          fail("Crie um personagem no wizard ou escolha uma classe para continuar.");
          return;
        }
        void play({
          type: "accept",
          inviteId: entry.inviteId,
          characterId: effectiveCharacterId,
        });
      } else {
        void play({
          type: "accept",
          inviteId: entry.inviteId,
          classId,
        });
      }
    } else void send({ type: "request", alias: fields.get("alias") });
  }
  const member = state?.members.find((m) => m.userId === state.you);
  const admin = !!state && (state.ownerId === state.you || !!member?.cohost);
  const message = offline
    ? "Sincronização interrompida. Tentando reconectar…"
    : error;
  const combat = state?.session && state.progress.activeCombat;
  if (wizardOpen && !state && entry?.inviteId)
    return (
      <main className={s.page}>
        <CharacterWizard
          submitLabel="Salvar e escolher herói"
          contextHint="O herói será salvo em Meus personagens e selecionado para aceitar este convite."
          onCancel={() => setWizardOpen(false)}
          onComplete={({ build }) => {
            setModeTouched(true);
            setHeroMode("character");
            setCharacterId(build.id);
            setWizardOpen(false);
            fail("");
          }}
        />
      </main>
    );
  if (state && combat && !group)
    return (
      <>
        {message && (
          <button className={s.error} onClick={() => show(true)}>
            {message} · Grupo
          </button>
        )}
        <Battle
          key={`${state.session?.id}:${state.progress.checkpoint?.encounterId ?? "ch1"}:${state.progress.checkpoint?.attempt ?? 1}:${presentationEpoch}`}
          state={state}
          play={play}
          admin={admin}
          busy={busy || offline}
          exit={() => show(true)}
        />
      </>
    );
  return (
    <main className={s.page}>
      <nav>
        <Link href={root}>← Minhas campanhas</Link>
        {state && (
          <span data-testid="revision">Salvo · rev. {state.revision}</span>
        )}
      </nav>
      <header>
        <small>
          Valdória · {state?.session ? "Sessão aberta" : "Mesa privada"}
        </small>
        <h1>{state?.title ?? entry?.title ?? "Campanha cooperativa"}</h1>
        {state && (
          <p>
            {
              DIFFICULTIES.find(
                (d) => d.id === state.progress.settings?.difficulty,
              )?.label
            }{" "}
            · {state.party.length} em campo ·{" "}
            {state.hero
              ? state.hero.name +
                " · nível " +
                state.hero.level +
                " · " +
                state.hero.xp +
                " XP"
              : "Aguardando formação"}
          </p>
        )}
        {message && <p role="alert">{message}</p>}
      </header>
      {!state ? (
        <form className={s.card} onSubmit={submit}>
          {entry === undefined ? (
            <p>Sincronizando…</p>
          ) : !entry ? (
            requestId ? (
              <p>
                Pedido enviado. Confirme o código {requestId.slice(0, 8)} com o
                anfitrião e aguarde a aprovação. O pedido vale por 24 horas.
                <button
                  type="button"
                  className={s.muted}
                  onClick={() => requested("")}
                >
                  Rever pedido
                </button>
              </p>
            ) : (
              <>
                <p>
                  O anfitrião precisa aprovar sua entrada. O link por si só não
                  dá acesso à mesa.
                </p>
                <Alias />
                <button disabled={busy}>Pedir entrada</button>
              </>
            )
          ) : entry.inviteId ? (
            <>
              <p>
                Entrada aprovada. Escolha um de seus personagens, crie um no
                wizard ou selecione uma classe para gerar um herói permanente.
                Novos heróis entram entre encontros, sem prêmios anteriores.
              </p>
              <CoopHeroPicker
                characters={validCharacters}
                mode={effectiveMode}
                characterId={effectiveCharacterId}
                classId={classId}
                disabled={busy}
                onModeChange={(nextMode) => {
                  setModeTouched(true);
                  setHeroMode(nextMode);
                }}
                onCharacterChange={(hero) => {
                  setModeTouched(true);
                  setHeroMode("character");
                  setCharacterId(hero.id);
                }}
                onClassChange={setClassId}
                onOpenWizard={() => {
                  fail("");
                  setWizardOpen(true);
                }}
              />
              <button
                disabled={
                  busy ||
                  (effectiveMode === "character" && !effectiveCharacterId)
                }
              >
                Aceitar convite
              </button>
            </>
          ) : (
            <button
              disabled={busy}
              type="button"
              onClick={() => play({ type: "join" })}
            >
              Entrar na sessão
            </button>
          )}
        </form>
      ) : (
        <div className={s.columns}>
          <section className={s.card}>
            {!state.session ? (
              <>
                <h2>Progresso salvo</h2>
                <p>
                  {state.progress.activeCombat
                    ? "O combate continuará do mesmo turno."
                    : "A sessão pode ser aberta pelo anfitrião ou por um coanfitrião."}
                </p>
                {admin && (
                  <button
                    disabled={busy}
                    onClick={() => play({ type: "open" })}
                  >
                    Abrir sessão
                  </button>
                )}
              </>
            ) : combat ? (
              <>
                <h2>Encontro em andamento</h2>
                <button onClick={() => show(false)}>Voltar ao combate</button>
                {admin && combat.status === "active" && (
                  <>
                    <p>
                      Quando o responsável pelo turno ou reação estiver ausente
                      por 90 segundos, o anfitrião poderá passar a vez dele.
                    </p>
                    <button
                      className={s.muted}
                      disabled={busy}
                      onClick={() => play({ type: "pass" })}
                    >
                      Passar vez do ausente
                    </button>
                  </>
                )}
              </>
            ) : (
              <Journey
                state={state}
                admin={admin}
                play={play}
                busy={busy || offline}
              />
            )}
            {state.session &&
              !combat &&
              state.hero &&
              state.party.some((h) => h.ownerId === state.you) && (
                <CampaignInventory
                  party={[state.hero]}
                  error={message || null}
                  onChange={(_, equipment) =>
                    play({ type: "equipment", equipment })
                  }
                  onChangeToken={(_, tokenId) =>
                    play({ type: "token", tokenId })
                  }
                />
              )}
          </section>
          <Group
            state={state}
            admin={admin}
            play={play}
            busy={busy || offline}
            pulse={pulse}
          />
        </div>
      )}
    </main>
  );
}

function Group({
  state,
  admin,
  play,
  busy,
  pulse,
}: {
  state: TableState;
  admin: boolean;
  play: Play;
  busy: boolean;
  pulse?: Presence;
}) {
  const [link, share] = useState("");
  const [copied, mark] = useState(false);
  const editing =
    admin &&
    state.session &&
    !state.progress.activeCombat &&
    !state.progress.checkpoint;
  async function copy() {
    const url = location.origin + root + "/" + state.id;
    share(url);
    try {
      await navigator.clipboard.writeText(url);
      mark(true);
    } catch {
      mark(false);
    }
  }
  return (
    <section className={s.card}>
      <h2>Grupo</h2>
      {admin && (
        <>
          <button className={s.muted} onClick={copy}>
            {copied ? "Link copiado" : "Copiar link de convite"}
          </button>
          {link && (
            <input
              aria-label="Link de convite"
              value={link}
              readOnly
              onFocus={(e) => e.target.select()}
            />
          )}
          {pulse?.pending
            .filter(
              (p) =>
                pulse.revision === state.revision &&
                !state.members.some((m) => m.userId === p.userId),
            )
            .map(
              (p) =>
                p.requestId && (
                  <div key={p.requestId}>
                    <p>
                      Confirme com {p.alias} o código {p.requestId.slice(0, 8)}{" "}
                      antes de aprovar.
                    </p>
                    <div className={s.row}>
                      {p.approved ? (
                        <span>Aguardando aceite</span>
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() =>
                            play({
                              type: "invite",
                              userId: p.userId,
                              requestId: p.requestId!,
                            })
                          }
                        >
                          Aprovar {p.alias}
                        </button>
                      )}
                      <button
                        className={s.muted}
                        disabled={busy}
                        onClick={() =>
                          play({
                            type: "revoke",
                            userId: p.userId,
                            requestId: p.requestId!,
                          })
                        }
                      >
                        Recusar
                      </button>
                    </div>
                  </div>
                ),
            )}
        </>
      )}
      <p>
        {editing
          ? "Escolha até seis participantes da sessão e confirme a formação."
          : "A formação só muda entre encontros, com a sessão aberta."}
      </p>
      <form
        key={state.revision}
        onSubmit={(e) => {
          e.preventDefault();
          void play({
            type: "roster",
            userIds: new FormData(e.currentTarget)
              .getAll("members")
              .map(String),
          });
        }}
      >
        {state.members.map((m) => {
          const hero = state.party.find((h) => h.ownerId === m.userId);
          const joined = state.session?.participants.includes(m.userId);
          const owner = m.userId === state.ownerId;
          const role = owner
            ? " · anfitrião"
            : m.cohost
              ? " · coanfitrião"
              : "";
          return (
            <div key={m.userId} className={s.entry}>
              <label className={s.check}>
                {editing && (
                  <input
                    type="checkbox"
                    name="members"
                    value={m.userId}
                    disabled={!joined}
                    defaultChecked={!!hero && joined}
                  />
                )}
                <span>
                  <strong>
                    {m.alias ?? "Jogador " + m.userId.slice(0, 6)}
                    {m.userId === state.you ? " (você)" : ""}
                  </strong>
                  {role}
                  <br />
                  {hero
                    ? hero.name + " · nv. " + hero.level
                    : m.heroName
                      ? m.heroName + " · nv. " + (m.heroLevel ?? 1) + " · reserva"
                      : PILOT_CLASS_OPTIONS.find((c) => c.id === m.classId)
                          ?.label + " · reserva"}
                  {state.session &&
                    (pulse?.online.includes(m.userId)
                      ? " · online"
                      : joined
                        ? " · na sessão"
                        : " · fora")}
                </span>
              </label>
              {state.you === state.ownerId && !owner && (
                <button
                  disabled={busy}
                  type="button"
                  className={s.muted}
                  onClick={() =>
                    play({
                      type: "delegate",
                      userId: m.userId,
                      cohost: !m.cohost,
                    })
                  }
                >
                  {m.cohost ? "Retirar função" : "Tornar coanfitrião"}
                </button>
              )}
            </div>
          );
        })}
        {editing && <button disabled={busy}>Confirmar formação</button>}
      </form>
      {admin && state.session && (
        <button
          disabled={busy}
          className={s.muted}
          onClick={() => play({ type: "close" })}
        >
          Salvar e encerrar sessão
        </button>
      )}
    </section>
  );
}
