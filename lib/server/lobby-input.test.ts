import { expect, test } from "vitest";
import {
  hashPassword,
  matchesPassword,
  lobbyBody,
  roomCode,
  roomOptions,
  roomPassword,
} from "./lobby-input";

test("legacy creation is public, Arena only, defaulting to adventurer difficulty", () => {
  expect(roomOptions({})).toEqual({
    name: null,
    password: undefined,
    difficulty: "adventurer",
  });
  expect(roomOptions({ difficulty: "heroic", name: "Valentes" })).toEqual({
    name: "Valentes",
    password: undefined,
    difficulty: "heroic",
  });
  expect(roomOptions({ difficulty: "nightmare" }).difficulty).toBe("nightmare");
  expect(roomCode("abc1")).toBe("ABC1");
  expect(() => roomCode("../a")).toThrow();
  for (const data of [
    { mode: "coop" },
    { difficulty: "hard" },
    { name: "a@b" },
    { name: "123456", password: "123456" },
    { name: "\n" },
  ])
    expect(() => roomOptions(data)).toThrow();
});

test("bounds password text without trimming or normalization", () => {
  for (const input of [
    null,
    123456,
    "",
    "12345",
    "      ",
    "aaaaaa\0",
    "x".repeat(65),
    "🎲".repeat(33),
    "123456\udfff",
  ])
    expect(() => roomPassword(input)).toThrow();
  expect(roomPassword(" aá123 ")).toBe(" aá123 ");
});

test("independent salts and exact, versioned verification", async () => {
  const password = " 123456 ";
  const hash = await hashPassword(password);
  expect(hash).not.toEqual(await hashPassword(password));
  expect(await matchesPassword(password, hash)).toBe(true);
  expect(await matchesPassword(password.trim(), hash)).toBe(false);
  expect(await matchesPassword(password, "v0")).toBe(false);
});

test("rejects oversized or malformed bodies without reflecting their contents", async () => {
  const parse = (body: string) =>
    lobbyBody(
      new Request("http://localhost/", {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json" },
      }),
    );
  await expect(parse("x".repeat(2049))).rejects.toMatchObject({ status: 413 });
  await expect(parse("secret")).rejects.toThrow("Pedido inválido.");
  await expect(parse("[]")).rejects.toThrow();
});
