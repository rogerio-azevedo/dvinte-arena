# DVinte — fila de planos e checkpoints
## Entregas integradas em 27/12/2026

- [O Cofre que Respira](archive/historia-cap5-cofre-mimico.md) encerra o encontro do capítulo 5 e a entrada automática na exploração após a vitória.
- [R1](archive/magias-r1-utilidade-exploracao.md) e [R2](archive/magias-r2-dano-energia-negativa.md) encerram os módulos de regras. As [integrações pendentes](magias-execucao-paralela.md) continuam ativas.
- Dados inclinados preservam o resultado e as etiquetas de inimigos derrotados ficam ocultas. A seleção de magia usa a ocorrência preparada escolhida. As quatro primeiras rodadas de validação do compêndio distinguem uso parcial de automação completa.

## Auditoria anterior

**Auditoria de 26/12/2026 · rodada 6, mais checkpoints de UX integrados sobre `375344b`.**

Este índice é a entrada única da fila. **20 planos permanecem ativos**, dos quais **15**
estão nas cinco frentes prioritárias, **1** é o novo plano transversal de automação integral das magias (proposta, implementação pendente), e **4** em backlog fora delas. **16 planos ficam
arquivados** (trilha musical A/B encerrada no escopo e autorizada em 26/12; demais planos mantêm lacunas próprias comprovadas).
Arquivar significa mover o documento de uma entrega concluída para `archive/`, nunca excluir código, arte, testes ou histórico.
Os textos antigos são especificações históricas: use primeiro o status atualizado no topo
e o último checkpoint, não a descrição inicial de um gap já corrigido.

**Legenda:** Publicado = checkpoint incorporado à main já publicada, com evidência no histórico.
Parcial = parte implementada, outras fatias explícitas em aberto. Piloto = funcionalidade
existente, ainda em homologação e/ou sujeita à política/flag. Backlog = manter a referência,
sem iniciar em paralelo agora. Checkpoint integrado = incorporado à base auditada, sem
presumir Ready do deploy da rodada 6. Esta auditoria é documental; não reexecutou deploy,
smoke de produção ou acessou dados de jogadores. Não presume que as flags piloto estejam ligadas.

## Cinco frentes prioritárias — o que falta fazer

| Frente | Já entregue / evidência | Próxima entrega e limite |
|---|---|---|
| **1. Metamagia** | DMM Persistente/Estender, preparo, pré-buff GM, Poder/Favor Divino, preparo de domínio, expulsão/destruição/repreensão, Expulsão Maior e cura espontânea positiva de toque imediata (até H4, `19d3eb7`); execução real em Postgres descartável, descanso/idempotência e ficha intacta. | Cura em massa/negativa, origem manual/metamágica, tempo/interrupção/AoO, fuga/comando/voo da expulsão e História; Permanência e pré-buff Sandbox legal ainda abertos. QA com Diego/piloto. |
| **2. Mesa GM, ausência, Sandbox e Lobby** | Base criador/paridade/leases, Treino Tático separado; [GM e lobby protegido](../qa-mesa-segunda-20261226.md), [coop 3→4/restart real](../qa-coop-restart-20261226.md), [browser GM/jogador, ausência/reassumir e SSE](../qa-mesa-browser-ausente-20261226.md), [PvP Sandbox 3×3 completo e revanche](../qa-pvp-sandbox-3v3-20261226.md): hash oficial de ficha/XP/itens idêntico, ACL e sigilo testados. | Gates críticos locais concluídos. Piloto/flags de produção, sessão humana real e longa, criação protegida com flag, P2/P3 avançados e sigilo de todos tipos de handout. MCP de PC ausente somente com política/consentimento aprovado; proposta UX de entrega voluntária imediata à IA e retomada na própria Mesa ainda aberta. |
| **3. Cloud of War** | Blindsense sem posição exata, invisibilidade adjudicada e quebra ofensiva na Mesa/História, supressão antimágica de sentidos/luzes ancoradas, marcação individual de Observar (`5830ef1`); projeção A/B e DB descartável. | Integrar Observar/Ouvir a custo e testes opostos, posição suspeita, silêncio/faro, antimagia além da percepção e invisibilidade executável com contrato de sigilo da Arena/OFF. Homologação 3D simultânea real; invisibilidade de PC para aliados conforme percepção, com projeção segura, nova proposta aberta. |
| **4. IA, testes e opostos, exploração** | Agarrar/soltar, constrição, avaliação de áreas/saves sob percepção, pós-acerto e saídas por CD real, Sono DV/despertar, armadilha de flecha contra CA (`3b83369`). Valdória: 12 capítulos jogáveis e sete intros VI–XII com locução publicados. | Catálogo de habilidades especiais, múltiplos agarradores/arrasto, economia e terreno; Presença Aterradora, Sono 1 rodada/interrupção, P2/P3 pendingCheck, controle mental, editor GM e armadilhas/charadas restantes de §15. QA real multiusuário. |
| **5. Verticalidade** | V0/V1, voo A–D, impacto opt-in/placar e preview espacial Arena Local/Mesa/ensaio, subida curta, descida deliberada, salto longo com corrida e escalada com apoios/mãos livres até patamar (`4c3dd29`); Treino Tático e QA local. | Escalada suspensa contínua, mãos/equipamentos e escalada racial, salto alto/agarrar bordas/lacunas, superfícies sobrepostas. Impacto: FX de onda/poeira e perda de voo fora de Forma Selvagem, Mesa autenticada com duas perspectivas. |

