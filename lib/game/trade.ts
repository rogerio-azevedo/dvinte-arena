import { getCatalogItem } from "@/lib/data/srd";
import { isCampaignArtifactItemId } from "@/lib/game/gm-campaign/artifacts";
import { WILDING_CLASP_ITEM_ID } from "@/lib/rules/wild-shape-equipment";
import type { CharacterBuild } from "@/lib/rules/types";
import { withoutOne } from "./inventory";

export interface TradeSide {
  userId: string;
  characterId: string;
  items: string[];
  confirmed: boolean;
}

export interface ArenaTrade {
  id: string;
  revision: number;
  sides: [TradeSide, TradeSide];
}

export type TradeChange<T> = { ok: true; value: T } | { ok: false; error: string };

export function tradeForUser(trades: ArenaTrade[], userId: string): ArenaTrade | undefined {
  return trades.find((trade) => trade.sides.some((side) => side.userId === userId));
}

export function openTrade(
  trades: ArenaTrade[],
  input: {
    id: string;
    fromUserId: string;
    fromCharacterId: string;
    toUserId: string;
    toCharacterId: string;
  },
): TradeChange<ArenaTrade[]> {
  if (input.fromUserId === input.toUserId) {
    return { ok: false, error: "Escolha outro jogador." };
  }
  if (tradeForUser(trades, input.fromUserId)) {
    return { ok: false, error: "Você já está em uma troca." };
  }
  if (tradeForUser(trades, input.toUserId)) {
    return { ok: false, error: "Esse jogador já está em uma troca." };
  }
  const trade: ArenaTrade = {
    id: input.id,
    revision: 1,
    sides: [
      { userId: input.fromUserId, characterId: input.fromCharacterId, items: [], confirmed: false },
      { userId: input.toUserId, characterId: input.toCharacterId, items: [], confirmed: false },
    ],
  };
  return { ok: true, value: [...trades, trade] };
}

export function setOffer(
  trades: ArenaTrade[],
  tradeId: string,
  userId: string,
  items: string[],
  bag: string[],
): TradeChange<ArenaTrade[]> {
  const found = locate(trades, tradeId, userId);
  if (!found.ok) return found;
  if (!itemsFit(bag, items)) {
    return { ok: false, error: "O item não está na mochila." };
  }
  if (items.includes(WILDING_CLASP_ITEM_ID)) {
    return { ok: false, error: "Fechos Selvagens não podem ser trocados por identificador genérico; exigem transferência por instância." };
  }
  if (items.some((id) => isCampaignArtifactItemId(id))) {
    return { ok: false, error: "Artefatos únicos de campanha não podem ser trocados na arena." };
  }
  if (items.some((id) => !getCatalogItem(id))) {
    return { ok: false, error: "Item desconhecido." };
  }
  const next = replaceTrade(trades, {
    ...found.value.trade,
    revision: found.value.trade.revision + 1,
    sides: found.value.trade.sides.map((side) => ({
      ...side,
      items: side.userId === userId ? [...items] : side.items,
      confirmed: false,
    })) as [TradeSide, TradeSide],
  });
  return { ok: true, value: next };
}

export function confirmTrade(
  trades: ArenaTrade[],
  tradeId: string,
  userId: string,
  revision: number,
): TradeChange<{ trades: ArenaTrade[]; settle: ArenaTrade | null }> {
  const found = locate(trades, tradeId, userId);
  if (!found.ok) return found;
  const trade = found.value.trade;
  if (trade.revision !== revision) {
    return { ok: false, error: "A oferta mudou. Confira de novo." };
  }
  const confirmed: ArenaTrade = {
    ...trade,
    sides: trade.sides.map((side) =>
      side.userId === userId ? { ...side, confirmed: true } : side,
    ) as [TradeSide, TradeSide],
  };
  if (!confirmed.sides.every((side) => side.confirmed)) {
    return { ok: true, value: { trades: replaceTrade(trades, confirmed), settle: null } };
  }
  if (confirmed.sides.every((side) => side.items.length === 0)) {
    return { ok: false, error: "Coloque pelo menos um item na troca." };
  }
  return {
    ok: true,
    value: {
      trades: trades.filter((item) => item.id !== tradeId),
      settle: confirmed,
    },
  };
}

export function cancelTrade(
  trades: ArenaTrade[],
  tradeId: string,
  userId: string,
): TradeChange<ArenaTrade[]> {
  const found = locate(trades, tradeId, userId);
  if (!found.ok) return found;
  return { ok: true, value: trades.filter((trade) => trade.id !== tradeId) };
}

export function settleTrade(
  trade: ArenaTrade,
  builds: CharacterBuild[],
): TradeChange<CharacterBuild[]> {
  const [left, right] = trade.sides;
  if ([...left.items, ...right.items].includes(WILDING_CLASP_ITEM_ID)) {
    return { ok: false, error: "Fechos Selvagens exigem transferência por instância." };
  }
  const first = builds.find((build) => build.id === left.characterId);
  const second = builds.find((build) => build.id === right.characterId);
  if (!first || !second) return { ok: false, error: "Personagem não encontrado" };
  if (!itemsFit(first.bag ?? [], left.items) || !itemsFit(second.bag ?? [], right.items)) {
    return { ok: false, error: "O item não está na mochila." };
  }
  return {
    ok: true,
    value: [
      { ...first, bag: moveItems(first.bag ?? [], left.items, right.items) },
      { ...second, bag: moveItems(second.bag ?? [], right.items, left.items) },
    ],
  };
}

function locate(
  trades: ArenaTrade[],
  tradeId: string,
  userId: string,
): TradeChange<{ trade: ArenaTrade }> {
  const trade = trades.find((item) => item.id === tradeId);
  if (!trade) return { ok: false, error: "Troca não encontrada." };
  if (!trade.sides.some((side) => side.userId === userId)) {
    return { ok: false, error: "Você não faz parte desta troca." };
  }
  return { ok: true, value: { trade } };
}

function replaceTrade(trades: ArenaTrade[], next: ArenaTrade): ArenaTrade[] {
  return trades.map((trade) => (trade.id === next.id ? next : trade));
}

function itemsFit(bag: string[], items: string[]): boolean {
  const left = [...bag];
  for (const id of items) {
    const index = left.indexOf(id);
    if (index < 0) return false;
    left.splice(index, 1);
  }
  return true;
}

function moveItems(bag: string[], giving: string[], receiving: string[]): string[] {
  let next = bag;
  for (const id of giving) next = withoutOne(next, id);
  return [...next, ...receiving];
}
