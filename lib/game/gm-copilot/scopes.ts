export const GM_COPILOT_SCOPES = ["campaign:read", "campaign:draft"] as const;

export type GmCopilotScope = (typeof GM_COPILOT_SCOPES)[number];

export const GM_COPILOT_OAUTH_SCOPES = [
  "openid",
  "offline_access",
  ...GM_COPILOT_SCOPES,
] as const;

export type GmCopilotOAuthScope = (typeof GM_COPILOT_OAUTH_SCOPES)[number];

export interface GmCopilotScopeDescriptor {
  scope: GmCopilotScope;
  label: string;
  description: string;
  readOnly: boolean;
}

export const GM_COPILOT_SCOPE_DESCRIPTORS: readonly GmCopilotScopeDescriptor[] = [
  {
    scope: "campaign:read",
    label: "Ler campanha autorizada",
    description:
      "Permite listar campanhas autorizadas, ler resumo/contexto de mestre e consultar o catálogo de mapas. Não acessa e-mail, perfil nem campanhas não autorizadas.",
    readOnly: true,
  },
  {
    scope: "campaign:draft",
    label: "Criar e revisar rascunhos de mapa",
    description:
      "Permite criar e atualizar rascunhos de mapas exclusivamente privados do mestre. Nunca publica mapas, não apaga dados e não altera sessões ao vivo.",
    readOnly: false,
  },
];

const COPILOT_SCOPE_SET = new Set<string>(GM_COPILOT_SCOPES);

export function isGmCopilotScope(value: string): value is GmCopilotScope {
  return COPILOT_SCOPE_SET.has(value);
}

export function normalizeGmCopilotScopes(raw: readonly string[]): GmCopilotScope[] {
  const unique = new Set<GmCopilotScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isGmCopilotScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return Array.from(unique);
}

export function parseSpaceDelimitedScopes(scopeString: string | null | undefined): string[] {
  if (!scopeString) return [];
  return scopeString
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
