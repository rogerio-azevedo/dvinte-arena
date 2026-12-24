import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  GM_COPILOT_SCOPES,
  normalizeGmCopilotScopes,
  parseSpaceDelimitedScopes,
} from "@/lib/game/gm-copilot/scopes";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { saveUserCampaignGrants } from "@/lib/server/gm-copilot/grants";

const consentCommitSchema = z.object({
  oauthQuery: z.string().min(10).max(8_192),
  campaignIds: z.array(z.uuid()).min(1).max(20),
  scopes: z.array(z.enum(GM_COPILOT_SCOPES)).min(1),
  ttlDays: z.number().int().min(1).max(90).default(30),
});

export async function POST(request: Request) {
  return gmApi(request, async (identity) => {
    const body = await parseGmBody(request, consentCommitSchema);
    const authContext = await auth.$context;
    const validSig = await verifyOAuthQueryParams(body.oauthQuery, authContext.secret);
    if (!validSig) {
      throw new GmCampaignError(
        "Solicitação OAuth inválida ou expirada. Reinicie a conexão a partir do assistente.",
        400,
      );
    }

    const params = new URLSearchParams(body.oauthQuery);
    const clientId = params.get("client_id")?.trim();
    if (!clientId) {
      throw new GmCampaignError("Parâmetro client_id ausente.", 400);
    }

    const requestedRaw = parseSpaceDelimitedScopes(params.get("scope"));
    const requestedSet = new Set(requestedRaw);
    const requestedCopilot = normalizeGmCopilotScopes(requestedRaw);

    // O usuário nunca pode conceder um escopo do Copiloto que não foi solicitado no OAuth.
    const allowedCopilotScopes =
      requestedCopilot.length > 0 ? new Set(requestedCopilot) : new Set(GM_COPILOT_SCOPES);
    const acceptedCopilot = normalizeGmCopilotScopes(body.scopes).filter((s) =>
      allowedCopilotScopes.has(s),
    );

    if (acceptedCopilot.length === 0) {
      throw new GmCampaignError(
        "Selecione ao menos um escopo solicitado para autorizar.",
        400,
      );
    }

    const result = await saveUserCampaignGrants({
      userId: identity.userId,
      email: identity.email,
      clientId,
      campaignIds: body.campaignIds,
      scopes: acceptedCopilot,
      ttlDays: body.ttlDays,
      origin: request.headers.get("origin"),
    });

    // Preserva openid / offline_access se foram originalmente pedidos no fluxo OAuth.
    const finalOAuthScopes: string[] = [];
    if (requestedSet.has("openid")) finalOAuthScopes.push("openid");
    if (requestedSet.has("offline_access")) finalOAuthScopes.push("offline_access");
    for (const s of acceptedCopilot) finalOAuthScopes.push(s);

    return {
      ok: true,
      clientId,
      acceptedScopeString: finalOAuthScopes.join(" "),
      grants: result.grants,
    };
  });
}
