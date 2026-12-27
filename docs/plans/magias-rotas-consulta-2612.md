# DVinte — Reconciliação de rotas já programadas e selos, 27/12/2026

Base da auditoria: `62c16a1f` (candidato local integrado R1/R2/Druida, não produção). Derivação: `getSpellShard`, `getSpellExecutionRoute`, `isSpellRuntimeExecutable`, `isSpellCastActionExecutable`, `getSpellCoverage`, `getSpell`, sem ler fichas reais. O CSV adjunto é inventário por ID canônico, inclui cada rota registrada com selo Consulta e os limites declarados pelo contrato; colunas `*_decl` **não são novas homologações E2E**, somente a matriz anterior. As notas podem ter limites conservadores históricos; precisam ser atualizadas por evidência, não por inferência.

## Contagem sem duplicação

- 615 verbetes; 61 Automático, 9 Parcial (5 antigos + 4 de Infligir em Massa R2), 545 Consulta; 0 Manual. A base de produção anterior 9c4d096 tinha 61/5/549; a diferença são os quatro IDs R2-B, não quatro novas promoções para Automático.
- 124 rotas de combate únicas (118 `SPELL_EFFECTS`, cinco luz/visão, uma via `transform`); 119 executáveis pelo contrato, cinco bloqueadas. 54 destas 124 ainda têm selo Consulta, 49 passam o gate de execução, cinco não. 49 = nove P0 (oito conjuração e uma transformação) + 12 P1A + 12 P1B + 16 P2. Não confundir registro de rota com autorização por slot/estado.
- 545 Consulta = 54 de combate + 2 rituais Anyspell + 3 verbetes não jogáveis + 486 sem dispatcher de combate. Dentro dos 486, três já têm rota **distinta de exploração Story/Co-op** (Detectar Magia, Ler Magias, Purificar Alimentos e Bebidas) e duas são resolver puro (Detectar Veneno, Criar Água). Não se somam às 119 rotas executáveis de combate. R1 três podem ser usados somente com cena, relógio, slot e ACL apropriados; não usar botões cast, nem conceder indicação de funcionamento em Mesa GM ou Arena. UI de capacidade deve explicitar essa distinção mantendo Consulta.
- Bloqueios obrigatórios: Pele Rochosa (250 PO), Escudo no Outro (dois focos de 50 PO), Restauração (100 PO), Restauração Maior (500 XP), Visão da Verdade (250 PO). Não liberar nem debitar slot silenciosamente, adquirir/consumir itens ou XP em Arena sem contrato de modo, e não promover selo.

## Primeira coorte de homologação dirigida (12 dos 49, não novas magias)

