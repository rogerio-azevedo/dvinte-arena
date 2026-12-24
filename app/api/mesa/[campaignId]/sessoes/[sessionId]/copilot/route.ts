import { z } from "zod";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  DEFAULT_LIVE_SESSION_TTL_HOURS,
  MAX_LIVE_SESSION_TTL_HOURS,
  getSessionCopilotStatusForGm,
  setSessionCopilotReadEnabledForGm,
} from "@/lib/server/gm-copilot/session-config";

const toggleCopilotSchema = z
  .object({
    readEnabled: z.boolean().optional(),
    proposeEnabled: z.boolean().optional(),
    ttlHours: z
      .number()
      .int()
      .min(1)
      .max(MAX_LIVE_SESSION_TTL_HOURS)
      .default(DEFAULT_LIVE_SESSION_TTL_HOURS),
  })
  .refine(
    (v) => v.readEnabled !== undefined || v.proposeEnabled !== undefined,
    "Informe readEnabled e/ou proposeEnabled.",
  );

export async function GET(
  request: Request,
  context: { params: Promise<{ campaignId: string; sessionId: string }> },
) {
  const { campaignId, sessionId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    return getSessionCopilotStatusForGm(identity.userId, identity.email, cid, sid);
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ campaignId: string; sessionId: string }> },
) {
  const { campaignId, sessionId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const body = await parseGmBody(request, toggleCopilotSchema);
    return setSessionCopilotReadEnabledForGm({
      userId: identity.userId,
      email: identity.email,
      campaignId: cid,
      sessionId: sid,
      readEnabled: body.readEnabled,
      proposeEnabled: body.proposeEnabled,
      ttlHours: body.ttlHours,
      origin: request.headers.get("origin"),
    });
  });
}
