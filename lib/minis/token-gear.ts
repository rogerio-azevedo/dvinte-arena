import { elandor } from "./elandor";
import { solarRole } from "./solar-roles";
import { getCatalogItem } from "@/lib/data/srd";
import {
  SUGGESTED_KITS,
  budgetCp,
  ownedIds,
  shopItems,
  spentCp,
} from "@/lib/game/shop";

const roles: Record<string, string> = {
  knight: "fighter",
  ranger: "ranger",
  mage: "wizard",
  "rogue-unhooded": "rogue",
  "rogue-hooded": "rogue",
  barbarian: "barbarian",
  "mago-de-safira": "wizard",
  "dvinte-guerreiro": "fighter",
  "dvinte-mago": "wizard",
  "dvinte-arqueiro": "ranger",
  "dvinte-clerigo": "cleric",
  "dvinte-ladino": "rogue",
};
export const visualRole = (id: string) => elandor(id)?.role ?? roles[id] ?? id.split("-")[1];
export function visualKit(tokenId: string) {
  const kit = SUGGESTED_KITS[visualRole(tokenId)];
  const hero = elandor(tokenId);
  if (hero) return { weaponId: hero.weaponId, shieldId: hero.role === "paladin" ? kit.shieldId : null, armorId: kit.armorId };
  const role = solarRole(tokenId);
  if (!role) return kit;
  return { weaponId: role.weaponId, shieldId: kit?.shieldId ?? null, armorId: kit?.armorId ?? null };
}

export function previewGear(
  tokenId: string,
  weaponId: string,
  shield: boolean,
  suggestedBow?: string,
) {
  const item = getCatalogItem(weaponId);
  const base = item?.baseId ?? weaponId;
  const equipped = { weaponId: base, shield: shield && !item?.twoHanded };
  const kit = visualKit(tokenId);
  const bow = kit?.weaponId === "longbow";
  const native = kit
    ? {
        weaponId:
          bow &&
          (base === "shortbow" ||
            getCatalogItem(suggestedBow)?.baseId === "shortbow")
            ? "shortbow"
            : kit.weaponId,
        shield: Boolean(kit.shieldId),
      }
    : equipped;
  return {
    equipped,
    native,
    differs: native.weaponId !== base || native.shield !== equipped.shield,
  };
}

type DraftGear = {
  classId: string;
  level: number;
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  bag: string[];
};
// Only the creation shop can exchange unpurchased items. Never mutate a saved inventory.
export function bowOffer(draft: DraftGear) {
  const { bag, weaponId, shieldId, classId, level, armorId } = draft;
  const isBow = (id: string) =>
    ["longbow", "shortbow"].includes(getCatalogItem(id)?.baseId ?? id);
  if (isBow(weaponId)) return null;
  const allowed = shopItems(classId).filter(
    (item) => item.slot === "weapon" && isBow(item.id),
  );
  const owned = bag.find((id) => allowed.some((item) => item.id === id));
  for (const id of owned ? [owned] : ["longbow", "shortbow"]) {
    if (!allowed.some((item) => item.id === id)) continue;
    const nextBag = [...bag];
    if (owned) {
      nextBag.splice(nextBag.indexOf(owned), 1);
      nextBag.push(weaponId);
      if (shieldId && shieldId !== "none") nextBag.push(shieldId);
    }
    const next = { weaponId: id, shieldId: null, armorId, bag: nextBag };
    const left = budgetCp(classId, level) - spentCp(ownedIds(next));
    if (left >= 0) return { ...next, left, owned: Boolean(owned) };
  }
  return null;
}
