# Prioridade de automação — Ramza e Summit

**Estado:** plano de prioridade aprovado, execução após gate P2. Complementa [automação integral SRD 3.5](./automacao-integral-magias-srd35.md), sem substituir sua matriz de 615 registros. Baseline produção `5184a4f4117d4b33e477fc2a127f175d8298e832`; candidato P2 `725640eb` em QA, **não publicado no instante desta auditoria**. Consulta 26/12/2026, ~20h30 Cuiabá.

## 1. Evidência: preparação real, não lista hipotética

A consulta mínima selecionou exclusivamente os campos de conjuração das duas cópias de teste do próprio Rogério, em transação PostgreSQL READ ONLY com endpoint de produção confirmado, sem writes, IDs pessoais, dados de jogadores, campanha, XP, inventário ou saves. Não foi necessário ler fichas de terceiros. Cruzamento exato com IDs de `lib/data/compendium/generated/spells.json`, `lib/rules/spells/runtime-contract.ts`, `effects.ts`, `coverage-matrix.ts`, P1A/P1B/P2. MCP confirmou campanha autorizada e busca de catálogo Shatter (1 resultado clérigo) e Magic Fang (2 resultados druida). Não se executou nenhuma magia real, nem se verificou tela autenticada de um jogador; a homologação sintética do fluxo abaixo permanece obrigatória.

| Cópia de teste | Progressão | Preparos normais registrados 0–7 | Domínio | Total ocorrências | IDs únicos |
|---|---|---|---:|---:|---:|
| Ramza | Clérigo 3 / Inquisidor da Igreja 3 / Servo Radiante de Pelor 6 / Contemplativo 1 | 6 / 7 / 7 / 6 / 5 / 4 / 3 / 2 | 7 (1–7) | 47 | 34 |
| Summit | Druida 8 / Metamorfo de Guerra 5 | 6 / 6 / 4 / 4 / 3 / 0 / 0 / 0 | 0 | 23 | 14 |

São ocorrências **preparadas**, não saldo de slots livres/gastos numa batalha ou validação de atributo/limite por dia. Ramza rev40, Summit rev5. Ambas têm spellbook/knownSpells vazios por serem preparadores divinos. Ramza escolheu Cura, Força, Sol e Spell (Magias); Inquisição é concedido pela classe, não ocupar novo slot à parte. **Spell (`domain:spell`) não é Magic (`domain:magic`)**: Anyspell Maior de 6º é legítimo no primeiro, confirmar tradução/identidade no produto sem alterar domínio do jogador. O legado `build.spells` de Ramza é diferente da revisão preparada; não usá-lo como lista ativa nem recarregar ocorrências. `spellSnapshots` inclui magias já removidas (preferência histórica, não preparo atual). Summit tem NC/progressão de Druida 8, Metamorfo não concede círculos adicionais.

| Status catálogo por ocorrência | Ramza (47) | Summit (23) |
|---|---:|---:|
| Automático declarado (não prova regra integral) | 26 | 21 |
| Parcial declarado (rota existente) | 6 | 0 |
| Consulta, com rota runtime | 4 | 1 |
| Consulta, ritual especial | 1 | 0 |
| Consulta sem rota runtime | 10 | 1 |
| **Rota de combate registrada** | **36** | **22** |

Assim, foco em **11 ocorrências sem rota** (10 Ramza + 1 Summit, Detectar Magia compartilhado), não refazer 58 ocorrências com rota nem promover badges por existência. P2 tem 17 IDs próprios, **nenhum** dos IDs preparados atuais de ambos; é dívida importante de percepção/defesa, mas não resolve esta demanda direta. P2 True Seeing continua bloqueada por componente caro; rota não é disponibilidade universal.

### 1.1 Matriz dos preparos relevantes (quantidade inclui duplicatas)

