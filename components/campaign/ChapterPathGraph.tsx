"use client";

import { useMemo } from "react";
import type {
  CampaignChapter,
  CampaignChoiceStage,
  CampaignJourneyProgress,
  CampaignStage,
} from "@/lib/campaign/types";

export interface PathBranchPreview {
  optionId: string;
  label: string;
  routeBadge?: string;
  imageUrl?: string;
  nextStageId: string;
  chosen: boolean;
  /** Etapas exclusivas deste ramo antes da convergência. */
  branchStages: CampaignStage[];
}

export type ChapterFlowRow =
  | { kind: "node"; stage: CampaignStage }
  | {
      kind: "fork";
      choiceStage: CampaignChoiceStage;
      branches: PathBranchPreview[];
    };

function stageKindLabel(stage: CampaignStage): string {
  switch (stage.kind) {
    case "scene":
      return "Cena";
    case "choice":
      return "Decisão";
    case "encounter":
      return "Combate";
    case "camp":
      return "Acampamento";
    case "ending":
      return "Desfecho";
  }
}

/**
 * Converte a definição declarativa de um capítulo em uma linha visual com nós
 * sequenciais e blocos de bifurcação (caminhos paralelos de escolhas).
 */
export function buildChapterFlowRows(
  chapter: CampaignChapter,
  progress?: CampaignJourneyProgress | null,
): ChapterFlowRow[] {
  const journey = chapter.journey;
  if (!journey) return [];

  const byId = new Map(journey.stages.map((st) => [st.id, st]));
  const rows: ChapterFlowRow[] = [];
  const emitted = new Set<string>();

  // Mapeia quantas referências apontam para cada stage para identificar pontos de convergência.
  const incoming = new Map<string, number>();
  for (const st of journey.stages) {
    if (st.kind === "scene" || st.kind === "encounter" || st.kind === "camp") {
      incoming.set(st.nextStageId, (incoming.get(st.nextStageId) ?? 0) + 1);
      if (st.kind === "encounter" && st.optional) {
        incoming.set(st.optional.skipToStageId, (incoming.get(st.optional.skipToStageId) ?? 0) + 1);
      }
    } else if (st.kind === "choice") {
      const seenTargets = new Set<string>();
      for (const opt of st.options) {
        if (!seenTargets.has(opt.nextStageId)) {
          seenTargets.add(opt.nextStageId);
          incoming.set(opt.nextStageId, (incoming.get(opt.nextStageId) ?? 0) + 1);
        }
      }
    }
  }

  let cursor: string | undefined = journey.firstStageId;
  let guard = 0;

  while (cursor && !emitted.has(cursor) && guard < 40) {
    guard += 1;
    const stage = byId.get(cursor);
    if (!stage) break;
    emitted.add(stage.id);

    if (stage.kind !== "choice") {
      rows.push({ kind: "node", stage });
      cursor = stage.kind === "ending" ? undefined : stage.nextStageId;
      continue;
    }

    // Choice stage: descobrir ramos exclusivos até o nó de convergência
    const chosenOptionId = progress?.choices[stage.id];
    const targetSets = stage.options.map((opt) => {
      const chain: string[] = [];
      let cur: string | undefined = opt.nextStageId;
      const local = new Set<string>();
      while (cur && !local.has(cur) && chain.length < 10) {
        local.add(cur);
        chain.push(cur);
        const s = byId.get(cur);
        if (!s || s.kind === "ending" || s.kind === "choice") break;
        cur = s.nextStageId;
      }
      return chain;
    });

    // Primeiro estágio comum entre todos os ramos (ou primeiro estágio com incoming >= 2)
    const commonStage =
      targetSets[0]?.find((id) => targetSets.every((chain) => chain.includes(id))) ??
      targetSets
        .flat()
        .find((id) => (incoming.get(id) ?? 0) >= 2 && id !== stage.id);

    const branches: PathBranchPreview[] = stage.options.map((opt, idx) => {
      const chain = targetSets[idx] ?? [];
      const exclusiveIds: string[] = [];
      for (const id of chain) {
        if (id === commonStage) break;
        exclusiveIds.push(id);
      }
      const branchStages = exclusiveIds
        .map((id) => byId.get(id))
        .filter((s): s is CampaignStage => Boolean(s));
      for (const id of exclusiveIds) emitted.add(id);
      return {
        optionId: opt.id,
        label: opt.label,
        routeBadge: opt.routeBadge,
        imageUrl: opt.imageUrl,
        nextStageId: opt.nextStageId,
        chosen: chosenOptionId === opt.id,
        branchStages,
      };
    });

    rows.push({ kind: "fork", choiceStage: stage, branches });
    cursor = commonStage;
  }

  return rows;
}

