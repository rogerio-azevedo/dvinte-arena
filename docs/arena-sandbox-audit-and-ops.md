# DVinte — Auditoria de Escritas, Contratos e Operação da Arena Sandbox

Este documento acompanha a implementação de **Personagens de campanha na Arena (sandbox isolado)** (`feat/arena-campaign-sandbox`), consolidando:

1. Matriz completa de auditoria `policy × mode × ação × tabela` (Fatia A).
2. Inventário de rotas e escritores protegidos contra gravação cross-contexto.
3. Guia de migração, feature flag (`ARENA_CAMPAIGN_SANDBOX_ENABLED`) e rollback seguro (Fatia E).

---

## 1. Matriz `policy × mode × ação × tabela`

Legenda de tabelas:
- `character` / `character_progress`: fichas avulsas permanentes da conta e ledger de XP.
- `gm_hero` / `gm_campaign*` / `gm_artifact_*`: estado oficial de campanha GM.
- `campaign*`: saves e membros do Modo História (nunca tocados pela Arena).
- `lobby` / `lobby_player`: composição e prontidão da sala.
- `arena` / `arena_participant`: estado de combate e snapshots da partida.

| Policy | Mode | Ação / Endpoint | Lê de | Escreve em | Garantia / Barreira |
| --- | --- | --- | --- | --- | --- |
| `legacy-persistent` | `multiplayer` (PvE) | `POST /api/lobby/[id]/character` | `character` (owner, not deleted) | `lobby_player`, `lobby` | Somente `account-character`; reseta `ready` se política mudar. |
| `legacy-persistent` | `multiplayer` (PvE) | `POST /api/lobby/[id]/start` | `character`, `lobby_player` | `arena` (`legacy-persistent`), `arena_participant`, `lobby` | `instance_id = character_id = build.id`. |
| `legacy-persistent` | `multiplayer` (PvE) | `POST /api/arena/[id]/action` | `arena`, `arena_participant` | `arena` (`combat`, `action_log`, `version`), `arena_participant` (`build_snapshot`) | Transação atômica + optimistic lock por `version`; nunca sobrescreve origem/policy. |
| `legacy-persistent` | `multiplayer` (PvE) | `POST /api/arena/[id]/reward` | `arena` (`FOR UPDATE`), `arena_participant`, `character` | `character`, `character_progress`, `arena` (`settled_stage`, `reward`), `arena_participant` (`build_snapshot`) | Idempotente por `(arenaId, stage)`; `writeAward` exige `legacy-persistent` + `account-character`. |
| `legacy-persistent` | `multiplayer` (PvE) | `POST /api/arena/[id]/next` | `arena`, `arena_participant`, `character` | `arena`, `arena_participant` (`build_snapshot`) | Recarrega builds permanentes e inicia próxima etapa. |
| `legacy-persistent` | `multiplayer` (PvE) | `POST /api/arena/[id]/trade` | `arena` (`FOR UPDATE`), `arena_participant`, `character` | `character`, `arena` (`trades`), `arena_participant` (`build_snapshot`) | Fluxo legado preservado; `writeBuildAndSnapshot` exclui arenas `sandbox`. |
| `legacy-persistent` | `pvp` | `POST /api/arena/[id]/reward` / `trade` | `arena` | **Nenhuma** | Rejeitado com `409` (PvP sem recompensa nem troca). |
| `legacy-persistent` | `hotseat` (`LocalArena`) | `POST /api/arena/local/settle` | `character` (owner) | `character`, `character_progress` | Apenas personagens permanentes da conta; rejeita `sbx_*` ou `gm_hero` com `403`. |
| `sandbox` | `multiplayer` (PvE) | `GET /api/arena/playable-heroes` | `character`, `gm_hero`, `gm_member`, `gm_campaign`, `gm_campaign_roster` | **Nenhuma** | Flag fail-closed; exige `gm_campaign.status='active'`, `gm_member.status='active'`, `gm_hero.owner_id=user.id`, não arquivado, não morto. |
| `sandbox` | `multiplayer` (PvE) / `pvp` | `POST /api/lobby/[id]/character` | `resolvePlayableHero` | `lobby_player` (`hero_source_kind`, ref tipada, `hero_source_revision`), `lobby` | Se política mudar (`legacy-persistent` ↔ `sandbox`), reseta `ready` de todos. |
| `sandbox` | `multiplayer` (PvE) / `pvp` | `POST /api/lobby/[id]/start` | `resolvePlayableHero` (revalidado) | `arena` (`progression_policy='sandbox'`), `arena_participant` (`character_id=NULL`, `instance_id='sbx_...'`, `build_snapshot`, `initial_build_snapshot`), `lobby` | Se ficha oficial mudou após `ready`, reseta `ready` e retorna `409`. PV e recursos diários cheios; artefatos/itens remapeados localmente. |
| `sandbox` | `multiplayer` (PvE) / `pvp` | `GET /api/arena/[id]` / `stream` / `POST /action` | `arena`, `arena_participant`, revalidação `gm_member`/`gm_campaign` | `arena` (`combat`, `action_log`, `version`), `arena_participant` (`build_snapshot`) | Bloqueia usuário revogado (`403`); bloqueia escrita se flag desligada (`503`); zero escrita em `character` ou `gm_hero`. |
| `sandbox` | `multiplayer` (PvE) | `POST /api/arena/[id]/reward` | `arena` (`FOR UPDATE`), `arena_participant` | `arena` (`settled_stage`, `reward`, `version`), `arena_participant` (`build_snapshot`) | Ramifica **antes** de ler `character`. Nunca chama `writeAward`. Progride XP/saque/consumo apenas no `build_snapshot` temporário; idempotente. |
| `sandbox` | `multiplayer` (PvE) | `POST /api/arena/[id]/next` | `arena`, `arena_participant` | `arena`, `arena_participant` (`build_snapshot`) | Usa exclusivamente `build_snapshot` da instância; nunca consulta `character`. |
| `sandbox` | `multiplayer` (PvE) | `POST /api/arena/[id]/equipment` | `arena`, `arena_participant` | `arena`, `arena_participant` (`build_snapshot`) | Apenas equipar/desequipar itens temporários entre etapas na snapshot; zero escrita na origem. |
| `sandbox` | `multiplayer` (PvE) / `pvp` | `POST /api/arena/[id]/trade` | `arena` | **Nenhuma** | Sempre bloqueado no servidor (`409`) em V1 para todas as ações (`open`, `offer`, `confirm`, `cancel`). |
| `sandbox` | `pvp` | `POST /api/arena/[id]/reward` | `arena` | **Nenhuma** | Rejeitado com `409` (PvP sem recompensa). |
| `sandbox` | `pvp` | `POST /api/lobby/[id]/rematch` | `lobby`, `arena`, `resolvePlayableHero` | `lobby` (`status='open'`, `arena_id=NULL`), `lobby_player` (`ready=false`, rev atualizada) | Próximo start cria novo `arena` e novos `instance_id`s com ficha oficial fresca; avisa se ficha mudou. |
| `sandbox` | `hotseat` (`LocalArena`) | `POST /api/arena/local/sandbox-snapshot` | `resolvePlayableHero` | **Nenhuma** | Retorna snapshots `sbx_*` isoladas para treino local; `LocalArena` nunca chama `/api/arena/local/settle` nem grava `localStorage`. |
| Qualquer | Qualquer | `PUT/POST/DELETE /api/characters/[id]/*` (`shop`, `equipment`, `feats`, `classes`, `grimoire`, `alignment`, `profile`, `token`, `import`) | `character` | `character` (e arenas `legacy-persistent` ativas não-PvP via `writeBuildAndSnapshot`) | Rejeita `sbx_*`, itens `sbx-*` e IDs pertencentes a `gm_hero` (`403`). `writeBuildAndSnapshot` exclui explicitamente `progression_policy='sandbox'`. |
| Qualquer | Modo História (`campaign*`) | `/api/coop/*` | `campaign*` | `campaign*` | Totalmente isolado; sem alteração. |
| Qualquer | Campanha GM (`gm_*`) | `/api/mesa/*` | `gm_*` | `gm_*` (e `character` se `sourceCharacterId`, excluindo arenas `sandbox`) | Arena Sandbox nunca escreve em `gm_*`; edições legítimas em `gm_hero` não alteram arenas sandbox em andamento. |

