# DVinte — Compêndio, Grimório e Loja: fonte única de verdade (SRD 3.5)

**Status atualizado em 26/12: ESCOPO AMPLO PARCIAL PUBLICADO.** Fase 0/1 inicial em 6d3deed, Ficha Viva/Grimório V2/Anyspell em 8662f1d, Nightstick em a19e6c3. O diagnóstico inicial de 27 magias é histórico, não inventário atual. Manter expansão de catálogo e suporte honesto de regras/itens sem reapresentar itens já publicados como lacunas; fora das cinco frentes até priorização.

**Data:** 23/12/2026 | **Status inicial (histórico):** plano para implementação, não executado | **Escopo:** catálogo, regras, ficha, loja, inventário e integração com jogo.
**Princípio de produto:** o jogador deve conseguir criar, evoluir, equipar e jogar seu personagem, bem como consultar qualquer regra suportada, sem abrir um livro, uma planilha ou outra aba. O mestre também deve conseguir consultar as mesmas regras e arbitrar as exceções.

## 1. Diagnóstico e objetivo

Inspeção do checkout `dvinte/dvinte` em `afa6b7e` (há alterações paralelas no wizard, não sobrescrever):
- `lib/rules/spells/catalog.ts`: 27 magias definidas, níveis 0–5; listas apenas mago, feiticeiro e clérigo. Não atende uma ficha de nível 16.
- `lib/data/srd/equipment.ts`: 11 armas, 10 registros de armadura e 4 de escudo (incluindo opções vazias).
- `lib/data/srd/magic-items.ts`: 11 definições específicas de itens maravilhosos/semelhantes e equipamentos aprimorados gerados por fórmula.
- `lib/data/srd/items.ts`: junta armas, armaduras, bens e itens mágicos, com slots e bônus limitados; inventário usa IDs de catálogo.
- `lib/game/shop.ts`: preço em peças de cobre, orçamento inicial, kits, filtro por proficiência; `CharacterShop.tsx` é o ponto de entrada já existente. O filtro atual oculta itens não proficientes; isso não deve impedir consulta e aquisição permitida.
- `lib/game/inventory.ts`, `lib/server/equipment.ts`, `lib/server/owned-build.ts`, `lib/server/trades.ts`: reaproveitar a infraestrutura; não criar uma loja ou inventário concorrente.
- `lib/game/build-character.ts`, `lib/rules/types.ts`, `lib/rules/combat/engine.ts`, `factory.ts`: pontos de aplicação de bônus, magias e efeitos. Bestiário já tem padrão de classificação de suporte em `lib/data/srd/catalog.ts` / `monster-abilities.ts`.
- A pasta `livros/` tem PDFs locais e está ignorada pelo Git. Não incluir arquivos comerciais no commit nem derivar um catálogo distribuído de material sem licença.

Não basta adicionar milhares de linhas à lista. Precisamos de dados completos e pesquisáveis, regras computáveis separadas de referências, compra/uso coerentes e cobertura auditável. O jogo será fonte da verdade para a **edição 3.5 e as variantes explicitamente configuradas pelo mestre**, não uma mistura silenciosa com 3.0/5e/Pathfinder.

## 2. Fonte de dados e licenciamento

- Importar o conteúdo aberto do Revised System Reference Document v3.5 (OGL 1.0a); fonte original arquivada em https://archive.org/details/dnd35srd ; espelho estruturado Markdown https://github.com/olimot/srd-v3.5-md ; consulta HTML https://olimot.github.io/srd-v3.5/ . Conferir a versão e conteúdo legal, e contrastar amostras com original.
- Fixar commit/hash dos dados; separar fonte bruta, normalização, tradução própria PT-BR, mapeamento de efeitos e catálogo de saída. Licença/notice e seção 15 completas, atribuição e identificação do Open Game Content, excluindo Product Identity. Não atribuir ao repo espelho licença MIT por conveniência; auditar cada fonte; não copiar tradução comercial de livros. Não usar marcas/logos como identidade do jogo ou material protegido só porque aparece num site.
- Publicação da base aberta não equivale a autorização para incluir todo suplemento comercial. Pacotes optativos de conteúdo original ou aberto em separado, com licença e origem; conteúdo customizado do mestre fica privado, sem distribuição automática de PDFs ou textos de livros.
- Se a fonte divergir de uma ficha ou regra existente, documentar diferença: errata, variante DVinte ou lacuna. Não alterar silenciosamente personagem, dificuldade, condição ou economia de campanha.
- Números exatos do catálogo final devem sair de inventário automatizado de cada tabela oficial (registros importados, excluídos explicitamente, duplicatas resolvidas, pendências). Não estimar como se fosse total conferido.

