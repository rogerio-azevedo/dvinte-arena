# DVinte — Modo Aventura: Valdória viva (experiência V3)

**26/12/2026 · proposta de expansão, não implementação · base auditada `c224c08`.**
**Destino:** Modo História / `/campaign` (solo e cooperativo). Camada de experiência por cima
do motor compartilhado; não é Arena, Treino Tático, nem campanha livre do Mestre.
**Prioridade:** backlog de expansão; começar após correção do Treino Tático e alinhamento
das cinco frentes. Não abrir uma sexta implementação concorrente do motor.

## 1. A visão: jogar uma aventura, não uma sequência de arenas

O jogador chega a um cenário de verdade, anda com seus companheiros, observa uma marca,
ouve um ruído que faz sentido naquele lugar, conversa com alguém e decide. Descobre que
a decisão muda a posição inicial, a rota, um aliado, uma informação ou o objetivo do
próximo encontro. Na batalha, defender alguém, atravessar a sala ou interromper uma
ameaça importa tanto quanto zerar PV. Quando retorna ao mapa, a história se lembra
do que fez. Uma campanha solo de nível baixo deve ter a mesma dignidade de uma mesa
cooperativa veterana, sem transformar regras de D&D em botões de sucesso automático.

**Loop de uma sessão:** chegada cinematográfica curta e pulável → exploração 3D
com objetivo claro e pistas naturais → interpretação/decisão/perícia → encontro com
objetivo e terreno próprios (ou alternativa não violenta) → exploração do local
após combate → consequências, diário, loot e próxima rota.

Não encher cada sala de minigames, narrativas longas ou batalhas obrigatórias.
Um bom momento de silêncio, um objeto com história ou uma escolha real vale mais
que dez marcadores com recompensas repetidas.

## 2. O que temos, o que falta e onde mexer

| Realidade de main | Fonte de verdade | Expansão proposta |
|---|---|---|
| 12 capítulos jogáveis, 26 cenários II–XII auditados; sete introduções VI–XII narradas, legendadas e publicadas | [Valdória 04–12](valedoria-capitulos-04-12.md), [registro de mídias](../campaign-valdoria-cinematics.md), `lib/campaign/ch02.ts` a `ch12.ts`, `valdoria.ts`; `d39604d` | Preservar capítulos, história, IDs, prosa, vídeos, posters e saves; ampliar experiências opcionais sem regravar as introduções. |
| Jornada declarativa: scene, choice (imagem/rota/evento), encounter (opcional), camp, ending | `lib/campaign/types.ts`, `journey.ts`, `stage-media.ts` | Evoluir os contratos existentes, sem criar outro grafo de campanha. |
| Acampamento jogável, formação, posturas, luz, percepção e projeção individual | `camp.ts`, `vision.ts`, `camp.test.ts`, [exploração v2](exploracao-pericias-interacao.md) | Reutilizar como prova vertical para exploração antes, durante e depois do encontro. |
| Motor de exploração já tem DC, opostos, ações treinadas, pistas, armadilhas com resistências/Esquiva, política de tentativas; pós-combate já tem catálogo, movimentos, sinais, busca/interação | `lib/campaign/exploration/{types,catalog,resolve,parse}.ts`, `post-combat.ts` | Não criar outro RNG, ledger de perícia ou subsistema de armadilhas. Integrar superfícies e conteúdo; verificar implementação efetiva antes de declarar cada efeito suportado. |
| Encontros adaptativos com plano salvo, seed, quatro dificuldades, spawns, footprints, zonas, terreno e iluminação | `adaptive.ts`, `encounter.ts`, `party.ts`, `types.ts` | Acrescentar objetivos e fases somente após contrato validado; usar fichas/SRD, não inflar PV arbitrariamente. |
| Jornada/save V1, progressão, recompensas de encounter, tentativas, economia e estado local/online | `journey.ts`, `storage.ts`, `slots.ts`, [campanha online](../campaign-online.md) | Estender esquema compatível e ledger idempotente, autoridade de sessão online, retorno/reconexão. |
| Arte existente em `public/campaign/valedoria/` (29 imagens em scenes na auditoria) e catálogo de monstros com 684 modelos após `edc8b8b`; versão Astra das formas selvagens | assets e registro Git; [formas](archive/upgrade-visual-formas-selvagens.md) | Reutilizar assets aprovados, preservar modelos/autor e animações, criar somente lacunas visuais por cena. |

