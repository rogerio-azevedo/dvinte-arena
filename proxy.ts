import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { buildMonstersRedirectUrl } from "@/lib/data/compendium/bestiary-links";

export function proxy(request: NextRequest) {
  // Rota legada /monsters redireciona para a aba Bestiário do Compêndio preservando parâmetros compatíveis.
  if (request.nextUrl.pathname === "/monsters") {
    const target = buildMonstersRedirectUrl(request.nextUrl.searchParams);
    return NextResponse.redirect(new URL(target, request.url), 307);
  }
  // Prévia pública da Mesa 3D (Acampamento) permanece acessível sem login.
  if (request.nextUrl.pathname === "/mesa/acampamento") {
    return NextResponse.next();
  }
  // História Solo permanece pública; apenas a seleção cooperativa exige login.
  if (request.nextUrl.pathname === "/campaign" && request.nextUrl.searchParams.get("modo") !== "coop") {
    return NextResponse.next();
  }
  const sessionCookie = getSessionCookie(request);
  if (sessionCookie) return NextResponse.next();
  const login = new URL("/entrar", request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/monsters",
    "/campaign",
    "/characters",
    "/characters/:path*",
    "/lobby",
    "/lobby/:path*",
    "/arena/:path*",
    "/mesa",
    "/mesa/:path*",
  ],
};
