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
