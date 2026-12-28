# Operação, Migrations, Feature Flag e Rollback — Controle Temporário de PC Ausente

**Escopo implementado:** Fatias A (presença real por sessão + ensaio isolado 3D), B (lease manual do Mestre + política/opt-in + retorno automático), C (IA local conservadora com filtro de recursos e AoO) e E (suíte Postgres, hardening e guia operacional).  
**Extensão futura (P1):** Fatia D (`session:combat:delegate:absent-player` via Copiloto MCP) permanece bloqueada/separada até homologação da política; o contrato atual de delegação MCP (`session:combat:delegate`) preserva 100% da invariante `PLAYER_HERO_DELEGATION_FORBIDDEN` (`!ownerId`).

## 1. Migrations aditivas (sobre o schema `0025_arena_campaign_sandbox` da `origin/main`)

Ambas as migrations foram geradas diretamente sobre o snapshot `0025_arena_campaign_sandbox` (`id: de02a299-a83f-4548-b711-4ab10fa87f12`, `when: 1798147632845`) da `origin/main` (`36aa93b`), preservando timestamps estritamente monotônicos em `drizzle/meta/_journal.json` (`0025 < 0026 < 0027`) e encadeamento íntegro de `prevId`.

Ambas são **estritamente aditivas**, não alteram `gm_hero.owner_id`, não removem guards existentes (nem tabelas/constraints da `0025` do Arena Sandbox) e podem ser aplicadas com o código anterior ainda em execução:

| Migration | `when` (journal) | Conteúdo | Compatibilidade expand-and-contract |
| --- | --- | --- | --- |
| `drizzle/0026_gm_session_presence.sql` | `1798151017012` | Cria tabela `gm_session_presence` com PK `(session_id, user_id, client_tab_id)` e índices de consulta e limpeza por expiração (`last_heartbeat_at`). | 100% compatível com código anterior (`origin/main`); leituras diretas de presença toleram `42P01` falhando fechado para `indeterminate`. |
| `drizzle/0027_gm_pc_control_lease.sql` | `1798151035137` | Adiciona coluna anulável `gm_member.absence_preference (jsonb)` e cria tabela `gm_pc_control_lease` com índice único parcial `gm_pc_control_lease_active_unique (encounter_run_id, combatant_id) WHERE status = 'active'`. | 100% compatível com código anterior (`origin/main`); **aplicar antes do deploy do código novo** (expand-first), pois `gm_member.absence_preference` entra no schema Drizzle. `absence_preference = NULL` é interpretado fail-closed (nenhum modo/recurso autorizado). |

### Dry-run e aplicação aprovada (sem tocar produção/Neon)

1. Nunca aplicar migrations em produção/Neon sem autorização explícita.
2. Em Postgres descartável local, validar o upgrade real a partir do schema `0025`:
   - Aplicar `0000`–`0025` primeiro (estado real de produção/Arena Sandbox);
   - Executar `DATABASE_URL="postgresql://..." npm run db:migrate` para aplicar `0026` e `0027` de forma incremental.
3. Validar suíte de aceitação e regressão Postgres (Controle Temporário + Ensaio + MCP Fatia 3C + Artefatos + Arena Sandbox `0025`):
   ```bash
   PC_CONTROL_QA_DATABASE_URL="postgresql://..." \
   DRY_RUN_QA_DATABASE_URL="postgresql://..." \
   MCP_QA_DATABASE_URL="postgresql://..." \
   ARTIFACTS_QA_DATABASE_URL="postgresql://..." \
   SANDBOX_QA_DATABASE_URL="postgresql://..." \
   npx vitest run \
     lib/server/gm-campaign/pc-control-db.test.ts \
     lib/server/gm-campaign/dry-run-db.test.ts \
     lib/server/gm-copilot/session-delegate-mcp-e2e.test.ts \
     lib/server/gm-campaign/artifacts-db.test.ts \
     lib/server/arena-sandbox/sandbox-db.test.ts
   ```

## 2. Feature Flag (Fail-Closed)

Variável de ambiente de servidor:

```bash
GM_PC_TEMPORARY_CONTROL_ENABLED=false # padrão implícito (fail-closed em todos os ambientes)
```

