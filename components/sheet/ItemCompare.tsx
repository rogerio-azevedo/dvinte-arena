import type { ItemComparison } from "@/lib/game/inventory";
import { formatSigned } from "@/lib/game/labels";

export function ItemCompare({
  comparison,
  editable,
  busy,
  equippedSlot,
  onEquip,
  onUnequip,
}: {
  comparison: ItemComparison | null;
  editable: boolean;
  busy: boolean;
  equippedSlot: boolean;
  onEquip: (slot?: "weapon" | "weapon2") => void;
  onUnequip: () => void;
}) {
  if (!comparison) return <p className="text-sm text-[#b9a48a]">Escolha um item para ver o que muda.</p>;
  const delta = comparison.ac.to - comparison.ac.from;
  const weapon = comparison.item.slot === "weapon";
  return (
    <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
      <p className="text-sm text-[#f0e2c0]">{comparison.item.name}</p>
      <p className="mt-1 text-xs text-[#b9a48a]">{comparison.item.summary}</p>
      <p className="mt-2 text-xs text-[#b9a48a]">
        {comparison.equipped?.id === comparison.item.id
          ? "Equipado"
          : `No lugar de ${comparison.equipped?.name ?? "um espaço vazio"}`}
      </p>
      <p className="mt-1 text-xs text-[#d4a054]">
        CA {comparison.ac.from} → {comparison.ac.to} ({formatSigned(delta)}) · Ataque {formatSigned(comparison.attack.from)} →{" "}
        {formatSigned(comparison.attack.to)}
      </p>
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
      {editable && equippedSlot && comparison.slot !== "weapon" && (
        <button
          type="button"
          className="mt-3 rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#d4a054] disabled:opacity-40"
          disabled={busy}
          onClick={onUnequip}
        >
          Remover
        </button>
      )}
    </div>
  );
}
