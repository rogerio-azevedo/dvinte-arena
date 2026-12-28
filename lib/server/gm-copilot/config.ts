import { DEFAULT_PRODUCTION_AUTH_URL } from "@/lib/auth-config";
import { isGmCampaignAllowedForUser } from "@/lib/server/gm-campaign/flag";

const DEFAULT_DEV_ORIGIN = "http://localhost:3000";

export const MCP_MAX_REQUEST_BODY_BYTES = 131_072; // 128 KB
export const MCP_DEFAULT_READ_RATE_LIMIT_PER_MIN = 60;
export const MCP_DEFAULT_WRITE_RATE_LIMIT_PER_MIN = 20;
export const MCP_IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias
export const MCP_AUDIT_RETENTION_DAYS = 90;

/**
 * MCP é desligado por padrão em TODOS os ambientes (dev, homologação e produção).
 * Só ativa quando MCP_ENABLED for explicitamente "true", "1" ou "on".
 */
export function isMcpEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.MCP_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

/**
 * Copiloto ao vivo em sessão (Fatias 3A/3B) — fail-closed em TODOS os ambientes.
 * Exige MCP_ENABLED=true E MCP_LIVE_SESSION_ENABLED explicitamente ligado.
 */
export function isMcpLiveSessionEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpEnabled(env)) return false;
  const raw = env.MCP_LIVE_SESSION_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

export function isMcpLiveSessionAllowedForUser(
  userId: string,
  email?: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpLiveSessionEnabled(env)) return false;
  return isMcpAllowedForUser(userId, email, env);
}

/**
 * Condução delegada de encontros (Fatia 3C) — fail-closed em TODOS os ambientes.
 * Exige MCP_ENABLED=true, MCP_LIVE_SESSION_ENABLED=true E MCP_DELEGATED_COMBAT_ENABLED=true.
 */
export function isMcpDelegatedCombatEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpLiveSessionEnabled(env)) return false;
  const raw = env.MCP_DELEGATED_COMBAT_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

export function isMcpDelegatedCombatAllowedForUser(
  userId: string,
  email?: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpDelegatedCombatEnabled(env)) return false;
  return isMcpAllowedForUser(userId, email, env);
}

/**
 * Execução MCP do ritual Anyspell / Anyspell Maior na Mesa GM (+900s com dupla aprovação) —
 * fail-closed em TODOS os ambientes até habilitação explícita por flag (`MCP_ANYSPELL_MESA_ENABLED=true`).
 * Nunca libera ficha global, inscrição de mago, gm-granted ou edição comum durante sessão aberta.
 */
export function isMcpAnyspellMesaEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpEnabled(env)) return false;
  const raw = env.MCP_ANYSPELL_MESA_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

/**
 * Condução de PC ausente pelo Copiloto MCP (Fatia C — escopo session:combat:delegate:absent-player).
 * Kill-switch independente e fail-closed em TODOS os ambientes.
 * Exige MCP_ENABLED=true, MCP_LIVE_SESSION_ENABLED=true, GM_PC_TEMPORARY_CONTROL_ENABLED=true
 * E MCP_ABSENT_PLAYER_COPILOT_ENABLED=true.
 */
export function isMcpAbsentPlayerCopilotEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpLiveSessionEnabled(env)) return false;
  const pcRaw = env.GM_PC_TEMPORARY_CONTROL_ENABLED?.trim().toLowerCase();
  if (!(pcRaw === "true" || pcRaw === "1" || pcRaw === "on")) return false;
  const raw = env.MCP_ABSENT_PLAYER_COPILOT_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

export function isMcpAbsentPlayerCopilotAllowedForUser(
  userId: string,
  email?: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpAbsentPlayerCopilotEnabled(env)) return false;
  return isMcpAllowedForUser(userId, email, env);
}

/**
 * Allowlist do piloto MCP:
 * - Exige MCP_ENABLED=true e acesso ao Modo Campanha com Mestre.
 * - Em produção (NODE_ENV === "production"), MCP_PILOT_ALLOWLIST vazia é FAIL-CLOSED (ninguém autorizado).
 * - Fora de produção, se MCP_PILOT_ALLOWLIST estiver definida, aplica estritamente; se vazia, libera para QA local.
 */
