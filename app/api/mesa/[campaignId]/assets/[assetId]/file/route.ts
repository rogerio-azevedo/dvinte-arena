import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
} from "@/lib/server/gm-campaign/api";
import { readCampaignAssetBinary } from "@/lib/server/gm-campaign/asset-store";

type Context = { params: Promise<{ campaignId: string; assetId: string }> };

async function maybeBuildPortraitThumb(
  bytes: Uint8Array,
  mimeType: string,
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  if (!mimeType.startsWith("image/")) {
    return { bytes, mimeType };
  }
  try {
    const sharpMod = await import("sharp");
    const sharpFn = sharpMod.default;
    const out = await sharpFn(Buffer.from(bytes))
      .rotate()
      .resize(160, 160, {
        fit: "cover",
        position: "top",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
    return {
      bytes: new Uint8Array(out.buffer, out.byteOffset, out.byteLength),
      mimeType: "image/webp",
    };
  } catch {
    return { bytes, mimeType };
  }
}

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, assetId } = await ctx.params;
    const file = await readCampaignAssetBinary(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(assetId, "Arquivo"),
    );

    const variant = new URL(request.url).searchParams.get("variant");
    const delivered =
      variant === "thumb" && file.mimeType.startsWith("image/")
        ? await maybeBuildPortraitThumb(file.bytes, file.mimeType)
        : { bytes: file.bytes, mimeType: file.mimeType };

    const safeName = file.filename.replace(/"/g, "");
    const disposition = file.inline
      ? `inline; filename="${safeName}"`
      : `attachment; filename="${safeName}"`;

    return new Response(Buffer.from(delivered.bytes), {
      status: 200,
      headers: {
        "Content-Type": delivered.mimeType,
        "Content-Length": String(delivered.bytes.byteLength),
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  });
}
