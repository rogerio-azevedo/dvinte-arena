# DVinte — Plano Consolidado de Paridade para Campanha Narrada

**Status atualizado em 26/12: BASE PUBLICADA, GATES LOCAIS CRÍTICOS HOMOLOGADOS.** Fatias 1–4, Ficha Viva/Grimório, Mesa real local e Postgres descartável. [QA de sigilo, ausência, idempotência e pausa](../qa-mesa-segunda-20261226.md), [persistência/restart](../qa-coop-restart-20261226.md) e [browser GM/jogador, 390px, SSE e retomada de controle](../qa-mesa-browser-ausente-20261226.md) aprovados. Não repetir fundação. Conservar validação específica de dados 3D versus log nos casos avançados, paridade P2/P3 e mesa humana/piloto. Guias: [controle ausente](../ops/controle-temporario-pc-ausente.md), [Arena Sandbox](../arena-sandbox-audit-and-ops.md).

**Status:** aprovado para implementação em worktree isolada a partir de `origin/main` (`1e8f343`), 24/12/2026.  
**Origem:** consolida e expande `docs/plans/mesa-gm-apresentacao-dados-combate.md` após auditoria completa entre **Arena**, **Modo História (solo e co-op)** e **Mesa da Campanha Narrada (`SessionTableClient` / `CampaignHubClient` / `EncounterDryRunModal`)**.  
**Coordenação:** compatível com `docs/plans/controle-temporario-jogador-ausente.md` e `docs/plans/arena-sandbox-personagens-campanha.md`.

---

## Decisões de produto aprovadas

1. **Ordem de entrega:** **Fatia 1** e **Fatia 2** primeiro (paridade real de combate: dados 3D, efeitos, cursor online, `ActionBar` completo, HUD e mobile 390px); depois **Fatia 3** (exploração 3D, dados fora de combate e ferramentas de narração) e **Fatia 4** (ficha viva, loja, grimório, level-up e persistência diária).
2. **Presenter unificado:** ações de **Jogador**, **Mestre manual**, **IA local** e **Copiloto MCP delegado** passam exatamente pela mesma camada autoritativa de apresentação (mesma rolagem, mesma ordem, sem RNG duplicado no cliente, sem vazar Fog ou notas privadas).
3. **Ataque de Oportunidade (AoO) na Campanha:** **sem recusa automática por padrão**. Timer opcional e configurável pelo Mestre nas configurações da campanha (desligado inicialmente). **Pausar a sessão congela/pausa o timer** e retomar continua do tempo restante.
4. **Isolamento estrito de `gm_hero`:** `gm_hero` é **100% isolado** da tabela global `character`. A ficha da campanha é a única autoridade da campanha — **nunca** espelhar XP, loot, equipamento, grimório, PV ou level-up de/para `character` (inclusive removendo o espelhamento residual em `gm_grant_loot` e `gm_identify_item`), respeitando integralmente o contrato de `docs/plans/arena-sandbox-personagens-campanha.md`.
5. **Fluxo de engenharia:** worktree isolada a partir de `origin/main`, **commits separados por fatia**, validação unitária + integração Postgres + ponta a ponta em navegador (Mestre + Jogador + mobile 390px + prova visual), **sem push nem deploy antes da homologação**.

---

## Evidências e lacunas auditadas na `origin/main` (`1e8f343`)