**Fronteiras:** os planos [exploração v2](exploracao-pericias-interacao.md), [testes/opostos](testes-resistencias-e-opostos.md),
[IA tática](ia-tatica-monstros-agarrar.md), [Cloud of War](cloud-of-war-visao-dinamica.md),
[verticalidade](verticalidade-tatica.md) e [impacto](impacto-queda-criaturas.md) continuam
donos dos respectivos motores. Este plano é o orquestrador de experiência e conteúdo do
Modo História. A seção 15 de [Valdória 04–12](valedoria-capitulos-04-12.md) continua fonte das
charadas/armadilhas e do Mímico proposto; resolver discrepâncias com código atual antes
de implementar (ex.: `crypt-riddle` já existe como escolha, e não deve ganhar ID duplicado).
Não manter duas listas de tarefas para o mesmo componente.

## 3. Princípios de design e regras

- **Autoria:** RPG D&D 3.5. Testes usam atributos, perícias treinadas, graduação,
  modificadores e condições reais da ficha; CD/opostos e resistências via motor, com
  descrição de fonte ou marca de adaptação autoral. Perícia não tem 1/20 automático;
  não simular Desarmar, Resistência ou agarrar por clique decorativo. Confirmar as
  habilidades especiais, imunidades, tipos de ataque, voo, movimento e ações no catálogo
  e regras antes de usar; se não suportado, desabilitar o efeito e oferecer caminho legítimo.
- **Explore sem punição por não ser ladino.** Informação essencial recuperável na
  rota principal; especialista tem vantagem, não monopólio. Charadas resolvidas pela
  dedução, dica por perícia, alternativa textual e contorno sem soft-lock. Armadilhas
  ficcionais, anunciadas por sinais; uma falha não rege necessariamente todo o grupo
  nem gera dano arbitrário. Só aplicar dano/estado/recurso se motor e persistência suportam.
- **Escolhas observáveis:** rotas com vantagens/desvantagens claras, fatos registrados
  e retorno ao arco principal. Mostrar consequências pelas próximas cenas, formação,
  relações e epílogo; evitar escolhas falsas que dão exatamente o mesmo resultado e
  texto. Nunca narrar morte de NPC como fato se o resultado não aconteceu.
- **Boss justo, sem saco de PV:** fase visível por gatilho objetivo ou limiar publicado;
  não curar/teleportar/ressuscitar secretamente. Habilidades e ações existentes apenas,
  sem turno grátis; condição de vitória pode ser derrotar, escapar, proteger, resgatar,
  interromper ritual ou manter rota. Objetivos autorais precisam contrato explícito,
  contagem transparente em rodadas e ação econômica, não uma regra SRD inexistente.
- **Mesa bonita e honesta:** todo mapa novo tem imagem de fundo realista, escala
  consistente, iluminação e props congruentes com células. Distinguir decoração,
  parede opaca, obstáculo baixo, plataforma e zona. Escolha de câmera/altura nunca
  revela inimigo oculto. Token de aliado visível a seu dono, fontes de luz reais,
  visões especiais tratadas no motor. Sem cubos genéricos como resultado final.
- **Mídia é apresentação, não estado:** arte para cada side quest significativa,
  pequenos cortes para revelações (somente se agregam); sem reusar intro para fingir
  outcome. Legenda e prosa fallback, skip/pause/replay sem reexecutar evento.
  Sons ambiente/FX aprovados, voz consistente se nova locução for autorizada,
  sem música protegida; silêncio se material não autorizado ou não verificado.
  Não iniciar geração de mídia na fase de planejamento.
- **Respeito ao jogador:** ações e recursos de seus personagens, loot, XP, preços e
  rest comuns a solo/coop; nenhuma exportação de recompensa para Arena/Treino ou
  alteração de ficha oficial por cópia. Novo jogador só entre encontros, no nível
  aplicável da campanha, sem saque retroativo. Sem reabrir saves concluídos.

## 4. Fatias de implementação (seis entregas incrementais)

