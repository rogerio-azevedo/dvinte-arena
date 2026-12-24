import { refreshCharacters } from "@/lib/client/characters";
import type { Alignment, CharacterBuild } from "@/lib/rules/types";

export async function changeAlignment(id: string, alignment: Alignment): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${id}/alignment`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alignment }),
  });
  const body = (await res.json()) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível mudar a tendência.");
  }
  await refreshCharacters();
  return body.character;
}
