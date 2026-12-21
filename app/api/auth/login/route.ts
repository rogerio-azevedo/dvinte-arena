import { loginGuest } from "@/lib/server/session";

export async function POST(request: Request) {
  const body = (await request.json()) as { name?: string };
  const user = await loginGuest(body.name ?? "Aventureiro");
  return Response.json({ user });
}