## 3. Arquitetura: uma única referência para tudo

### 3.1 Contrato canônico versionado

Criar um namespace de compêndio, por exemplo `lib/data/compendium/`, com esquema discriminado e IDs estáveis. Gerar JSON/TypeScript de forma determinística, em build ou script explícito, não depender de scraping ou LLM em runtime. Consumidores antigos usarão adaptadores até a migração integral. Proposta de campos comuns:

- `id`, `ruleset`, `kind`, `namePt`, `nameEn`, `aliases`, `tags`, `source` (coleção, seção/âncora, versão, licença), `descriptionPt`, `relatedIds`;
- `support: automated | partial | manual | reference`, `supportedModes`, `limitationsPt`, `effectRef`, `rulesVersion`;
- campos específicos para cada tipo e referências a fórmulas, tabelas, efeitos, requisitos e condições; nenhum script executável arbitrário no JSON.
- ID antigo continua resolvendo à mesma entidade; mapa de aliases/migrações; resolver falha de forma explícita para item desconhecido (não trocar por adaga genérica).
- Separar definição de catálogo de instância em inventário (quantidade, cargas, bônus selecionados, estado de identificação, origem, vinculação ao personagem, campanha, versão, preço pago). Uma espada +2 e uma outra +2 podem ter cargas/atributos distintos. Preservar bolsa antiga e equipamentos sem perda, deduplicando somente definições, nunca unidades possuídas.
- Catálogo comum à ficha, criação, level-up, loja, loot, comércio entre jogadores, bestiário, combate, modo História, Arena e Mesa. Nenhuma tela deve redefinir preço, dano, descrição, requisito ou regra.
- Versões de regras são fixadas por partida/sessão e save; migração/atualização de campanha explícita e reversível quando necessário. Novos campos opcionais ou migração aditiva com valores antigos preservados; revisar os contratos de banco e API.

### 3.2 Plano de importação

`scripts/compendium/import-srd.ts` (nome sugerido) + schemas Zod + manifesto/fixtures: baixar somente fonte aberta verificada; analisar headings, tabelas, linhas/colunas, referências internas; normalizar nomes, unidades, moedas e IDs; extrair atributos específicos sem confundir texto com efeito suportado. Revisar tradução humana/assistida offline em lotes, termos de glossário consistentes (CA, PV, BBA, CD, PO, Fortitude, Reflexos, Vontade). Busca aceita inglês e português, acentos, plural/sinônimos. Manter descrição completa autorizada ou explicação própria suficiente para jogar; nunca confundir resumo de UI com regra inteira.
- O importador precisa ser repetível, idempotente, com hash/versionamento, relatório de cobertura e validação de cross-reference. Não gerar novas regras a partir de suposições.
- Evitar empacotar todo conteúdo em cada bundle da arena; índices enxutos, lazy loading e consultas paginadas, cache por versão; sem custo de IA durante partida.
- Teste de arquitetura: dados para UI e motor derivam da mesma identificação e mesma versão; mudanças em um item refletem em ficha e loja sem edições em vários arquivos.

## 4. Escopo do compêndio

| Domínio | Cobertura exigida | Campos e regras relevantes |
|---|---|---|
| Armas | simples, marciais, exóticas, corpo a corpo, distância, arremesso, munições, tamanhos, armas especiais | dano por porte, crítico, alcance, incrementos, tipo, peso, mãos, proficiência, propriedades, preço |
| Armaduras/escudos | leves/médias/pesadas, escudos, materiais e qualidade obra-prima | CA, Destreza máxima, penalidade, falha arcana, deslocamento, peso, preço, proficiência |
| Bens/serviços | equipamento de viagem, ferramentas, kits, recipientes, alimentos, alquimia, montarias, munição, serviços | quantidades, custo, peso, usos, disponibilidade |
| Itens mágicos | armas e armaduras mágicas, anéis, itens maravilhosos, bastões, cajados, varinhas, poções, óleos, pergaminhos, itens inteligentes, artefatos | slot, cargas, ativação, pré-requisitos, nível de conjurador, aura, preço quando definido, bônus, efeito, usos/dia |
| Magias | todos os círculos 0–9 das listas abertas, domínios e listas por classe; regras épicas/psionismo como expansões identificadas | escola/subescola/descritores; nível por lista, componentes, tempo, alcance, alvo/área/efeito, duração, resistência, RM, custo, dependência de NC, descrição |
| Talentos, perícias e classes | classes base, raciais, prestígio aberto, talentos gerais/metamágicos/criação, competências e perícias; progressão 1–20 | pré-requisitos formais, tabelas de classe/círculos, BBA, saves, pontos, talentos bônus, usos, competição de bônus |
| Regras e condições | combate, ações especiais, movimento, descanso, magia, exploração, resistências/opostos, terreno, agarrar, escalada, veneno, condições, criação e economia | verbete pesquisável com fórmula, exemplos próprios, links ao catálogo e ao motor; marcar variantes e exceções |
| Bestiário | fichas abertas existentes, expandir lacunas sem duplicar modelos 3D | manter catálogo de habilidades, improvável fonte duplicada; clipes não são regra de dano |

