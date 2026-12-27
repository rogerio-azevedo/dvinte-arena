# Copiloto MCP para Personagem Ausente — Pontos de Integração Serial

**Fatia:** Implementação C (primeira rodada isolada) — escopo `session:combat:delegate:absent-player`.  
**Base:** `936b3629` · **Branch:** `feat/mcp-pc-ausente-2712`

## 1. Módulos entregues nesta rodada (100% isolados)

Nenhum arquivo compartilhado da Mesa, nenhum arquivo do registro central de ferramentas, nenhuma migração Drizzle e nenhum arquivo da delegação de NPCs (`session:combat:delegate`) foi alterado nesta etapa.

- `lib/game/gm-copilot/absent-player-delegation.ts`
  - Escopo independente `ABSENT_PLAYER_DELEGATE_SCOPE = "session:combat:delegate:absent-player"` e `ABSENT_PLAYER_DELEGATE_SCOPE_DESCRIPTOR`.
  - Schemas `.strict()`: `createAbsentPcCopilotLeaseSchema` (escopo `single_turn`), `absentPlayerCombatActionSchema` (bloqueia campos fabricados, `swap-weapon`, `resolve-roll`, `hellfire-shield-react` e ações fora de combate).
  - Contratos puros de autorização fail-closed: `resolveAbsentPlayerCopilotControl`, `authorizeAbsentPcRollResolution`, `buildAbsentPcPerceptionProjection` (`combatant_perception` obrigatório), `computeAbsentPcLegalActions`, `selectAndValidateAbsentPcAction`, `evaluatePostRollAbsentPcLeaseCompletion`.
- `lib/server/gm-copilot/absent-player-delegation.ts`
  - Kill-switch fail-closed do servidor: `isMcpAbsentPlayerCopilotEnabled` / `isMcpAbsentPlayerCopilotAllowedForUser` (`MCP_ENABLED` + `MCP_LIVE_SESSION_ENABLED` + `GM_PC_TEMPORARY_CONTROL_ENABLED` + `MCP_ABSENT_PLAYER_COPILOT_ENABLED`).
  - Concessão específica pelo Mestre vinculada a cliente OAuth e grant ativo: `createAbsentPcCopilotLeaseAsGm` (grava `controller = "copilot"`, `authorizedClientId`, `authorizedGrantId`, `scopeKind = "single_turn"` em `gm_pc_control_lease`, sem alterar `gm_hero.owner_id`).
  - Serviços transacionais MCP: `getAbsentPcTurnContextForMcp`, `executeAbsentPcCombatActionForMcp`, `resolveAbsentPcPendingRollForMcp` (revalida grant/consentimento/escopo independente, rate limit, idempotência atômica, lock ordenado `gm_session -> gm_encounter_run -> gm_pc_control_lease`, presença real `absent`, consentimento prévio do dono, percepção e encerramento automático ao fim do turno).
- `lib/server/gm-copilot/absent-player-tools.ts`
  - Schemas e handlers MCP prontos para plug-in: `runGetAbsentPcTurnContext`, `runExecuteAbsentPcCombatAction`, `runResolveAbsentPcPendingRoll` e metadados declarativos `ABSENT_PLAYER_MCP_TOOL_DEFINITIONS`.
- Testes de contrato e Postgres descartável:
  - `lib/game/gm-copilot/absent-player-delegation.test.ts`
  - `lib/server/gm-copilot/absent-player-mcp-e2e.test.ts`

## 2. Invariantes que devem permanecer intactas na integração serial

1. **Separação absoluta entre NPC e PC:** `session:combat:delegate` (`lib/game/gm-copilot/delegation.ts`, `lib/server/gm-copilot/session-delegation.ts`, `lib/server/gm-copilot/session-delegate-tools.ts`) **nunca** ganha acesso a combatentes com `ownerId` (`PLAYER_HERO_DELEGATION_FORBIDDEN`).
2. **Escopo independente com novo consentimento:** `session:combat:delegate:absent-player` jamais é herdado de `session:combat:delegate`, `session:propose` ou `campaign:draft`; clientes existentes precisam de consentimento explícito em `/mesa/conexoes-ia/consentir`.
3. **Consentimento cumulativo e teto do dono:** requer `MCP_ABSENT_PLAYER_COPILOT_ENABLED=true`, política da campanha (`allowTemporaryControl && allowExternalCopilot`), opt-in prévio do dono (`gm_member.absence_preference.allowExternalCopilot === true`) e concessão do Mestre vinculada ao `clientId` e `grantId`. O Mestre nunca amplia recursos além do consentimento do dono.
4. **Presença confirmada e retorno imediato:** `online` e `indeterminate` bloqueiam; retorno do dono revoga automaticamente a lease (`owner_returned`), incrementa `gm_session.revision` e preserva ações já liquidadas sem rollback.
5. **Percepção estrita do personagem:** `get_absent_pc_turn_context` e `execute_absent_pc_combat_action` usam exclusivamente `combatant_perception` (sem visão do Mestre, sem portas secretas, sem PV exato de inimigos, sem segredos de cena/campanha).
6. **Propriedade intacta:** `gm_hero.owner_id` e fichas permanentes nunca são modificados.

