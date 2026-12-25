# Runbook — Migration `0028_gm_hero_binding_lifecycle` e Política de Rollback Seguro

## Resumo de segurança
A migration `drizzle/0028_gm_hero_binding_lifecycle.sql` é **expand-first** (aditiva) e substitui a unicidade absoluta `gm_hero_campaign_owner (campaign_id, owner_id)` por um índice único parcial `gm_hero_active_campaign_owner_uidx` (`WHERE status = 'active' AND archived_at IS NULL`), preservando linhas históricas de `gm_hero` com `status = 'archived'` sem reescrever histórico nem quebrar FKs/CHECKs em `gm_pc_control_lease`, `arena_participant`, `lobby_player`, `gm_settlement` ou proteções anti-contaminação em `character`.

A feature flag `GM_HERO_BINDING_ENABLED` é **OFF por padrão em todos os ambientes** (incluindo `development`, `test` e `production`).

---

## Por que rollback para binário pré-0028 é PROIBIDO após arquivamento
Um binário anterior à `0028` desconhece `gm_hero.status` e `gm_hero.archived_at`:
1. `getGmCampaignDetail` e `readGmSessionSnapshot` fazem `new Map(heroes.map(h => [h.ownerId, h]))` — com 2 linhas para o mesmo `(campaign_id, owner_id)`, a seleção fica não-determinística e pode escolher o herói arquivado.
2. `loadHeroesWithMembers`, `applySessionSettlement` e `listSelectableCampaignHeroes` (Arena Sandbox) carregariam tanto o herói ativo quanto o arquivado (duplicando PC em sessão/combate/XP ou vazando herói arquivado).
3. Excluir linhas arquivadas de `gm_hero` para tentar recriar `gm_hero_campaign_owner` viola a política de preservação histórica e pode violar `gm_pc_control_lease (ON DELETE CASCADE)` ou `arena_participant_campaign_pair_check` / `lobby_player_campaign_pair_check`.

---

## Janela de publicação obrigatória em 2 etapas (Zero-Risk Baseline)

### Etapa 1 — Deploy do código 0028-aware + Migration `0028` com Flag OFF (esta janela)
1. Confirmar janela única coordenada (sem deploys/migrations concorrentes).
2. Confirmar que `GM_HERO_BINDING_ENABLED` **não está definida** ou está `false` em produção.
3. Aplicar `0028_gm_hero_binding_lifecycle.sql` via `npm run db:migrate` (ordem expand-first: adiciona colunas, cria `gm_hero_active_campaign_owner_uidx` e `gm_hero_status_archived_check`, e só então remove `gm_hero_campaign_owner`).
4. Publicar o binário 0028-aware em produção (com `GM_HERO_BINDING_ENABLED` OFF).
5. Validar saúde em produção (campanhas existentes, sessões, Arena Sandbox, zero linhas com `status <> 'active'`).
6. **Rollback seguro durante a Etapa 1 (enquanto `archived_count = 0`)**:
   - Opção A (preferencial): manter `GM_HERO_BINDING_ENABLED=false` no binário 0028-aware.
   - Opção B (emergência pré-ativação): somente se `SELECT count(*) FROM gm_hero WHERE status <> 'active' OR archived_at IS NOT NULL` for `0` e não houver registros em `gm_hero_binding_audit`/`gm_hero_binding_invite`, é seguro reverter o binário para 0027 e, opcionalmente, rodar `scripts/db/rollback-0028-guard.sql` (que aborta fail-closed com `RAISE EXCEPTION` se houver qualquer histórico) + remover o registro `0028` de `drizzle.__drizzle_migrations`.
7. Uma vez validada, a **Etapa 1 torna-se o baseline mínimo permanente de rollback** no Vercel.

