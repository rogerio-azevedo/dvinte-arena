"use client";

import { useMemo, useState } from "react";
import type {
  EffectiveActiveEffectItem,
  EffectiveEffectCategory,
} from "@/lib/rules/effective-sheet";

type EffectFilter = "all" | "positive" | "negative" | "expiring" | "long-perm" | "suppressed";
type EffectSort = "expiration" | "category" | "name";

const CATEGORY_LABEL_PT: Record<EffectiveEffectCategory, string> = {
  buff: "Buff",
  debuff: "Debuff",
  condition: "Condição",
  transformation: "Forma",
  aura: "Aura",
  resource: "Recurso",
};

const CATEGORY_ORDER: Record<EffectiveEffectCategory, number> = {
  transformation: 0,
  buff: 1,
  aura: 2,
  resource: 3,
  condition: 4,
  debuff: 5,
};

const STATE_BADGE: Record<
  EffectiveActiveEffectItem["effectiveState"],
  { label: string; cls: string }
> = {
  applied: {
    label: "Aplicado",
    cls: "border-emerald-500/40 bg-emerald-950/60 text-emerald-200",
  },
  partial: {
    label: "Parcial",
    cls: "border-amber-500/45 bg-amber-950/60 text-amber-200",
  },
  suppressed: {
    label: "Suprimido",
    cls: "border-rose-500/45 bg-rose-950/60 text-rose-200",
  },
  contextual: {
    label: "Contextual",
    cls: "border-sky-500/45 bg-sky-950/60 text-sky-200",
  },
  info: {
    label: "Ativo",
    cls: "border-[#5a4632] bg-[#241a12] text-[#d9c7ad]",
  },
};

function durationBadgeClass(item: EffectiveActiveEffectItem): string {
  if (item.duration.expiresNextRound) {
    return "border-rose-400/80 bg-rose-950/85 text-rose-100";
  }
  if (item.duration.expiringSoon) {
    return "border-amber-400/75 bg-amber-950/80 text-amber-100";
  }
  if (item.duration.isPermanent) {
    return "border-violet-500/50 bg-violet-950/65 text-violet-200";
  }
  if (item.duration.isPersistent24h) {
    return "border-amber-400/55 bg-amber-950/65 text-amber-100";
  }
  if (item.duration.kind === "concentration" || item.duration.kind === "sustained") {
    return "border-sky-500/45 bg-sky-950/60 text-sky-200";
  }
  if (item.duration.kind === "unknown-gm") {
    return "border-[#66513c] bg-[#211710] text-[#c9b498]";
  }
  if (item.duration.isLongDuration) {
    return "border-teal-500/45 bg-teal-950/60 text-teal-200";
  }
  return "border-[#4b3826] bg-[#1e150e] text-[#f0c36a]";
}

function durationTooltipPt(item: EffectiveActiveEffectItem): string {
  const parts = [`Duração restante: ${item.duration.labelPt}`];
  if (item.duration.initialLabelPt) {
    parts.push(`Inicial: ${item.duration.initialLabelPt}`);
  }
  if (item.duration.metamagicBadgePt) {
    parts.push(item.duration.metamagicBadgePt);
  }
  if (item.duration.expiresNextRound) {
    parts.push("Expira na próxima rodada!");
  } else if (item.duration.expiringSoon) {
    parts.push("Expira em breve (≤ 3 rodadas).");
  }
  return parts.join(" · ");
}