## 3. Pontos exatos de integração pendentes (próxima rodada serial)

### 3.1 Registro central MCP, escopos e OAuth 2.1

| Arquivo | Símbolo / Trecho | Ação necessária na integração serial |
|---|---|---|
| `lib/game/gm-copilot/scopes.ts` | `GM_CAMPAIGN_TABLE_SCOPES` (L14) e `GM_COPILOT_SCOPE_DESCRIPTORS` (L202) | Adicionar `ABSENT_PLAYER_DELEGATE_SCOPE` (`"session:combat:delegate:absent-player"`) e `ABSENT_PLAYER_DELEGATE_SCOPE_DESCRIPTOR` mantendo `session:combat:delegate` inalterado. |
| `lib/server/gm-copilot/config.ts` | Após `isMcpDelegatedCombatAllowedForUser` (L48–64) | Reexportar ou incorporar `isMcpAbsentPlayerCopilotEnabled` / `isMcpAbsentPlayerCopilotAllowedForUser` (`MCP_ABSENT_PLAYER_COPILOT_ENABLED`, default fail-closed). |
| `lib/server/gm-copilot/mcp-handler.ts` | Instruções do servidor (L295) e bloco após `resolve_pending_roll` (L1617–1685) | Registrar as 3 tools de `ABSENT_PLAYER_MCP_TOOL_DEFINITIONS` (`get_absent_pc_turn_context`, `execute_absent_pc_combat_action`, `resolve_absent_pc_pending_roll`) com `scopeChallenge: requireCumulativeScopes("session:read", "session:combat:delegate:absent-player")` delegando para `runGetAbsentPcTurnContext`, `runExecuteAbsentPcCombatAction` e `runResolveAbsentPcPendingRoll`. |
| `lib/server/gm-copilot/oauth-authorize.ts` | `GM_COPILOT_OAUTH_SCOPES` / `syncCimdClientScopesIfNeeded` | Herdará automaticamente o novo escopo ao adicioná-lo em `scopes.ts`; validar que o novo escopo exige `prompt=consent` explícito (desmarcado por padrão na UI). |
| `app/api/mesa/conexoes-ia/consent-context/route.ts` e `consent/route.ts` | Seleção de escopos de campanha | Herdará automaticamente via `GM_COPILOT_SCOPES`; confirmar que o novo escopo aparece desmarcado por padrão em `components/gm-campaign/CopilotConsentClient.tsx` e exige seleção explícita de campanha. |

### 3.2 Controle temporário, concessão pelo Mestre e aprovação na Mesa

