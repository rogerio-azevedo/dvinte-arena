import type { EquipSlot } from "@/lib/rules/types";
import type { ItemSlot } from "@/lib/data/srd";

export function ItemIcon({ slot, magical = false }: { slot: EquipSlot | ItemSlot; magical?: boolean }) {
  const color = magical ? "#f0c36a" : "#d4a054";
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
      <IconShape slot={slot} color={color} />
    </svg>
  );
}

function IconShape({ slot, color }: { slot: EquipSlot | ItemSlot; color: string }) {
  if (slot === "weapon" || slot === "weapon2") {
    return <path d="M8 24 L20 6 h3 l-12 18 h-3z M18 8 l6 6" fill={color} />;
  }
  if (slot === "armor") {
    return <path d="M8 8 h16 l-2 16 H10 L8 8z M12 8 c0 4 8 4 8 0" fill="none" stroke={color} strokeWidth="2" />;
  }
  if (slot === "shield") {
    return <path d="M16 5 l8 3 v8 c0 6-5 9-8 11 c-3-2-8-5-8-11 V8z" fill={color} />;
  }
  if (slot === "ring" || slot === "ring1" || slot === "ring2") {
    return <circle cx="16" cy="16" r="7" fill="none" stroke={color} strokeWidth="3" />;
  }
  if (slot === "head") return <circle cx="16" cy="14" r="7" fill={color} />;
  if (slot === "neck") return <path d="M8 20 h16 l-2 4 H10z M10 20 c2-6 10-6 12 0" fill="none" stroke={color} strokeWidth="2" />;
  if (slot === "shoulders") return <path d="M4 18 q6-8 12-2 q6-6 12 2 l-2 4 H6z" fill={color} />;
  if (slot === "arms") return <path d="M6 10 h6 v12 H6z M20 10 h6 v12 h-6z" fill={color} />;
  if (slot === "hands") return <path d="M8 16 c0-6 6-6 6 0 v6 H8z M18 16 c0-6 6-6 6 0 v6 h-6z" fill={color} />;
  return <path d="M6 14 h8 l2 8 H8z M18 14 h8 l-2 8 h-8z" fill={color} />;
}