---

## 2. Inventário de Escritores Protegidos

Todos os caminhos que gravam fichas, progresso, inventário ou economia foram auditados:

1. `lib/server/rewards.ts` (`grantArenaReward`): ramifica em `row.progressionPolicy === "sandbox"` antes de qualquer consulta à tabela `character`; nunca invoca `writeAward` em sandbox.
2. `lib/server/progress.ts` (`writeAward`, `persistProgress`): rejeita `isSandboxInstanceId(characterId)` e valida que `arenaId`, quando informado, tem `progression_policy = 'legacy-persistent'`, `mode <> 'pvp'` e participante `account-character` compatível.
3. `lib/server/owned-build.ts` (`writeBuildAndSnapshot`, `updateOwnedBuild`): rejeita `sbx_*` e `gm_hero` IDs; exclui `arena.progression_policy = 'sandbox'` da propagação de snapshots.
4. `lib/server/arenas.ts` (`createArena`, `saveArena`, `loadArena`): transação atômica com controle de versão; proíbe mutação de `progressionPolicy`, `instanceId`, `sourceKind` e referências de origem.
5. `lib/server/trades.ts` (`applyTradeCommand`): rejeita qualquer comando de troca quando `progressionPolicy === "sandbox"`.
6. `lib/server/economy.ts` (`executeCharacterEconomyCommand`): rejeita `sbx_*` e `gm_hero` IDs com `403`.
7. `lib/server/characters.ts` (`upsertCharacter`, `deleteCharacter`, `importCharacters`): rejeita `sbx_*`, `gm_hero` IDs e itens `sbx-artifact:*`/`sbx-item:*`.
8. `app/api/arena/[id]/next/route.ts`: nunca chama `getCharactersByIds` em arenas `sandbox`.
9. `app/api/arena/local/settle/route.ts`: rejeita qualquer payload com `sbx_*`, flag sandbox ou ID de `gm_hero` (falha fechada para todo o grupo).