Cada fatia fecha em worktree isolada e gate próprio, preservando main e assets.
Flags/versão opt-in quando houver mudança de regra ou jornada; nenhuma habilitação
produção até QA e coordenação. Checkpoint de retorno explícito antes de adicionar
novas cenas.

| Fatia | Entrega vertical | Aceite de saída e dependência |
|---|---|---|
| **A — Jornada viva e save (fundação)** | Inventário dos objetivos, cenas, mídias, pistas e IDs atuais. Escolher versão de conteúdo, estados de exploração/objetivo e transições antes/depois do combate, com migração aditiva. Diário de pistas/decisões e HUD claro de objetivo atual. Reusar reducers e serviços de persistência. | Testes dos 12 capítulos e 26 cenários; saves representativos antes/dentro/depois de combate mantêm progressão/IDs/loot; duas chamadas/redo/reload não duplicam recompensa; Treino/Arena/Mesa GM inalterados. Nenhum experimento introduzido em save antigo sem política testada. |
| **B — Acampamento e Cripta como piloto imersivo** | Evoluir camadas `camp`/`post-combat`/exploration: caminhada, pistas espaciais, conversar, procurar, investigar, decisão clara, rolagem real com resultado imediato, diário atualizado. Reusar Brena e Celina; Mímico opcional do §15 somente se ficha/arte/footprint/resolução validados. | 1280/390, solo e coop, alguém sem perícia treinada tem caminho; dica/bypass sem prêmio falso; sinal acessível sem cronômetro obrigatório; transição preserva turnos/posições quando aplicável, tocha/Fog e nada aparece antes de revelação. |
| **C — Combate com missão e IA contextual** | Contrato declarativo de objetivo/estado/gatilho de fase, reuso de engine, event log/turn order e visão projetada. Pilotos resgate de Nilo, sentinelas da Garganta e Racha-Pedra. Inimigos usam estratégias legais, terreno, habilidades e ações; vitória manual alternativa só pelo contrato. | Turnos e recursos fiéis, sem script que dá ações extras; objetivo medido ao fim da ação permitida, derrota/retry/retirada previsíveis, nenhuma informação de Fog vazada; IA/opostos/verticalidade dependentes das frentes 3–5 e testados, sem duplicar regras. |
| **D — Conteúdo opcional e escolhas de Valdória** | Aplicar padrões de B/C às cenas selecionadas (§5). Em cada capítulo, ao menos um motivo por que a rota importa; incluir desafio com pista ou interação, não luta obrigatória nova por capítulo. Finais do 12 continuam canônicos, com memória de escolhas já existentes e descoberta opcional. | Tabela de caminhos válida e conclusões alcançáveis sem classe obrigatória, sem replay/farm de prêmio, sem renumerar capítulo. Revisão por capítulo e teste de save cruzando a versão. |
| **E — Acabamento audiovisual e acessível** | Após aprovar roteiro e lacunas, preparar imagens realistas para opções e cenas de exploração; FX naturais e som ambiente verificado; cortes curtos condicionados a fatos. Legibilidade, controles/telas de 390px, teclado, leitor de tela, redução de movimento, modo telão com projeção segura e sem chat/segredos. | Revisão visual desktop/mobile/telão, áudio ouvido antes de publicar, legendas e fallback; inventário de autoria assets, compressão e orçamento de download; nenhum GLB Astra substituído involuntariamente. No móvel, escolha e ação principal nunca encobertas. |
| **F — Homologação de aventura completa e balanceamento** | Percorrer piloto e arco completo solo/coop em DB sintético; 4 dificuldades, tamanhos/níveis extremos e composições diferentes; melhorar pontos frustrantes com evidência. Testar presença/reconexão, mudança de roster, economia, loot, save e recuperação offline/rede. | Todos os caminhos críticos passam, dados reais intocados, gates unit/integration/E2E/tsc/lint/build, gravações/capturas e matriz de pendências. Pare se houver regressão crítica. Publicação serial autorizada com rollback do código/flag compatível com save. |

## 5. Amostra de encontros e decisões — roteiro de trabalho, não feature entregue