| Prioridade | ID/círculos de interesse | Executor já testado | Prova/limite restante para selo |
|---|---|---|---|
| Summit | `magic-fang` Druida 1 | P1A: arma natural, Dino, RD/mágico, slot único | Ataques em forma/companheiro e persistência do buff nos modos; Permanência manual |
| Summit | `magic-fang-greater` Druida 3 | P1A: escolha arma única vs todas, Dino, arma natural/forma, NC | Seletores desktop/mobile e pré-buff real GM; Permanência manual |
| Summit | `longstrider` Druida 1 | P1A: velocidade terrestre +10 pés, não voo, bônus melhoria não soma | Ficha viva/equipamento, navegação e relógio entre cenas |
| Ramza / Valandil | `magic-weapon-greater` Clérigo 4, Feiticeiro/Mago 3 | P1A: melhoria por NC, arma manufaturada e monge, slot / persistência | Provar escolha peça/munição; lote de munição pendente |
| Ambos | `resist-energy` Clérigo/Druida 2 / Feiticeiro 2 | P1A: cinco resistências, melhor bônus, dano por energia | Seletores, pré-buff, preservar tipo energético em reload |
| Ambos | `protection-from-energy` Clérigo/Druida/Feiticeiro 3 | P1A: reserva absorve antes da resistência, descarga, Estender não multiplica reserva | Testar consumo da reserva e dispel na Jornada, Mesa, Arena separadas |
| Ramza | `death-ward` Clérigo 4 / Druida 5 | P1A: morte/negativa, rejeita morto-vivo, não imuniza dano físico | Casos de drenagem de energia no bestiário e expiração real |
| Ambos | `freedom-of-movement` Clérigo/Druida 4 | P1A: escapar/agarrar/paralisia/lentidão/terreno | B3 P3 interativo e fog, subaquático manual |
| Ramza | `righteous-might` Clérigo 5 ou Força 5 | P1A: tamanho, alcance, força de tamanho + Poder Divino, reversão, DMM | Alteração de footprint/mapa contido e pré-buff fora de combate; não ampliar até revisão de espaços bloqueados |
| Ramza | `cure-light-wounds-mass` Clérigo 5, Druida 6, Cura 5 | P1B: vários alvos, cura imediata, RM, morto-vivo, construto, conversão | Fluxo UI com 3 alvos mistos e slot exato normal/domínio/conversão (não usar testes Inflict como prova de Cure) |
| Ramza / Valandil | `dispel-magic-greater` Clérigo/Druida/Feiticeiro 6 | P1B: NC até +20, modo área/alvo, efeito maior NC, não RM | P3 rolagem humana, relógio e descarte de efeito nas superfícies |
| Valandil / Anyspell Maior de Ramza (quando elegível) | `invisibility-greater` Feiticeiro/Mago 4 | P2: persiste sob ataque, visibilidade por ator, ACL/PvP/Mesa/Story | Teste visual dois usuários, FoW OFF e ON, save/reload e revelar só ao vidente |

Baltazar é Bruxo: não presumir slots de Feiticeiro; invocações/rajada e Resistência à Magia seguem contrato próprio. Priorizar sua interação contra RM/CA de toque, não aplicar escola/slot arcano por nome de personagem. A lista não consulta nem altera fichas reais.

## Sequência de aprovação

1. Testes já existentes de `combatantFromBuild`, Grimório/ActionBar, `getLegalActions`/`applyAction`, débito exato, modo e rejeição de ação forjada; cada magia deve continuar com selo Consulta + Rota de combate (parcial) fora de autorização. Cinco recursos bloqueados ficam fail-closed.
2. Usar fixtures sintéticas individuais para construir, selecionar, conjurar e persistir pelas entradas reais: Arena Local (session storage e retorno); Arena Online/PvP/Sandbox (dois usuários, servidor autoritativo); Story solo/Co-op (clock e vitals); Mesa GM (consentimento, rolagem manual, pré-buff preservado); MCP só com ação autorizada e mesma rota legal. Estados de visão, alvos ocultos e origem de fichas isoladas são gates. O motor comum não prova todas estas superfícies por si só.
3. Somente com evidência correspondente, marcar **Parcial** se ainda há limite/ausência de superfície; Automático exige todos os gates e escopo real de regra. Nenhum selo é promovido nesta revisão. A matriz existente declara exploração em alguns pré-buffs P1A/P1B; comprovar por comando real `scene_cast_buff` e não supor que GM ou Story usam o mesmo relógio. Em P0/P1A/P1B/P2 há testes de regras e adaptadores; o CSV liga os testes mas não atribui um E2E por ID sem execução observada.
4. Não misturar implementação R4 palavras divinas ou A2 Anyspell/downtime: recursos, engine e rolagens são compartilhados. Após gates, decidir próxima coorte de lacunas mecânicas de alto impacto (Polymorph/Anyspell, Resistência à Magia, imunidades, cura em massa restantes, visão e controle); não reabrir P0–P2 inteiros. Antes de alterar materiais, validar contrato de consumo e rollback por modo.

## Checkpoint seguinte — seis rotas com prova Chrome (27/12/2026)

