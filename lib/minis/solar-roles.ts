// Visual archetypes are independent of the playable classes and shop inventory.
export const SOLAR_ROLES = [
  { id: "fighter", m: "Guerreiro", f: "Guerreira", weaponId: "longsword" },
  { id: "ranger", m: "Arqueiro", f: "Arqueira", weaponId: "longbow" },
  { id: "cleric", m: "Clérigo", f: "Clériga", weaponId: "mace" },
  { id: "rogue", m: "Ladino", f: "Ladina", weaponId: "dagger" },
  { id: "barbarian", m: "Bárbaro", f: "Bárbara", weaponId: "battleaxe" },
  { id: "paladin", m: "Paladino", f: "Paladina", weaponId: "longsword" },
  { id: "wizard", m: "Mago", f: "Maga", weaponId: "quarterstaff" },
  { id: "sorcerer", m: "Feiticeiro", f: "Feiticeira", weaponId: "quarterstaff" },
  { id: "druid", m: "Druida", f: "Druida", weaponId: "quarterstaff" },
  { id: "monk", m: "Monge", f: "Monja", weaponId: "quarterstaff" },
  { id: "bard", m: "Bardo", f: "Barda", weaponId: "rapier" },
] as const;

export type SolarRole = (typeof SOLAR_ROLES)[number]["id"];

export function solarRole(tokenId: string) {
  if (!tokenId.startsWith("solar-")) return undefined;
  const id = tokenId.split("-")[1];
  return SOLAR_ROLES.find((role) => role.id === id);
}
