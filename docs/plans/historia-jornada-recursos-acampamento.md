# DVinte — Jornada contínua: recursos, exploração e acampamento

**26/12/2026 · checkpoint integrado e autorizado para publicação · QA final b0fc873 sobre 22d9a191. Plano ativo somente para limites e piloto humano.**
Modo História de Valdória, solo e cooperativo. Complemento de
[Valdória viva V3](modo-aventura-experiencia-v3.md), não um segundo motor.
Arena Local/Online/PvP, Treino Tático e Campanha do Mestre permanecem separados.
Objetivo de Rogério: após vencer uma luta com Gunther em 2/121 PV, a próxima
decisão deve importar. O grupo administra o que sobrou, decide seguir ou
acampar, prepara magias e assume risco de uma noite interrompida.

## 1. Diagnóstico confirmado na base

- `lib/campaign/journey.ts:updateJourneyCombat` registra XP, loot, itens usados,
  companions e resumo; não consolida os vitais dos heróis ao terminar o encontro.
  `lib/campaign/storage.ts:recordChapterVictory` tem a mesma lacuna no caminho
  legado. Logo, ao reconstruir o combatente, `partyVitals` pode estar ausente ou
  desatualizado, apesar de o último combate ter os PV corretos.
- `lib/campaign/encounter.ts:buildCampaignChapterCombat` reconstrói
  combatantFromBuild e o comentário explicita que recursos diários renascem
  por encontro; metamagia e expulsão são restringidas por isso. Há ainda fallback
  que deixa um herói com 1 PV quando todos estão caídos; remover no novo modo,
  não inventar ressurreição. `partyVitals` já cobre PV/condições e armadilhas.
- `lib/game/gm-campaign/engine.ts` já serializa e reaplica HeroVitals, ocorrências
  de preparo, slots espontâneos, spellRestEpoch e dailyClassResources. Auditar e
  extrair/reutilizar funções puras e componentes, não transportar permissões/admin
  de GM para a História. `finishChapterScreen` e `finishJourney` já defendem
  que terminar capítulo não equivale a descansar.
- `lib/campaign/camp.ts` e `CampaignCampScene` já têm stances, vigília, formação,
  fogueira, sinais, percepção, plano determinístico salvo e projeção Fog.
  Acampamento atual é cena narrativa declarativa; estender como pausa opcional,
  sem desviar/deletar estágios canônicos ou duplicar eventos.
- `post-combat.ts`, `exploration/resolve.ts`, `PostCombatBar`, `CampaignClient`,
  `lib/server/campaign/{rules,store,input}.ts` são pontos de integração.
  Identificar fluxo compartilhado Solo/Coop e seus adapters. Reusar Ficha Viva,
  grimório, seleção de alvos, cura instantânea, economia e consumo oficiais.

## 2. Loop e UX

Vitória -> liquidar XP e loot exatamente uma vez -> exploração 3D do local e
painel do grupo (PV atual/máximo, slots por classe/círculo, efeitos, recursos
diários, condições e companheiros) -> curar/preparar/procurar/saquear -> escolher
**Seguir missão** ou **Acampar**. Mostrar impacto da escolha: horas estimadas,
local, risco qualitativo, recursos restantes, quem está moribundo e o que pode
ser feito. Não obrigar camp a cada combate; disponibilizar após cada luta,
salvo perigo imediato/impedimento narrativo explicitado; se inseguro, oferecer
recuo a local elegível sem perder progresso, não descanso impossível oculto.
No capítulo final, encerrar conforme história. No Coop, dono age sobre seus
heróis/Dino; líder propõe avanço/acampamento com prontidão de cada jogador e
política de ausente já existente; nada de forçar gasto de outro jogador.
Mobile 390px com painel legível, status e CTA não encobrindo mapa.

## 3. Contrato de persistência e relógio (P0)

- Estender CampaignSaveV1 de forma versionada/retrocompatível, com política
  explícita journeyResourcesVersion (opt-in piloto, novos saves após homologação).
  Usar snapshot canônico por personagem/instância (incl. companion) e
  journeyClock (minutos inteiros desde origem, dia e fase), restEpoch, sequência
  de ações/encounters, revisão, timestamps de jogo, estados de camp e ledger.
  Não usar tempo de parede para expirar buff ao fechar o jogo. Sem avanço se
  inativo/offline, sem avanço duplo em reload.
