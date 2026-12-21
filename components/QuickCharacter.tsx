"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CLASSES, FEATS, SKILLS, SPELLS } from "@/lib/data/srd";
import { summarizeBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { upsertCharacter } from "@/lib/client/characters";
import type { CharacterBuild } from "@/lib/rules/types";

const ALIGNMENT_LABEL: Record<string, string> = {
  LB: "Leal e Bom",
  NB: "Neutro e Bom",
  CB: "Caótico e Bom",
  LN: "Leal e Neutro",
  N: "Neutro",
  CN: "Caótico e Neutro",
  LM: "Leal e Mau",
  NM: "Neutro e Mau",
  CM: "Caótico e Mau",
};

export function QuickCharacter() {
  const router = useRouter();
  const [mode, setMode] = useState<"class-level" | "level">("class-level");
  const [classId, setClassId] = useState("fighter");
  const [level, setLevel] = useState(1);
  const [build, setBuild] = useState<CharacterBuild | null>(null);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(() => {
    if (!build) return null;
    try {
      return summarizeBuild(build);
    } catch {
      return null;
    }
  }, [build]);

  function generate() {
    try {
      const next = generateCharacter({
        level,
        classId: mode === "class-level" ? classId : undefined,
        seed: Date.now() + Math.floor(Math.random() * 1000),
      });
      setBuild(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar o personagem.");
    }
  }

  async function save() {
    if (!build) return;
    try {
      await upsertCharacter(build);
      router.push("/characters");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o personagem.");
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-6 py-10 lg:grid-cols-[1fr_320px]">
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#221812] p-6">
        <p className="text-sm text-[#c45c26]">Partida rápida</p>
        <h1 className="mt-2 text-3xl text-[#d4a054]">Gerar herói</h1>
        <p className="mt-2 text-sm leading-6 text-[#b9a48a]">
          Escolha a classe e o nível, ou só o nível. A ferramenta monta o resto
          com a matriz 15, 14, 13, 12, 10, 8 enviesada pela classe.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            className={`rounded-full px-4 py-2 text-sm ${
              mode === "class-level"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] text-[#b9a48a]"
            }`}
            onClick={() => setMode("class-level")}
          >
            Classe e nível
          </button>
          <button
            type="button"
            className={`rounded-full px-4 py-2 text-sm ${
              mode === "level"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] text-[#b9a48a]"
            }`}
            onClick={() => setMode("level")}
          >
            Só o nível
          </button>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {mode === "class-level" && (
            <label className="grid gap-1 text-sm">
              Classe
              <select
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
              >
                {CLASSES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="grid gap-1 text-sm">
            Nível
            <select
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
            >
              {[1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
            onClick={generate}
          >
            {build ? "Gerar de novo" : "Gerar personagem"}
          </button>
          <button
            type="button"
            className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm disabled:opacity-40"
            disabled={!build}
            onClick={() => void save()}
          >
            Salvar personagem
          </button>
        </div>
      </section>

      <aside className="rounded-2xl border border-[#3a2a1c] bg-[#1a120e] p-5 text-sm">
        <h2 className="text-[#d4a054]">Ficha gerada</h2>
        {build && preview ? (
          <div className="mt-3 space-y-3 text-[#b9a48a]">
            <p className="text-base text-[#f3e6d0]">{build.name}</p>
            <p>
              {preview.race.name} {preview.cls.name} {build.level} ·{" "}
              {ALIGNMENT_LABEL[build.alignment] ?? build.alignment}
            </p>
            <ul className="space-y-1">
              <li>PV {preview.hp}</li>
              <li>CA {preview.ac}</li>
              <li>BBA +{preview.bab}</li>
              <li>
                FOR {preview.scores.str} DES {preview.scores.dex} CON {preview.scores.con}
              </li>
              <li>
                INT {preview.scores.int} SAB {preview.scores.wis} CAR {preview.scores.cha}
              </li>
              <li>
                {preview.weapon.name}
                {preview.armor.id !== "none" ? ` · ${preview.armor.name}` : ""}
                {preview.shield.id !== "none" ? ` · ${preview.shield.name}` : ""}
              </li>
            </ul>
            <div>
              <p className="text-[#d4a054]">Talentos</p>
              <p>
                {build.feats
                  .map((id) => FEATS.find((feat) => feat.id === id)?.name ?? id)
                  .join(", ")}
              </p>
            </div>
            <div>
              <p className="text-[#d4a054]">Perícias</p>
              <p>
                {Object.entries(build.skillRanks)
                  .map(([id, rank]) => {
                    const skill = SKILLS.find((item) => item.id === id);
                    return `${skill?.name ?? id} ${rank}`;
                  })
                  .join(", ")}
              </p>
            </div>
            {build.spells.length > 0 && (
              <p>
                Magias:{" "}
                {build.spells
                  .map((id) => SPELLS.find((spell) => spell.id === id)?.name ?? id)
                  .join(", ")}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-[#b9a48a]">Gere um personagem para revisar a ficha.</p>
        )}
      </aside>
    </div>
  );
}