1. **`SessionTableClient.tsx` sem camada de dados 3D e FX:** passa `fx={[]}` ao `ArenaBoard3D`, não conecta `useDiceFeed`, `dice`, `onDiceSettled`, `onFxDone`, `holdFalls`, `positionsBeforePlayback`, `withDisplayedHp`, `withDisplayedPositions`, `DiceResultCard`/`DiceResultLine` nem áudio/mute de dados. `EncounterDryRunModal.tsx` também não possui dados 3D nem `DiceResultCard`.
2. **Projeção `combat.log` sem `seq` monotônico sob Fog (`lib/game/gm-campaign/projection.ts`):** diferente de `lib/campaign/vision.ts:318`, `projectCombatForPlayer` filtra `combat.log` sem anexar `seq: event.seq ?? index` antes do filtro. Sob Cloud of War, revelar/ocultar inimigos deslocaria índices e quebraria o `useDiceFeed`.
3. **Ausência de `runId` (`encounterRunId`) e `currentActorHidden` no snapshot projetado (`types.ts` / `projection.ts`):** o snapshot de encontro não expõe o ID do `gm_encounter_run` ativo para o cursor de apresentação, e quando o ator atual está oculto sob Fog, `Math.max(0, findIndex(...))` retorna `0` e exibe o herói de índice 0 como turno ativo em vez de `"Movimento nas sombras..."`.
4. **`dice-feed.ts` ignora `event.type === "skill"` e `"dice"`:** testes ad-hoc e dados livres em combate gravados por `roll_check` (`store.ts`) não geram `DiceBatch`/dados 3D.
5. **Controles de combate truncados em `.slice(0, 18)` (`SessionTableClient.tsx:1399`):** lista plana que corta ações de personagens nível médio/alto e conjuradores; não usa `ActionBar`, `MovePreviewHud`, `pathPreview`, `ClimbPrompt`, drag-to-move em combate, rotação `face` (`Q/E`), overlays de ataque/magia nem escolha explícita de `five-foot-step` vs `move`; e `actionLabel` cai no `default` cru para `power-attack`, `combat-expertise`, `smite`, `swap-weapon`, `use-item`, `monster-ability`, além de exibir `spellId` em inglês.
6. **HUD e Mobile 390px:** sem `TurnBanner`, `HeroCard`/`HeroLine`, `InitiativeStrip`, `hoverId` sincronizado com o 3D, `BottomSheet` mobile, nem fechamento automático de ficha em `pendingAoo`.
7. **Exploração 3D e Narração ao vivo:** rolagens fora de combate (Cena 3D / Espaço Livre) não jogam dados 3D nem mostram `DiceResultCard`; movimento na Cena 3D travado em `±2` células; percepção sem botões Ouvi/Vi/Procurar com bônus real, sem `buildPerceptionQuizChoices` e sem legendas acessíveis (`includeAmbientCaptions` hardcoded `false`); sem envio 1-clique de falas/cues, sem projeção de handouts/retratos, sem pedido interativo de teste pelo Mestre, sem rolagem de perícias/resistências da ficha pelo jogador e sem chat/sussurro.
8. **Ficha de herói da campanha (`gm_hero`) com 404 e recursos não persistidos:** `gmHero.build.id` é o UUID de `gm_hero`, mas abas Loja, Classes (Level-Up), Magias (Grimório) e Perfil chamam `/api/characters/${id}/...` (404); ficha em combate não recebe `combat={{ hp, maxHp, spells }}`; Mestre não consegue abrir fichas na mesa; `gm_grant_loot`/`gm_identify_item` ainda espelhavam para `sourceCharacterId`; e consumíveis (`use-item`), slots espontâneos e usos diários (`rage`, `smite`, `layOnHands`) não persistem em `gm_hero`/`HeroVitals` entre encontros do mesmo dia.

---

## Plano de entrega em fatias

### Fatia 1 (P0) · Dados 3D, FX e Cursor de Apresentação na Mesa da Campanha e no Ensaio

1. **Projeção e contratos de servidor (`lib/game/gm-campaign/types.ts`, `projection.ts`, `store.ts`):**
   - Expor `runId` (`encounterRunId`) em `GmSessionSnapshot["encounter"]` e `PlayerSessionSnapshot["encounter"]`.
   - Expor `currentActorHidden: boolean` em `PlayerSessionSnapshot["encounter"]` (quando o ator da iniciativa atual está em `hiddenIds` sob Fog/furtividade).
   - Em `projectCombatForPlayer`, anexar `seq: event.seq ?? index` **antes** do filtro por `hiddenUnitIds` e `end-advisory` (preservando a regra de não expor nada oculto ao observador).
   - Garantir que `roll_check` em combate grave eventos compatíveis com `dice-feed.ts` sem vazar rolagens `gm-secret` ao jogador.
2. **Suporte completo no presenter compartilhado (`lib/game/dice-feed.ts`, `lib/game/campaign-presentation.ts`, `components/arena/useCombatPresentation.ts`):**
   - Tratar `event.type === "skill"` e `"dice"` em `lib/game/dice-feed.ts` (com `CheckOutcome`, CD, modificadores e dados reais).
   - Criar `CampaignPresentationCursor` em `lib/game/campaign-presentation.ts` rastreando `(sessionId, runId, viewerScope, logMaxSeq)`:
     - Não confundir `session.revision` (que avança com áudio, narrativa, notas, pausa) com novos eventos de combate;
     - Deduplicar por `seq` monotônico e consumir uma única vez, acomodando múltiplas ações rápidas em um turno delegado MCP ou turno IA;
     - Incrementar `resetEpoch` em primeira hidratação (`skipInitialPlayback: true`), troca/início/fim de `runId`, troca de perspectiva (`viewAsPlayer`/`viewAsHeroId`), reconexão/erro de rede, retorno de aba oculta (`visibilitychange`) e saltos grandes não reexecutáveis (mostrando estado consolidado + log completo, sem replay de rodadas antigas).
   - Extrair hook compartilhado `useCombatPresentation` reutilizando `useDiceFeed`, `pickDiceZone`, `positionsBeforePlayback`, `withDisplayedHp`, `withDisplayedPositions`, `shouldHoldFalls`, `DiceResultCard`, `DiceResultLine` e áudio/mute (`dvinte:mute`).