**Critério para encerrar:** checklist restante validado no ponto de entrada real, com
regressão automatizada, teste sintético descartável quando houver DB, build e evidência
de publicação. Não confundir teste de componente/local com sessão real de produção.
Revalidar base antes de desenvolver e coordenar releases isoladas; nenhum gap deve
ser aberto novamente apenas porque aparece no texto histórico.

## Novos checkpoints de UX — concluídos no escopo, integrados sobre `375344b`

- **Partidas locais:** lixeira individual com confirmação nomeada, cancelamento, exclusão apenas do slot, preservação de outras partidas e proteção contra recriação por aba antiga (`95c21de`).
- **Entrada cooperativa de Valdória:** CTA direto em `/campaign` para criar campanha privada online e acessar campanhas/convites (`27fbf32`), sem misturar saves locais com sessão de servidor. [QA combinada](../qa-story-coop-entry-20261226.md): desktop/mobile, dois jogadores, exclusões sintéticas, retomada e revisão preservada (`8dfbd67`).
- **Painel de magias:** seleção responsiva maior, pesquisa/filtros fixos, scroll interno e ajuste ao viewport visual móvel/teclado (`8e92758`). QA da fonte em quatro viewports e regressões de ActionBar; não altera magias disponíveis, slots nem regras. Não reabre Grimório V2 arquivado.

Também integrados: **exploração pós-combate** com legendas/fontes responsivas e quiz de percepção com alternativas embaralhadas por ocorrência persistida (sem alterar resposta correta nem reabrir a aventura).

Estes checkpoints não possuem plano ativo independente a arquivar; são checkpoints integrados, não evidência de deploy Ready ainda. Nenhum plano maior foi dado por encerrado.

## Checkpoints recentes — 26/12/2026

- [Prévia de equipamento](archive/equipamento-comparacao-previa.md): publicada em fd86110, comparação canônica com ganhos/perdas legíveis, CA normal/toque/surpresa, dano, movimento, DES, penalidades e falha arcana. Plano encerrado somente neste escopo; não altera regra de Forma Selvagem.