As propostas abaixo estendem cenas canônicas. Reutilizar os mapas/arte quando possível,
e manter os encontros existentes disponíveis até a nova versão ser homologada. Os
efeitos táticos são candidatos, não alegações de suporte no motor.

| Capítulo / cena | Ação que torna o jogo inteligente | Consequência/alternativa e validação |
|---|---|---|
| III — Minas de Cobre | No túnel, seguir sulcos da carga ou ouvir o vigia; negociar a trégua usando o livro já obtido. O guardião protege registro atrás de cobertura. | Trégua existente continua válida sem combate/recompensa; descobrir atalho libera posição inicial segura se validada, ou apenas pista. Testar Diplomacia/Ouvir reais e dois caminhos. |
| IV — Cripta | A estante do livro de nomes, um baú suspeito de treze marcas, a frase de Celina e o mural de doze. Jogador deduz ou pede dica, decide evitar/desviar/enfrentar. | Reuso de `crypt-choice` e `crypt-riddle`, proposta Mímico opcional §15, não forçar grupo fraco. Evitar mantém pista e livro se recolhido; combate usa ficha ND suportada/2×2, vitória única. Não inventar adesivo ou esmagamento automático. |
| V — Ponte dos Exilados | Acampamento: escolher vigia, luz e formação; ao notar sinal de aproximação, avisar grupo ou esperar. Na ponte, Brena e refugiados indicam rota da galeria. | A percepção real existente altera alerta/emboscada; emprestar uma tocha só se ninguém trouxer luz (regra existente). Não criar tocha duplicada nem surpresa inevitável; manifesto sempre recuperável. |
| VI — Floresta Esquecida | Teias no caminho, trilha de Dara e o abrigo de Nilo. Buscar rota firme e alcançar/resgatar Nilo enquanto aranhas defendem acesso, em vez de exigir extermínio. | Objetivo proposto de chegar ao alvo/equilibrar ações, zonas de teia e terreno auditados. A retirada deixa resgate voluntário pendente/ignorado, não declara vítima morta. Se objetivo de resgate ainda não suportado, manter luta opcional original. |
| VII — Garganta de Pedra | Eco natural versus arcano, Eron explica marcas; reparar na plataforma e alturas de sentinelas aladas. Proteger passagem ao cruzar em formação. | Ouvir/dica e contorno; voo, subida, cobertura e alcance verticais só com regras existentes. Validar diferença real entre rota/fases, sem queda automática ou revelar posição oculta. |
| VIII — Torre de Racha-Pedra | Silva e o livro da escolta sugerem posição elevada no pátio. Ogre guarda contrachave; sua fase muda postura tática ao perceber heróis junto ao ponto protegido. | Uma única iniciativa; a mudança não concede turno extra nem bônus inventado. Rota melhor por pista/terreno, acesso à chave após objetivo válido. Confirmar tamanho e pathfinding do ogro, uso de ataques existentes. |
| IX — Passagem Inundada | Tavio e marcas de carvão indicam rota seca. Cubo do Reservatório controla corredor; identificar rota, manter distância e abrir caminho de evacuação. | Evitar encontro opcional quando permitido sem XP/loot; passarela oferece alternativa espacial real. Sem inventar sufocamento/afogamento ou habilidade Engolfar se não suportada. Encaixe de doze marcas continua acessível. |
| X — Cidade Sitiada | Capitã Maíra e refugiados: atravessar barricada, escoltar até zona segura e reconhecer falso chamado espectral. | Se escolta não validada, manter escolta narrativa após batalha. A proteção muda registro e vinheta de ajuda, não contabiliza civis mortos por timer oculto. Luan e caminho do campanário sempre alcançáveis. |
| XI — Campanário | Odran tenta completar a nota proibida; autômatos protegem os arcos. Perseguir o Sineiro ou interromper a ação do ritual usando opção ficcional explícita. | Fase proposta cria escolha de alvo e ação, não invulnerabilidade secreta, cura grátis ou CD inventada. Expor fórmula de doze por pista/Conhecimento; alternativa tradicional enquanto ritual não homologado. |
| XII — Abismo | Guardião protege o limiar, grupo posiciona-se e recupera a abertura para selar a contrachave. O dilema final é uma decisão de memória, não um quiz de reflexos. | Fechamento depois de objetivo/combate válido, círculo das doze marcas ou orientação de Luan depois de erro. Epílogo existente reflete fatos, não reescreve final; replay da cena não concede prêmio. |