3. **Integração na Mesa (`SessionTableClient.tsx`) e no Ensaio (`EncounterDryRunModal.tsx`):**
   - Ligar `ArenaBoard3D` com `combat={displayCombat}`, `dice={boardDice}`, `fx={view.fx}`, `holdFalls`, `resetEpoch`, `onDiceSettled`, `onFxDone`, `onAnimatingChange`.
   - Renderizar `DiceResultCard` (desktop em zona segura que evita controles/tokens) e `DiceResultLine` (mobile), além de botão de mute sincronizado com `dvinte:mute`.
   - Conectar listeners `visibilitychange`, `online`, `offline` e ressincronização segura ao retomar aba/conexão, compatível com pausa, retorno à exploração, propostas MCP, delegação MCP e "Ver como jogador".
   - Integrar o mesmo presenter no `EncounterDryRunModal.tsx`.
   - Exibir `"Movimento nas sombras..."` quando `currentActorHidden === true`.

**Aceitação Fatia 1:**
- Piloto com guerreiro sintético + 4 construtos: ação manual do Mestre, ação do Jogador, IA local e delegação MCP exibem dado 3D, resultado e dano exatamente coerentes com o log do servidor (acerto, erro, 20 natural não confirmado, crítico confirmado, múltiplos acertos, resistência, AoO; zero rolagem em movimento puro ou passar turno).
- Dois navegadores simultâneos (Mestre e Jogador), F5, reconexão, aba oculta, múltiplos comandos MCP em sequência e Fog of War: sem replay involuntário, sem duplicação e sem vazamento de `gm-secret` ou unidades ocultas.

---

### Fatia 2 (P0) · Paridade Completa de Combate com a Arena (`ActionBar`, AoO Configurável, HUD e Mobile 390px)

1. **Hook tático compartilhado + `ActionBar` completo (`components/arena/ActionBar.tsx`, `components/arena/useTacticalControls.ts`, `SessionTableClient.tsx`, `EncounterDryRunModal.tsx`):**
   - Reaproveitar `ActionBar`, `MovePreviewHud`, `ClimbPrompt`, `TurnBanner`, `HeroCard`/`HeroLine`, `InitiativeStrip`, `AooPrompt`, `DamageMeter`, `BottomSheet`, `usePhone`.
   - Adicionar suporte a **habilidades especiais de monstros (`monster-ability`)** no `ActionBar` (para o Mestre pilotar monstros manualmente com nomes reais das habilidades!).
   - Garantir que `SessionTableClient` derive overlays (`move`, `step`, `climb`, `melee`, `charge`, `ranged`), alvos e `pathPreview` exclusivamente sobre as ações autorizadas em `snapshot.encounter.legalActions` (sem jamais vazar unidades ocultas sob Fog).
   - Habilitar na Mesa (e no Ensaio):
     - Modos **Mover (M)**, **Passo 1,5 m (P)**, **Atacar (A)**, **Magia (G)**;
     - Preview de rota (`MovePreviewHud` + `pathPreview` 3D) e **drag-to-move durante combate**;
     - Rotação de miniatura `face` (`↺ Q` / `↻ E`) com preview visual imediato;
     - Estilos de ataque (Normal, Total, Tiro Rápido, Tiro Múltiplo, Giratório) + Letal / Não letal / Sob Custódia;
     - Drawer Táticas (Ataque Poderoso, Especialização em Combate, Fúria, Destruir o Mal, Cura pelas Mãos, Defesa Total, Agarrar);
     - Ações urgentes (Levantar, Escalar via `ClimbPrompt`, Soltar-se, Arte da Fuga, Dano no agarrar, Imobilizar, Algemar, Largar);
     - Drawers de Magias (com nomes PT, círculo, usos restantes e Conjurar na defensiva), Trocar Arma (`swap-weapon`) e Itens (`use-item`);
     - Poderes de artefatos da campanha integrados ao contexto de ações do portador;
     - Atalhos de teclado respeitando foco em inputs/textareas/selects do painel do Mestre.