Manter categorias estendidas (épico, divindades, psionismo) no compêndio como referências versionadas; não misturar na progressão base nem exigir motor de épico na primeira release. Se não existe preço ou é artefato único, mostrar **não comercializável / definido pelo mestre**, nunca preço zero. Uma entrada pode ser visível para todos, mas ter aquisição limitada pelo modo/campanha.

## 5. Experiência: Livro de Regras, Loja e Grimório

### Livro de Regras dentro do DVinte
- Navegação principal **Compêndio** (rota sugerida `/compendio`), busca global (nome, ID, regra, classe, descrição, aliases), filtros de categoria, nível, escola, preço e suporte. Favoritos, recentes, links cruzados e cards detalhados que funcionam em mobile.
- Em qualquer ficha, batalha, loja ou chat de mesa, clicar o nome do talento, perícia, magia, condição ou item abre um painel lateral contextual de consulta, sem sair da partida; original em inglês opcional, referência e data. Mostrar fórmula e exemplo de cálculo do próprio personagem (por ex. CD e alcance).
- Mestre deve conseguir localizar teste, condição e regra pertinente, registrar decisão e efeito manual no histórico; jogador não precisa sair do jogo para ver o procedimento. Regras específicas da mesa aparecem identificadas.

### Loja universal e inventário
- Reestruturar a loja existente para catálogo completo: abas armas, armaduras, escudos, itens mágicos, poções, pergaminhos, varinhas, cajados, anéis, maravilhosos, materiais e bens. Busca, filtro de preço/faixa, ordenação, estoque/raridade quando regra da campanha exigir; quantidade e comparação lado a lado com equipado (CA, ataque, dano, resistências, atributos, deslocamento, peso).
- Exibir todos os itens legalmente incluídos na base mesmo que indisponíveis por preço, classe ou modo. Filtro facultativo “compatíveis com meu personagem”. Distinguir comprar, equipar, ativar; falta de proficiência ou requisito responsável afeta uso, não oculta entrada. Em modo mestre, política da mesa pode restringir compra; no modo Arena/livre, todo item comercializável do catálogo acessível com PO suficiente.
- Magias: catálogo aberto para todos, ação “Aprender/Preparar” no grimório, não comprar slots ou magias espontâneas como mercadoria. Loja vende pergaminho, componente, serviço de conjuração e materiais para aprender/copiar quando as regras permitirem. Feiticeiro conhece repertório limitado, mago usa grimório e prepara, clérigo/domínios seguem suas listas e preparo; aplicar tabelas por classe, atributos, nível de conjuração e multiclasses corretamente.
- Tela de inventário com quantidade, cargas, duração, slots corporais completos (cintura, corpo, torso etc. quando aplicável), duas mãos, dois anéis, consumíveis, picar item para detalhar, alterar equipado, vender/transferir, usar poção no contexto de ação. Identificação e itens desconhecidos em campanha com mestre. Suportar carga/peso e capacidade progressivamente; estado manual claramente rotulado enquanto não automatizado.

### Economia e autoridade do servidor
- Manter PO/PP/PC em inteiro de cobre; fórmulas de preço, melhoria e criação a partir da base, não combinar bônus equivalentes por multiplicação cega. Variantes (material, obra-prima, especiais + aprimoramento) compostas por regras, sem explosão cartesiana. Mostrar preço final e decomposição antes da compra. Orçamentos oficiais/variantes e edição mestre; preservar dinheiro real do save; ficha de personagem importada pode ter saldo autorizado fora da tabela de criação.
- Compra e venda, transferência e consumo em transação atômica com idempotency key/versão esperada do personagem; recalcular preço no servidor, nunca confiar em cliente; proprietário/autorização, travas contra corrida, ouro negativo, duplicação, quantidades não inteiras e replay do request. Log de histórico e rollback autorizado pelo mestre; não vender duas vezes uma unidade equipada. Limites e preço de revenda configuráveis conforme modo, regras explicitadas.
- Não revalidar uma ficha já evoluída pelo preço de referência atual como se ainda estivesse na criação. Loot e compras posteriores não redefinem o orçamento inicial.

