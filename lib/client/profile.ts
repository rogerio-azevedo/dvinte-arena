import { refreshCharacters } from "@/lib/client/characters";
import type { ProfileUpdateInput } from "@/lib/game/profile";
import type { CharacterBuild, CharacterPortrait } from "@/lib/rules/types";

export async function changeProfile(
  id: string,
  input: ProfileUpdateInput,
): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${id}/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as {
    character?: CharacterBuild;
    error?: string;
  };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível atualizar o perfil.");
  }
  await refreshCharacters();
  return body.character;
}

export async function uploadPortraitBlob(
  blob: Blob,
  filename = "portrait.webp",
): Promise<{ portrait: CharacterPortrait; url: string; localFallback?: boolean }> {
  const form = new FormData();
  form.append("file", blob, filename);
  const res = await fetch("/api/characters/portrait-upload", {
    method: "POST",
    body: form,
  });
  const body = (await res.json().catch(() => ({}))) as {
    portrait?: CharacterPortrait;
    url?: string;
    localFallback?: boolean;
    error?: string;
  };
  if (!res.ok || !body.portrait || !body.url) {
    throw new Error(body.error ?? "Não foi possível enviar o retrato.");
  }
  return {
    portrait: body.portrait,
    url: body.url,
    localFallback: body.localFallback,
  };
}
