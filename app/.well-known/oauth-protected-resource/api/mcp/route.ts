import {
  handleDiscoveryOptions,
  handleProtectedResourceMetadata,
} from "@/lib/server/gm-copilot/discovery";

export async function GET(request: Request) {
  return handleProtectedResourceMetadata(request);
}

export async function HEAD(request: Request) {
  return handleProtectedResourceMetadata(request);
}

export async function OPTIONS() {
  return handleDiscoveryOptions();
}
