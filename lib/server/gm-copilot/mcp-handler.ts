import {
  createMcpHandler,
  isJsonContentType,
  McpServer,
  originValidationResponse,
  requireScopes,
  type AuthInfo,
} from "@modelcontextprotocol/server";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { getLocalJwksSource } from "@better-auth/oauth-provider/internal";
import {
  createDpopReplayStore,
  isInsufficientScopeError,
  requestToResourceInput,
  verifyAccessTokenRequest,
} from "better-auth/oauth2";
import type { JWTPayload } from "jose";
import { auth } from "@/lib/auth";
import {
  getMcpAllowedOriginHostnames,
  getMcpIssuerUrl,
  getMcpResourceUrl,
  isMcpEnabled,
  MCP_MAX_REQUEST_BODY_BYTES,
} from "./config";
import {
  extractPrincipalFromJwtClaims,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  createMapDraftInputSchema,
  getCampaignContextInputSchema,
  getMapCatalogInputSchema,
  getMapDraftInputSchema,
  listAuthorizedCampaignsInputSchema,
  reviseMapDraftInputSchema,
  runCreateMapDraft,
  runGetCampaignContext,
  runGetMapCatalog,
  runGetMapDraft,
  runListAuthorizedCampaigns,
  runReviseMapDraft,
  type ToolOutcome,
} from "./tools";

function toMcpToolResult(outcome: ToolOutcome<Record<string, unknown>>) {
  return {
    ...(outcome.isError ? { isError: true } : {}),
    content: [{ type: "text" as const, text: outcome.text }],
    structuredContent: outcome.structuredContent,
  };
}

function getPrincipalFromExtra(extra: {
  http?: { authInfo?: AuthInfo };
}): VerifiedMcpPrincipal {
  const principal = extra.http?.authInfo?.extra?.principal as
    | VerifiedMcpPrincipal
    | undefined;
  if (!principal) {
    throw new Error("Contexto de autenticação MCP ausente.");
  }
  return principal;
}

/**
 * Fábrica stateless por requisição: constrói um McpServer novo a cada request,
 * sem estado global em memória (seguro para Vercel Functions / serverless).
 */
export function buildDvinteMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "dvinte-gm-copilot",
      version: "0.1.0",
    },
    {
      instructions:
        "Servidor MCP privado do DVinte para Copiloto do Mestre (D&D 3.5). " +
        "Sempre comece listando campanhas autorizadas (list_authorized_campaigns) e consultando o catálogo de mapas (get_map_catalog) antes de criar rascunhos. " +
        "Todos os mapas criados ficam em rascunho privado do mestre (nunca publicados automaticamente). " +
        "GmMapDraft v1 possui apenas ambientLight global ('bright' | 'dim' | 'darkness') e props como 'candles'/'shelf' são puramente decorativos (não emitem luz).",
      maxToolInputElements: 4_000,
    },
  );

  server.registerTool(
    "list_authorized_campaigns",
    {
      title: "Listar campanhas autorizadas",
      description:
        "Lista apenas as campanhas em que o usuário autenticado é Mestre ativo e concedeu autorização explícita a esta conexão MCP.",
      inputSchema: listAuthorizedCampaignsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes("campaign:read"),
    },
    async (_args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListAuthorizedCampaigns(principal));
    },
  );

  server.registerTool(
    "get_campaign_context",
    {
      title: "Consultar contexto da campanha",
      description:
        "Retorna resumo paginado da campanha autorizada (perfil, capítulo atual, locais, NPCs, anotações e mapas existentes) para orientar preparação de mestre.",
      inputSchema: getCampaignContextInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignContext(principal, args));
    },
  );

  server.registerTool(
    "get_map_catalog",
    {
      title: "Consultar catálogo de mapas (GmMapDraft v1)",
      description:
        "Retorna dimensões suportadas, props válidos, tipos de portas/elevações e limitações reais do formato GmMapDraft v1 antes de gerar um rascunho.",
      inputSchema: getMapCatalogInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetMapCatalog(principal, args));
    },
  );

  server.registerTool(
    "get_map_draft",
    {
      title: "Consultar rascunho de mapa",
      description:
        "Retorna revisão atual, estatísticas, prévia ASCII, link direto para o MapEditor e opcionalmente o draft completo para refazer leitura antes de revisar.",
      inputSchema: getMapDraftInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetMapDraft(principal, args));
    },
  );

  server.registerTool(
    "create_map_draft",
    {
      title: "Criar rascunho de mapa editável",
      description:
        "Cria um rascunho real de mapa (status draft, privado do mestre, nunca publicado automaticamente) a partir de um blueprint declarativo (salas, corredores, portas, props, elevações, spawns, segredos) ou draft GmMapDraft v1 validado. Exige idempotencyKey.",
      inputSchema: createMapDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes("campaign:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateMapDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_map_draft",
    {
      title: "Revisar rascunho de mapa existente",
      description:
        "Aplica patches tipados (ou novo draft validado) em um mapa da campanha autorizada com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Nunca altera revisões publicadas.",
      inputSchema: reviseMapDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes("campaign:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseMapDraft(principal, args));
    },
  );

  return server;
}

const mcpHttpHandler = createMcpHandler(() => buildDvinteMcpServer(), {
  // Suporta 2026-07-28 e fallback 2025 stateless por requisição (sem sessões em memória).
  legacy: "stateless",
  responseMode: "auto",
  maxRequestBodySize: MCP_MAX_REQUEST_BODY_BYTES,
});

function jsonRpcErrorResponse(
  status: number,
  message: string,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex");
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message },
      id: null,
    }),
    { status, headers },
  );
}

