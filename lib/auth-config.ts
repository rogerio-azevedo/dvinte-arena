import type { BetterAuthOptions } from "better-auth";

export const DEFAULT_PRODUCTION_AUTH_URL = "https://www.dvinte.app.br";
const DEFAULT_DEV_AUTH_URL = "http://localhost:3000";

const PRODUCTION_HOSTS = [
  "www.dvinte.app.br",
  "dvinte.app.br",
  "dvinte-arena.vercel.app",
];

const LOCAL_HOSTS = [
  "localhost",
  "localhost:*",
  "127.0.0.1",
  "127.0.0.1:*",
];

type DynamicBaseURL = Exclude<BetterAuthOptions["baseURL"], string | undefined>;

function extractHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export function buildAuthBaseURLConfig(
  env: Record<string, string | undefined> = process.env,
): DynamicBaseURL {
  const configuredBaseUrl = env.BETTER_AUTH_URL?.trim() || undefined;
  const isProd = env.NODE_ENV === "production";
  const fallback =
    configuredBaseUrl || (isProd ? DEFAULT_PRODUCTION_AUTH_URL : DEFAULT_DEV_AUTH_URL);

  const hosts = new Set<string>(PRODUCTION_HOSTS);
  const configuredHost = extractHost(configuredBaseUrl);
  if (configuredHost) hosts.add(configuredHost);
  if (!isProd) {
    for (const host of LOCAL_HOSTS) hosts.add(host);
  }

  return {
    allowedHosts: [...hosts],
    fallback,
  };
}
