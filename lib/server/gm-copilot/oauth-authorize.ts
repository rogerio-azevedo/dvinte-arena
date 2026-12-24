import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { oauthClient, oauthConsent, oauthResource } from "@/lib/db/schema";
import {
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
  normalizeGmCopilotScopes,
  parseSpaceDelimitedScopes,
} from "@/lib/game/gm-copilot/scopes";
import { getMcpResourceUrl, isMcpEnabled } from "./config";

/**
 * Parâmetro interno preservado e assinado via HMAC pelo Better Auth (`ba_param` + `sig`)
 * durante `/oauth2/authorize` -> `/entrar` -> `/mesa/conexoes-ia/consentir`, registrando
 * exatamente quais escopos o cliente OAuth enviou originalmente.
 */
export const DVINTE_CLIENT_SCOPE_PARAM = "dvinte_client_scope";

const CANONICAL_OAUTH_SCOPE_SET = new Set<string>(GM_COPILOT_OAUTH_SCOPES);

function parsePromptTokens(raw: string | null): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/\s+/)
      .map((token) => token.trim())
      .filter(Boolean),
  );
}

function dedupeScopes(scopes: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const scope of scopes) {
    const trimmed = scope.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Garante que clientes CIMD já registrados em deploys anteriores (`client_discovery_id = 'cimd'`)
 * recebam os novos escopos configurados em `GM_COPILOT_OAUTH_SCOPES` no registro de cliente.
 *
 * Isso altera apenas o teto de escopos que o cliente pode solicitar — nunca concede
 * `oauth_consent` nem `gm_copilot_grant` automaticamente.
 */
export async function syncCimdClientScopesIfNeeded(clientId: string): Promise<{
  clientId: string;
  clientDiscoveryId: string | null;
  disabled: boolean;
  scopes: string[] | null;
} | null> {
  const normalizedClientId = clientId.trim();
  if (!normalizedClientId) return null;

  const [client] = await db
    .select({
      clientId: oauthClient.clientId,
      clientDiscoveryId: oauthClient.clientDiscoveryId,
      disabled: oauthClient.disabled,
      scopes: oauthClient.scopes,
    })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, normalizedClientId))
    .limit(1);

  if (!client) return null;
  const isDisabled = Boolean(client.disabled);

  if (
    !isDisabled &&
    client.clientDiscoveryId === "cimd" &&
    Array.isArray(client.scopes)
  ) {
    const existingSet = new Set(client.scopes);
    const missingConfigured = GM_COPILOT_OAUTH_SCOPES.some(
      (scope) => !existingSet.has(scope),
    );
    if (missingConfigured) {
      const extraClientScopes = client.scopes.filter(
        (scope) => !CANONICAL_OAUTH_SCOPE_SET.has(scope),
      );
      const mergedScopes = dedupeScopes([
        ...GM_COPILOT_OAUTH_SCOPES,
        ...extraClientScopes,
      ]);
      await db
        .update(oauthClient)
        .set({
          scopes: mergedScopes,
          updatedAt: new Date(),
        })
        .where(eq(oauthClient.clientId, normalizedClientId));
      return {
        ...client,
        disabled: isDisabled,
        scopes: mergedScopes,
      };
    }
  }

  return {
    ...client,
    disabled: isDisabled,
  };
}

/**
 * Extrai `client_id` de requisições `POST /api/auth/oauth2/token` ou `POST /api/auth/oauth2/authorize`
 * (via query string ou corpo `application/x-www-form-urlencoded`) sem consumir o request original.
 */
export async function extractClientIdFromOAuthRequest(
  request: Request,
): Promise<string | null> {
  const fromQuery = new URL(request.url).searchParams.get("client_id")?.trim();
  if (fromQuery) return fromQuery;

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    try {
      const bodyText = await request.clone().text();
      const fromBody = new URLSearchParams(bodyText).get("client_id")?.trim();
      if (fromBody) return fromBody;
    } catch {
      return null;
    }
  }
  return null;
}

function cloneRequestWithUrl(request: Request, nextUrl: URL): Request {
  const headers = new Headers(request.headers);
  return new Request(nextUrl.toString(), {
    method: request.method,
    headers,
  });
}

