import { getSessionUser } from "@/lib/server/session";
import { r2GetObject } from "@/lib/server/storage/r2";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });

  const url = new URL(request.url);
  const key = url.searchParams.get("k")?.trim() ?? "";
  const allowedPrefix = `portraits/${user.id}/`;
  if (!key.startsWith(allowedPrefix) || key.includes("..")) {
    return Response.json({ error: "Acesso negado" }, { status: 403 });
  }

  try {
    const file = await r2GetObject(key);
    return new Response(Buffer.from(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType ?? "image/webp",
        "Content-Length": String(file.body.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return Response.json({ error: "Retrato indisponível" }, { status: 404 });
  }
}