| ID canônico | Ramza | Summit | Selo / rota main | Próximo tratamento |
|---|---:|---:|---|---|
| `detect-magic` | 2 | 1 | Consulta / sem rota | R1 exploração, não leitura onisciente |
| `read-magic` | 1 | — | Consulta / sem rota | R1 exploração e Anyspell |
| `purify-food-and-drink` | 1 | — | Consulta / sem rota | R1 jornada/GM, não cura nem antídoto universal |
| `shatter` | 1 | — | Consulta / sem rota | R2 dano sônico e objeto válido |
| `inflict-serious-wounds-mass` | 1 | — | Consulta / sem rota | R2 família de energia negativa em massa |
| `dictum` | 1 (D7) | — | Consulta / sem rota | R4 julgamento/alinhamento; NB não é autorização de magia Leal |
| `enlarge-person` | 1 (D1) | — | Consulta / sem rota | P3-A tamanho/ocupação, casting 1 rodada, humanoide |
| `summon-monster-i`, `summon-monster-vii` | 1 cada | — | Consulta / sem rota | P3B invocações, iniciativa e duração |
| `light` | 2 | — | Consulta / visão existente | R0 homologar objeto/visão, não promover por aparência |
| `magic-weapon-greater` | 1 | — | Consulta / P1A existente | R0 arma escolhida, bônus tipado |
| `cure-light-wounds-mass` | 1 (D5) | — | Consulta / P1B existente | R0 seleção múltipla e débito domínio |
| `magic-fang` | — | 1 | Consulta / P1A existente | R0 ataque natural / Dino e forma |
| `anyspell-greater` | 1 (D6) | — | Consulta / ritual especializado | R0 preparo fora de combate; não botão cast |
| `magic-circle-against-evil`, `magic-vestment` | 2 cada | — | Parcial / efeitos | R0 limites existentes, resolver o que for seguro |
| `spikes`, `luminous-armor-greater` | 1 cada | — | Parcial / efeitos | R0 madeira / sacrifício / condição e duração |

Automáticos declarados de Ramza (26 ocorrências, 17 IDs): `bless` 1, `bulls-strength` 1, `cause-fear` 1, `cure-critical-wounds` 2, `cure-light-wounds` 2, `cure-moderate-wounds` 3, `cure-serious-wounds` 1, `flame-strike` 2, `hold-person` 1, `inflict-critical-wounds` 1, `inflict-light-wounds` 1, `inflict-moderate-wounds` 2, `recitation` 1, `righteous-wrath-of-the-faithful` 2, `shield-of-faith` 1, `spell-heal` 3, `vigor-mass-lesser` 1.

Automáticos de Summit (21 ocorrências, 12 IDs): `barkskin` 2, `bulls-strength` 1, `cats-grace` 1, `cure-light-wounds` 3, `cure-minor-wounds` 3, `cure-moderate-wounds` 3, `cure-serious-wounds` 1, `entangle` 2, `flame-strike` 1, `ice-storm` 1, `neutralize-poison` 1, `resistance` 2.

Preferência histórica confirmada em snapshots não ativos: Ramza `polymorph`, `righteous-might`, `bulls-strength-mass`, `summon-monster-v`, `create-undead`; Summit `magic-fang-greater`, `freedom-of-movement`. Não contar como preparo real nem afirmar que devam conjurar hoje. Polymorph/Força dos Justos e Presa Maior/Movimentação Livre possuem rota existente; Create Undead é agenda de arbitragem e componentes, incompatível com automatização genérica e sujeito à restrição de alinhamento. Não permitir criar morto-vivo como summon.

## 2. Próximos lotes (após P2, sem compartilhar edição concorrente do motor)

### R0 — melhoria perceptível imediata, 8 IDs de combate já registrados + Anyspell especial
Priorizar repro sintética fiel aos círculos e ocorrências de ambos, ActionBar/Grimório/compêndio/Ficha Viva. Mostrar “Conjurável neste modo — parcial/limitação” separado de “Apenas consulta” quando `isSpellRuntimeExecutable` + fonte/ação legal autorizam; nunca promover selo do catálogo automaticamente. Corrigir badges desatualizados em snapshot sem mudar preparos (derivação do contrato atual). Testar Light, Presa Mágica no Dino/forma válida, Arma Mágica Maior, Cura Leve em Massa D5, os quatro parciais, e Anyspell Maior → Metamorfose no Troll das Cavernas sob fonte arcana e ASF, exato D6, só fora de combate e fonte válida. A execução não depende do texto do badge. P1A/P1B bloqueiam componentes caros específicos; preservar bloqueios. Não insistir que Luz é integral em objeto se a rota ainda ancora no combatente.