- [Rolagens interativas / agência do jogador](rolagens-interativas-agencia-jogador.md): P3 complementar e HUD publicados em `22d9a191`, RM, opostos e exploração interativos com sigilo; invocações do Bruxo, famílias P2 de RM não adaptadas e piloto humano ainda abertos.
- [Jornada contínua / recursos e acampamento](historia-jornada-recursos-acampamento.md): checkpoint integrado `b0fc873`, autorizado para publicação. PV, consumíveis, companheiros, slots gastos e relógio persistem entre encontros; repouso SRD, 12 eventos noturnos, preparo explícito e importação inicial Anyspell validada, com testes de integração descartável e Chrome Solo/Co-op 1280/390. Piloto humano e limites avançados permanecem ativos.

Os números da auditoria histórica no cabeçalho não incluem todos os subplanos adicionados depois dela; os checkpoints acima não fecham planos maiores.

## Plano ativo transversal — automação integral das magias

[Automação integral das magias SRD 3.5](automacao-integral-magias-srd35.md) e [inventário nominal das 615 entradas](automacao-integral-magias-srd35-inventario.csv): `61` automáticas, `5` parciais e `549` de consulta; o denominador futuro de entradas jogáveis é `612`. Baseline histórica dos selos do catálogo. Plano macro ativo por famílias/contratos, sem duplicar motores. [P0](automacao-integral-magias-srd35-p0-matriz.md), [P1A](automacao-integral-magias-srd35-p1a-matriz.md) e [P1B](automacao-integral-magias-srd35-p1b-matriz.md) entregues; [P2](automacao-integral-magias-srd35-p2-matriz.md) publicado em `73678f2` (17 magias, 16 conjuráveis e 1 bloqueada por componente obrigatório; TRs humanos, sigilo e consentimento). Os selos não foram promovidos automaticamente. P3, P3B, P4, P5, P6 e lacunas declaradas nas matrizes permanecem ativos. [R0 — UI de suporte honesto](magias-r0-ux-suporte.md) integrado, homologado e autorizado para entrega parcial; R1/R2 continuam em worktrees independentes (não conjuráveis por antecipação). [Prioridades Ramza/Summit](prioridade-magias-ramza-summit.md) e [orquestração](magias-execucao-paralela.md).

## Planos ativos por frente

| Plano | Situação e uso |
|---|---|
| **1.** [Metamagia Divina / Magia Persistente](metamagia-divina-magia-persistente.md) | Parcial publicado. Plano canônico da frente 1. |
| **1.** [Subplano Metamagia/Permanência/Anyspell/pré-buff](subplano-metamagia-divina-persistente.md) | Complemento, não segunda implementação. Manter Permanência e demais remanescentes. |
| **2.** [Campanha narrada — paridade](campanha-narrada-paridade.md) | Base e QA crítico local concluídos; casos avançados e piloto real. |
| **2.** [Criador de campanha do Mestre](criador-campanha-mestre.md) | A–F entregues; piloto/homologação de uso real. |
| **2.** [Modo Campanha Mestre](modo-campanha-mestre.md) | Base publicada; P2/P3 e homologação. |
| **2.** [Copiloto MCP — Mestre](copiloto-mestre-mcp.md) | Piloto funcional; segurança/consentimento/fluxo avançado. |
| **2.** [MCP — grimório de personagens](mcp-grimorio-personagens.md) | P0/P1/P2 parcial honesto/P3 integrados e re-homologados em QA sobre `73678f2` com R0. [Subplano P2 downtime/fontes](mcp-grimorio-p2-downtime-fontes.md): A1/A2 Anyspell Mesa e B2b/C2 estudo físico/inscrição, UI e API piloto homologados localmente, migrações privadas renumeradas 0035–0039 preservando 0033/0034 publicadas; **release separado, depende de autorização expressa para migrações antes do código e flags OFF**. MCP inscrição e ficha global (D) permanecem preview/manual; ver limites e roteiro de release no subplano. |
| **2.** [MCP NPCs/personagens](copiloto-mcp-npc-personagens.md) | Base de NPCs e fichas; validar fluxo completo até ensaio/mesa. |
| **2.** [Lobby multiplayer/coop](neon-lobby-multiplayer.md) | Base e gates locais 3×3, coop e retomada aprovados; piloto real pendente. |
| **3.** [Cloud of War e visão dinâmica](cloud-of-war-visao-dinamica.md) | Parcial publicado; visão, luz, sigilo e homologação. |
| **4.** [IA tática e agarrar](ia-tatica-monstros-agarrar.md) | Parcial publicado; ampliar táticas válidas por habilidade. |
| **4.** [Habilidades extraordinárias da Forma Selvagem e Metamorfose](habilidades-extraordinarias-forma-selvagem.md) | Catálogo e manobras até B3b integrados. Permanecem em aberto os ataques sem fonte confirmada e os efeitos secundários de veneno. |
| **4.** [Testes, resistências e opostos](testes-resistencias-e-opostos.md) | Parcial publicado; P2/P3 e efeitos restantes. |
| **4.** [Exploração/perícias/interação](exploracao-pericias-interacao.md) | Parcial publicado; experiência sensorial e desafios. |
| **4.** [Valdória 04–12](valedoria-capitulos-04-12.md) | 12 capítulos e intros VI–XII narradas publicadas; §15 ainda aberto (perícias, charadas, armadilhas). |
| **5.** [Verticalidade tática](verticalidade-tatica.md) | Voo/subida/salto longo/escalada com patamar; V2 contínua e V3 restante. |
| **5.** [Impacto de criaturas em queda](impacto-queda-criaturas.md) | MVP/placar e prévia espacial local/Mesa/ensaio; FX e homologação multiusuário. |

