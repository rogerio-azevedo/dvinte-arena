import { applySavedToken } from "@/lib/client/characters";
import type { CharacterBuild } from "@/lib/rules/types";

export async function changeToken(id: string, tokenId: string): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${id}/token`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tokenId }),
  });
  const body = (await res.json()) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível mudar o token.");
  }
  await applySavedToken(body.character);
  return body.character;
}
