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

export function CampaignDirectory() {
  const router = useRouter();
  const attempt = useRef<{ form: string; key: string } | null>(null);
  const [entries, set] = useState<Entry[]>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);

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

  if (wizardOpen) {
    return (
      <main className={s.page}>
        <CharacterWizard
          initialLevel={effectiveLevel}
          submitLabel="Salvar e usar na campanha"
          contextHint="O herói será salvo em Meus personagens e selecionado para esta campanha cooperativa."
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

  return (
    <main className={s.page}>
      <nav>
        <Link href="/lobby">← Lobby</Link>
        <Link href="/campaign">Campanha local</Link>
      </nav>
      <header>
        <small>Valdória · 1 a 6 heróis</small>
        <h1>Campanha cooperativa</h1>
        <p>
          Crie uma mesa privada e envie o link ao grupo. O progresso fica salvo
          no servidor entre sessões.
        </p>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className={s.columns}>
        <section className={s.card}>
          <h2>Minhas campanhas</h2>
          {!entries ? (
            <p>Buscando campanhas…</p>
          ) : !entries.length ? (
            <p>
              Suas aventuras e convites aprovados aparecem aqui. Para entrar em
              outra campanha, abra o link do anfitrião.
            </p>
          ) : (
            entries.map((e) => (
              <Link className={s.entry} key={e.id} href={root + "/" + e.id}>
                <strong>{e.title ?? "Valdória"}</strong>
                <span>
                  {e.inviteId
                    ? "Aceitar convite"
                    : e.sessionId
                      ? "Sessão aberta"
                      : "Retomar"}{" "}
                  · rev. {e.revision} →
                </span>
              </Link>
            ))
          )}
        </section>
        <form className={s.card} onSubmit={create}>
          <h2>Nova campanha</h2>
          <label>
            Nome da campanha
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
            Criar campanha
          </button>
        </form>
      </div>
    </main>
  );
}
