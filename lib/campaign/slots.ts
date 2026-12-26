import { createInitialCampaignSave, parseCampaignSave } from "./storage";
import { CAMPAIGN_STORAGE_KEY, type CampaignSaveLoadResult } from "./types";

const PREFIX = CAMPAIGN_STORAGE_KEY + ":slot:";
const LEGACY = PREFIX + "legacy:Partida%20anterior";
type SlotsStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem">;
export type CampaignSlot = { key: string; name: string; snapshot: CampaignSaveLoadResult };

/** Copy byte-for-byte, never remove or rewrite old storage. The deterministic
 * key makes migration safe to repeat after reload. Failed writes propagate. */
export function listCampaignSlots(storage: SlotsStorage): CampaignSlot[] {
  const legacy = storage.getItem(CAMPAIGN_STORAGE_KEY);
  if (legacy && storage.getItem(LEGACY) === null) storage.setItem(LEGACY, legacy);
  const slots: CampaignSlot[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const raw = storage.getItem(key);
    if (raw === null) continue;
    const label = key.slice(PREFIX.length).split(":").slice(1).join(":");
    let name = "Partida local";
    try { name = decodeURIComponent(label) || name; } catch { /* invalid label */ }
    slots.push({ key, name, snapshot: parseCampaignSave(raw) });
  }
  return slots.sort((a,b) => b.snapshot.save.updatedAt.localeCompare(a.snapshot.save.updatedAt));
}

export function createCampaignSlot(storage: SlotsStorage, name: string, id: string): CampaignSlot {
  if (!name.trim() || name.trim().length > 80 || !/^[a-zA-Z0-9-]+$/.test(id) || id === "legacy")
    throw new Error("Informe um nome de até 80 caracteres.");
  const key = PREFIX + id + ":" + encodeURIComponent(name.trim());
  // Even a collision must not overwrite an existing save.
  for (let i=0;i<storage.length;i++) {
    if (storage.key(i)?.startsWith(PREFIX + id + ":")) throw new Error("Identificador de partida já existe.");
  }
  const save = createInitialCampaignSave();
  storage.setItem(key, JSON.stringify(save));
  return { key, name: name.trim(), snapshot: { save, source: "fresh" } };
}

/** Only a selected local slot may be deleted. For the migrated legacy slot,
 * remove its old source first so listCampaignSlots cannot resurrect it.
 * If the second removal fails, the migrated copy still retains the save. */
export function deleteCampaignSlot(storage: Pick<Storage, "getItem" | "removeItem">, key: string): void {
  if (!key.startsWith(PREFIX) || !key.slice(PREFIX.length).includes(":") || storage.getItem(key) === null)
    throw new Error("Partida local não encontrada.");
  if (key === LEGACY) storage.removeItem(CAMPAIGN_STORAGE_KEY);
  storage.removeItem(key);
}