Guias de suporte (não criar novos planos duplicados): [controle temporário de PC ausente](../ops/controle-temporario-pc-ausente.md),
[Arena Sandbox](../arena-sandbox-audit-and-ops.md), [presença no Lobby](../lobby-presence.md),
[PvP](../lobby-pvp.md), [campanha online](../campaign-online.md), [cinematográficas Valdória](../campaign-valdoria-cinematics.md).

### Backlog preservado (fora das cinco prioridades)

| Plano | Motivo para preservar |
|---|---|
| [Modo Aventura — experiência V3](modo-aventura-experiencia-v3.md) | Expansão criativa de Valdória: exploração 3D, side quests, objetivos/bosses, decisões, mídias e QA. Não reabre 12 capítulos nem 7 intros publicados; usa motores das cinco frentes. |
| [Compêndio SRD/Loja/Grimório](compendio-srd-loja-grimorio.md) | Escopo de catálogo amplo, parcialmente publicado; expansões e cobertura de regras ainda abertas. |
| [Catálogo de sons da Mesa](catalogo-de-sons-mesa.md) | Soundboard existente; extensão/qualidade auditiva ainda não aceita. |
| [Redesign de áudio](codex-redesign-audio.md) | A/B e aprovação auditiva específica pendentes. Não confundir com locução cinematográfica. |

**Backlog específico de UX (sem novo plano duplicado):** CompanionPanel ainda não está montado
na ficha global/Mesa, embora componente e API existam. Preservar o filtro de proprietário/
flag, gerenciamento legal de espécie/treino/dispensa, mobile, e aviso de que a próxima partida
recebe a configuração. Cura visual imediata (`c3649f3`) e CTA Arena Local (`95be213`) já
incorporados; não reabrir runtime Dino. Especificação original no histórico `c85be12:docs/plans/companion-ux-cura-arena-local.md`.

## Arquivados — concluídos no próprio escopo

Auditoria rodada 6: não mover planos parciais só porque possuem um checkpoint entregue.
O subplano de Metamagia ainda abriga Permanência e pré-buff Sandbox; paridade, criador,
Mesa e Lobby possuem critérios de casos avançados/piloto distintos. A seção 15 de Valdória
continua aberta apesar da aventura e cinematográficas concluídas.

