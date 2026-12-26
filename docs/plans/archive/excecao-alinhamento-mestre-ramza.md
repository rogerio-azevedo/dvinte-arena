# Plano P0 — Exceção Individual de Tendência pelo Mestre (Classes de Prestígio na Campanha)

**Arquivado em 26/12/2026 — Implementação e testes do mecanismo individual auditável publicados em 3f6abd7; ajuste específico de treino em 0cecbfb (ambos ancestrais da main d39604d). Não equivale a relaxar requisitos globais nem atesta estado atual de dados reais de Ramza.** O restante é histórico da execução.

## Contexto e Motivação
- A classe de prestígio **Contemplativo** (*Complete Divine*, pp. 30–32) foi publicada em produção (`6dbce8a`, confirmada `Ready` em `https://www.dvinte.app.br`).
- Na composição real do jogador Diego (**Ramza Beoulve**, nível 13: `Clérigo 3 / Inquisidor da Igreja 3 / Servo Radiante 6 / Contemplativo 1`, tendência **NB**), `validateRosterBuildForBinding` bloqueia **exclusivamente** o requisito de tendência do **Inquisidor da Igreja** (`LB` ou `LN`).
- O Rogério aprovou expressamente oferecer ao **Mestre da campanha** uma opção explícita, auditável e revogável para conceder uma **exceção individual de tendência de classe de prestígio**, sem relaxar nenhuma regra global nem alterar fichas globais.

## Princípios de Segurança e Governança
1. **Zero relaxamento global:** `validateBuild(build)`, `alignmentRestrictionForBuild(build, alignment)`, `checkPrestigeRequirements(build, prestigeId)`, `/api/characters/*`, `CharacterWizard` e Arena / Arena Sandbox continuam 100% estritos por padrão.
2. **Escopo mínimo estrito:** cada exceção é vinculada simultaneamente a:
   - `campaignId` (apenas esta campanha — nunca gera direito em outra campanha);
   - `targetUserId` (apenas este jogador membro ativo da campanha);
   - `rosterId` / `heroId` (esta ficha específica — nunca herdada por outro herói ou ficha arquivada como Helena);
   - `prestigeClassId` (apenas esta classe de prestígio com requisito de tendência — nunca classes base, divindade ou domínios);
   - `allowedAlignment` (tendência concreta exata, ex.: `NB`, jamais curinga);
   - `rosterRevision` + `fullSheetHash` (no vínculo pré-cadastro: qualquer edição de revisão/ficha invalida a aprovação e exige nova concessão);
   - `sheetHash` (hash canônico do núcleo relevante de tendência/identidade na ficha viva da campanha: alteração relevante de tendência, divindade, raça, atributos base, método de geração ou nova classe com restrição de tendência invalida a exceção e exige nova aprovação);
   - trilha de auditoria: `reason` (motivo obrigatório), `grantedByUserId`, `grantedAt`, `status` (`active` | `revoked`), `revokedAt`, `revokedByUserId`, `revokeReason`;
   - integridade anti-adulteração (`approvalDigest` HMAC-SHA256 validado com `timingSafeEqual` no servidor).
3. **Verificação no nível do requisito (sem suppressão por string):**
   - `prestigeAlignmentConflictsForBuild` e `alignmentRestrictionForBuild` avaliam exceções verificadas no próprio requisito da classe de prestígio.
   - Demais erros (atributos excessivos, magias inválidas/excessivas, domínios/divindade, talentos, pré-requisitos não-tendência, rituais GM como `contemplative-divine-contact`, `LEGACY_DRAFT_INCOMPLETE`, `LEGACY_IMPORT_CAMPAIGN_MISMATCH`, bloqueios de runtime e artefatos) permanecem 100% bloqueantes.
   - Preview (`previewHeroRosterBinding`, `previewHeroBindingInvite`) e commit (`bindRosterHeroToMemberAsGm`, `createHeroBindingInvite`, `acceptHeroBindingInvite`) passam pelo **mesmo** resolvedor server-side e pelo mesmo `validateRosterBuildForBinding`.
4. **Persistência e auditoria sem migration desnecessária (reuso seguro):**
   - Armazenamento server-side em `gm_campaign.settings.prestigeAlignmentExceptions` (nunca aceito por `gmCampaignSettingsSchema`, preservado pelo servidor em `updateGmCampaign`, e removido das projeções enviadas a jogadores).
   - Idempotência e recibos imutáveis em `gm_import_batch` (`align-ex-grant:*` e `align-ex-revoke:*`) + registro das exceções aplicadas em `gm_hero_binding_audit.metadata`.
   - Nenhuma migration SQL extra necessária após `0030`, eliminando risco de colisão com outras frentes ou janela de schema.
5. **Continuidade na ficha viva, level-up e combate (isolada de global e Arena):**
   - Ao confirmar o vínculo, a exceção ativa do `rosterId` é atomicamente vinculada ao `newHeroId` (`gm_hero`), enquanto eventuais exceções do herói anterior arquivado são encerradas (preservando histórico e Helena intactos).
   - Na campanha: `hero-sheet-store.ts` (ficha viva, classes/level-up, tendência, grimório, talentos, loja, perfil, token) e `store.ts` (`start_encounter`) validam o `gm_hero` contra as exceções ativas verificadas da campanha.
   - Na Arena / Arena Sandbox (`lib/server/arena-sandbox/resolver.ts`): validação estrita sem exceções de campanha — um herói dependente de exceção de campanha não é liberado na Arena Sandbox.
   - Na ficha global (`/api/characters*`): nunca aceita nem aplica exceções de campanha.
