import { memberStream } from "@/lib/server/version-stream";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return memberStream(request, "lobby", (await context.params).id);
}
