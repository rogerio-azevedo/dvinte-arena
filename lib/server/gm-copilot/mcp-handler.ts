import {
  createMcpHandler,
  isJsonContentType,
  McpServer,
  originValidationResponse,
  type AuthInfo,
} from "@modelcontextprotocol/server";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { getLocalJwksSource } from "@better-auth/oauth-provider/internal";
import {
  createDpopReplayStore,
  isInsufficientScopeError,
  requestToResourceInput,
  verifyAccessTokenRequest,
} from "better-auth/oauth2";
import type { JWTPayload } from "jose";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  normalizeGmCopilotScopes,
  type GmCopilotScope,
} from "@/lib/game/gm-copilot/scopes";
import {
  getCompendiumEntryInputSchema,
  getSoundCatalogInputSchema,
  runGetCompendiumEntry,
  runGetSoundCatalog,
  runSearchCompendium,
  searchCompendiumInputSchema,
} from "./compendium-tools";
import {
  executeAbsentPcCombatActionInputSchema,
  getAbsentPcTurnContextInputSchema,
  resolveAbsentPcPendingRollInputSchema,
  runExecuteAbsentPcCombatAction,
  runGetAbsentPcTurnContext,
  runResolveAbsentPcPendingRoll,
} from "./absent-player-tools";
import {
  getMcpAllowedOriginHostnames,
  getMcpIssuerUrl,
  getMcpResourceUrl,
  isMcpEnabled,
  MCP_MAX_REQUEST_BODY_BYTES,
} from "./config";
import {
  extractPrincipalFromJwtClaims,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  createChapterDraftInputSchema,
  createLocationDraftInputSchema,
  createNotePrivateInputSchema,
  createSceneDraftInputSchema,
  createSessionPlanDraftInputSchema,
  getCampaignChapterInputSchema,
  getCampaignEntryInputSchema,
  getCampaignLocationInputSchema,
  getCampaignSceneInputSchema,
  getSessionPlanInputSchema,
  listCampaignChaptersInputSchema,
  listCampaignEntriesInputSchema,
  listCampaignLocationsInputSchema,
  listCampaignScenesInputSchema,
  listSessionPlansInputSchema,
  reviseChapterDraftInputSchema,
  reviseLocationDraftInputSchema,
  reviseNotePrivateInputSchema,
  reviseSceneDraftInputSchema,
  reviseSessionPlanDraftInputSchema,
  runCreateChapterDraft,
  runCreateLocationDraft,
  runCreateNotePrivate,
  runCreateSceneDraft,
  runCreateSessionPlanDraft,
  runGetCampaignChapter,
  runGetCampaignEntry,
  runGetCampaignLocation,
  runGetCampaignScene,
  runGetSessionPlan,
  runListCampaignChapters,
  runListCampaignEntries,
  runListCampaignLocations,
  runListCampaignScenes,
  runListSessionPlans,
  runReviseChapterDraft,
  runReviseLocationDraft,
  runReviseNotePrivate,
  runReviseSceneDraft,
  runReviseSessionPlanDraft,
} from "./narrative-tools";
import {
  attachNpcBuildDraftInputSchema,
  createCombatNpcDraftInputSchema,
  createNpcDraftInputSchema,
  getCampaignNpcInputSchema,
  getCharacterCatalogInputSchema,
  getCombatNpcBuildInputSchema,
  listCampaignNpcsInputSchema,
  previewCharacterBuildInputSchema,
  reviseCombatNpcDraftInputSchema,
  reviseNpcDraftInputSchema,
  runAttachNpcBuildDraft,
  runCreateCombatNpcDraft,
  runCreateNpcDraft,
  runGetCampaignNpc,
  runGetCharacterCatalog,
  runGetCombatNpcBuild,
  runListCampaignNpcs,
  runPreviewCharacterBuild,
  runReviseCombatNpcDraft,
  runReviseNpcDraft,
} from "./npc-tools";
import {
  executeCharacterShopCartInputSchema,
  getCharacterInventoryInputSchema,
  listMyCharactersInputSchema,
  previewCharacterShopCartInputSchema,
  runExecuteCharacterShopCart,
  runGetCharacterInventory,
  runListMyCharacters,
  runPreviewCharacterShopCart,
  runSearchShop,
  searchShopInputSchema,
} from "./economy-tools";
import {
  executeCharacterGrimoireChangesInputSchema,
  getCharacterGrimoireInputSchema,
  listCharacterSpellOptionsInputSchema,
  previewCharacterGrimoireChangesInputSchema,
  runExecuteCharacterGrimoireChanges,
  runGetCharacterGrimoire,
  runListCharacterSpellOptions,
  runPreviewCharacterGrimoireChanges,
} from "./grimoire-tools";
import {
  createEncounterDraftInputSchema,
  dryRunEncounterInputSchema,
  listCampaignEncountersInputSchema,
  reviseEncounterDraftInputSchema,
  runCreateEncounterDraft,
  runDryRunEncounter,
  runListCampaignEncounters,
  runReviseEncounterDraft,
} from "./encounter-tools";
import {
  createRosterHeroDraftInputSchema,
  getRosterHeroInputSchema,
  listRosterHeroesInputSchema,
  reviseRosterHeroDraftInputSchema,
  runCreateRosterHeroDraft,
  runGetRosterHero,
  runListRosterHeroes,
  runReviseRosterHeroDraft,
} from "./roster-tools";
import {
  executeDelegatedCombatActionInputSchema,
  getDelegatedTurnContextInputSchema,
  resolvePendingRollInputSchema,
  runExecuteDelegatedCombatAction,
  runGetDelegatedTurnContext,
  runResolvePendingRoll,
} from "./session-delegate-tools";
import {
  cancelSessionProposalInputSchema,
  createSessionRecapDraftInputSchema,
  listPendingSessionProposalsInputSchema,
  proposeSessionActionInputSchema,
  runCancelSessionProposal,
  runCreateSessionRecapDraft,
  runListPendingSessionProposals,
  runProposeSessionAction,
} from "./session-propose-tools";
import {
  getSessionStateInputSchema,
  listActiveSessionsInputSchema,
  runGetSessionState,
  runListActiveSessions,
} from "./session-read-tools";
import {
  createWorldMapJourneyDraftInputSchema,
  createWorldMapPinDraftInputSchema,
  createWorldMapRouteDraftInputSchema,
  getWorldMapContextInputSchema,
  listWorldMapsInputSchema,
  reviseWorldMapJourneyDraftInputSchema,
  reviseWorldMapPinDraftInputSchema,
  reviseWorldMapRouteDraftInputSchema,
  runCreateWorldMapJourneyDraft,
  runCreateWorldMapPinDraft,
  runCreateWorldMapRouteDraft,
  runGetWorldMapContext,
  runListWorldMaps,
  runReviseWorldMapJourneyDraft,
  runReviseWorldMapPinDraft,
  runReviseWorldMapRouteDraft,
} from "./world-map-tools";
import {
  createMapDraftInputSchema,
  getCampaignContextInputSchema,
  getMapCatalogInputSchema,
  getMapDraftInputSchema,
  listAuthorizedCampaignsInputSchema,
  reviseMapDraftInputSchema,
  runCreateMapDraft,
  runGetCampaignContext,
  runGetMapCatalog,
  runGetMapDraft,
  runListAuthorizedCampaigns,
  runReviseMapDraft,
  type ToolOutcome,
} from "./tools";

function toMcpToolResult(outcome: ToolOutcome<Record<string, unknown>>) {
  return {
    ...(outcome.isError ? { isError: true } : {}),
    content: [{ type: "text" as const, text: outcome.text }],
    structuredContent: outcome.structuredContent,
  };
}

function getPrincipalFromExtra(extra: {
  http?: { authInfo?: AuthInfo };
}): VerifiedMcpPrincipal {
  const principal = extra.http?.authInfo?.extra?.principal as
    | VerifiedMcpPrincipal
    | undefined;
  if (!principal) {
    throw new Error("Contexto de autenticação MCP ausente.");
  }
  return principal;
}

