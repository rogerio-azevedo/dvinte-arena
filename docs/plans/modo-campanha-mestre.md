# DVinte · Modo Campanha com Mestre

**Status atualizado em 26/12: MESA GM PUBLICADA; GATES CRÍTICOS LOCAIS HOMOLOGADOS.** Criador, combate/UX, ficha viva, exploração, convites e presença/leases integram main. [QA de sigilo, ausência, idempotência, pausa e retorno](../qa-mesa-segunda-20261226.md), [persistência e restart real](../qa-coop-restart-20261226.md) e [controle do ausente, reassumir e SSE no browser](../qa-mesa-browser-ausente-20261226.md) aprovados em dados descartáveis. O gate browser detectou e corrigiu descarte de atualização de presença na mesma revisão. Piloto do deploy, sessão humana real de longa duração, P2/P3 (direção avançada, interação autoritativa, sigilo em todos os tipos de handout, editor/progressão nos fluxos restantes) seguem abertos. Nova proposta de UX a validar: [entrega voluntária de controle à IA pelo dono na Mesa](../ops/controle-temporario-pc-ausente.md#6-proposta-de-ux--jogador-entrega-controle-voluntariamente-à-ia-2612-a-validar), além de presença/retorno já implementados. Ver índice de frentes e planos de checks/visão; não refazer o que está implementado.
**Plano revisado de implementação para o Neon** · Base inspecionada: `origin/main 0091707` + implementações em curso na árvore de trabalho (**Mesa 3D/Soundboard/Percepção** e **Testes/Resistências/Opostos `checks-v3`**) · Sem alteração de código neste documento.

---

## 1. O produto

Trazer de volta a experiência de mesa dos antigos DVinte Server/Web, mas sobre o aplicativo, o tabuleiro 3D e o motor D&D 3.5 atuais. **O mestre prepara o mundo, dirige a cena (inclusive som/percepção) e arbitra; o motor resolve as regras (`checks-v3`); cada jogador controla o próprio herói online no PC ou celular.**

O grande diferencial para mesas com jogadores experientes é o **controle híbrido + criação de vilões**:
- O mestre pode pilotar chefes/NPCs manualmente, delegar lacaios à IA tática por unidade e assumir ou devolver qualquer unidade no meio da luta.
- O mestre pode **ensaiar o encontro antes da sessão** (dry-run sem persistir) e **criar vilões próprios** (seja usando fichas de classe como Guerreiro/Mago/Arqueiro, seja editando/fazendo reskin de monstros do SRD para evitar metagaming).
- O mestre é um papel de direção, não um personagem obrigatório nem conta para o tamanho do grupo.

| Entrada | Experiência | Fonte de verdade |
|---|---|---|
| **Modo História** (`/campaign`) | Valdória pronta, narração, exploração e encontros fornecidos; jogador joga sozinho/local. | Saves de História existentes (`partyVitals` incluído). |
| **História cooperativa** (`/lobby/campanhas`, `/api/coop`) | Grupo compartilha a história pronta online. Não vira editor de mestre. | Campanha online existente. |
| **Arena** (`/arena/local`, `/lobby`, `/arena/[id]`) | Lutas por desafios, PvE/PvP, sem roteiro administrado pelo mestre. | Arena/lobby existentes. |
| **Prévia Mesa 3D** (`/mesa/acampamento`) | Sandbox/demonstração local de formação, fogueira, soundboard e estímulos de percepção. | Estado local de demonstração (manter acessível sem quebrar). |
| **Campanha com Mestre** (`/mesa`, `/mesa/[campaignId]`, `/mesa/[campaignId]/sessao/[sessionId]`) | Campanhas autorais privadas online (PC e celular), várias sessões, cenas exploratórias 3D com som/percepção e encontros táticos dirigidos pelo mestre. | Novo domínio e persistência autoritativa no servidor. |

> **Atenção de rota e `proxy.ts`:** `/mesa/acampamento` já existe como prévia pública na home (`app/mesa/acampamento/page.tsx`). Ao adicionar `/mesa` e `/mesa/:path*` no matcher de `proxy.ts`, **excluir explicitamente `/mesa/acampamento`** (ou mantê-lo fora do bloqueio de login) e reservar o slug `"acampamento"` na validação de `campaignId` (UUIDs não colidem, mas o guard evita regressão).

No menu, mostrar **Campanha com Mestre** com a explicação “Prepare suas mesas, convide jogadores e conduza a aventura”. Não substituir a rota de Valdória nem reutilizar o significado de seus saves. Usar **Campanha**, **Sessão**, **Cena** e **Encontro** de forma consistente:
- **Campanha**: dura meses; guarda membros, heróis da mesa (`HeroVitals` persistidos), biblioteca de vilões/monstros da campanha e modelos de cenas/encontros.
- **Sessão**: a mesa daquele dia (com checkpoint pausável entre dias).
- **Cena**: estado no tabuleiro 3D fora de iniciativa (formação, vigia/acordado/dormindo, atmosfera sonora, estímulos de percepção e testes de perícia/resistência).
- **Encontro**: instância de combate iniciada de uma revisão publicada de um modelo (ou transição direta de uma Cena 3D preservando posições e posturas).

### Uma sessão real esperada (online, PC + celular)

Mestre cria “Cerco de Pedra Alta”; convida quatro pessoas por link; cada uma entra no PC ou celular e vincula ou cria seu herói. Antes da sessão, o mestre monta um encontro difícil usando um preset com verticalidade (arqueiros num patamar elevado), um **Capitão Vilão com ficha de Guerreiro Nv 8**, dois guardas customizados do bestiário e um reforço escondido; faz um **ensaio rápido (dry-run)** contra uma cópia do grupo para calibrar a letalidade. Na hora da mesa, abre a sessão em **Cena 3D de acampamento**, liga os loops de fogueira e floresta noturna no Soundboard e dispara um estalo de galho filtrado só para quem está de vigia — o jogador no celular ouve com pan estéreo, toca em “Percebi algo!” e rola Ouvir (`checks-v3`). Quando a emboscada estoura, o mestre transiciona a cena para combate preservando posições, `facing`, `prone` em quem dormia e os `HeroVitals` atuais. Guardas automáticos usam a IA tática; mestre assume o Capitão Vilão pela mesma régua 3.5, usa **Intervenção do Mestre** quando um jogador inventa algo fora do menu (ex.: derrubar óleo fervente) e pede um teste de Reflexos pelo painel. Pausa antes de encerrar a noite. No dia seguinte todos voltam para o mesmo tabuleiro, PV, efeitos ativos (`ActiveEffect`), rodada e turno; nada roda sozinho enquanto pausado. Ao encerrar, o mestre decide o desfecho (vitória, fuga, rendição) e confirma recompensas uma única vez.

---

## 2. Reaproveitamento e ajustes obrigatórios no código atual

### 2.1 Implementações recentes que o plano absorve diretamente

1. **Mesa 3D Interativa, Percepção ao Vivo e Soundboard 48 sons** (já implementados localmente):
   - `lib/tabletop/scene.ts`: `TableSceneState`, `HeroSceneStance` (`watch | awake | sleeping`), `SceneCueSpec`, `EphemeralCueBroadcast`, `CueAudience`, `projectCueForViewer` (com TTL contra catch-up replay), `fireSceneCue`, `declarePerceived`, `buildPerceptionQuizChoices`, `resolveScenePerceptionCheck` (Ouvir/Observar/Procurar com −10 dormindo da 3.5), `alertCampParty`, `buildSceneCombatPreview` e `transitionSceneToCombat`.
   - `lib/audio/sound-catalog.ts` + `lib/audio/scene-cues.ts` + `components/tabletop/SoundboardPanel.tsx`: catálogo de 48 sons em 7 categorias e 3 camadas (`ambience`, `perception`, `impact`), pan estéreo pela célula de origem e fallback híbrido WebAudio → `/audio/cues/<id>.mp3`.
   - `lib/minis/board-scene.ts`, `lib/minis/camp-scenery.ts`, `lib/minis/fx/perception-cues.ts`: `BoardScene` já suporta `sceneMode: "combat" | "exploration"`, `heroStances`, `liveCue` (vulto translúcido, arbusto mexendo), `onDropToken` e iluminação noturna com fogueira (`camp-night`).
   - **Como evoluir no Modo Campanha**: tirar o estado de `CampSceneClient` do cliente local e promovê-lo para estado autoritativo no servidor da sessão (`gm_session`), sincronizando `placements`, `stances`, loops de atmosfera ativos e broadcasts de `EphemeralCueBroadcast` filtrados por `projectCueForViewer` para cada jogador conectado. Além disso, generalizar `transitionSceneToCombat` para aceitar uma **revisão publicada de encontro** (monstros customizados + vilões de classe + spawns configurados) e aplicar **`HeroVitals`** do grupo na entrada do combate.

2. **Testes, Resistências, Opostos (`checks-v3`), `ActiveEffect` e `HeroVitals`** (já implementados na árvore):
   - `lib/rules/types.ts` + `lib/rules/checks.ts`: `CombatRuleVersion` com `"checks-v3"` (agora padrão via `DEFAULT_NEW_COMBAT_RULES`), `MONSTER_CATALOG_REVISION = "checks-v3.0"`, `CheckSpec`, `CheckOutcome`, `ActiveEffect`, `HeroVitals`, condições `paralyzed | shaken | frightened | panicked`, `resolveSavingThrow` (1/20 naturais, `effectiveSaveBreakdown` com `saveParts`, condições dinâmicas, traços raciais e `immunityReasonForSave`), `applyReflexDamageWithEvasion`, `resolveDyingStabilizeCheck` (10%/rodada d100) e `resolveHealStabilizeCheck` (Cura CD 15).
   - `lib/data/srd/monster-abilities.ts` + `lib/rules/combat/engine.ts`: execução de `AbilitySpec` `"save-effect"` (ex.: Paralisia do Carniçal Fortitude CD 12), correções de área e `inflict-light-wounds`.
   - `lib/game/dice-feed.ts`, `components/arena/DiceResultCard.tsx` e `components/arena/CombatLog.tsx`: exibição estruturada de `CheckOutcome` no desktop e mobile (`DiceResultLine`).
   - **Integração com [testes-resistencias-e-opostos.md](./testes-resistencias-e-opostos.md)**: todo encontro criado em `/mesa` nasce sob `rulesVersion: "checks-v3"`; `HeroVitals` é persistido em `gm_hero` entre cenas e combates; o P2 interativo de checks (`pendingCheck` mutuamente exclusivo com `pendingAoo`, `CheckContinuation` serializável e relógio congelável na pausa) compartilha diretamente o domínio `/api/mesa` e `gm_encounter_run`.

### 2.2 Pontos críticos auditados no motor e renderizador (ajustes obrigatórios em P0)

Antes de construir a UI da campanha, corrigir 4 acoplamentos reais detectados no código atual:

1. **Desacoplar `ownerId` de AoO e visibilidade de PV em `lib/rules/combat/engine.ts`:**
   - Hoje `provokeAoo` (`engine.ts:788`) só pausa para prompt quando `reactor.team === "party" || Boolean(reactor.ownerId)`.
   - Porém `listedHp` (`engine.ts:638`) usa a mesma condição para imprimir o PV exato no log público, e `getLegalActions` (`engine.ts:3724`) usa a mesma condição para liberar `stabilize`.
   - Se o GM usar `ownerId` em um monstro manual para receber prompt de AoO, vaza o PV exato no log; se não usar, o monstro manual resolve AoO no automático.
   - **Correção (P0):** adicionar `shouldPromptAoo?: (reactor: Combatant) => boolean` e `revealHpInLog?: (target: Combatant) => boolean` em `ApplyActionOptions`, mantendo fallback retrocompatível para Arena/História.

2. **Política de encerramento sob controle do Mestre em `engine.ts` (`checkEnd`):**
   - Hoje `checkEnd` (`engine.ts:361-385`) declara `status = "party_won"` automaticamente assim que todos os `team === "monsters"` visíveis chegam a `<= 0 PV`, travando `applyAction`.
   - Isso impede reforços/ondas escondidas, 2ª fase de chefe, estabilização pós-luta e desfecho arbitrado pelo GM (fuga/rendição).
   - **Correção (P0):** adicionar `endPolicy?: "auto" | "manual-gm"` em `CombatState` (ou `ApplyActionOptions`). Em `"manual-gm"`, `checkEnd` limpa `holds` inválidos e emite evento informativo (`"Nenhum adversário ativo no tabuleiro"`), mas mantém `status = "active"` até comando explícito do GM (`finishEncounter`).

3. **Ação individual de IA agnóstica de time em `lib/ai/tactics.ts`:**
   - `stepMonsterAction` (`tactics.ts:977`) retorna sem agir se `actor.team !== "monsters"`, bloqueando NPCs aliados automáticos no time `"party"`. Além disso, encerra o turno automaticamente quando só resta `end-turn`, executando 2 ações numa chamada.
   - **Correção (P0):** extrair/expor `stepAiAction(state, actorId, options)` que funciona para qualquer combatente autorizado (monstro, vilão ou NPC aliado) e distinguir explicitamente no servidor entre **“Rodar 1 ação da IA”** e **“Rodar turno da unidade na IA”** (sempre parando em `pendingAoo`, `pendingCheck` ou fim de turno, nunca atravessando para o próximo combatente). Nunca usar `playMonsterTurns` nem `applyPlayerAction` de `lib/game/arena-session.ts`.

4. **Contrato visual seguro em `lib/minis/board-scene.ts` e `lib/minis/figure.ts`:**
   - `BoardSceneProps` recebe `CombatState` completo e `showsHpNumbers(team)` (`figure.ts:360`) é hardcoded para `team === "party"` — ou seja, hoje nem o GM vê PV numérico de inimigos no 3D, e o cliente do jogador recebe `hp`/`maxHp` numéricos no JSON para desenhar a barra.
   - Além disso, calcular `getLegalActions`/`previewMoveTo` no cliente do jogador sobre um `CombatState` redigido (sem monstros ocultos ou sem stats privados) pode divergir do servidor ou denunciar a posição de um inimigo invisível.
   - **Correção (P0):** criar um contrato explícito de exibição (`ViewerBoardState` / `showEnemyHpNumbers: boolean` no `BoardScene` + projeção `PublicCombatant` com faixas públicas de vitalidade *Ileso / Ferido / Muito ferido / Caído* quando PV do inimigo for oculto) e entregar `legalActions` / resumo de preview do turno ativo a partir do servidor (ou validado sobre projeção coerente), sem enviar ficha completa de inimigos ou unidades secretas ao cliente do jogador.

### 2.3 Demais reaproveitamentos confirmados

- **Catálogo e tokens**: 681 criaturas em `lib/data/srd` (`listMonsterCatalog()` em `lib/data/srd/catalog.ts` já expõe `supportStatus: "executable" | "partial" | "pending"`, `abilityBadges` e `token: "unique" | "generic" | "missing"`). Exibir esses selos no montador de encontros para que o mestre saiba exatamente o que o motor executa automaticamente e o que precisará arbitrar.
- **Presets de mapa já disponíveis para P1**:
  - 8 cenários 3D de Valdória (`lib/minis/campaign-battle-presets.ts`);
  - 5 cenários de Arena (`lib/game/scenarios.ts`);
  - 1 cenário noturno de acampamento com fogueira (`lib/minis/camp-scenery.ts` / `CAMPFIRE_CLEARING_MAP`);
  - **1 mapa vertical pronto com `TerrainLayout`** (`lib/game/arena-vertical-map.ts`: caixotes 4 pés, rampa caminhável, patamar 5 pés e torre 10 pés). Isso permite entregar encontros com **verticalidade já no P1** via presets, deixando apenas o *editor livre* de elevação/tiles para P3.
- **Conversão de ficha de classe para vilão/NPC**: `combatantFromBuild` (`lib/game/build-character.ts`) + padrão de times de `lib/game/pvp.ts` permitem instanciar qualquer `CharacterBuild` como inimigo (`team: "monsters"`) ou aliado (`team: "party"`).
- **Persistência e SSE**: `lib/db/client.ts` usa `Pool` do `@neondatabase/serverless` (suporta `db.transaction` e `.for("update")`). Reusar padrões de `lib/server/campaign/store.ts`, `lib/server/version-stream.ts` e `app/api/coop/*`, mas com **intervalo adaptativo no SSE** (ex.: 1s em combate ativo, 3–5s em cena exploratória/pausa) para controlar custo de queries no Neon em sessões online de 3–5 horas.
- **Legado (`dvinte-server` / `dvinte-web`)**: referências conceituais valiosas em `GmTools` (painel de ajuste rápido de PV), `MonsterCreate` (criação/customização de monstros), `PlaySidebar` (testes de resistência, dados genéricos, bate-papo), `PlayMobile` (fluxo otimizado para celular em bottom sheets) e `CharacterToken` (camada `public | gm`). Importação de dados legados permanece fora do MVP.

---

## 3. Jornada e interface (online: PC e celular)

1. **Criação da campanha**: nome, descrição pública, notas privadas do mestre e configuração inicial da mesa (ex.: visibilidade de PV de inimigos, política de rolagens). Criador é owner/GM e não seleciona herói. Lista separa “Minhas mesas como mestre” e “Como jogador”, com último checkpoint, convite pendente e retomar. Arquivar é reversível; sem delete cascata na UI inicial.
2. **Convite e entrada online (PC/celular)**: link opaco expirável/revogável, login obrigatório, aceite via POST idempotente. Antes do aceite, mostrar apenas nome da mesa e papel autorizado; token inválido não vaza título nem descrição. Jogador vincula cópia (snapshot) de herói existente da conta ou cria herói dedicado à mesa (`gm_hero`), preservando **`HeroVitals`** (`currentHp`, `conditions`, `activeEffects`) entre sessões e cenas. Edição de ficha/equipamento só entre encontros com aprovação/log, nunca no meio da luta. Reentrada não duplica personagem; jogador só move e age no próprio herói.
3. **Biblioteca de Vilões e Monstros da Campanha (`gm_creature`)**:
   - **Monstro do Bestiário (SRD)**: escolha direta dentre as 681 criaturas, exibindo `ND`, `supportStatus` (`executável / parcial / pendente`), badges de habilidades e prévia do token 3D.
   - **Monstro Customizado / Reskin**: clonar qualquer criatura do SRD (ou variante de ND baseada nas fórmulas de `adaptive.ts`) e editar nome, aparência/token 3D, PV, CA, atributos, bônus de ataque/dano, armas/alcance, perfil tático (`pack`, `brute`, `skirmisher`, `controller`, `caster`, `soldier`, `mindless`) e notas privadas — impedindo que jogadores veteranos reconheçam a ficha pelo nome.
   - **Vilão com Ficha de Classe (`CharacterBuild`)**: criar ou importar uma ficha completa (raça, classe, nível 1–20, talentos, magias, armas/armadura/itens) usando o Wizard/Partida Rápida do DVinte e salvá-la na biblioteca da campanha como **Vilão (inimigo)** ou **NPC Aliado**, instanciada no combate via `combatantFromBuild` com `team: "monsters"` ou `"party"`.
4. **Preparação do encontro e Ensaio (Dry-run)**:
   - Nome, objetivo, mapa preset (**incluindo presets 3D de Valdória, Acampamento e Arena Vertical**), composição misturando monstros do SRD, monstros customizados e vilões com ficha de classe (cada unidade independente com nome, posição inicial, lado, modo `manual | automatico`, e marcador `visivel | oculto/reforco`), notas privadas e descrição pública.
   - Validar spawn (limites, paredes, altura/apoio, footprint, sobreposição).
   - **Ensaio / Simulação (Dry-run)**: botão “Testar encontro” abre um combate descartável isolado (em memória/preview sem gravar na sessão nem alterar `HeroVitals`/XP) contra uma cópia do grupo atual da campanha, permitindo ao mestre testar os primeiros turnos com a IA antes da mesa real.
   - Separar claramente **Rascunho editável** → **Publicar revisão imutável** → **Abrir sessão** → **Iniciar iniciativa**. Editar rascunho nunca altera combate em andamento.
5. **Cena 3D Exploratória, Soundboard e Transição para Combate**:
   - Antes ou entre lutas, a sessão pode estar em **Cena 3D** (`TableSceneState`): cada jogador posiciona seu herói no mapa (PC ou toque no celular) e define postura (`De guarda`, `Acordado`, `Dormindo`).
   - O mestre controla o **Soundboard** (loops de atmosfera sincronizados para a mesa + 48 efeitos em 7 categorias com origem espacial/pan estéreo) e pode disparar **Estímulos de Percepção** (som, vulto translúcido, arbusto mexendo) filtrados por audiência (`Só vigia`, `Acordados`, `Todos`, heróis específicos ou raio).
   - Jogadores elegíveis recebem apenas o sinal efêmero (sem nome interno, sem CD, sem monstro) e podem declarar percepção + rolar Ouvir/Observar/Procurar (`resolveScenePerceptionCheck`) com feedback no `DiceResultCard`.
   - Com um clique, o mestre **transiciona a Cena para Encontro publicado** no mesmo mapa, herdando posições, `facing`, condição `prone` para quem dormia e `HeroVitals` atuais.
6. **Durante o combate (PC e celular)**:
   - **Visão do Mestre (desktop/tablet)**: tabuleiro 3D com PV numérico de todos os tokens, barra de iniciativa, fila `manual / automatico` por unidade, ações legais do ator atual, botões explícitos **“Assumir”**, **“Rodar 1 ação IA”**, **“Rodar turno IA”**, **Intervenção do Mestre** e **Pedidos de Teste / Rolagem livre**.
   - **Visão do Jogador (PC e mobile 390px)**: tabuleiro 3D limpo + bottom sheet / barra de ações táticas otimizada para toque (inspirada no `PlayMobile`), mostrando apenas seu herói, dados públicos autorizados, ações legais no próprio turno, prompt de AoO/save quando acionado e histórico/log público (`DiceResultCard` / `DiceResultLine`). Nunca recebe o JSON mestre completo.
   - Trocar inimigo entre `manual` e `automatico` vale a partir da próxima ação confirmada e nunca interrompe ação já registrada. GM pode avançar turno de jogador ausente com razão registrada no log, sem se passar pelo jogador.
7. **Intervenção do Mestre e Rolagens/Testes ad-hoc (já no P1)**:
   - **Intervenção do Mestre** (ação separada e auditada, nunca fingindo ação comum do motor): ajustar PV (`+/-` ou valor exato), aplicar/remover condições e `ActiveEffect`, reposicionar token em célula válida (limpando `holds` inválidos), alterar iniciativa ou encerrar/reabrir combate — bloqueada apenas durante resolução atômica de reação (`pendingAoo`/`pendingCheck`).
   - **Testes e Rolagens livres**: o mestre pode rolar dados genéricos (público ou secreto em P2) ou **pedir teste de Resistência (Fort/Ref/Vont) ou Perícia (Ouvir, Observar, Procurar, Sentir Motivação, etc.)** para 1 ou mais heróis usando `lib/rules/checks.ts`, com resultado exibido no `DiceResultCard` e impacto opcional em `HeroVitals`.
8. **Pausa e retomada**:
   - Pausa trava comandos de combate, congela prazos lógicos (`remainingMs`) e invalida qualquer avanço pendente por revisão; nem refresh, nem reconexão, nem GET podem avançar turno ou disparar IA.
   - GM offline no MVP não executa IA sozinho; jogadores veem “O mestre pausou / voltará em breve”.
   - Reconectar restaura turno, reações pendentes, loops de ambiente ativos, mapa, `HeroVitals` e revisão sem re-animar histórico antigo (`OnlinePresentationCursor`) nem reexecutar estímulos efêmeros expirados (TTL). Retomar exige comando explícito do GM.
9. **Ferramentas avançadas de direção (P2) e Editor livre / Progressão (P3)**:
   - **P2**: Reforços ocultos/ondas com revelação em pausa ou próxima rodada (validação de espaço + entrada na iniciativa), camadas secretas (tokens/notas GM-only), rolagens secretas com opção posterior “Revelar resultado”, modo **“Ver como jogador”** usando o mesmo DTO/policy real do jogador, NPCs neutros/aliados fora da estrutura binária, `pendingCheck` interativo (integrado ao P2 de `testes-resistencias-e-opostos.md`), autoplay contínuo opcional com botão de freio/pausa e recuperação de mestre ausente/co-GM.
   - **P3**: Editor livre de tiles/props/altura (`TerrainLayout` com validação `validateTerrainLayout` e vínculo explícito prop↔geometria), edição de terreno em pausa com transação auditada, fog of war por equipe/visão calculado no servidor, recompensas dedicadas da campanha (`gm_settlement`, XP/loot idempotente com opt-in por destinatário elegível e sem escrita na ficha global).

---

## 4. Dificuldade para mesas experientes

Calcular **estimativa advisory**, nunca reescalar monstros ou inflar PV/dano secretamente.
- Usar `crPower` e `combinedEl` do catálogo SRD (`lib/data/srd`) tanto para monstros SRD quanto para monstros customizados (ND definido pelo mestre) e vilões com ficha de classe (ND ≈ nível de classe no SRD 3.5).
- Exibir: nível e tamanho do grupo elegível, potência total, NE combinado e diferença em relação ao nível do grupo.
- Exibir **avisos táticos independentes** (especialmente úteis para jogadores veteranos):
  - Economia de ações (quantidade de inimigos/turnos por rodada, separando ondas de reforço);
  - Terreno e verticalidade (arqueiros/conjuradores em elevação, cobertura, gargalos);
  - Capacidades especiais (`voo`, `agarrar/constrição`, `paralisia/save-effect`, `dano em área`, `RD/RM`, conjuradores);
  - **Transparência de motor**: alertar se alguma criatura escolhida tem habilidades `partial` ou `pending` no catálogo (`supportStatus`) que exigirão arbitragem manual do GM.
- Se não houver ND confiável em alguma unidade customizada, mostrar “estimativa incompleta” em vez de tratar como zero silencioso.
- Fixar revisão, composição, `rulesVersion: "checks-v3"`, `catalogRevision`, RNG e grupo ao iniciar; revanche/ensaio usa nova seed explícita.

---

## 5. Modelo de dados, API, concorrência e segurança

### 5.1 Schema aditivo em `lib/db/schema/gm-campaigns.ts`

Começar com um núcleo enxuto em P0–P1 e expandir aditivamente em P2–P3 (migrations Drizzle a partir da próxima livre após `0008_lobby_presence.sql`, sem reutilizar IDs nem alterar tabelas existentes):

- **Núcleo P0–P1 (7 tabelas):**
  1. `gm_campaign`: dono (`ownerId`), título, descrição pública, notas privadas (objeto/campo separado nunca projetado ao jogador), configurações de mesa (`settings`), status (`draft | active | archived`), revisão de metadados.
  2. `gm_member`: `(campaignId, userId)` único, papel (`gm | player`), status (`active | revoked`), alias, presença (`lastSeenAt`).
  3. `gm_invite`: hash/digest do token opaco, escopo, expiração, revogação, uso/aceite.
  4. `gm_hero`: dono (`ownerId`), `sourceCharacterId` opcional, ficha versionada (`CharacterBuild` snapshot dedicado à mesa), **`vitals` (`HeroVitals`: PV atual, condições, `activeEffects`)**, progressão dedicada da mesa.
  5. `gm_creature`: biblioteca da campanha — suporta `kind: "monster-override" | "npc-class"`, template SRD base opcional, `buildSnapshot` (`CharacterBuild`) ou `monsterOverride` (PV, CA, ataques, perfil tático, ND, token 3D), visibilidade padrão e notas privadas do GM.
  6. `gm_encounter`: modelos e revisões publicadas (`draftSpec` editável + `publishedRevision` / histórico imutável em `gm_encounter_revision` quando publicado — mapa/preset, unidades referenciando SRD ou `gm_creature`, posições, modo `manual | auto`, ondas/notas privadas).
  7. `gm_session` + `gm_encounter_run` + `gm_command` + `gm_event`:
     - `gm_session`: estado (`scene | combat | paused | closed`), estado da **Cena 3D** (`TableSceneState` + `activeAmbientLoops`), ponteiro para encontro ativo, checkpoints/datas.
     - `gm_encounter_run`: vínculo sessão + revisão publicada, snapshot completo do `CombatState` (`checks-v3`), mapa de controle por unidade (`unitControl: Record<string, "manual" | "auto">`), metadados privados de unidades ocultas/reforços, envelope de relógio/pausa (`deadlineAt`, `remainingMs`, `pausedAt`), revisão monotônica.
     - `gm_command`: `(scopeId, actorId, idempotencyKey)` único, `expectedRevision`, hash do payload, recibo projetado.
     - `gm_event`: feed ordenado com `visibility: "public" | "actor-private" | "gm-secret"`, `audienceUserIds?`, tipo (`combat | scene | cue | check | gm-override | system`), payload validado via Zod.
- **Expansão P3:** `gm_settlement` (e entradas por personagem) para liquidação idempotente de XP/loot dedicada à mesa.

Todas as cargas JSONB têm schema versionado (`schemaVersion`) validado com Zod + limite de tamanho antes de persistir/materializar.

### 5.2 Rotas e camada de servidor

- **Rotas API** (`lib/server/gm-campaign/{api,policy,store,projection,commands}.ts` + regras puras em `lib/game/gm-campaign/`):
  - `/api/mesa` (listar/criar campanhas)
  - `/api/mesa/[campaignId]` (metadados, membros, arquivar)
  - `/api/mesa/[campaignId]/invites` (criar/revogar; aceite autenticado via POST)
  - `/api/mesa/[campaignId]/creatures` (CRUD de vilões com ficha de classe e monstros customizados)
  - `/api/mesa/[campaignId]/encontros` (rascunhos, publicar revisão, dry-run/validação)
  - `/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot` (projeção específica do viewer — `?viewAs=player` permitido apenas ao GM)
  - `/api/mesa/[campaignId]/sessoes/[sessionId]/commands` (comandos tipados de Cena, Soundboard/Cue, Combate, IA, Intervenção GM, Testes e Pausa)
  - `/api/mesa/[campaignId]/sessoes/[sessionId]/stream` (SSE com sinalização de revisão + sinal efêmero de cue filtrado por audiência)
- **ACL mandatória no handler e no domínio**: nunca confiar no cookie da página (`proxy.ts` é apenas conveniência de UX) nem em `actorId` vindo do cliente.

| Ação | Owner/GM | Jogador |
|---|---|---|
| Ler snapshot / abrir SSE | Completo + simulação “Ver como jogador” | Apenas projeção allowlist do membro |
| Gerenciar convites, vilões/monstros, encontros e sessão | Sim | Não |
| Cena 3D: mover herói e mudar postura (`watch/awake/sleeping`) | Qualquer herói (override) ou cena | Apenas o próprio herói |
| Cena 3D: Soundboard, loops e disparar estímulo de percepção | Sim | Não (apenas declara percepção / rola teste elegível) |
| Combate: turno e reação (`pendingAoo`/`pendingCheck`) de herói | Apenas via Intervenção explícita auditada | Apenas seu próprio herói |
| Combate: turno manual de monstro/vilão ou alternar `manual/auto` | Sim (na revisão atual) | Não |
| Intervenção GM (PV/condição/posição/iniciativa), rolagem secreta, encerrar/liquidar | Sim, com razão e auditoria | Não (somente rolagem pública/teste pedido) |

### 5.3 Concorrência, RNG, IA e Projeção Anti-Vazamento

- **Transações e idempotência**: GET nunca muta estado. Todo POST exige sessão verificada, origem válida, Zod, `expectedRevision` e `idempotencyKey`. Em `db.transaction`, validar membership/ACL e cadeia `campaign → session → run`, travar linha com `FOR UPDATE`, verificar duplicata (mesmo payload devolve recibo já projetado; payload divergente retorna 409), checar revisão (409 com revisão pública sem vazar segredos), aplicar comando, gravar snapshot/evento/recibo atomicamente.
- **RNG e auditoria**: persistir `seed`, `rngState`, `rulesVersion: "checks-v3"`, `catalogRevision`, ação validada e `CheckOutcome` na mesma transação. Dado secreto é gerado apenas no servidor; nunca enviar `seed` nem `rngState` no DTO do jogador.
- **Coordenação da IA**:
  - **P0–P1**: acionamento explícito pelo GM — **“Rodar 1 ação IA”** ou **“Rodar turno da unidade IA”** (cada clique é um comando idempotente com `expectedRevision`, parando imediatamente em `pendingAoo`, `pendingCheck` ou pausa).
  - **P2**: autoplay contínuo opcional por revisão com lease/lock, limite de passos por ciclo, verificação de mestre online e interrupção imediata se houver reação humana, pausa ou mudança para `manual`. Renderização, GET, SSE e reconexão nunca avançam o motor.
- **Projeção por allowlist (anti-metagaming)**:
  - DTOs distintos em runtime (`GmSessionSnapshot` vs `PlayerSessionSnapshot`).
  - Para jogadores: omitir completamente unidades ocultas/reforços (ids, posições, assets, iniciativa, PV, alcance, logs), notas do GM, `labelInternal` e `baseDc` de cues de percepção, rolagens secretas e `seed`/`rngState`.
  - Redação não pode deixar buracos de índice/ordem global ou lacunas de revisão que revelem eventos secretos.
  - **Cues efêmeros (Som/Vulto)**: projetar no servidor via `projectCueForViewer` com TTL curto — jogador dormindo ou fora da audiência nunca recebe o payload nem no SSE nem no snapshot; recarregar a página não repete o som/vulto expirado.
  - Proibir cache compartilhado/ISR (`Cache-Control: private, no-store`); não pré-carregar assets de monstros ocultos; não vazar em RSC/SSR, erros ou telemetria.
  - Revogar convite ou membro derruba imediatamente o acesso a snapshot e SSE na próxima revalidação.

---

## 6. Fases de entrega (reordenadas para valor real na mesa)

1. **P0 · Fundação de motor, render e projeção segura (~5–7 dias úteis)**
   - Ajustes cirúrgicos no motor: `shouldPromptAoo` e `revealHpInLog` em `engine.ts` (desacoplados de `ownerId`), `endPolicy: "manual-gm"`, `stepAiAction` agnóstico de time em `tactics.ts`.
   - Adaptação de contrato no `BoardScene` (`ViewerBoardState` + `showEnemyHpNumbers` configurável por viewer + validação de que o cliente do jogador não precisa de stats/unidades secretas para renderizar e jogar).
   - Flag server-side `GM_CAMPAIGN_ENABLED` (desligada por padrão), exclusão de `/mesa/acampamento` no `proxy.ts`, schema inicial (migrations aditivas), criação de campanha (GM sem herói), convite básico e prova vertical com 1 mapa plano, 1 herói online, 1 unidade manual e 1 unidade automática, pausa/retoma e testes negativos de projeção (sem vazamento no JSON/SSR/SSE).

2. **P1 · MVP jogável na primeira mesa online PC + celular (~10–14 dias úteis)**
   - **Campanha e convites**: CRUD de campanha, link de convite expirável/revogável, entrada online com herói da conta (snapshot) ou criado na mesa, persistência de **`HeroVitals`** entre encontros e sessões.
   - **Biblioteca de Vilões e Monstros (`gm_creature`)**:
     - Escolha do bestiário SRD com selos `supportStatus` e `tokenStatus`;
     - **Vilões com ficha de classe (`CharacterBuild`)** usando Wizard/Partida Rápida como inimigo ou aliado;
     - **Edição rápida / reskin de monstro SRD** (nome, token, PV, CA, ataques, perfil tático, ND).
   - **Montador de encontros + Ensaio**:
     - Seleção dentre os **presets prontos já existentes** (Valdória, Arena, Acampamento e **Arena Vertical** com patamares/rampa/torre);
     - Posicionamento no grid com validação de `terrain.ts`, escolha `manual | automatico` por unidade, calculadora advisory de NE/ND + avisos táticos;
     - **Botão “Testar encontro (Dry-run)”** contra cópia do grupo sem persistir.
   - **Sessão ao vivo (PC + Mobile 390px)**:
     - **Cena 3D pré-combate** sincronizada online (`TableSceneState`: formação, vigia/acordado/dormindo, Soundboard de 48 sons e estímulos de percepção filtrados por audiência + transição direta para combate herdando posições, `prone` e `HeroVitals`);
     - **Combate tático híbrido (`checks-v3`)**: cada jogador age no próprio herói (UI mobile-friendly em 390px), GM pilota unidades manuais ou aciona “1 ação IA / Turno IA”, `DiceResultCard` exibindo `CheckOutcome` completos;
     - **Intervenção básica do GM** (ajustar PV, condição/`ActiveEffect`, mover token, encerrar batalha) + **Testes ad-hoc / Pedir teste de Resistência ou Perícia** via `lib/rules/checks.ts`;
     - Pausa/retomada entre dias sem perder estado; SSE adaptativo.

3. **P2 · Direção avançada, sigilo e interatividade online (~7–10 dias úteis)**
   - Reforços/ondas ocultas com revelação controlada e entrada na iniciativa; tokens na camada GM (invisíveis ao jogador até revelação); rolagens secretas com opção “Revelar resultado”; modo **“Ver como jogador”** usando DTO real do jogador.
   - Integração do P2 de [testes-resistencias-e-opostos.md](./testes-resistencias-e-opostos.md): fila `pendingCheck` (mutuamente exclusiva com `pendingAoo`), `CheckContinuation` para magias/armadilhas de área e relógio congelável na pausa.
   - NPCs neutros (fora do binário `party | monsters`), autoplay contínuo opcional com botão de freio/pausa, recuperação de GM ausente / co-GM.
   - Entrega de sigilo/camadas condicionada a testes automatizados de rede/SSE/SSR (não apenas visual).

4. **P3 · Editor livre de mapas e progressão dedicada (~7–12 dias úteis)**
   - Editor livre de tiles, paredes, props com vínculo explícito a `TerrainLayout` (superfícies, rampas, patamares, escalada) e edição de terreno durante pausa com validação de apoio/rotas.
   - Fog of war por equipe/visão calculado no servidor.
   - Liquidação de XP e loot dedicada à mesa (`gm_settlement`, idempotente, opt-in por elegível, sem escrita na ficha global).
   - Fora do escopo até decisão própria: importação de mesas legadas do `dvinte-server`, upload arbitrário de mapas, campanhas públicas e replay cinematográfico.

---

## 7. Aceite operacional, testes e rollout

- **Fluxo completo de mesa (PC + celular 390px)**:
  - GM cria mesa sem herói, cria 1 **Vilão com ficha de classe** e 1 **monstro customizado**, monta encontro no preset vertical e roda um **Dry-run** (sem sujar a campanha).
  - Jogadores A (desktop) e B (mobile 390px) aceitam convite, posicionam heróis na Cena 3D de acampamento (A de vigia, B dormindo).
  - GM dispara som de percepção filtrado para `watch_only`: apenas A recebe o sinal/áudio; B não recebe nem no payload/SSE nem ao dar F5.
  - GM transiciona para combate: posições, `facing`, `prone` de B e `HeroVitals` são preservados; GM alterna unidade de `manual` → `automatico`, executa ação da IA, volta para `manual` e usa Intervenção do GM para aplicar dano ambiental/condição.
  - Ao cair o último inimigo visível em encontro `manual-gm`, o combate **não** encerra sozinho até o GM confirmar o desfecho.
  - Pausa congela tudo; retomar horas depois em navegador novo preserva turno, reações, `HeroVitals`, `ActiveEffect` e log; refresh não avança turno nem repete cues expirados.
- **Motor e concorrência**:
  - Testar AoO de monstro manual (pausa para GM sem vazar PV no log público), AoO de herói (pausa para o jogador dono), `checks-v3` (Paralisia, 1/20 naturais, Cura CD 15), corrida entre 2 abas do GM ou clique duplo (apenas 1 revisão vence; 409 limpo).
  - Garantir zero regressão em `/campaign`, `/lobby/campanhas`, `/arena/local`, `/arena/[id]` e `/mesa/acampamento`.
- **Auditoria negativa de vazamento (obrigatória)**:
  - Jogador revogado perde snapshot e SSE; jogador não acessa rotas GM nem age por outro herói; ID de outra campanha retorna 404/403.
  - Inspecionar SSR/RSC, respostas JSON, SSE e logs buscando: unidade oculta/reforço, asset privado, notas do GM, `labelInternal`/`baseDc` de estímulo, rolagem secreta e `seed`/`rngState`.
- **Verificação e deploy não destrutivo**:
  - Vitest (unitário + integração PostgreSQL descartável testando migrate do zero e upgrade sobre `0008`), ESLint nos arquivos novos/tocados, `tsc`, build Turbopack e E2E com contextos separados (GM desktop + jogadores desktop/390px).
  - Migration exclusivamente aditiva e executada explicitamente antes de ativar a flag `GM_CAMPAIGN_ENABLED` (piloto por allowlist). Rollback desliga a flag e preserva todas as tabelas/saves, sem down/drop.
- **Defaults iniciais do piloto** (podem virar toggles por mesa depois):
  - Mesa privada (até 6 jogadores + 1 GM, sem co-GM no P1);
  - Heróis por snapshot dedicado (`gm_hero`) com `HeroVitals` persistentes e sem alteração na ficha global da conta;
  - PV de inimigos exibido em faixas qualitativas para jogadores e numérico para o GM;
  - Saves passivos em combate automáticos em P1 (prompt interativo `pendingCheck` entra em P2);
  - IA acionada por comando explícito do GM em P1 (autoplay contínuo com freio entra em P2).