2. **AoO sem recusa automática por padrão + timer opcional pausável:**
   - Adicionar `aooTimerSeconds?: number | null` em `GmCampaignSettings` (default `null` = desligado; editável pelo Mestre nas configurações da campanha, ex.: desligado / 10s / 15s / 30s / 60s).
   - Em `GmEncounterRunData.clock` (ou metadado de `pendingAoo`), rastrear prazo lógico congelável na pausa (`aooDeadlineAt` / `aooRemainingMs`) quando o timer estiver habilitado: **pausar a sessão pausa o timer; retomar continua do saldo restante**. Sem timer configurado (`null`), nunca recusa automaticamente.
   - Fechar automaticamente modais de ficha/painéis sobrepostos ao receber `pendingAoo` controlável.
3. **HUD Desktop & Mobile 390px:**
   - `TurnBanner` no palco 3D, `HeroCard` compacto (desktop) / `HeroLine` + `InitiativeStrip` + `ActionBar` mobile + `BottomSheet` (390px via `usePhone`).
   - Sincronizar `hoverId` entre Iniciativa e `ArenaBoard3D` e disponibilizar `DamageMeter` no painel lateral/mobile.

**Aceitação Fatia 2:**
- Combate real na Mesa da Campanha com grupo variado (Guerreiro com Ataque Poderoso/Especialização, Conjurador com magias/defensiva, Ladino com poção/troca de arma, Justiciar não letal, mapa vertical com `ClimbPrompt`, monstro manual com `monster-ability`) — desktop e iPhone 390px.
- AoO sem timer não expira sozinho; com timer ligado, pausa da sessão congela contagem e retomada continua corretamente.
- Zero regressão em Arena Local, Arena Multiplayer/PvP, Modo História (solo e co-op) e `/mesa/acampamento`.

---

### Fatia 3 (P1) · Exploração 3D, Dados Fora de Combate e Ferramentas de Campanha Narrada

1. **Dados 3D e `DiceResultCard` fora de combate (Cena 3D + Espaço Livre / Teatro da Mente):**
   - Feed de rolagens fora de combate baseado em `gmEvent` (`payload.check` / `payload.roll`, deduplicado por `event.seq`, sem replay na abertura), animando dados 3D no `ArenaBoard3D` (Cena 3D) e `DiceResultCard` (Cena 3D e Teatro da Mente) para `roll_check`, `scene_resolve_perception`, `gm_scene_trap_action`, `gm_log_manual_effect` e `artifact_activate_power`.
   - Sigilo estrito: `gm-secret` só anima/toca para o Mestre; `actor-private` só para Mestre + audiência.
2. **Paridade de Exploração 3D e Percepção (`CampSceneClient` + `PostCombatBar`):**
   - Movimento livre na Cena 3D (remover trava `±2` células; clicar em qualquer célula caminhável ou arrastar livremente).
   - Botões **👂 Ouvi algo!**, **👁 Vi algo!** e **🔍 Procurar** com bônus real da ficha, **Quiz de confirmação** (`buildPerceptionQuizChoices`) e **Legendas acessíveis (CC)** via preferência do jogador (`includeAmbientCaptions`).
   - Marcadores clicáveis 3D (`explorationMarkers`) para pistas/elementos da cena com célula definida.
3. **Ferramentas de narração ao vivo na Mesa:**
   - **Rolagem de Perícias e Resistências da ficha pelo Jogador** (além de dado livre), usando bônus real de `summarizeBuild` e dado 3D na mesa.
   - **Pedido Interativo de Teste pelo Mestre** (`gm_request_check` + `player_fulfill_check` / resolução manual para ausentes): Mestre solicita teste de Resistência ou Perícia para 1 herói ou grupo; jogador clica "Rolar" e o dado 3D rola na mesa.
   - **Narração, Falas e Sussurros:** botão 1-clique "Enviar à mesa" nas Falas/Cues do Escudo da Cena + barra rápida de Narração/Chat/Sussurro (`public` ou `actor-private`).
   - **Projeção de Handouts e Retratos de NPCs na mesa** (`gm_present_handout` / `gm_dismiss_handout` usando `gm_campaign_asset` e retratos de `gm_npc`, com ACL por audiência).
   - Atalhos rápidos na barra superior da mesa para **Atlas (Mapa-múndi)**, **Diário/Pistas** e **NPCs conhecidos** sem encerrar a sessão.

---

### Fatia 4 (P1) · Ficha Viva, Isolamento Estrito de `gm_hero`, Progressão e Recursos Diários