Inclua regressão de Flame Strike (separar metade dano fogo e metade divino, resistência só sobre parte fogo; dados, RM e Reflexos no fluxo interativo), Vigor em Massa por rodada/término da jornada e cura instantânea, sem alterar status arbitrariamente. Conjuração em forma de Summit exige Natural Spell e componentes/forma, não forçar habilidade não possuída. R0 pode ser entregue antes dos novos handlers; medir ocorrências efetivamente lançáveis em cada superfície.

### R1 — utilidade segura de exploração (3 IDs efetivos)
Detect Magic, Read Magic e Purify Food and Drink. Reaproveitar relógio/ações de exploração e projeção; Detect Magic cone 60 pés, concentração por rodada: presença → número/potência → localização/escola com teste apropriado, não revelar NPCs, fog ou item secreto sem percepção GM; bloqueio por material e níveis de informação. Read Magic interpreta inscrição por regra, **não concede spellbook/repertório** nem permite Anyspell sem fonte. Purificação afeta apenas alimento/água no volume e alvos elegíveis, exclui criaturas/poções mágicas, não limpa veneno do corpo. Se não há objeto ou cena com entidade, disponibilizar só ação de árbitro GM auditada, não fake cast. Dependência Jornada: não adiantar transição, regenerar slot ou relógio artificialmente. Executar camada pura + testes; liberar superfícies conforme contrato, sem conflitar com worktree Jornada ativa.

### R2 — dano tático e buffs reaproveitáveis
Shatter: distinguir área em objetos frágeis, objeto único não-mágico sujeito a peso/save/RM e criatura cristalina (dano/NC cap, Fortitude metade, RM); não destruir arma/escudo de todos nem inferir material da aparência. Se modelo de item não suporta quebrar, oferecer subcaso comprovado de criatura cristalina e arbitragem explícita para objeto, selo parcial. Família Inflict wounds mass (4 IDs: light/moderate/serious/critical): seleção válida dos alvos, energia negativa cura mortos-vivos, dano aos vivos com Vontade metade, construtos imunes, RM e alcance por NC; nível, cap e alvos espaçados revisados no SRD, aproveitar P1B sem duplicar motor. Não copiar cegamente metadados parser do Inflict Serious Mass (texto remete a outra magia). Bônus de melhoria em massa priorizar Bull’s Strength Mass (histórico Ramza) e família dos seis atributos apenas após mesmo pipeline de alvos e stacking, subdividir em lote separado se maior que 10–15 IDs. Conservar DMM/duração e efeitos por fonte; nenhum buff criado por recarregar ficha.

### P3-A — transformação, tamanho e terreno, Summit/Ramza
Priorizar Enlarge Person (D1 efetivo) e família Reduce Person, Animal Growth, Alter Self; preparar/reutilizar tamanho, footprint, reach 3D, deslocamento, CA, STR/DEX, arma/forma e ocupação sem atravessar paredes, expiração/dissipação e reversão em tile legítimo. Tempo de 1 rodada com interrupção, não efeito automático imediato; alvo humanoide válido e resistência. Animal Growth apenas Animal efetivo, alvo Dino distinto da forma do druida; não extrapolar transformação. Depois Call Lightning / Flaming Sphere / Air Walk / Water Breathing / Water Walk e demais P3 original por família/NC real. Preferência explícita do usuário por formas/voo não implica que lista de Druida 8 tenha magias de 5º–9º; encadear P3 avançado após as elegíveis. Preservar forma selvagem, Metamorfo, equipamento e opt-in impacto de queda; sem reset de vida ao mudar forma/expirar.

