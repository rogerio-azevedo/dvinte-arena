import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant, character } from "@/lib/db/schema";
import {
  cancelTrade,
  confirmTrade,
  openTrade,
  setOffer,
  settleTrade,
  type ArenaTrade,
} from "@/lib/game/trade";
import type { CharacterBuild } from "@/lib/rules/types";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import { newId } from "./ids";
import { writeBuildAndSnapshot } from "./owned-build";

export type TradeCommand =
  | { action: "open"; partnerUserId: string }
  | { action: "offer"; tradeId: string; items: string[] }
  | { action: "confirm"; tradeId: string; revision: number }
  | { action: "cancel"; tradeId: string };

type TradeResult = { ok: true } | { ok: false; error: string; status: number };

export async function applyTradeCommand(
  arenaId: string,
  userId: string,
  command: TradeCommand,
): Promise<TradeResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from arena where id = ${arenaId} for update`);
    const [row] = await tx.select().from(arena).where(eq(arena.id, arenaId));
    if (!row) return { ok: false, error: "Arena não encontrada", status: 404 };
    const participants = await tx
      .select()
      .from(arenaParticipant)
      .where(eq(arenaParticipant.arenaId, arenaId));
    const self = participants.find((item) => item.userId === userId);
    if (!self) return { ok: false, error: "Você não está nesta arena", status: 403 };

    // V1 bloqueia todas as ações de troca em arenas sandbox (inclusive salas mistas).
    if (row.progressionPolicy === "sandbox") {
      logArenaSandboxEvent({
        event: "cross_context_write_blocked",
        surface: `arena_trade_${command.action}`,
        reason: "trades_disabled_in_sandbox",
        policy: "sandbox",
      });
      return {
        ok: false,
        error: "Trocas de itens estão desabilitadas em partidas Arena Sandbox.",
        status: 409,
      };
    }

    if (row.mode === "pvp") return { ok: false, error: "PvP não permite trocas.", status: 409 };
    if (row.combat.status !== "party_won" || row.settledStage !== row.stage || !row.reward) {
      return { ok: false, error: "A troca só vale depois do saque.", status: 400 };
    }
    if (self.sourceKind !== "account-character" || !self.characterId) {
      return { ok: false, error: "Troca indisponível para este participante.", status: 409 };
    }

    const trades = row.trades ?? [];
    let nextTrades: ArenaTrade[] = trades;
    let settled: CharacterBuild[] | null = null;

    if (command.action === "open") {
      const partner = participants.find((item) => item.userId === command.partnerUserId);
      if (!partner) return { ok: false, error: "Esse jogador não está nesta arena.", status: 400 };
      if (partner.sourceKind !== "account-character" || !partner.characterId) {
        return { ok: false, error: "Troca indisponível para este parceiro.", status: 409 };
      }
      const opened = openTrade(trades, {
        id: newId("trade"),
        fromUserId: userId,
        fromCharacterId: self.characterId,
        toUserId: partner.userId,
        toCharacterId: partner.characterId,
      });
      if (!opened.ok) return { ok: false, error: opened.error, status: 400 };
      nextTrades = opened.value;
    } else if (command.action === "offer") {
      const trade = trades.find((item) => item.id === command.tradeId);
      if (!trade) return { ok: false, error: "Troca não encontrada.", status: 400 };
      const side = trade.sides.find((item) => item.userId === userId);
      if (!side) return { ok: false, error: "Você não faz parte desta troca.", status: 400 };
      const current = await lockCharacter(tx, side.characterId);
      if (!current) return { ok: false, error: "Personagem não encontrado", status: 404 };
      const offered = setOffer(trades, command.tradeId, userId, command.items, current.bag ?? []);
      if (!offered.ok) return { ok: false, error: offered.error, status: 400 };
      nextTrades = offered.value;
    } else if (command.action === "confirm") {
      const confirmed = confirmTrade(trades, command.tradeId, userId, command.revision);
      if (!confirmed.ok) return { ok: false, error: confirmed.error, status: 400 };
      nextTrades = confirmed.value.trades;
      if (confirmed.value.settle) {
        const locked = await lockTradeBuilds(tx, confirmed.value.settle);
        if (!locked.ok) return locked;
        const moved = settleTrade(confirmed.value.settle, locked.builds);
        if (!moved.ok) return { ok: false, error: moved.error, status: 400 };
        settled = moved.value;
      }
    } else {
      const cancelled = cancelTrade(trades, command.tradeId, userId);
      if (!cancelled.ok) return { ok: false, error: cancelled.error, status: 400 };
      nextTrades = cancelled.value;
    }

    if (settled) {
      for (const build of settled) {
        await writeBuildAndSnapshot(tx, build);
      }
    }
    await tx
      .update(arena)
      .set({ trades: nextTrades, version: row.version + 1, updatedAt: new Date() })
      .where(eq(arena.id, arenaId));
    return { ok: true };
  });
}

export function parseTradeCommand(body: unknown): TradeCommand | null {
  if (!body || typeof body !== "object") return null;
  const value = body as Record<string, unknown>;
  if (value.action === "open" && typeof value.partnerUserId === "string") {
    return { action: "open", partnerUserId: value.partnerUserId };
  }
  if (
    value.action === "offer" &&
    typeof value.tradeId === "string" &&
    Array.isArray(value.items) &&
    value.items.every((item) => typeof item === "string")
  ) {
    return { action: "offer", tradeId: value.tradeId, items: value.items };
  }
  if (
    value.action === "confirm" &&
    typeof value.tradeId === "string" &&
    typeof value.revision === "number"
  ) {
    return { action: "confirm", tradeId: value.tradeId, revision: value.revision };
  }
  if (value.action === "cancel" && typeof value.tradeId === "string") {
    return { action: "cancel", tradeId: value.tradeId };
  }
  return null;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockCharacter(tx: Tx, id: string): Promise<CharacterBuild | null> {
  const [row] = await tx
    .select()
    .from(character)
    .where(and(eq(character.id, id), isNull(character.deletedAt)))
    .for("update");
  if (!row) return null;
  return { ...row.build, id: row.id, ownerId: row.ownerId };
}

async function lockTradeBuilds(
  tx: Tx,
  trade: ArenaTrade,
): Promise<{ ok: true; builds: CharacterBuild[] } | { ok: false; error: string; status: number }> {
  const ids = [...trade.sides.map((side) => side.characterId)].sort();
  const builds: CharacterBuild[] = [];
  for (const id of ids) {
    const build = await lockCharacter(tx, id);
    if (!build) return { ok: false, error: "Personagem não encontrado", status: 404 };
    builds.push(build);
  }
  return { ok: true, builds };
}
