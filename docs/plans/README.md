# DVinte — fila de planos e checkpoints

**Auditoria de 26/12/2026 · base canonical `d39604d` (origin/main).**

Este índice é a entrada única da fila. **19 planos permanecem ativos**, dos quais **15**
estão nas cinco frentes prioritárias e **4** em backlog fora delas. **14 planos ficam
arquivados** (5 anteriores + 9 nesta revisão). Arquivar significa mover o documento de
uma entrega concluída para `archive/`, nunca excluir código, arte, testes ou histórico.
Os textos antigos são especificações históricas: use primeiro o status atualizado no topo
e o último checkpoint, não a descrição inicial de um gap já corrigido.

**Legenda:** Publicado = checkpoint incorporado à main já publicada, com evidência no histórico.
Parcial = parte implementada, outras fatias explícitas em aberto. Piloto = funcionalidade
existente, ainda em homologação e/ou sujeita à política/flag. Backlog = manter a referência,
sem iniciar em paralelo agora. Esta auditoria é documental; não reexecutou deploy, smoke
de produção ou acessou dados de jogadores. Não presume que as flags piloto estejam ligadas.

## Cinco frentes prioritárias — o que falta fazer

| Frente | Já entregue / evidência | Próxima entrega e limite |
|---|---|---|
| **1. Metamagia** | Ficha Viva, Grimório V2, Anyspell/Anyspell Maior e iterativos no core `8662f1d`; DMM Persistente/Estender, preparo e pré-buffs P0 na Mesa GM no checkpoint `77333ed` (`6af4e33`, `f74c0ad`). Anyspell Maior → Troll das Cavernas homologado no hotfix arquivado. | Completar expulsar/fascinar como ação com pool compartilhado, espontâneos/domínios convencionais, Poder/Favor Divino e efeitos restantes, permanência, História e pré-buff Sandbox legal. Validar ameaça/AoO/defensiva da rota de Metamorfose e habilidades extraordinárias; não oferecer buff gratuito, DMM arcana ou recarga por encontro. |
| **2. Mesa GM, jogador ausente, Sandbox e Lobby** | Criador A–F `252bc05`; paridade 1–4 `e20089f`, `b3c00f7`, `0773b8c`, `5a71c76`; lease/presença/IA local `c0bb0a3`, `42533d3`; Sandbox `1e1bab9`→`ae8d9cc`; PvP 1×1/2×2/3×3 e revanche `cce4de7`, `02ed584`. QA sintético: 20/20 E2E Postgres, 84 UI/regras, Mesa desktop e Sandbox/PvP mobile com correção `e44cb71`. | Homologar GM+jogadores simultâneos (incl. retorno e AoO, ausência com opt-in, troca de herói, modo protegido e retomada, PvP completo e coop com mudança de roster só entre encontros). Testar persistência/isolamento e projeção de dados privados. Extensão MCP para PC ausente só com consentimento/política próprios; sem autorização implícita e sem mexer em ficha oficial pelo treino. |
| **3. Cloud of War** | F0–F2, parte de F3, projeção/LOS 2D/3D, memória, fontes móveis, sigilo e correções de detecção, Blindsense/Blindsight e Escuridão em `77333ed`. | Homologar duas perspectivas simultâneas e mobile com luz/sombra/efeitos mágicos/visão especial. Blindsense deve representar presença aproximada sem enviar identidade ou posição exata indevida. Manter aliados visíveis para o dono e não revelar inimigo por frontend. |
| **4. IA tática, testes e opostos (incl. exploração)** | Agarrar, soltura, constrição, checks-v3, saves 1/20, armadilhas/PV e avaliação de resistências da IA `364ff60`, `77333ed`. História: 12 capítulos jogáveis publicados, 26 cenários de batalha II–XII auditados, sete cinematográficas VI–XII e locução `d39604d`. | Completar avaliação de efeitos/áreas/recursos e múltiplos oponentes; P2/P3 pendingCheck/continuação, pausa/sigilo, armadilhas de ataque e controle mental. Expandir exploração/perícias/charadas de Valdória (§15), respeitar ledger/reload e não alterar capítulos/filmes já entregues. QA real multiusuário. |
| **5. Verticalidade** | V0/V1 `b54ad6e`; voo V3-A→D `8fe75dd`, `e32e7a9`, `74b6fca`, `d8964b9`, `156d301`; impacto opt-in `77333ed`, placar corrigido `c85681d`. | V2 escalada longa/mãos/estados intermediários; V3 restante (salto, superfícies sobrepostas, terreno interativo). Impacto: preview espacial, FX e verificação com duas perspectivas; manter opt-in, alcance/volume/queda 3.5, sem alterar mapas planos ou regras do voo já publicados. |