---

## 3. Feature Flag, Migração e Rollback (Operação)

### Variáveis de ambiente
- `ARENA_CAMPAIGN_SANDBOX_ENABLED`
  - Padrão: **desligada (`false`)** em todos os ambientes (fail-closed).
  - Valores de ativação: `true`, `1` ou `on`.
- `ARENA_CAMPAIGN_SANDBOX_ALLOWLIST` (opcional, para homologação restrita)
  - Lista separada por vírgula de `userId` ou e-mail autorizados a usar personagens de campanha enquanto a feature está em homologação piloto.
  - Quando vazia/ausente e `ARENA_CAMPAIGN_SANDBOX_ENABLED=true`, o recurso fica liberado para todos os jogadores.
  - Para homologar em produção com os personagens reais antes de abrir para todos: configurar `ARENA_CAMPAIGN_SANDBOX_ENABLED=true` + `ARENA_CAMPAIGN_SANDBOX_ALLOWLIST=<email-rogerio>,<email-andre>`; após validar, remover `ARENA_CAMPAIGN_SANDBOX_ALLOWLIST`.

### Migração aditiva (`drizzle/0025_arena_campaign_sandbox.sql`)
- Adiciona colunas anuláveis/com default em `lobby_player`, `arena` e `arena_participant`.
- Executa backfill seguro para linhas existentes:
  - `lobby_player.hero_source_kind = 'account-character'` onde `character_id IS NOT NULL`.
  - `arena.progression_policy = 'legacy-persistent'` (default).
  - `arena_participant.instance_id = coalesce(build_snapshot->>'id', character_id)`.
  - `arena_participant.source_kind = 'account-character'` e `source_character_id = character_id`.
- Altera `arena_participant.character_id` para anulável com `ON DELETE SET NULL` (evita cascade que destrua histórico).
- Adiciona CHECK constraints coerentes e índices de busca.
- **Compatibilidade com deploy antigo:** em arenas `sandbox`, `arena_participant.character_id` é sempre `NULL` e `build_snapshot.id` usa prefixo `sbx_`, impedindo que escritores legados casem qualquer linha sandbox com a tabela `character`.

### Procedimento de rollback
1. Desligar imediatamente `ARENA_CAMPAIGN_SANDBOX_ENABLED=false` (ou remover a variável):
   - Novas seleções e starts com personagens de campanha falham fechados (`403`).
   - Arenas sandbox já em andamento rejeitam novas ações/recompensas/avanços com `503`, sem converter `progression_policy` para `legacy-persistent`.
   - Arenas legadas (`legacy-persistent`), PvP avulso, Modo História e Campanha GM continuam operando normalmente.
2. Não é necessário reverter o schema em emergência (todas as colunas são aditivas e compatíveis com o código anterior).
3. Caso se deseje reverter o código após desligar a flag, encerrar ou expirar arenas sandbox abertas primeiro.

---

## 4. Checklist de Homologação (Rogério)

Antes de ligar `ARENA_CAMPAIGN_SANDBOX_ENABLED=true` em produção:

- [ ] Confirmar aplicação da migration aditiva `drizzle/0025_arena_campaign_sandbox.sql` e backfill das linhas existentes em `lobby_player`, `arena` e `arena_participant`.
- [ ] Confirmar `ARENA_CAMPAIGN_SANDBOX_ENABLED` inicialmente desligada (`false` / ausente) no deploy inicial e verificar que arenas legadas, PvP avulso, Modo História e Campanha GM operam sem regressão.
- [ ] Em ambiente de homologação (ou após ativar a flag controlada):
  - [ ] Selecionar um personagem de campanha reivindicado no lobby (`/lobby/<code>`) e conferir badge **Treino · sem progresso permanente** e aviso global **Arena Sandbox**.
  - [ ] Em sala mista (personagem de campanha + herói avulso), confirmar que o pronto de todos é resetado ao mudar a política e ambos veem o aviso antes de confirmar pronto.
  - [ ] Jogar PvE até vencer uma etapa, conferir recompensa temporária, ajuste temporário de equipamento, bloqueio de loja/troca e avanço para a etapa 2.
  - [ ] Jogar PvP 1×1 / 2×2 misto, confirmar ausência de recompensa e revanche com nova cópia limpa.
  - [ ] Testar `/arena/local` com personagem de campanha e grupo misto; confirmar ausência de alteração na lista `/characters` e na ficha oficial da campanha (`/mesa/[campaignId]`).
  - [ ] Validar logs estruturados (`scope: "arena_sandbox"`) para `policy_decided`, `settlement` e `cross_context_write_blocked` (sem segredos/builds).
  - [ ] Testar rollback rápido desligando `ARENA_CAMPAIGN_SANDBOX_ENABLED=false` durante run sandbox ativo: novos comandos bloqueados (`503`), política mantida como `sandbox`, zero impacto em salas legadas.

