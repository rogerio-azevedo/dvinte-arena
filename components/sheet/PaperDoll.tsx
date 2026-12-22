import { getCatalogItem } from "@/lib/data/srd";
import { defaultTokenForClass } from "@/lib/minis/kaykit";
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
  tokenId,
  previewing = false,
  onSelect,
  onDropItem,
  onEditToken,
}: {
  build: CharacterBuild;
  selectedSlot: EquipSlot | null;
  editable: boolean;
  tokenId?: string;
  previewing?: boolean;
  onSelect: (slot: EquipSlot) => void;
  onDropItem: (itemId: string, slot: EquipSlot) => void;
  onEditToken?: () => void;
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
      <div className="grid content-start gap-2">{LEFT.map((id) => <div key={id}>{slot(id)}</div>)}</div>
      <div className="relative min-w-0">
        <TokenPreview
          classId={build.classId}
          spells={build.spells}
          tokenId={tokenId ?? build.tokenId ?? defaultTokenForClass(build.classId)}
          weaponId={getCatalogItem(build.weaponId)?.baseId ?? build.weaponId}
          shield={Boolean(build.shieldId && build.shieldId !== "none")}
        />
        {previewing ? (
          <span className="pointer-events-none absolute right-2 top-2 z-10 rounded-full border border-[#d4a054]/60 bg-[#140f0c]/85 px-2.5 py-1 text-[11px] font-medium text-[#efc383] backdrop-blur-sm">
            Prévia
          </span>
        ) : onEditToken ? (
          <button
            type="button"
            className="absolute right-2 top-2 z-10 rounded-full border border-[#5c432b] bg-[#140f0c]/85 px-2.5 py-1 text-[11px] font-medium text-[#d4a054] backdrop-blur-sm transition hover:border-[#d4a054] hover:text-[#f3e6d0]"
            onClick={onEditToken}
          >
            Editar token
          </button>
        ) : null}
      </div>
      <div className="grid content-start gap-2">{RIGHT.map((id) => <div key={id}>{slot(id)}</div>)}</div>
      <div className="col-span-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {slot("weapon")}
        {slot("weapon2")}
        {slot("feet")}
        {slot("shield")}
      </div>
    </div>
  );
}