**Critério para encerrar:** checklist restante validado no ponto de entrada real, com
regressão automatizada, teste sintético descartável quando houver DB, build e evidência
de publicação. Não confundir teste de componente/local com sessão real de produção.
Revalidar base antes de desenvolver e coordenar releases isoladas; nenhum gap deve
ser aberto novamente apenas porque aparece no texto histórico.

## Planos ativos por frente

| Plano | Situação e uso |
|---|---|
| **1.** [Metamagia Divina / Magia Persistente](metamagia-divina-magia-persistente.md) | Parcial publicado. Plano canônico da frente 1. |
| **1.** [Subplano Metamagia/Permanência/Anyspell/pré-buff](subplano-metamagia-divina-persistente.md) | Complemento, não segunda implementação. Manter Permanência e demais remanescentes. |
| **2.** [Campanha narrada — paridade](campanha-narrada-paridade.md) | Base publicada, homologação avançada aberta. |
| **2.** [Criador de campanha do Mestre](criador-campanha-mestre.md) | A–F entregues; piloto/homologação de uso real. |
| **2.** [Modo Campanha Mestre](modo-campanha-mestre.md) | Base publicada; P2/P3 e homologação. |
| **2.** [Copiloto MCP — Mestre](copiloto-mestre-mcp.md) | Piloto funcional; segurança/consentimento/fluxo avançado. |
| **2.** [MCP NPCs/personagens](copiloto-mcp-npc-personagens.md) | Base de NPCs e fichas; validar fluxo completo até ensaio/mesa. |
| **2.** [Lobby multiplayer/coop](neon-lobby-multiplayer.md) | Base/PvP/Sandbox publicada; piloto real completo. |
| **3.** [Cloud of War e visão dinâmica](cloud-of-war-visao-dinamica.md) | Parcial publicado; visão, luz, sigilo e homologação. |
| **4.** [IA tática e agarrar](ia-tatica-monstros-agarrar.md) | Parcial publicado; ampliar táticas válidas por habilidade. |
| **4.** [Testes, resistências e opostos](testes-resistencias-e-opostos.md) | Parcial publicado; P2/P3 e efeitos restantes. |
| **4.** [Exploração/perícias/interação](exploracao-pericias-interacao.md) | Parcial publicado; experiência sensorial e desafios. |
| **4.** [Valdória 04–12](valedoria-capitulos-04-12.md) | 12 capítulos e intros VI–XII narradas publicadas; §15 ainda aberto (perícias, charadas, armadilhas). |
| **5.** [Verticalidade tática](verticalidade-tatica.md) | V0/V1 e voo entregues; V2/V3 restante. |
| **5.** [Impacto de criaturas em queda](impacto-queda-criaturas.md) | MVP/placar publicados; homologação/visualização pendentes. |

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

## Arquivados — concluídos no próprio escopo

| Plano | Evidência / limite do fechamento |
|---|---|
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

A fila histórica de 325 tokens foi concluída em `36a9069`; cobertura final de 684 modelos
exclusivos incorporada em `edc8b8b`. Não reabrir lotes antigos. Melhorias futuras devem
ser específicas, preservar autoria/qualidade Astra e ter sua própria aceitação.