function challengeFromError(
  error: unknown,
  resource: string,
  request: Request,
): Response {
  const challenge = createResourceServerChallenge(error, resource, {
    challengeScopes: ["campaign:read"],
    request,
  });
  if (!challenge) {
    return jsonRpcErrorResponse(401, "Autenticação OAuth 2.1 obrigatória.");
  }
  const headers = new Headers(challenge.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex");
  return jsonRpcErrorResponse(challenge.statusCode, challenge.message, headers);
}

function buildAuthInfoFromClaims(
  claims: JWTPayload,
  principal: VerifiedMcpPrincipal,
  token: string,
): AuthInfo {
  const resourceMetadataUrl = (() => {
    const u = new URL(principal.resource);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.origin}/.well-known/oauth-protected-resource${path}`;
  })();

  return {
    token,
    clientId: principal.clientId,
    scopes: Array.from(principal.tokenScopes),
    expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
    resource: new URL(principal.resource),
    resourceMetadataUrl,
    extra: {
      principal,
    },
  };
}

/**
 * Handler HTTP principal de POST /api/mcp:
 * 1. Verifica feature flag MCP_ENABLED (503 se desligado)
 * 2. Valida Origin contra allowlist (rejeita origem ilegítima ou "null" com 403; permite ausência de Origin)
 * 3. Valida Content-Type application/json e limite de tamanho (128 KB)
 * 4. Verifica Bearer OAuth 2.1 contra JWKS local do Better Auth (assinatura, issuer, audience=resource, exp, azp, DPoP replay)
 * 5. Nunca aceita cookies de sessão web nem ID tokens
 * 6. Despacha para createMcpHandler stateless
 */
export async function handleMcpPostRequest(request: Request): Promise<Response> {
  if (!isMcpEnabled()) {
    return jsonRpcErrorResponse(
      503,
      "Copiloto MCP do DVinte está desabilitado neste ambiente.",
    );
  }

  const originRejected = originValidationResponse(
    request,
    getMcpAllowedOriginHostnames(),
  );
  if (originRejected) {
    originRejected.headers.set("Cache-Control", "no-store");
    originRejected.headers.set("X-Robots-Tag", "noindex");
    return originRejected;
  }

  if (!isJsonContentType(request.headers.get("content-type"))) {
    return jsonRpcErrorResponse(
      415,
      "Content-Type deve ser application/json.",
    );
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MCP_MAX_REQUEST_BODY_BYTES) {
    return jsonRpcErrorResponse(
      413,
      "Corpo da requisição MCP excede o limite de 128 KB.",
    );
  }

  const resource = getMcpResourceUrl();
  const issuer = getMcpIssuerUrl();
  const authContext = await auth.$context;
  const localJwks = getLocalJwksSource(
    authContext as unknown as Parameters<typeof getLocalJwksSource>[0],
    request,
  );
  const jwtPlugin = authContext.getPlugin("jwt");
  const jwksUrl =
    (jwtPlugin?.options as { jwks?: { remoteUrl?: string } } | undefined)?.jwks
      ?.remoteUrl ?? `${issuer}/jwks`;

  let claims: JWTPayload;
  try {
    claims = await verifyAccessTokenRequest(requestToResourceInput(request), {
      ...localJwks,
      jwksUrl,
      verifyOptions: {
        issuer,
        audience: resource,
        requiredClaims: ["azp", "sub", "exp"],
      },
      dpop: {
        replayStore: createDpopReplayStore(authContext),
      },
    });
  } catch (error) {
    return challengeFromError(error, resource, request);
  }

  let principal: VerifiedMcpPrincipal;
  try {
    principal = extractPrincipalFromJwtClaims(
      claims,
      request.headers.get("origin"),
    );
  } catch (error) {
    return challengeFromError(error, resource, request);
  }

  const rawAuthHeader = request.headers.get("authorization") ?? "";
  const rawToken = rawAuthHeader.replace(/^(Bearer|DPoP)\s+/i, "").trim();
  const authInfo = buildAuthInfoFromClaims(claims, principal, rawToken);

  try {
    const response = await mcpHttpHandler.fetch(request, { authInfo });
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    if (isInsufficientScopeError(error)) {
      return challengeFromError(error, resource, request);
    }
    return jsonRpcErrorResponse(
      500,
      "Falha ao processar solicitação MCP.",
    );
  }
}

export function handleMcpMethodNotAllowed(): Response {
  if (!isMcpEnabled()) {
    return jsonRpcErrorResponse(
      503,
      "Copiloto MCP do DVinte está desabilitado neste ambiente.",
    );
  }
  return jsonRpcErrorResponse(
    405,
    "Método HTTP não suportado neste endpoint MCP stateless. Use POST.",
    { Allow: "POST" },
  );
}