**Selos promovidos exclusivamente a Parcial, sem alterar as regras ou a autorização de combate.** Totais do compêndio de magia agora 615 = 61 Automático + 15 Parcial + 539 Consulta. As 124 rotas/119 executáveis não mudaram; Consulta com rota executável agora 43, mais cinco bloqueadas. Os CSV e totais do início deste documento preservam a fotografia anterior, não uma contagem viva. Os seis registros passaram a aparecer no filtro Arena/Parcial; somente Passos Longos também recebeu modo Story. `mesa` é o modo de consulta já existente, não prova de conjuração GM.

| ID | Entrada real verificada | Efeito e espaço observados (NC 12) |
|---|---|---|
| `magic-fang-greater` | Arena Online e Local, 1280/390 | segundo C3 `prep:druid:3:1`, outro intacto; Dino separado, todas naturais +1 mágico; 7200 rodadas |
| `longstrider` | Arena Online e Local 1280/390; História Solo e Coop 390 | C1 único `prep:druid:1:0`; +10 pés apenas terrestre; 7200 rodadas |
| `resist-energy` | Arena Online e Local 1280/390 | segundo C2 `prep:cleric:2:1`; frio 30; 1200 rodadas |
| `protection-from-energy` | Arena Online 1280/390 | segundo C3 `prep:druid:3:1`, eletricidade reserva 120, 1200 rodadas |
| `righteous-might` | Arena Online 1280/390 | C5 domínio Força único `prep:cleric:5:dom`; tamanho Grande, +4 FOR/+2 CON, +2 AN, RD6/mal, +12 PV; 12 rodadas |
| `invisibility-greater` | Arena Online 1280/390 | segundo C4 `prep:wizard:4:1`; buff aliado com duração 12 rodadas, não encerra ao atacar conforme contrato P2 |

18 casos reais Arena (12 Online, seis Local) + dois História. Dois usuários sintéticos, PostgreSQL descartável UTC, seleção real, estado persistido, reload; retry Online preservou RNG/um único débito. Em cada magia direcionada com duas cópias, payload escolhe o segundo e conserva o primeiro. Magias pessoais com ocorrência normal/domínio **única** podem omitir o ID no payload genérico por contrato: a reserva selecionada deve ser inequívoca e debitada uma única vez. Escolha explícita em múltiplos espaços de magia pessoal (normal/domínio agrupados) ainda exige teste UX dedicado; não alegar esse cenário homologado. Efeitos de invisibilidade sobre visão de oponente, reservas drenadas por ataques, curing multi-target, dispel, demais fontes, Mesa/MCP e persistência além da cena não foram todos comprovados neste smoke; permanecem entre os gates por magia. Cinco recursos obrigatórios continuam bloqueados. Nenhuma ficha real acessada/alterada. Evidências de replicação e logs preservados localmente em `dvinte-priority-spells-2612-evidencias`.

## Checkpoint seguinte — escolha de espaço pessoal e segunda coorte

Bug reproduzido no Chrome 1280/390: mesmo com Força dos Justos em dois espaços (Normal C5 + Domínio C5), um clique na única linha ×2 conjurava imediatamente sem ID e debitava Normal. Correção `43a03c44`: apenas magias pessoais com múltiplas ocorrências ordinárias executáveis passam a ter uma linha por espaço, com fonte, círculo, lista/progressão e número. Não muda magia direcionada (dropdown anterior), espontânea, Anyspell, metamagia ou fallback de ocorrência única. Quatro casos reais (Normal e Domínio em ambas resoluções) mostram payload com ID exato, débito único, outro preservado, resultado de tamanho/atributos, retry e reload. Servidor rejeitou ocorrência explicitamente gasta com HTTP 400 em fixture sintética com outra Normal disponível; sem fallback, RNG ou gasto. O teste focal cobre render, seleção e rejeição no motor.

Segunda coorte: **sete novas de Consulta para Parcial**, nenhuma Automático e nenhuma rota nova. 615 = 61 Automático + 22 Parcial + 532 Consulta, 124 rotas/119 executáveis (36 Consulta executáveis + cinco bloqueadas). 20 fluxos reais adicionais em Arena (14 Online e seis Local), desktop 1280/mobile 390, dois usuários sintéticos, segundo espaço selecionado para todas as duplicadas, reload e retry no servidor; não afirmar homologação de Story/GM/MCP para estas sete.

