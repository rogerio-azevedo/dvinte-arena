"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { DIFFICULTIES } from "@/lib/campaign/adaptive";
import { roomMessage } from "@/lib/client/lobby";
import { api, root, Alias, Classes, type Entry } from "./shared";
import s from "./coop.module.css";
export function CampaignDirectory() {
  const router = useRouter();
  const attempt = useRef<{ form: string; key: string } | null>(null);
  const [entries, set] = useState<Entry[]>();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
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
    const fields = new FormData(event.currentTarget);
    const form = JSON.stringify([...fields]);
    if (attempt.current?.form !== form)
      attempt.current = { form, key: crypto.randomUUID() };
    lock(true);
    fail("");
    try {
      const { id } = await api<{ id: string }>("", {
        key: attempt.current.key,
        title: fields.get("title"),
        alias: fields.get("alias"),
        classId: fields.get("classId"),
        settings: {
          version: 1,
          difficulty: fields.get("difficulty"),
          startingLevel: Number(fields.get("level")),
        },
      });
      attempt.current = null;
      router.push(root + "/" + id);
    } catch (e) {
      fail(roomMessage(e));
    } finally {
      lock(false);
    }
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
              placeholder="A guarda de Valdória"
            />
          </label>
          <Alias />
          <Classes />
          <div className={s.row}>
            <label>
              Dificuldade
              <select name="difficulty" defaultValue="adventurer">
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
                defaultValue={1}
                required
              />
            </label>
          </div>
          <p>O desafio se ajusta à formação no início de cada encontro.</p>
          <button disabled={busy}>Criar campanha</button>
        </form>
      </div>
    </main>
  );
}