6. **Nenhuma mutação real de Ramza/Helena:** este trabalho entrega apenas código, testes e documentação; a concessão e o vínculo reais serão aplicados posteriormente via serviço oficial após deploy `Ready`.

## Superfícies Alteradas
- **Regras / Validação:** `lib/game/alignment.ts`, `lib/game/multiclass.ts`, `lib/game/build-character.ts`, `lib/server/classes.ts`.
- **Domínio / Persistência / Política Server-Side:**
  - `lib/game/gm-campaign/prestige-alignment-exception.ts` (tipos, schemas Zod e helpers puros)
  - `lib/server/gm-campaign/prestige-alignment-exception.ts` (hashes canônicos, HMAC `approvalDigest`, verificação estrita, grant/revoke transacionais)
  - `lib/game/gm-campaign/types.ts`, `lib/game/gm-campaign/hero-binding.ts`, `lib/game/gm-campaign/projection.ts`
  - `lib/server/gm-campaign/hero-binding-store.ts`, `lib/server/gm-campaign/hero-sheet-store.ts`, `lib/server/gm-campaign/store.ts`, `lib/server/arena-sandbox/resolver.ts`
  - `app/api/mesa/[campaignId]/hero-binding/route.ts`, `app/api/mesa/[campaignId]/alignment-exceptions/route.ts`
- **UI (simples e focada para o Mestre):**
  - `components/gm-campaign/HeroBindingModal.tsx` (quando há conflito de tendência de classe de prestígio, exibe painel para o Mestre informar motivo, autorizar exceção e confirmar vínculo; demais erros seguem bloqueados)
  - `components/gm-campaign/CampaignOverviewPanel.tsx`, `components/gm-campaign/RosterAdminTable.tsx`, `components/gm-campaign/RosterHeroDetailDrawer.tsx` (badge de exceção ativa para o Mestre + ação de revogação)
  - `components/gm-campaign/SessionTableClient.tsx`, `components/gm-campaign/CampaignHubClient.tsx`, `components/sheet/CharacterSheet.tsx`, `components/sheet/ClassesPanel.tsx` (indicação de exceção ativa para o Mestre na inspeção da ficha)

## Matriz de Testes Obrigatórios
- `NB` + Inquisidor da Igreja rejeitado por padrão (unitário, binding preview/commit, ficha viva, global, Arena).
- Autorização do GM neste contexto exato libera **somente** a restrição de tendência do Inquisidor da Igreja (preview = commit = ficha viva = level-up = combate de campanha).
- Rejeições obrigatórias:
  - outro jogador na mesma campanha;
  - outra campanha;
  - outra tendência (ex.: `CB` ou `N`);
  - outra classe de prestígio / classe base / divindade / domínio;
  - ator não-GM tentando conceder, revogar ou enviar campo forjado;
  - registro/approval adulterado (falha em `approvalDigest`);
  - edição de revisão/ficha do roster após concessão ou alteração relevante na ficha viva;
  - excesso de atributos ou magias inválidas/excessivas (segue bloqueado mesmo com exceção);
  - revogação pelo GM (bloqueia imediatamente preview, commit, ficha viva, level-up e combate);
  - Arena Sandbox e ficha global rejeitam herói com exceção exclusiva de campanha.
- Preservação de histórico, Helena (herói anterior arquivado) e outros heróis/campanhas.

## Verificação e Publicação
- `npx next typegen && npx tsc --noEmit` — **0 erros**
- `npx eslint` nos 27 arquivos criados/alterados — **0 erros**
- Suíte completa Vitest: **277 arquivos / 2129 testes aprovados, 0 falhas** (20 DB-gated pulados na execução sem banco)
- Suíte E2E em PostgreSQL 15 descartável (`npm run db:migrate` em 0000–0030, sem migration nova): **5/5 arquivos / 14/14 testes aprovados** (`prestige-alignment-exception-db.test.ts`, `hero-binding-db.test.ts`, `hero-sheet-isolation-db.test.ts`, `session-close-orphan-repair-db.test.ts`, `sandbox-db.test.ts`)
- `npm run build` (`next build`): **compilado e otimizado com sucesso** (`55/55` rotas/páginas, incluindo `/api/mesa/[campaignId]/alignment-exceptions`)
- Smoke HTTP local contra `next start` + PostgreSQL 15 descartável (`HTTP_SMOKE_ALL_PASSED`): preview bloqueado por padrão (`prestigeAlignmentConflicts=1`, `nonAlignmentErrors=0`) → não-GM `403` → GM concede exceção `200` → preview `canProceed=true` → vínculo `200` preservando Helena → ficha viva `200` → GM revoga `200` → ficha viva `422`.
- **Governança:** nenhuma mutação real em Ramza ou Helena foi executada; commit pronto localmente na worktree isolada `feat/excecao-alinhamento-mestre`, baseado em `origin/main` (`061aeb5`), **aguardando coordenação de janela** antes de publicar (sem concorrer com Fog, magias suplementares ou bestiário).

## Atualização de política — 25/12/2026, 21h15

O Mestre autorizou explicitamente a Arena livre de bloqueios de tendência para fichas oficiais existentes. A restrição de entrada e ocultação na seleção é removida em `lib/server/arena-sandbox/resolver.ts`; continuam intactos ownership, flags/allowlist, elenco ativo, morte/arquivamento e isolamento de progresso, assim como validação da Forja/edição e exceções de campanha específicas. Essa decisão substitui apenas a antiga restrição de entrada na Arena/Sandbox documentada acima.