export function ChapterPathGraph({
  chapter,
  progress,
}: {
  chapter: CampaignChapter;
  progress?: CampaignJourneyProgress | null;
}) {
  const rows = useMemo(() => buildChapterFlowRows(chapter, progress), [chapter, progress]);
  if (rows.length === 0) return null;

  const completed = new Set(progress?.completedStageIds ?? []);
  const activeStageId = progress?.stageId;

  return (
    <section
      aria-label={`Trilha e bifurcações do Capítulo ${chapter.number}`}
      className="rounded-2xl border border-[#3a2a1c] bg-[#16100c] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c45c26]">
            Caminhos e bifurcações · Cap. {chapter.number}
          </p>
          <h3 className="text-sm font-semibold text-[#f3e6d0]">{chapter.title}</h3>
        </div>
        <span className="text-[11px] text-[#b9a48a]">
          {completed.size} {completed.size === 1 ? "marco concluído" : "marcos concluídos"}
        </span>
      </div>

      <ol className="space-y-2.5">
        {rows.map((row, idx) => {
          if (row.kind === "node") {
            const st = row.stage;
            const isCurrent = activeStageId === st.id;
            const isDone = completed.has(st.id);
            return (
              <li
                key={st.id}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-xs ${
                  isCurrent
                    ? "border-[#f0c36a] bg-[#2a1d13] text-[#fff1d9]"
                    : isDone
                      ? "border-[#3a6b48]/60 bg-[#14251a] text-[#d6f5df]"
                      : "border-[#3a2a1c]/80 bg-[#1b1410] text-[#9e8a73]"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    isCurrent
                      ? "bg-[#c45c26] text-white"
                      : isDone
                        ? "bg-[#2d6a42] text-white"
                        : "bg-[#2c2119] text-[#8f7b65]"
                  }`}
                >
                  {isDone ? "✓" : isCurrent ? "★" : idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{st.title}</span>
                    <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] uppercase tracking-wide opacity-80">
                      {stageKindLabel(st)}
                    </span>
                  </div>
                </div>
                {isCurrent && (
                  <span className="shrink-0 rounded-full bg-[#c45c26]/25 px-2 py-0.5 text-[10px] font-semibold text-[#ffd8a8]">
                    Etapa atual
                  </span>
                )}
              </li>
            );
          }

          const { choiceStage, branches } = row;
          const isCurrentChoice = activeStageId === choiceStage.id;
          const anyChosen = branches.some((b) => b.chosen);

          return (
            <li
              key={choiceStage.id}
              className={`rounded-xl border p-3 text-xs ${
                isCurrentChoice
                  ? "border-[#f0c36a] bg-[#2a1d13]"
                  : anyChosen
                    ? "border-[#d4a054]/45 bg-[#1b1410]"
                    : "border-[#3a2a1c] bg-[#17110d]"
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#5c3518] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#f0c36a]">
                    Bifurcação
                  </span>
                  <span className="font-semibold text-[#f3e6d0]">{choiceStage.title}</span>
                </div>
                {isCurrentChoice && (
                  <span className="rounded-full bg-[#c45c26]/25 px-2 py-0.5 text-[10px] font-semibold text-[#ffd8a8]">
                    Decisão atual
                  </span>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {branches.map((branch) => {
                  const activeOnBranch = branch.branchStages.some((s) => s.id === activeStageId);
                  const doneOnBranch =
                    branch.chosen &&
                    branch.branchStages.every((s) => completed.has(s.id));
                  const dimmed = anyChosen && !branch.chosen;

                  return (
                    <div
                      key={branch.optionId}
                      className={`overflow-hidden rounded-lg border transition-opacity ${
                        activeOnBranch
                          ? "border-[#f0c36a] bg-[#2c1e13]"
                          : branch.chosen
                            ? "border-[#4b8a5b]/70 bg-[#15261b]"
                            : dimmed
                              ? "border-dashed border-[#3a2a1c] bg-[#140f0c]/60 opacity-55"
                              : "border-[#3a2a1c] bg-[#1c140f]"
                      }`}
                    >
                      {branch.imageUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={branch.imageUrl}
                          alt={branch.label}
                          className="aspect-[16/7] w-full object-cover opacity-90"
                        />
                      )}
                      <div className="space-y-1 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          {branch.routeBadge && (
                            <span className="text-[10px] font-medium text-[#d4a054]">
                              {branch.routeBadge}
                            </span>
                          )}
                          <span className="text-[10px] font-semibold">
                            {activeOnBranch ? (
                              <span className="text-[#ffd8a8]">★ Em curso</span>
                            ) : doneOnBranch ? (
                              <span className="text-[#9de6b1]">✓ Escolhido</span>
                            ) : branch.chosen ? (
                              <span className="text-[#9de6b1]">Escolhido</span>
                            ) : dimmed ? (
                              <span className="text-[#8f7b65]">Rota alternativa</span>
                            ) : (
                              <span className="text-[#b9a48a]">Caminho possível</span>
                            )}
                          </span>
                        </div>
                        <p className="font-medium text-[#f3e6d0]">{branch.label}</p>
                        {branch.branchStages.length > 0 && (
                          <p className="text-[10px] text-[#b9a48a]">
                            {branch.branchStages.map((s) => s.title).join(" → ")}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
