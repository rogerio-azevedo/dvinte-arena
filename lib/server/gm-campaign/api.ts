import { z } from "zod";
import { auth } from "@/lib/auth";
import { lobbyBody, LobbyError } from "@/lib/server/lobby-input";
import { GmCampaignError } from "./errors";
import { isGmCampaignAllowedForUser } from "./flag";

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
          ...(err.currentRevision !== undefined ? { currentRevision: err.currentRevision } : {}),
        },
        { status: err.status, headers },
      );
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

export async function parseGmBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await lobbyBody(request);
  } catch {
    throw new GmCampaignError("Corpo JSON inválido.", 400);
  }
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
