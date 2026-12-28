# Homologação de três selos — 28/12 (metadados apenas)

Base `9824a5d` (integração futura P7/Salto/Remover já presente). Aprovado elevar **somente a Parcial** os três IDs abaixo: sem mudança em execução, autorização, slots, regras, conteúdo de P7, inventário, banco ou fichas reais.

| ID | Prova delimitada | Não alegar |
|---|---|---|
| `finger-of-death` | QA real Next/Chrome Arena Online PvP mobile 390 (SHA `6f40b6b5`), Fortitude manual pelo dono do alvo, gasto de preparo após reload; motor comum e regressões | Mesa/História/Arena Local como fluxo homologado, exploração, MCP, ativação por itens |
| `power-word-kill` | Mesmo QA, morte de alvo elegível, sem TR, consumo após reload | Mesmo limite; sem exposição de alvo/limiar secreto por selo |
| `draconic-polymorph` | QA SHA `9121e578`: Chrome real Arena Online PvP desktop 1280×900 e mobile 390×844, conta sintética, dois lobbies `startPvpCombat`, preparo Anyspell Maior por fixture `prepareAnyspellOnBuild` (pergaminho arcano → Dom6), clique Transformar em Troll de Guerra POST200, reload FOR39/CON31/slot/forma, GLB HTTP200. PG descartável 4/4: draconic-polymorph-db 2/2 (Mesa GM rito + encontros/reversão/ACL, Arena PvP persistência/projeção), Anyspell/P0 1 cada | Ritual feito pela UI neste browser smoke, leitura/ativação direta de pergaminho, outras formas/listas/modos, exploração/MCP |

Usa `verifiedPriorityIngress` para Arena PvP e `limitationsPt` específicas (Mesa Dracônica comprovada pelo PG, sem alegação de Chrome Mesa). Selo e rotas de autorização permanecem independentes: a UI atualiza etiqueta/limites mesmo com snapshot antigo Consulta, sem mover transformação para botão cast genérico ou conceder ação legal. Modos declarados estreitos: Arena para Dedo/Matar, Arena/Mesa para Dracônica; as demais superfícies de execução permanecem `reference` nesta prova. Parser, verbetes, índice e hash do manifesto alinhados; 617 magias = 61 Automático, 64 Parcial, 492 Consulta; contagens de execução idênticas à base.

QA de código desta fatia **pendente**: sem suites, TS, build ou PG rodados no Mac (disco/coordenação). `git diff --check` em CRLF. Focais Cloud sugeridos: `verified-priority-ingress.test.ts` (inclui UI stale scope e não promoção P7/Ray/Salto/Remover), `instant-death.test.ts`, `draconic-polymorph-runtime.test.tsx`, `compendium.test.ts`, `R0HonestSpellUx.test.tsx`, P0/P1A/P1B/P2; hash/reimportação integral só quando a fonte SRD pinada estiver disponível. Não promover a Automático, não publicar antes da coordenação Cloud.
