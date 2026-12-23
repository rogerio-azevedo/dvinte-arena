import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export function proxy(request: NextRequest) {
  // Prévia pública da Mesa 3D (Acampamento) permanece acessível sem login.
  if (request.nextUrl.pathname === "/mesa/acampamento") {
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
    "/characters",
    "/characters/:path*",
    "/lobby",
    "/lobby/:path*",
    "/arena/:path*",
    "/mesa",
    "/mesa/:path*",
  ],
};
