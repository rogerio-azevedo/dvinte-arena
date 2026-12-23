import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
} from "@/lib/server/gm-campaign/api";
import { readCampaignAssetBinary } from "@/lib/server/gm-campaign/asset-store";

type Context = { params: Promise<{ campaignId: string; assetId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, assetId } = await ctx.params;
    const file = await readCampaignAssetBinary(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(assetId, "Arquivo"),
    );

    const safeName = file.filename.replace(/"/g, "");
    const disposition = file.inline
      ? `inline; filename="${safeName}"`
      : `attachment; filename="${safeName}"`;

    return new Response(Buffer.from(file.bytes), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.bytes.byteLength),
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  });
}
