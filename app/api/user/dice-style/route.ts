import { diceCustomizationSchema } from "@/lib/dice3d/styles";
import { getUserDiceStyle, saveUserDiceStyle } from "@/lib/server/dice-styles";
import { getSessionUser } from "@/lib/server/session";

export async function GET(request: Request) {
  let user = null;
  try {
    user = await getSessionUser(request);
  } catch {
    user = null;
  }
  if (!user) {
    return Response.json(
      { style: null, authenticated: false },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const style = await getUserDiceStyle(user.id);
  return Response.json(
    { style, authenticated: true },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

async function handleSave(request: Request) {
  const user = await getSessionUser(request);
  if (!user) {
    return Response.json({ error: "Não autenticado" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    style?: unknown;
  } | null;
  if (!body || typeof body !== "object" || !("style" in body)) {
    return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  }

  if (body.style === null) {
    const saved = await saveUserDiceStyle(user.id, null);
    return Response.json({ style: saved });
  }

  const parsed = diceCustomizationSchema.safeParse(body.style);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Estilo de dados inválido.";
    return Response.json({ error: firstIssue }, { status: 400 });
  }

  const saved = await saveUserDiceStyle(user.id, parsed.data);
  return Response.json({ style: saved });
}

export async function PUT(request: Request) {
  return handleSave(request);
}

export async function PATCH(request: Request) {
  return handleSave(request);
}