- **Quando `false`/ausente:**
  - `POST /api/mesa/[campaignId]/sessoes/[sessionId]/pc-control` retorna `503`.
  - O resolver central (`resolveActorControl` / `assertCombatActionAuthorized`) bloqueia qualquer tentativa do Mestre ou IA local sobre PCs com `ownerId`, mesmo se existir uma linha ativa em `gm_pc_control_lease` criada antes de um rollback.
  - O dono do PC continua jogando normalmente e mantém acesso a `POST /pc-control/[leaseId]` (`reclaim`) para devolver/encerrar qualquer registro pendente.
  - A presença real (`gm_session_presence`) e o Ensaio isolado 3D (`SIMULAÇÃO`) continuam operando normalmente de forma segura e read-only.
- **Para ativar em homologação controlada:**
  1. Confirmar migrations `0025` (Arena Sandbox), `0026` (`gm_session_presence`) e `0027` (`gm_pc_control_lease` + `gm_member.absence_preference`) aplicadas.
  2. Definir `GM_PC_TEMPORARY_CONTROL_ENABLED=true`.
  3. Em cada campanha que desejar o recurso, o Mestre ativa a política em **Sessões & Grupo → Controle Temporário em Caso de Ausência** e cada jogador escolhe individualmente seu opt-in (Manual, IA local e recursos).

## 3. Procedimento de Rollback Fail-Closed

1. **Rollback imediato por kill-switch (sem downtime e sem migration destrutiva):**
   - Definir `GM_PC_TEMPORARY_CONTROL_ENABLED=false` (ou remover a variável) e recarregar o deploy.
   - **Efeito fail-closed imediato:**
     - `POST /api/mesa/[campaignId]/sessoes/[sessionId]/pc-control` passa a responder `503`.
     - O resolver central (`resolveActorControl` / `assertCombatActionAuthorized`) nega qualquer ação do Mestre ou IA local sobre PCs com `ownerId` (`combat_action`, `ai_step_action`, `ai_play_unit_turn` e AoO), mesmo que ainda existam linhas `status = 'active'` em `gm_pc_control_lease`.
     - O dono do PC continua jogando normalmente e pode acionar `POST /pc-control/[leaseId]` (`reclaim`) para encerrar qualquer lease residual.
2. **Rollback de aplicação mantendo o schema `0026`/`0027` (seguro para código anterior):**
   - **Ordem obrigatória de publicação (expand-first):** aplicar `0026` e `0027` no banco **antes** de subir o código novo, mantendo `GM_PC_TEMPORARY_CONTROL_ENABLED=false` no primeiro deploy.
   - O código anterior na `origin/main` (`36aa93b`) ignora `gm_session_presence`, `gm_pc_control_lease` e `gm_member.absence_preference` sem quebrar nenhuma query ou constraint, permitindo reverter o deploy da aplicação imediatamente sem reverter o banco.
   - Leituras diretas isoladas de `gm_session_presence`/`gm_pc_control_lease` também tratam `42P01` falhando fechado (`indeterminate` / `[]`), mas o deploy em produção nunca deve subir o código novo antes das migrations `0026` e `0027`.
3. **Higienização opcional de leases ativas após desligar a flag:**
   ```sql
   UPDATE gm_pc_control_lease
      SET status = 'revoked',
          revocation_reason = 'ops_rollback',
          revoked_at = now(),
          updated_at = now()
    WHERE status = 'active';
   ```
4. **Invariantes preservadas no rollback:**
   - `gm_hero.owner_id`, inventário, XP e fichas nunca são modificados.
   - Schema e constraints do Arena Campaign Sandbox (`0025`) e do Copiloto MCP Fatia 3C (`0024`, `PLAYER_HERO_DELEGATION_FORBIDDEN`) permanecem 100% intactos.
   - Nenhuma sessão real é convertida em ensaio e nenhum snapshot de ensaio é promovido a campanha.
   - Nenhuma tabela ou coluna aditiva precisa ser removida (`DROP TABLE`/`DROP COLUMN`) em rollback de emergência.

## 4. Limites e Garantias de Auditoria

