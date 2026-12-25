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
  classLevelOf,
  describePrestigeClassSupport,
  effectiveBinderProgression,
  effectiveCasterProgressions,
  effectiveInvokingProgression,
  justiciarUnlockedFeatures,
  multiclassBab,
  resolveClassStack,
  totalCharacterLevel,
  warshaperUnlockedFeatures,
} from "@/lib/game/multiclass";
import { binderUnlockedFeatures, getVestige } from "@/lib/rules/binder";
import { contemplativeUnlockedFeatures } from "@/lib/rules/contemplative";
import { greenStarAdeptUnlockedFeatures } from "@/lib/rules/green-star-adept";
import {
  getWarlockInvocation,
  hellfireWarlockUnlockedFeatures,
  warlockUnlockedFeatures,
  type InvocationGrade,
} from "@/lib/rules/warlock";
import type { VerifiedPrestigeAlignmentException } from "@/lib/game/alignment";
import type { CharacterBuild } from "@/lib/rules/types";

const GRADE_PT: Record<InvocationGrade, string> = {
  least: "Mínima",
  lesser: "Menor",
  greater: "Superior",
  dark: "Sombria",
};

export function ClassesPanel({
  build,
  editable,
  gmRitualEditable = false,
  approvedPrestigeAlignmentExceptions,
  onChanged,
  onEditDomains,
  performClass = runCharacterClassCommand,
}: {
  build: CharacterBuild;
  editable: boolean;
  /** Somente true quando o Mestre inspeciona ficha de campanha (nunca para jogador comum/ficha global). */
  gmRitualEditable?: boolean;
  /** Exceções individuais de tendência verificadas no servidor para a campanha atual. */
  approvedPrestigeAlignmentExceptions?: readonly VerifiedPrestigeAlignmentException[];
  onChanged?: (next: CharacterBuild) => void;
  onEditDomains?: () => void;
  performClass?: (id: string, command: ClassLevelCommandInput) => Promise<CharacterBuild>;
}) {
  const { openEntry } = useCompendium();
  const [view, setView] = useState<"prestige" | "base">("prestige");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [prestigeQuery, setPrestigeQuery] = useState("");
  const [selectedAdvanceByPrestige, setSelectedAdvanceByPrestige] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const stack = resolveClassStack(build);
  const totalLvl = totalCharacterLevel(build);
  const bab = multiclassBab(build);
  const progressions = effectiveCasterProgressions(build);
  const justiciarLvl = stack.find((entry) => entry.classId === "justiciar")?.level ?? 0;
  const justiciarFeatures = justiciarUnlockedFeatures(justiciarLvl);
  const warlockProg = effectiveInvokingProgression(build);
  const binderProg = effectiveBinderProgression(build);
  const warlockRealLvl = classLevelOf(build, "warlock");
  const hellfireLvl = classLevelOf(build, "hellfire-warlock");
  const gsaLvl = classLevelOf(build, "green-star-adept");
  const contemplativeLvl = classLevelOf(build, "contemplative");
  const warshaperLvl = stack.find((entry) => entry.classId === "warshaper")?.level ?? 0;
  const warshaperFeatures = warshaperUnlockedFeatures(warshaperLvl, build);
  const contemplativeFeatures = contemplativeUnlockedFeatures(contemplativeLvl);
  const warlockFeatures = warlockProg
    ? warlockUnlockedFeatures(
        warlockRealLvl,
        warlockProg.effectiveInvokingLevel,
        warlockProg.invocationCasterLevel,
      )
    : [];
  const hellfireFeatures = hellfireWarlockUnlockedFeatures(
    hellfireLvl,
    build.baseScores.cha + (build.levelScores?.cha ?? 0),
    totalLvl,
  );
  const binderFeatures = binderUnlockedFeatures(binderProg?.effectiveBinderLevel ?? 0);
  const gsaFeatures = greenStarAdeptUnlockedFeatures(gsaLvl);
  const knownInvocations = (build.warlockInvocations ?? [])
    .map((id) => getWarlockInvocation(id))
    .filter((v): v is NonNullable<typeof v> => Boolean(v));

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

        {warlockProg && (
          <div className="mt-2.5 space-y-2 border-t border-[#2a1f16] pt-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold text-purple-300">
                Invocação de Bruxo (Sp à vontade · sem círculos)
              </p>
              <span className="rounded-full border border-purple-700/60 bg-purple-950/50 px-2 py-0.5 text-[10px] text-purple-200">
                Real nv {warlockProg.realWarlockLevel} · Efetivo nv {warlockProg.effectiveInvokingLevel} · NC {warlockProg.invocationCasterLevel}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-2 py-0.5 text-[#f0c36a]">
                Rajada {warlockProg.blastDice}d6
                {warlockProg.hellfireExtraDice > 0
                  ? ` (+${warlockProg.hellfireExtraDice}d6 Infernal = ${warlockProg.totalHellfireBlastDice}d6)`
                  : ""}
              </span>
              <span className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-2 py-0.5 text-[#e6d7be]">
                Invocações {knownInvocations.length}/{warlockProg.invocationsKnownCount} (até{" "}
                {GRADE_PT[warlockProg.maxGrade]})
              </span>
            </div>
            {knownInvocations.length > 0 && (
              <ul className="grid gap-1">
                {knownInvocations.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[#2a1f16] bg-[#18110c] px-2.5 py-1.5 text-[11px]"
                  >
                    <div>
                      <span className="font-medium text-[#f0e2c0]">
                        {inv.namePt} ({GRADE_PT[inv.grade]} · eq. {inv.equivalentSpellLevel}º)
                      </span>
                      <p className="text-[10px] text-[#b9a48a]">
                        {inv.summaryPt} ({inv.sourceRefPt})
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${
                        inv.support === "executable"
                          ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                          : inv.support === "sheet-only"
                            ? "border-sky-700/60 bg-sky-950/40 text-sky-200"
                            : "border-amber-700/60 bg-amber-950/40 text-amber-200"
                      }`}
                    >
                      {inv.support === "executable"
                        ? "Executável"
                        : inv.support === "sheet-only"
                          ? "Ficha"
                          : "Manual"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {[...warlockFeatures, ...hellfireFeatures].length > 0 && (
              <ul className="grid gap-1">
                {[...warlockFeatures, ...hellfireFeatures].map((feat) => (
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
            )}
          </div>
        )}

        {binderProg && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#2a1f16] pt-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-[11px] font-semibold text-teal-300">
                Pactuante (Pacto de Alma · NVE {binderProg.effectiveBinderLevel})
              </p>
              <span className="rounded-full border border-teal-700/60 bg-teal-950/50 px-2 py-0.5 text-[10px] text-teal-200">
                Até {binderProg.maxBoundVestiges} vestígio(s) · nv máx. {binderProg.maxVestigeLevel}
              </span>
            </div>
            {(build.binderState?.activePacts ?? []).length > 0 ? (
              <ul className="grid gap-1">
                {(build.binderState?.activePacts ?? []).map((pact) => {
                  const v = getVestige(pact.vestigeId);
                  return (
                    <li
                      key={pact.vestigeId}
                      className="flex items-start justify-between gap-2 rounded-lg border border-teal-800/50 bg-[#18110c] px-2.5 py-1.5 text-[11px]"
                    >
                      <div>
                        <span className="font-medium text-teal-200">
                          {v?.namePt ?? pact.vestigeId} ·{" "}
                          {pact.pactQuality === "good" ? "Pacto Bom" : "Pacto Ruim (influência)"}
                        </span>
                        <p className="text-[10px] text-[#b9a48a]">
                          Teste {pact.bindingCheckTotal} vs CD {pact.bindingDc} · 24h · sinal{" "}
                          {pact.signShown ? "visível" : "ocultado"} (sinal/influência manuais em mesa)
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${
                          v?.support === "executable"
                            ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                            : "border-amber-700/60 bg-amber-950/40 text-amber-200"
                        }`}
                      >
                        {v?.support === "executable" ? "Executável (Rec. Atrib.)" : "Manual"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[10px] text-[#b9a48a]">
                Nenhum vestígio vinculado atualmente.
                {build.binderState?.candidateVestigeId
                  ? ` Candidato pendente de confirmação: ${getVestige(build.binderState.candidateVestigeId)?.namePt ?? build.binderState.candidateVestigeId}.`
                  : ""}
              </p>
            )}
            {binderFeatures.length > 0 && (
              <ul className="grid gap-1">
                {binderFeatures.map((feat) => (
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
            )}
          </div>
        )}

        {gsaFeatures.length > 0 && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#2a1f16] pt-2">
            <p className="text-[11px] font-semibold text-emerald-300">
              Capacidades do Adepto da Estrela Verde (nv {gsaLvl})
            </p>
            <ul className="grid gap-1">
              {gsaFeatures.map((feat) => (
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
        {warshaperFeatures.length > 0 && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#2a1f16] pt-2">
            <p className="text-[11px] font-semibold text-[#d4a054]">
              Capacidades do Metamorfo de Guerra (nv {warshaperLvl})
            </p>
            <ul className="grid gap-1">
              {warshaperFeatures.map((feat) => (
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
        {contemplativeFeatures.length > 0 && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#2a1f16] pt-2">
            <p className="text-[11px] font-semibold text-[#f0c36a]">
              Capacidades do Contemplativo (nv {contemplativeLvl})
            </p>
            <ul className="grid gap-1">
              {contemplativeFeatures.map((feat) => (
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
            const req = checkPrestigeRequirements(build, p.id, {
              approvedPrestigeAlignmentExceptions,
            });
            const support = describePrestigeClassSupport(p);
            if (eligibleOnly && !req.eligible) return null;
            const compatibleBaseCasters =
              p.spellcastingAdvancement === "full-divine"
                ? progressions.filter((prog) => !prog.isPrestigeOwnList && prog.caster === "divine")
                : p.spellcastingAdvancement === "full-arcane" ||
                    p.spellcastingAdvancement === "arcane-from-2nd" ||
                    p.spellcastingAdvancement === "even-arcane"
                  ? progressions.filter((prog) => !prog.isPrestigeOwnList && prog.caster === "arcane")
                  : p.spellcastingAdvancement === "full-any"
                    ? progressions.filter((prog) => !prog.isPrestigeOwnList)
                    : [];
            const existingPrestigeEntry = stack.find((entry) => entry.classId === p.id);
            const chosenAdvanceId =
              selectedAdvanceByPrestige[p.id] ??
              existingPrestigeEntry?.advancesClassId ??
              compatibleBaseCasters[0]?.sourceClassId;
            const ritualReq = p.requirements.requiresGmRitualApproval;
            const ritualApproved = ritualReq
              ? Boolean(build.gmApprovedRituals?.includes(ritualReq.id))
              : false;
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
                      <span
                        className={`rounded-full border px-2 py-0 text-[10px] ${
                          support.tier === "executable"
                            ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                            : support.tier === "sheet-only"
                              ? "border-sky-700/60 bg-sky-950/40 text-sky-200"
                              : "border-amber-700/60 bg-amber-950/40 text-amber-200"
                        }`}
                        title={support.summaryPt}
                      >
                        {support.tier === "executable"
                          ? "Combate ativo"
                          : support.tier === "sheet-only"
                            ? "Ficha/Manual"
                            : "Só catálogo"}
                      </span>
                      <span className="text-[10px] text-[#9b866e]">
                        d{p.hitDie} · {p.maxLevels} níveis · BBA {BAB_LABEL_PT[p.bab]}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#b9a48a]">{p.summaryPt}</p>
                    {support.blockers.length > 0 && (
                      <p className="mt-0.5 text-[10px] text-amber-300/90">
                        {support.blockers[0]}
                      </p>
                    )}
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        {compatibleBaseCasters.length > 1 && (
                          <select
                            aria-label={`Progressão avançada por ${p.name}`}
                            value={chosenAdvanceId ?? ""}
                            onChange={(e) =>
                              setSelectedAdvanceByPrestige((prev) => ({
                                ...prev,
                                [p.id]: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-[#3a2a1c] bg-[#18110c] px-2 py-1 text-[10px] text-[#f3e6d0]"
                          >
                            {compatibleBaseCasters.map((prog) => (
                              <option key={prog.sourceClassId} value={prog.sourceClassId}>
                                Avançar {prog.labelPt}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          disabled={busy || !req.eligible || totalLvl >= 20}
                          onClick={() =>
                            void run(
                              {
                                action: "add-level",
                                classId: p.id,
                                ...(compatibleBaseCasters.length > 1 && chosenAdvanceId
                                  ? { advancesClassId: chosenAdvanceId }
                                  : {}),
                              },
                              `+1 nível em ${p.name}`,
                            )
                          }
                          className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] text-white disabled:opacity-40"
                        >
                          +1 Nível
                        </button>
                      </div>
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
                    gmRitualEditable &&
                    ritualReq && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            {
                              action: "set-ritual-approval",
                              ritualId: ritualReq.id,
                              approved: !ritualApproved,
                            },
                            ritualApproved
                              ? `Aprovação narrativa revogada (${p.name})`
                              : `Aprovação narrativa concedida pelo Mestre (${p.name})`,
                          )
                        }
                        className="rounded-full border border-[#d4a054]/60 bg-[#2a1d12] px-2 py-0.5 text-[10px] text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-40"
                      >
                        {ritualApproved ? "Revogar aprovação GM" : "Aprovar contato/ritual (GM)"}
                      </button>
                    )}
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