function normalizeQuery(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function ActiveEffectsPanel({
  effects,
  hasLiveState,
  liveStateLabelPt,
}: {
  effects: readonly EffectiveActiveEffectItem[];
  hasLiveState: boolean;
  liveStateLabelPt?: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<EffectFilter>("all");
  const [sort, setSort] = useState<EffectSort>("expiration");
  const [grouped, setGrouped] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => {
    let positive = 0;
    let negative = 0;
    let expiring = 0;
    let longPerm = 0;
    let suppressed = 0;
    for (const item of effects) {
      if (item.polarity === "positive") positive += 1;
      if (item.polarity === "negative") negative += 1;
      if (item.duration.expiringSoon) expiring += 1;
      if (item.duration.isLongDuration || item.duration.isPermanent || item.duration.isPersistent24h) {
        longPerm += 1;
      }
      if (item.effectiveState === "suppressed" || item.effectiveState === "partial") {
        suppressed += 1;
      }
    }
    return { total: effects.length, positive, negative, expiring, longPerm, suppressed };
  }, [effects]);

  const filtered = useMemo(() => {
    const terms = normalizeQuery(query).split(/\s+/).filter(Boolean);
    const list = effects.filter((item) => {
      if (filter === "positive" && item.polarity !== "positive") return false;
      if (filter === "negative" && item.polarity !== "negative") return false;
      if (filter === "expiring" && !item.duration.expiringSoon) return false;
      if (
        filter === "long-perm" &&
        !item.duration.isLongDuration &&
        !item.duration.isPermanent &&
        !item.duration.isPersistent24h
      ) {
        return false;
      }
      if (
        filter === "suppressed" &&
        item.effectiveState !== "suppressed" &&
        item.effectiveState !== "partial"
      ) {
        return false;
      }
      if (terms.length > 0) {
        const hay = normalizeQuery(
          `${item.name} ${item.originLabelPt} ${item.descriptionPt} ${item.bonusTypeLabelPt ?? ""} ${item.duration.metamagicBadgePt ?? ""} ${item.affectedFields.join(" ")}`,
        );
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });

    return list.slice().sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "pt-BR");
      if (sort === "category") {
        return (
          CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] ||
          a.duration.sortOrderSeconds - b.duration.sortOrderSeconds ||
          a.name.localeCompare(b.name, "pt-BR")
        );
      }
      return (
        a.duration.sortOrderSeconds - b.duration.sortOrderSeconds ||
        a.name.localeCompare(b.name, "pt-BR")
      );
    });
  }, [effects, filter, query, sort]);

  const sections = useMemo(() => {
    if (grouped) {
      const byCat = new Map<EffectiveEffectCategory, EffectiveActiveEffectItem[]>();
      for (const item of filtered) {
        const bucket = byCat.get(item.category) ?? [];
        bucket.push(item);
        byCat.set(item.category, bucket);
      }
      return Array.from(byCat.entries())
        .sort(([a], [b]) => CATEGORY_ORDER[a] - CATEGORY_ORDER[b])
        .map(([cat, items]) => ({
          key: cat,
          label: `${CATEGORY_LABEL_PT[cat]} (${items.length})`,
          tone: cat === "debuff" || cat === "condition" ? ("negative" as const) : ("neutral" as const),
          items,
        }));
    }

    // Separação direta e compacta entre Buffs e Debuffs/Condições quando ambos estão presentes na visão geral
    if (filter === "all" && !query.trim()) {
      const buffs = filtered.filter((i) => i.polarity === "positive");
      const debuffs = filtered.filter((i) => i.polarity === "negative");
      const neutral = filtered.filter((i) => i.polarity === "neutral");
      if (buffs.length > 0 && debuffs.length > 0) {
        return [
          {
            key: "group-buffs",
            label: `Buffs (${buffs.length})`,
            tone: "positive" as const,
            items: buffs,
          },
          {
            key: "group-debuffs",
            label: `Debuffs & Condições (${debuffs.length})`,
            tone: "negative" as const,
            items: debuffs,
          },
          ...(neutral.length > 0
            ? [
                {
                  key: "group-neutral",
                  label: `Estados (${neutral.length})`,
                  tone: "neutral" as const,
                  items: neutral,
                },
              ]
            : []),
        ];
      }
    }

    return [{ key: "all", label: null as string | null, tone: "neutral" as const, items: filtered }];
  }, [filter, filtered, grouped, query]);

  if (!hasLiveState) {
    return (
      <section
        aria-label="Efeitos ativos"
        data-testid="active-effects-panel"
        className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs text-[#b9a48a]"
      >
        <p className="font-semibold text-[#f0c36a]">Sem combate ou sessão ativa</p>
        <p className="mt-1 leading-relaxed">
          Durações de buffs, debuffs, condições e transformações só são exibidas quando há um
          combate ou sessão ativa conectada. Nenhum bônus hipotético é aplicado na ficha base.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Efeitos ativos"
      data-testid="active-effects-panel"
      className="grid min-w-0 gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-xs text-[#f3e6d0]"
    >
      {/* Cabeçalho compacto + resumo Buffs / Debuffs / Alerta de expiração */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f0c36a]">
            Buffs & Debuffs ativos ({counts.total})
          </h3>
          {liveStateLabelPt && (
            <p className="truncate text-[10px] text-[#9b866e]">{liveStateLabelPt}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {counts.expiring > 0 && (
            <button
              type="button"
              data-testid="effects-expiring-alert"
              onClick={() => setFilter((cur) => (cur === "expiring" ? "all" : "expiring"))}
              className="rounded-full border border-amber-400/75 bg-amber-950/80 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:border-amber-300"
            >
              ⚠ {counts.expiring} expirando
            </button>
          )}
          {counts.total >= 4 && (
            <button
              type="button"
              aria-pressed={grouped}
              onClick={() => setGrouped((v) => !v)}
              className={`rounded-full border px-2 py-0.5 text-[10px] ${
                grouped
                  ? "border-[#d4a054] bg-[#2a1c14] text-[#f0c36a]"
                  : "border-[#3a2a1c] text-[#b9a48a] hover:border-[#d4a054]/60"
              }`}
            >
              {grouped ? "Agrupado" : "Agrupar"}
            </button>
          )}
        </div>
      </div>

      {counts.total > 0 && (
        <div className="grid min-w-0 gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <input
              type="search"
              aria-label="Buscar efeito ativo"
              placeholder="Buscar buff, debuff ou campo…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#1c140e] px-2 py-1 text-xs text-[#f3e6d0] placeholder:text-[#8f7b65] focus:border-[#d4a054] focus:outline-none"
            />
            <select
              aria-label="Ordenar efeitos ativos"
              value={sort}
              onChange={(e) => setSort(e.target.value as EffectSort)}
              className="shrink-0 rounded-lg border border-[#3a2a1c] bg-[#1c140e] px-2 py-1 text-[11px] text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none"
            >
              <option value="expiration">Expiração</option>
              <option value="category">Categoria</option>
              <option value="name">Nome</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["all", `Todos (${counts.total})`],
                ["positive", `Buffs/Positivos (${counts.positive})`],
                ["negative", `Debuffs/Negativos (${counts.negative})`],
                ...(counts.expiring > 0
                  ? ([["expiring", `Expirando (${counts.expiring})`]] as const)
                  : []),
                ["long-perm", `Longos/Perm. (${counts.longPerm})`],
                ...(counts.suppressed > 0
                  ? ([["suppressed", `Não cumul. (${counts.suppressed})`]] as const)
                  : []),
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  filter === id
                    ? "bg-[#c45c26] font-medium text-white"
                    : id === "expiring"
                      ? "border border-amber-400/60 bg-amber-950/50 text-amber-200 hover:border-amber-300"
                      : "border border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a] hover:border-[#d4a054]/50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {counts.total === 0 ? (
        <p className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#18110c] px-3 py-2 text-[11px] text-[#9b866e]">
          Nenhum buff, debuff ou condição ativa neste momento.
        </p>
      ) : filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#18110c] px-3 py-2 text-[11px] text-[#9b866e]">
          Nenhum efeito corresponde ao filtro atual.
        </p>
      ) : (
        <div className="grid max-h-[28rem] min-w-0 gap-2 overflow-y-auto pr-0.5">
          {sections.map((section) => (
            <div key={section.key} className="grid min-w-0 gap-1.5">
              {section.label && (
                <p
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    section.tone === "positive"
                      ? "text-emerald-300"
                      : section.tone === "negative"
                        ? "text-rose-300"
                        : "text-[#b9a48a]"
                  }`}
                >
                  {section.label}
                </p>
              )}
              {section.items.map((item) => {
                const expanded = Boolean(expandedIds[item.id]);
                const stateBadge = STATE_BADGE[item.effectiveState];
                const showInitial =
                  Boolean(item.duration.initialLabelPt) &&
                  item.duration.totalSeconds !== null &&
                  item.duration.remainingSeconds !== null &&
                  item.duration.remainingSeconds !== item.duration.totalSeconds;
                return (
                  <article
                    key={item.id}
                    data-testid={`active-effect-card-${item.effectSpecId}`}
                    className={`min-w-0 rounded-xl border p-2 ${
                      item.duration.expiresNextRound
                        ? "border-rose-400/60 bg-[#221210]"
                        : item.duration.expiringSoon
                          ? "border-amber-400/50 bg-[#1f160e]"
                          : item.polarity === "negative"
                            ? "border-rose-500/35 bg-[#1e1211]"
                            : item.effectiveState === "suppressed"
                              ? "border-amber-500/30 bg-[#1a140e]"
                              : "border-[#3a2a1c] bg-[#19120d]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={expanded}
                      title={durationTooltipPt(item)}
                      onClick={() =>
                        setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="flex w-full min-w-0 items-start justify-between gap-2 text-left"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span aria-hidden="true" className="text-xs leading-none">
                            {item.icon}
                          </span>
                          <span
                            className={`font-semibold leading-tight ${
                              item.effectiveState === "suppressed"
                                ? "text-[#b9a48a] line-through"
                                : "text-[#f3e6d0]"
                            }`}
                          >
                            {item.name}
                          </span>
                          <span
                            className={`rounded-full border px-1.5 py-0 text-[9px] ${stateBadge.cls}`}
                          >
                            {stateBadge.label}
                          </span>
                          {item.duration.metamagicBadgePt && (
                            <span
                              data-testid="effect-metamagic-badge"
                              className="rounded-full border border-amber-400/55 bg-amber-950/65 px-1.5 py-0 text-[9px] font-medium text-amber-100"
                            >
                              {item.duration.metamagicBadgePt}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[#b9a48a]">
                          <span>{CATEGORY_LABEL_PT[item.category]}</span>
                          {item.bonusTypeLabelPt && (
                            <>
                              <span>·</span>
                              <span className="text-[#e6c489]">{item.bonusTypeLabelPt}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className="truncate">{item.originLabelPt}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${durationBadgeClass(item)}`}
                        >
                          {item.duration.expiringSoon ? "⚠ " : ""}
                          {item.duration.labelPt}
                        </span>
                        <span className="text-[9px] text-[#9b866e]">
                          {item.duration.expiresNextRound
                            ? "Última rod. · "
                            : item.duration.expiringSoon
                              ? "Expira já · "
                              : showInitial
                                ? `de ${item.duration.initialLabelPt} · `
                                : ""}
                          {expanded ? "▲" : "▼"}
                        </span>
                      </div>
                    </button>

                    {item.affectedFields.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.affectedFields.map((field) => (
                          <span
                            key={field}
                            className="rounded bg-[#251b13] px-1.5 py-0 text-[10px] text-[#d6c2a5]"
                          >
                            {field}
                          </span>
                        ))}
                      </div>
                    )}

                    {item.stackingNotesPt.length > 0 && !expanded && (
                      <p className="mt-1 text-[10px] text-amber-300/95">
                        {item.stackingNotesPt[0]}
                      </p>
                    )}

                    {expanded && (
                      <div className="mt-1.5 space-y-1 border-t border-[#2d2016] pt-1.5 text-[11px] text-[#d9c7ad]">
                        <p className="leading-relaxed">{item.descriptionPt}</p>
                        <div className="flex flex-wrap gap-1.5 text-[10px] text-[#9b866e]">
                          <span>{item.dispellable ? "Dissipável" : "Não dissipável"}</span>
                          {item.duration.initialLabelPt && (
                            <span>· Inicial: {item.duration.initialLabelPt}</span>
                          )}
                          {item.casterLevel !== undefined && <span>· NC {item.casterLevel}</span>}
                          {item.school && <span>· Escola: {item.school}</span>}
                          {item.duration.isPersistent24h && (
                            <span>· Magia Persistente (24h, não permanente)</span>
                          )}
                          {item.duration.isExtended && <span>· Magia Estendida (2× duração)</span>}
                          {item.duration.isPermanent && <span>· Efeito permanente</span>}
                        </div>
                        {item.stackingNotesPt.length > 0 && (
                          <ul className="space-y-0.5 rounded-lg border border-amber-500/35 bg-amber-950/35 px-2 py-1 text-[10px] text-amber-200">
                            {item.stackingNotesPt.map((note, idx) => (
                              <li key={idx}>• {note}</li>
                            ))}
                          </ul>
                        )}
                        {item.manualNotesPt.length > 0 && (
                          <ul className="space-y-0.5 rounded-lg border border-sky-500/30 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-200">
                            {item.manualNotesPt.map((note, idx) => (
                              <li key={idx}>ℹ {note}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
