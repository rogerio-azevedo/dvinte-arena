import { refreshCharacters } from "@/lib/client/characters";
import type { FeatSelection } from "@/lib/game/feats";
import type { CharacterBuild } from "@/lib/rules/types";

export async function changeFeats(id: string, selection: FeatSelection): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${id}/feats`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(selection),
  });
  const body = (await res.json()) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível mudar os talentos.");
  }
  await refreshCharacters();
  return body.character;
}
