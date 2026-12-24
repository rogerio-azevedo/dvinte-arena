import { GM_COPILOT_SCOPE_DESCRIPTORS } from "@/lib/game/gm-copilot/scopes";
import { gmApi } from "@/lib/server/gm-campaign/api";
import { listUserCopilotOverview } from "@/lib/server/gm-copilot/grants";

export async function GET(request: Request) {
  return gmApi(request, async (identity) => {
    const overview = await listUserCopilotOverview(identity.userId, identity.email);
    return {
      ...overview,
      availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
    };
  });
}
