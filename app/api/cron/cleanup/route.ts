import { closeStaleLobbies } from "@/lib/server/lobbies";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || header !== `Bearer ${secret}`) {
    return Response.json({ error: "Não autorizado" }, { status: 401 });
  }
  const closed = await closeStaleLobbies();
  return Response.json({ closed });
}
