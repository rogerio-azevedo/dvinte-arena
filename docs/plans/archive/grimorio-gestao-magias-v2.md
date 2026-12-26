# Grimório V2 — gestão visual de magias por círculo e espaço

**25/12/2026, 22h41 (Cuiabá) · P1 · Solicitado por Rogério após feedback de Diego (Ramza).**
Plano de produto/implementação; não iniciar release concorrente com voo, Ficha Viva ou metamagias.

## Problema observado e resultado esperado

As duas capturas reais mostram a aba Magias de Ramza: pequenos cards de quantidade diária/CD no topo, domínios e catálogo em caixas separadas, depois uma lista única comprida de magias preparadas (por exemplo Anyspell Maior domínio 6º, Luz 0º, Bênção 1º, Círculo Mágico contra o Mal 3º repetido, Recitação 4º). Não se enxerga capacidade livre, ocupada, domínio reservado, nem repetições por círculo no mesmo ponto. O fluxo obriga lembrar o teto de slots e rolar muito. Objetivo: em até 2 segundos saber o que está preparado, o que falta preencher e o que foi gasto; em até 2 cliques começar a preencher um slot. A regra D&D 3.5 é fonte da verdade; melhorar UX, não liberar regras.

## Solução escolhida — preparar por espaço, não por lista infinita

Aba **Magias** ganha modo de trabalho com largura útil (desktop painel expandido/duas colunas dentro da ficha, sem token/equipamentos dominando área; mobile 390px uma coluna). Preservar design escuro/dourado existente. Cabeçalho sticky com conjurador/lista de classe, NC, atributo, progresso total e ação **Gerenciar preparo**/modo leitura; pequeno seletor por lista de classe quando multiclasse. Domínios e detalhes de classe viram seção recolhível, não ocupam meio da tela. Sem criar uma segunda ficha.

Exemplo ILUSTRATIVO (não representando o saldo real de Ramza):

```
GRIMÓRIO                         Clérigo • NC 13        [Descanso]
Preparados 22/34  •  12 livres   [Preparar] [Conhecidas] [Em combate]
[0º 6/6 ✓] [1º 5/7] [2º 4/7] [3º 5/8] [4º 2/6] [5º …] [6º …]

3º CÍRCULO   5/8 preparados   •  3 livres   •  CD 17
Normais 4/7                   Domínio 1/1
┌ Círculo Mágico contra o Mal ×2   [−] [+] ┐   ┌ [D] Magia do domínio ┐
│ Espinhos (Estacas)          ×1   [−] [+] │   │ origem: domínio ativo │
│ Vestimenta Mágica           ×1   [−] [+] │   └──────────────────────┘
│ [+ Preparar magia] ×3 espaços livres     │
└─────────────────────────────────────────┘
4º CÍRCULO   2/6 preparados  •  4 livres      [Expandir]
```

Cards do círculo clicáveis e com indicadores preenchido/parcial/vazio, números por escrito (cor não é único sinal), CD e slots totais/regulares/domínio; clique fixa o círculo e abre âncora, escolha “Todos” exibe visão geral expansível. Círculo expandido: cada ocorrência usa slot, cópias idênticas agrupadas com ×N e botões +/- (detalhes acessíveis com lista de ocorrências); espaços vazios explícitos, não apenas quantidade. Slot domínio separado com etiqueta/lista de domínios aplicáveis e botão “Preparar domínio”, sem multiplicar slots pela quantidade de domínios. Visual compacto, nenhum scroll dentro de scroll longo e listas paginadas/virtualizadas se necessário.

Ao clicar em `+ Preparar` em círculo normal ou domínio, abrir seletor lateral/modal com filtro pré-configurado da classe/círculo/tipo do espaço, busca PT/EN accent-insensitive, opções elegíveis primeiro, nome/escola/tempo/alcance/duração/resumo, suporte motor/manual/referência etiquetado, informações completas no popover já existente. Não mostrar magia impossível como selecionável. Filtros úteis: escola, origem/domínio, role (buff/debuff/cura/dano/controle quando metadado suportar), favoritas e já preparadas. Exibir quantas cópias e saldo; permitir preparar múltiplas cópias com confirmação de quantidade, se transação suportar. Mostrar magias de círculo menor em slot maior somente quando legal e com legenda círculo original→slot usado, metamagia quando runtime disponível. Retornar ao mesmo círculo sem perder busca/scroll. Não ocultar domínio de classe de prestígio nem permitir escolher fora das regras atuais.

