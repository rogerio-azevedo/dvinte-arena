export const GM_CAMPAIGN_TABLE_SCOPES = [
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
  "session:combat:delegate:absent-player",
] as const;

export type GmCampaignTableScope = (typeof GM_CAMPAIGN_TABLE_SCOPES)[number];

export const CHARACTER_ECONOMY_SCOPES = [
  "character:read",
  "character:shop:write",
] as const;

export type CharacterEconomyScope = (typeof CHARACTER_ECONOMY_SCOPES)[number];

export const CHARACTER_GRIMOIRE_SCOPES = [
  "character:grimoire:read",
  "character:grimoire:write",
] as const;

export type CharacterGrimoireScope = (typeof CHARACTER_GRIMOIRE_SCOPES)[number];

export const CHARACTER_GLOBAL_SCOPES = [
  ...CHARACTER_ECONOMY_SCOPES,
  ...CHARACTER_GRIMOIRE_SCOPES,
] as const;

export type CharacterGlobalScope = (typeof CHARACTER_GLOBAL_SCOPES)[number];

export const CAMPAIGN_HERO_SHOP_SCOPES = [
  "campaign:shop:read",
  "campaign:shop:write",
] as const;

export type CampaignHeroShopScope = (typeof CAMPAIGN_HERO_SHOP_SCOPES)[number];

export const CAMPAIGN_HERO_GRIMOIRE_SCOPES = [
  "campaign:grimoire:read",
  "campaign:grimoire:write",
] as const;

export type CampaignHeroGrimoireScope = (typeof CAMPAIGN_HERO_GRIMOIRE_SCOPES)[number];

export const CAMPAIGN_HERO_SCOPES = [
  ...CAMPAIGN_HERO_SHOP_SCOPES,
  ...CAMPAIGN_HERO_GRIMOIRE_SCOPES,
] as const;

export type CampaignHeroScope = (typeof CAMPAIGN_HERO_SCOPES)[number];

export const MCP_ECONOMY_SCOPES = [
  ...CHARACTER_ECONOMY_SCOPES,
  ...CAMPAIGN_HERO_SHOP_SCOPES,
] as const;

export type McpEconomyScope = (typeof MCP_ECONOMY_SCOPES)[number];

export const MCP_GRIMOIRE_SCOPES = [
  ...CHARACTER_GRIMOIRE_SCOPES,
  ...CAMPAIGN_HERO_GRIMOIRE_SCOPES,
] as const;

export type McpGrimoireScope = (typeof MCP_GRIMOIRE_SCOPES)[number];

export const GM_COPILOT_SCOPES = [
  ...GM_CAMPAIGN_TABLE_SCOPES,
  ...MCP_ECONOMY_SCOPES,
  ...MCP_GRIMOIRE_SCOPES,
] as const;

export type GmCopilotScope = (typeof GM_COPILOT_SCOPES)[number];

export const GM_COPILOT_OAUTH_SCOPES = [
  "openid",
  "offline_access",
  ...GM_COPILOT_SCOPES,
] as const;

export type GmCopilotOAuthScope = (typeof GM_COPILOT_OAUTH_SCOPES)[number];

export type GmCopilotScopeContext =
  | "campaign"
  | "global_character"
  | "campaign_hero";

export interface GmCopilotScopeDescriptor {
  scope: GmCopilotScope;
  label: string;
  description: string;
  readOnly: boolean;
  context: GmCopilotScopeContext;
}