- **Presença real:** apenas o próprio usuário autenticado emite heartbeat via `POST /api/mesa/[campaignId]/sessoes/[sessionId]/presence` (`.strict()`, sem `userId` no payload). Múltiplas abas são agregadas; `online` e `indeterminate` nunca autorizam takeover.
- **Retorno imediato:** o heartbeat `"active"` do dono (ou sua próxima ação) revoga automaticamente qualquer lease ativa com `owner_returned`, incrementa `gm_session.revision` (fazendo comandos obsoletos do GM/IA falharem com `409 Conflict`), registra evento público e notifica o dono sem desfazer ações já resolvidas.
- **Conservação de recursos:** por padrão, poções/consumíveis, slots de magia, usos diários (`rage`, `smite`, `lay-on-hands`), amarras consumíveis (`grapple-hog-tie`), troca/descarte de armas (`swap-weapon`) e poderes de artefato ficam bloqueados, exigindo autorização cumulativa do dono e da lease.
- **Endpoints preservados:** `set_unit_control` continua rejeitando PCs; `gm_intervene` (`skip_turn` e `decline_pending_aoo`) segue explícito e auditado.

## 5. Coordenação de Integração (`origin/main` e `feat/campanha-narrada-paridade`)

- **Base `origin/main` (`36aa93b`):**
  - `drizzle/0025_arena_campaign_sandbox.sql`, `drizzle/meta/0025_snapshot.json` e `components/ArenaClient.tsx` foram preservados **100% intactos** (esta branch não modifica `ArenaClient.tsx`).
  - `components/gm-campaign/SessionTableClient.tsx` preserva integralmente `STANCE_LABELS.seated` (Valdória Cap. 5).
  - `lib/server/gm-copilot/` permanece **100% intocado** (Fatia D de MCP para PC ausente mantida separada; Fatia 3C `!ownerId` preservada).
- **Coordenação com a branch concorrente `feat/campanha-narrada-paridade` (não fundida à `origin/main` ainda):**
  - A worktree/branch `feat/campanha-narrada-paridade` não foi modificada nem incorporada prematuramente nesta entrega.
  - `components/ArenaClient.tsx`: **zero conflito** (não editado por esta branch).
  - `lib/game/gm-campaign/types.ts` e `lib/game/gm-campaign/schemas.ts`: conflito aditivo trivial de 1 linha adjacente em `GmCampaignSettings` / `gmCampaignSettingsSchema` — manter ambos os campos (`absenceControlPolicy` + `aooTimerSeconds`).
  - `lib/game/gm-campaign/engine.ts`, `projection.ts`, `lib/server/gm-campaign/store.ts`, `components/gm-campaign/CampaignHubClient.tsx` e `EncounterDryRunModal.tsx`: merge limpo validado via `git merge-tree`; ao integrar ambas as branches, garantir em `store.ts` que `gm_intervene` (`decline_pending_aoo`) também chame `syncRunAooClock(syncRunVisionMemory(run), camp.settings, now)` para limpar o timer opcional de AoO.
  - `components/gm-campaign/SessionTableClient.tsx`: quando `feat/campanha-narrada-paridade` integrar `ActionBar`/`useTacticalControls`/`useCombatPresentation`/`AooPrompt`/`TurnBanner`, preservar os blocos desta branch (heartbeat de presença + evento SSE `presence`, badges de presença na lista/iniciativa, banner de lease ativa, botão **Assumir controle temporário** / **Retomar controle agora**, botão `decline_pending_aoo` e `<PcTemporaryControlModal />`), deixando o `ActionBar` da paridade substituir a lista legada `allNonMoveActions` (que permanece endurecida aqui apenas para a `origin/main` atual).

## 6. Proposta de UX — jogador entrega controle voluntariamente à IA (26/12, a validar)

Pedido: botão na própria Mesa, por exemplo “IA assume meu personagem”, para sair brevemente sem esperar a ausência inferida pelo heartbeat de 75 s ou depender de ação manual do Mestre. O dono autenticado solicita uma lease temporária do próprio herói, visível ao Mestre, com escopo/prazo/recursos claros e opção de retomada imediata.

- Não equivale à desconexão. Distinguir presença online de intenção voluntária; a lease não pode ser automaticamente revogada pelo heartbeat de uma aba que permanece aberta. Definir término explícito, timeout, pausa, retorno e regra de múltiplas abas. Reusar o motor/leases/opt-in/ACL existentes, sem conferir controle de outro personagem ou autorização MCP implícita.
- A política conservadora de recursos segue ativa; autorização consciente, idempotência e auditoria. Reassumir de modo atômico sem turno duplicado, gasto repetido, rollback de ação já resolvida ou conflito com GM/AoO; garantir que o Mestre possa intervir conforme política.
- Validar em Postgres descartável: opt-in, clique do dono, tentativa alheia negada, IA executando turno real, retorno sem duplo comando/revisão, SSE/reload/múltiplas abas, pausas, expiração, revogação e mobile. Esta extensão é proposta de UX não implementada; não altera o contrato atual ou permissões do Copiloto.

