import type { StoryAuthorizedCompanionSource } from "@/lib/campaign/companions";

export interface StoryCompanionsResponse {
  enabled: boolean;
  authenticated: boolean;
  companions: StoryAuthorizedCompanionSource[];
}

/**
 * Busca exclusivamente os companheiros animais ativos e autorizados das fichas globais
 * `character` do próprio usuário autenticado, via endpoint dedicado do Modo História.
 * Fail-closed: em caso de erro, desautenticação ou flag desligada, retorna lista vazia.
 */
export async function fetchStoryAccountCompanions(): Promise<StoryAuthorizedCompanionSource[]> {
  try {
    const res = await fetch("/api/campaign/companions", { cache: "no-store" });
    if (!res.ok) return [];
    const body = (await res.json().catch(() => null)) as Partial<StoryCompanionsResponse> | null;
    if (!body?.enabled || !Array.isArray(body.companions)) return [];
    return body.companions;
  } catch {
    return [];
  }
}