| ID | Entrada real | Observação NC12 |
|---|---|---|
| `magic-weapon-greater` | Online 1280/390 | C4 segundo; arma manufaturada +3/+3 mágica, 7200 rodadas |
| `magic-fang` | Online e Local 1280/390 | C1 segundo; garra natural do Dino +1/+1 mágica, 120 rodadas; iniciativa do companheiro preservada |
| `death-ward` | Online e Local 1280/390 | C4 segundo, efeito proteção morte, 120 rodadas |
| `freedom-of-movement` | Online 1280/390 | Druida C4 segundo, efeito de imunidade de movimento, 1200 rodadas |
| `spell-resistance` | Online 1280/390 | Clérigo C5 segundo, RM24 =12+NC, 120 rodadas |
| `mirror-image` | Online e Local 1280/390 | Mago C2 único; 1d4+4 até oito imagens, 120 rodadas, dados autoritativos |
| `cure-light-wounds-mass` | Online 1280/390 | Clérigo C5 segundo; seleção três alvos (conjurador, aliado vivo, morto-vivo inimigo), 1d8=6 mais NC12; ambos vivos +18 PV, inimigo −18 PV (Vontade CD20), mesmo dado, cura/dano instantâneos |

Estes testes comprovam a conjuração, efeito principal e espaço nas entradas indicadas. Permanência, munições, combate subaquático, resistência à magia e imunidades em todos os cenários, dissolução, relógio de exploração e superfícies não homologadas continuam limitações. Evidências locais em `dvinte-priority-cohort2-2612-evidencias`; zero fichas de usuários reais, nenhum deploy. A regra dos cinco custos obrigatórios não mudou.

## Terceira coorte — oito IDs com lutas reais online

Base de execução `aa2095f0`, nova branch de QA. Oito de Consulta para **Parcial** (nenhuma nova rota nem Automático); 615 = 61 Automático + 30 Parcial + 524 Consulta; 124 rotas/119 executáveis, 28 Consulta que executam e cinco bloqueadas. 18 provas reais online (nove cenários × 1280/390, dois jogadores sintéticos, PG UTC, segundo slot, reload e retry). A entrada Local/Story/GM/MCP não foi homologada nesta coorte e não recebe selo adicional. O modo `mesa` já existia como consulta. Seleção de domínio Normal/Domínio de magia pessoal continua validada no checkpoint anterior.

| Magia | Efeito observado e limite |
|---|---|
| Curar Ferimentos Moderados em Massa | C6 segundo, NC16, 2d8 compartilhados, vivos +24 PV e morto-vivo −24; Vontade CD21 |
| Curar Ferimentos Graves em Massa | C7 segundo, NC16, 3d8 compartilhados, vivos +29 PV e morto-vivo −29; Vontade CD22 |
| Curar Ferimentos Críticos em Massa | C8 segundo, NC16, 4d8 compartilhados, vivos +31 PV, morto-vivo passa CD23 e sofre −15 (metade) |
| Dissipar Magia Maior | C6 segundo, NC20, direcionado elimina maldição e efeito próprio, RM40 ignorada; área 6 m remove primeiro maior NC do outro alvo, preserva efeito menor; checks de dissipação automáticos autoritativos, sem prompt manual P3 (limite explícito) |
| Imunidade à Magia | C4 segundo, NC12, seleção de Imobilizar Pessoa efetiva e duração 1200 rodadas; lista de múltiplas imunidades e bypass seguem pendentes de QA real |
| Restauração Menor | C2 segundo, três rodadas completas consecutivas verificadas em UI com turnos reais dos dois usuários e IA, efeito somente início da quarta; cura 3 FOR, preserva dreno DES2, exaustão→fadiga, um único débito |
| Remover Paralisia | C2 segundo, um alvo; remove efeito de Imobilizar Pessoa e Lentidão; casos de 2–4 alvos com novos TRs ainda exigem homologação real |
| Remover Doença | C3 segundo, remove Febre do Lodo normal e preserva dano CON2; doença especial e teste de NC não homologados neste smoke |