### P3B — invocações (não adiar para fila residual)
Summon Monster I e VII efetivamente preparados; implementar infraestrutura comum Monster e Nature’s Ally, níveis I–IX em lotes que validem repertório/NC/lista de criaturas e escolhas de 1, 1d3 ou 1d4+1 conforme regra. Primeira fatia executável pequena (I, II e lista válida de Nature’s Ally I/II) antes de VII; não oferecer VII enquanto catálogo/ações das criaturas válidas não estiverem homologados. Conjuração de 1 rodada, interrupção/reação, chegada dentro de alcance/LoE/posição livre, iniciativa/turno, controle autoridade dono/GM, ordens válidas, duração, dispel, antimagic e remoção sem XP/loot ou duplicação. Druid spontaneous SNA exige slot preparado não domínio e conversão legal; não confundir Dino permanente. Usar modelos existentes, nenhum asset sobrescrito. P3B requer P3 ocupação e rolagens humanas estáveis; QA dois clientes, replay, reload e descanso.

### R4 — exceções avançadas / alinhamento
Dictum: domínio Inquisição 7º ou lista Clérigo 7º, mas descritor Lei exige respeitar restrição de alinhamento efetiva do clérigo/deidade (não flexibilizar por Ramza NB). Testar DV/NC, efeitos cumulativos por faixa, RM, banimento quando aplicável, sem inventar save. Se restrição da campanha explicitamente permitir algo, escopo e log GM, nunca global. Reavaliar os demais P4/P5 depois de R1–P3; Create Undead permanece árbitro até requisitos, componentes e controle confiáveis. Ramza tem slots altos, mas Summit deve receber lotes também nos círculos baixos realmente úteis.

## 3. Coordenação de frentes e gates

- P2 candidato (inclui defesa/ocultação/saves) primeiro passar revisão de **rolagens interativas saves**, sem duas worktrees editando engine compartilhado. Congelar baseline publicado antes de nova fatia. P3 rolagens complementares, Jornada e MCP grimório são **frentes distintas**: não substituir APIs, nem tocar commits ou arquivos ativos; acordar contratos e cherry-picks mínimos. R1 especificação/fixtures e R0 UX somente em arquivos isolados podem ser preparados enquanto P2 passa gate, mas integração do motor sequencial.
- Critérios mínimos por ID: canonicalizeSpellId, origem progressão/classe/círculo/DMM/slot domínio, duplicatas, preparo espontâneo/Anyspell, custo e componentes obrigatórios; comando inválido não gasta, cast legítimo resistido gasta. Alvos inválidos/ocultos, alcance altura/LoE, RM, imunidades, todos saves/efeitos, concentração/AoO, duração/stack e expiração, perfis de baixo/alto NC e autorização. Parser não é fonte suficiente; comparar contra SRD local fixado e suplementos/variante legalmente disponíveis.
- Fixtures sintéticas equivalentes a Ramza e Summit, **não copiar IDs reais nem alterar fichas/saves**. Executar Forja/Personagens → preparar várias ocorrências por círculo e domínio → nova aventura Arena Local/História → ActionBar → alvo → rolagem e efeito → log/Ficha Viva → reentrada/turno. Provar que preparação revista em ficha global aparece **em nova aventura**, mas combate em andamento não muda snapshot/slot gasto; atualização da preparação entre encontros fica com Jornada, por origem/diff/CAS, não sincronização cega. Arena isolada, combate História coop/Mesa GM e MCP somente capacidades próprias autorizadas (2 usuários e projection sem segredo).
- Testar desktop 1280/1440 e mobile 390px reais, DOM/console, aceite/rejeição de cada ação; Postgres descartável e CAS/idempotência, duas contas, reset legítimo, saves, replay, fixtures de interação; Vitest completo maxWorkers=4, TSC, lint, build, e matriz por ID/modo com caminhos/provas e limitações. Não chamar consulta “100% automatizada” quando só o handler de caso básico é demonstrado. Não publicar sem aprovação; publicar lotes alcançados, não todos os 615. Atualizar o plano mestre/inventário por status comprovado após cada lote. Encerrar este plano apenas quando as prioridades reais cobertas ou adjudicadas e a evidência de uso nos modos anunciados estiver documentada.

**Métricas separadas:** ocorrências preparadas hoje (70 nas duas cópias), IDs únicos por ficha, consulta sem rota (11 ocorrências, 9 IDs únicos compartilhando Detect Magic), consulta com rota, parcial, ritual, selo, execução comprovada por modo. Revalidar grimoire em leitura mínima apenas se a escolha mudar; não coletar dados de terceiros nem fixar número como telemetria dinâmica.
