import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
} from "@better-auth/oauth-provider";
import { DPOP_SIGNING_ALGORITHMS } from "better-auth/oauth2";
import { auth } from "@/lib/auth";
import { GM_COPILOT_SCOPES } from "@/lib/game/gm-copilot/scopes";
import {
  getMcpIssuerUrl,
  getMcpResourceUrl,
  isMcpEnabled,
} from "./config";

const DISCOVERY_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
};

function disabledDiscoveryResponse(): Response {
  return Response.json(
    { error: "Descoberta OAuth MCP indisponível." },
    {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}

export function handleDiscoveryOptions(): Response {
  if (!isMcpEnabled()) return disabledDiscoveryResponse();
  return new Response(null, {
    status: 204,
    headers: DISCOVERY_CORS_HEADERS,
  });
}

/**
 * RFC 9728 OAuth 2.0 Protected Resource Metadata para o endpoint canônico /api/mcp.
 */
export async function handleProtectedResourceMetadata(request: Request): Promise<Response> {
  // Garante leitura dinâmica do request (evita prerender estático sob cacheComponents).
  void request.headers.get("host");
  if (!isMcpEnabled()) return disabledDiscoveryResponse();
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: { ...DISCOVERY_CORS_HEADERS, Allow: "GET, HEAD, OPTIONS" },
    });
  }

  const metadata = {
    resource: getMcpResourceUrl(),
    authorization_servers: [getMcpIssuerUrl()],
    bearer_methods_supported: ["header"],
    dpop_signing_alg_values_supported: [...DPOP_SIGNING_ALGORITHMS],
    scopes_supported: [...GM_COPILOT_SCOPES],
  };

  if (request.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: {
        ...DISCOVERY_CORS_HEADERS,
        "Content-Type": "application/json",
      },
    });
  }

  return Response.json(metadata, {
    status: 200,
    headers: DISCOVERY_CORS_HEADERS,
  });
}

const rawAuthServerHandler = oauthProviderAuthServerMetadata(auth, {
  headers: DISCOVERY_CORS_HEADERS,
});

const rawOpenIdHandler = oauthProviderOpenIdConfigMetadata(auth, {
  headers: DISCOVERY_CORS_HEADERS,
});

/**
 * RFC 8414 OAuth 2.0 Authorization Server Metadata.
 */
export async function handleAuthServerMetadata(request: Request): Promise<Response> {
  if (!isMcpEnabled()) return disabledDiscoveryResponse();
  return rawAuthServerHandler(request);
}

/**
 * OpenID Connect Discovery 1.0 Metadata.
 */
export async function handleOpenIdConfigMetadata(request: Request): Promise<Response> {
  if (!isMcpEnabled()) return disabledDiscoveryResponse();
  return rawOpenIdHandler(request);
}