### Conjuração preparada vs espontânea
- Clérigo/Druida/Paladino/Ranger/Mago: view **Preparadas**, com espaço já preparado, vago, consumido (apenas em snapshot atual), domínio diferenciado; Mago usa view **Grimório inscrito** separada, não confundir inscrição com preparo. Conhecidas/repertório fica em catálogo, não misturado com slots. Nenhuma substituição silenciosa de magia repetida.
- Feiticeiro/Bardo: view **Conhecidas por círculo**, limite de magias conhecidas separado de *espaços diários de conjuração*, sem falso preparo por cópias. Na sessão, slots restantes por círculo e repertório disponível (não amarrar spell count como preparação). Separar outros recursos (invocações/at-will, binder etc.), sem encaixar indevidamente em círculo/slots.
- Multiclasse: `listId`/progressão de conjuração independente, CD/atributo próprios; mesma magia em duas listas pode ter círculos/slots distintos. Domínios do clérigo, escolas especializadas se suportadas, dados de prestígio conforme progressão real. Não somar ou fundir pools independentes.
- Durante combate: **Em combate** readonly/projeção autorizada mostra por círculo slots preparados disponíveis/gastos, origem, cópias e recuperação; conjurar pelo botão/ActionBar já existente, nunca resetar consumo nem preparar durante a luta por um clique de UX. Integrar Ficha Viva buffs/debuffs em seção distinta (efeitos ativos != magias preparadas), preservar busca por círculo já em produção. Descanso com confirmação contextual: manter preparo e recuperar recursos quando legal vs limpar preparo/reorganizar claramente separados; nunca redefinir só por abrir a aba.

## Pontos técnicos e riscos confirmados

`components/sheet/SpellsPanel.tsx` já tem `browseCircle`, busca `fetchCompendiumSearch`, `dailySlots`, header de progressão primária, `preparedMap` e `domainPreparedMap`, renderização final flat; `CharacterSheet` monta aba em diferentes contextos. `lib/server/grimoire.ts:dailyGrimoireSlots`, `slotsForProgression`, `applyGrimoireCommand` calculam saldo/guardas. `CharacterGrimoire.preparedSpells` usa keys "3" ou "cleric:3" e arrays com repetições, `domainPreparedSpells` é reservado. `GrimoireCommandInput` cliente não inclui listId apesar de backend prepare aceitar; unprepare busca primeira chave compatível com círculo/ID sem listId. Risco: remover magia da classe errada. Além disso `normalMax` subtrai domínio apenas quando já preenchido; pode permitir preenchimento normal do slot reservado e depois domínio extra. Confirmar via teste e corrigir sem excluir nenhum preparo antigo: projetar estado de sobreocupação e pedir reorganização legal; validar capacidade normal/domínio independente e impedir novos excessos; não alterar ficha real. Se regras especiais/variante justificarem exceção, documentar, não simplificar indiscriminadamente.

## Fatias de implementação

### A — modelo único de capacidade e seleção
- [x] Extrair/reusar função pura do cálculo canônico para `GrimoireCircleView` por progressão/listId, circle, NC/CD, normal cap/prep/free/gasto, domain cap/prep/free/gasto, known cap, IDs/ocorrências, spell native circle/slotCircle/origem/meta quando existente. Fonte de verdade `dailyGrimoireSlots` + regras do servidor/shared lib; não duplicar derivação na UI. Capacidade real e origem de cada slot (base/bônus/reservado), validação de atributo de classe, dados legados e states sem progressão; runtime vs build separados.
- [x] Corrigir explicit `listId`, `slotKind`/domainSlot e seleção de ocorrência no prepare/unprepare (backcompat apenas se unambíguo). Teste multiclasse com mesma spell/circle em duas listas, repetir duas cópias e remover uma; domain reserved normal capacity independente, overbook legado read-only alerta/reparação manual, não truncar. API valida ownership/contexto, permissões, revisões, não permite preparar fora da janela legal. Atomicidade de Replace e batch qty se ofertados; se operação atômica não existe, oferecer remover+preparar em duas interações claras, sem inventar sucesso. Testar erros, conflito, idempotência, sem perda de dados.

