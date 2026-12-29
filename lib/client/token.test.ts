import { afterEach, expect, test, vi } from "vitest";
import { loadCharacters, refreshCharacters, resetCharactersCache } from "./characters";
import { changeToken } from "./token";

afterEach(() => {
  vi.unstubAllGlobals();
  resetCharactersCache();
});

test("a confirmação da troca prevalece sobre a consulta antiga em andamento", async () => {
  const before = { id: "hero", tokenId: "knight", name: "Ari" };
  const after = { ...before, tokenId: "personal-" + "a".repeat(32) + "-" + "b".repeat(32) };
  const stale = Promise.withResolvers<Response>();
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ characters: [before] }))
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(Response.json({ character: after }));
  vi.stubGlobal("fetch", fetcher);
  await refreshCharacters();
  const oldList = refreshCharacters();
  const save = changeToken(before.id, after.tokenId);
  stale.resolve(Response.json({ characters: [before] }));
  await Promise.all([oldList, save]);
  expect(loadCharacters()).toEqual([after]);
});
