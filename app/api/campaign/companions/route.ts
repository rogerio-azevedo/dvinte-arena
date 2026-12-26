import { db } from "@/lib/db/client";
import { listAuthorizedCharacterCompanionsForUser } from "@/lib/server/campaign/companions";
import { isAnimalCompanionsAllowedForUser } from "@/lib/server/companions/flag";
import { getSessionUser } from "@/lib/server/session";

/**
 * Endpoint dedicado do Modo História para listar exclusivamente os companheiros ativos
 * autorizados das fichas globais `character` do próprio usuário autenticado.
 * Jamais acessa `gm_hero` ou campanhas GM.
 */
export async function GET(request?: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    return Response.json(
      { enabled: false, authenticated: false, companions: [] },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const enabled = isAnimalCompanionsAllowedForUser(user.id, user.email);
  if (!enabled) {
    return Response.json(
      { enabled: false, authenticated: true, companions: [] },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const companions = await listAuthorizedCharacterCompanionsForUser(db, {
    userId: user.id,
    userEmail: user.email,
  });

  return Response.json(
    { enabled: true, authenticated: true, companions },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