### B — layout e fluxo de preparo
- [x] Implementar `GrimoireOverview`, `CircleTabs`, `PreparedCircleCard`, `SlotPicker` (nomes flexíveis), reuso `SpellsPanel`/CharacterSheet, catálogos e info existentes; sem exigir drag/drop, interação por teclado/touch e foco, target >=44px. Barra de círculos sticky desktop/mobile, todos vs um, contador e vagas visíveis. Escolha contextual e quantidade com estado loading/erro/feedback imediato, sem scroll reset. Compactação de domínios e afins; modo expandido da aba se necessário, sem remover outras abas/token.
- [x] Pesquisa funcional e filtrada por lista/círculo/slot kind, loaded/pagination acima de 100 resultados, catálogo referência separado, cancel concurrent query e debounce, manter nome PT/EN. Status vazio, círculo inacessível só consulta, tooltip de regra/motivo. Distinguir tags de suporte do motor: magias manuais podem ser legalmente preparadas mas não falsamente executadas. Atalhos +/−, confirmação para limpar/preparos em massa e não disparar ações sem intenção. Prévia de saldo antes de confirmar.
- [x] UX visual: desktop 1280×800 e 1440×900; tablet e mobile 390×844, no overflow horizontal e sem modal que cobre botões principais, scroll natural, acessibilidade leitores de tela. Demonstrar fixture 8 slots de 3º (7 normal+1 domínio), vários círculos, 30+ preparações. Capturas before/after para Rogério/Diego.

### C — integração com runtime e metamagias
- [x] Adaptar prepared/known/spell slot projection ao combate atual, sem escrever em original: distinguir preparado, restante, gasto, domínio; campanha gm_hero vs Arena Sandbox e conta; persistência/isolamento e reconexão. Falta de snapshot: mostrar “preparo cadastrado”, nunca inventar saldo gasto. Edição no contexto autorizado, não criar segunda build. Integrar Ficha Viva (buffs/debuffs e duração) sem bloqueá-la; manter ActionBar busca/círculo, categorias e UX voo.
- [x] Preparar UI extensível a `metamagia-divina-magia-persistente.md`: explicitar círculo original e espaço ocupado, Estendida/Persistida, gasto de expulsões e duração prevista somente se backend suportar. Não exibir ação que ainda não é implementada; preparar slot maior/metamagia legal segundo contrato e regras, não conceder talentos. Filtros continuam intactos.
- [x] Testes de integração preparado/espontâneo/multiclasse, 0º, domínio 1º–9º, spell repeated, overbook, mesma magia em diferentes listas, preparo superior permitido/bloqueado, descanso mantém/limpa explícito, sessão em andamento não altera indevidamente, Arena Sandbox não persiste. Usar fixtures; não mudar Ramza real. Testar diferentes papéis e privacidade, mobile e teclado.

### D — gates e entrega
- [x] Typegen, TSC, ESLint, testes e build, QA visual e E2E na tela de uso real, falhas explicitadas (não relaxar testes). Checkpoints pequenos, worktree `feat/grimorio-gestao-magias-v2` a partir de origin/main atual. Não mexer no checkout principal nem worktrees do voo/Ficha Viva/DMM.
- [ ] Coordenação de release serial e rebase preservando busca, cura, voo/Ficha Viva; se sobreposição com Ficha Viva/Metamagia, ordem preferencial Ficha Viva → Grimório V2 → Metamagia (ou integrar metamagia depois de gates), nunca perder commits Codex. Verificar implantação canonical SHA/Vercel Ready e smoke no teste (sem Diego real). Usuário valida; arquivar somente com entrega comprovada.


## Encerramento da implementação — 26/12/2026

Implementação integrada no checkpoint `c85c09b` (2.315 testes ativos aprovados; 57 testes dependentes de banco descartável não executados nessa rodada). Integração sobre o bestiário publicado `789b357` em `eb04864`. Arquivamento autorizado por Rogério, com publicação serial condicionada aos gates finais. Homologação pelo jogador e validação em banco descartável continuam registradas quando aplicáveis; este arquivo preserva as evidências e o histórico original.
