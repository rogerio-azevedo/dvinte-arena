import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { isMcpAuthSurfacePath, isMcpEnabled } from "@/lib/server/gm-copilot/config";
import {
  extractClientIdFromOAuthRequest,
  prepareMcpAuthorizeRequest,
  syncCimdClientScopesIfNeeded,
} from "@/lib/server/gm-copilot/oauth-authorize";

const handler = toNextJsHandler(auth);

function blockedMcpAuthResponse(): Response {
  return Response.json(
    { error: "OAuth MCP indisponível." },
    {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}

export async function GET(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  if (!isMcpEnabled() && isMcpAuthSurfacePath(pathname)) {
    return blockedMcpAuthResponse();
  }
  if (isMcpEnabled() && pathname === "/api/auth/oauth2/authorize") {
    const prepared = await prepareMcpAuthorizeRequest(request);
    return handler.GET(prepared);
  }
  return handler.GET(request);
}

export async function POST(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  if (!isMcpEnabled() && isMcpAuthSurfacePath(pathname)) {
    return blockedMcpAuthResponse();
  }
  if (
    isMcpEnabled() &&
    (pathname === "/api/auth/oauth2/token" || pathname === "/api/auth/oauth2/authorize")
  ) {
    const clientId = await extractClientIdFromOAuthRequest(request);
    if (clientId) {
      await syncCimdClientScopesIfNeeded(clientId);
    }
  }
  return handler.POST(request);
}
