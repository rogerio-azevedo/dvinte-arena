import { resolveBuildItem, type CatalogItem } from "@/lib/data/srd";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";
import { itemSlotLabel } from "@/lib/game/inventory";
import { ItemIcon } from "./ItemIcon";

export function ItemSlot({
  build,
  slot,
  itemId,
  selected,
  editable,
  onSelect,
  onDropItem,
}: {
  build?: Pick<CharacterBuild, "inventoryInstances">;
  slot: EquipSlot;
  itemId: string | null;
  selected: boolean;
  editable: boolean;
  onSelect: () => void;
  onDropItem?: (itemId: string) => void;
}) {
  const item: CatalogItem | null = itemId ? resolveBuildItem(build ?? {}, itemId) : null;
  return (
    <button
      type="button"
      data-slot={slot}
      className={`flex h-[4.5rem] w-full flex-col items-center justify-center rounded-xl border px-1 text-center ${
        selected ? "border-[#c45c26] bg-[#2a1c14]" : "border-[#3a2a1c] bg-[#140f0c]"
      } ${item?.magical ? "shadow-[inset_0_0_0_1px_rgba(240,195,106,0.45)]" : ""}`}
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
      <ItemIcon slot={slot} magical={Boolean(item?.magical)} />
      <span className="mt-1 line-clamp-2 text-[10px] leading-3 text-[#b9a48a]">
        {item?.name ?? itemSlotLabel(slot)}
      </span>
    </button>
  );
}
