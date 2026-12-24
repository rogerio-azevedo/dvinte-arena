import {
  handleDiscoveryOptions,
  handleOpenIdConfigMetadata,
} from "@/lib/server/gm-copilot/discovery";

export async function GET(request: Request) {
  return handleOpenIdConfigMetadata(request);
}

export async function OPTIONS() {
  return handleDiscoveryOptions();
}