/**
 * Desafio `403 insufficient_scope` cumulativo (RFC 6750 §3.1 + MCP step-up authorization):
 * mantém os escopos válidos já presentes no token e acrescenta apenas os escopos faltantes
 * necessários para a tool chamada, impedindo que reautorizações incrementais percam escopos antigos.
 */
function requireCumulativeScopes(
  first: GmCopilotScope,
  ...rest: readonly GmCopilotScope[]
) {
  const requiredScopes: [GmCopilotScope, ...GmCopilotScope[]] = [first, ...rest];
  return ({ authInfo }: { authInfo?: AuthInfo }) => {
    if (!authInfo) return undefined;
    const activeScopes = new Set(authInfo.scopes);
    if (requiredScopes.every((scope) => activeScopes.has(scope))) {
      return undefined;
    }
    const existingValid = normalizeGmCopilotScopes(authInfo.scopes);
    const cumulative = normalizeGmCopilotScopes([
      ...existingValid,
      ...requiredScopes,
    ]) as [GmCopilotScope, ...GmCopilotScope[]];
    return {
      scopes: cumulative,
      errorDescription: `Missing required scope: ${requiredScopes.join(", ")}`,
    };
  };
}

function requireAnyCumulativeScope(
  acceptedAny: readonly [GmCopilotScope, ...GmCopilotScope[]],
  challengeAdd: readonly [GmCopilotScope, ...GmCopilotScope[]],
) {
  return ({ authInfo }: { authInfo?: AuthInfo }) => {
    if (!authInfo) return undefined;
    const activeScopes = new Set(authInfo.scopes);
    if (acceptedAny.some((scope) => activeScopes.has(scope))) {
      return undefined;
    }
    const existingValid = normalizeGmCopilotScopes(authInfo.scopes);
    const cumulative = normalizeGmCopilotScopes([
      ...existingValid,
      ...challengeAdd,
    ]) as [GmCopilotScope, ...GmCopilotScope[]];
    return {
      scopes: cumulative,
      errorDescription: `Missing required scope (one of: ${acceptedAny.join(", ")})`,
    };
  };
}

/**
 * Fábrica stateless por requisição: constrói um McpServer novo a cada request,
 * sem estado global em memória (seguro para Vercel Functions / serverless).
 */