## 7. Implementação A — Participação na Sessão, Ausência Total e Ordem de Integração (`feat/mesa-ausencia-total-2712`)

**Escopo implementado nesta branch (sobre base `936b3629`):**
- Separação entre decisão explícita de participação na sessão (`gm_session_participation`), presença instantânea (`gm_session_presence`) e concessão de controle por encontro (`gm_pc_control_lease`).
- Abertura de sessão e gestão entre encontros/durante combate com os modos `available`, `absent_excluded` (**Seguir sem o personagem**, padrão para ausência total) e `absent_covered` (**Ausente com cobertura autorizada**, reutilizando `gm_manual` e `game_ai`).
- Formação efetiva alimentando cena, criação de encontros, descanso, testes coletivos e cálculo comparativo de dificuldade (`effectiveDifficulty` vs `fullRosterDifficulty`), exigindo confirmação explícita de exclusão (`confirmExcludedHeroIds`) antes da próxima luta.
- Exclusão adiada durante combate ativo (`deferred_after_run_id`): preserva iniciativa, alvos, efeitos e histórico da luta em curso; exclusão vale a partir do próximo encontro.
- Chegada tardia (`late_arrival_detected_at`): notifica o Mestre no snapshot/SSE, encerra cobertura ativa (`absent_covered -> available` + `owner_returned`), oferece reinclusão segura fora de combate / próxima transição segura e reforço explícito auditado em combate (`reinforce_combat`).
- Política de recompensas para ausentes (`settings.absenceRewardPolicy`) com distribuição auditada e imutável em `gm_settlement.distribution`, bloqueando liquidação não confirmada quando a campanha ainda não configurou regra (`409 ABSENCE_REWARD_POLICY_UNCONFIGURED`) e preservando registros já liquidados.

### Migração exclusiva, colisão de `0033` (Anyspell/Grimório) e ordem de integração (expand-first)

> **Atenção — Colisão de índice `0033` com a frente Anyspell/Grimório:** o arquivo original `drizzle/0033_gm_session_participation_absence.sql`, o snapshot `drizzle/meta/0033_snapshot.json` e a entrada `idx: 33` de `drizzle/meta/_journal.json` são mantidos **intactos nesta branch por enquanto**, aguardando a definição da coordenação sobre qual frente pousa primeiro na `main`.

**Proposta de numeração e ordem de integração:**
- **Caminho A (recomendado caso Anyspell/Grimório pouse primeiro na `main` como `0033`):**
  1. `0033` — Anyspell/Grimório pousa primeiro na `main`.
  2. `0034` — No rebase de `feat/mesa-ausencia-total-2712` sobre `main`, renumerar a migração de A para `drizzle/0034_gm_session_participation_absence.sql`, preservando integralmente o mesmo DDL estritamente aditivo (`gm_session_participation`, colunas `grant_origin`/`delegate_user_id`/`granted_by_user_id` em `gm_pc_control_lease` e `distribution` em `gm_settlement`), gerar `drizzle/meta/0034_snapshot.json` com `prevId` apontando para o `id` do `0033_snapshot.json` de Anyspell/Grimório e `when` estritamente monotônico (`0034.when > 0033.when`), e remover o antigo `0033_gm_session_participation_absence.sql`.
  3. `0035` — Branch B (`feat/mesa-delegacao-colega-2712`), se demandar tabela própria de convites voluntários, encadeada sobre `0034_snapshot.json`.
  4. Branch C (`feat/mcp-pc-ausente-2712`) sobre A+B (sem nova migração obrigatória, ou `0036` se demandar).
- **Caminho B (alternativo caso Branch A pouse primeiro na `main` como `0033`):**
  1. `0033` — `drizzle/0033_gm_session_participation_absence.sql` pousa sem renomeação.
  2. `0034` — Frente Anyspell/Grimório faz rebase encadeando sobre `0033_snapshot.json`.
  3. `0035` — Branch B encadeada sobre `0034_snapshot.json` (se precisar de DDL); Branch C sobre A+B.