Todos os efeitos e o slot exato foram conferidos no estado persistido. Testes de cura usaram mortos-vivos NPC (save automático correto); não alegar validação de prompt em alvo PC. Nunca promover Automático com estes limites, nem desbloquear custos obrigatórios. Sem dados reais ou deploy. Evidências locais `dvinte-priority-cohort3-2612-evidencias`.

## Quarta coorte — oito IDs; defesa, cura e privacidade PvP

Base real de navegador `fc4b2803`. Oito Consulta → **Parcial**, sem alteração de rotas, motor ou permissão. 615 magias = 61 Automático + 38 Parcial + 516 Consulta; 124 rotas únicas, 119 executáveis, 20 Consulta executáveis ainda não promovidas e cinco bloqueadas. 16 conjurações reais, desktop/mobile em dois usuários sintéticos (mais duas verificações de projeção PvP), PostgreSQL UTC descartável; reload/retry e débito exato. Nenhuma História, Local, Mesa, Sandbox ou MCP nesta coorte. Invisibilidade normal tem mapa explicitamente PvP (não afirmar PvE real homologado nesta fatia).

| Magia | Entrada real e efeito principal comprovado |
|---|---|
| Arma Mágica | Arena Online 1280/390; Clérigo C1 segundo; arma manufaturada +1/+1, mágica, duração 120 rodadas NC12 |
| Proteção contra o Mal | Arena Online 1280/390; C1 segundo; aliado selecionado +2 CA contra Maligno vs Neutro, não aura em conjurador adjacente; 120 rodadas |
| Remover Cegueira/Surdez | Arena Online 1280/390; C3 segundo; escolha Cegueira remove apenas isso, preserva Surdez; não regenera órgão |
| Cura Completa em Massa | Arena Online 1280/390; C9 segundo, NC20 (200 PV teóricos), três alvos; vivos curados ao máx., morto-vivo permanece com mínimo 1 PV (Vontade CD24), limpa condições/dano de atributo, preserva dreno FOR2/nível negativo1 |
| Piscar | Arena Online 1280/390; Mago C3 único, 12 rodadas; 30→20 pés efetivos, 50% de falha defensiva, 20% se ataque ethereal; outros casos não homologados em UI real |
| Nublar | Arena Online 1280/390; Mago C2 segundo, 120 rodadas, camuflagem ilusória 20% efetiva |
| Deslocamento | Arena Online 1280/390; Mago C3 segundo, 12 rodadas, camuflagem efetiva 50% não soma com Nublar já ativo (não 70%) |
| Invisibilidade | Arena Online **PvP** 1280/390; Mago C2 segundo, 120 rodadas; alvo próprio, 50% camuflagem; GET real do oponente não autorizado oculta ID/ficha/combatente/turno/posição, dono ainda vê a própria unidade. Encerrar por ataque hostil comprovado em testes de motor anteriores, não neste smoke do navegador. |

Nenhuma promoção global. Cinco recursos obrigatórios continuam fail-closed; detalhes SRD, stacks e cenários não listados mantidos como limites. Evidências locais `dvinte-priority-cohort4-2612-evidencias`. A fixture de Cura Completa em Massa usou rótulo real `Conjurar (3)` (sem denominador), diferentemente das demais em massa por não ter limite de número de alvos; sem mudança de produto. Sem fichas reais e sem deploy.

## Quinta coorte — oito IDs de voo, visão e zonas

