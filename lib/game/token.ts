import { isPersonal } from "@/lib/minis/personal";
import { isHeroTokenId } from "@/lib/minis/kaykit";
import type { CharacterBuild } from "@/lib/rules/types";

export function replaceToken(
  build: CharacterBuild,
  tokenId: string,
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  if (!isPersonal(tokenId) && !isHeroTokenId(tokenId)) {
    return { ok: false, error: "Escolha um token válido." };
  }
  return {
    ok: true,
    build: {
      ...build,
      tokenId,
    },
  };
}
