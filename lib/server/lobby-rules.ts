import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import type { LobbyRecord } from "./models";

export const MAX_LOBBY_PLAYERS = MAX_PARTY_SIZE;
export const LOBBY_COUNTDOWN_MS = 3500;

export type LobbyRuleResult = { ok: true } | { ok: false; error: string; status: number };

export function normalizeLobby(lobby: LobbyRecord): LobbyRecord {
  lobby.readyIds = lobby.readyIds ?? [];
  return lobby;
}

export function allPlayersReady(lobby: LobbyRecord): boolean {
  const ready = new Set(lobby.readyIds ?? []);
  return lobby.playerIds.length > 0 && lobby.playerIds.every((id) => ready.has(id));
}

export function joinLobby(lobby: LobbyRecord, userId: string): LobbyRuleResult {
  normalizeLobby(lobby);
  if (lobby.playerIds.includes(userId)) return { ok: true };
  if (lobby.status !== "open") {
    return { ok: false, error: "A partida já começou", status: 400 };
  }
  if (lobby.playerIds.length >= MAX_LOBBY_PLAYERS) {
    return { ok: false, error: "Lobby cheio", status: 400 };
  }
  lobby.playerIds.push(userId);
  return { ok: true };
}

export function assignCharacter(
  lobby: LobbyRecord,
  userId: string,
  characterId: string,
): LobbyRuleResult {
  normalizeLobby(lobby);
  if (!lobby.playerIds.includes(userId)) {
    return { ok: false, error: "Você não está neste lobby", status: 403 };
  }
  if (lobby.status !== "open") {
    return { ok: false, error: "A partida já começou", status: 400 };
  }
  lobby.characterIds[userId] = characterId;
  lobby.readyIds = lobby.readyIds.filter((id) => id !== userId);
  return { ok: true };
}

export function toggleReady(lobby: LobbyRecord, userId: string): LobbyRuleResult {
  normalizeLobby(lobby);
  if (!lobby.playerIds.includes(userId)) {
    return { ok: false, error: "Você não está neste lobby", status: 403 };
  }
  if (lobby.status !== "open") {
    return { ok: false, error: "A partida já começou", status: 400 };
  }
  if (lobby.readyIds.includes(userId)) {
    lobby.readyIds = lobby.readyIds.filter((id) => id !== userId);
    return { ok: true };
  }
  if (!lobby.characterIds[userId]) {
    return { ok: false, error: "Escolha um personagem antes de ficar pronto", status: 400 };
  }
  lobby.readyIds.push(userId);
  return { ok: true };
}

export function leaveLobby(lobby: LobbyRecord, userId: string): LobbyRuleResult {
  normalizeLobby(lobby);
  if (!lobby.playerIds.includes(userId)) {
    return { ok: false, error: "Você não está neste lobby", status: 403 };
  }
  if (lobby.status !== "open") {
    return { ok: false, error: "A partida já começou", status: 400 };
  }
  lobby.playerIds = lobby.playerIds.filter((id) => id !== userId);
  lobby.readyIds = lobby.readyIds.filter((id) => id !== userId);
  delete lobby.characterIds[userId];
  if (lobby.playerIds.length === 0) {
    lobby.status = "closed";
    return { ok: true };
  }
  if (lobby.hostId === userId) {
    lobby.hostId = lobby.playerIds[0];
  }
  return { ok: true };
}

export function canStartLobby(lobby: LobbyRecord, userId: string): LobbyRuleResult {
  normalizeLobby(lobby);
  if (lobby.hostId !== userId) {
    return { ok: false, error: "Só o anfitrião começa a arena", status: 403 };
  }
  if (lobby.status !== "open") {
    return { ok: false, error: "A partida já começou", status: 400 };
  }
  if (lobby.playerIds.length === 0) {
    return { ok: false, error: "Nenhum jogador no lobby", status: 400 };
  }
  const missingCharacter = lobby.playerIds.some((id) => !lobby.characterIds[id]);
  if (missingCharacter) {
    return { ok: false, error: "Cada jogador precisa de um personagem", status: 400 };
  }
  if (!allPlayersReady(lobby)) {
    return { ok: false, error: "Todos precisam estar prontos", status: 400 };
  }
  return { ok: true };
}