| Arquivo | Símbolo / Trecho | Ação necessária na integração serial |
|---|---|---|
| `lib/game/gm-campaign/pc-control.ts` | `createPcControlLeaseSchema` (L187) e `resolveActorControl` (L977–983) | Estender a criação via API web para aceitar `controller: "copilot"` com `authorizedClientId` e `scopeKind: "single_turn"` (ou rotear para `createAbsentPcCopilotLeaseAsGm`). Manter `resolveActorControl` rejeitando `controller === "copilot"` no fluxo manual/IA local do Mestre (para que uma lease de Copiloto não seja executada indevidamente como manual/IA local na UI). |
| `lib/server/gm-campaign/pc-control-store.ts` | `createPcControlLeaseAsGm` (L702, L998) | Quando `controller === "copilot"`, delegar para `createAbsentPcCopilotLeaseAsGm` (ou unificar validação de `MCP_ABSENT_PLAYER_COPILOT_ENABLED`, `oauth_consent`, `gm_copilot_grant` e `authorizedClientId`/`authorizedGrantId`). `reclaimOwnerLeasesOnPresenceTx`, `revokeOrReclaimPcControlLease`, `updateMyCampaignAbsencePreference`, `revokeIncompatibleLeasesOnCampaignPolicyChangeTx` e `closeActivePcLeasesTx` já operam sobre `controller === "copilot"`. |
| `app/api/mesa/[campaignId]/sessoes/[sessionId]/pc-control/route.ts` | `POST` e `GET` | Passar `gmEmail` da identidade autenticada quando `controller === "copilot"` e retornar na listagem apenas os clientes OAuth ativos do Mestre nesta campanha que possuem `session:combat:delegate:absent-player`. |
| `components/gm-campaign/CampaignHubClient.tsx` | Política de ausência da campanha (L1132) e preferência do jogador | Expor toggle explícito (default `false`) de `allowExternalCopilot` na política da campanha (somente quando `MCP_ABSENT_PLAYER_COPILOT_ENABLED=true`) e no card de preferência de ausência do jogador. |
| `components/gm-campaign/PcTemporaryControlModal.tsx` | Opções de controlador | Exibir opção "Copiloto MCP (1 turno)" somente quando `campaignPolicy.allowExternalCopilot && ownerPreference.allowExternalCopilot` e houver cliente OAuth autorizado com `session:combat:delegate:absent-player`, exigindo escolha explícita do cliente. |
| `components/gm-campaign/SessionTableClient.tsx` | Banner de lease ativa e botões de revogação/fallback | Exibir badge/banner claro quando `lease.controller === "copilot"` com botão de 1 clique **"Revogar / Assumir Manual"** para o Mestre e **"Retomar controle agora"** para o dono (sem depender de resposta do Copiloto se ele ficar indisponível). |

### 3.3 Projeção da Mesa, SSE e rolagens interativas

| Arquivo | Símbolo / Trecho | Ação necessária na integração serial |
|---|---|---|
| `lib/game/gm-campaign/projection.ts` | `computeLegalActionsForViewer` (L610–690) e `projectSessionSnapshot` (L1713–1845) | Confirmar que `publicActiveLeases` expõe `controller: "copilot"` sem expor `authorizedClientId`/`authorizedGrantId` nem notas privadas aos jogadores (`PlayerSessionSnapshot`), e que `legalActions` do Mestre continua vazio enquanto a lease estiver em modo `"copilot"` (até revogação ou retorno). |
| `lib/server/gm-campaign/store.ts` | `resolve-roll` / `resolve-rolls-batch` (L3878–3895) | Garantir tratamento consistente quando o dono tenta rolar com lease `"copilot"` ativa (auto-revogação no retorno ou exigência de retomada antes de rolar, igual a `gm_manual`/`game_ai`) e confirmar que `finish_encounter`, `pause_session` e `close_session` seguem chamando `closeActivePcLeasesTx`. |
| `lib/rules/interactive-rolls/projection.ts` | `authorizeRollResolution` (L284–414) | Manter `requesterRole: "mcp-copilot"` categoricamente bloqueado para PCs; opcionalmente unificar o novo papel `"mcp-absent-pc-lease"` (ou manter `authorizeAbsentPcRollResolution` como contrato exclusivo do módulo de PC ausente). |
| `docs/ops/controle-temporario-pc-ausente.md` | Feature flag e rollback | Documentar `MCP_ABSENT_PLAYER_COPILOT_ENABLED=false` (kill-switch fail-closed independente) e procedimento de rollback. |

## 4. Validação planejada na integração seguinte (OAuth + navegador)

1. Subir PostgreSQL descartável e app local com dados sintéticos (Mestre, dono ausente, colega online).
2. Executar fluxo OAuth 2.1 completo (discovery RFC 9728/8414, PKCE S256, `/mesa/conexoes-ia/consentir` com step-up explícito de `session:combat:delegate:absent-player`) e validar token rejeitado quando o escopo não foi consentido.
3. No navegador (Mestre + dono + colega), confirmar opt-in prévio do dono, ausência confirmada, concessão de 1 turno ao cliente autorizado, execução de 1 turno real pelo Copiloto via `/api/mcp`, atualização em tempo real via SSE sem vazamento de segredos ou notas privadas, encerramento automático ao fim do turno e retomada imediata no retorno do dono.
4. Reexecutar regressão completa de delegação de NPCs (`session-delegate-mcp-e2e.test.ts`), controle temporário (`pc-control-db.test.ts`) e rolagens interativas (`interactive-rolls-db.test.ts`).