Base do navegador compilada `c89c25fd`. Oito Consulta → **Parcial**, sem nova rota, autorização ou efeito de motor. 615 magias = 61 Automático + 46 Parcial + 508 Consulta; 124 rotas únicas/119 executáveis, 12 Consulta executáveis ainda não promovidas e cinco custos bloqueados. 16 conjurações reais em Arena Online (1280/390, dois usuários sintéticos, PostgreSQL UTC descartável; slot exato, retry e reload), incluindo Ver o Invisível em PvP. Nenhuma homologação adicional de Mesa, História, Local, Sandbox ou MCP.

| Magia | Entrada real e efeito principal comprovado |
|---|---|
| Luz | Clérigo C0 segundo, NC12, aliado portador fonte luminosa 6/12 m, 1200 rodadas |
| Luz do Dia | Clérigo C3 segundo, aliado portador fonte 18/36 m, 1200 rodadas |
| Visão no Escuro | Mago C2 segundo, aliado humano recebe visão 18 m (conjurador não), 7200 rodadas |
| Ver o Invisível | Mago C2 único, **PvP**: adversário inicialmente omitido da projeção do conjurador passa a aparecer após a magia, camuflagem invisível 50%→0%, 1200 rodadas |
| Voo | Mago C3 segundo, aliado com voo de fonte da magia a 18 m e manobrabilidade boa, 120 rodadas; não se afirma decolagem, voo e descida real neste smoke |
| Névoa Obscurecente | Clérigo C1 único, zona estacionária centrada no conjurador, raio 6 m e 120 rodadas |
| Fog Cloud | Druida C2 segundo, posição atual selecionada, zona raio 6 m e 1200 rodadas |
| Névoa Sólida | Mago C4 segundo, posição atual selecionada, zona raio 6 m e 120 rodadas; condição efetiva na zona e bloqueio de linha de projéteis de armas conferidos |

Todas as três névoas demonstram 20% de camuflagem a 1,5 m e 50% além, com bloqueio da visão direta. Posicionamento por ponto em outras células, dissipar/fogo, interação completa com fontes, percepção e travessia não foram exercitados pela UI neste smoke. Luz/Luz do Dia não simulam objetos soltos nesta prova; Ver o Invisível não equivale a Visão da Verdade. Não promover automação integral. Evidências: `dvinte-priority-cohort5-2612-evidencias`, sem fichas reais e sem deploy.

## Sexta coorte — seis IDs, resistências manuais do dono

Browser na base integrada R4 `c6132278` (sem alterações na árvore R4). Seis Consulta → **Parcial**; 615 = 61 Automático + 52 Parcial + 502 Consulta; 124 rotas únicas/119 executáveis, 6 Consulta executáveis e 5 bloqueadas. 18 conjurações reais (12 PvE e 6 PvP, desktop/mobile), mais duas resistências repetidas manuais de Imobilizar Monstro; duas contas sintéticas, banco PostgreSQL UTC descartável. Slot exato, reload, retry, sem RNG pré-rolagem humana e sem débito duplicado. Sem promoção de mecanismo não testado.

| Magia | Escopo e efeito efetivamente homologados |
|---|---|
| Escuridão | Clérigo C2 segundo, NC12, aliado portador cria fonte mágica de penumbra raio 6 m por 1200 rodadas. Objetos soltos e contramágica/dissipação não homologados nessa prova. |
| Cegueira/Surdez | Mago C2 segundo, escolha Surdez permanente (Fortitude CD17), NPC com save automático falhou e PC PvP com save manual pelo próprio dono falhou. Cegueira e outros casos não homologados na UI desta coorte. |
| Poeira Ofuscante | Mago C2 segundo, NC12, alvo NPC passa Vontade, ainda delineado com −40 Esconder-se por 12 rodadas; alvo PC PvP rola Vontade manual, falha e fica cego além de delineado. Alvo originalmente invisível não foi exercitado pelo navegador. |
| Silêncio | Clérigo C2 segundo, NC12, ponto estacionário na posição atual, zona de 6 m com silêncio efetivo por 120 rodadas; criatura alvo móvel/TR/RM e ponto remoto não exercitados. |
| Sleet Storm (tempestade de saraiva, nome atual do catálogo em inglês) | Druida C3 segundo, zona na posição atual raio 12 m, NC12, bloqueia visão/50% camuflagem mesmo a 1,5 m por 12 rodadas; deslocamento/Equilíbrio, chamas e ponto remoto não homologados no navegador. |
| Imobilizar Monstro | Mago C5 segundo, NC12, NPC paralisado 12 rodadas; PC PvP resolve Vontade CD20 manual no próprio navegador, também repete a resistência no seu turno real (duas provas desktop/mobile); slot único. Outras imunidades e variantes permanecem por homologar. |