- Resolver combate -> snapshot de vitais exato: hp e maxHp efetivo (não salvar
  maxHp buffado como base), dano não letal, dano/dreno de atributo, níveis
  negativos, condições persistentes, PV temporário por fonte, activeEffects com
  deadline de tempo ou duração remanescente, forma/limite de forma, usos diários
  (fúria, expulsão, Shape e habilidades), slots preparados com ID da ocorrência,
  nível/lista/domínio/metamagia/Anyspell e espontâneo gastos, cargas de itens,
  inventário consumido, companions e estado morte/estabilização.
  Diferenciar efeitos de combate que expiram de efeitos de mundo válidos;
  não transportar turno, posição, AoO, zona que pertence ao mapa ou cooldown
  exclusivo do combate. Preservar mudanças legítimas de nível sem cura grátis.
- Toda transição usa estado único e resolução idempotente; converter rodadas em
  6s de jogo sem arredondar repetidamente; minutos/horas de exploração,
  deslocamento e preparação compartilham o relógio. Efeitos ancorados a origem,
  concentração, dispel, antimagia, duração, redução/estender/persistente e shape
  delegam ao motor. Não recuperar slots por entrar/sair de mapa, replay, trocar
  modo, refresh ou carregar build global. Build base estável, snapshot isolado
  de campanha, nunca escrever na ficha global nem gm_hero.
- Corrigir os dois caminhos de vitória e defeat/retry explicitamente: derrota
  permite retomar checkpoint pré-luta, incluindo snapshot, relógio, recursos,
  companions e roll ledger, sem reatribuir prêmio já concedido, sem ressuscitar
  um morto entre lutas; nada de checkpoint parcial que permita cura/farm. No
  replay pós-vitória não restaurar recurso. Tratar party completamente caída
  como derrota/resgate legítimo, nunca 1 PV artificial.
- Saves legados: migrar por última evidência autoritativa (último combate válido,
  slots/itens já liquidados, vitais persistidos) e não inventar gastos históricos
  ausentes; registrar baseline desconhecido e estabelecer nova jornada de
  recursos no próximo ponto seguro com informação clara. Testar saves legados
  no meio do combate/cena/camp; rollback de versão não duplica consumos.
  Coop: CAS/revision, transação, idempotência por ação e sessão, autoridade do
  servidor, projeção por viewer/Fog e reconexão. Solo mesma máquina de estados
  persistida local, sem expor segredos no DOM; documentar limite do cliente local.

## 4. Ações fora de combate (P1)

- Botão **Preparar grupo** no pós-combate e exploração: escolher herói e alvo
  próprio/aliado consentido no alcance; conjurar cura/buff legal, poção,
  pergaminho, varinha ou habilidade existente, escolher slots exatos, confirmação
  de gasto, efeito imediato e log. Mostrar apenas ações suportadas; sem ação de
  ataque indevida, sem ignorar alcance/toque/componentes/RM/condições ou recursos.
  Reutilizar motor puro validado/P1A/P1B e conexão ao Grimório; não criar segunda
  implementação de efeitos, nem aceitar aplicação de bônus editada pelo cliente.
- Ramza: curas espontâneas legais, buffs, persistente/estender/DMM consumindo
  tentativas reais (inclusive Nightstick quando automatizado/testado); P2 de
  magias e dados interativos continuam donos dos handlers. Só ativar DMM em
  História após P0 persistência e homologação; preservação 24h e tipo de bônus,
  sem prometer Permanência ou magia indisponível.
- Summit: curar, metamorfose, companheiro, curar Dino/alvos legais; sem restaurar
  cargas de wild shape ou ressuscitar companheiro na troca de cena. Conservar
  mudanças de forma, expiração e equipamentos conforme contrato existente.
- Jogador pode tentar perícias, Percepção, salvar/armadilhas e vigília pelo
  contrato de rolagens interativas aprovado (10s fallback e feedback). Não
  sobrepor o branch de rolagens; interface/adapters preparados para integrar
  quando publicado. Preparação deve ser serializada com escolhas de avanço e
  acampamento; ações não duplicam item/slot/recompensa.

## 5. Descanso e relógio (P2)

