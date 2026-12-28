# Magias SRD 3.5 — execução paralela por contrato
## Pendências após a integração de 27/12/2026

- R0 — concluir a indicação de disponibilidade na barra de ações.
- R1 — ligar o adaptador à Mesa do Mestre e validar permissões, relógio e dados privados. As três magias de exploração estão disponíveis em História Solo e Co-op nos contextos compatíveis. Ver [relatório de integração](r1-runtime-integracao-status.md).
- R2 — integrar Despedaçar ao combate e validar os alvos e objetos elegíveis. Coluna de Chamas e Infligir Ferimentos em Massa já usam o motor. A classificação parcial continua válida.
- R4 e invocações permanecem em desenvolvimento separado.

## Planejamento original de 26/12/2026

Complementa [plano mestre](./automacao-integral-magias-srd35.md) e [prioridade Ramza/Summit](./prioridade-magias-ramza-summit.md). **Autorizado para desenvolvimento, não publicação.** Base publicada auditada `5184a4f`, P2 candidato em revisão; confirmar origin/main antes de integrar. Unidade de entrega é família/contrato, não badge. 70 ocorrências preparadas reais nas duas cópias de teste auditadas, 11 sem rota (9 IDs). Não ler novamente fichas reais nesta execução.

## Três frentes que podem iniciar juntas

| Linha | Plano individual | Worktree / branch | Entregável autônomo | Arquivos compartilhados proibidos na fatia |
|---|---|---|---|---|
| R0 | [UI e suporte honesto](./magias-r0-ux-suporte.md) | dvinte-spells-r0-ux-2612 / feat/spells-r0-ux-2612 | UI real no grimório e compêndio + apresentação reutilizável | ActionBar, controles Arena, engine, contratos, APIs, stores |
| R1 | [Utilidade/exploração](./archive/magias-r1-utilidade-exploracao.md) | dvinte-spells-r1-utility-2612 / feat/spells-r1-utility-2612 | especificações validadas e resolvers puros, eventos tipados, fixtures e contrato de adapter | engine, catálogo/runtime, lib/campaign/exploration existente, stores, Jornada, resolução de rolagens |
| R2 | [Dano e energia negativa](./archive/magias-r2-dano-energia-negativa.md) | dvinte-spells-r2-damage-2612 / feat/spells-r2-damage-2612 | funções puras e specs de resolução Shatter, Inflict Mass e divisão Flame Strike, testes de integração planejados | engine, dispatcher, effects.ts, P1B/P2 existentes, types comuns, UI, APIs/stores |

Cada plano tem allowlist e testes próprios. Não criar arquivo de regras concorrente com P2 só para antecipar alteração compartilhada. Tipos locais podem referenciar tipos existentes sem estendê-los. Não anunciar R1/R2 utilizáveis em produção até o adapter/dispatcher real ser integrado e homologado. R0 pode entrar antes; R1/R2 entregam fundamentos testáveis agora, não endpoints fictícios.

## Protocolo de integração e recursos

- Mac com cerca de 14 GiB disponíveis na inspeção: worktrees ~0,5 GiB cada; compartilhar somente dependências imutáveis da árvore principal por symlink ignorado, sem npm install/ci nela. Nenhum build Next simultâneo, nenhum banco real. Vitest focal maxWorkers=2, TS focal/full se memória permitir; um único gate final TS/lint/build/full maxWorkers=4 em árvore QA. Sem trocar assets. Se faltar espaço, pare cache/build e reporte antes de criar cópia adicional, não apague árvores alheias.
- P2 correção de saves/rolagens segue em sua própria árvore; P3 rolagens complementares, Jornada e MCP grimório não são subtarefas destas três. Após P2 gate/publicação, rebase/cherry-pick R0–R2 no main novo; integrar adaptadores serialmente por um integrador designado, não três agentes no dispatcher. Alocar R2 primeiro no engine (dano/energia), R1 em seguida em exploração após contrato Jornada/P3, retomando testes de rolagens reais/ACL em cada fatia. Se uma dependência não estiver pronta, fazer merge de módulos puros/testes sem registrar capacidade, ou preservar commits para integração posterior; não simular disponibilidade.
- Interface transversal: ID canônico, origem/classe/círculo/ocorrência, custo antes/depois, plano de rolagem e RNG autoritativo, estado efetivo, alvo percebido/LoE/altura, eventos canônicos e replay, duração/clock, efeito real imediato quando aplicável. Reusar P0/P1A/P1B/P2 e matriz sem duplicar motor. O UI pode distinguir existência de rota de autorização/ação legal; nunca oferecer cast sem confirmação de `getLegalActions`.
- Integração QA em worktree nova após commits limpos dos três; gate focal e regressões existentes, TS/lint/build/full, PG exclusivo descartável com duas contas/retry/CAS, navegador real desktop 1280–1440 e 390px mobile. Entrada: Personagens → grimório/preparo → Arena Local ou aventura nova → ActionBar → ação/dado/log/ficha; Mesa/coop/MCP apenas quando capacidades reais e projeção forem homologadas. Não mexer em sessão em andamento, não recarregar slots nem sobrescrever ficha global/campanha. Nenhum push/deploy por agente, só root após aprovação. Atualizar matriz e planos no commit de integração comprovado.

## Próxima onda, planejada e não iniciada

1. **P3-A Transformações/verticalidade:** Enlarge Person registrado em D1, Reduce Person, Animal Growth, Alter Self; tamanho/ocupação, casting 1 rodada, causas de expiração e alcance. Iniciar módulo puro próprio somente após alinhamento do contrato forma/equipamento/voo e integração rolagens; depois Call Lightning, Flaming Sphere, Air Walk, Water Breathing/Walk. Não supor Druida 8 com círculo 5+.
2. **P3B Invocações:** ramo independente de catálogo/validação de listas e ciclo de vida puro pode começar depois de P2 quando R0 libera equipe. Summon Monster I e VII preparados, Nature's Ally conversão legítima. Gate de integração necessita tempo de conjuração, iniciativa/turno, footprint/LoE, projeção/controle, despawn sem XP/loot, sem duplicar Dino. Não registrar VII antes da progressão/listas homologadas.
3. **R4 Dictum e descritores:** regra clérigo/domínio, restrição de alinhamento/divindade, DV/NC/RM, audit GM para exceção de campanha (não global). R4 e demais P4–P6 continuam no plano mestre. Não misturar com Create Undead/invocações ou adulterar ficha para habilitar.