Os três fluxos PvP exigem o próprio dono para a rolagem; tentativa pela outra conta rejeitada, dado oficial somente ao clicar, retry idempotente, preserva a outra preparação. Outras superfícies não foram homologadas. Dictum é piloto R4 da Mesa GM separado, com badge explícito de capacidade do piloto e selo oficial **Consulta**, sem registro de conjuração genérica nem autorização para outras Palavras Divinas. As 5 magias de custos obrigatórios seguem bloqueadas.

### Últimas seis — plano de testes dedicado (sem promoção)

# DVinte — seis rotas remanescentes pós-coorte6 (plano QA, sem promoção)

Base de código 4c9ea49c (coorte5); 12 Consulta com rota viável, 5 bloqueadas por custo. Coorte6 foca seis; se e somente se as seis tiverem provas no navegador, restarão **estas seis**. Não duplicar R4/P3B e não alterar engine antes de coordenação. Cada teste usa conta e fichas sintéticas, PostgreSQL UTC descartável, 1280/390, slot exato/resultado/reload/retry; cada selo por superfície, nunca automático por teste unitário.

| ID (nome PT) | Rota / prova preexistente | Prova real adicional exigida / recorte |
|---|---|---|
| antimagic-field (Campo Antimagia) | Cast efetivo, `flight-combat.test.ts` supressão do voo e queda real no motor, `p0-runtime-contract` luz/visão | Se possível Mago C6 + aliado com Voo ativo; conjura campo pessoal em posição legal; entra/sai da zona por movimento real, mostra supressão e restabelecimento da fonte, sem remoção do efeito/duração, queda imediata quando suspenso no ar; separar foco, item, sobrenatural, invocação/artefatos não testados. Não declarar antimagia completa. |
| feather-fall (Queda Suave) | Cast prévio e queda protegida em `flight-combat`; Anyspell verbal sem ASF em `anyspell.test` | Verificar SAÍDA real/ação imediata, não meramente buff pré-aplicado. Trigger de queda de aliado em altura, oportunidade legal de reação, slot C1 somente, sem dano/lado caído; economia de reação e escolha do dono. Se janela imediata não existe, permanecer Consulta e registrar necessidade de regra/UX própria. |
| polymorph (Metamorfose) | Rota especializada transform, NÃO cast genérico; `anyspell.test` rejeita C3 e autoriza domínio C6/arcana C4 | Mago C4 normal e Anyspell Maior C6 conforme fluxo real de preparação implantado; escolha de forma legal, mudanças físicas/token/ataques, término e restauração, slots de fonte distintos (sem consumir às cegas), RM/consentimento quando alvo aliado. Se apenas transformação pessoal, divulgar recorte e não prometer alvo tocado ou toda forma. |
| break-enchantment (Quebrar Encantamento) | `p1b-healing-dispel.test.tsx` 10 rodadas, nível 5, cancelamento, dispel/check e custos | Arena Online com dois participantes, efetuar dez rodadas **completas** consecutivas, 60 segundos simulados do relógio de combate, sem falsificar tempo, escolha do alvo, débito único, não remove antes da conclusão; check NC e DC, preservar magia de nível 6 não dissipável e Abjuração. Repetir abortar/interromper no meio e reload. |
| charm-person (Enfeitiçar Pessoa) | P2 testes +5 ameaçado, humanoide, quebra por ataque, não sequestra PC | NPC humanoide alvo válido, TR/RM, disposição/IA sem impedir adversários indevidos, ataque do aliado encerra; testar PC negativo (Arena sem adjudicação/consentimento não autoriza cast), GM só com árbitro e consentimento explícitos já implementados/confirmados ou permanecer manual. |
| dominate-person (Dominar Pessoa) | P2 testes canalização uma rodada, diretivas NPC, TR +2 contra natureza, proteção do mal, sem sequestro PC | Conjuração legítima uma rodada, antes ausência de controle, depois comando NPC realmente disponível ao dono e expira/quebra corretamente, TR/RM e nova resistência, proteção do mal suprime; PC sem autorização não gasta slot nem controla. Não promover se diretivas não tiverem UI ou consentimento real conforme superfície. |

