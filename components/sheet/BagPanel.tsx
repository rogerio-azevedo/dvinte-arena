import { getCatalogItem } from "@/lib/data/srd";
import { ItemIcon } from "./ItemIcon";

export function BagPanel({
  ids,
  selectedId,
  editable,
  onSelect,
  onUse,
}: {
  ids: string[];
  selectedId: string | null;
  editable: boolean;
  onSelect: (id: string) => void;
  onUse: (id: string) => void;
}) {
  if (ids.length === 0) {
    return <p className="text-sm text-[#b9a48a]">A mochila está vazia. Itens ganhos nas etapas aparecem aqui.</p>;
  }
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {ids.map((id, index) => {
        const item = getCatalogItem(id);
        return (
          <li key={`${id}-${index}`}>
            <button
              type="button"
              draggable={editable}
              className={`flex h-24 w-full flex-col items-center justify-center rounded-xl border px-1 text-center ${
                selectedId === id ? "border-[#c45c26] bg-[#2a1c14]" : "border-[#3a2a1c] bg-[#140f0c]"
              }`}
              onClick={() => onSelect(id)}
              onDoubleClick={() => editable && onUse(id)}
              onDragStart={(event) => event.dataTransfer.setData("text/plain", id)}
            >
              <ItemIcon slot={item?.slot ?? "weapon"} magical={item?.magical} />
              <span className="mt-1 line-clamp-2 text-[10px] leading-3 text-[#b9a48a]">{item?.name ?? id}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
