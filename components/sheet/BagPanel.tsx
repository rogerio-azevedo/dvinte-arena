import { resolveBuildItem } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";
import { ItemIcon } from "./ItemIcon";

export function BagPanel({
  build,
  ids,
  selectedId,
  editable,
  onSelect,
  onUse,
}: {
  build?: Pick<CharacterBuild, "inventoryInstances">;
  ids: string[];
  selectedId: string | null;
  editable: boolean;
  onSelect: (id: string) => void;
  onUse: (id: string) => void;
}) {
  if (ids.length === 0) {
    return <p className="text-sm text-[#b9a48a]">A mochila está vazia. Itens ganhos nas etapas aparecem aqui.</p>;
  }
  const seenCounts = new Map<string, number>();
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {ids.map((id, index) => {
        const occurrence = seenCounts.get(id) ?? 0;
        seenCounts.set(id, occurrence + 1);
        const matchingInstances =
          build?.inventoryInstances?.filter((inst) => !inst.boundSlot && inst.itemId === id) ?? [];
        const inst = matchingInstances[occurrence];
        const item = resolveBuildItem(build ?? {}, inst?.instanceId ?? id);
        return (
          <li key={`${id}-${index}`}>
            <button
              type="button"
              draggable={editable}
              className={`relative flex h-24 w-full flex-col items-center justify-center rounded-xl border px-1 text-center ${
                selectedId === id ? "border-[#c45c26] bg-[#2a1c14]" : "border-[#3a2a1c] bg-[#140f0c]"
              }`}
              onClick={() => onSelect(id)}
              onDoubleClick={() => editable && onUse(id)}
              onDragStart={(event) => event.dataTransfer.setData("text/plain", id)}
            >
              {inst?.maxCharges !== undefined && (
                <span className="absolute right-1 top-1 rounded bg-[#2a1d12] px-1 text-[9px] text-[#f0c36a]">
                  {inst.charges ?? inst.maxCharges}/{inst.maxCharges}
                </span>
              )}
              <ItemIcon slot={item?.slot ?? "weapon"} magical={item?.magical} />
              <span className="mt-1 line-clamp-2 text-[10px] leading-3 text-[#b9a48a]">
                {item?.name ?? id}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
