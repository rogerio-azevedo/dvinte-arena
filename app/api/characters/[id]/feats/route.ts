import { replaceFeats } from "@/lib/game/feats";
import { updateOwnedBuild } from "@/lib/server/owned-build";
import { getSessionUser } from "@/lib/server/session";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json()) as {
    feats?: string[];
    weaponFocusId?: string;
    spellFocusSchool?: string;
    skillFocusId?: string;
    divineMetamagicFeatId?: string;
  };
  const { feats, weaponFocusId, spellFocusSchool, skillFocusId, divineMetamagicFeatId } = body;
  if (!Array.isArray(feats)) return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  const result = await updateOwnedBuild(user.id, id, (current) =>
    replaceFeats(current, {
      feats,
      weaponFocusId,
      spellFocusSchool,
      skillFocusId,
      divineMetamagicFeatId,
    }),
  );
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ character: result.character });
}
