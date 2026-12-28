"use client";

import { useCompendium } from "@/components/compendium/CompendiumContext";
import { isCampaignArtifactItemId } from "@/lib/game/gm-campaign/artifacts";
import type { EquipmentComparisonMetric, ItemComparison } from "@/lib/game/inventory";
import { formatSigned, formatSpeed } from "@/lib/game/labels";

export function ItemCompare({
  comparison,
  editable,
  busy,
  equippedSlot,
  hasWildProperty = false,
  isWildingClaspItem = false,
  claspAttached = false,
  canAttachClasp = false,
  availableClaspCount = 0,
  onEquip,
  onUnequip,
  onAttachClasp,
  onDetachClasp,
}: {
  comparison: ItemComparison | null;
  editable: boolean;
  busy: boolean;
  equippedSlot: boolean;
  hasWildProperty?: boolean;
  isWildingClaspItem?: boolean;
  claspAttached?: boolean;
  canAttachClasp?: boolean;
  availableClaspCount?: number;
  onEquip: (slot?: "weapon" | "weapon2") => void;
  onUnequip: () => void;
  onAttachClasp?: () => void;
  onDetachClasp?: () => void;
}) {
  const { openEntry } = useCompendium();
  if (!comparison) return <p className="text-sm text-[#b9a48a]">Escolha um item para ver o que muda.</p>;
  const weapon = comparison.item.slot === "weapon";
  const isArtifact = isCampaignArtifactItemId(comparison.item.id);
  return (
    <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-[#f0e2c0]">{comparison.item.name}</p>
        {isArtifact ? (
          <span className="shrink-0 rounded-full border border-[#d4a054]/60 bg-[#2b1e12] px-2.5 py-0.5 text-[10px] font-medium text-[#f0c36a]">
            Artefato · Campanha
          </span>
        ) : (
          <button
            type="button"
            onClick={() => openEntry(comparison.item.id)}
            className="shrink-0 rounded-full border border-[#3a2a1c] px-2.5 py-0.5 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
          >
            Ver no compêndio
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-[#b9a48a]">{comparison.item.summary}</p>
      {hasWildProperty && (
        <p
          data-testid="item-compare-wild-note"
          className="mt-2 rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-2.5 py-1.5 text-[11px] text-emerald-200"
        >
          Propriedade Selvagem (Wild · SRD 3.5): preserva apenas bônus de armadura/escudo e
          aprimoramento na Forma Selvagem (sem penalidade de armadura nem limite de DES).
        </p>
      )}
      {isWildingClaspItem && (
        <p
          data-testid="item-compare-clasp-help"
          className="mt-2 rounded-lg border border-amber-500/45 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200"
        >
          Fecho Selvagem (Wilding Clasp · MIC p. 190): selecione um item vestido equipado na forma
          normal para prender este fecho (1 fecho por peça, sem espaço corporal extra).
        </p>
      )}
      {claspAttached && (
        <p
          data-testid="item-compare-clasp-attached"
          className="mt-2 rounded-lg border border-amber-400/50 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200"
        >
          Fecho Selvagem preso a esta instância: permanece ativo na Forma Selvagem quando a anatomia
          da forma puder vestir este espaço (não concede fala nem mãos).
        </p>
      )}
      <p className="mt-2 text-xs text-[#b9a48a]">
        {comparison.equipped?.id === comparison.item.id
          ? "Equipado"
          : `No lugar de ${comparison.equipped?.name ?? "um espaço vazio"}`}
      </p>
      {comparison.ok && comparison.metrics && (
        <section aria-label="Comparação do equipamento" className="mt-3 space-y-2">
          <p className="text-xs leading-relaxed text-[#cbb89a]">
            Prévia da ficha base equipada (sem buffs ou transformação){weapon && !equippedSlot ? " · mão principal" : ""}.
          </p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {comparison.metrics.map(metric => <ComparisonRow key={metric.id} metric={metric} />)}
          </ul>
        </section>
      )}
      {comparison.error && <p className="mt-2 text-xs text-red-400">{comparison.error}</p>}
      {editable && comparison.ok && !equippedSlot && weapon && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full bg-[#c45c26] px-3 py-1 text-xs text-white disabled:opacity-40"
            disabled={busy}
            onClick={() => onEquip("weapon")}
          >
            Equipar na mão
          </button>
          <button
            type="button"
            className="rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#d4a054] disabled:opacity-40"
            disabled={busy}
            onClick={() => onEquip("weapon2")}
          >
            Equipar como secundária
          </button>
        </div>
      )}
      {editable && comparison.ok && !equippedSlot && !weapon && (
        <button
          type="button"
          className="mt-3 rounded-full bg-[#c45c26] px-3 py-1 text-xs text-white disabled:opacity-40"
          disabled={busy}
          onClick={() => onEquip()}
        >
          Equipar
        </button>
      )}
      {editable && equippedSlot && (
        <div className="mt-3 flex flex-wrap gap-2">
          {comparison.slot !== "weapon" && (
            <button
              type="button"
              className="rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#d4a054] disabled:opacity-40"
              disabled={busy}
              onClick={onUnequip}
            >
              Remover
            </button>
          )}
          {claspAttached && onDetachClasp && (
            <button
              type="button"
              data-testid="btn-detach-clasp"
              className="rounded-full border border-amber-400/60 bg-amber-950/50 px-3 py-1 text-xs text-amber-200 hover:border-amber-300 disabled:opacity-40"
              disabled={busy}
              onClick={onDetachClasp}
            >
              Soltar Fecho Selvagem
            </button>
          )}
          {!claspAttached && canAttachClasp && availableClaspCount > 0 && onAttachClasp && (
            <button
              type="button"
              data-testid="btn-attach-clasp"
              className="rounded-full bg-[#b87b28] px-3 py-1 text-xs font-medium text-white hover:bg-[#cc8b33] disabled:opacity-40"
              disabled={busy}
              onClick={onAttachClasp}
            >
              Prender Fecho Selvagem ({availableClaspCount} livre{availableClaspCount > 1 ? "s" : ""})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ComparisonRow({ metric }: { metric: EquipmentComparisonMetric }) {
  const { from, to, label, format, lowerIsBetter } = metric;
  const unchanged = from === to;
  const numericDelta = typeof from === "number" && typeof to === "number" ? to - from : null;
  const rank = (v: number | string | null) => v === null ? Infinity : typeof v === "number" ? v : NaN;
  const difference = unchanged || format === "text" ? 0 : (rank(to) > rank(from) ? 1 : -1) * (lowerIsBetter ? -1 : 1);
  const color = difference > 0 ? "text-emerald-300" : difference < 0 ? "text-rose-300" : "text-[#cbb89a]";
  const state = unchanged ? "Sem alteração" : format === "text" ? "Alteração" : difference > 0 ? "Melhora" : "Perda";
  const formatValue = (v: number | string | null): string => {
    if (v === null) return "Sem limite";
    if (typeof v === "string") return v;
    if (format === "signed" || format === "limit") return formatSigned(v);
    if (format === "distance") return formatSpeed(v);
    if (format === "percent") return v + "%";
    return String(v);
  };
  const delta = numericDelta === null ? "" : format === "distance"
    ? (numericDelta > 0 ? "+" : "") + formatSpeed(numericDelta)
    : formatSigned(numericDelta) + (format === "percent" ? " p.p." : "");
  return (
    <li className={"min-w-0 rounded-md bg-black/25 px-2 py-1.5 text-xs leading-relaxed " + color} data-testid={"equipment-compare-" + metric.id}>
      <p className="break-words">{label} {formatValue(from)} → {formatValue(to)}{delta && !unchanged ? " (" + delta + ")" : ""}</p>
      <p className="text-[11px] font-medium">{difference > 0 ? "▲" : difference < 0 ? "▼" : "•"} {state}</p>
    </li>
  );
}