Todos esses exemplos permanecem Consulta até gates apropriados, cinco custos obrigatórios continuam fail-closed. Sem dados reais/push/deploy. Se R4 compartilhar motor, coordenação obrigatória.

## Sétima coorte — quatro IDs complexos, recorte estrito

Provas de navegador na base integrada `885af9ff`. Quatro Consulta → **Parcial**; 615 = 61 Automático + 56 Parcial + 498 Consulta. 124 rotas/119 executáveis, 47 das 49 rotas de combate antes rotuladas Consulta comprovadas. Restam dois IDs de rota executável ainda Consulta e cinco custos bloqueados. Oito conjurações/transformações reais (quatro × 1280/390), duas provas de dez rodadas, duas provas de queda/saída de campo e retorno natural, duas provas de metadados do compêndio/piloto Dictum. Sem fichas reais nem deploy.

| Magia | Entrada e efeito verificados / limites |
|---|---|
| Campo Antimagia | Mago C6 único, campo pessoal 3 m, NC12 por 1200 rodadas, não dissipável; aliado em voo mágico cai com dano e condição caído. Saída do campo por movimento normal autorizado no endpoint de combate devolve capacidade de voo (18 m) sem destruir a fonte armazenada; permanece no solo/caído após a queda. Não afirma supressão integral de todos os efeitos, itens, invocações/artefatos ou voo Sob/Nat em todas as variantes. |
| Enfeitiçar Pessoa | Mago C1 segundo, humanoide NPC, Vontade automática, amizade/controle limitado por 7200 rodadas, motor tático em clone do estado persistido não escolhe ataque contra conjurador. Não pretende comando de PC real ou arbítrio sem consentimento. Quebra sob ataque, teste oposto, ameaçado e outros casos continuam pendentes de browser nesta coorte. |
| Quebrar Encantamento | Mago C5 segundo, NC20, seleciona um aliado no seletor múltiplo e canaliza 10 rodadas consecutivas (uma preparação); efeito somente início da 11ª, testes NC teto +15 removem encantamento e maldição elegível e preservam efeito 6º não dissipável, Abjuração e buff aliado. Interrupção, vários alvos e itens amaldiçoados não exercitados na UI neste smoke. |
| Metamorfose | Mago C4 segundo, rota especializada (não cast genérico): escolhe Troll das Cavernas na lista de formas, tamanho Grande, FOR29, CA natural11, garras esquerda/direita+mordida reais, duração 720s NC12, volta à forma natural no turno seguinte mantendo slot gasto e ataques originais. Não é prova adicional de Anyspell Maior, ASF ou alvo aliado tocado. |

**Permanecem Consulta:** Queda Suave (uso imediato/reação em queda não homologado) e Dominar Pessoa (motor possui diretivas NPC, mas não foi encontrada interface homologada da seleção das ordens; consentimento PC continua obrigatório). Os cinco custos bloqueados permanecem Pele Rochosa, Escudo no Outro, Restauração, Restauração Maior e Visão da Verdade. Dictum mantém selo Consulta com badge específico piloto Mesa GM, não autoriza outras palavras nem cast geral. Não confundir aumento de cobertura comprovada com nova automação de motor: 47 promoções **Parcial**, zero novas rotas automáticas nestas coortes.
