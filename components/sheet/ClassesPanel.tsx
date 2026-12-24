"use client";

import { useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import {
  runCharacterClassCommand,
  type ClassLevelCommandInput,
} from "@/lib/client/classes";
import { BAB_LABEL_PT, SAVE_PROG_LABEL_PT } from "@/lib/data/compendium/display";
import { foldSearchText } from "@/lib/data/compendium/glossary";
import { CLASSES, PRESTIGE_CLASSES } from "@/lib/data/srd";
import {
  checkPrestigeRequirements,
  effectiveCasterProgressions,
  justiciarUnlockedFeatures,
  multiclassBab,
  resolveClassStack,
  totalCharacterLevel,
} from "@/lib/game/multiclass";
import type { CharacterBuild } from "@/lib/rules/types";

export function ClassesPanel({
  build,
  editable,
  onChanged,
  onEditDomains,
  performClass = runCharacterClassCommand,
}: {
  build: CharacterBuild;
  editable: boolean;
  onChanged?: (next: CharacterBuild) => void;
  onEditDomains?: () => void;
  performClass?: (id: string, command: ClassLevelCommandInput) => Promise<CharacterBuild>;
}) {
  const { openEntry } = useCompendium();
  const [view, setView] = useState<"prestige" | "base">("prestige");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [prestigeQuery, setPrestigeQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const stack = resolveClassStack(build);
  const totalLvl = totalCharacterLevel(build);
  const bab = multiclassBab(build);
  const progressions = effectiveCasterProgressions(build);
  const justiciarLvl = stack.find((entry) => entry.classId === "justiciar")?.level ?? 0;
  const justiciarFeatures = justiciarUnlockedFeatures(justiciarLvl);

  async function run(command: ClassLevelCommandInput, okText: string) {
    if (!editable || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = await performClass(build.id, command);
      onChanged?.(next);
      setFeedback({ kind: "ok", text: okText });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Não foi possível alterar os níveis.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 text-[#f3e6d0]">
      {/* Current Class Stack */}
      <section className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[#d4a054]">
            Progressão Multiclasse · Nível Total {totalLvl}/20
          </span>
          <span className="text-[#b9a48a]">BBA Total +{bab}</span>
        </div>

        <ul className="mt-2 grid gap-1.5">
          {stack.map((entry) => (
            <li
              key={entry.classId}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#2a1f16] bg-[#18110c] px-2.5 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="font-medium text-[#f0e2c0]">
                  {entry.name} {entry.level}
                </span>
                {entry.isPrestige && (
                  <span className="rounded-full border border-[#a67c37] bg-[#362414] px-2 py-0 text-[10px] text-[#f5cf82]">
                    Prestígio
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Consultar ${entry.name} no compêndio`}
                  onClick={() =>
                    openEntry(entry.classId, {
                      kind: entry.isPrestige ? "prestige-class" : "class",
                    })
                  }
                  className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054]"
                >
                  ⓘ
                </button>
                {editable && totalLvl > 1 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        { action: "remove-level", classId: entry.classId },
                        `Removido 1 nível de ${entry.name}`,
                      )
                    }
                    className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#c45c26] hover:border-[#c45c26] disabled:opacity-40"
                  >
                    −1
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>

        {progressions.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[#2a1f16] pt-2">
            {progressions.map((prog) => (
              <span
                key={prog.listId}
                className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-2.5 py-0.5 text-[11px] text-[#f0c36a]"
              >
                {prog.labelPt}: NC {prog.casterLevel}
                {prog.maxUnlockedCircle >= 0 ? ` (até ${prog.maxUnlockedCircle}º círculo)` : ""}
              </span>
            ))}
          </div>
        )}

        {justiciarFeatures.length > 0 && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#2a1f16] pt-2">
            <p className="text-[11px] font-semibold text-[#d4a054]">
              Capacidades do Justiciar (nv {justiciarLvl})
            </p>
            <ul className="grid gap-1">
              {justiciarFeatures.map((feat) => (
                <li
                  key={feat.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[#2a1f16] bg-[#18110c] px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <span className="font-medium text-[#f0e2c0]">
                      Nv {feat.level} · {feat.name}
                    </span>
                    <p className="text-[10px] text-[#b9a48a]">{feat.summaryPt}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${
                      feat.status === "executable"
                        ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                        : feat.status === "sheet-only"
                          ? "border-sky-700/60 bg-sky-950/40 text-sky-200"
                          : "border-amber-700/60 bg-amber-950/40 text-amber-200"
                    }`}
                  >
                    {feat.status === "executable"
                      ? "Executável"
                      : feat.status === "sheet-only"
                        ? "Ficha"
                        : "Manual"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-200"
              : "border-red-800/70 bg-red-950/40 text-red-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Switcher: Prestige Classes vs Base Classes */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setView("prestige")}
            className={`rounded-full px-3 py-1 text-xs ${
              view === "prestige"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] text-[#b9a48a]"
            }`}
          >
            Classes de Prestígio ({PRESTIGE_CLASSES.length})
          </button>
          <button
            type="button"
            onClick={() => setView("base")}
            className={`rounded-full px-3 py-1 text-xs ${
              view === "base"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] text-[#b9a48a]"
            }`}
          >
            Classes Base ({CLASSES.length})
          </button>
        </div>

        {view === "prestige" && (
          <label className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
            <input
              type="checkbox"
              checked={eligibleOnly}
              onChange={(e) => setEligibleOnly(e.target.checked)}
            />
            Somente elegíveis agora
          </label>
        )}
      </div>

      {view === "prestige" && (
        <input
          type="search"
          aria-label="Buscar classe de prestígio"
          placeholder="Buscar classe de prestígio (PT ou EN, ex.: Inquisidor, Pelor)..."
          value={prestigeQuery}
          onChange={(e) => setPrestigeQuery(e.target.value)}
          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#8f7b65]"
        />
      )}

      {/* Prestige Classes List (SRD 3.5 + Complete Divine) */}
      {view === "prestige" ? (
        <ul className="grid max-h-[26rem] gap-2 overflow-auto pr-1">
          {PRESTIGE_CLASSES.filter((p) => {
            const q = foldSearchText(prestigeQuery);
            if (!q) return true;
            const hay = [p.name, p.id, ...(p.aliases ?? [])].map(foldSearchText);
            return hay.some((item) => item.includes(q));
          }).map((p) => {
            const req = checkPrestigeRequirements(build, p.id);
            if (eligibleOnly && !req.eligible) return null;
            return (
              <li
                key={p.id}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-[#f0e2c0]">{p.name}</span>
                      {p.editionScope === "dvinte-variant" && (
                        <span className="rounded-full border border-orange-700/60 bg-orange-950/60 px-2 py-0 text-[10px] text-orange-200">
                          {p.sourceLabelPt ?? "Complete Divine"}
                        </span>
                      )}
                      <span className="text-[10px] text-[#9b866e]">
                        d{p.hitDie} · {p.maxLevels} níveis · BBA {BAB_LABEL_PT[p.bab]}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#b9a48a]">{p.summaryPt}</p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Consultar ${p.name} no compêndio`}
                      onClick={() => openEntry(p.id, { kind: "prestige-class" })}
                      className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054]"
                    >
                      ⓘ
                    </button>
                    {editable && (
                      <button
                        type="button"
                        disabled={busy || !req.eligible || totalLvl >= 20}
                        onClick={() =>
                          void run(
                            { action: "add-level", classId: p.id },
                            `+1 nível em ${p.name}`,
                          )
                        }
                        className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] text-white disabled:opacity-40"
                      >
                        +1 Nível
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Prerequisite Checklist */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {req.checks.map((c, idx) => (
                    <span
                      key={idx}
                      className={`rounded-full border px-2 py-0.5 text-[10px] ${
                        c.met
                          ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                          : "border-amber-800/60 bg-amber-950/30 text-amber-200"
                      }`}
                    >
                      {c.met ? "✓" : "○"} {c.labelPt}
                    </span>
                  ))}
                  {editable &&
                    onEditDomains &&
                    p.requirements.requiredDomains &&
                    p.requirements.requiredDomains.length > 0 &&
                    req.checks.some((c) => !c.met && c.labelPt.startsWith("Acesso ao ")) && (
                      <button
                        type="button"
                        onClick={onEditDomains}
                        className="rounded-full border border-[#d4a054]/60 bg-[#2a1d12] px-2 py-0.5 text-[10px] text-[#f0c36a] hover:border-[#f0c36a]"
                      >
                        Escolher domínio →
                      </button>
                    )}
                </div>
                {p.requirements.specialNotePt && (
                  <p className="mt-1.5 text-[10px] text-[#9b866e]">{p.requirements.specialNotePt}</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        /* Base Classes List (11 core SRD 3.5) */
        <ul className="grid max-h-[26rem] gap-2 overflow-auto pr-1 sm:grid-cols-2">
          {CLASSES.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs"
            >
              <div>
                <div className="text-sm font-medium text-[#f0e2c0]">{c.name}</div>
                <div className="mt-0.5 text-[11px] text-[#9b866e]">
                  d{c.hitDie} · Fort {SAVE_PROG_LABEL_PT[c.fort]} · Ref {SAVE_PROG_LABEL_PT[c.ref]} ·
                  Von {SAVE_PROG_LABEL_PT[c.will]}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`Consultar ${c.name} no compêndio`}
                  onClick={() => openEntry(c.id, { kind: "class" })}
                  className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054]"
                >
                  ⓘ
                </button>
                {editable && (
                  <button
                    type="button"
                    disabled={busy || totalLvl >= 20}
                    onClick={() =>
                      void run(
                        { action: "add-level", classId: c.id },
                        `+1 nível em ${c.name}`,
                      )
                    }
                    className="rounded-full bg-[#c45c26] px-2.5 py-1 text-[11px] text-white disabled:opacity-40"
                  >
                    +1
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