### Etapa 2 — Ativação futura (`GM_HERO_BINDING_ENABLED=true`, fora desta janela)
Somente após autorização explícita e validação do baseline da Etapa 1:
1. Ativar `GM_HERO_BINDING_ENABLED=true`.
2. A partir do primeiro arquivamento (`archived_count > 0`):
   - **CAMINHO ÚNICO DE ROLLBACK SEGURO**: acionar o **kill-switch** `GM_HERO_BINDING_ENABLED=false` (mantendo o binário 0028-aware — ou o baseline da Etapa 1 — e o schema `0028`).
   - **O que o kill-switch garante imediatamente mesmo com heróis arquivados existentes**:
     - Todos os endpoints `/api/mesa/[campaignId]/hero-binding*` e `/api/mesa/vincular/[token]` falham fechados (`404 HERO_BINDING_DISABLED` / preview `{ valid: false, reason: "unavailable" }`).
     - A UI oculta todas as ações de vínculo/desvínculo/convite direcionado.
     - Todas as leituras e escritas do app (`getGmCampaignDetail`, `loadHeroesWithMembers`, sessões, combates, `applySessionSettlement`, ficha viva/loja/level-up/transferência, artefatos, PC control leases, lobbies e Arena Sandbox) continuam filtrando estritamente `status = 'active' AND archived_at IS NULL`:
       - Nunca selecionam o herói arquivado;
       - Nunca vazam o herói arquivado na Arena Sandbox ou na mesa;
       - Nunca reescrevem nem mutam o registro histórico arquivado;
       - Mantêm membros desvinculados (`0` heróis ativos) com `myHero = null` sem ressuscitar o herói anterior.
   - **AÇÕES EXPRESSAMENTE PROIBIDAS após `archived_count > 0`**:
     - Proibido reverter o deploy Vercel para qualquer commit anterior à `0028`.
     - Proibido executar downgrade destrutivo do schema `0028 -> 0027` (`scripts/db/rollback-0028-guard.sql` bloqueia automaticamente com `RAISE EXCEPTION`).

---

## Verificação operacional rápida antes de qualquer ação de rollback
```sql
SELECT
  count(*) FILTER (WHERE status <> 'active' OR archived_at IS NOT NULL) AS archived_heroes,
  (SELECT count(*) FROM gm_hero_binding_audit) AS binding_audits,
  (SELECT count(*) FROM gm_hero_binding_invite) AS binding_invites
FROM gm_hero;
```
- Se todos os valores forem `0`: sistema em Etapa 1 (rollback pré-ativação permitido).
- Se qualquer valor for `> 0`: sistema em Etapa 2 (**usar exclusivamente kill-switch `GM_HERO_BINDING_ENABLED=false` mantendo binário 0028-aware + schema 0028**).

---

## Reparo seguro de `ACTIVE_ENCOUNTER_RUN` órfão de sessão já encerrada
- A guarda `ACTIVE_ENCOUNTER_RUN` em `hero-binding-store.ts` **nunca** é relaxada para combates ativos/pausados em sessões abertas.
- Sessões encerradas antes do hotfix de `close_session` (25/12/2026) podem ter deixado uma `gm_encounter_run` com `status <> 'finished'` e `gm_session.active_run_id` preenchido mesmo com `gm_session.phase = 'closed'` e `closed_at IS NOT NULL`.
- **Fluxo oficial (sem SQL direto em produção):** acionar `POST /api/mesa/[campaignId]/hero-binding` com `{ action: "repair_orphaned_runs", idempotencyKey }` (ou o botão **"Reparar encontro órfão de sessão encerrada"** exibido automaticamente no `HeroBindingModal` somente quando não há sessão aberta e o bloqueio é de órfão em sessão fechada). O reparo finaliza apenas runs de sessões comprovadamente fechadas daquela campanha com `outcome = 'custom'`, preserva histórico e `closed_at`, encerra leases/delegações remanescentes, grava auditoria em `gm_event` e é 100% idempotente via `gm_import_batch`.
- **Escopo piloto por campanha:** definir `GM_HERO_BINDING_CAMPAIGN_ALLOWLIST=<campaignId>` limita o recurso exclusivamente às campanhas autorizadas.
