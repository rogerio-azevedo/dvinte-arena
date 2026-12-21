import { getSessionUser } from "@/lib/server/session";

export async function GET() {
  const user = await getSessionUser();
  return Response.json({ user });
}
