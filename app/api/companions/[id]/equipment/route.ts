import { NextRequest } from "next/server";
import {
  CompanionEquipmentCommandSchema,
  getCompanionEquipmentBundle,
  runCompanionEquipmentCommand,
} from "@/lib/server/companions/equipment";
import { isAnimalCompanionsAllowedForUser, isAnimalCompanionsEnabled } from "@/lib/server/companions/flag";
import { CompanionServiceError } from "@/lib/server/companions/store";
import { getSessionUser } from "@/lib/server/session";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAnimalCompanionsEnabled()) {
    return Response.json(
      { error: "Companheiros animais desabilitados neste ambiente.", code: "FEATURE_DISABLED" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
  const user = await getSessionUser(request);
  if (!user) {
    return Response.json({ error: "Não autenticado" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  if (!isAnimalCompanionsAllowedForUser(user.id, user.email)) {
    return Response.json(
      { error: "Recurso em homologação restrita." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return Response.json({ error: "ID de companheiro inválido." }, { status: 400, headers: NO_STORE_HEADERS });
  }

  try {
    const res = await getCompanionEquipmentBundle({
      actor: { userId: user.id, email: user.email },
      companionId: id,
    });
    if (!res.ok) {
      return Response.json(
        { error: res.error, code: res.code },
        { status: res.status, headers: NO_STORE_HEADERS },
      );
    }
    return Response.json(res.bundle, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof CompanionServiceError) {
      return Response.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: NO_STORE_HEADERS },
      );
    }
    throw err;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAnimalCompanionsEnabled()) {
    return Response.json(
      { error: "Companheiros animais desabilitados neste ambiente.", code: "FEATURE_DISABLED" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
  const user = await getSessionUser(request);
  if (!user) {
    return Response.json({ error: "Não autenticado" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  if (!isAnimalCompanionsAllowedForUser(user.id, user.email)) {
    return Response.json(
      { error: "Recurso em homologação restrita." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return Response.json({ error: "ID de companheiro inválido." }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = CompanionEquipmentCommandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: "Comando inválido para equipamento de companheiro.", issues: parsed.error.issues },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const res = await runCompanionEquipmentCommand({
      actor: { userId: user.id, email: user.email },
      companionId: id,
      command: parsed.data,
    });
    if (!res.ok) {
      return Response.json(
        {
          error: res.error,
          code: res.code,
          ...(res.currentOwnerRevision !== undefined
            ? { currentOwnerRevision: res.currentOwnerRevision }
            : {}),
          ...(res.currentCompanionRevision !== undefined
            ? { currentCompanionRevision: res.currentCompanionRevision }
            : {}),
        },
        { status: res.status, headers: NO_STORE_HEADERS },
      );
    }
    return Response.json(
      {
        replayed: res.replayed,
        ...(res.quote ? { quote: res.quote } : {}),
        ...res.bundle,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    if (err instanceof CompanionServiceError) {
      return Response.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: NO_STORE_HEADERS },
      );
    }
    throw err;
  }
}
