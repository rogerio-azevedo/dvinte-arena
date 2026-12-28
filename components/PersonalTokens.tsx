"use client";
import { useEffect, useState } from "react";
import { invalidatePersonal } from "@/lib/minis/figure";
import {
  personalLimit,
  personalUrl,
  rawLimit,
  wireLimit,
  type PersonalToken,
} from "@/lib/minis/personal";

const button =
  "rounded-lg border border-[#715034] px-3 py-2 text-sm text-[#f2c887] hover:bg-[#442b19] disabled:opacity-40";
const field =
  "mt-1 block w-full min-w-0 rounded-lg border border-[#674b32] bg-[#160f0b] p-2 text-sm text-[#f7e7ca]";
const endpoint = "/api/personal-tokens";

async function request(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (res.status === 413)
    throw new Error("Modelo muito grande. Reduza a malha ou as texturas.");
  const data = await res.json();
  if (!res.ok)
    throw new Error(data.error || "Não foi possível abrir a biblioteca.");
  return data.items as PersonalToken[];
}

export function PersonalTokens({
  value,
  onChange,
  resetId,
}: {
  value: string;
  onChange: (id: string) => void;
  resetId: string;
}) {
  const [items, setItems] = useState<PersonalToken[]>();
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<PersonalToken | null>();
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request(endpoint, { signal: controller.signal })
      .then(setItems)
      .catch((e) => {
        if (!controller.signal.aborted) setNotice(e.message);
      });
    return () => controller.abort();
  }, []);
  function edit(item: PersonalToken | null) {
    setEditing(item);
    setNotice("");
    setRemove(false);
  }
  async function save(container: HTMLElement, deleting = false) {
    if (busy || editing === undefined) return;
    setBusy(true);
    setNotice("");
    try {
      const form = new FormData();
      if (!deleting) {
        for (const key of ["name", "scale", "yaw"]) {
          const input = container.querySelector<HTMLInputElement>(
            '[data-field="' + key + '"]',
          )!;
          if (!input.value.trim()) throw new Error("Dê um nome ao token.");
          form.set(key, input.value.trim());
        }
        const file =
          container.querySelector<HTMLInputElement>("input[type=file]")
            ?.files?.[0];
        if (!file && !editing) throw new Error("Escolha um arquivo .glb.");
        if (file) {
          if (!/\.glb$/i.test(file.name) || file.size > rawLimit)
            throw new Error("Escolha um GLB de até 12 MB.");
          const blob = await new Response(
            file.stream().pipeThrough(new CompressionStream("gzip")),
          ).blob();
          if (blob.size > wireLimit)
            throw new Error(
              "O arquivo compactado ultrapassa 4,1 MB. Reduza a malha ou as texturas.",
            );
          form.set("file", blob, "model.glb.gz");
        }
      }
      const next = await request(editing ? personalUrl(editing.id) : endpoint, {
        method: deleting ? "DELETE" : "POST",
        headers: { "X-DVinte-Token": "1" },
        body: deleting ? undefined : form,
      });
      setItems(next);
      const id = editing?.id ?? next[0].id;
      invalidatePersonal(id);
      window.dispatchEvent(new CustomEvent("personal-updated", { detail: id }));
      if (!deleting) onChange(id);
      else if (value === id) onChange(resetId);
      setEditing(undefined);
      setNotice(
        deleting
          ? "Token excluído."
          : "Modelo salvo na biblioteca. Salve a ficha para confirmar a seleção.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Falha ao salvar o modelo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="grid min-w-0 gap-3 text-sm text-[#dec6a4]"
      aria-label="Biblioteca pessoal"
    >
      <p>
        A biblioteca é sua. Quem recebe o token na mesa pode ver o modelo. A
        arma do arquivo é visual e não muda a ficha.
      </p>
      {notice && (
        <p role="status" className="rounded-lg bg-[#362516] p-3 text-[#ffd999]">
          {notice}
        </p>
      )}
      {!items && !notice && <p>Carregando miniaturas…</p>}
      {items && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {items.length} de {personalLimit} modelos
            </span>
            <button
              type="button"
              className={button}
              disabled={busy || items.length >= personalLimit}
              onClick={() => edit(null)}
            >
              + Importar GLB
            </button>
          </div>
          {editing !== undefined && (
            <fieldset
              key={editing?.id ?? "new"}
              disabled={busy}
              className="grid min-w-0 gap-3 rounded-xl border border-[#725231] bg-[#211710] p-3"
            >
              <legend className="px-2 font-semibold text-[#f0c47f]">
                {editing ? "Editar miniatura" : "Novo token"}
              </legend>
              <label>
                Nome
                <input
                  data-field="name"
                  className={field}
                  maxLength={48}
                  defaultValue={editing?.name}
                  placeholder="Guarda da Aurora"
                />
              </label>
              <label>
                {editing ? "Substituir GLB (opcional)" : "Arquivo GLB"}
                <input
                  className={field}
                  type="file"
                  accept=".glb"
                  onChange={(e) => {
                    const name = e.currentTarget
                      .closest("fieldset")
                      ?.querySelector<HTMLInputElement>('[data-field="name"]');
                    if (name && !name.value)
                      name.value = (e.target.files?.[0]?.name ?? "")
                        .replace(/\.glb$/i, "")
                        .replace(/[-_]/g, " ")
                        .slice(0, 48);
                  }}
                />
              </label>
              <p className="text-xs">
                Até 12 MB e 4,1 MB após compressão automática. Uma cena com
                texturas incorporadas. Use um modelo sem base, com os pés na
                origem.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  Escala
                  <select
                    className={field}
                    data-field="scale"
                    defaultValue={editing?.scale ?? 1}
                  >
                    {[75, 80, 85, 90, 95, 100, 105, 110, 115, 120, 125].map(
                      (n) => (
                        <option key={n} value={n / 100}>
                          {n}%
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Direção
                  <select
                    className={field}
                    data-field="yaw"
                    defaultValue={editing?.yaw ?? 0}
                  >
                    {[-90, 0, 90, 180].map((n) => (
                      <option key={n} value={n}>
                        {n}°
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button + " bg-[#61371c]"}
                  onClick={(e) => save(e.currentTarget.closest("fieldset")!)}
                >
                  {busy ? "Salvando…" : "Salvar modelo"}
                </button>
                <button
                  type="button"
                  className={button}
                  onClick={() => setEditing(undefined)}
                >
                  Cancelar
                </button>
                {editing && (
                  <button
                    type="button"
                    className={button}
                    onClick={(e) =>
                      remove
                        ? save(e.currentTarget.closest("fieldset")!, true)
                        : setRemove(true)
                    }
                  >
                    {remove ? "Confirmar exclusão" : "Excluir"}
                  </button>
                )}
              </div>
            </fieldset>
          )}
          <div className="grid max-h-80 gap-2 overflow-y-auto">
            {items.map((t) => (
              <div
                key={t.id}
                className={
                  "flex items-center gap-2 rounded-xl border p-2 " +
                  (value === t.id
                    ? "border-[#e7af60] bg-[#382313]"
                    : "border-[#543924]")
                }
              >
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={value === t.id}
                  className="min-w-0 flex-1 break-words p-1 text-left"
                  onClick={() => onChange(t.id)}
                >
                  <strong className="block text-[#f8dfb4]">
                    {value === t.id ? "✓ " : ""}
                    {t.name}
                  </strong>
                  <span className="text-xs">
                    {t.clips.length
                      ? t.clips.length + " animações"
                      : "Estático"}{" "}
                    · {Math.round(t.scale * 100)}% · {t.yaw}°
                  </span>
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => edit(t)}
                >
                  Editar
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
