import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { character, gmHero } from "@/lib/db/schema";
import { isPersonal, personalLimit, wireLimit } from "@/lib/minis/personal";
import { inspectToken } from "@/lib/server/personal-glb";
import {
  library,
  libraryOwner,
  newTokenId,
  saveLibrary,
  type StoredToken,
} from "@/lib/server/personal-tokens";
import { getSessionUser } from "@/lib/server/session";
import {
  r2DeleteObject,
  r2GetObject,
  r2PutObject,
} from "@/lib/server/storage/r2";

const error = (error: string, status = 400) =>
  Response.json({ error }, { status });
const unavailable = () =>
  error("Armazenamento de tokens indisponível. Tente novamente.", 503);
const list = (items: StoredToken[]) =>
  Response.json(
    {
      items: items.map(({ id, name, scale, yaw, clips }) => ({
        id,
        name,
        scale,
        yaw,
        clips,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return error("Entre para acessar seus tokens.", 401);
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (id === null) return list((await library(libraryOwner(user.id))).items);
    // Only the opaque, random ID travels with the character. Other signed-in
    // players can render that model, never list or modify its owner's library.
    if (!isPersonal(id)) return error("Token inválido.");
    const item = (await library(id.split("-")[1])).items.find(
      (t) => t.id === id,
    );
    if (!item) return error("Token não encontrado.", 404);
    const { body } = await r2GetObject(item.key);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/gzip",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "X-Token-Scale": String(item.scale),
        "X-Token-Yaw": String(item.yaw),
      },
    });
  } catch {
    return unavailable();
  }
}

const fields = z.object({
  name: z.string().trim().min(1).max(48),
  scale: z.coerce.number().min(0.75).max(1.25),
  yaw: z.coerce.number().int().min(-180).max(180),
});

async function mutate(req: Request) {
  if (req.headers.get("x-dvinte-token") !== "1")
    return error("Requisição inválida.", 403);
  const user = await getSessionUser();
  if (!user) return error("Entre para gerenciar seus tokens.", 401);
  const owner = libraryOwner(user.id);
  const id = new URL(req.url).searchParams.get("id");
  const { items, etag } = await library(owner);
  const old = items.find((t) => t.id === id);
  if (id !== null && !old) return error("Token não encontrado.", 404);
  const next = items.filter((t) => t.id !== id);
  let uploaded: string | undefined;
  if (req.method === "DELETE") {
    if (!old) return error("Escolha um token.");
    const [heroes, campaigns] = await Promise.all([
      db
        .select({ id: character.id })
        .from(character)
        .where(
          and(
            isNull(character.deletedAt),
            sql`${character.build}->>'tokenId' = ${id}`,
          ),
        )
        .limit(1),
      db
        .select({ id: gmHero.id })
        .from(gmHero)
        .where(
          and(
            eq(gmHero.status, "active"),
            sql`${gmHero.build}->>'tokenId' = ${id}`,
          ),
        )
        .limit(1),
    ]);
    if (heroes.length || campaigns.length)
      return error(
        "Troque o token nas fichas que ainda o utilizam antes de excluir.",
        409,
      );
  } else {
    if (next.length >= personalLimit)
      return error("Biblioteca cheia. Substitua ou exclua um modelo.", 409);
    if (
      !req.headers.get("content-type")?.startsWith("multipart/form-data") ||
      Number(req.headers.get("content-length")) > wireLimit + 8192
    )
      return error("Envio inválido ou muito grande.", 413);
    const form = await req.formData().catch(() => null);
    if (!form) return error("Arquivo inválido.");
    const meta = fields.safeParse(Object.fromEntries(form));
    if (!meta.success) return error("Confira o nome, a escala e a direção.");
    const file = form.get("file");
    let clips = old?.clips;
    if (file instanceof File) {
      if (file.size > wireLimit)
        return error("Modelo muito grande após compressão.", 413);
      const data = Buffer.from(await file.arrayBuffer());
      try {
        clips = inspectToken(data);
      } catch {
        return error(
          "Use um GLB 2.0 com uma cena, sem extensões ou links externos, texturas PNG/JPEG e até 200 mil vértices.",
        );
      }
      uploaded = "personal-tokens/" + owner + "/" + randomUUID() + ".gz";
      await r2PutObject(uploaded, data, "application/gzip");
    }
    const key = uploaded ?? old?.key;
    if (!key || !clips) return error("Selecione um arquivo GLB.");
    next.unshift({
      ...meta.data,
      id: old?.id ?? newTokenId(owner),
      key,
      clips,
    });
  }
  if (!(await saveLibrary(owner, next, etag))) {
    if (uploaded) await r2DeleteObject(uploaded);
    return error("A biblioteca mudou em outra aba. Atualize a página.", 409);
  }
  if (old && (uploaded || req.method === "DELETE"))
    await r2DeleteObject(old.key);
  return list(next);
}
export async function POST(req: Request) {
  try {
    return await mutate(req);
  } catch {
    return unavailable();
  }
}
export const DELETE = POST;
