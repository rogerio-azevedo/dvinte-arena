import { randomUUID } from "node:crypto";
import { MAX_INLINE_SNAPSHOT_DATA_URL_LEN } from "@/lib/rules/physical";
import type { CharacterPortrait } from "@/lib/rules/types";
import { validateAssetBinary } from "@/lib/server/gm-campaign/asset-validation";
import { getSessionUser } from "@/lib/server/session";
import { isR2Configured, r2PutObject } from "@/lib/server/storage/r2";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Envie a imagem usando multipart/form-data." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "Campo 'file' obrigatório." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  let validated: ReturnType<typeof validateAssetBinary>;
  try {
    validated = validateAssetBinary({
      kind: "handout-image",
      filename: file.name || "portrait.webp",
      bytes,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Imagem inválida." },
      { status: 400 },
    );
  }

  if (isR2Configured()) {
    const assetKey = `portraits/${user.id}/${randomUUID()}.${validated.extension}`;
    try {
      await r2PutObject(assetKey, bytes, validated.mimeType);
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Falha ao salvar retrato." },
        { status: 502 },
      );
    }
    const portrait: CharacterPortrait = {
      kind: "upload",
      assetKey,
      mimeType: validated.mimeType,
    };
    return Response.json({
      portrait,
      url: `/api/characters/portrait-file?k=${encodeURIComponent(assetKey)}`,
    });
  }

  // Fallback seguro quando o Cloudflare R2 não está configurado no ambiente local
  const dataUrl = `data:${validated.mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
  if (dataUrl.length > MAX_INLINE_SNAPSHOT_DATA_URL_LEN) {
    return Response.json(
      {
        error:
          "Storage R2 não configurado neste ambiente e a imagem excedeu o limite compacto de fallback (300 KB). Recorte ou use uma imagem menor.",
      },
      { status: 413 },
    );
  }
  const portrait: CharacterPortrait = {
    kind: "token-snapshot",
    dataUrl,
  };
  return Response.json({
    portrait,
    url: dataUrl,
    localFallback: true,
  });
}
