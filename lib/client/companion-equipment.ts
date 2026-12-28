import type {
  CompanionEquipmentBundleView,
  CompanionEquipmentCommand,
  CompanionEquipmentOperationQuoteResult,
} from "@/lib/server/companions/equipment";
import type { ProjectedCompanionView } from "@/lib/server/companions/store";

export type CompanionEquipmentActionResponse = CompanionEquipmentBundleView & {
  replayed?: boolean;
  quote?: CompanionEquipmentOperationQuoteResult;
};

export class CompanionEquipmentClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "CompanionEquipmentClientError";
  }
}

export async function fetchCompanionsForOwner(input: {
  ownerContext: "character" | "gm_hero";
  ownerEntityId: string;
}): Promise<ProjectedCompanionView[]> {
  const qs = new URLSearchParams({
    ownerContext: input.ownerContext,
    ownerEntityId: input.ownerEntityId,
  });
  const res = await fetch(`/api/companions?${qs.toString()}`, { cache: "no-store" });
  if (res.status === 503 || res.status === 403 || res.status === 404 || res.status === 401) {
    return [];
  }
  if (!res.ok) return [];
  const body = (await res.json().catch(() => null)) as {
    companions?: ProjectedCompanionView[];
  } | null;
  return Array.isArray(body?.companions) ? body.companions : [];
}

export async function fetchCompanionEquipmentBundle(
  companionId: string,
): Promise<CompanionEquipmentBundleView> {
  const res = await fetch(`/api/companions/${encodeURIComponent(companionId)}/equipment`, {
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as
    | (CompanionEquipmentBundleView & { error?: string; code?: string })
    | null;
  if (!res.ok || !body || !body.companion) {
    throw new CompanionEquipmentClientError(
      body?.error ?? "Não foi possível carregar o equipamento do companheiro.",
      res.status,
      body?.code,
    );
  }
  return body;
}

export async function runCompanionEquipmentClientAction(
  companionId: string,
  command: CompanionEquipmentCommand,
): Promise<CompanionEquipmentActionResponse> {
  const res = await fetch(`/api/companions/${encodeURIComponent(companionId)}/equipment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = (await res.json().catch(() => null)) as
    | (CompanionEquipmentActionResponse & { error?: string; code?: string })
    | null;
  if (!res.ok || !body || !body.companion) {
    throw new CompanionEquipmentClientError(
      body?.error ?? "Não foi possível concluir a operação no companheiro.",
      res.status,
      body?.code,
    );
  }
  return body;
}
