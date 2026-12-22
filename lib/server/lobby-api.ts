import { auth } from "@/lib/auth";
import { LobbyError } from "./lobby-input";

type Identity = { userId: string; sessionId: string };

export async function lobbyApi(
  request: Request,
  handle: (identity: Identity) => Promise<unknown>,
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
    if (!login) throw new LobbyError("Entre novamente na sua conta.", 401);
    const url = new URL(request.url);
    if (
      request.method !== "GET" &&
      request.headers.get("origin") !== url.origin
    )
      throw new LobbyError("Origem inválida.", 403);
    if (url.searchParams.has("password"))
      throw new LobbyError("Pedido inválido.");
    const data = await handle({
      userId: login.user.id,
      sessionId: login.session.id,
    });
    return data instanceof Response ? data : Response.json(data, { headers });
  } catch (err) {
    // Driver errors may contain SQL parameters, including the verifier.
    const failure =
      err instanceof LobbyError
        ? err
        : new LobbyError("Falha ao acessar a sala. Tente novamente.", 500);
    if (failure.retryAfter)
      headers.set("Retry-After", String(failure.retryAfter));
    return Response.json(
      { error: failure.message },
      { status: failure.status, headers },
    );
  }
}