- **Portão obrigatório pós-renumeração (antes de merge/deploy):** validar upgrade incremental `0000..0032 -> 0033 -> 0034` em PostgreSQL descartável + suíte E2E de Anyspell/Grimório e de Participação/Ausência Total; aplicar sempre **expand-first** antes do deploy do código.

| Ordem (base atual) | Artefato | Conteúdo | Compatibilidade |
| --- | --- | --- | --- |
| 1 | `drizzle/0033_gm_session_participation_absence.sql` (`when: 1798383648346`, `prevId: 436a3adc-58f8-4f6d-a2e8-9ece45e2b12b`; candidato a `0034_*` no Caminho A) | Cria `gm_session_participation`; adiciona colunas aditivas `grant_origin` (`DEFAULT 'punctual_absence' NOT NULL`), `delegate_user_id`, `granted_by_user_id` em `gm_pc_control_lease`; adiciona `distribution` (`jsonb`) anulável em `gm_settlement`. | 100% aditiva e compatível com `936b3629`. Aplicar **antes** do deploy do código de A (expand-first). Leituras toleram `42P01`/`42703` falhando fechado. |
| 2 | Branch A (`feat/mesa-ausencia-total-2712`) | Integra antes de B e C (detém os arquivos compartilhados da Mesa: `gm-campaigns.ts`, `gm-campaign-prep.ts`, `pc-control.ts`, `types.ts`, `schemas.ts`, `projection.ts`, `store.ts`, `prep-store.ts`, `SessionTableClient.tsx`, `CampaignHubClient.tsx`, `GmSessionControlPanel.tsx`, `SessionWrapUpModal.tsx`, `MapRefPicker.tsx`). | Preserva 100% de `/pc-control`, `/presence`, `set_unit_control`, `gm_intervene` e todos os arquivos de delegação MCP de NPCs (`lib/game/gm-copilot/`, `lib/server/gm-copilot/`). |
| 3 | Branch B (`feat/mesa-delegacao-colega-2712`) | Rebase sobre A após integração de A. Reusar `gm_pc_control_lease.grant_origin = 'voluntary_peer'`, `delegate_user_id` e `granted_by_user_id`, substituindo o guard `VOLUNTARY_PEER_NOT_INTEGRATED` em `resolveActorControl` (`lib/game/gm-campaign/pc-control.ts`) e montando o seletor de ator efetivo em `SessionTableClient.tsx` + projeção. Se B precisar de tabela própria de convites voluntários, gerar após o último índice da `main` (`0034_*` ou `0035_*`). | Zero conflito de diário quando serializado após A. |
| 4 | Branch C (`feat/mcp-pc-ausente-2712`) | Rebase sobre A+B. Reusar `gm_pc_control_lease.grant_origin = 'absent_copilot'` + `authorized_client_id`/`authorized_grant_id`, substituindo o guard `COPILOT_PC_NOT_ENABLED` em `resolveActorControl` e conectando o novo escopo `session:combat:delegate:absent-player` sem alterar a delegação de NPCs (`PLAYER_HERO_DELEGATION_FORBIDDEN`). | Mantém `lib/server/gm-copilot/` isolado até homologação da fatia C. |

### Rollback seguro
- Desligar `GM_PC_TEMPORARY_CONTROL_ENABLED=false` bloqueia imediatamente novas coberturas (`absent_covered` e `/pc-control`) e impede execução de ações por leases ativas (`resolveActorControl`), mantendo **Seguir sem o personagem**, chegada tardia, reinclusão segura e política de recompensas funcionais sem nenhuma alteração destrutiva de banco.

## 8. Integração Serial Mesa A + B + C (`qa/mesa-abc-2712` sobre `b743dd6f`)

### Ordem final de migrations monotônicas (`0033+`) e coordenação com Anyspell/Grimório

Com a decisão de integrar **Mesa A → B → C** antes da frente Anyspell/Grimório (`feat/mcp-grimoire-hold-guard-b2b-2612`), a cadeia oficial de migrations sobre `0032_mcp_character_grimoire` (`id: 436a3adc-58f8-4f6d-a2e8-9ece45e2b12b`, `when: 1798329343679`) fica:

