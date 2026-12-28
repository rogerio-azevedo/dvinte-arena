import { z } from "zod";
import { auth } from "@/lib/auth";
import { LobbyError } from "@/lib/server/lobby-input";
import { GmCampaignError } from "./errors";
import { isGmCampaignAllowedForUser } from "./flag";

export const DEFAULT_GM_JSON_MAX_BYTES = 65_536; // 64 KB padrão; extensível por rota (mapas/importação)

export async function readGmJsonBody(
  request: Request,
  maxBytes = DEFAULT_GM_JSON_MAX_BYTES,
): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) return {};

  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (size + value.length > maxBytes) {
      await reader.cancel();
      throw new GmCampaignError(
        `Corpo da requisição excede o limite permitido (${Math.round(maxBytes / 1024)} KB).`,
        413,
      );
    }
    chunks.push(value);
    size += value.length;
  }

  if (size === 0) return {};

  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new GmCampaignError("Envie o corpo da requisição em JSON (application/json).", 415);
  }

  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(merged));
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return data as Record<string, unknown>;
    }
  } catch {
    throw new GmCampaignError("Corpo JSON inválido.", 400);
  }

  throw new GmCampaignError("Corpo JSON deve ser um objeto.", 400);
}

export type GmIdentity = {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
};

export async function gmApi(
  request: Request,
  handle: (identity: GmIdentity) => Promise<unknown>,
) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
  });
  try {
    const login = await auth.api.getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    });
    if (!login) throw new GmCampaignError("Entre novamente na sua conta.", 401);
    if (!isGmCampaignAllowedForUser(login.user.id, login.user.email)) {
      throw new GmCampaignError("Modo Campanha com Mestre indisponível.", 404);
    }

    const url = new URL(request.url);
    const host = request.headers.get("host");
    const site = request.headers.get("sec-fetch-site");
    if (
      request.method !== "GET" &&
      (!host ||
        request.headers.get("origin") !== `${url.protocol}//${host}` ||
        (site !== null && site !== "same-origin"))
    ) {
      throw new GmCampaignError("Origem inválida.", 403);
    }

    const data = await handle({
      userId: login.user.id,
      sessionId: login.session.id,
      email: login.user.email,
      name: login.user.name,
    });
    return data instanceof Response ? data : Response.json(data, { headers });
  } catch (err) {
    if (err instanceof GmCampaignError) {
      return Response.json(
        {
          error: err.message,
          ...(err.code ? { code: err.code } : {}),
          ...(err.currentRevision !== undefined ? { currentRevision: err.currentRevision } : {}),
          ...(err.details ? { details: err.details } : {}),
        },
        { status: err.status, headers },
      );
    }
    const databaseCause=(err as {cause?: {code?: string; message?: string}} | null)?.cause;
    if(databaseCause?.code==="23514"&&databaseCause.message?.startsWith("Wizard downtime resource guard:")){
      return Response.json({error:"Este recurso está reservado para estudos de grimório. Consulte o Mestre para encerrar a atividade."},{status:409,headers});
    }
    if (err instanceof LobbyError) {
      return Response.json({ error: err.message }, { status: err.status, headers });
    }
    return Response.json(
      { error: "Falha ao processar a solicitação da mesa. Tente novamente." },
      { status: 500, headers },
    );
  }
}

export function assertCampaignUuid(id: string): string {
  if (id === "acampamento" || !z.uuid().safeParse(id).success) {
    throw new GmCampaignError("Campanha indisponível.", 404);
  }
  return id;
}

export function assertEntityUuid(id: string, label = "Recurso"): string {
  if (!z.uuid().safeParse(id).success) {
    throw new GmCampaignError(`${label} indisponível.`, 404);
  }
  return id;
}

export async function parseGmBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  options?: { maxBytes?: number },
): Promise<T> {
  const raw = await readGmJsonBody(request, options?.maxBytes);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new GmCampaignError(
      first ? `Dados inválidos (${first.path.join(".") || "corpo"}): ${first.message}` : "Dados inválidos.",
      400,
    );
  }
  return parsed.data;
}
