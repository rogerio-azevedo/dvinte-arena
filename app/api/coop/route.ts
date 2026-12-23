import { coopApi, parse } from "@/lib/server/campaign/api";
import { createInput } from "@/lib/server/campaign/input";
import { myCampaigns, createCampaign } from "@/lib/server/campaign/store";
import { reserveAttempt } from "@/lib/server/lobby-attempts";

export function GET(request: Request) {
  return coopApi(request, (userId) => myCampaigns(userId));
}
export function POST(request: Request) {
  return coopApi(request, async (userId) => {
    const { key, classId, characterId, settings, title, alias } = await parse(
      request,
      createInput,
    );
    await reserveAttempt(userId);
    return {
      id: await createCampaign(
        userId,
        key,
        { classId, characterId },
        settings,
        {
          title,
          alias,
        },
      ),
    };
  });
}
