import type { ClassLevelCommandInput } from "@/lib/client/classes";
import type { EquipmentCommand, WildingClaspEquipmentCommand } from "@/lib/client/equipment";
import type { GrimoireCommandInput } from "@/lib/client/grimoire";
import type { ShopCommandInput, ShopTransactionResponse } from "@/lib/client/shop";
import type { FeatSelection } from "@/lib/game/feats";
import type { ProfileUpdateInput } from "@/lib/game/profile";
import type { Alignment, CharacterBuild } from "@/lib/rules/types";
import { gmFetch } from "@/components/gm-campaign/client-api";

export interface CampaignHeroSheetCallbacks {
  perform: (id: string, command: EquipmentCommand) => Promise<CharacterBuild>;
  performClasp: (id: string, command: WildingClaspEquipmentCommand) => Promise<CharacterBuild>;
  performShop: (id: string, command: ShopCommandInput) => Promise<ShopTransactionResponse>;
  performClass: (id: string, command: ClassLevelCommandInput) => Promise<CharacterBuild>;
  performGrimoire: (id: string, command: GrimoireCommandInput) => Promise<CharacterBuild>;
  performFeats: (id: string, selection: FeatSelection) => Promise<CharacterBuild>;
  performToken: (id: string, tokenId: string) => Promise<CharacterBuild>;
  performProfile: (id: string, input: ProfileUpdateInput) => Promise<CharacterBuild>;
  performAlignment: (id: string, alignment: Alignment) => Promise<CharacterBuild>;
}

/**
 * Cria callbacks de `CharacterSheet` 100% escopados à ficha da campanha (`gm_hero`),
 * eliminando 404s em `/api/characters/:id/*` e garantindo isolamento total da ficha global.
 */
export function createCampaignHeroSheetCallbacks(
  campaignId: string,
  options?: {
    heroId?: string;
    onSynced?: () => void | Promise<void>;
  },
): CampaignHeroSheetCallbacks {
  const heroField = options?.heroId ? { heroId: options.heroId } : {};
  const notify = async () => {
    await options?.onSynced?.();
  };

  return {
    perform: async (_id, command) => {
      const res = await gmFetch<{ build: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/equipment`,
        { method: "POST", json: { ...command, ...heroField } },
      );
      await notify();
      return res.build;
    },
    performClasp: async (id, command) => {
      const res = await gmFetch<{ build: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/equipment`,
        { method: "POST", json: { ...command, heroId: options?.heroId ?? id } },
      );
      await notify();
      return res.build;
    },
    performShop: async (_id, command) => {
      const res = await gmFetch<ShopTransactionResponse>(
        `/api/mesa/${campaignId}/hero/shop`,
        { method: "POST", json: { ...command, ...heroField } },
      );
      await notify();
      return res;
    },
    performClass: async (_id, command) => {
      const res = await gmFetch<{ character: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/classes`,
        { method: "POST", json: { ...command, ...heroField } },
      );
      await notify();
      return res.character;
    },
    performGrimoire: async (_id, command) => {
      const res = await gmFetch<{ character: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/grimoire`,
        { method: "POST", json: { ...command, ...heroField } },
      );
      await notify();
      return res.character;
    },
    performFeats: async (_id, selection) => {
      const res = await gmFetch<{ character: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/feats`,
        { method: "PUT", json: { ...selection, ...heroField } },
      );
      await notify();
      return res.character;
    },
    performToken: async (_id, tokenId) => {
      const res = await gmFetch<{ character: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/token`,
        { method: "PUT", json: { tokenId, ...heroField } },
      );
      await notify();
      return res.character;
    },
    performProfile: async (_id, input) => {
      const res = await gmFetch<{ character: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/profile`,
        { method: "PUT", json: { ...input, ...heroField } },
      );
      await notify();
      return res.character;
    },
    performAlignment: async (_id, alignment) => {
      const res = await gmFetch<{ character: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/alignment`,
        { method: "PUT", json: { alignment, ...heroField } },
      );
      await notify();
      return res.character;
    },
  };
}
