import type { ArenaTrade } from "@/lib/game/trade";

export type TradeCommand =
  | { action: "open"; partnerUserId: string }
  | { action: "offer"; tradeId: string; items: string[] }
  | { action: "confirm"; tradeId: string; revision: number }
  | { action: "cancel"; tradeId: string };

export type { ArenaTrade };