| Plano | Evidência / limite do fechamento |
|---|---|
| [MCP economia, inventário e equipamento](archive/mcp-economia-equipamento-personagens.md) | P0–P3 completos, cotação e verificação humana, permissão granular, transação atômica, 45 focais PG/2.741 regressões e QA real desktop/mobile. Autorizado para publicação; Ready da release integrada ainda a confirmar. |
| [Trilha musical dinâmica — A/B](archive/trilha-musical-dinamica.md) | Três originais aprovadas por Rogério, mixer/autoplay/crossfade, ACL global, QA WebAudio desktop/mobile e PG descartável. Autorizada para publicação; Ready/smoke dependem da release integrada. |
| [Forja — distribuição automática](archive/forja-distribuicao-automatica-atributos.md) | `6b7e096` Ready, QA desktop/mobile registrado. |
| [Nightstick — catálogo](archive/nightstick-catalogo.md) | `a19e6c3`, catálogo/ficha/compra/venda; pool DMM continua na frente 1. |
| [Feras lendárias (Codex)](archive/codex-bestiario-ferais-lendarios.md) | `dd31578`, Hidra, Quimera, Wyvern e Bulette com arte e testes. |
| [Criaturas míticas (Neon)](archive/neon-bestiario-criaturas-miticas.md) | `2803245`, Coruja-urso, Harpia, Medusa e Monte ambulante. |
| [Bestiário lote 5](archive/neon-bestiario-lote-5.md) | `57c9f1c`, Bugbear, Ettercap, Troll e Minotauro. |
| [Bestiário lote 6](archive/neon-bestiario-lote-6.md) | `9c800de`, Worg, Ankheg, Grifo, Basilisco e Mantícora. |
| [Formas selvagens — upgrade Astra](archive/upgrade-visual-formas-selvagens.md) | `f045b4c`, 76 auditadas: 66 refeitas, 10 preservadas; Dino intacto. [CSV](wildshape/audit.csv) fica no caminho original para não quebrar script de auditoria. |
| [Voo — A a D](archive/voo-combate-aereo.md) | `8fe75dd`→`156d301`, QA e correções `0dd22e6`, `e482cce`; não fecha V2/V3 geral. |
| [Exceção individual de tendência](archive/excecao-alinhamento-mestre-ramza.md) | `3f6abd7` + `0cecbfb`, mecanismo publicado e E2E registrado; não atesta estado atual da ficha real. |
| [Ficha Viva](archive/ficha-viva-buffs.md) | Core `8662f1d`, checkpoint anteriormente arquivado `76ea643`. |
| [Grimório V2](archive/grimorio-gestao-magias-v2.md) | Core `8662f1d`, checkpoint `76ea643`. |
| [Anyspell/Anyspell Maior](archive/anyspell-preparo-arcano.md) | Core `8662f1d` e ajustes posteriores; demais metamagias na frente 1. |
| [Ataques totais iterativos](archive/ataque-total-manual-iterativos.md) | Core `8662f1d`, checkpoint `76ea643`. |
| [Anyspell Maior/Metamorfose Ramza](archive/hotfix-anyspell-polymorph-ramza.md) | `77333ed`, `a379e82`, hotfix homologado; ameaças/AoO e capacidades extraordinárias continuam frente 1. |

**Runtime do companheiro / Summit e Dino Sauro:** encerrado no histórico `c85be12`,
com runtime E2E `ee96766` (Postgres descartável, rotas reais e UI 390px/desktop),
Arena multiplayer e treino real de duas rodadas, iniciativa/ataques, veneno, movimento,
AoO, controle e tokens distintos; readback confirmou os dois companions 39/39, revisão 1
intacta. Documento histórico: `c85be12:docs/plans/archive/companion-runtime-arena-campanha.md`.
Não reabrir o P0 por causa da UX de gerenciamento descrita no backlog. Este registro
histórico não altera a contagem dos 16 arquivos atualmente em archive/.

A fila histórica de 325 tokens foi concluída em `36a9069`; cobertura final de 684 modelos
exclusivos incorporada em `edc8b8b`. Não reabrir lotes antigos. Melhorias futuras devem
ser específicas, preservar autoria/qualidade Astra e ter sua própria aceitação.
