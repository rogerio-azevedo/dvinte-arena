import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { buildAuthBaseURLConfig } from "@/lib/auth-config";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { GM_COPILOT_OAUTH_SCOPES } from "@/lib/game/gm-copilot/scopes";
import {
  getMcpIssuerUrl,
  getMcpResourceUrl,
  isCimdMetadataUrlAllowed,
} from "@/lib/server/gm-copilot/config";

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: buildAuthBaseURLConfig(),
  disabledPaths: ["/token"],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
  },
  socialProviders:
    googleId && googleSecret
      ? {
          google: {
            clientId: googleId,
            clientSecret: googleSecret,
          },
        }
      : undefined,
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  advanced: {
    trustedProxyHeaders: true,
  },
  plugins: [
    jwt({
      disableSettingJwtHeader: true,
      jwt: {
        issuer: getMcpIssuerUrl(),
      },
    }),
    mcp({
      loginPage: "/entrar",
      consentPage: "/mesa/conexoes-ia/consentir",
      resource: getMcpResourceUrl(),
      scopes: [...GM_COPILOT_OAUTH_SCOPES],
      // DCR permanece explicitamente desativado por padrão; usamos CIMD (MCP 2026-07-28).
      allowDynamicClientRegistration: false,
      allowUnauthenticatedClientRegistration: false,
      accessTokenExpiresIn: 15 * 60, // 15 min (curto; renovação via refresh token rotativo)
      refreshTokenExpiresIn: 30 * 24 * 60 * 60, // 30 dias
    }),
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
      isMetadataDocumentUrlAllowed: (clientIdUrl) => isCimdMetadataUrlAllowed(clientIdUrl),
    }),
    nextCookies(),
  ],
});
