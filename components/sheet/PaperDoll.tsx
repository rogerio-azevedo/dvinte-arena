import { getCatalogItem } from "@/lib/data/srd";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";
import { TokenPreview } from "@/components/TokenPreview";
import { ItemSlot } from "./ItemSlot";

const LEFT: EquipSlot[] = ["head", "neck", "armor", "ring1"];
const RIGHT: EquipSlot[] = ["shoulders", "arms", "hands", "ring2"];

function itemOn(build: CharacterBuild, slot: EquipSlot): string | null {
  if (slot === "weapon") return build.weaponId;
  if (slot === "weapon2") return build.secondaryWeaponId ?? null;
  if (slot === "armor") return build.armorId;
  if (slot === "shield") return build.shieldId;
  return build.gear?.[slot] ?? null;
}

export function PaperDoll({
  build,
  selectedSlot,
  editable,
  onSelect,
  onDropItem,
}: {
  build: CharacterBuild;
  selectedSlot: EquipSlot | null;
  editable: boolean;
  onSelect: (slot: EquipSlot) => void;
  onDropItem: (itemId: string, slot: EquipSlot) => void;
}) {
  const slot = (id: EquipSlot) => (
    <ItemSlot
      slot={id}
      itemId={itemOn(build, id)}
      selected={selectedSlot === id}
      editable={editable}
      onSelect={() => onSelect(id)}
      onDropItem={(itemId) => onDropItem(itemId, id)}
    />
  );
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_5.5rem] gap-2">
      <div className="grid gap-2">{LEFT.map((id) => <div key={id}>{slot(id)}</div>)}</div>
      <TokenPreview classId={build.classId} spells={build.spells}
        tokenId={build.tokenId ?? "dvinte-guerreiro"}
        weaponId={getCatalogItem(build.weaponId)?.baseId ?? build.weaponId}
        shield={Boolean(build.shieldId)}
      />
      <div className="grid gap-2">{RIGHT.map((id) => <div key={id}>{slot(id)}</div>)}</div>
      <div className="col-span-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {slot("weapon")}
        {slot("weapon2")}
        {slot("feet")}
        {slot("shield")}
      </div>
    </div>
  );
}
