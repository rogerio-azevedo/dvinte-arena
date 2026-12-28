import { resolveBuildItem, type CatalogItem } from "@/lib/data/srd";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";
import {
  findEquippedInstanceForSlot,
  findWildingClaspBindingForSlotOrInstance,
  itemHasWildProperty,
  type WildShapeEquipmentMaskEntry,
} from "@/lib/rules/wild-shape-equipment";
import { itemSlotLabel } from "@/lib/game/inventory";
import { ItemIcon } from "./ItemIcon";

const STATUS_PILL: Record<
  WildShapeEquipmentMaskEntry["status"],
  { label: string; cls: string }
> = {
  "preserved-wild": {
    label: "Wild",
    cls: "border-emerald-500/60 bg-emerald-950/90 text-emerald-200",
  },
  "preserved-clasp": {
    label: "Fecho",
    cls: "border-amber-400/65 bg-amber-950/90 text-amber-200",
  },
  compatible: {
    label: "Ativo",
    cls: "border-teal-500/55 bg-teal-950/90 text-teal-200",
  },
  melded: {
    label: "Fundido",
    cls: "border-[#5c4836] bg-[#1a130e]/95 text-[#9b866e]",
  },
  unavailable: {
    label: "Indisp.",
    cls: "border-rose-500/55 bg-rose-950/90 text-rose-200",
  },
};

export function ItemSlot({
  build,
  slot,
  itemId,
  selected,
  editable,
  liveEquipmentEntry,
  onSelect,
  onDropItem,
}: {
  build?: CharacterBuild;
  slot: EquipSlot;
  itemId: string | null;
  selected: boolean;
  editable: boolean;
  liveEquipmentEntry?: WildShapeEquipmentMaskEntry;
  onSelect: () => void;
  onDropItem?: (itemId: string) => void;
}) {
  const item: CatalogItem | null = itemId ? resolveBuildItem(build ?? {}, itemId) : null;
  const inst = build ? findEquippedInstanceForSlot(build, slot) : undefined;
  const hasWild =
    (slot === "armor" || slot === "shield") && itemHasWildProperty(itemId, inst, slot);
  const hasClasp = Boolean(
    build && itemId && findWildingClaspBindingForSlotOrInstance(build, { targetSlot: slot }),
  );
  const livePill = liveEquipmentEntry ? STATUS_PILL[liveEquipmentEntry.status] : null;
  const dimmed =
    liveEquipmentEntry?.status === "melded" || liveEquipmentEntry?.status === "unavailable";

  return (
    <button
      type="button"
      data-slot={slot}
      title={liveEquipmentEntry?.reasonPt}
      className={`relative flex h-[4.5rem] w-full flex-col items-center justify-center rounded-xl border px-1 text-center ${
        selected ? "border-[#c45c26] bg-[#2a1c14]" : "border-[#3a2a1c] bg-[#140f0c]"
      } ${item?.magical ? "shadow-[inset_0_0_0_1px_rgba(240,195,106,0.45)]" : ""} ${
        dimmed ? "opacity-60" : ""
      }`}
      onClick={onSelect}
      onDragOver={(event) => {
        if (!editable) return;
        event.preventDefault();
      }}
      onDrop={(event) => {
        if (!editable) return;
        event.preventDefault();
        const id = event.dataTransfer.getData("text/plain");
        if (id) onDropItem?.(id);
      }}
    >
      {livePill ? (
        <span
          data-testid={`slot-live-status-${slot}`}
          className={`absolute right-1 top-1 rounded-full border px-1 py-0 text-[8px] font-semibold uppercase tracking-wide ${livePill.cls}`}
        >
          {livePill.label}
        </span>
      ) : hasWild ? (
        <span
          data-testid={`slot-wild-badge-${slot}`}
          className="absolute right-1 top-1 rounded-full border border-emerald-500/55 bg-emerald-950/85 px-1 py-0 text-[8px] font-semibold uppercase tracking-wide text-emerald-200"
        >
          Wild
        </span>
      ) : hasClasp ? (
        <span
          data-testid={`slot-clasp-badge-${slot}`}
          className="absolute right-1 top-1 rounded-full border border-amber-400/60 bg-amber-950/85 px-1 py-0 text-[8px] font-semibold uppercase tracking-wide text-amber-200"
        >
          Fecho
        </span>
      ) : null}
      <ItemIcon slot={slot} magical={Boolean(item?.magical)} />
      <span className="mt-1 line-clamp-2 text-[10px] leading-3 text-[#b9a48a]">
        {item?.name ?? itemSlotLabel(slot)}
      </span>
    </button>
  );
}