## 6. Motor de regras: catálogo completo ≠ automatização fictícia

Quatro níveis de suporte visíveis:
1. **Automático:** efeito executado e testado no motor; selo somente com testes.
2. **Parcial:** parte automatizada e partes declaradas (ex.: dano implementado, veneno pendente).
3. **Mestre:** efeito disponível para mesa com resolução manual, testes/rolagens/ajustes registrados.
4. **Consulta:** regra ainda não executável; visível em compêndio, sem botão enganoso.

No modo self-play/arena, usuários podem navegar por toda a base; bloqueios de ativação não implementada têm explicação objetiva e opção de preencher ficha para mesa manual. Para cumprir “tudo jogável” de forma incremental, construir motor orientado a efeitos tipados: dano/cura, bônus tipados e empilhamento por origem, resistência/imunidade/RM, CD e testes, duração/expiração, área/alvos e alcance variável, condições/contramedidas, alterações de atributos, ações, cargas e consumo, ataques mágicos/projéteis, invocações e efeitos de terreno. Nada de eval de descrição. Implementar famílias de efeitos com testes compartilhados em vez de centenas de switch cases independentes.

Sequência: bônus passivos e consumíveis comuns → magias e pré-requisitos de nível 0–3 → 4–6 → 7–9 → efeitos especiais de maior complexidade (deslocamento, voo, teleporte, transformação, invocação, dissipação, efeitos permanentes), expandindo modos e UI. Explicitar diferenças de arena limitada em relação à mesa. Manter animação sincronizada sem deixar a apresentação decidir acerto, dano ou consumo. Para magia com custo/ação inconsistente, rejeitar atomicamente antes de gastar recurso; ações de inimigo são validadas pelo mesmo motor.

## 7. Entregas incrementais (tarefas independentes com dependências)

| Fase | Entrega verificável | Dependência |
|---|---|---|
| 0 — auditoria | matriz de cobertura por tipo e nível, fonte/versão/licença, mapeamento IDs atuais e lacunas; snapshot testes/saves sintéticos | nenhuma |
| 1 — núcleo de dados | importador, JSON normalizado, tradutor/glossário, índices e relatório, adaptadores compatíveis, regras canônicas | 0 |
| 2 — compêndio | busca/filtros, detalhes completos, consulta contextual na loja/ficha/combate, selos de suporte, atribuição | 1 |
| 3 — economia e loja | catálogo inteiro consultável, adicionar ao carrinho/compra, itens mágicos e materiais, equipar/vender/usar, instância/cargas, controles servidor | 1; UI pode desenvolver junto com 2 |
| 4 — ficha e grimório | progressão correta até 20, classes/listas, CD, preparação, magia conhecida, talentos, requisitos, importação sem duplicação, gear slots | 1; integrar mudanças atuais do wizard |
| 5 — execução | famílias de efeitos, bônus/cargas/consumíveis, cobertura crescente de todos círculos, talentos, condições e testes; matriz de automação | 1, 3, 4 |
| 6 — campanha/mesa | regras privadas, permissões do mestre, disponibilidade por loja, histórico, loot/XP, save versionado e cooperativo, compatibilidade PvP | 2–5 |
| 7 — auditoria final | cobertura 100% da base aberta escolhida (ou exclusões justificadas), 100% dos itens com status de suporte, testes manuais e automáticos, docs de operação | todas |

Coordenação: separar branches por fase; um responsável pelo schema/IDs; agentes em paralelo só quando contrato compilado e congelado. Evitar conflitos com `CharacterWizard.tsx` já em modificação. Checkpoints pequenos com suite verde, revisão do diff e fast-forward/merge explícito; não limpar worktrees de terceiros. Publicar por etapa quando homologada e autorizada, sem migrar saves reais até teste de recuperação. Feature flags para adaptadores/loja nova/motor novo; consulta read-only pode estar disponível primeiro. Não despejar milhares de entradas sem detalhes ou sem o relatório de validação. No fim de cada fase registrar contagem por tipo, erros, funcionalidades realmente automáticas e pendências.

## 8. Cenários de aceite e regressão