export function buildDvinteMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "dvinte-gm-copilot",
      version: "0.9.0",
    },
    {
      instructions:
        "Servidor MCP privado do DVinte para Copiloto do Mestre e Economia/Equipamento de Personagens (D&D 3.5). " +
        "Sempre comece listando campanhas autorizadas (list_authorized_campaigns) ou personagens autorizados (list_my_characters) e consultando os catálogos reais (search_shop / get_map_catalog / get_character_catalog / search_compendium / get_sound_catalog / list_world_maps / get_world_map_context) antes de criar rascunhos ou cestas. " +
        "Para economia, inventário e equipamento: SEMPRE distinga contextType='global' (personagens globais próprios do usuário) de contextType='gm_hero' (herói isolado de campanha, exige campaignId); nunca infira ficha pelo nome nem use revise_roster_hero_draft para personagem já existente. Use search_shop para preços canônicos, suporte real e regras de Forma Selvagem; consulte get_character_inventory para revisão atual; gere prévia com preview_character_shop_cart e envie o link de aprovação ao usuário antes de chamar execute_character_shop_cart (o servidor rejeita execução sem aprovação verificável no DVinte). " +
        "Para grimório e preparação de magias: use get_character_grimoire e list_character_spell_options (informe listId/progressionId quando o personagem for multiclasse) antes de montar um lote com preview_character_grimoire_changes; envie o link de aprovação exata no DVinte antes de chamar execute_character_grimoire_changes. Escopos de loja não liberam grimório, nenhum write ocorre em combate/sessão/arena/lobby ativo, espaços já gastos nunca são recuperados pela edição e sugestões nunca são aplicadas sem aprovação humana. " +
        "Para regras, magias, talentos, condições e monstros SRD 3.5, consulte search_compendium / get_compendium_entry e respeite sempre o supportLevel real retornado (automated / partial / manual / reference). " +
        "Durante uma sessão ao vivo, consulte list_active_sessions e get_session_state (views overview/combat/events/party_sheets) — somente sessões em que o Mestre ativou explicitamente o toggle 'Copiloto ao vivo' ficam acessíveis. " +
        "Quando copilotCapabilities.propose estiver ativo, você pode propor ações individuais ou pacotes correlacionados (batchTitle, até 5 itens) com propose_session_action, e salvar rascunhos privados de pós-sessão com create_session_recap_draft — nenhuma proposta é executada ou exibida aos jogadores antes de aprovação explícita do Mestre na UI web. " +
        "Quando o Mestre ativar Condução Delegada para um encontro (copilotCapabilities.delegate === true e escopo session:combat:delegate), use get_delegated_turn_context(campaignId, sessionId, encounterRunId) para ler a diretiva, percepção, rolagens pendentes delegadas e legalActions do combatente da vez; use resolve_pending_roll para resolver rolagens pendentes de combatentes delegados e execute_delegated_combat_action escolhendo EXCLUSIVAMENTE uma ação presente em legalActions. Nunca fabrique rolagens/dano, nunca controle ou role dados de heróis de jogadores e nunca aplique consequências externas ao encontro sem propor ao Mestre. " +
        "Para turno único de personagem jogador (PC) ausente (escopo independente session:combat:delegate:absent-player, concedido explicitamente pelo Mestre após opt-in prévio do dono e ausência confirmada), use exclusivamente get_absent_pc_turn_context, execute_absent_pc_combat_action e resolve_absent_pc_pending_roll — sempre sob percepção estrita do personagem e respeitando os limites de recursos do dono; nunca tente usar as tools de NPC para PCs. " +
        "Para fichas completas de NPCs/personagens, valide antes com preview_character_build (o DVinte calcula e valida todas as regras D&D 3.5; nunca invente talentos, magias ou bônus ausentes). " +
        "No Atlas do Mundo, use coordenadas normalizadas (0..1) e nunca invente distâncias em km a partir de pixels. " +
        "Todos os mapas, NPCs, encontros, capítulos, locais, cenas, planos de sessão, notas, pontos, rotas, acampamentos e rascunhos de recap criados ficam estritamente privados do mestre (invisíveis aos jogadores até revelação/publicação manual na UI).",
      maxToolInputElements: 4_000,
    },
  );

  server.registerTool(
    "list_authorized_campaigns",
    {
      title: "Listar campanhas autorizadas",
      description:
        "Lista apenas as campanhas em que o usuário autenticado é Mestre ativo e concedeu autorização explícita a esta conexão MCP.",
      inputSchema: listAuthorizedCampaignsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (_args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListAuthorizedCampaigns(principal));
    },
  );

  server.registerTool(
    "get_campaign_context",
    {
      title: "Consultar contexto da campanha",
      description:
        "Retorna resumo paginado da campanha autorizada (perfil, capítulo atual, locais, NPCs, anotações e mapas existentes) para orientar preparação de mestre.",
      inputSchema: getCampaignContextInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignContext(principal, args));
    },
  );

  server.registerTool(
    "get_map_catalog",
    {
      title: "Consultar catálogo de mapas (GmMapDraft v1)",
      description:
        "Retorna dimensões suportadas, props válidos, tipos de portas/elevações e limitações reais do formato GmMapDraft v1 antes de gerar um rascunho.",
      inputSchema: getMapCatalogInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetMapCatalog(principal, args));
    },
  );

  server.registerTool(
    "get_map_draft",
    {
      title: "Consultar rascunho de mapa",
      description:
        "Retorna revisão atual, estatísticas, prévia ASCII, link direto para o MapEditor e opcionalmente o draft completo para refazer leitura antes de revisar.",
      inputSchema: getMapDraftInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetMapDraft(principal, args));
    },
  );

  server.registerTool(
    "create_map_draft",
    {
      title: "Criar rascunho de mapa editável",
      description:
        "Cria um rascunho real de mapa (status draft, privado do mestre, nunca publicado automaticamente) a partir de um blueprint declarativo (salas, corredores, portas, props, elevações, spawns, segredos) ou draft GmMapDraft v1 validado. Exige idempotencyKey.",
      inputSchema: createMapDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateMapDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_map_draft",
    {
      title: "Revisar rascunho de mapa existente",
      description:
        "Aplica patches tipados (ou novo draft validado) em um mapa da campanha autorizada com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Nunca altera revisões publicadas.",
      inputSchema: reviseMapDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseMapDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia A — Catálogo de personagens, prévia validada e NPCs narrativos
  // =========================================================================

  server.registerTool(
    "get_character_catalog",
    {
      title: "Consultar catálogo D&D 3.5 de personagens",
      description:
        "Retorna IDs reais e paginados de raças, classes base, classes de prestígio, domínios, talentos (com status executable/sheet-only/unsupported e pré-requisitos), perícias, magias/grimório, equipamentos e tokens 3D.",
      inputSchema: getCharacterCatalogInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCharacterCatalog(principal, args));
    },
  );

  server.registerTool(
    "preview_character_build",
    {
      title: "Pré-visualizar e validar ficha D&D 3.5",
      description:
        "Calcula e valida uma ficha completa (modo auto ou custom, níveis 1–20, compra de pontos, multiclasse/prestígio, domínios, grimório, equipamento mágico e token) sem persistir no banco. Retorna seed reproduzível, previewHash, resumo de combate, erros com sugestões e limitações explícitas.",
      inputSchema: previewCharacterBuildInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runPreviewCharacterBuild(principal, args));
    },
  );

  server.registerTool(
    "list_campaign_npcs",
    {
      title: "Listar NPCs da campanha",
      description:
        "Lista NPCs ativos da campanha autorizada com filtros (facção, atitude, presença de ficha combatente, busca) e paginação, distinguindo NPCs narrativos de combatentes.",
      inputSchema: listCampaignNpcsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCampaignNpcs(principal, args));
    },
  );

  server.registerTool(
    "get_campaign_npc",
    {
      title: "Consultar detalhes e segredos de um NPC",
      description:
        "Retorna detalhes completos de um NPC da campanha (incluindo segredos, objetivos, notas privadas, local e vínculo combatente opcional). Requer escopo campaign:npc:read.",
      inputSchema: getCampaignNpcInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignNpc(principal, args));
    },
  );

  server.registerTool(
    "create_npc_draft",
    {
      title: "Criar rascunho de NPC narrativo privado",
      description:
        "Cria um NPC puramente narrativo (sem ficha combatente) privado do Mestre (visibility: gm-secret) na campanha autorizada. Exige idempotencyKey e escopo campaign:npc:draft.",
      inputSchema: createNpcDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateNpcDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_npc_draft",
    {
      title: "Revisar NPC narrativo existente",
      description:
        "Aplica patch seletivo em um NPC não arquivado da campanha com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Nunca promove visibilidade para pública. Requer escopo campaign:npc:draft.",
      inputSchema: reviseNpcDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseNpcDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia B — NPC combatente com ficha D&D 3.5 completa e vínculo atômico
  // =========================================================================

  server.registerTool(
    "create_combat_npc_draft",
    {
      title: "Criar NPC privado + ficha combatente completa (atômico)",
      description:
        "Cria em uma única transação 1 ficha combatente válida (gm_creature npc-class sem ownerId, com atributos, talentos, perícias, magias/grimório, equipamento mágico e token) e 1 NPC privado (gm-secret) vinculado por creatureId. Requer idempotencyKey e escopo campaign:npc:draft.",
      inputSchema: createCombatNpcDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateCombatNpcDraft(principal, args));
    },
  );

  server.registerTool(
    "attach_npc_build_draft",
    {
      title: "Anexar ficha combatente a um NPC narrativo existente",
      description:
        "Cria uma ficha combatente validada e a vincula a um NPC narrativo já existente na campanha (sem duplicar o NPC), exigindo expectedNpcRevision e idempotencyKey. Requer escopo campaign:npc:draft.",
      inputSchema: attachNpcBuildDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runAttachNpcBuildDraft(principal, args));
    },
  );

  server.registerTool(
    "get_combat_npc_build",
    {
      title: "Consultar ficha completa de NPC combatente",
      description:
        "Retorna a CharacterBuild normalizada, resumo de combate, buildHash, creatureRevision e links de edição de um NPC combatente da campanha. Requer escopo campaign:npc:read.",
      inputSchema: getCombatNpcBuildInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCombatNpcBuild(principal, args));
    },
  );

  server.registerTool(
    "revise_combat_npc_draft",
    {
      title: "Revisar ficha combatente (e/ou dados do NPC vinculado)",
      description:
        "Atualiza a ficha combatente e/ou metadados do NPC vinculado atomicamente com optimistic locking obrigatório (expectedCreatureRevision e expectedNpcRevision quando aplicável). Preserva IDs e snapshots de encontros já publicados. Requer escopo campaign:npc:draft.",
      inputSchema: reviseCombatNpcDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseCombatNpcDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia C — Heróis pré-cadastrados (elenco) para revisão e claim manual
  // =========================================================================

  server.registerTool(
    "list_roster_heroes",
    {
      title: "Listar heróis pré-cadastrados (elenco)",
      description:
        "Lista os heróis pré-cadastrados ativos da campanha autorizada (sem expor notas privadas do mestre).",
      inputSchema: listRosterHeroesInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListRosterHeroes(principal, args));
    },
  );

  server.registerTool(
    "get_roster_hero",
    {
      title: "Consultar ficha completa de herói pré-cadastrado",
      description:
        "Retorna a ficha validada, vitais, notas privadas e revisão atual de um herói pré-cadastrado da campanha. Requer escopo campaign:npc:read.",
      inputSchema: getRosterHeroInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:npc:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetRosterHero(principal, args));
    },
  );

  server.registerTool(
    "create_roster_hero_draft",
    {
      title: "Criar herói pré-cadastrado no elenco (sem claim)",
      description:
        "Cria uma ficha completa e validada no elenco pré-cadastrado da campanha (sem ownerId, sem claimedByUserId e sem linkedHeroId) para o Mestre revisar e um jogador assumir manualmente depois. Requer idempotencyKey e escopo campaign:roster:draft.",
      inputSchema: createRosterHeroDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:roster:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateRosterHeroDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_roster_hero_draft",
    {
      title: "Revisar herói pré-cadastrado não assumido",
      description:
        "Atualiza um herói pré-cadastrado ainda não assumido por jogador, com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Rejeita heróis já reivindicados ou arquivados. Requer escopo campaign:roster:draft.",
      inputSchema: reviseRosterHeroDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:roster:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseRosterHeroDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia D — Encontros em rascunho e simulação (dry-run), sem publicação
  // =========================================================================

  server.registerTool(
    "list_campaign_encounters",
    {
      title: "Listar encontros da campanha",
      description:
        "Lista encontros (rascunhos e versões publicadas) da campanha autorizada com número de unidades, mapa e link direto para o Preparador de Encontros.",
      inputSchema: listCampaignEncountersInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCampaignEncounters(principal, args));
    },
  );

  server.registerTool(
    "dry_run_encounter",
    {
      title: "Simular encontro (dry-run e avaliação de ND/NE)",
      description:
        "Simula um encontro existente ou um draft inline sem gravar nem publicar nada. Valida mapa, células caminháveis, footprints, instanciação de combatentes e calcula dificuldade D&D 3.5 (ND/NE).",
      inputSchema: dryRunEncounterInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runDryRunEncounter(principal, args));
    },
  );

  server.registerTool(
    "create_encounter_draft",
    {
      title: "Criar rascunho de encontro (não publicado)",
      description:
        "Cria um rascunho privado de encontro selecionando mapa existente da campanha, posicionando NPCs combatentes ou monstros SRD em células livres válidas, equipes, controle manual/auto, ondas e ocultação. Avalia ND/NE e nunca publica automaticamente. Requer idempotencyKey e escopo campaign:encounter:draft.",
      inputSchema: createEncounterDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:encounter:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateEncounterDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_encounter_draft",
    {
      title: "Revisar rascunho de encontro existente",
      description:
        "Atualiza um rascunho de encontro existente com optimistic locking obrigatório (expectedDraftRevision) e idempotencyKey. Preserva revisões já publicadas e não altera sessões ao vivo. Requer escopo campaign:encounter:draft.",
      inputSchema: reviseEncounterDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:encounter:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseEncounterDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia 3 (Atlas) — Pontos, rotas, acampamentos e encontros no Atlas (Só GM)
  // =========================================================================

  server.registerTool(
    "list_world_maps",
    {
      title: "Listar Atlas e submapas da campanha",
      description:
        "Lista versões e submapas do Atlas configurados na campanha autorizada (dimensões, escala, status, contagem de pins e link direto). Somente leitura; requer escopo campaign:world:read.",
      inputSchema: listWorldMapsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListWorldMaps(principal, args));
    },
  );

  server.registerTool(
    "get_world_map_context",
    {
      title: "Consultar contexto completo do Atlas",
      description:
        "Retorna visão de mestre do Atlas (metadados, pins, rotas, acampamentos/encontros/eventos de jornada, marcador do grupo, referências de locais/capítulos/mapas táticos/encontros e catálogos de estilos/tipos). Requer escopo campaign:world:read.",
      inputSchema: getWorldMapContextInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetWorldMapContext(principal, args));
    },
  );

  server.registerTool(
    "create_world_map_pin_draft",
    {
      title: "Criar ponto privado (pin) no Atlas",
      description:
        "Cria um ponto (pin) no Atlas em coordenadas normalizadas (0..1), com local existente ou novo local privado inline, podendo vincular mapa tático, capítulos e encontros. Nasce sempre invisível aos jogadores (gm-secret). Requer idempotencyKey e escopo campaign:world:draft.",
      inputSchema: createWorldMapPinDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateWorldMapPinDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_world_map_pin_draft",
    {
      title: "Revisar ponto privado (pin) no Atlas",
      description:
        "Atualiza um ponto ainda invisível (gm-secret) no Atlas com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar pontos já revelados/publicados pelo mestre. Requer escopo campaign:world:draft.",
      inputSchema: reviseWorldMapPinDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseWorldMapPinDraft(principal, args));
    },
  );

  server.registerTool(
    "create_world_map_route_draft",
    {
      title: "Criar rota privada em rascunho no Atlas",
      description:
        "Cria uma rota de viagem em rascunho (waypoints normalizados 0..1, pins de origem/destino, distância fictícia, duração em dias, tipo de viagem, perigos e notas privadas). Nasce sempre em status draft e invisível aos jogadores (gm-secret). Requer idempotencyKey e escopo campaign:world:draft.",
      inputSchema: createWorldMapRouteDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateWorldMapRouteDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_world_map_route_draft",
    {
      title: "Revisar rota privada em rascunho no Atlas",
      description:
        "Atualiza uma rota ainda em rascunho privado (draft + gm-secret) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar rotas já reveladas ou ativadas pelo mestre. Requer escopo campaign:world:draft.",
      inputSchema: reviseWorldMapRouteDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseWorldMapRouteDraft(principal, args));
    },
  );

  server.registerTool(
    "create_world_map_journey_draft",
    {
      title: "Criar acampamento, encontro ou evento privado no Atlas",
      description:
        "Posiciona um acampamento (camp), encontro preparado (encounter, com encounterId opcional), evento na estrada (event) ou nota (note) no Atlas, com coordenadas (x, y), rota ou ponto. Nasce sempre invisível aos jogadores (gm-secret) e nunca inicia combate. Requer idempotencyKey e escopo campaign:world:draft.",
      inputSchema: createWorldMapJourneyDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateWorldMapJourneyDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_world_map_journey_draft",
    {
      title: "Revisar acampamento, encontro ou evento privado no Atlas",
      description:
        "Atualiza um registro de jornada (acampamento, encontro, evento ou nota) ainda invisível (gm-secret) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar itens já revelados pelo mestre. Requer escopo campaign:world:draft.",
      inputSchema: reviseWorldMapJourneyDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:world:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseWorldMapJourneyDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia 2B — Compêndio SRD 3.5, Catálogo de Sons e Roteiro Narrativo
  // =========================================================================

  server.registerTool(
    "search_compendium",
    {
      title: "Buscar no Compêndio SRD 3.5 do DVinte",
      description:
        "Busca paginada no Compêndio D&D 3.5 (monstros, magias, talentos, perícias, classes, prestígio, itens, armas, armaduras, condições e regras) retornando IDs canônicos e o nível real de suporte no motor (automated/partial/manual/reference).",
      inputSchema: searchCompendiumInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runSearchCompendium(principal, args));
    },
  );

  server.registerTool(
    "get_compendium_entry",
    {
      title: "Consultar entrada completa do Compêndio SRD 3.5",
      description:
        "Retorna detalhes estruturados de uma entrada canônica do Compêndio D&D 3.5 pelo ID (e kind opcional para desambiguação), incluindo suporte real do motor e limitações.",
      inputSchema: getCompendiumEntryInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCompendiumEntry(principal, args));
    },
  );

  server.registerTool(
    "get_sound_catalog",
    {
      title: "Consultar catálogo de sons e estímulos da mesa",
      description:
        "Lista os IDs reais de loops de ambiente, estímulos de percepção (com CD padrão de Ouvir) e efeitos sonoros disponíveis na mesa do DVinte.",
      inputSchema: getSoundCatalogInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetSoundCatalog(principal, args));
    },
  );

  server.registerTool(
    "list_campaign_chapters",
    {
      title: "Listar capítulos da campanha",
      description:
        "Lista capítulos ativos da campanha autorizada em formato resumido (sem notas privadas nem ganchos secretos).",
      inputSchema: listCampaignChaptersInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCampaignChapters(principal, args));
    },
  );

  server.registerTool(
    "get_campaign_chapter",
    {
      title: "Consultar detalhes e segredos de um capítulo",
      description:
        "Retorna o capítulo completo (notas privadas, ramificações, ganchos, encontros vinculados e revisão). Requer escopo campaign:narrative:read.",
      inputSchema: getCampaignChapterInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignChapter(principal, args));
    },
  );

  server.registerTool(
    "list_campaign_locations",
    {
      title: "Listar locais da campanha",
      description:
        "Lista locais ativos da campanha autorizada com filtro por tipo e busca (sem notas privadas do mestre).",
      inputSchema: listCampaignLocationsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCampaignLocations(principal, args));
    },
  );

  server.registerTool(
    "get_campaign_location",
    {
      title: "Consultar detalhes privados de um local",
      description:
        "Retorna descrição completa, notas privadas, hierarquia e tags de um local da campanha. Requer escopo campaign:narrative:read.",
      inputSchema: getCampaignLocationInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignLocation(principal, args));
    },
  );

  server.registerTool(
    "list_campaign_scenes",
    {
      title: "Listar cenas da campanha",
      description:
        "Lista cenas ativas da campanha com filtros por capítulo, tipo e status (resumo com contadores, sem notas privadas nem textos de pistas/armadilhas).",
      inputSchema: listCampaignScenesInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCampaignScenes(principal, args));
    },
  );

  server.registerTool(
    "get_campaign_scene",
    {
      title: "Consultar cena completa (pistas, armadilhas, cues e notas)",
      description:
        "Retorna todos os detalhes privados de uma cena da campanha, incluindo pistas ocultas, armadilhas, textos read-aloud, NPCs, mapa e notas do mestre. Requer escopo campaign:narrative:read.",
      inputSchema: getCampaignSceneInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignScene(principal, args));
    },
  );

  server.registerTool(
    "list_session_plans",
    {
      title: "Listar planos de sessão da campanha",
      description:
        "Lista planos de sessão da campanha em formato resumido (sem notas privadas do mestre).",
      inputSchema: listSessionPlansInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListSessionPlans(principal, args));
    },
  );

  server.registerTool(
    "get_session_plan",
    {
      title: "Consultar plano de sessão completo",
      description:
        "Retorna roteiro completo, cenas encadeadas, objetivos, checklist, recompensas propostas e notas privadas de um plano de sessão. Requer escopo campaign:narrative:read.",
      inputSchema: getSessionPlanInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetSessionPlan(principal, args));
    },
  );

  server.registerTool(
    "list_campaign_entries",
    {
      title: "Listar notas e registros do diário da campanha",
      description:
        "Lista registros ativos do diário/notas da campanha em formato resumido (sem corpo completo nem notas privadas).",
      inputSchema: listCampaignEntriesInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCampaignEntries(principal, args));
    },
  );

  server.registerTool(
    "get_campaign_entry",
    {
      title: "Consultar nota/entrada completa do diário",
      description:
        "Retorna o conteúdo completo e notas privadas de um registro do diário da campanha. Requer escopo campaign:narrative:read.",
      inputSchema: getCampaignEntryInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCampaignEntry(principal, args));
    },
  );

  server.registerTool(
    "create_chapter_draft",
    {
      title: "Criar rascunho privado de capítulo",
      description:
        "Cria um capítulo privado do mestre (visibility: gm-secret, status: not_started, sem marcar como atual) com objetivo, ramificações, ganchos secretos e encontros vinculados. Requer idempotencyKey e escopo campaign:narrative:draft.",
      inputSchema: createChapterDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateChapterDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_chapter_draft",
    {
      title: "Revisar rascunho privado de capítulo",
      description:
        "Atualiza um capítulo ainda estritamente privado (gm-secret) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar capítulos já tornados públicos pelo mestre. Requer escopo campaign:narrative:draft.",
      inputSchema: reviseChapterDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseChapterDraft(principal, args));
    },
  );

  server.registerTool(
    "create_location_draft",
    {
      title: "Criar rascunho privado de local",
      description:
        "Cria um local privado do mestre (visibility: gm-secret, invisível aos jogadores) na campanha autorizada. Requer idempotencyKey e escopo campaign:narrative:draft.",
      inputSchema: createLocationDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateLocationDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_location_draft",
    {
      title: "Revisar rascunho privado de local",
      description:
        "Atualiza um local ainda estritamente privado (gm-secret) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar locais já visíveis aos jogadores. Requer escopo campaign:narrative:draft.",
      inputSchema: reviseLocationDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseLocationDraft(principal, args));
    },
  );

  server.registerTool(
    "create_scene_draft",
    {
      title: "Criar rascunho privado de cena",
      description:
        "Cria uma cena privada em rascunho (status: draft, visibility: gm-secret) pronta para revisão e futuro carregamento na mesa via scene_load_planned, com pistas ocultas, armadilhas ocultas, cues read-aloud, NPCs, mapa e encontro vinculado. Requer idempotencyKey e escopo campaign:narrative:draft.",
      inputSchema: createSceneDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateSceneDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_scene_draft",
    {
      title: "Revisar rascunho privado de cena",
      description:
        "Atualiza uma cena ainda em rascunho privado (draft + gm-secret) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar cenas já tornadas públicas ou marcadas como prontas/jogadas pelo mestre. Requer escopo campaign:narrative:draft.",
      inputSchema: reviseSceneDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseSceneDraft(principal, args));
    },
  );

  server.registerTool(
    "create_session_plan_draft",
    {
      title: "Criar rascunho de plano de sessão",
      description:
        "Cria um plano de sessão em rascunho privado (status: draft, sem abrir sessão ao vivo) encadeando cenas, encontros, NPCs, objetivos, checklist e recompensas sugeridas. Requer idempotencyKey e escopo campaign:narrative:draft.",
      inputSchema: createSessionPlanDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateSessionPlanDraft(principal, args));
    },
  );

  server.registerTool(
    "revise_session_plan_draft",
    {
      title: "Revisar rascunho de plano de sessão",
      description:
        "Atualiza um plano de sessão ainda em rascunho (draft e não vinculado a sessão ao vivo) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Requer escopo campaign:narrative:draft.",
      inputSchema: reviseSessionPlanDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseSessionPlanDraft(principal, args));
    },
  );

  server.registerTool(
    "create_note_private",
    {
      title: "Criar nota ou entrada privada no diário",
      description:
        "Cria uma anotação privada do mestre (visibility: gm-secret) no diário da campanha (lore, recap, imported_note, handout ou prologue). Requer idempotencyKey e escopo campaign:narrative:draft.",
      inputSchema: createNotePrivateInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateNotePrivate(principal, args));
    },
  );

  server.registerTool(
    "revise_note_private",
    {
      title: "Revisar nota privada do diário",
      description:
        "Atualiza uma nota ainda estritamente privada (gm-secret) com optimistic locking obrigatório (expectedRevision) e idempotencyKey. Recusa editar registros já visíveis aos jogadores. Requer escopo campaign:narrative:draft.",
      inputSchema: reviseNotePrivateInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("campaign:narrative:draft"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runReviseNotePrivate(principal, args));
    },
  );

  // =========================================================================
  // Fatia 3A — Condução Consultiva ao Vivo (somente leitura, escopo session:read)
  // =========================================================================

  server.registerTool(
    "list_active_sessions",
    {
      title: "Listar sessões ao vivo com Copiloto habilitado",
      description:
        "Lista apenas sessões abertas/pausadas da campanha autorizada em que o Mestre ativou explicitamente o toggle 'Copiloto ao vivo'. Requer escopo session:read e MCP_LIVE_SESSION_ENABLED=true.",
      inputSchema: listActiveSessionsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListActiveSessions(principal, args));
    },
  );

  server.registerTool(
    "get_session_state",
    {
      title: "Consultar estado ao vivo da sessão (projeção do Mestre)",
      description:
        "Retorna visão enxuta do estado ao vivo de uma sessão com o Copiloto habilitado pelo Mestre: overview (cena, pistas, armadilhas, heróis, últimos eventos), combat (rodada, turno, iniciativa, combatentes, miniatura ASCII), events (delta incremental via afterSeq) ou party_sheets (resumo das fichas dos heróis). Somente leitura; requer escopo session:read.",
      inputSchema: getSessionStateInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetSessionState(principal, args));
    },
  );

  // =========================================================================
  // Fatia 3B — Condução Assistida por Propostas + Rascunho de Pós-Sessão
  // =========================================================================

  server.registerTool(
    "propose_session_action",
    {
      title: "Propor ação ou pacote de cena para aprovação do Mestre",
      description:
        "Enfileira 1 a 5 propostas validadas por dry-run (cartão narrativo privado, áudio/trilha, visão/luz, revelar pista/armadilha/porta/unidade oculta, pedir teste sem dano automático, registro de efeito manual ou spawn oculto) na bandeja privada do Mestre para aprovação em 1 clique. Nunca executa nada diretamente nem exibe aos jogadores. Exige expectedRevision, idempotencyKey, toggle 'Permitir propostas' ligado e escopos session:read + session:propose.",
      inputSchema: proposeSessionActionInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read", "session:propose"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runProposeSessionAction(principal, args));
    },
  );

  server.registerTool(
    "list_pending_session_proposals",
    {
      title: "Listar fila privada de propostas da sessão",
      description:
        "Retorna as propostas pendentes (e opcionalmente resolvidas recentes) da fila privada do Mestre na sessão, com avaliação atual de staleness (fresh / soft_warn / stale_blocked / expired). Requer escopo session:read.",
      inputSchema: listPendingSessionProposalsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListPendingSessionProposals(principal, args));
    },
  );

  server.registerTool(
    "cancel_session_proposal",
    {
      title: "Cancelar proposta pendente antes da aprovação",
      description:
        "Cancela (marca como superseded) uma proposta ainda pendente criada por esta mesma conexão MCP antes que o Mestre a aprove. Nunca desfaz ações já aprovadas. Exige idempotencyKey e escopos session:read + session:propose.",
      inputSchema: cancelSessionProposalInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read", "session:propose"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCancelSessionProposal(principal, args));
    },
  );

  server.registerTool(
    "create_session_recap_draft",
    {
      title: "Salvar rascunho privado de recap pós-sessão",
      description:
        "Salva um rascunho privado (gm_copilot_draft, invisível aos jogadores) de resumo pós-sessão estruturado (resumo público, notas privadas do mestre, decisões, mudanças no mundo, gancho e atualização do capítulo) para o Mestre carregar, revisar e publicar manualmente no modal Pós-Sessão. Exige idempotencyKey e escopo session:propose.",
      inputSchema: createSessionRecapDraftInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:propose"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runCreateSessionRecapDraft(principal, args));
    },
  );

  // =========================================================================
  // Fatia 3C — Condução Delegada de Encontros (escopo session:combat:delegate)
  // =========================================================================

  server.registerTool(
    "get_delegated_turn_context",
    {
      title: "Consultar turno e ações legais de combatente delegado",
      description:
        "Consulta se há um turno (ou AoO opt-in) ativo para um combatente explicitamente delegado pelo Mestre neste encounterRunId, retornando diretivas, percepção (combatant_perception por padrão), miniatura ASCII, recursos restantes e a lista fechada de legalActions calculadas pelo motor do DVinte. Requer MCP_DELEGATED_COMBAT_ENABLED=true e escopos session:read + session:combat:delegate.",
      inputSchema: getDelegatedTurnContextInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read", "session:combat:delegate"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetDelegatedTurnContext(principal, args));
    },
  );

  server.registerTool(
    "execute_delegated_combat_action",
    {
      title: "Executar ação tática estritamente legal de combatente delegado",
      description:
        "Submete uma ação presente em legalActions (via actionKey ou objeto action exato) para um combatente não controlado por jogador explicitamente delegado neste encounterRunId. O motor determinístico do DVinte resolve todas as rolagens, dano, resistências, consumo de slots, AoO e stopConditions pós-ação. Exige expectedRevision, idempotencyKey e escopos session:read + session:combat:delegate.",
      inputSchema: executeDelegatedCombatActionInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read", "session:combat:delegate"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runExecuteDelegatedCombatAction(principal, args));
    },
  );

  server.registerTool(
    "resolve_pending_roll",
    {
      title: "Resolver rolagem interativa pendente de combatente delegado",
      description:
        "Solicita ao motor canônico do DVinte a resolução de um pedido de rolagem interativa (iniciativa, teste de resistência, estabilização d% etc.) exclusivamente para um combatente não-jogador explicitamente delegado neste encontro. Nunca aceita valores de dado do cliente nem permite assumir rolagens de heróis de jogadores. Exige expectedRevision, idempotencyKey e escopos session:read + session:combat:delegate.",
      inputSchema: resolvePendingRollInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes("session:read", "session:combat:delegate"),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runResolvePendingRoll(principal, args));
    },
  );

  // =========================================================================
  // Fatia C — Copiloto MCP para PC Ausente (escopo session:combat:delegate:absent-player)
  // =========================================================================

  server.registerTool(
    "get_absent_pc_turn_context",
    {
      title: "Consultar turno e percepção de PC ausente concedido ao Copiloto",
      description:
        "Consulta o turno ativo (ou AoO/rolagem pendente) de um personagem jogador (PC) ausente que possui concessão explícita de 1 turno para este cliente MCP, retornando exclusivamente percepção do personagem (combatant_perception), recursos permitidos pelo dono e a lista fechada de legalActions calculadas pelo motor do DVinte. Exige MCP_ABSENT_PLAYER_COPILOT_ENABLED=true e escopos session:read + session:combat:delegate:absent-player.",
      inputSchema: getAbsentPcTurnContextInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes(
        "session:read",
        "session:combat:delegate:absent-player",
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetAbsentPcTurnContext(principal, args));
    },
  );

  server.registerTool(
    "execute_absent_pc_combat_action",
    {
      title: "Executar ação estritamente legal de PC ausente (1 turno)",
      description:
        "Submete uma ação presente em legalActions (via actionKey ou objeto action exato) para um PC ausente sob concessão ativa de 1 turno vinculada a este cliente MCP. Revalida kill-switch, consentimento prévio do dono, presença real ausente, limites de recursos e percepção do personagem, encerrando automaticamente a concessão ao fim do turno. Exige expectedRevision, idempotencyKey e escopos session:read + session:combat:delegate:absent-player.",
      inputSchema: executeAbsentPcCombatActionInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes(
        "session:read",
        "session:combat:delegate:absent-player",
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runExecuteAbsentPcCombatAction(principal, args));
    },
  );

  server.registerTool(
    "resolve_absent_pc_pending_roll",
    {
      title: "Resolver rolagem interativa pendente de PC ausente concedido ao Copiloto",
      description:
        "Solicita ao motor canônico do DVinte a resolução de um pedido de rolagem interativa pendente exclusivamente para o PC ausente sob concessão ativa vinculada a este cliente MCP. Nunca aceita resultados fabricados e nunca gera segunda rolagem. Exige expectedRevision, idempotencyKey e escopos session:read + session:combat:delegate:absent-player.",
      inputSchema: resolveAbsentPcPendingRollInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireCumulativeScopes(
        "session:read",
        "session:combat:delegate:absent-player",
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runResolveAbsentPcPendingRoll(principal, args));
    },
  );

  // =========================================================================
  // Economia, Inventário e Equipamento de Personagens (Global e Campanha)
  // =========================================================================

  server.registerTool(
    "search_shop",
    {
      title: "Consultar Loja canônica D&D 3.5",
      description:
        "Busca itens na fonte canônica da Loja/Compêndio (todos os níveis +2/+4/+6, armas, armaduras, escudos, anéis, maravilhosos, poções, bens, materiais e propriedades de Forja) com preços oficiais em PO/PC, slot, suporte real (automated/partial/manual/reference), limitações, comportamento na Forma Selvagem e prévia determinística de Forja/Pergaminho.",
      inputSchema: searchShopInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        ["character:read", "campaign:shop:read", "campaign:read"],
        ["character:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runSearchShop(principal, args));
    },
  );

  server.registerTool(
    "list_my_characters",
    {
      title: "Listar personagens autorizados (global e gm_hero separados)",
      description:
        "Lista separadamente seus personagens globais autorizados (contextType='global', apenas do próprio principal) e heróis de campanha autorizados (contextType='gm_hero', próprios ou com permissão explícita do jogador ao Mestre). Nunca mistura contextos nem expõe fichas de terceiros.",
      inputSchema: listMyCharactersInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        [
          "character:read",
          "campaign:shop:read",
          "character:grimoire:read",
          "campaign:grimoire:read",
        ],
        ["character:read", "campaign:shop:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListMyCharacters(principal, args));
    },
  );

  server.registerTool(
    "get_character_inventory",
    {
      title: "Consultar inventário, saldo, slots e revisão da ficha",
      description:
        "Retorna inventário detalhado (instâncias, cargas, valor de revenda), slots equipados, saldo em PO/PC, revisão esperada, efeitos atuais, política de loja e status de combate/sessão ativa para um personagem global próprio ou gm_hero autorizado. Exige contextType + characterId (+ campaignId se gm_hero).",
      inputSchema: getCharacterInventoryInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        [
          "character:read",
          "campaign:shop:read",
          "character:grimoire:read",
          "campaign:grimoire:read",
        ],
        ["character:read", "campaign:shop:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCharacterInventory(principal, args));
    },
  );

  server.registerTool(
    "preview_character_shop_cart",
    {
      title: "Pré-visualizar cesta de compras, vendas e equipamento",
      description:
        "Simula sem alterar o banco uma cesta com operações buy, compose-buy, scroll-buy, sell, equip e unequip (por instância/slot canônico e orçamento máximo em PO). Retorna saldo antes/depois, conflitos/substituições de slot, diff de atributos/CA/PV, suporte/limitações e, quando autorizada escrita, emite quoteId + previewHash + link de aprovação verificável em 1 clique no DVinte.",
      inputSchema: previewCharacterShopCartInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        [
          "character:read",
          "character:shop:write",
          "campaign:shop:read",
          "campaign:shop:write",
        ],
        ["character:read", "campaign:shop:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runPreviewCharacterShopCart(principal, args));
    },
  );

  server.registerTool(
    "execute_character_shop_cart",
    {
      title: "Executar cesta de loja/equipamento aprovada (atômica e idempotente)",
      description:
        "Executa em transação única tudo-ou-nada uma cesta previamente cotada (quoteId + previewHash + expectedRevision + idempotencyKey) SOMENTE após aprovação verificável pelo usuário no DVinte. Revalida escopos, grants, dono, preço canônico, política, slots e ausência de combate/sessão ativa; nunca altera XP, atributos base, grimório ou fichas de outro contexto.",
      inputSchema: executeCharacterShopCartInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        ["character:shop:write", "campaign:shop:write"],
        ["character:shop:write", "campaign:shop:write"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runExecuteCharacterShopCart(principal, args));
    },
  );

  // =========================================================================
  // Grimório e Preparação de Magias de Personagens (Global e Campanha)
  // =========================================================================

  server.registerTool(
    "get_character_grimoire",
    {
      title: "Consultar grimório completo do personagem",
      description:
        "Retorna listas conjuradoras efetivas, atributo, círculos, capacidade normal/domínio separada, ocorrências preparadas com storageKey/occurrenceIndex/entryId exatos, conhecidas/grimório inscrito, Anyspell ativo, metamagia, fontes escritas, ambiguidades legadas, revisão e estado runtime (sem inventar consumo diário em ficha global). Exige contextType + characterId/heroId (+ campaignId para gm_hero).",
      inputSchema: getCharacterGrimoireInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        ["character:grimoire:read", "campaign:grimoire:read"],
        ["character:grimoire:read", "campaign:grimoire:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runGetCharacterGrimoire(principal, args));
    },
  );

  server.registerTool(
    "list_character_spell_options",
    {
      title: "Listar opções elegíveis de magias do personagem",
      description:
        "Consulta as magias canônicas do Compêndio para uma progressão conjuradora do personagem (exige listId/progressionId quando há múltiplas progressões), com filtros por círculo, nome PT/EN/id/acentos, escola, suporte (automated/partial/manual/reference), slot normal/domínio/Anyspell e paginação. Distingue suporte de catálogo de executabilidade em combate e nunca seleciona automaticamente.",
      inputSchema: listCharacterSpellOptionsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        ["character:grimoire:read", "campaign:grimoire:read"],
        ["character:grimoire:read", "campaign:grimoire:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runListCharacterSpellOptions(principal, args));
    },
  );

  server.registerTool(
    "preview_character_grimoire_changes",
    {
      title: "Pré-visualizar alterações no grimório sem efeitos",
      description:
        "Simula em clone puro uma sequência determinística de comandos permitidos de grimório (sem persistir ficha, itens, vitals, relógio, descanso ou combate). Retorna diff antes/depois por círculo e slot, metamagia, avisos de suporte catálogo/runtime, ambiguidades e erros precisos. Operação isolada prepare-anyspell em gm_hero com sessão ativa em exploração na Mesa (quando habilitado) gera proposta com dupla aprovação (ficha + relógio +15 min pelo Mestre) e impacto agregado do grupo sem vazar segredos. Inscrição no grimório (24h/páginas) e Anyspell em ficha global permanecem apenas prévia informativa.",
      inputSchema: previewCharacterGrimoireChangesInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        [
          "character:grimoire:read",
          "character:grimoire:write",
          "campaign:grimoire:read",
          "campaign:grimoire:write",
        ],
        ["character:grimoire:read", "campaign:grimoire:read"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runPreviewCharacterGrimoireChanges(principal, args));
    },
  );

  server.registerTool(
    "execute_character_grimoire_changes",
    {
      title: "Executar alterações de grimório aprovadas (atômica e idempotente)",
      description:
        "Aplica em transação única tudo-ou-nada um lote de grimório previamente cotado (quoteId + previewHash + expectedRevision + idempotencyKey) SOMENTE após aprovação humana verificável no DVinte. Para Anyspell isolado na Mesa (gm_hero em sessão de exploração ativa, quando habilitado), exige dupla aprovação (ficha + autorização explícita do Mestre para +15 min/+900s) e aplica o helper canônico de sessão (relógio +900s, tick dos vitais do grupo, evento e recibo sem alterar build/scroll). Revalida escopos, grants, dono/papel/permissão, revisão + fingerprint integral do estado e espaços gastos; nunca concede descanso, nunca altera ouro/itens/atributos/XP/domínios nem executa inscrição ou Anyspell global.",
      inputSchema: executeCharacterGrimoireChangesInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireAnyCumulativeScope(
        ["character:grimoire:write", "campaign:grimoire:write"],
        ["character:grimoire:write", "campaign:grimoire:write"],
      ),
    },
    async (args, ctx) => {
      const principal = getPrincipalFromExtra(ctx);
      return toMcpToolResult(await runExecuteCharacterGrimoireChanges(principal, args));
    },
  );

  // =========================================================================
  // MCP Prompts nativos — Fluxos guiados curtos e objetivos para o Mestre
  // =========================================================================

  server.registerPrompt(
    "preparar_cena_aventura",
    {
      title: "Preparar cena de aventura no DVinte",
      description:
        "Fluxo guiado para montar uma cena completa em rascunho privado (pistas ocultas, armadilhas, cues read-aloud, NPCs, sons e mapa/encontro) ancorada nos dados reais da campanha.",
      argsSchema: z.object({
        campaignId: z.string().trim().optional(),
        objetivo: z.string().trim().max(400).optional(),
      }),
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    ({ campaignId, objetivo }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `Ajude-me a preparar uma cena de aventura no DVinte` +
              `${campaignId ? ` (campanha ${campaignId})` : " (liste primeiro com list_authorized_campaigns)"}.\n` +
              `${objetivo ? `Objetivo da cena: ${objetivo}\n` : ""}` +
              `Passos obrigatórios:\n` +
              `1. Consulte get_campaign_context, list_campaign_npcs, list_campaign_locations e list_campaign_encounters para reutilizar IDs reais.\n` +
              `2. Se sugerir monstros, magias, armadilhas ou sons, valide IDs e suporte real com search_compendium e get_sound_catalog.\n` +
              `3. Monte a cena em rascunho privado com create_scene_draft (pistas ocultas, armadilhas ocultas, 1–2 cues read-aloud curtos e gmNotes claros).\n` +
              `4. Responda de forma curta e escaneável (ideal para celular), incluindo o link direto de revisão.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "checar_regra_dnd35",
    {
      title: "Checar regra D&D 3.5 e suporte no DVinte",
      description:
        "Consulta rápida no Compêndio SRD 3.5 retornando a regra objetiva e o nível real de automação no motor DVinte.",
      argsSchema: z.object({
        duvida: z.string().trim().min(2).max(400),
        campaignId: z.string().trim().optional(),
      }),
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    ({ duvida, campaignId }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `Verifique a seguinte dúvida de regra D&D 3.5 usando search_compendium e get_compendium_entry` +
              `${campaignId ? ` (campanha ${campaignId})` : " (obtenha um campaignId via list_authorized_campaigns)"}:\n` +
              `"${duvida}"\n\n` +
              `Responda em no máximo 5 tópicos curtos:\n` +
              `- Regra canônica SRD 3.5 (alcance, ação, teste/CD, efeito).\n` +
              `- Suporte real no DVinte (automated / partial / manual / reference) e limitações.\n` +
              `- Como aplicar rapidamente na mesa sem inventar bônus fora do motor.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "improvisar_na_mesa",
    {
      title: "Improvisar complicação ou fala na mesa",
      description:
        "Gera 3 opções rápidas e escaneáveis de improviso coerentes com a campanha e NPCs existentes, sem rolar dados nem alterar estado automaticamente.",
      argsSchema: z.object({
        situacao: z.string().trim().min(2).max(500),
        campaignId: z.string().trim().optional(),
      }),
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    ({ situacao, campaignId }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `Estou mestrando agora e preciso improvisar diante desta situação` +
              `${campaignId ? ` (campanha ${campaignId})` : ""}:\n` +
              `"${situacao}"\n\n` +
              `Consulte o contexto necessário da campanha (e search_compendium / get_sound_catalog se útil) e responda de forma ultra objetiva (pronta para ler no celular durante a mesa):\n` +
              `- 3 opções distintas de desdobramento (segura, tensa e surpreendente), cada uma com 1 fala curta sugerida e 1 sugestão de teste/CD D&D 3.5.\n` +
              `- Nunca role dados por mim nem invente fatos contraditórios ao cânone da campanha.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "preparar_recap_pos_sessao",
    {
      title: "Estruturar recap pós-sessão privado",
      description:
        "Organiza resumo público, notas privadas do mestre, decisões do grupo e ganchos para a próxima sessão em uma nota privada (gm-secret) para revisão manual.",
      argsSchema: z.object({
        notas_sessao: z.string().trim().min(2).max(2000),
        campaignId: z.string().trim().optional(),
      }),
      scopeChallenge: requireCumulativeScopes("campaign:read"),
    },
    ({ notas_sessao, campaignId }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `Organize o pós-sessão da campanha${campaignId ? ` (${campaignId})` : ""} com base nestas anotações:\n` +
              `${notas_sessao}\n\n` +
              `1. Consulte list_campaign_chapters e get_campaign_context para manter consistência de nomes e capítulos.\n` +
              `2. Separe claramente: Resumo para jogadores (sem spoilers), Notas privadas do mestre, Decisões marcantes, Mudanças no mundo e Gancho da próxima sessão.\n` +
              `3. Se o escopo campaign:narrative:draft estiver autorizado, salve apenas como nota privada (create_note_private com kind: "recap", sempre gm-secret) e devolva o link para eu revisar e publicar manualmente.`,
          },
        },
      ],
    }),
  );

  return server;
}

const mcpHttpHandler = createMcpHandler(() => buildDvinteMcpServer(), {
  // Suporta 2026-07-28 e fallback 2025 stateless por requisição (sem sessões em memória).
  legacy: "stateless",
  responseMode: "auto",
  maxRequestBodySize: MCP_MAX_REQUEST_BODY_BYTES,
});

function jsonRpcErrorResponse(
  status: number,
  message: string,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex");
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message },
      id: null,
    }),
    { status, headers },
  );
}

function challengeFromError(
  error: unknown,
  resource: string,
  request: Request,
  challengeScopes?: readonly string[],
): Response {
  const challenge = createResourceServerChallenge(error, resource, {
    ...(challengeScopes && challengeScopes.length > 0
      ? { challengeScopes: [...challengeScopes] }
      : {}),
    request,
  });
  if (!challenge) {
    return jsonRpcErrorResponse(401, "Autenticação OAuth 2.1 obrigatória.");
  }
  const headers = new Headers(challenge.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex");
  if (headers.has("www-authenticate")) {
    headers.set("Access-Control-Expose-Headers", "WWW-Authenticate");
  }
  return jsonRpcErrorResponse(challenge.statusCode, challenge.message, headers);
}

function buildAuthInfoFromClaims(
  claims: JWTPayload,
  principal: VerifiedMcpPrincipal,
  token: string,
): AuthInfo {
  const resourceMetadataUrl = (() => {
    const u = new URL(principal.resource);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.origin}/.well-known/oauth-protected-resource${path}`;
  })();

  return {
    token,
    clientId: principal.clientId,
    scopes: Array.from(principal.tokenScopes),
    expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
    resource: new URL(principal.resource),
    resourceMetadataUrl,
    extra: {
      principal,
    },
  };
}

/**
 * Handler HTTP principal de POST /api/mcp:
 * 1. Verifica feature flag MCP_ENABLED (503 se desligado)
 * 2. Valida Origin contra allowlist (rejeita origem ilegítima ou "null" com 403; permite ausência de Origin)
 * 3. Verifica Bearer OAuth 2.1 contra JWKS local do Better Auth ANTES de rejeitar Content-Type/tamanho,
 *    para que sondas anônimas de descoberta recebam sempre 401 + WWW-Authenticate RFC 9728 (sem estreitar escopo)
 * 4. Valida Content-Type application/json e limite de tamanho (128 KB)
 * 5. Nunca aceita cookies de sessão web nem ID tokens
 * 6. Despacha para createMcpHandler stateless (com 403 insufficient_scope cumulativo + Expose-Headers)
 */
export async function handleMcpPostRequest(request: Request): Promise<Response> {
  if (!isMcpEnabled()) {
    return jsonRpcErrorResponse(
      503,
      "Copiloto MCP do DVinte está desabilitado neste ambiente.",
    );
  }

  const originRejected = originValidationResponse(
    request,
    getMcpAllowedOriginHostnames(),
  );
  if (originRejected) {
    originRejected.headers.set("Cache-Control", "no-store");
    originRejected.headers.set("X-Robots-Tag", "noindex");
    return originRejected;
  }

  const resource = getMcpResourceUrl();
  const issuer = getMcpIssuerUrl();
  const authContext = await auth.$context;
  const localJwks = getLocalJwksSource(
    authContext as unknown as Parameters<typeof getLocalJwksSource>[0],
    request,
  );
  const jwtPlugin = authContext.getPlugin("jwt");
  const jwksUrl =
    (jwtPlugin?.options as { jwks?: { remoteUrl?: string } } | undefined)?.jwks
      ?.remoteUrl ?? `${issuer}/jwks`;

  let claims: JWTPayload;
  try {
    claims = await verifyAccessTokenRequest(requestToResourceInput(request), {
      ...localJwks,
      jwksUrl,
      verifyOptions: {
        issuer,
        audience: resource,
        requiredClaims: ["azp", "sub", "exp"],
      },
      dpop: {
        replayStore: createDpopReplayStore(authContext),
      },
    });
  } catch (error) {
    return challengeFromError(error, resource, request);
  }

  let principal: VerifiedMcpPrincipal;
  try {
    principal = extractPrincipalFromJwtClaims(
      claims,
      request.headers.get("origin"),
    );
  } catch (error) {
    return challengeFromError(error, resource, request);
  }

  if (!isJsonContentType(request.headers.get("content-type"))) {
    return jsonRpcErrorResponse(
      415,
      "Content-Type deve ser application/json.",
    );
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MCP_MAX_REQUEST_BODY_BYTES) {
    return jsonRpcErrorResponse(
      413,
      "Corpo da requisição MCP excede o limite de 128 KB.",
    );
  }

  const rawAuthHeader = request.headers.get("authorization") ?? "";
  const rawToken = rawAuthHeader.replace(/^(Bearer|DPoP)\s+/i, "").trim();
  const authInfo = buildAuthInfoFromClaims(claims, principal, rawToken);

  try {
    const response = await mcpHttpHandler.fetch(request, { authInfo });
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    headers.set("X-Robots-Tag", "noindex");
    if (headers.has("www-authenticate")) {
      headers.set("Access-Control-Expose-Headers", "WWW-Authenticate");
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    if (isInsufficientScopeError(error)) {
      return challengeFromError(error, resource, request);
    }
    return jsonRpcErrorResponse(
      500,
      "Falha ao processar solicitação MCP.",
    );
  }
}

export function handleMcpMethodNotAllowed(): Response {
  if (!isMcpEnabled()) {
    return jsonRpcErrorResponse(
      503,
      "Copiloto MCP do DVinte está desabilitado neste ambiente.",
    );
  }
  return jsonRpcErrorResponse(
    405,
    "Método HTTP não suportado neste endpoint MCP stateless. Use POST.",
    { Allow: "POST" },
  );
}
