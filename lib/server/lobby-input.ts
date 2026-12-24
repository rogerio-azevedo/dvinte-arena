import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import {
  DEFAULT_ARENA_DIFFICULTY,
  isArenaDifficulty,
  type ArenaDifficulty,
} from "@/lib/game/arena-difficulty";

export class LobbyError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export async function lobbyBody(
  request: Request,
): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) return {}; // Original create request
  const bytes = new Uint8Array(2048);
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (size + value.length > bytes.length) {
      await reader.cancel();
      throw new LobbyError("Pedido muito grande.", 413);
    }
    bytes.set(value, size);
    size += value.length;
  }
  if (!size) return {};
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    throw new LobbyError("Envie JSON.", 415);
  try {
    const data = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)),
    );
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {
    /* Do not echo parser diagnostics. */
  }
  throw new LobbyError("Pedido inválido.");
}

export function roomCode(code: unknown) {
  if (typeof code !== "string" || !/^[a-zA-Z0-9]{4}$/.test(code))
    throw new LobbyError("Código inválido.");
  return code.toUpperCase();
}

const invalidText = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;

export function roomPassword(value: unknown) {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    [...value].length < 6 ||
    [...value].length > 64 ||
    Buffer.byteLength(value) > 128 ||
    invalidText.test(value) ||
    !value.trim()
  ) {
    throw new LobbyError(
      "Use de 6 a 64 caracteres, até 128 bytes, sem caracteres de controle.",
    );
  }
  return value;
}

export function roomOptions(data: Record<string, unknown>) {
  if (data.mode !== undefined && data.mode !== "arena")
    throw new LobbyError("Modalidade indisponível.");
  if (
    Object.keys(data).some(
      (key) => !["mode", "name", "password", "difficulty"].includes(key),
    )
  )
    throw new LobbyError("Opção inválida.");
  let difficulty: ArenaDifficulty = DEFAULT_ARENA_DIFFICULTY;
  if (data.difficulty !== undefined) {
    if (!isArenaDifficulty(data.difficulty))
      throw new LobbyError("Dificuldade inválida.");
    difficulty = data.difficulty;
  }
  const name = data.name === undefined ? "" : data.name;
  if (
    typeof name !== "string" ||
    invalidText.test(name) ||
    name.includes("@") ||
    [...name].length > 48
  )
    throw new LobbyError("Use até 48 caracteres no nome, sem e-mail.");
  const password = roomPassword(data.password);
  if (password && name.toLowerCase().includes(password.trim().toLowerCase()))
    throw new LobbyError("Escolha um nome diferente da senha.");
  return { name: name.trim() || null, password, difficulty };
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ["scrypt-v1", salt.toString("hex"), key.toString("hex")].join("$");
}

export async function matchesPassword(password: string, hash: string) {
  const parts = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(hash);
  return (
    !!parts &&
    timingSafeEqual(
      await derive(password, Buffer.from(parts[1], "hex")),
      Buffer.from(parts[2], "hex"),
    )
  );
}
