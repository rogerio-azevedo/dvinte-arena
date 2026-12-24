import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { character } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/server/session";
import { r2GetObject } from "@/lib/server/storage/r2";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;

  const [row] = await db
    .select()
    .from(character)
    .where(and(eq(character.id, id), isNull(character.deletedAt)));
  if (!row) return Response.json({ error: "Personagem não encontrado" }, { status: 404 });

  const portrait = row.build.portrait;
  const assetKey =
    portrait && (portrait.kind === "upload" || portrait.kind === "token-snapshot")
      ? portrait.assetKey
      : undefined;
  const requested = new URL(request.url).searchParams.get("k")?.trim();

  if (!assetKey || !assetKey.startsWith("portraits/") || assetKey.includes("..")) {
    return Response.json({ error: "Retrato não encontrado" }, { status: 404 });
  }
  if (requested && requested !== assetKey) {
    return Response.json({ error: "Chave de retrato divergente" }, { status: 400 });
  }

  try {
    const file = await r2GetObject(assetKey);
    return new Response(Buffer.from(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType ?? "image/webp",
        "Content-Length": String(file.body.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return Response.json({ error: "Retrato indisponível" }, { status: 404 });
  }
}