1. **Isolamento 100% de `gm_hero` (sem espelhamento para `character`):**
   - Remover qualquer write-back de `gm_grant_loot` e `gm_identify_item` para a tabela `character` (`sourceCharacterId`).
   - Garantir que todas as edições da campanha gravem exclusivamente em `gm_hero` e respeitem a barreira de `docs/plans/arena-sandbox-personagens-campanha.md`.
2. **Endpoints dedicados da Ficha de Campanha (`/api/mesa/[campaignId]/hero/*`):**
   - `shop/route.ts` (respeitando `shopPolicyFromCampaignSettings(camp.settings)`), `classes/route.ts` (level-up/multiclasse atualizando `gmHero.level`, `classId`, `build` e `vitals.maxHpSnapshot`), `grimoire/route.ts` (preparação de magias, domínios e grimório), `feats/route.ts`, `token/route.ts`, `profile/route.ts` — todos bloqueados durante combate ativo e restritos ao dono do herói (ou Mestre quando aplicável).
   - Injetar callbacks em `CharacterSheet`, `UniversalShopPanel`, `ClassesPanel` e `SpellsPanel` quando usados em `CampaignHubClient` e `SessionTableClient`.
3. **Ficha completa na Mesa + Troca entre Jogadores:**
   - Passar `combat={{ hp, maxHp, spells }}` para `CharacterSheet` durante combate; atalho `C`; auto-fechar em `pendingAoo`.
   - Permitir que o Mestre inspecione fichas de heróis e criaturas direto da mesa.
   - Habilitar troca de itens entre heróis da campanha fora de combate (`TradePanel` sobre `gm_hero`).
4. **Persistência de recursos do dia de aventura (`HeroVitals` + `gm_hero`):**
   - Persistir em `HeroVitals` (aditivo): slots gastos de conjuradores espontâneos e usos diários de classe (`rageRemaining`, `smiteRemaining`, `layOnHands`).
   - Sincronizar consumo real de itens (`use-item`: poções, pergaminhos, cargas de varinha) de volta em `gmHero.build` durante `syncCombatHeroVitalsTx`; restaurar recursos diários em `rest_party`.
   - Permitir seleção opcional de itens do compêndio no `SessionWrapUpModal` (Settlement).

---

## Verificação obrigatória antes de homologação

- Suíte unitária (`npm test`), checagem de tipos (`npx tsc --noEmit`), lint (`npm run lint`) e build (`npm run build`).
- Testes de integração em Postgres descartável (nunca tocar banco/campanha real de produção).
- Teste ponta a ponta em navegador real com dois participantes simultâneos (Mestre + Jogador) e viewport mobile 390px, com evidência visual (screenshots/gravação) confrontando os dados 3D com o log autoritativo do servidor.
- Sem push nem deploy antes da aprovação explícita.

## Hotfix 25/12/2026 — Encerramento de Sessão (`close_session`) e Reparo Auditado de Encontros Órfãos
- **Causa raiz:** `close_session` (`lib/server/gm-campaign/store.ts`) marcava `gm_session.phase = "closed"` e `closed_at` sem finalizar `gm_encounter_run` em estado `active`/`paused` nem limpar `gm_session.active_run_id`; posteriormente `finish_encounter` era rejeitado por `sess.phase === "closed"`, deixando o vínculo de herói bloqueado em `ACTIVE_ENCOUNTER_RUN`.
- **Correção transacional (`close_session`):** ao encerrar uma sessão com encontro em andamento ou pausado, finaliza todas as `gm_encounter_run` não finalizadas daquela sessão com `status = "finished"`, `outcome = "custom"` (preservando todo o log/histórico de combate, sem inventar vitória/derrota nem conceder recompensa automática), sincroniza vitais, encerra delegações do Copiloto e leases de PC ativo, limpa `active_run_id = null` / `paused_reason = null` e registra evento auditável em `gm_event`.
- **Reparo auditado de órfãos legados (`repair_orphaned_runs`):** `repairOrphanedEncounterRunsForCampaign` (acessível via `POST /api/mesa/[campaignId]/hero-binding` com `action: "repair_orphaned_runs"` e botão dedicado no `HeroBindingModal`) finaliza exclusivamente runs não finalizadas ligadas a sessões comprovadamente encerradas (`phase = 'closed' AND closed_at IS NOT NULL`) da mesma campanha, com idempotência em `gm_import_batch`, evento imutável em `gm_event`, preservação integral do histórico/timestamps e **sem relaxar** a guarda `ACTIVE_ENCOUNTER_RUN` para combates realmente ativos.
