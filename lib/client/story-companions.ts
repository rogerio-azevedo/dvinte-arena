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
export async function fetchStoryAccountCompanions(options?: { strict?: boolean }): Promise<StoryAuthorizedCompanionSource[]> {
  try {
    const res = await fetch("/api/campaign/companions", { cache: "no-store" });
    if (!res.ok) {
      if (options?.strict) throw new Error("Não foi possível consultar os companheiros. Tente novamente.");
      return [];
    }
    const body = (await res.json().catch(() => null)) as Partial<StoryCompanionsResponse> | null;
    if (!body || !Array.isArray(body.companions)) {
      if (options?.strict) throw new Error("Resposta de companheiros inválida. Tente novamente.");
      return [];
    }
    if (!body.enabled) return [];
    return body.companions;
  } catch (error) {
    if (options?.strict) throw error;
    return [];
  }
}

