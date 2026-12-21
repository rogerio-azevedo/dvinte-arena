import { lobbyVersion } from "@/lib/server/lobbies";
import { versionStream } from "@/lib/server/version-stream";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return versionStream(request, () => lobbyVersion(id));
}
