import { listSelectableCampaignHeroes } from "@/lib/server/arena-sandbox/resolver";
import { getSessionUser } from "@/lib/server/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return Response.json(
      { sandboxEnabled: false, campaignHeroes: [], authenticated: false },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const { enabled, heroes } = await listSelectableCampaignHeroes(
    user.id,
    undefined,
    user.email,
  );
  return Response.json(
    {
      sandboxEnabled: enabled,
      campaignHeroes: heroes,
      authenticated: true,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