export const GM_COPILOT_SCOPE_DESCRIPTORS: readonly GmCopilotScopeDescriptor[] = [
  {
    scope: "campaign:read",
    label: "Ler campanha autorizada",
    description:
      "Permite listar campanhas autorizadas, ler resumo/contexto de mestre, consultar catálogo de mapas/personagens, simular prévia de ficha e listar resumo de NPCs. Não acessa e-mail, perfil nem campanhas não autorizadas.",
    readOnly: true,
    context: "campaign",
  },
  {
    scope: "campaign:draft",
    label: "Criar e revisar rascunhos de mapa",
    description:
      "Permite criar e atualizar rascunhos de mapas exclusivamente privados do mestre. Nunca publica mapas, não apaga dados e não altera sessões ao vivo.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "campaign:npc:read",
    label: "Ler detalhes de NPCs e fichas de combate",
    description:
      "Permite consultar segredos, objetivos, notas privadas e a ficha completa de NPCs combatentes da campanha autorizada. Somente leitura.",
    readOnly: true,
    context: "campaign",
  },
  {
    scope: "campaign:npc:draft",
    label: "Criar e revisar NPCs privados e fichas combatentes",
    description:
      "Permite criar e revisar rascunhos privados (gm-secret) de NPCs narrativos e fichas combatentes (sem dono jogador). Nunca torna NPCs públicos, não altera personagens de jogadores e não inicia combate.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "campaign:roster:draft",
    label: "Criar e revisar heróis pré-cadastrados (elenco)",
    description:
      "Permite criar e atualizar fichas de heróis pré-cadastrados (sem dono/claim) para revisão do mestre e reivindicação manual posterior por jogadores. Nunca altera heróis já assumidos por jogadores.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "campaign:encounter:draft",
    label: "Criar e revisar rascunhos de encontro",
    description:
      "Permite criar e revisar rascunhos privados de encontros (posicionamento, unidades, ondas, mapa) e simular dificuldade/ensaio. Nunca publica encontros e nunca inicia combate em sessão.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "campaign:world:read",
    label: "Ler Atlas do Mundo da campanha",
    description:
      "Permite listar versões/submapas do Atlas e consultar pontos, rotas, acampamentos, encontros vinculados e catálogos da campanha autorizada. Somente leitura.",
    readOnly: true,
    context: "campaign",
  },
  {
    scope: "campaign:world:draft",
    label: "Criar e revisar rascunhos privados no Atlas",
    description:
      "Permite criar e revisar pontos, rotas, acampamentos e encontros no Atlas sempre invisíveis aos jogadores (gm-secret / draft). Nunca publica o mapa, nunca revela nada aos jogadores e nunca altera itens já visíveis.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "campaign:narrative:read",
    label: "Ler roteiro narrativo, cenas, planos e notas privadas",
    description:
      "Permite consultar detalhes completos e segredos de capítulos, locais, cenas (pistas ocultas, armadilhas, notas do mestre), planos de sessão e anotações privadas da campanha autorizada. Somente leitura.",
    readOnly: true,
    context: "campaign",
  },
  {
    scope: "campaign:narrative:draft",
    label: "Criar e revisar rascunhos privados do roteiro da aventura",
    description:
      "Permite criar e revisar capítulos, locais, cenas, planos de sessão e notas privadas sempre em rascunho oculto (gm-secret / draft). Nunca torna conteúdo público, nunca altera itens já visíveis aos jogadores e nunca abre sessão ao vivo.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "session:read",
    label: "Consultar sessão ao vivo (somente leitura)",
    description:
      "Permite listar sessões abertas onde o Mestre ativou explicitamente o toggle 'Copiloto ao vivo' e consultar o estado de mesa (cena, pistas/armadilhas, combate, eventos e resumo das fichas do grupo). Somente leitura; nunca altera a sessão.",
    readOnly: true,
    context: "campaign",
  },
  {
    scope: "session:propose",
    label: "Propor ações ao vivo e rascunhos de recap",
    description:
      "Permite enviar propostas tipadas de direção de mesa (áudio, luz/fog, pistas, portas, NPCs de cena, spawn oculto, testes reais pelo motor e cartões read-aloud) para a fila privada do Mestre e criar rascunhos privados de recap pós-sessão. Nada entra em vigor sem aprovação explícita do Mestre na UI.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "session:combat:delegate",
    label: "Condução delegada de encontros (combatentes autorizados)",
    description:
      "Permite consultar o turno e executar exclusivamente ações táticas legais no motor do DVinte para os combatentes específicos (sem dono jogador) delegados pelo Mestre em um encontro ativo. Nunca controla heróis de jogadores, nunca edita fichas/regras/saque/XP e nunca fabrica resultados de dados.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "session:combat:delegate:absent-player",
    label: "Turno único de personagem jogador ausente (com consentimento prévio)",
    description:
      "Permite consultar o turno (com percepção estrita do personagem) e executar ações táticas legais ou resolver rolagens pendentes de um personagem jogador (PC) apenas quando: o servidor habilitar o recurso, a campanha permitir Copiloto externo, o jogador dono tiver autorizado previamente e estiver com ausência confirmada, e o Mestre conceder explicitamente 1 turno a este cliente específico. Revogado imediatamente no retorno do dono. Nunca altera propriedade da ficha nem herda o escopo de NPCs.",
    readOnly: false,
    context: "campaign",
  },
  {
    scope: "character:read",
    label: "Consultar seus personagens globais e Loja canônica",
    description:
      "Permite listar exclusivamente os seus próprios personagens globais autorizados (nunca de terceiros), ler inventário, saldo, slots, revisão, catálogo canônico da Loja e simular prévias de cesta sem alterar nenhuma ficha.",
    readOnly: true,
    context: "global_character",
  },
  {
    scope: "character:shop:write",
    label: "Comprar, vender e equipar seus personagens globais (com aprovação)",
    description:
      "Permite gerar propostas de cesta e executar compras, vendas, equipamento e desequipamento exclusivamente nos seus próprios personagens globais autorizados, sempre após sua aprovação verificável da cesta no DVinte. Nunca altera XP, atributos base, grimório, campanhas ou combates ativos.",
    readOnly: false,
    context: "global_character",
  },
  {
    scope: "campaign:shop:read",
    label: "Consultar inventário e Loja de heróis de campanha autorizados",
    description:
      "Permite listar e ler inventário, saldo, slots, revisão, políticas da loja e prévias de cesta exclusivamente para o seu próprio herói de campanha (gm_hero) ou heróis com permissão explícita do jogador ao Mestre na campanha autorizada. Somente leitura.",
    readOnly: true,
    context: "campaign_hero",
  },
  {
    scope: "campaign:shop:write",
    label: "Comprar, vender e equipar heróis de campanha autorizados (com aprovação)",
    description:
      "Permite gerar propostas e executar cestas aprovadas pelo usuário exclusivamente para heróis de campanha (gm_hero) autorizados (próprio ou com permissão explícita do dono ao Mestre), respeitando política de loja e ausência de combate/sessão ativa. Nunca altera fichas globais nem usa permissão de combate.",
    readOnly: false,
    context: "campaign_hero",
  },
  {
    scope: "character:grimoire:read",
    label: "Consultar grimório e opções de magia dos seus personagens globais",
    description:
      "Permite ler o grimório completo (listas, círculos, espaços normais/domínio, preparadas, conhecidas, inscritas, metamagia e fontes escritas), consultar opções elegíveis do compêndio e simular prévias de preparo sem alterar nenhuma ficha. Exclusivamente para seus personagens globais autorizados.",
    readOnly: true,
    context: "global_character",
  },
  {
    scope: "character:grimoire:write",
    label: "Organizar grimório e preparo de magias dos seus personagens globais (com aprovação)",
    description:
      "Permite gerar propostas e aplicar alterações legais de preparo/seleção/inscrição no grimório exclusivamente nos seus próprios personagens globais autorizados, sempre após sua aprovação verificável da lista exata no DVinte. Nunca altera combate/arena ativa, atributos, domínios, descanso ou fichas de terceiros.",
    readOnly: false,
    context: "global_character",
  },
  {
    scope: "campaign:grimoire:read",
    label: "Consultar grimório e opções de magia de heróis de campanha autorizados",
    description:
      "Permite ler o grimório (incluindo espaços gastos no dia e preparos ativos), listar opções elegíveis e simular prévias sem efeitos exclusivamente para o seu próprio herói de campanha (gm_hero) ou heróis com permissão explícita de grimório do dono ao Mestre. Somente leitura.",
    readOnly: true,
    context: "campaign_hero",
  },
  {
    scope: "campaign:grimoire:write",
    label: "Organizar grimório e preparo de heróis de campanha autorizados (com aprovação)",
    description:
      "Permite gerar propostas e executar alterações legais aprovadas pelo usuário no grimório exclusivamente de heróis de campanha (gm_hero) autorizados (próprio ou com permissão explícita de grimório do dono ao Mestre), respeitando espaços gastos, regras de preparo e ausência de sessão/combate ativo. Nunca altera fichas globais nem concede descanso.",
    readOnly: false,
    context: "campaign_hero",
  },
];