| Índice | Arquivo | `when` (journal) | `prevId` -> `id` | Conteúdo |
| --- | --- | --- | --- | --- |
| `0033` | `drizzle/0033_gm_session_participation_absence.sql` | `1798383648346` | `436a3adc...` -> `84d2d7e1-7985-4721-ab54-df7b30fbd8d3` | Mesa A: `gm_session_participation`, colunas aditivas em `gm_pc_control_lease` (`granted_by_user_id`, `delegate_user_id`, `grant_origin`) e `gm_settlement.distribution`. |
| `0034` | `drizzle/0034_gm_peer_delegation.sql` | `1798397812436` | `84d2d7e1...` -> `49eb1410-e19e-4916-80f0-20b2b3c9f960` | Mesa B: 3 tabelas 100% aditivas (`gm_peer_delegation_invite`, `gm_peer_delegation_lease` com índice único parcial ativo por `(session_id, gm_hero_id)`, e `gm_peer_delegation_idempotency`). |
| *(sem DDL)* | Mesa C (`session:combat:delegate:absent-player`) | — | — | Reutiliza `gm_pc_control_lease` (`controller = 'copilot'`, `grant_origin = 'absent_copilot'`, `authorized_client_id`, `authorized_grant_id`), `gm_member.absence_preference`, `gm_copilot_grant` e `oauth_consent`. |
| **Futura (`0035`–`0039`)** | **Anyspell / Grimório (`006a459f`)** | `> 1798397812436` | `49eb1410...` -> (novos snapshots) | Ao fazer rebase sobre a `main` após A+B+C, renumerar `0033_mcp_grimoire_anyspell_mesa`..`0037_gm_wizard_inscription` para **`0035`..`0039`** encadeando `prevId` a partir de `0034_snapshot.json` (`49eb1410-e19e-4916-80f0-20b2b3c9f960`) com `when` estritamente monotônicos. |

### Feature Flags independentes (todas Fail-Closed por padrão)
- `GM_PC_TEMPORARY_CONTROL_ENABLED=false` — controla cobertura por ausência (A e base de C).
- `GM_PEER_DELEGATION_ENABLED=false` — controla delegação voluntária entre colegas (B). Desligar bloqueia novas ofertas/aceites e execução delegada via `/peer-delegation` e `/commands`, mantendo retomada pelo dono (`reclaim`), devolução (`return`) e revogação pelo Mestre (`revoke`).
- `MCP_ABSENT_PLAYER_COPILOT_ENABLED=false` — kill-switch independente para Copiloto MCP em PC ausente (C), exigindo cumulativamente `MCP_ENABLED=true`, `MCP_LIVE_SESSION_ENABLED=true`, `GM_PC_TEMPORARY_CONTROL_ENABLED=true`, política da campanha (`allowExternalCopilot`), opt-in prévio do dono (`allowExternalCopilot`), ausência confirmada e cliente OAuth com consentimento explícito em `session:combat:delegate:absent-player`. Desligar interrompe imediatamente as 3 tools MCP de PC ausente sem afetar `session:combat:delegate` (NPCs).


### Homologação integrada — 27/12/2026, base main `5742a846`
- Banco PostgreSQL local descartável: upgrade via journal 0000–0032 (33 entradas) → 0033/0034 (35 entradas) e instalação fresh 0000–0034 (35 entradas); `drizzle-kit check` aprovado. Não aplicar em produção sem aprovação específica das migrations. Anyspell/Grimório 0033–0037 continua separado; após Mesa, precisa renumerar 0035–0039 e validar cadeia.
- Suíte geral 3.327 testes aprovados, 124 skips ambientais. PostgreSQL 25/25 nos suites Mesa ABC, participação, PC-control, MCP, grimório, P6/P7.
- Chrome real quatro contextos 1280/390 via `scripts/mesa-abc-browser-e2e.mjs`, com presença, SSE, abertura e iniciativa, excluído fora do encontro, convite autenticado, clique no aceite mobile no painel Mesa, observador sem convite/lease, retomada pelo dono em desktop, reload sem lease e sem overflow. Ações delegadas, retorno tardio, distribuição de recompensas e escopo MCP foram exercitados em PG, não no browser por clique.
- Toggle voluntário simples de IA pelo próprio jogador para pausa curta não integra o escopo A/B/C: fica como backlog separado. Piloto humano em produção ainda não realizado.
