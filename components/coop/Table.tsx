"use client";
import Link from "next/link";
import { STORY_COOP } from "@/components/campaign/StoryModeHeader";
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
import { getCampaignChapter } from "@/lib/campaign/valdoria";
import { OnlinePresentationCursor } from "@/lib/game/online-presentation";
import { CampaignCampScene } from "@/components/campaign/CampaignCampScene";
import { DynamicCampPanel } from "@/components/campaign/DynamicCampPanel";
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
  const stateRef = useRef<TableState | undefined>(undefined);
  const entryRef = useRef<Entry | null | undefined>(undefined);
  useEffect(() => {
    stateRef.current = state;
    entryRef.current = entry;
  }, [state, entry]);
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
      let data: TableState | undefined;
      if (stateRef.current) {
        try {
          data = await api<TableState>(path);
        } catch (err) {
          if (err instanceof RoomRequestError && err.status === 404) {
            const mine = (await api<Entry[]>("")).find((e) => e.id === id);
            if (tick !== generation.current) return;
            identify(mine ?? null);
            presentation.current.suspend();
            set(undefined);
            disconnect(false);
            return;
          }
          throw err;
        }
      } else {
        const mine = (await api<Entry[]>("")).find((e) => e.id === id);
        data =
          mine && !mine.inviteId && (!mine.sessionId || mine.joined)
            ? await api<TableState>(path)
            : undefined;
        if (tick !== generation.current) return;
        identify(mine ?? null);
      }
      if (tick !== generation.current) return;
      if (data) {
        const next = presentation.current.accept(data.revision, document.hidden);
        setPresentationEpoch(next.epoch);
      } else presentation.current.suspend();
      set((last) => {
        const resolved =
          data && last && (last.revision > data.revision || (last.revision === data.revision && last.you === data.you))
            ? last
            : data;
        stateRef.current = resolved;
        return resolved;
      });
      disconnect(false);
    } catch (e) {
      if (tick !== generation.current) return;
      presentation.current.suspend();
      if (e instanceof RoomRequestError) {
        set(undefined);
        stateRef.current = undefined;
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
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => fail(""), 6000);
    return () => window.clearTimeout(timer);
  }, [error]);
  async function send(body: object, opts?: { retryLightOnConflict?: () => object | null }) {
    if (active.current) return;
    active.current = true;
    lock(true);
    fail("");
    try {
      const result = await api<{ requestId?: string }>(path, body);
      if (result.requestId) requested(result.requestId);
    } catch (e) {
      if (
        opts?.retryLightOnConflict &&
        e instanceof RoomRequestError &&
        e.status === 409
      ) {
        await refresh();
        const retryBody = opts.retryLightOnConflict();
        if (retryBody) {
          try {
            await api(path, retryBody);
          } catch (retryErr) {
            fail(roomMessage(retryErr));
          }
        } else {
          fail(roomMessage(e));
        }
      } else {
        fail(roomMessage(e));
      }
    } finally {
      await refresh();
      lock(false);
      active.current = false;
    }
  }
  const play: Play = async (command) => {
    const currentEntry = entryRef.current;
    const currentState = stateRef.current;
    if (!currentEntry && !currentState) return;
    if (command.type === "start" || command.type === "retry") show(false);
    const buildBody = () => {
      const s = stateRef.current;
      const e = entryRef.current;
      const expected = s?.revision ?? e?.revision;
      if (!expected) return null;
      return {
        command,
        key: crypto.randomUUID(),
        sessionId: s ? (s.session?.id ?? null) : (e?.sessionId ?? null),
        expectedRevision: expected,
      };
    };
    const payload = buildBody();
    if (!payload) return;
    const isRollAction =
      command.type === "dcamp-resolve-roll" ||
      ((command.type === "act" || command.type === "dcamp-act") &&
        (command.action.type === "resolve-roll" ||
          command.action.type === "resolve-rolls-batch"));
    await send(
      payload,
      command.type === "light" || isRollAction
        ? { retryLightOnConflict: buildBody }
        : undefined,
    );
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
  const activeChapter = state ? getCampaignChapter(state.progress.activeChapterId) : undefined;
  const activeStage =
    state && activeChapter?.journey
      ? activeChapter.journey.stages.find(
          (st) => st.id === state.progress.journeys?.[activeChapter.id]?.stageId,
        )
      : undefined;
  const activeCampStage =
    state?.session &&
    !combat &&
    state.progress.phase === "chapter_scene" &&
    activeStage?.kind === "camp" &&
    state.progress.activeCamp
      ? activeStage
      : null;
  const myHero = state?.party.find((h) => h.ownerId === state.you) ?? null;
  if (state?.session && state.progress.dynamicCamp && !group) {
    const fullSaveForCamp = {
      ...state.progress,
      mode: "local-pilot" as const,
      revision: state.revision,
      party: state.party,
    };
    return (
      <DynamicCampPanel
        mode="coop"
        save={fullSaveForCamp}
        camp={state.progress.dynamicCamp}
        you={state.you}
        controlledHeroId={myHero?.id ?? null}
        canLead={admin}
        busy={busy || offline}
        error={message || null}
        externalCombatVision={state.combatVision ?? null}
        currentActorHidden={Boolean(state.currentActorHidden)}
        onUpdatePlan={(patch) => void play({ type: "dcamp-plan", patch })}
        onToggleReady={(ready) => void play({ type: "dcamp-ready", ready })}
        onConfirmNight={() => void play({ type: "dcamp-confirm" })}
        onWatchCheck={(_heroId, skillId) => void play({ type: "dcamp-watch-check", skillId })}
        onChooseResolution={(choiceId) => void play({ type: "dcamp-choice", choiceId })}
        onResolveCampRoll={(req) =>
          void play({
            type: "dcamp-resolve-roll",
            rollRequestId: req.id,
            expectedRollVersion: req.version,
          })
        }
        onExpireCampRolls={() => void refresh()}
        onNightCombatAction={(action) => void play({ type: "dcamp-act", action })}
        onRetryNightCombat={() => void play({ type: "dcamp-retry" })}
        onAcceptDefeat={() => void play({ type: "dcamp-accept-defeat" })}
        onResumeRest={() => void play({ type: "dcamp-resume-rest" })}
        onCloseCamp={() => void play({ type: "dcamp-close" })}
        onPrepareAction={(action) => void play({ type: "prepare-action", action })}
        grimoireSyncPreviews={
          state.grimoireSyncPreview
            ? { [state.grimoireSyncPreview.heroId]: state.grimoireSyncPreview }
            : undefined
        }
        onSyncGrimoire={(_heroId, expectedSourceRevision) =>
          void play({ type: "sync-grimoire", expectedSourceRevision })
        }
        onRefreshGrimoirePreview={() => void refresh()}
      />
    );
  }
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
        {state.grimoireSyncPreview?.combatNoticePt && combat.status === "active" && (
          <div
            role="status"
            className="fixed left-1/2 top-14 z-50 max-w-xl -translate-x-1/2 rounded-full border border-sky-500/45 bg-[#121922]/95 px-4 py-1.5 text-center text-[11px] text-sky-100 shadow-xl backdrop-blur-sm"
          >
            📖 {state.grimoireSyncPreview.combatNoticePt}
          </div>
        )}
        {message && (
          <div
            role="alert"
            className="fixed left-4 top-14 z-50 flex max-w-md items-center gap-2 rounded-xl border border-[#e08a7a]/50 bg-[#2a120f]/95 px-3.5 py-2 text-xs text-[#ffe2db] shadow-2xl backdrop-blur-md"
          >
            <span className="flex-1">{message}</span>
            <button
              type="button"
              onClick={() => show(true)}
              className="shrink-0 rounded-full border border-[#d4a054]/40 px-2 py-0.5 text-[11px] text-[#f0c36a] hover:border-[#d4a054]"
            >
              Grupo
            </button>
            <button
              type="button"
              onClick={() => fail("")}
              aria-label="Fechar aviso"
              className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-xs text-[#ffe2db] hover:bg-white/20"
            >
              ×
            </button>
          </div>
        )}
        <Battle
          key={`${state.session?.id}:${state.progress.checkpoint?.encounterId ?? "ch1"}:${state.progress.checkpoint?.attempt ?? 1}:${state.progress.postCombat?.secondaryEncounter?.id ?? "main"}:${state.progress.postCombat?.secondaryEncounter?.attempt ?? 0}`}
          state={state}
          play={play}
          admin={admin}
          busy={busy || offline}
          onlineUserIds={pulse?.online}
          presentationEpoch={presentationEpoch}
          onRefresh={() => void refresh()}
          exit={() => show(true)}
        />
      </>
    );
  if (state && activeCampStage && activeChapter && state.progress.activeCamp && !group) {
    const diceStylesByUserId = Object.fromEntries(
      state.members.map((m) => [m.userId, m.diceStyle ?? null]),
    );
    return (
      <CampaignCampScene
        mode="coop"
        chapter={activeChapter}
        stage={activeCampStage}
        camp={state.progress.activeCamp}
        party={state.party}
        companions={state.progress.companions}
        you={state.you}
        diceStylesByUserId={diceStylesByUserId}
        controlledHeroId={myHero?.id ?? null}
        canLead={admin}
        externalVision={state.campVision ?? null}
        externalCue={state.campCue ?? null}
        externalLightIds={state.activeLightIds}
        presentationEpoch={presentationEpoch}
        busy={busy || offline}
        error={message || null}
        exitLabel="Grupo"
        onExit={() => show(true)}
        onMoveHero={(_heroId, destination) => void play({ type: "camp-move", destination })}
        onSetStance={(_heroId, stance) => void play({ type: "camp-stance", stance })}
        onToggleLight={(_heroId, itemId, active) =>
          void play({ type: "camp-light", itemId, active })
        }
        onStartNightWatch={() => void play({ type: "camp-watch" })}
        onPerceive={({ skillId, stimulusChoiceId, accessibleBypass }) =>
          void play({
            type: "camp-perceive",
            skillId,
            ...(stimulusChoiceId ? { stimulusChoiceId } : {}),
            ...(accessibleBypass ? { accessibleBypass } : {}),
          })
        }
        onIgnoreCue={() => void play({ type: "camp-ignore-cue" })}
        onStartCombat={() => void play({ type: "start" })}
        onEvade={() => void play({ type: "camp-evade" })}
      />
    );
  }
  return (
    <main className={s.page}>
      <nav>
        <Link href={STORY_COOP}>← Minhas aventuras cooperativas</Link>
        {state && (
          <span data-testid="revision">Salvo · rev. {state.revision}</span>
        )}
      </nav>
      <header>
        <small>
          História Cooperativa · {state?.session ? "Sessão aberta" : "Aventura privada"}
        </small>
        <h1>{state?.title ?? entry?.title ?? "Aventura cooperativa"}</h1>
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
                  dá acesso à aventura.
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
                <h2>
                  {state.progress.postCombat?.secondaryEncounter?.status === "active" ||
                  state.progress.postCombat?.secondaryEncounter?.status === "defeated"
                    ? "Emboscada do Cofre em andamento"
                    : combat.status === "party_won" && state.progress.postCombat?.active
                      ? "Exploração pós-combate em andamento"
                      : "Encontro em andamento"}
                </h2>
                <button onClick={() => show(false)}>
                  {combat.status === "party_won" && state.progress.postCombat?.active
                    ? "Voltar à exploração"
                    : "Voltar ao combate"}
                </button>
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
            ) : activeCampStage ? (
              <>
                <h2>Acampamento antes da ponte</h2>
                <p>O grupo está reunido na clareira da fogueira. Volte ao tabuleiro 3D para ajustar postura, posição e vigília.</p>
                <button onClick={() => show(false)}>Voltar ao acampamento</button>
              </>
            ) : (
              <Journey
                state={state}
                admin={admin}
                play={play}
                busy={busy || offline}
                onlineUserIds={pulse?.online}
                onRefresh={() => void refresh()}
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
