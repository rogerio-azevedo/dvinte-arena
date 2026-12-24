import {
  handleAuthServerMetadata,
  handleDiscoveryOptions,
} from "@/lib/server/gm-copilot/discovery";

export async function GET(request: Request) {
  return handleAuthServerMetadata(request);
}

export async function OPTIONS() {
  return handleDiscoveryOptions();
}