**Primeiro protótipo recomendado:** B na Cripta e no Acampamento + C no resgate de Nilo,
antes de espalhar mecanismo por sete capítulos. É a menor prova de uma aventura que
respira: explorar, interpretar, arriscar, decidir, combater ou recuar e ver a escolha
reconhecida. Se os três locais não forem atraentes e legíveis, não multiplicar conteúdo.

## 6. Contrato de qualidade, persistência e homologação

- **Dados:** IDs estáveis por capítulo/stage/encounter e novo objetivo/check/action/reward
  versionados; usar seed e plano adaptativo persistidos na entrada. Operação de rolagem,
  outcome, mudança de fase, quest e recompensa validada uma única vez no reducer/autoridade
  da sessão. Logs claros com dado, modificador, CD/oposto, consequência e motivo. Estado
  de ação pendente sobrevive a reload; cliente não rerrola nem decide resultado.
- **Economia:** comprou/consumiu/ganhou item mediante ID de catálogo, quantidade e
  ledger; XP/loot apenas quando elegível, pela política oficial da campanha e uma vez
  por claim. Falha, recuo, bypass, replay de mídia, reconnect não duplicam. Não dar
  recarga de magia de graça nem misturar stash global com campanha/sandbox.
- **Balanceamento:** matriz 1/2/4/6 heróis × níveis iniciais baixo/médio/alto × quatro
  dificuldades existentes; avaliar composição sem ladino, sem cura, melee/remoto,
  Druida/Companion, voo e conjuradores. ND/EL, orçamento, footprint, ações e recursos
  reais; se limite do motor ou orçamento não comporta objetivo/monstro, apresentar
  rota segura ou manter versão anterior. Sem alterar o SRD para favorecer personagem;
  mudanças autorais claramente rotuladas. Critérios pilotados: há rota em 100% dos
  seeds suportados, nenhum soft-lock, oportunidade de agir e risco comunicado.
- **Multiplayer:** testes simultâneos de host/jogador, segredo por projeção, voto/consenso
  definidos antes de avançar escolha coletiva, herói correto paga custo e rola; ausência,
  reconexão e retomada não repetem efeitos. Não inserir pessoa no meio de batalha.
  Telão só visão compartilhada pública, jamais segredos de mestre, inimigos invisíveis
  ou pistas reservadas. Não pressupor que QA isolado de componentes comprova sessão real.
- **Visual/performance:** imagem de fundo realista sempre, zoom/pan/câmera estável,
  nenhuma célula inválida; assets servidos sem 404, GLB compatível com footprint e
  animações, sem regressão 390px. Medir cold load, tempo de ação, uso de memória e
  frame time com dispositivo/viewport registrados, comparar orçamento com baseline;
  não prometer FPS sem hardware. Foto/vídeo 720p conforme acervo, poster/legenda/prosa
  fallback, áudio auditivo e acessível, pré-carregamento sob demanda.
- **QA real:** além de testes unitários e regressão integral, navegador desktop 1280+
  e 390px com clique/rolagem/movimento e persistência observados. Cenário de Fog com
  luz acesa/apagada e duas perspectivas; voo/distância vertical e alvo oculto; save
  antigo/cópia nova; coop desconectado e retomada; desafio e boss retry; XP/loot
  idempotentes. Build e teste com DB descartável, nunca personagens reais por engano.
  Registrar SHA, capacidades testadas, limitações e evidência visual. Status por fatia
  só após gate e publicação verificáveis.

## 7. Fora do escopo imediato

Não reescrever roteiro, 12 capítulos, cinematográficas ou roster já publicado;
não reorganizar assets Astra aprovados; não criar outra Arena, regras globais ou
migrar dados reais; não iniciar novo lote de vídeos antes de identificar lacuna,
roteiro e autorização; não cobrar nenhuma nova mídia sem consentimento. Recursos
que dependam de mecânica ainda pendente nas cinco frentes ficam explicitamente
bloqueados até seu contrato ser homologado, com fallback íntegro da experiência atual.