const COPILOT_SCOPE_SET = new Set<string>(GM_COPILOT_SCOPES);
const CAMPAIGN_TABLE_SCOPE_SET = new Set<string>(GM_CAMPAIGN_TABLE_SCOPES);
const CHARACTER_ECONOMY_SCOPE_SET = new Set<string>(CHARACTER_ECONOMY_SCOPES);
const CHARACTER_GRIMOIRE_SCOPE_SET = new Set<string>(CHARACTER_GRIMOIRE_SCOPES);
const CHARACTER_GLOBAL_SCOPE_SET = new Set<string>(CHARACTER_GLOBAL_SCOPES);
const CAMPAIGN_HERO_SHOP_SCOPE_SET = new Set<string>(CAMPAIGN_HERO_SHOP_SCOPES);
const CAMPAIGN_HERO_GRIMOIRE_SCOPE_SET = new Set<string>(CAMPAIGN_HERO_GRIMOIRE_SCOPES);
const CAMPAIGN_HERO_SCOPE_SET = new Set<string>(CAMPAIGN_HERO_SCOPES);

export function isGmCopilotScope(value: string): value is GmCopilotScope {
  return COPILOT_SCOPE_SET.has(value);
}

export function isCampaignTableScope(value: string): value is GmCampaignTableScope {
  return CAMPAIGN_TABLE_SCOPE_SET.has(value);
}