export function isMcpAllowedForUser(
  userId: string,
  email?: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpEnabled(env)) return false;
  if (!isGmCampaignAllowedForUser(userId, email)) return false;

  const rawAllowlist = env.MCP_PILOT_ALLOWLIST?.trim();
  const isProd = env.NODE_ENV === "production";

  if (!rawAllowlist) {
    return !isProd;
  }

  const entries = new Set(
    rawAllowlist
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  if (entries.size === 0) return !isProd;
  if (entries.has(userId.toLowerCase())) return true;
  if (email && entries.has(email.toLowerCase())) return true;
  return false;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

/**
 * Origem canônica única usada para links internos, issuer OAuth e resource MCP.
 */
export function getCanonicalAppOrigin(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicitResource = env.MCP_RESOURCE_URL?.trim();
  if (explicitResource) {
    try {
      return new URL(explicitResource).origin;
    } catch {
      // fallback abaixo
    }
  }
  const configuredAuthUrl = env.BETTER_AUTH_URL?.trim();
  if (configuredAuthUrl) {
    try {
      return new URL(configuredAuthUrl).origin;
    } catch {
      // fallback abaixo
    }
  }
  return env.NODE_ENV === "production"
    ? DEFAULT_PRODUCTION_AUTH_URL
    : DEFAULT_DEV_ORIGIN;
}

/**
 * Identificador canônico do recurso protegido MCP (RFC 8707 / RFC 9728).
 */
export function getMcpResourceUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicit = env.MCP_RESOURCE_URL?.trim();
  const candidate = explicit
    ? stripTrailingSlash(explicit)
    : `${stripTrailingSlash(getCanonicalAppOrigin(env))}/api/mcp`;

  const parsed = new URL(candidate);
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("MCP_RESOURCE_URL não pode conter credenciais, query ou fragment.");
  }
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopbackHostname(parsed.hostname))) {
    throw new Error("MCP_RESOURCE_URL deve usar HTTPS (HTTP permitido apenas em loopback local).");
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "") || "/api/mcp"}`;
}

/**
 * Issuer canônico do Authorization Server OAuth 2.1 (Better Auth).
 */
export function getMcpIssuerUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicit = env.MCP_ISSUER_URL?.trim();
  if (explicit) {
    const parsed = new URL(stripTrailingSlash(explicit));
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  }
  return `${stripTrailingSlash(getCanonicalAppOrigin(env))}/api/auth`;
}

/**
 * Hostnames permitidos no cabeçalho Origin para chamadas browser ao /api/mcp.
 * Requisições sem cabeçalho Origin (clientes server-to-server como ChatGPT/Codex/Antigravity)
 * passam normalmente conforme especificação MCP.
 */
export function getMcpAllowedOriginHostnames(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const hostnames = new Set<string>();
  try {
    hostnames.add(new URL(getMcpResourceUrl(env)).hostname.toLowerCase());
  } catch {
    // ignore
  }
  try {
    hostnames.add(new URL(getCanonicalAppOrigin(env)).hostname.toLowerCase());
  } catch {
    // ignore
  }

  const extra = env.MCP_ALLOWED_ORIGINS?.trim();
  if (extra) {
    for (const raw of extra.split(",")) {
      const item = raw.trim();
      if (!item) continue;
      try {
        const parsed = item.includes("://") ? new URL(item) : new URL(`https://${item}`);
        hostnames.add(parsed.hostname.toLowerCase());
      } catch {
        // ignora entrada malformada
      }
    }
  }

  if (env.NODE_ENV !== "production") {
    hostnames.add("localhost");
    hostnames.add("127.0.0.1");
    hostnames.add("[::1]");
  }

  return Array.from(hostnames);
}

/**
 * Restringe origens CIMD se MCP_ALLOWED_CIMD_ORIGINS estiver configurado.
 * Rejeita sempre URLs não-HTTPS ou com credenciais/fragmento (complementando @better-auth/cimd).
 */
export function isCimdMetadataUrlAllowed(
  clientIdUrl: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(clientIdUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password || parsed.hash) return false;
  if (!parsed.pathname || parsed.pathname === "/") return false;

  const allowlist = env.MCP_ALLOWED_CIMD_ORIGINS?.trim();
  if (!allowlist) return true;

  const allowedOrigins = new Set(
    allowlist
      .split(",")
      .map((s) => s.trim().toLowerCase().replace(/\/+$/, ""))
      .filter(Boolean),
  );
  return allowedOrigins.has(parsed.origin.toLowerCase());
}

/**
 * Verifica se o path sob /api/auth/* pertence exclusivamente à superfície OAuth 2.1 / MCP.
 */
export function isMcpAuthSurfacePath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/auth/oauth2/") ||
    pathname === "/api/auth/oauth2" ||
    pathname === "/api/auth/jwks" ||
    pathname.startsWith("/api/auth/.well-known/")
  );
}

export function getMcpReadRateLimitPerMin(
  env: Record<string, string | undefined> = process.env,
): number {
  const n = Number(env.MCP_RATE_LIMIT_READ_PER_MIN);
  return Number.isInteger(n) && n > 0 ? n : MCP_DEFAULT_READ_RATE_LIMIT_PER_MIN;
}

export function getMcpWriteRateLimitPerMin(
  env: Record<string, string | undefined> = process.env,
): number {
  const n = Number(env.MCP_RATE_LIMIT_WRITE_PER_MIN);
  return Number.isInteger(n) && n > 0 ? n : MCP_DEFAULT_WRITE_RATE_LIMIT_PER_MIN;
}
