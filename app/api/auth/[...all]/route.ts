import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { isMcpAuthSurfacePath, isMcpEnabled } from "@/lib/server/gm-copilot/config";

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
  return handler.GET(request);
}

export async function POST(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  if (!isMcpEnabled() && isMcpAuthSurfacePath(pathname)) {
    return blockedMcpAuthResponse();
  }
  return handler.POST(request);
}