1. Valandil Elarion, elfo feiticeiro 16: construir ficha completa com regras e talentos elegíveis, calcular espaços e conhecidas por círculo até 8º; no nível 18 testar acesso ao 9º. Ver lista de mago/feiticeiro mesmo quando nível ainda indisponível, sem afirmar acesso a magia proibida. Buscar versão PT/EN. Começar com saldo informado/validado de 259.965 PO (fixture), comprar itens de Carisma, resistência, proteção, varinha e pergaminho; conferir efeitos, troco, persistência e recarregar.
2. Guerreiro 1 e 16: comparar armas de portes diferentes, crítica/multiplicador, aprimoramentos +1 a +5, armadura/escudo e material especial; arma duas mãos desocupa escudo corretamente; talento de foco na arma mantém ID original.
3. Mago x feiticeiro x clérigo/druida/bardo/paladino/ranger: cruzar classes e níveis diferentes para mesma magia; aprendizado vs preparo vs espontânea, descanso, atributo insuficiente, componentes e custo. Sem lançar magia de lista errada ou aprender infinitas.
4. Anéis de deflexão concorrentes, bônus de resistência e aprimoramento de atributo: aplicar maior tipo quando regra manda, bônus de tipos diferentes somados; mudanças afetam CA, PV/atributos, CD e testes conforme regras.
5. Poções iguais em três unidades, varinha com 50 cargas conforme definição, uso inválido sem consumo, consumo válido exatamente uma vez; salvar/recuperar, troca e equipar não duplicam. Falha por ouro insuficiente e duas compras simultâneas; request repetido não debita duas vezes.
6. Item de referência, parcial e manual: todos aparecem pesquisáveis na loja/compêndio; se não comercializável ou uso não automático, motivo e regra completos. Mestre registra resolução manual; Arena recusa efeito que não conhece sem perder carga; nenhum selo falso.
7. Magias de toque, raio, cone, explosão, área persistente, resistência parcial, RM, alcance/duração que escala, dissipação, resistências, condições; testes de cada família com seed e histórico, nunca dano de animação.
8. Regressão de campanha: salvar e sair em capítulo 1–4; entrar depois com mesmo ou novo integrante, preservar moedas/inventário/equipamento, loot de uma única vez, progressão e versões; partidas PvP sem vantagem criada por alterações de catálogo no meio do combate.
9. Acesso: personagem de outro usuário não pode ser alterado; mestre só administra campanha própria; jogadores não veem segredos/itens não identificados indevidos. Compra simultânea em dois navegadores real.
10. Índice e tradução: identificar aliases acentuados e inglês, referências válidas, contagem cruzada com fonte pinada, nenhum produto protegido publicado sem autorização, termos consistentes. Navegação mobile teclado/leitor de tela, carga paginada e sem congelar tabuleiro.
11. Compatibilidade: fixtures de saves anteriores, IDs antigos e itens que eram gerados; sem fallback silencioso, sem perder equipamento, saldos ou feats. Testar rollback de flag/catálogo.
12. CI: Vitest focado e suite integral, TS/lint/build, smoke browser na ficha/loja/mesa e testes de integração da API/banco descartável; registrar números e commit. Não executar migrações destrutivas ou alterar dados reais durante validação.

## 9. Definition of Done

- O jogador encontra a regra, item ou magia pelo próprio jogo em PT-BR, com dados completos, fonte e suporte; consegue navegar entre ficha/loja/compêndio/combate sem perder estado.
- Cobertura total reportada e auditável para escopo aberto 3.5; todos os preços/descrições/propriedades vêm da mesma definição, sem registros duplicados; sem PDFs privados no Git.
- Todos os itens comercializáveis podem ser adquiridos com saldo válido, sujeito à política da campanha; demais têm motivo explícito. Uso conforme regra e suporte, sem mágicas fictícias. Itens ativos, efeitos e saldo persistem.
- A ficha pelo menos dos níveis 1–20 pode ser montada integralmente usando o catálogo; diferenças entre classes e prestígio transparentes. O mestre pode arbitrar regras avançadas ali mesmo.
- Nenhuma alteração em fichas/saves existentes sem migração comprovada, nenhuma mudança inesperada no combate, nenhum efeito declarado automático sem teste.
- As fases 1–4 são a primeira meta de produto: consulta integral, loja e criação/edição de ficha utilizáveis; depois evoluir a automação de cada regra até completar a matriz.

**Instrução para o Neon:** começar pela fase 0 + núcleo de dados da fase 1 em worktree isolada. Entregar auditoria, estimativa baseada em contagens reais, contrato de dados e primeiro lote vertical (uma arma, um item mágico, uma poção, uma magia) integrado à consulta e aos adaptadores, com testes e licença. Não criar uma nova loja paralela e não interferir nos worktrees de tokens/wizard; revisar com Rogério antes de avançar para mudanças de regras/saves. Depois executar as fases restantes com checkpoints pequenos.
