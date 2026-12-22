import { memberStream } from "@/lib/server/version-stream";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return memberStream(request, "arena", (await context.params).id);
}