Regras 3.5, não confundir com descanso curto/longo 5e. Fonte: SRD 3.5 (2004),
[Injury and Death](https://www.35srd.com/combat../injuryanddeath/),
[Divine Spells](https://www.35srd.com/magic/divinespells/); consultar ainda Arcane
Spells, Heal e condições, confirmar regras no material local antes do código.
- Planejar 8h de repouso efetivo e turnos de vigília com horário; permite mais
  tempo se interrupção/plantão exigir. Cura natural por noite 1 PV/nível; repouso
  completo 24h 2 PV/nível, cuidados de Heal quando legítimos; dano não letal,
  dano de atributo, venenos/doenças e condições seguem regras de tempo próprias.
  Sem limpar morte, maldição, níveis negativos ou condições por conveniência.
  Um guerreiro nv13 2/121 chega a 15/121 após noite normal, se vivo e sem outras
  curas. Prever curas antes/depois e mostrar resultado.
- Arcanos: repouso/preparo legal, limitação de magias recentes; divinos:
  horário diário de oração/meditação e preparo, não tratar como recarga ao dormir.
  Recent casting limit e duração/expiração devem respeitar relógio. Implementar
  janela diária por classe e preparação, sem recarga repetida no mesmo dia;
  gastar/perder recurso entre descanso e preparo é real. Recursos diários
  restaurados exatamente uma vez pelo epoch apropriado, regras por classe.
- Descanso ininterrupto/interrupto: planejar horário, sentinelas, luz, posição,
  ocultação/abrigo; cair em sono, acordar legalmente. Ataque à noite usa os PV e
  slots que restavam, não os que seriam recuperados; só efetivar recuperação
  realmente cumprida após perigo e retomar repouso se permitido. Não permitir
  acampamentos sucessivos sem avanço temporal/riscos/consequências de missão.
  Loot e XP noturnos proporcionais ao encontro, ledger único/no farm; tempo de
  urgência explícito, sem punição arbitrária. Compatibilidade com capítulo 5
  acampamento canônico: folha de rota inviolável, pausa não conta progresso novo.

## 6. Acampamento dinâmico (P3)

Extender CampSceneClient/CampaignCampScene e tabela declarativa de eventos por
bioma/contexto, cenário 3D com imagem realista de fundo, barracas/fogueira,
obstáculos e luz, posições de dormir e vigiar, turnos/noite. Evento e seed
privados no servidor Coop; draw único persistido por campInstanceId calculado
ao confirmar (sem divulgar seed/RNG, resultado oculto até momento correto);
solo persistir resultado e não permitir reroll normal. Chance de acordo com
dificuldade, perigo local, barulho/odor/luz, segurança e planejamento, faixa
inicial de balanceamento autoral: seguro 0–10%, selvagem 20–30%, hostil 35–50%;
separar probabilidade de encontro de tipo/ND e possibilidade de evitá-lo.
Nunca obrigar uma emboscada toda noite. Misturar quietude, narrativa e ameaça;
mostrar risco qualitativo, não resultado. Testes reais de Ouvir/Observar conforme
vigias e percepção, posições de inimigos ocultas até detectadas, surpresa/ordem
de iniciativa conforme motor. Planejamento pode permitir evitar confronto,
negociar, fugir, proteger alguém; vigias não dão sucesso automático.

### Doze encontros noturnos reutilizáveis, com variantes por nível/bioma

| ID sugerido | Cenário e sinal | Dinâmica / alternativas |
|---|---|---|
| camp-wolf-ring | Clareira úmida, uivos à distância | Matilha aproxima pelo perímetro; afastar comida, apagar luz/sair ou defender. |
| camp-goblin-thieves | Estrada em ruínas, mochila mexida | Batedores tentam roubar; flagrar ladino, interceptar fuga, recuperar bens. |
| camp-orc-patrol | Acampamento de estrada e pedras, passos em formação | Patrulha hostil; esconder-se, blefar, negociar ou conter reforços. |
| camp-spider-web | Bosque fechado, fios entre árvores e silêncio | Aranhas usam teias e terreno; cortar rota, resgatar aliado, proteger fogueira. |
| camp-undead-watch | Cemitério/catacumba, raspagem de ossos | Imunidades e escuridão; expulsão legítima, retirada ou combate. |
| camp-bat-roost | Caverna/abrigo, asas no teto | Enxame/creaturas voadoras conforme catálogo; evitar perturbar, proteger lanterna/rota. |
| camp-river-flood | Margem do rio, água subindo | Evacuar equipamentos, socorrer companheiro, cruzar terreno antes que alague; não exigir combate. |
| camp-ruin-sentinel | Ruína de pedra, mecanismo dispara | Vigia/construto guardião; compreender gatilho, interromper ou desviar. |
| camp-travelers | Encruzilhada, viajante pede fogo | Escolha social, rumor, aliado ou ameaça verificada; sem pressupor traição. |
| camp-storm | Encosta, vento e trovões | Abrigo, perícias e tempo extra; proteger mantimentos; possível noite interrompida sem inimigo. |
| camp-predator | Pântano/floresta, rastro junto à água | Predador respeita habitat/alcance; atrair para outro caminho ou defender ferido. |
| camp-cult-watch | Ruínas/Valdória tardia, vozes e luz oculta | Investigação antes de confronto, interromper vigia/ritual, retirada; adaptar à história sem spoiler. |

Todos pilotos originais, não declarar habilidades suportadas sem consultar
bestiário/motor. Planos de encontro ND adaptativo por party/nível/dificuldade,
sem inflar PV arbitrariamente, assets Astra existentes preservados. Criar mapas
com fundos realistas e props coerentes; variantes visuais só se necessário.
Separar desbloqueio de conteúdos por contexto (não lançar morto-vivo em todo
bioma). Desenhar resultado de noite tranquila como evento próprio sem gastar
encontro e rever distribuição após logs de teste. Primeiro 3 protótipos
(lobos, goblins, tempestade), depois restantes 9 em três lotes, capturas visuais.

## 7. Entregas e integração paralela

| Fatia | Entrega | Gate |
|---|---|---|
| A/P0 | Snapshot + relógio + vitória/derrota + transição Solo/Coop | Gunther 2/121 entra próxima cena/combate com 2/121; slots/efeitos/usos e Dino persistem, loot único e legacy preservado. |
| B/P1 | Exploração livre, cura/buffs/consumíveis e pronta escolha de grupo | Curas instantâneas, custos reais, duas classes/domínios, buff 24h, item usado uma vez; owner/co-op e Ficha Viva. |
| C/P2 | Descanso legal, preparação, tempo e recuperação explícita | 13 PV noite de nv13, recarga por classe/epoch, interrupção sem benefício prematuro, nenhum reset repetido. |
| D/P3 | Camp opcional e três eventos verticais | Percepção/visão, dormir/vigiar, draw único, combate surpresa/alternativa, duas contas. |
| E | Demais 9 encontros + balanceamento visual | 12 fichas/mapas com fundos, ND/rotas, modos e acessibilidade, narrativa sem spoiler. |
| F | Homologação integral | Solo/Coop desktop 1280/390 reais; todos caminhos e saves; tests full/PG descartável/TS/lint/build; plano atualizado, publicação incremental autorizada. |

A pode começar já em árvore isolada, privilegiando lib/campaign, adapters e
testes; P2 magias, rolagens interativas e MCP economia estão em andamento em
branches próprias. Não editar árvores deles, nem reimplementar motor; coordenar
integração de contratos conforme cada SHA publicado, não sobrescrever arte Codex.
Desenvolver B–E em sequência na árvore; preparar conteúdo opcional independente
do motor, integrar quando A–C passam. Sem publicar ou migrar produção sem
revisão; piloto/versão reversível, preservar Arena, campanhas GM e saves dos
jogadores. Após cada checkpoint, registrar matriz honesta do que é funcional,
o que é referência e o que depende de outro lote.

## 8. Gates de regressão que não podem faltar

- Testes puro/reload/CAS/transaction replay: derrota, vitória duplicada,
  alteração de nível, migração legado, 2 PV do lvl13, negativo/estabilizado/morto,
  efeito por fonte e duração, slots multiclasses/domain/Anyspell, DMM tentativas,
  forma selvagem, companion e fuga/mitigação. Consumir poção e loot uma vez,
  mesmo após reentrar em cena. Não usar DB real.
- Dois usuários Coop: dono/companheiro, proposta/consentimento de avanço,
  desconexão em vigília, late join só entre encontros e sem prêmio retroativo,
  clique concorrente, rest idempotente, RNG não exposto em área oculta,
  falha de rede/retomada; sem alteração global/gm_hero. Não deixar ausência
  travar indefinidamente quando política autoriza fallback.
- Chrome real 1280 e390, solo/coop: campanha 2 com Gunther+Summit+Dino+Ramza,
  vitória com Gunther 2 PV -> cura/buff/consumo -> seguir ferido -> camp
  interrompido -> acordar -> vitória -> repouso válido -> preparo -> próxima
  batalha. Capturas de banner/UI, relógio, Ficha Viva e log. Provar cenário
  tranquilo, social e combate; reload nunca troca evento. Regressão dos
  12 capítulos, mapas, recompensas, Arena, Treino, Mesa e grimório.
- Gate cada fatia: suites focais/full, PG descartável quando necessário, TSC,
  lint, build, realease note e QA visual; indicação de limitações antes de
  solicitar autorização de deploy. Nenhuma ficha real deve participar dos
  testes ou ser alterada no processo.

## 9. Registro de execução, checkpoints locais e matriz honesta (2026-12-26)

Executado integralmente na worktree isolada
`dvinte-historia-jornada-recursos-2612` (`feat/historia-jornada-recursos-2612`,
base `b66dd2c94e7f2aaf91a95643c287bb66d709e380`), sem tocar `main`, árvores P2
irmãs, banco real ou fichas de jogadores, e sem push/deploy.

### Checkpoints locais

| Fatia | Commit local | Escopo entregue |
|---|---|---|
| A/P0 | `8f601cca` | Snapshot canônico (`journey-resources.ts`), relógio exato em segundos, vitória/derrota/retry/Co-op idempotente com CAS/revision, preservação de PV/slots/recursos diários/efeitos/consumíveis/Dino e migração de saves legados. |
| B/P1 | `92f0ca75` | Preparação livre fora de combate (`out-of-combat.ts`) delegada ao motor canônico (`applyAction`/`getLegalActions`), confirmação de gasto, Forma Selvagem, `PartyResourcesPanel` (Solo + Co-op) e Ficha Viva somente leitura. |
| C/P2 | `04cf4b9d` | Descanso D&D 3.5 (`rest.ts`): noite 8h (`1 PV/nv`), repouso 24h (`2 PV/nv`), Cuidados Prolongados (`Cura CD 15`), recarga arcana/divina/diária por epoch, limite das últimas 8h (`Recent Casting Limit`), interrupção sem benefício prematuro e descanso natural do companheiro animal. |
| D/P3 | `64dbc1dd` | Acampamento dinâmico opcional (`dynamic-camp.ts`, `DynamicCampPanel.tsx`), sorteio oculto único por instância, risco qualitativo, vigília (Ouvir/Observar), combate noturno com PV pré-descanso, política de prontidão/ausência Co-op (`45s`), preservação do `bridge-camp` canônico do Cap. 5 e 3 protótipos verticais (`camp-wolf-ring`, `camp-goblin-thieves`, `camp-storm`). |
| E | `93dceaa3` | Catálogo completo dos 12 encontros noturnos reutilizáveis (`dynamic-camp-catalog.ts`), gating por bioma/capítulo, fundos reais validados em disco, tokens adaptativos validados e testes de variante social/ambiental/combate. |
| F | Checkpoint final nesta branch | Homologação completa: expansão dos testes Co-op em Postgres descartável, correções estritas de TypeScript, limpeza do log fora de combate, acessibilidade de formulário do acampamento, QA real no Chrome `1280×800` e `390×844` com dados sintéticos e atualização deste plano. |

### Matriz honesta (funcional × referência × dependência de lote irmão)

| Capacidade | Status | Observação honesta |
|---|---|---|
| Snapshot canônico PV/slots/preparo/recursos/efeitos/consumíveis/Dino/relógio | **Funcional** | Validado em Solo, reload F5, retry e Co-op (CAS + Postgres descartável). Gunther `2/111` entra na próxima cena/combate sem reset nem ressurreição artificial a `1 PV`. |
| Preparação fora de combate (curas, buffs de cena aprovados, conversão espontânea de clérigo, poções/pergaminhos/varinhas, Forma Selvagem, Dino) | **Funcional** | Delegado a `applyAction`/`getLegalActions` sem reimplementar o motor; owner ACL validado no Co-op. |
| Descanso D&D 3.5 (8h / 24h / Cuidados Prolongados / recarga arcana e divina / janela 8h / interrupção) | **Funcional** | Validado por testes unitários e no Chrome real (`Gunther 10 → 23/111 (+13)` em 8h, não cura cheia). |
| Acampamento dinâmico opcional + 12 encontros noturnos com bioma/nível/risco/draw único | **Funcional** | Todos os 12 IDs do plano com fundos reais em `public/maps/`, tokens GLB validados e redação de `secretDraw`/`seed` no Co-op. |
| Magias com componente material caro (`restoration` etc.) e Metamagia Divina (`DMM`) no Modo História | **Bloqueado deliberadamente** | `divineMetamagicFeatId` permanece desabilitado no Modo História e magias sem suporte/economia ficam visíveis com bloqueio explícito até convergência dos lotes P2 Magias e Economia. |
| Rolagem interativa 3D para testes de vigília / Cuidados Prolongados | **Hook/Adapter pronto (depende de P2 Rolagens)** | `rest.ts` (`healRollD20Override`) e `dynamic-camp.ts` (`d20Override`) já expõem adapters puros para acoplar rolagem interativa sem reescrever regras quando o lote P2 Rolagens convergir. |
| Limitações conhecidas de UI pré-existentes fora de escopo | **Documentado** | No HUD 3D da Arena (`1280×800`), o botão flutuante `Dano` sobrepõe parcialmente a coluna de Iniciativa e a aba Mochila da `CharacterSheet` exibe slugs brutos de itens; ambos pertencem aos componentes pré-existentes de Arena/Ficha e não foram alterados para preservar escopo. |

### Evidências dos gates (Fatia F)

- **Vitest campanha/regras/GM**: `54/54` arquivos (`306/306` testes) e pós-polimento `36/36` arquivos de campanha/UI (`201/201` testes) em verde.
- **Vitest regressão Arena/Treino/PvP/Loja/Ficha/Mesa GM**: `67/67` arquivos (`397/397` testes) em verde.
- **PostgreSQL descartável local** (`initdb` + `drizzle-kit migrate`): `journey-resources-db.test.ts` + `story-companions-db.test.ts` — `2/2` arquivos (`5/5` testes) em verde, provando CAS/revision, owner ACL, fallback de ausência `45s`, redação de `secretDraw`/`seed` e isolamento das fichas globais.
- **Estático & Build**: `npx tsc --noEmit` (`0` erros), `npm run lint` (`0` erros; `0` warnings nos arquivos desta branch) e `npm run build` concluído com sucesso.
- **Chrome real (`1280×800` e `390×844`)** em `/campaign` com saves sintéticos (`Gunther 2/111`, `Ramza 92/110`, `Summit 85/97`, `Dino 22/34`, `Dia 1 · 22:00`):
  - `0` erros de console, `0` requisições HTTP `>= 400`, `0` imagens quebradas, `0px` de overflow horizontal em `390×844` (`scrollWidth === 390`).
  - Fluxo completo comprovado em navegador real: `2/111 PV` → Ficha Viva read-only → beber poção (`2 → 10/111`, consumíveis `2 → 1`) → reload F5 idêntico → planejar e confirmar acampamento (`11h`, `10 → 23/111 (+13)`, `Dino 22 → 26/34`) → reload F5 preservando `campInstanceId`/`seed`/`rollPercent` sem reroll → iniciar combate 3D do Cap. 2 entrando com **Gunther `23/111 PV`** (sem reset para `111`).

---

## 10. Remediação da revisão independente NO-GO (`9c55e5bc` → `fix/historia-jornada-recursos-revisao-2612`)

Executado integralmente na nova worktree isolada
`dvinte-jornada-revisao-fix-2612` (`fix/historia-jornada-recursos-revisao-2612`),
criada a partir de `origin/main` (`5184a4f4117d4b33e477fc2a127f175d8298e832`, com
P1B, rolagens humanas publicadas `3156adc9`, Dino, economia MCP, quiz de
percepção embaralhado `44240c48`, legendas legíveis `fbd45737` e overlay do
grimório `5184a4f4`), fazendo cherry-pick exclusivo das 7 fatias da Jornada e
preservando intactas `main` e a worktree fonte `9c55e5bc`.

### Correções dos 9 achados de `repro-9.patch` + contratos evoluídos

1. **Bloqueio durante combate noturno / incidente de acampamento (`#1` e `#2`)**:
   - `canPreparePartyOutOfCombat` (`out-of-combat.ts`) bloqueia preparo livre em `event_combat` (`active` e `party_lost`), `event_cue` e enquanto houver `pendingRoll`.
   - `applyCompletedJourneyRest` (`rest.ts`) rejeita execução com combate noturno em curso.
   - Guarda central Solo (`storage.ts`, `journey.ts`) e Co-op (`rules.ts:transition`, `selectRoster`) bloqueia `start`, `retry`, `chapter`, `advance`, `choice`, `skip`, `explore-*`, `camp-*`, `equipment`, `token`, `light`, `act`, `dcamp-open` e seleção de roster fora da máquina de estados do acampamento dinâmico.
2. **Integridade de derrota e ameaça revelada (`#3` e `#4`)**:
   - `closeDynamicCamp` só é permitido em `"planning"`, `"quiet_resolved"`, `"post_event"` ou `"completed_summary"` sem `pendingRoll`; lança erro em `"event_cue"` e `"event_combat"` (`active` e `party_lost`).
   - Derrota noturna exige decisão explícita: `retryDynamicCampCombat` (`dcamp-retry`, reinicia emboscada a partir do `nightCheckpoint` pré-combate) ou `acceptDynamicCampDefeat` (`dcamp-accept-defeat`, consolida derrota real via `consolidateCombatDefeatResources`, preservando `-10/morto`, slots/consumíveis gastos e Dino, sem ressurreição artificial).
3. **Capacidade consciente, dano letal canônico e sem clamp `-9` (`#5`, `#6`, `#9`)**:
   - `canHeroActConsciously` valida herói vivo/consciente/não incapacitado em planejamento (`updateDynamicCampPlan`), revalidação pós-tempo (`confirmDynamicCampNight`), vigília (`resolveDynamicCampWatchCheck`), escolhas (`resolveDynamicCampChoice`), resolução de rolagem (`resolveDynamicCampPendingRoll`), retomada e descanso (`rest.ts`).
   - `applyCanonicalOutOfCombatDamageToHeroVitals` absorve `tempHp`, aplica dano sem clamp `-9` (`-9` sofrendo `2` → `-11` e `dead`), nunca eleva PV de cadáver (`-10` permanece `-10`) e sincroniza condições vitais via `syncVitalConditions`.
4. **Seed CSPRNG no servidor e sigilo Co-op (`#7`)**:
   - `generateSecureCampSeed` usa `globalThis.crypto.getRandomValues` (nunca FNV de IDs/revisão públicos), persistido atomicamente em `dcamp-open`; todos os fluxos aleatórios derivam de `camp.seed` (`deriveCampStreamSeed`), garantindo reload/replay determinísticos sem vazar `seed`, `secretDraw`, `nightCheckpoint`, `nightCombatVision` nem CD secreta em `sanitizeDynamicCampForCoopViewer`.
5. **Expiração de PV real por efeito/transformação e relógio de descanso (`#8`)**:
   - `advanceHeroVitalsGameTime` (`lib/game/gm-campaign/engine.ts`) deduz `sizeGrowthSnapshot.bonusHpGranted` (ex.: Força dos Justos `+13`: `3 - 13 = -10` → `dead`) e `activeTransformation.morphicBodyHpBonus` (Warshaper) na expiração, sincroniza condições vitais e preserva `tempHpSources` e efeitos sobreviventes.
   - `rest.ts` revalida morte após avanço do relógio, impede contagem dupla de `interruptAfterMinutes` (`alreadyElapsedRestMinutes` + `restStartClock`) e aplica SRD 3.5 para Cuidados Prolongados (atividade leve: curandeiro não acumula vigília nem sono/recarga arcana em `night-8h`, e cura `1 PV/nv` em vez de `2 PV/nv` em `bed-rest-24h`).

### Convergência com rolagens humanas publicadas

- `dynamic-camp.ts` integra `InteractiveRollConfig` completo no `nightCombat` (iniciativa, ataques/dano, TRs, estabilização, ACL, projeção e expiração `10s`) e enfileira `PendingRollRequest` (`continuation.kind = "dynamic-camp-check"`) para testes humanos de vigília (`dcVisibility: "hidden"`), escolhas de perícia (`dcVisibility: "hidden"`) e Cuidados Prolongados (`dcVisibility: "public"`, CD 15), com resolução controlada por dono (`resolveDynamicCampPendingRoll`, `dcamp-resolve-roll`, `dcamp-act`), timeout via `expireDynamicCampPendingRolls` e embaralhamento determinístico persistido de alternativas (`orderDynamicCampChoices`).
- Nenhuma ação humana retorna silenciosamente a RNG automático quando `interactiveRolls.enabled` está ativo; sem clique humano, apenas o fallback explícito de timeout (`10s`) expira a rolagem.

### Fronteira explícita `"Atualizar preparo da ficha"` (`lib/campaign/grimoire-sync.ts`)

- Operação explícita entre encontros/descanso permitido com diff por progressão, círculo, entrada, domínio e Anyspell, exigindo fonte autorizada por ID (`resolveAuthorizedGrimoireSourceId`, nunca por nome) e `expectedSourceRevision` atual (rejeita revisão obsoleta e ambiguidades).
- Nunca copia a ficha inteira nem altera PV, XP, ouro, loot, mochila, consumíveis, equipamento, buffs, recursos diários, Forma Selvagem, Dino, `activeCombat`, `checkpoint`, `replay`, nem grava em `character`/`gm_hero`.
- Respeita janela SRD 3.5 (`full-prep` pós-descanso/antes de conjurar vs `open-slots-only` com `+15 min`, jamais recuperando slots já gastos), exibe aviso claro em combate ativo (`"a nova preparação entra após o encontro e em janela de preparo permitida"`), e no Co-op exige dono com CAS + idempotência (`sync-grimoire`). No Solo, mescla `legacyRoster` (`dvinte.characters`) e `accountCharacters` (`/api/characters`) com precedência para a conta autenticada.

### Evidências dos gates da remediação

- **Regressões e fronteira**: `lib/campaign/dynamic-camp.test.ts` (`19/19`, incluindo todas as `9/9` regressões de `repro-9.patch` + 5 suítes evoluídas), `lib/campaign/grimoire-sync.test.ts` (`4/4`), `components/coop/Journey.test.tsx` (`6/6`), `components/campaign/CampaignClient.test.tsx` (`18/18`).
- **PostgreSQL descartável local** (duas contas Co-op, CAS/revision, idempotência, CSPRNG + sigilo, guardas centrais, rolagem interativa de acampamento com ACL/stale/resolve, `sync-grimoire`, isolamento global `character`): `journey-resources-db.test.ts` (`3/3`) + `story-companions-db.test.ts` (`3/3`) + `interactive-rolls-db.test.ts` (`7/7`) = **`13/13` em verde**.
- **Suíte completa (`npx vitest run --maxWorkers=4`)**: **`369` arquivos passaram (`32` DB/e2e pulados sem env, `401` total), `2784` testes passaram (`89` pulados, `0` falhas)**.
- **Estático & Build**: `npx tsc --noEmit` (`0` erros), `npm run lint` (`0` erros; `0` warnings nos arquivos alterados) e `npm run build` concluído com sucesso.
- **Chrome real (`1280×800` e `390×844`)** com saves sintéticos (`Gunther 2/121`, `Ramza 92/110` com ficha global `rev 2`, `Summit 85/97`, `Dino 22/34`):
  - `0` erros de console, `0` requisições HTTP `>= 400`, `0` imagens quebradas, `scrollWidth === 390` em todas as telas mobile `390×844`.
  - Validados ponta a ponta: modal/diff `"Atualizar preparo da ficha"` (`1º 3/3 · 2º 1/1 → 1º 4/4 · 2º 2/2` com Gunther `2/121` e Dino `22/34` intactos + F5), poção (`2 → 10/121` + F5), descanso 8h (`10 → 23/121 (+13)` + F5 determinístico), combate Cap. 2 carregando `23/121` + Iniciativa interativa, `camp-wolf-ring` sem `"Preparar grupo"`/fechar, `"Testar Ouvir"` interativo (`🎲 Rolar d20`, `CD secreta (Mestre)`, `0` vazamentos de CD) e entrada em combate noturno com Iniciativa interativa e Gunther `2/121`.

### Limitações honestas registradas

- **Combate noturno Co-op sob ausência (`45s`)**: a expiração automática de rolagens interativas (`10s`) e o fallback de prontidão (`45s`) estão cobertos em servidor e testes PG/unitários; não foi executada sessão Chrome simultânea com duas abas autenticadas em Co-op (cobertura multi-conta feita em PostgreSQL descartável + testes de componente `Journey.test.tsx`).
- **Sobreposições cosméticas pré-existentes no HUD 3D da Arena (`1280×800`)**: o painel flutuante `DANO`, o badge de turno e a dica de câmera têm sobreposições menores em telas `1280×800` vindas do componente `ArenaClient` pré-existente e não foram alteradas fora de escopo.
- **DMM e componentes materiais caros**: permanecem bloqueados deliberadamente no Modo História até homologação final dos lotes P2 Magias/Economia.

## 11. Checkpoint integrado com P2/P3/HUD — 26/12/2026

- O runtime integrado em `b0fc873` preserva o fluxo único de rolagens humanas, o sigilo de turno oculto, a guarda de exploração pendente, CAS/ACL e os recursos da jornada. Nenhuma migração nova; nenhum dado real alterado na homologação.
- Preparo global legítimo e Anyspell são importados apenas na criação local e entrada tardia permitida, com fonte, nível, slot e época revalidados e identidade normalizada. Na jornada existente, sincronização explícita entre encontros não importa ritual externo nem reabastece slots gastos; ritual local exige a janela de preparo.
- QA de integração: 20 testes PostgreSQL descartáveis, 56 focais finais, TypeScript, lint sem erros, build Next aprovado. Chrome 1280/390 em Solo e Co-op, duas contas sintéticas, repouso 8h em personagem nível 13 que passou de 2/111 para 15/111 PV (cura natural +13), slot gasto preservado no Co-op, confirmação de prontidão e sigilo do sorteio, retomada do acampamento.
- Não equivale a piloto humano real. Restam homologação prolongada com os jogadores, verificação de combate noturno Co-op sob ausência e retomada real, casos avançados de tempo/ritual e componentes caros/DMM deliberadamente não liberados. Percepções dos acampamentos narrativos legados e interações pós-combate fora do fluxo de jornada dinâmica mantêm seus limites documentados no plano de rolagens.
