import { z } from "zod";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  revokeEntireCopilotClient,
  revokeSingleCopilotGrant,
} from "@/lib/server/gm-copilot/grants";

const revokeSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("grant"),
    grantId: z.uuid(),
  }),
  z.object({
    mode: z.literal("client"),
    clientId: z.string().trim().min(1).max(400),
  }),
]);

export async function POST(request: Request) {
  return gmApi(request, async (identity) => {
    const body = await parseGmBody(request, revokeSchema);
    const origin = request.headers.get("origin");
    if (body.mode === "grant") {
      return revokeSingleCopilotGrant(identity.userId, body.grantId, origin);
    }
    return revokeEntireCopilotClient(identity.userId, body.clientId, origin);
  });
}