export function isCharacterEconomyScope(value: string): value is CharacterEconomyScope {
  return CHARACTER_ECONOMY_SCOPE_SET.has(value);
}

export function isCharacterGrimoireScope(value: string): value is CharacterGrimoireScope {
  return CHARACTER_GRIMOIRE_SCOPE_SET.has(value);
}

export function isCharacterGlobalScope(value: string): value is CharacterGlobalScope {
  return CHARACTER_GLOBAL_SCOPE_SET.has(value);
}

export function isCampaignHeroShopScope(value: string): value is CampaignHeroShopScope {
  return CAMPAIGN_HERO_SHOP_SCOPE_SET.has(value);
}

export function isCampaignHeroGrimoireScope(
  value: string,
): value is CampaignHeroGrimoireScope {
  return CAMPAIGN_HERO_GRIMOIRE_SCOPE_SET.has(value);
}

export function isCampaignHeroScope(value: string): value is CampaignHeroScope {
  return CAMPAIGN_HERO_SCOPE_SET.has(value);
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

export function normalizeCampaignTableScopes(
  raw: readonly string[],
): GmCampaignTableScope[] {
  const unique = new Set<GmCampaignTableScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isCampaignTableScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return GM_CAMPAIGN_TABLE_SCOPES.filter((scope) => unique.has(scope));
}

export function normalizeCharacterGlobalScopes(
  raw: readonly string[],
): CharacterGlobalScope[] {
  const unique = new Set<CharacterGlobalScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isCharacterGlobalScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return CHARACTER_GLOBAL_SCOPES.filter((scope) => unique.has(scope));
}

export function normalizeCharacterGrimoireScopes(
  raw: readonly string[],
): CharacterGrimoireScope[] {
  const unique = new Set<CharacterGrimoireScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isCharacterGrimoireScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return CHARACTER_GRIMOIRE_SCOPES.filter((scope) => unique.has(scope));
}

export function normalizeCampaignHeroShopScopes(
  raw: readonly string[],
): CampaignHeroShopScope[] {
  const unique = new Set<CampaignHeroShopScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isCampaignHeroShopScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return CAMPAIGN_HERO_SHOP_SCOPES.filter((scope) => unique.has(scope));
}

export function normalizeCampaignHeroGrimoireScopes(
  raw: readonly string[],
): CampaignHeroGrimoireScope[] {
  const unique = new Set<CampaignHeroGrimoireScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isCampaignHeroGrimoireScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return CAMPAIGN_HERO_GRIMOIRE_SCOPES.filter((scope) => unique.has(scope));
}

export function normalizeCampaignHeroScopes(
  raw: readonly string[],
): CampaignHeroScope[] {
  const unique = new Set<CampaignHeroScope>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (isCampaignHeroScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return CAMPAIGN_HERO_SCOPES.filter((scope) => unique.has(scope));
}

export function parseSpaceDelimitedScopes(scopeString: string | null | undefined): string[] {
  if (!scopeString) return [];
  return scopeString
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
