"use client";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { CharacterWizard } from "@/components/CharacterWizard";
import {
  EMPTY_CHARACTERS,
  loadCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { isValidCampaignHero } from "@/lib/campaign/party";
import { roomMessage } from "@/lib/client/lobby";
import { api, root, Alias, CoopHeroPicker, type Entry } from "./shared";
import s from "./coop.module.css";
import { STORY_COOP, STORY_COOP_NEW, STORY_SHELL, StoryModeHeader } from "@/components/campaign/StoryModeHeader";

export function CampaignDirectory({ startWithNew = false }: { startWithNew?: boolean }) {
  const router = useRouter();
  const attempt = useRef<{ form: string; key: string } | null>(null);
  const [entries, set] = useState<Entry[]>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [inviteError, setInviteError] = useState("");

  const [title, setTitle] = useState("");
  const [alias, setAlias] = useState("");
  const [difficulty, setDifficulty] = useState("adventurer");
  const [level, setLevel] = useState(1);
  const [levelTouched, setLevelTouched] = useState(false);
  const [heroMode, setHeroMode] = useState<"character" | "class">("class");
  const [modeTouched, setModeTouched] = useState(false);
  const [characterId, setCharacterId] = useState("");
  const [classId, setClassId] = useState("fighter");
  const [wizardOpen, setWizardOpen] = useState(false);

  const characters = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );
  const validCharacters = characters.filter(isValidCampaignHero);

  useEffect(() => {
    void refreshCharacters();
  }, []);

  const effectiveMode: "character" | "class" =
    modeTouched ? heroMode : validCharacters.length > 0 ? "character" : "class";
  const selectedCharacter =
    validCharacters.find((c) => c.id === characterId) ?? validCharacters[0];
  const effectiveCharacterId = selectedCharacter?.id ?? "";
  const effectiveLevel =
    !levelTouched && effectiveMode === "character" && selectedCharacter
      ? selectedCharacter.level
      : level;

  useEffect(() => {
    let alive = true;
    const load = () =>
      api<Entry[]>("")
        .then((data) => {
          if (alive) set(data);
        })
        .catch((e) => {
          if (alive) fail(roomMessage(e));
        });
    void load();
    const interval = setInterval(load, 12000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (effectiveMode === "character" && !effectiveCharacterId) {
      fail("Crie um personagem no wizard ou escolha uma classe para gerar um herói.");
      return;
    }
    const payload = {
      title,
      alias,
      ...(effectiveMode === "character"
        ? { characterId: effectiveCharacterId }
        : { classId }),
      settings: {
        version: 1,
        difficulty,
        startingLevel: effectiveLevel,
      },
    };
    const form = JSON.stringify(payload);
    if (attempt.current?.form !== form)
      attempt.current = { form, key: crypto.randomUUID() };
    lock(true);
    fail("");
    try {
      const { id } = await api<{ id: string }>("", {
        key: attempt.current.key,
        ...payload,
      });
      attempt.current = null;
      router.push(root + "/" + id);
    } catch (e) {
      fail(roomMessage(e));
    } finally {
      lock(false);
    }
  }

  function enterInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const url = new URL(inviteLink.trim(), window.location.origin);
      // Existing invite links carry the UUID of this private Story adventure.
      // Never navigate to an arbitrary site or take a target from a query string.
      if (url.origin !== window.location.origin || !/^\/lobby\/campanhas\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(url.pathname)) {
        throw new Error("invalid invite");
      }
      setInviteError("");
      setInviteLink("");
      router.push(url.pathname);
    } catch {
      setInviteError("Cole o link de convite de uma aventura cooperativa do DVinte.");
    }
  }

  if (wizardOpen) {
    return (
      <main className={s.page}>
        <CharacterWizard
          initialLevel={effectiveLevel}
          submitLabel="Salvar e usar na aventura"
          contextHint="O herói será salvo em Meus personagens e selecionado para esta aventura cooperativa."
          onCancel={() => setWizardOpen(false)}
          onComplete={({ build }) => {
            setModeTouched(true);
            setHeroMode("character");
            setCharacterId(build.id);
            setLevel(build.level);
            setLevelTouched(true);
            setWizardOpen(false);
            fail("");
          }}
        />
      </main>
    );
  }

  const newCampaignForm = (
    <form className={s.card} onSubmit={create} aria-labelledby="coop-new-campaign">
      <h2 id="coop-new-campaign">Nova aventura cooperativa</h2>
      <label>
        Nome da aventura
        <input
          required
          name="title"
          minLength={2}
          maxLength={30}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="A guarda de Valdória"
        />
      </label>
      <Alias value={alias} onChange={setAlias} disabled={busy} />
      <CoopHeroPicker
        characters={validCharacters}
        mode={effectiveMode}
        characterId={effectiveCharacterId}
        classId={classId}
        disabled={busy}
        onModeChange={(nextMode) => {
          setModeTouched(true);
          setHeroMode(nextMode);
          if (nextMode === "character" && selectedCharacter && !levelTouched) {
            setLevel(selectedCharacter.level);
          }
        }}
        onCharacterChange={(hero) => {
          setModeTouched(true);
          setHeroMode("character");
          setCharacterId(hero.id);
          setLevel(hero.level);
          setLevelTouched(true);
        }}
        onClassChange={setClassId}
        onOpenWizard={() => {
          fail("");
          setWizardOpen(true);
        }}
      />
      <div className={s.row}>
        <label>
          Dificuldade
          <select
            name="difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nível inicial
          <input
            name="level"
            type="number"
            min={1}
            max={20}
            value={effectiveLevel}
            onChange={(e) => {
              setLevelTouched(true);
              setLevel(Number(e.target.value));
            }}
            required
          />
        </label>
      </div>
      <p>O desafio se ajusta à formação no início de cada encontro.</p>
      <button
        disabled={
          busy || (effectiveMode === "character" && !effectiveCharacterId)
        }
      >
        Criar aventura
      </button>
    </form>
  );

  return (
    <main className={STORY_SHELL}>
      <StoryModeHeader mode="coop"/>
      {error && <p role="alert" className="rounded-xl border border-[#d4a054]/30 p-3">{error}</p>}
      {startWithNew ? (
        <section className="space-y-4">
          <Link href={STORY_COOP} className="inline-block text-sm text-[#d4a054]">← Minhas aventuras cooperativas</Link>
          <div className={`${s.page} ${s.embedded}`}>{newCampaignForm}</div>
        </section>
      ) : (
        <section aria-labelledby="coop-my-adventures" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="coop-my-adventures" className="text-xl font-semibold">Minhas aventuras cooperativas</h2>
              <p className="mt-1 text-sm text-[#b9a48a]">Salvas online · jogue com amigos e retome o progresso do grupo.</p>
            </div>
            <Link href={STORY_COOP_NEW} className="w-full rounded-xl bg-[#c45c26] px-4 py-3 text-center font-semibold text-white hover:bg-[#d46b2c] sm:w-auto">＋ Nova aventura cooperativa</Link>
          </div>
          {!entries ? (
            <p role="status" className="rounded-xl border border-[#d4a054]/25 p-5 text-[#b9a48a]">Buscando aventuras…</p>
          ) : !entries.length ? (
            <div className="rounded-xl border border-dashed border-[#d4a054]/30 p-6 text-center">
              <h3 className="font-semibold">Nenhuma aventura cooperativa ainda</h3>
              <p className="mt-1 text-sm text-[#b9a48a]">Crie uma aventura ou aceite um convite de seus amigos.</p>
            </div>
          ) : (
            <ul aria-label="Lista de aventuras cooperativas" className="divide-y divide-[#d4a054]/20 overflow-hidden rounded-xl border border-[#d4a054]/25 bg-[#1a120e]">
              {entries.map(e => (
                <li key={e.id} className="grid min-w-0 gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold">{e.title ?? "Valdória"}</h3>
                    <p className="mt-1 text-xs text-[#b9a48a]">{e.inviteId ? "Convite aprovado · aguarda seu aceite" : "Aventura online · progresso compartilhado salvo"}</p>
                  </div>
                  <span className="w-fit rounded-full border border-[#d4a054]/25 px-2.5 py-1 text-xs text-[#e2b576]">{e.inviteId ? "Convite" : e.sessionId ? "Sessão aberta" : "Progresso salvo"}</span>
                  <Link href={root + "/" + e.id} aria-label={`${e.inviteId ? "Aceitar convite para" : "Continuar"} ${e.title ?? "Valdória"}`} className="min-h-11 rounded-lg bg-[#c45c26] px-4 py-3 text-center text-sm font-semibold text-white hover:bg-[#d46b2c]">{e.inviteId ? "Aceitar convite" : "Continuar"}</Link>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={enterInvite} aria-labelledby="coop-invite-title" className="space-y-3 rounded-xl border border-[#d4a054]/25 bg-[#1a120e] p-4">
            <h3 id="coop-invite-title" className="font-semibold">Entrar com convite</h3>
            <p className="text-sm text-[#b9a48a]">Cole o link compartilhado pelo anfitrião para solicitar entrada. O acesso continua privado.</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1 text-sm">Link de convite
                <input required type="text" inputMode="url" autoComplete="off" value={inviteLink} onChange={e=>setInviteLink(e.target.value)} placeholder="Cole o link da aventura" className="mt-1 block w-full rounded-lg border border-[#d4a054]/30 bg-[#140f0c] px-3 py-2"/>
              </label>
              <button className="rounded-lg border border-[#d4a054]/45 px-4 py-2.5 font-semibold text-[#f3e6d0] hover:bg-[#38251a]">Entrar na aventura</button>
            </div>
            {inviteError && <p role="alert" className="text-sm text-[#e08a7a]">{inviteError}</p>}
          </form>
        </section>
      )}
    </main>
  );
}
