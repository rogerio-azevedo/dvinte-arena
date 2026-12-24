export const GM_COPILOT_SCOPES = [
  "campaign:read",
  "campaign:draft",
  "campaign:npc:read",
  "campaign:npc:draft",
  "campaign:roster:draft",
  "campaign:encounter:draft",
  "campaign:world:read",
  "campaign:world:draft",
  "campaign:narrative:read",
  "campaign:narrative:draft",
  "session:read",
  "session:propose",
  "session:combat:delegate",
] as const;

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
      "Permite listar campanhas autorizadas, ler resumo/contexto de mestre, consultar catálogo de mapas/personagens, simular prévia de ficha e listar resumo de NPCs. Não acessa e-mail, perfil nem campanhas não autorizadas.",
    readOnly: true,
  },
  {
    scope: "campaign:draft",
    label: "Criar e revisar rascunhos de mapa",
    description:
      "Permite criar e atualizar rascunhos de mapas exclusivamente privados do mestre. Nunca publica mapas, não apaga dados e não altera sessões ao vivo.",
    readOnly: false,
  },
  {
    scope: "campaign:npc:read",
    label: "Ler detalhes de NPCs e fichas de combate",
    description:
      "Permite consultar segredos, objetivos, notas privadas e a ficha completa de NPCs combatentes da campanha autorizada. Somente leitura.",
    readOnly: true,
  },
  {
    scope: "campaign:npc:draft",
    label: "Criar e revisar NPCs privados e fichas combatentes",
    description:
      "Permite criar e revisar rascunhos privados (gm-secret) de NPCs narrativos e fichas combatentes (sem dono jogador). Nunca torna NPCs públicos, não altera personagens de jogadores e não inicia combate.",
    readOnly: false,
  },
  {
    scope: "campaign:roster:draft",
    label: "Criar e revisar heróis pré-cadastrados (elenco)",
    description:
      "Permite criar e atualizar fichas de heróis pré-cadastrados (sem dono/claim) para revisão do mestre e reivindicação manual posterior por jogadores. Nunca altera heróis já assumidos por jogadores.",
    readOnly: false,
  },
  {
    scope: "campaign:encounter:draft",
    label: "Criar e revisar rascunhos de encontro",
    description:
      "Permite criar e revisar rascunhos privados de encontros (posicionamento, unidades, ondas, mapa) e simular dificuldade/ensaio. Nunca publica encontros e nunca inicia combate em sessão.",
    readOnly: false,
  },
  {
    scope: "campaign:world:read",
    label: "Ler Atlas do Mundo da campanha",
    description:
      "Permite listar versões/submapas do Atlas e consultar pontos, rotas, acampamentos, encontros vinculados e catálogos da campanha autorizada. Somente leitura.",
    readOnly: true,
  },
  {
    scope: "campaign:world:draft",
    label: "Criar e revisar rascunhos privados no Atlas",
    description:
      "Permite criar e revisar pontos, rotas, acampamentos e encontros no Atlas sempre invisíveis aos jogadores (gm-secret / draft). Nunca publica o mapa, nunca revela nada aos jogadores e nunca altera itens já visíveis.",
    readOnly: false,
  },
  {
    scope: "campaign:narrative:read",
    label: "Ler roteiro narrativo, cenas, planos e notas privadas",
    description:
      "Permite consultar detalhes completos e segredos de capítulos, locais, cenas (pistas ocultas, armadilhas, notas do mestre), planos de sessão e anotações privadas da campanha autorizada. Somente leitura.",
    readOnly: true,
  },
  {
    scope: "campaign:narrative:draft",
    label: "Criar e revisar rascunhos privados do roteiro da aventura",
    description:
      "Permite criar e revisar capítulos, locais, cenas, planos de sessão e notas privadas sempre em rascunho oculto (gm-secret / draft). Nunca torna conteúdo público, nunca altera itens já visíveis aos jogadores e nunca abre sessão ao vivo.",
    readOnly: false,
  },
  {
    scope: "session:read",
    label: "Consultar sessão ao vivo (somente leitura)",
    description:
      "Permite listar sessões abertas onde o Mestre ativou explicitamente o toggle 'Copiloto ao vivo' e consultar o estado de mesa (cena, pistas/armadilhas, combate, eventos e resumo das fichas do grupo). Somente leitura; nunca altera a sessão.",
    readOnly: true,
  },
  {
    scope: "session:propose",
    label: "Propor ações ao vivo e rascunhos de recap",
    description:
      "Permite enviar propostas tipadas de direção de mesa (áudio, luz/fog, pistas, portas, NPCs de cena, spawn oculto, testes reais pelo motor e cartões read-aloud) para a fila privada do Mestre e criar rascunhos privados de recap pós-sessão. Nada entra em vigor sem aprovação explícita do Mestre na UI.",
    readOnly: false,
  },
  {
    scope: "session:combat:delegate",
    label: "Condução delegada de encontros (combatentes autorizados)",
    description:
      "Permite consultar o turno e executar exclusivamente ações táticas legais no motor do DVinte para os combatentes específicos (sem dono jogador) delegados pelo Mestre em um encontro ativo. Nunca controla heróis de jogadores, nunca edita fichas/regras/saque/XP e nunca fabrica resultados de dados.",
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
  return GM_COPILOT_SCOPES.filter((scope) => unique.has(scope));
}

export function parseSpaceDelimitedScopes(scopeString: string | null | undefined): string[] {
  if (!scopeString) return [];
  return scopeString
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