async function resolveCurrentSessionUserId(request: Request): Promise<string | null> {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Prepara requisições `GET /api/auth/oauth2/authorize` destinadas ao recurso MCP do DVinte:
 *
 * 1. Sincroniza `oauth_client.scopes` para clientes CIMD pré-existentes (evita `invalid_scope` após novos deploys).
 * 2. Preserva estritamente o comportamento fail-closed para requisições sem `resource=/api/mcp`,
 *    sem escopos do Copiloto (ex.: apenas `openid`) ou com `prompt=none`.
 * 3. Para conexões MCP legítimas (nova conexão com cache antigo de escopos ou reautorização incremental):
 *    - Registra em `dvinte_client_scope` (assinado pelo Better Auth) os escopos enviados pelo cliente.
 *    - Expande o teto selecionável em `scope` apenas dentro de `client.scopes ∩ resource.allowed_scopes`
 *      para que a tela de consentimento possa:
 *        (a) preservar escopos já consentidos (`oauth_consent`) durante reautorização incremental, e
 *        (b) oferecer novos escopos disponíveis do DVinte (como `campaign:world:read`/`draft`) como
 *            opt-in explícito (desmarcados por padrão na UI).
 *    - Sempre exige `prompt=consent` sempre que qualquer escopo além do pedido original do cliente
 *      for incluído como opção selecionável, garantindo que o Better Auth NUNCA conceda nenhum escopo
 *      sem consentimento interativo explícito do Mestre.
 */
export async function prepareMcpAuthorizeRequest(request: Request): Promise<Request> {
  if (!isMcpEnabled() || request.method !== "GET") {
    return request;
  }

  const url = new URL(request.url);
  const hadSpoofedClientScopeParam = url.searchParams.has(DVINTE_CLIENT_SCOPE_PARAM);
  if (hadSpoofedClientScopeParam) {
    url.searchParams.delete(DVINTE_CLIENT_SCOPE_PARAM);
  }

  const clientId = url.searchParams.get("client_id")?.trim() ?? "";
  const client = clientId ? await syncCimdClientScopesIfNeeded(clientId) : null;

  const mcpResource = getMcpResourceUrl();
  const requestedResources = url.searchParams.getAll("resource");
  const isMcpResource = requestedResources.includes(mcpResource);
  const isCodeFlow = url.searchParams.get("response_type") === "code";
  const promptTokens = parsePromptTokens(url.searchParams.get("prompt"));
  const clientRawScopes = parseSpaceDelimitedScopes(url.searchParams.get("scope"));
  const clientCopilotScopes = normalizeGmCopilotScopes(clientRawScopes);

  if (
    !clientId ||
    !isCodeFlow ||
    !isMcpResource ||
    promptTokens.has("none") ||
    clientCopilotScopes.length === 0 ||
    client?.disabled
  ) {
    return hadSpoofedClientScopeParam ? cloneRequestWithUrl(request, url) : request;
  }

  const clientAllowedScopes = new Set<string>(
    client ? (client.scopes ?? GM_COPILOT_OAUTH_SCOPES) : GM_COPILOT_OAUTH_SCOPES,
  );

  const [resourceRow] = await db
    .select({
      disabled: oauthResource.disabled,
      allowedScopes: oauthResource.allowedScopes,
    })
    .from(oauthResource)
    .where(eq(oauthResource.identifier, mcpResource))
    .limit(1);

  if (resourceRow?.disabled) {
    return hadSpoofedClientScopeParam ? cloneRequestWithUrl(request, url) : request;
  }

  const resourceAllowedSet =
    resourceRow?.allowedScopes && resourceRow.allowedScopes.length > 0
      ? new Set<string>(resourceRow.allowedScopes)
      : null;

  const selectableCopilotScopes = GM_COPILOT_SCOPES.filter(
    (scope) =>
      clientAllowedScopes.has(scope) &&
      (resourceAllowedSet === null || resourceAllowedSet.has(scope)),
  );

  const sessionUserId = await resolveCurrentSessionUserId(request);
  const [existingConsent] = sessionUserId
    ? await db
        .select({
          scopes: oauthConsent.scopes,
          resources: oauthConsent.resources,
        })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, sessionUserId),
            eq(oauthConsent.clientId, clientId),
          ),
        )
        .limit(1)
    : [];

  const existingConsentScopes = new Set<string>(existingConsent?.scopes ?? []);
  const existingConsentResources = new Set<string>(existingConsent?.resources ?? []);
  const clientRawSet = new Set<string>(clientRawScopes);

  // Se o usuário já possui consentimento completo cobrindo o pedido atual e todos os escopos
  // selecionáveis do servidor (e o cliente não pediu `prompt=consent`), preserva o fluxo silencioso
  // exatamente com os escopos solicitados pelo cliente.
  const hasFullExistingConsent =
    Boolean(sessionUserId) &&
    Boolean(existingConsent) &&
    existingConsentResources.has(mcpResource) &&
    clientRawScopes.every((scope) => existingConsentScopes.has(scope)) &&
    selectableCopilotScopes.every((scope) => existingConsentScopes.has(scope));

  if (!promptTokens.has("consent") && hasFullExistingConsent) {
    return hadSpoofedClientScopeParam ? cloneRequestWithUrl(request, url) : request;
  }

  const extraScopes: string[] = [];

  // Em reautorização incremental sem `openid`/`offline_access` (ex.: cliente envia apenas
  // `scope=campaign:world:read`), preserva `openid` e `offline_access` como candidatos quando
  // já existirem no consentimento anterior (ou quando o usuário ainda fará login em `/entrar`,
  // caso em que `/api/mesa/conexoes-ia/consent` só os emite se existirem no consentimento anterior).
  for (const baseScope of ["openid", "offline_access"] as const) {
    if (
      !clientRawSet.has(baseScope) &&
      clientAllowedScopes.has(baseScope) &&
      (existingConsentScopes.has(baseScope) || !sessionUserId)
    ) {
      extraScopes.push(baseScope);
    }
  }

  for (const scope of selectableCopilotScopes) {
    if (!clientRawSet.has(scope)) {
      extraScopes.push(scope);
    }
  }

  url.searchParams.set(DVINTE_CLIENT_SCOPE_PARAM, clientRawScopes.join(" "));

  if (extraScopes.length > 0) {
    // Mantém todos os escopos originais do cliente intactos (inclusive eventuais inválidos,
    // para que o Better Auth continue rejeitando `invalid_scope`) e acrescenta apenas os
    // escopos selecionáveis válidos.
    const expandedScopes = dedupeScopes([...clientRawScopes, ...extraScopes]);
    url.searchParams.set("scope", expandedScopes.join(" "));

    // Invariante de segurança: sempre que o teto de escopos selecionáveis ultrapassar o pedido
    // original do cliente, obriga `prompt=consent` para impedir concessão implícita/silenciosa.
    promptTokens.add("consent");
    url.searchParams.set("prompt", Array.from(promptTokens).join(" "));
  }

  return cloneRequestWithUrl(request, url);
}
