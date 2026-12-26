# O Último Sino de Valdória — capítulos 04–12

**Plano narrativo e cinematográfico v1.1 • roteiro base histórico + complementos de exploração ainda abertos • contém spoilers.**

**Status atualizado em 26/12:** 12 capítulos jogáveis publicados; VI–XII com cinematográficas de abertura, posters, legendas PT-BR e locução Charon. §15 tem novo recorte de armadilha física de flecha contra CA (3b83369, checkpoint integrado da rodada 6); restantes: charadas, perícias/integrações, armadilhas avançadas, QA de versionamento/ledger e mídias complementares. Não arquivar integralmente nem reabrir as sete intros já publicadas.
Base de código: `fcba2a8`. Capítulos 01–03 já implementados: Alden viu a pedra gravada roubada da caravana; o moinho revelou o livro de carga; as minas revelaram a transferência às catacumbas. O destino e as escolhas abaixo foram **proposta original de história**; hoje o roteiro de 12 capítulos tem implementação jogável publicada. Este texto preserva a especificação original e as lacunas de expansão, não é um inventário de código ausente.

## 1. O arco: da pedra roubada ao décimo terceiro toque

Há trezentos anos, Valdória ergueu um sino de bronze. Doze badaladas mantinham fechado um limiar subterrâneo. A pedra gravada, retirada das fundações e transportada pela caravana, era a **contrachave** que estabilizava aquela proteção: cada sulco reproduz uma das doze marcas do bronze. O décimo terceiro toque rompeu a concordância. As criaturas não são todas servas de um único vilão: algumas foram atraídas pelo rompimento; outras vigiam a estrada, saqueiam ou tentam fugir.

O antigo mestre sineiro, **Odran**, tentou fazer ressoar uma décima terceira nota para salvar a cidade de uma ameaça que ouvira sob os alicerces. A promessa de que uma nota extra tornaria Valdória invulnerável era falsa. Ele abriu a fenda, perdeu o domínio de si e reorganizou, por mensageiros e mercenários, a rota da contrachave. A campanha oferece a chance de compreender o que houve e de corrigir o erro, sem confundir misericórdia com impunidade. Não se revela Odran como responsável até o Cap. 11; os filmes iniciais devem proteger esse segredo.

| Capítulo | Mudança de foco | Pista obrigatória conquistada | A pedra |
|---|---|---|---|
| 04 Cripta sem descanso | horror e arquivos dos mortos | selo do portão do rio; inscrição sobre doze marcas | passou pela cripta |
| 05 Ponte dos exilados | guerra, refugiados e direito de passagem | itinerário do comboio para a mata | atravessou a ponte |
| 06 Floresta esquecida | isolamento, vida e escolhas de cuidado | testemunho sobre Racha-Pedra e mapa da garganta | subiu para a torre |
| 07 Desfiladeiro | travessia, altitude e tensão | inscrição de sentinelas: proteção exige contrachave | ainda na torre |
| 08 Torre de Racha-Pedra | confronto com o guardião físico da carga | contrachave recuperada; manual de afinação parcial | **recuperada** |
| 09 Passagem inundada | retorno subterrâneo e tempo perdido | rota dos dutos e encaixe das doze marcas | com o grupo |
| 10 Cidade sitiada | salvar a cidade, não apenas ganhar batalha | testemunho do aprendiz e rota ao campanário | com o grupo |
| 11 Último sineiro | verdade, falha humana e reparação | método dos doze toques, acesso à fenda | instalada provisoriamente no mecanismo |
| 12 Coração do abismo | derrota da ameaça e destino da cidade | ressonância estabilizada; epílogo conforme decisões | sela o limiar, intacta |

Nenhuma decisão opcional remove pista indispensável, torna o jogador incapaz de concluir a campanha ou contradiz resultado anterior. Uma trégua no Cap. 3 pode voltar como menção a mineiros seguros; o resgate de Tomé pode retornar como testemunho no epílogo. Não presumir que a missão foi aceita ou concluída.

## 2. Contrato de implementação para Neon/Codex

- `CampaignJourneyDefinition` e `CampaignStage` já suportam scene, choice, encounter e ending. Cada capítulo mantém seu ID de `valdoria.ts`; os stage IDs e encounter IDs propostos abaixo são estáveis. Somente mudar status para playable após implementação, teste e aprovação. As cenas são textos antes/depois do combate: nada de inventar sistema de escolta, interação de grade, puzzle em tempo real, facção neutra ou NPC controlável onde não existe.
- **2 encontros principais por capítulo**, com uma missão opcional no máximo. Decisões alteram caminho, informação ou epílogo; avanço converge. Derrota de encontro obrigatório permite retry; derrota opcional permite retry ou retirada sem XP ou loot, mantendo prêmios anteriores. Falar/negociar não dá XP de batalha fictício. O encontro usa motor e loot existentes com ledger idempotente por ID. Pistas narrativas são eventos/registro de história, não itens de inventário mágicos nem moeda.
- Quatro dificuldades e grupos de 1–6 / níveis 1–20: utilizar `crPower`, `combinedEl`, configuração e checkpoint persistidos; budget multiplicado pela dificuldade, papéis temáticos e limitações de mapa, não número obrigatório de inimigos. Níveis guia são referência narrativa, não portão. Estender o pool autoral local por família; o código atual só escala lobo/goblin/kobold/hobgoblin. Não usar goblin como fallback de família desconhecida. Testar sem poderes não implementados e sem inflar apenas PV. Indicar quando limite de equilíbrio ou footprint exige trabalho adicional. Não alterar IDs de tokens/fichas globais, comportamento da arena ou saves anteriores.
- Ao concluir, registrar eventos e pista obrigatória. Não reabrir capítulo anterior de modo a destruir checkpoint posterior. Reutilizar resumo declarativo e botão de próximo capítulo. Ao retornar de derrota/reload, roster, seed, versão e recompensa do encontro permanecem os mesmos.
- **Budget relativo inicial**, a calibrar: entrada padrão (aprox. multiplicador 0,4–0,5 sobre soma do poder do grupo); batalha principal de saída/chefia (0,55–0,65). Temas com criaturas fortes e grupo solo exigem variantes calibradas da própria família; quando não houver ficha viável, a publicação fica bloqueada até resolver, sem substituição silenciosa. Não exigir duas unidades para solo. Até 6 inimigos e menos quando 2×2/3×3 ocuparem a grade.
- Usar mapas atuais como fallback (clareira, masmorra, ruinas, pantano). Não usar protótipo do mapa 3D antes de homologação. Cada encontro deve validar posições considerando **footprint real**, não só célula de origem; paredes, conectividade, alcance, movimento e colisões.
- Tokens: 20 entradas autorais publicadas no catálogo e os esqueletos KayKit já existentes. Isso **não** significa que todas sejam fichas jogáveis. `getMonster` lança erro para ID inválido; usar `isArenaMonsterId` (quando for ficha global) ou registro autoral local explicitamente validado antes de construir encontro. Orc arqueiro possui token dedicado `orc-archer` mas ainda precisa ser confirmado/registrado como ficha local com ataques de arco; não colocar arco no guerreiro apenas por alterar miniId. Capitão orc pode adaptar o mesmo template SRD do orc, com arma corpo a corpo coerente e token `capitao-orc` apenas como visual, à semelhança do Guardião Kobold. Três artes finais (`sineiro-corrompido`, `guardiao-de-bronze`, `guardiao-do-abismo`) não têm ficha SRD e não entram em combate antes da ficha local e validação respectivas.
- Veneno, paralisia, dreno de energia, incorporeidade, voo livre pela grade, engolfar, natação, ataques em área e destruição de cenário não são presumidos pelo filme ou ficha nominal. Conferir suporte real. Se não houver, declarar a variante local simplificada e não transformar o recurso em objetivo necessário. Especialmente validar: espectro/ghoul/aranha/cubo e dano mágico do sineiro.
- **Aceitação**: cada rota de ch04–12, save anterior realista, desbloqueio, retry/reload no meio da luta, vitória, nenhuma duplicação de XP/loot, conclusão, ordem dos capítulos e fallback de mídia. Exercitar solo e grupos 4/6, nível 1/3/10/20, quatro dificuldades; confirmar que o chefe exigido e helpers aparecem dentro do orçamento possível, sem sobreposição. Smoke visual pelo menos desktop e mobile; animações de ataque e colisões específicas. O capítulo permanece em desenvolvimento se a simulação estiver verde mas o boss, mapa ou fluxo obrigatórios não estiverem validados.

## 3. Guia audiovisual comum

**Cinemática, não gameplay.** Continuidade com o prólogo/cap. 1: fantasia medieval sombria, paisagem de Valdória antiga, realismo cinematográfico, iluminação física, textura de pedra e bronze, sem gore, sem herói com rosto fixo ou gênero/classe obrigatório. Os aventureiros são vistos de costas, mãos de luva ou silhuetas diversas; nunca dizer quantos são nem mostrar um grupo rígido no filme. NPCs presentes somente quando não dependem de uma decisão anterior. Cada capítulo abre em mistério, e a última imagem conduz ao encontro, não mostra o resultado da luta.

- Flow Ultra, mesma conta Ultra de produção confirmada pela operação, **16:9**, preferencialmente três takes independentes de 7–8 s; montagem final entre 18 e 24 s (alvo 22 s). Não inventar disponibilidade de modelo ou parâmetros: adaptar ao modo disponível. Usar referência de imagem aprovada do sino/Valdória/pedra em takes sucessivos quando possível. Evitar close de boca falando; locução externa e legendas posteriores. A geração do Flow pode conter áudio ambiente, mas exportar/mixar sob a locução ou substituir por trilha licenciada. Não contar com fala gerada dentro do vídeo.
- Sufixo de prompt comum **acrescentar a cada shot**: `16:9 widescreen, grounded medieval dark fantasy cinematic, photorealistic handcrafted period textures, physically plausible light and camera movement, soft film grain, restrained atmospheric fog, continuity with Valdoria bronze bell and carved dark stone, no modern objects, no text, no subtitles, no logos, no UI, no gore, no abrupt morphing, no duplicated people, stable anatomy and geography, no dialogue, no music.`
- Locução PT-BR, voz Charon de referência aprovada, diretriz **grave, masculina, madura, ligeiramente áspera, narrador humano velho**, dicção natural sem voz robótica; mesma voz, timbre e pronúncia de “Valdória”, “Racha-Pedra”. Pausas nos pontos e reticências, 105–120 palavras/min conforme take. Segmentos com 12–15 palavras (total aproximado 39–43); escutar o tempo real, cortar pausas/trilha e ajustar shots para 18–24 s sem acelerar voz artificialmente. Sem narrar IDs, números de nível ou quantidade de monstros. O som deve servir à voz.
- Cada intro tem arquivo futuro `/campaign/valedoria/chNN-intro.mp4`, poster `chNN-poster.webp`, legenda `chNN-pt-BR.vtt` (publique apenas formatos referenciados pelo player). Manter masters e uncompressed takes fora de public, versionar só finais aprovados, poster e legendas. Conferir H.264/AAC, 1080p, 24 fps, proporção, volume e reprodução contínua sem congelamento; referência Charon narrador e não imitação de ator real.
- **Fallback prosa** abaixo: dois parágrafos legíveis, independente do vídeo. Diálogos e desfecho escritos são utilizáveis imediatamente; gravação de falas NPC e clipe opcional de transição futura não dependem de escolhas pré-gravadas. Se produzir epílogo em vídeo depois, usar finais variantes em texto ou tomadas invariantes, nunca mostrar uma decisão diferente da que o jogador tomou.

---

> Atualização v1.1: os desafios de armadilhas/charadas e o Mímico opcional estão descritos na seção 15, que complementa os roteiros de cena sem alterar o código atual. O desvio dos nomes do cap. 4 ganha o encontro opcional, em lugar do desvio narrativo simples, somente quando os tipos e arte estiverem validados.

## 4. Cripta sem descanso

**ID:** `ch04-cripta-sem-descanso` · **Local:** Catacumbas do Vale · **Nível guia:** 3.
**Objetivo:** encontrar o registro de passagem da pedra e compreender a antiga função das doze marcas.

A entrada indicada no livro do cap. 3 leva ao cemitério antigo. O bronze das pequenas campainhas funerárias vibra sem vento; lápides começaram a empurrar terra. A pedra não está nas câmaras: foi levada pelo corredor de serviço em direção ao rio. A cripta esconde o primeiro vestígio de que as marcas são parte da proteção, não uma maldição arbitrária.

### Cena, decisão e encontros

| Stage ID | Tipo / mapa fallback | Conteúdo e transição |
|---|---|---|
| `crypt-arrival` | scene | Entrada junto ao cemitério; descida à galeria das urnas. `crypt-skeletons` |
| `crypt-skeletons` | encounter obrigatório, masmorra, seed 4301 | `valdoria-ch04-skeletons`: esqueletos guerreiros despertados, defender a passagem pelo menos um guerreiro esqueleto, helpers mesma família, objetivo derrotar inimigos. Vitória: acesso ao arquivo funerário; derrota: “A vigília dos ossos fechou a passagem. Retomem do degrau inferior.” Loot estágio 3. |
| `crypt-archive` | scene | **Irmã Celina**, adulta, identificador `npc-celina`, arquivista funerária, viva, não invocada no tabuleiro. Ela reconhece a marca no registro de transferência. Dá pista obrigatória de corredor oeste/portão do rio; pergunta sobre um nicho de registros históricos. `crypt-choice` |
| `crypt-choice` | choice | `restore-names`: recuperar o livro de nomes do nicho (side quest narrativa no MVP) → `crypt-names`; no incremento de desafios, `crypt-trap` antes do nicho com chance de Mímico opcional (§15.3), evento `crypt-names-kept` apenas ao efetivamente recolher o livro; `leave-names`: partir com o registro da pedra → `crypt-hunter` evento `crypt-names-left`. |
| `crypt-names` | scene | Celina e grupo recolhem o livro intacto, cobrem o nicho, sem XP. `crypt-hunter` |
| `crypt-hunter` | encounter obrigatório, masmorra, seed 4303 | `valdoria-ch04-ghouls`: carniçal líder e esqueletos da guarda como helpers permitidos pelo orçamento; nunca afastar carniçal do roster. Vitória: selo do transporte e inscrição; derrota: “Os carniçais tomaram o corredor. Reorganizem o grupo.” Loot estágio 3/4, confirmar budget. |
| `crypt-ending` | ending | Ler selo + inscrição “doze marcas, uma vigília”. O carro saiu pela ponte dos exilados, rota antiga dos coveiros. Eventos `crypt-river-seal-found` e `crypt-mark-inscription-found`; desbloqueia ch05. |

**Roster:** `human-warrior-skeleton` (KayKit original; verificar espada e animação, representação intencional e não caveira de fallback), `ghoul` → `carnical`. Esqueleto incorpóreo não, carniçal tem paralisia original do SRD: verificar se motor realmente resolve; se não, variante de carniçal com ataques de garras e ND recalibrado. Sem objetivo que dependa de paralisia, medo, resistência ou imunidade não implementada. Tamanhos 1×1.

**Falhas/decisões:** não há retorno obrigatório ao nicho; a pista do rio é concedida em ambos os ramos. A opção preserva nomes para o epílogo.

**Falas (texto primeiro):**
- `npc-celina.intro`: “Eu guardo os nomes de quem repousa aqui. Não sei quem acordou os mortos, mas passou por nós um carro marcado com este selo.”
- `npc-celina.offer`: “Há um livro no nicho. Se puderem recuperá-lo, ninguém destes mortos será esquecido.”
- `npc-celina.keep`: “Obrigada. Agora os nomes podem voltar às suas famílias. Levem este selo à ponte.”
- `npc-celina.leave`: “Entendo. A cidade precisa de vocês. O livro de transporte leva à ponte, do outro lado do vale.”

**Intro 22 s • Charon (PT-BR, três frases):**
| Tempo | Locução | Prompt Flow (acrescentar sufixo comum) |
|---|---|---|
| 0–7 s | “O registro das minas apontava para o lugar onde Valdória sepultava seus mortos.” | Slow aerial descent over mossy old hillside cemetery outside Valdoria, crooked stone crypt entrance in dawn fog, cold grey sky, wind moving dry grass; one continuous dolly. |
| 7–14 s | “Mas, nas galerias abaixo, nem a terra nem as pedras conservavam o silêncio.” | Camera descends fixed stone steps into ancient candlelit burial corridor, dust drifting, old bronze bells trembling gently, physically consistent masonry. |
| 14–22 s | “As marcas da pedra ainda estavam ali. E alguém vigiava o caminho até elas.” | Low steady track across dust-covered stone floor and broken urns; silhouettes of armed skeletons rise behind a far stone arch; glint on a carved mark; cut before confrontation. |

**Prosa fallback:** O desenho do registro das minas conduz ao antigo cemitério de Valdória. Entre lápides inclinadas, uma escada leva às catacumbas, onde pequenas campainhas funerárias vibram sem vento. A pedra passou por aquelas galerias, mas a guarda dos mortos se ergue à entrada. A rota do carro pode estar nos arquivos antigos.

**Desfecho:** “No selo, vocês reconhecem a marca usada pelos coveiros para atravessar a ponte. Na lateral do registro, doze sulcos repetem o desenho da pedra. O carro tomou a estrada do rio.” Se `crypt-names-kept`, Celina fica para resguardar o livro; senão, deseja boa viagem. Não mostrar a pedra física recuperada.

---

## 5. Ponte dos exilados

**ID:** `ch05-ponte-dos-exilados` · **Local:** Travessia do Rio Cinzento · **Nível guia:** 4.
**Objetivo:** cruzar a ponte, descobrir quem transporta a contrachave e evitar que o posto armado apague sua rota.

O rio separa o vale das terras altas. A ponte de pedra, construída para mercadores, tornou-se passagem de exilados e ponto de cobrança. Orcs contratados por um mensageiro desconhecido confiscam cargas. Não retratar todos os orcs como maus; são mercenários que têm interesse próprio e alguns podem se retirar. O grupo encontra uma barqueira adulta que conhece uma via lateral segura, mas a escolta da carga ainda precisa ser investigada.

| Stage ID | Tipo / mapa fallback | Conteúdo e transição |
|---|---|---|
| `bridge-arrival` | scene | Murada fragmentada, ponte e rio brumoso. `bridge-blockade` |
| `bridge-blockade` | encounter obrigatório, clareira/ruinas, seed 5301 | `valdoria-ch05-blockade`: orc guerreiro e, quando ficha dedicada e animação validadas, arqueiro inimigo. Não exigir arqueiro em solo; se ainda não implementado, composição de guerreiros explícita no briefing. Vitória: acesso ao posto de inspeção; derrota: “O posto continua fechado. Retomem o combate do lado seguro.” Loot estágio 4. |
| `bridge-parley` | choice | `escort-refugees`: ajudar barqueira **Brena** (`npc-brena`) a indicar túnel lateral a refugiados adultos, cena narrativa → `bridge-refugees`, evento `bridge-refugees-helped`; `prioritize-trail`: pedir apenas informação e seguir, evento `bridge-trail-prioritized` → `bridge-captain`. |
| `bridge-refugees` | scene | Brena sinaliza passagem; grupo abre espaço fora do tabuleiro de combate, sem mecânica de escolta/XP. `bridge-captain` |
| `bridge-captain` | encounter obrigatório, ruinas, seed 5303 | `valdoria-ch05-captain`: capitão orc de armadura e **machado**, token `capitao-orc`, ficha autoral local derivada de orc SRD e ataque corpo a corpo; helpers guerreiros/arqueiro validado. Vitória: capitão deixa o itinerário; derrota: “O capitão mantém a ponte sob seu comando.” Loot estágio 4. |
| `bridge-ending` | ending | Manifesto da carga: comboio seguiu para a mata antiga, passagem do curandeiro. `bridge-forest-route-found` → ch06. |

**NPC e consequências:**
- `npc-brena.intro`: “A ponte servia para atravessar. Agora serve para selecionar quem pode fugir. Vi um carro coberto de lona, pesado demais para mercadoria comum.”
- `npc-brena.offer`: “Se abrirem espaço junto ao muro, posso levar estes viajantes ao caminho seguro. Não precisam lutar por eles de novo.”
- `npc-brena.helped`: “Vão lembrar de vocês. O carro seguiu a estrada da mata, para onde o curandeiro conhecia as trilhas.”
- `npc-brena.declined`: “Façam o que puderem. A estrada da mata fica a norte; o capitão guarda o manifesto.”
- `npc-orc-captain.defeat` (texto): “Eu cobrava pela passagem, não pelo segredo da carga. O manifesto está no posto. A mata é o próximo destino.”

**Roster:** `orc-1st-level-warrior` → Quebra-Ferro; `orc-archer` → Olho-de-Breu (ficha local com arco, proficiência/alcance/efeito de flecha validado; **não existe ficha comprovada no código-base**, token sozinho não basta). Capitão variante visual independente `capitao-orc` com ficha corpo a corpo calculada pelo orçamento; machado e clipe correspondentes. Prompts não mostrar arco disparando até o tiro virar recurso confirmado; a narrativa da ponte funciona só com guerreiros caso necessário. Sem destruição de ponte, queda/elevação, fluxo de NPC ou regras aquáticas ainda.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “A marca dos coveiros conduziu à antiga ponte de pedra sobre o Rio Cinzento.” | Distant lateral crane-like tracking shot of weathered medieval stone bridge spanning a grey river canyon, mist and weathered banners, visible fixed arches and banks; no magical door or changing geography. |
| 7–14 s | “Onde antes passavam mercadores, refugiados aguardavam enquanto mercenários revistavam toda carga.” | Over-the-shoulder ground-level shot from behind an anonymous cloaked traveler, adult refugees with bundled belongings wait near stone parapet, armored orc sentry examines closed cart; natural restrained motion. |
| 14–22 s | “A estrada da pedra seguia além do rio. Mas o caminho tinha um preço.” | Camera slowly pushes along cobbles toward a guarded checkpoint; torch reflected on rain-wet stone, armored orc captain holds axe at rest, forest visible beyond bridge; end before battle. |

**Prosa fallback:** A ponte cruza o Rio Cinzento entre rochedos. Viajantes adultos esperam ao pé do muro enquanto mercenários revistam carroças. Um manifesto pode revelar o rumo da pedra, mas os guardas cobram a passagem e não pretendem deixar o grupo investigar.

**Desfecho:** O capitão abandona o posto; no manifesto consta a mata antiga de Valdória, e uma referência a uma trilha de curandeiros. Os viajantes ajudados recordam a decisão no epílogo. Pista não depende de ajuda.

---

## 6. Floresta esquecida

**ID:** `ch06-floresta-esquecida` · **Local:** Mata Antiga de Valdória · **Nível guia:** 4.
**Objetivo:** restabelecer a rota da pedra pela floresta e localizar o testemunho sobre o destino da carga.

A floresta antiga é diferente do campo e da cidade: luz natural se perde sob folhas altas, o trilho passa por teias e raízes. A contrachave não parou ali; foi transportada por um comboio protegido rumo ao Desfiladeiro. Um curandeiro adulto foi isolado em um abrigo após ver o comboio. A escolha oferece um desvio de resgate genuíno, não mais uma variação de interrogatório.

| Stage ID | Tipo / mapa fallback | Conteúdo e transição |
|---|---|---|
| `forest-arrival` | scene | Trilha desaparecida, árvores, teias. `forest-scouts` |
| `forest-scouts` | encounter obrigatório, clareira, seed 6301 | `valdoria-ch06-scouts`: aranhas monstruosas médias, batedoras; sem teia/veneno especiais presumidos. Vitória: clareira liberada e trilhas bifurcadas; derrota: “O mato tomou o caminho. Retomem a partir da passagem firme.” Loot estágio 4. |
| `forest-choice` | choice | **Dara** (`npc-dara`), guardiã adulta das trilhas, conhece direção principal e ouviu o chamado do curandeiro. `rescue-healer` → `forest-rescue`, evento `forest-rescue-accepted`; `follow-trail` → `forest-predator`, evento `forest-rescue-declined`. |
| `forest-rescue` | encounter opcional, clareira, seed 6302 | `valdoria-ch06-rescue`: aranhas médias guardam abrigo. Vitória → `forest-healer`, `forest-healer-rescued`; derrota/recuo → `forest-predator`, `forest-rescue-abandoned`. Loot estágio 4 após vitória única. |
| `forest-healer` | scene | **Nilo** (`npc-nilo`), curandeiro adulto, conta que ouviu “levem a pedra para a torre do ogro”. Sem cura automática nem buff não implementado. `forest-predator` |
| `forest-predator` | encounter obrigatório, clareira, seed 6303 | `valdoria-ch06-predator`: grande aranha monstruosa líder, helpers médias quando couberem no budget/footprint; por solo baixo, criar variante calibrada sem reduzir porte arbitrariamente, ou escolher predadora média com nome distinto enquanto grande não for viável. Vitória: passagem e marca do comboio; derrota: “A predadora fechou a saída.” Loot estágio 5. |
| `forest-ending` | ending | Marca do comboio na rocha: garganta e torre de Racha-Pedra. Evento `forest-gorge-route-found`; informação do Nilo permanece opcional e não indispensável. → ch07. |

**Fala:**
- `npc-dara.intro`: “A mata conhece os passos de quem não deveria estar aqui. Vi sulcos de roda na terra e a marca da torre numa pedra da trilha.”
- `npc-dara.offer`: “Nilo, nosso curandeiro, não voltou. Ouvi sua voz perto do abrigo. Se forem buscá-lo, posso indicar o caminho.”
- `npc-dara.decline`: “Sigam as marcas de roda. A saída passa pela garganta, mesmo que decidam não procurar Nilo.”
- `npc-nilo.rescued`: “Um carro de lona passou enquanto eu recolhia plantas. Ouvi um guarda: ‘A pedra vai para Racha-Pedra.’ Fiquem atentos; a garganta não perdoa distrações.”

**Roster:** `monstrous-spider-medium` e `monstrous-spider-large` → `aranha-gigante`, ficha/porte distintos. 1×1/2×2. Trocar apenas a escala visual não altera tamanho real, alcance ou colisão. Não exigir veneno/teia/escala vertical; validar se a ficha atual aplica efeitos especiais, simplificar declaradamente se não.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “Além do rio, a trilha da carga desaparecia sob as raízes da mata antiga.” | Slow dolly into ancient forest, towering trunks, damp earth and broken cart tracks partly covered by thick roots, misty amber shafts through leaves, grounded camera. |
| 7–14 s | “Um curandeiro havia desaparecido. Teias cobriam as árvores, onde a luz mal alcançava.” | Track past an abandoned herbal satchel caught near roots and translucent webs strung between branches; no character injury, warm light dissolves into blue shadow. |
| 14–22 s | “A garganta estava adiante. Para alcançá-la, era preciso atravessar o coração da floresta.” | Camera crawls along an open trail toward distant stone escarpment through trees; one huge shadow of eight-legged spider shifts naturally near the path, cut before a strike. |

**Prosa fallback:** A mata cobre as marcas da carroça. Teias cruzam os ramos e um saco de ervas abandonado repousa perto das raízes. Uma trilha leva à garganta; outra, ao abrigo de um curandeiro que não retornou. A clareira adiante está ameaçada por aranhas.

**Desfecho:** “A predadora deixa livre a passagem. Na rocha, a marca de uma torre foi gravada ao lado de um risco apontando para a garganta.” Se Nilo foi salvo, ele segue por rota de retorno com Dara; nenhum buff fictício. As duas rotas continuam para ch07.

---

## 7. Desfiladeiro

**ID:** `ch07-desfiladeiro` · Garganta de Pedra · nível guia 5. Objetivo: abrir a travessia e identificar o significado das marcas das sentinelas.

O vento carrega ecos parecidos com o sino. Os morcegos enlouqueceram com a ressonância; gárgulas outrora usadas como sentinelas estão despertas e confundem o grupo com invasores. A história ganha escala e revela que a pedra **estabiliza** a proteção, não é simplesmente arma.

| Stage ID | Tipo / encontro |
|---|---|
| `gorge-arrival` | scene: escarpas, fortaleza visível ao fundo. |
| `gorge-bats` | obrigatório `valdoria-ch07-bats`, seed 7301, masmorra/ruinas: `dire-bat` (2×2), 1–n conforme footprint e budget. Vitória: trilha livre; derrota: recuar à plataforma inicial. Loot 5. |
| `gorge-choice` | choice: **Eron** (`npc-eron`), pedreiro adulto, propõe copiar runas das sentinelas → `gorge-runes`, `gorge-runes-copied`; seguir diretamente → `gorge-gargoyles`, `gorge-runes-skipped`. |
| `gorge-runes` | scene: transcrição opcional do motivo das doze marcas, sem XP; converge. |
| `gorge-gargoyles` | obrigatório `valdoria-ch07-gargoyles`, seed 7303, ruinas: gárgula(s) e morcegos se válidos, líder gárgula obrigatória. Vitória: inscrições da passagem revelam contrachave; derrota: retornar à entrada das sentinelas. Loot 5. |
| `gorge-ending` | ending: `gorge-key-purpose-found`, “o bronze mantém a vigília, a pedra mantém a concordância.” Torre no horizonte → ch08. |

**NPC:** `npc-eron.offer` “As pedras daqui foram talhadas para guardar o caminho, não para caçar gente. Copiem os sinais se tiverem tempo; a torre fica adiante.” `npc-eron.copied` “Doze marcas. Sempre doze.” `npc-eron.skipped` “Sigam pelo vão seco; a torre está no alto.” Qualquer rota recebe a inscrição essencial depois da gárgula. O extra é evidência para epílogo, não chave obrigatória.

**Limites:** `dire-bat`, `gargoyle` têm arte de voo, mas usar movimento no solo lógico onde suportado. Nenhuma queda livre, altitude tática, empurrão para abismo ou voo por obstáculos até motor validar. Mapas de chão firme, não precipício de colisão dinâmica.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “A mata cedia lugar às escarpas. O vento trazia ecos que lembravam badaladas.” | Wide reveal of a narrow but solid medieval mountain trail between slate cliffs, wind moves loose dust, distant valley and fortress under storm clouds, steady sweeping camera. |
| 7–14 s | “Entre antigas sentinelas de pedra, criaturas aladas rondavam os caminhos das caravanas.” | Fixed natural stone arch with weathered gargoyle sculptures; flock of large bats circles in the far sky, camera progresses slowly along safe path. |
| 14–22 s | “A torre de Racha-Pedra erguia-se além da garganta. A última subida começava ali.” | Long lens reveal of remote ancient stone fortress on ridge, stationary silhouette of ogre-scale tower entrance, no creature movement or reveal of key; cinematic depth. |

**Prosa fallback:** A trilha estreita serpenteia entre rochas altas. Morcegos rondam a garganta, e as sentinelas de pedra parecem ter deixado seus pedestais. À distância, uma torre se ergue contra o céu nublado. As inscrições podem explicar a natureza da pedra. **Desfecho:** marca das doze sentinelas confirma que a contrachave estabiliza o sino. Rota segura à torre liberada.

---

## 8. Torre de Racha-Pedra

**ID:** `ch08-torre-de-racha-pedra` · Fortaleza da Serra · nível guia 6. Objetivo: recuperar fisicamente a contrachave e encontrar a instrução que permite devolvê-la a Valdória.

Chega o ponto de virada: não perseguir a pedra mais nove vezes. A fortaleza é depósito de carga, não o centro da conspiração. Racha-Pedra recebeu em custódia a contrachave; ele pretende trocá-la por riqueza e resiste quando o grupo o confronta. Não destruir ou roubar a pedra do jogador em qualquer etapa seguinte.

| Stage ID | Tipo / encontro |
|---|---|
| `tower-arrival` | scene: pátio e fortaleza, caixas de carga. |
| `tower-orcs` | obrigatório `valdoria-ch08-orcs`, seed 8301, ruinas: guerreiros orcs aliados, arqueiros só se ficha validada. Vitória: pátio livre; derrota: retornar ao portão exterior. Loot 6. |
| `tower-choice` | choice: **Silva** (`npc-silva`), intendente adulto coagido, pede retirada do livro que prova que mercenários foram contratados. `take-manifest` → `tower-manifest`, `tower-manifest-kept`; `leave-manifest` → `tower-ogre`, `tower-manifest-left`. |
| `tower-manifest` | scene: recolher documento opcional sem XP; ele aponta um mensageiro do campanário, mas não revela Odran nominalmente. |
| `tower-ogre` | obrigatório `valdoria-ch08-ogre`, seed 8303, ruinas: Racha-Pedra `ogre` e helpers orcs conforme orçamento e footprint; não obrigar helpers. Vitória: retirar contrachave intacta do pedestal; derrota: retomar da porta da câmara. Loot 6. |
| `tower-ending` | ending: `tower-stone-recovered` + `tower-tuning-manual-found`, fragmento de manual mostra que o sino requer a pedra alinhada ao bronze; estrada de volta bloqueada, mapa indica aquedutos → ch09. |

**NPC:** `npc-silva.offer` “A carga está na câmara do ogro. Há um livro que prova quem comprou a escolta. Se o levarem, talvez não culpem os homens que foram forçados a trabalhar aqui.” `npc-silva.helped` “O mensageiro trazia o selo do campanário.” `npc-silva.declined` “A pedra está no alto. Não esqueçam: aquela carga é a razão de Racha-Pedra estar aqui.” `npc-racha-pedra.challenge` “Prometeram-me ouro pelo que guardo. Se querem a pedra, passem por mim.” Fala opcional de texto antes da batalha, não animação/lábios exigidos.

**Limites:** `ogre` → Racha-Pedra 2×2, clava pesada; orcs 1×1. Planejar sala ampla e teste footprint/alcance. Solo Nv1 requer variante autoral do ogro calibrada e válida, não modificar porte nem só reduzir PV; sem essa ficha, capítulo não fica jogável para aquele grupo até resolver. Não inventar quebra de parede ou impacto de clava em área.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “Depois de tantas estradas, a carga finalmente permanecia dentro de uma fortaleza antiga.” | Slow approach along cobbled approach to isolated mountain fortress, open gate visible from the start, weathered stone and stacked crates beside the entrance. |
| 7–14 s | “Orcs guardavam os pátios, e o ogro Racha-Pedra havia tomado a torre alta.” | Interior courtyard, orc guards pacing naturally at different distances, distant silhouette of large ogre with heavy wooden club under stationary arch, no sudden cut or morph. |
| 14–22 s | “Sob sua guarda estava a contrachave. Recuperá-la mudaria o rumo de toda Valdória.” | Push toward closed heavy chamber doors with carved bronze bands; small carved dark stone silhouette glimpsed through fixed grate on a pedestal, no reveal of defeat. |

**Prosa fallback:** A fortaleza domina o caminho da garganta. Caixotes e marcas de arrasto denunciam a chegada da carga. A pedra está sob vigília do ogro na torre alta; para recuperá-la, o grupo precisa conquistar o pátio e vencer Racha-Pedra. **Desfecho:** contrachave obtida, manual de afinação parcial encontrado, evasão sugerida via aquedutos.

---

## 9. Passagem inundada

**ID:** `ch09-passagem-inundada` · Aquedutos Submersos · nível guia 6. Objetivo: transportar a pedra intacta de volta à cidade pela rota dos dutos e entender seu encaixe.

Não há outra captura da pedra. A fortaleza ocupa a estrada principal; o mapa encontrado indica túneis de serviço antigos. A parte inundada é ambientação, enquanto os encontros ocorrem em passarelas e câmaras secas. A história alterna horror orgânico e estreitamento espacial.

| Stage ID | Tipo / encontro |
|---|---|
| `aqueduct-arrival` | scene: porta baixa, canais, goteiras, piso seco. |
| `aqueduct-ochre` | obrigatório `valdoria-ch09-ochre`, seed 9301, pantano/masmorra: `ochre-jelly` (geleia ocre), helpers da mesma família apenas quando espaço permitir; loot 6. Vitória libera câmara de manutenção, derrota checkpoint do túnel. |
| `aqueduct-choice` | choice: **Tavio** (`npc-tavio`), zelador adulto do aqueduto, sugere marcar passagem seca para evacuados. `mark-passage` → `aqueduct-markers`, `aqueduct-path-marked`; `press-on` → `aqueduct-cube`, `aqueduct-path-unmarked`. |
| `aqueduct-markers` | scene: marcar rota segura com carvão, sem XP; converge. |
| `aqueduct-cube` | obrigatório `valdoria-ch09-cube`, seed 9303: cubo gelatinoso `gelatinous-cube`, preferir solo na sala grande; gelatina ocre opcional só após teste de ocupação, loot 6/7. Vitória: saída e encaixe do manual; derrota: retomar passarela firme. |
| `aqueduct-ending` | ending: `aqueduct-tuning-slot-found`; entalhe na parede dos dutos coincide com as doze marcas. Escada para Valdória sitiada → ch10. |

**NPC:** `npc-tavio.offer` “A água não segue o caminho antigo. Se deixarem marcas no trecho seco, quem fugir da cidade poderá seguir por ele.” `npc-tavio.marked` “Agora a saída tem sinal. Acima, o sino ainda está rachado.” `npc-tavio.unmarked` “Não tardem. A escada para o bairro baixo fica depois da câmara.”

**Limites:** geleia ocre/cubo gelatinoso têm arte distinta. Cubo na ficha vigente é Enorme 3×3, embora SRD original usual seja Grande 2×2. Não corrigir ficha global nem reduzir token arbitrariamente; validar mapa específico amplo ou criar variante local com tamanho/alcance/ND coerentes. Divisão, dissolução, engolfar, paralisia, natação e afogamento não presumidos. O fundo com água não é célula aquática se não existe regra.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “A pedra enfim estava em mãos seguras. Mas a estrada para Valdória permanecia fechada.” | View of anonymous gloved hands wrapping a dark carved stone in thick cloth, beside a weathered tunnel marker and locked fortress-side road in mist; natural light. |
| 7–14 s | “Os antigos aquedutos ofereciam outra saída, entre canais esquecidos e paredes encharcadas.” | Slow steadicam into fixed old stone aqueduct, water flowing through a narrow channel beside visibly dry walkway, torch reflecting off damp brick; stable geometry. |
| 14–22 s | “Abaixo da cidade, aquilo que dormia nas águas havia começado a se mover.” | Low tracking shot along stone path, translucent amber ooze moves gently in a distant side chamber and green gelatinous silhouette beyond, cut before attack, contained water. |

**Prosa fallback:** Com a pedra protegida, o grupo procura os aquedutos antigos. Canais transbordam nas paredes de pedra; as passarelas secas permitem seguir. Estranhas formas translúcidas ocupam as câmaras de manutenção. **Desfecho:** manual e encaixe revelam como alinhar a pedra ao bronze; a saída leva à cidade. As marcas do zelador são opcionais e podem ser lembradas no epílogo.

---

## 10. Cidade sitiada

**ID:** `ch10-cidade-sitiada` · Praças de Valdória · nível guia 7. Objetivo: liberar o acesso ao campanário e proteger civis, sem transformar a missão em mero transporte.

O retorno à cidade revela o custo do décimo terceiro toque. Os mortos avançam pelas ruas, as casas estão fechadas, os guardas exaustos. A contrachave é segura; a população não. O grupo luta por um corredor até o campanário.

| Stage ID | Tipo / encontro |
|---|---|
| `city-arrival` | scene: ruas, portas fechadas, sino rachado no horizonte. |
| `city-gate` | obrigatório `valdoria-ch10-gate`, seed 10301, ruinas: zumbis humanos e carniçais (somente habilidades suportadas); loot 7. Vitória abre rua; derrota checkpoint no acesso. |
| `city-choice` | choice: **Capitã Maíra** (`npc-maira`) pede aviso a refugiados adultos no pátio lateral. `warn-civilians` → `city-refuge` evento `city-refuge-warned`; `reach-tower` → `city-spectres`, `city-tower-prioritized`. |
| `city-refuge` | scene: avisar e indicar rota de saída; se `aqueduct-path-marked`, mencionar caminhos marcados, sem exigir o evento; sem XP de escolta. |
| `city-spectres` | obrigatório `valdoria-ch10-spectres`, seed 10303, ruinas: espectro como líder e carniçais/zumbis como ajudantes, após ficha/efeitos validados; loot 7. Vitória: portão interior e acesso livre; derrota checkpoint da praça. |
| `city-ending` | ending: **Luan** (`npc-luan`), aprendiz adulto do sineiro, revela que Odran subiu ao campanário antes do toque proibido, levou o manual e não retornou. `city-bellkeeper-testimony` → ch11. |

**NPC:** `npc-maira.offer` “Se alguém avisar o pátio, as pessoas poderão chegar aos abrigos enquanto vocês avançam.” `npc-maira.warned` “A rua estará livre para os que conseguirem partir. Agora sigam ao campanário.” `npc-luan.testimony` “Mestre Odran estudava uma nota que não existia nos registros do sino. Subiu só, antes do décimo terceiro toque. Nunca mais o vi.”

**Limites:** IDs `human-commoner-zombie`, `ghoul`, `spectre` corretos. Dreno e incorporeidade do espectro, paralisia do carniçal, tropas NPC, ondas e objetivo de defesa cronometrada só com suporte confirmado; nesta v1, dois encontros independentes e eventos narrativos sem timer. Spectre não atravessa paredes por ser visualmente etéreo.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “Dos túneis, o grupo enfim retornava à cidade que jurara proteger.” | Rise gently from fixed aqueduct stone steps into a misty old Valdoria lower square at twilight, buildings recognizable from prologue; no sudden portal appearance. |
| 7–14 s | “As janelas estavam fechadas. Guardas exaustos mantinham a linha enquanto os mortos avançavam.” | Eye-level tracking of shuttered medieval homes and adult sentries sheltering behind a fixed barricade; distant slow zombie silhouettes, no gore or harm shown. |
| 14–22 s | “O bronze rachado esperava no alto. Até ele, restava abrir um caminho.” | Steady tilt from dark cobblestone street past distant shadowy spectral figures up to towering cracked bronze bell tower, restrained cool light, no resolution. |

**Prosa fallback:** A saída dos aquedutos leva a uma cidade sitiada. Guardas cansados protegem as ruas, enquanto morto-vivos avançam sobre as praças. O grupo precisa abrir um caminho até o campanário; os moradores ainda procuram abrigo. **Desfecho:** Luan revela que Odran buscava uma décima terceira nota. A verdade só se confirma no capítulo seguinte.

---

## 11. Último sineiro

**ID:** `ch11-ultimo-sineiro` · Campanário de Bronze · nível guia 8. Objetivo: chegar ao sino, confrontar Odran e compreender como desfazer o erro.

A revelação não é um vilão unidimensional. Odran tentou fortalecer a proteção, atraído por uma voz que prometia outra camada de defesa. Agora, a fenda se alimenta da nota extra; a vontade de Odran está comprometida. O grupo consegue detê-lo, não necessariamente apagá-lo da história.

**Bloqueio histórico já resolvido:** `guardiao-de-bronze` e `sineiro-corrompido` eram tokens arte-only, sem ficha SRD. As fichas autorais locais foram implementadas e homologadas no capítulo XI; o requisito original era: Criar fichas autorais localmente sob revisão; manter ataques de autômato corpo a corpo e magia do sineiro apenas se o motor de NPC suportar de forma demonstrada. O socket do cetro é saída visual, não prova de conjuração. Sem magia suportada, não publicar capítulo com falso feitiço; usar forma corpo a corpo explícita e aprovada ou implementar NPC caster validado. Chefe ND estimado, não oficial. Quartetos de nível alto requerem orçamento proporcional, sem transformar o sineiro em esponja de PV.

| Stage ID | Tipo / encontro |
|---|---|
| `bell-arrival` | scene: degraus altos; Luan indica a escada. |
| `bell-bronze` | obrigatório `valdoria-ch11-bronze`, seed 11301, masmorra: guardião de bronze, helpers do mesmo tipo se ficha/footprint validados. Loot 8. Vitória libera salão, derrota checkpoint dos degraus. |
| `bell-confession` | scene: Luan mostra manual e identifica os riscos da décima terceira nota. |
| `bell-sineiro` | obrigatório `valdoria-ch11-sineiro`, seed 11303, masmorra: Odran corrompido (arte sineiro), helpers de bronze apenas se couber. Loot 8. Vitória a influência enfraquece, derrota checkpoint de entrada. |
| `bell-choice` | choice opcional narrativa: `hear-odran` → `bell-confession-heard`, evento `bell-odran-heard`; `secure-odran` → `bell-ending`, `bell-odran-secured`. A decisão não afeta a fórmula de reparo. |
| `bell-confession-heard` | scene: ouvir Odran assumir erro e consentir custódia; sem absolvição ou XP. |
| `bell-ending` | ending: manual e inscrição explicitam os doze toques, a pedra é usada para estabilizar abertura temporariamente; `bell-twelve-sequence-found` e `bell-rift-opened` → ch12. |

**Diálogos:** `npc-luan.warning` “Ele não ouviu uma badalada nova. Ouviu uma promessa. A pedra mantinha a afinação e a nota extra a desfez.” `npc-odran.challenge` “A cidade precisava de mais proteção... Eu tinha razão... eu devia ter razão.” `npc-odran.confession` “Escutei a fenda e confundi sua voz com esperança. São doze marcas. Nunca treze. Não posso desfazer sozinho o que fiz.” `npc-luan.secured` “Deixem-no sob vigilância. O manual já explica os doze toques.” O grupo deve receber manual em ambos os ramos, e Odran não se redime automaticamente.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “Por trezentos anos o sino protegeu Valdória. Agora guardava a verdade de sua ruína.” | Low-angle slow ascent along a fixed spiral stone staircase inside Valdoria bell tower, bronze light from cracks above, no changing geometry; monumental tower texture consistent with prologue. |
| 7–14 s | “O aprendiz conhecia a escada, mas temia aquele que um dia chamara mestre.” | Over-the-shoulder from behind an adult apprentice holding a lantern, fixed chamber entrance opens onto motionless bronze automaton silhouette and hanging bell ropes. |
| 14–22 s | “Atrás das portas, o último sineiro ainda esperava... e o bronze respondia.” | Slow camera towards distant robed bellkeeper silhouette with bronze staff under cracked giant bell, faint cold blue light pulses naturally from crack; no visible speech, no attack or outcome. |

**Prosa fallback:** Luan indica a escada do campanário, onde o sino permanece rachado. Autômatos de bronze guardam o salão e a presença de Odran se anuncia pela energia na fenda. Os esclarecimentos do manual podem permitir a reparação, mas primeiro a influência da nota proibida precisa ser interrompida. **Desfecho:** contrachave encaixada, os doze sinais encontrados, passagem à origem da ressonância aberta, Odran detido independentemente de escutá-lo.

---

## 12. Coração do abismo

**ID:** `ch12-coracao-do-abismo` · Fenda Sob Valdória · nível guia 9. Objetivo: vencer a manifestação da fenda, selar a origem da nota e escolher como Valdória recordará o ocorrido.

Odran não criou o abismo, apenas o abriu. A ameaça final é a ressonância antiga que se alimenta da décima terceira nota, ganhando corpo em bronze partido. A pedra e os doze sinais permitem fechar a fenda depois de vencer o guardião. O final não depende de classe, fogo, cristais ativados por personagem, ferramenta consumível ou uma habilidade específica do jogador.

**Bloqueio histórico já resolvido:** `guardiao-do-abismo` era arte-only. A ficha local Enorme 3×3 foi implementada e homologada no capítulo XII; o requisito original era: Ficha autoral versão local deve definir porte real, alcance, ataques, saves, CR, restrições; o efeito de onda visual não deve produzir AOE, dano, acerto ou repulsão sem suporte validado. Se o renderer mostra onda, sincronizar a um ataque simples suportado e explicar a regra ou implementar ataque especial testado. Helpers espectros devem usar ficha validada, não regra etérea inventada. Provar solo baixo e nível alto antes de liberar todo final.

| Stage ID | Tipo / encontro |
|---|---|
| `abyss-arrival` | scene: descida pela passagem dos alicerces; pedra encaixada no mecanismo de acesso, pronta para fechar o limiar. |
| `abyss-shades` | obrigatório `valdoria-ch12-shades`, seed 12301, masmorra: espectros já validados, ou carniçais da fenda explicitamente previstos como helpers; loot 8. Vitória: entrada no coração, derrota checkpoint no limiar. |
| `abyss-guardian` | obrigatório `valdoria-ch12-guardian`, seed 12303, masmorra ampla: Guardião do Abismo, sem helpers em grupo pequeno; outros espectros apenas se budget e geometria permitirem. Loot estágio 8, não extrapolar MAX_STAGE global. Vitória: ressonância pode ser fechada, derrota checkpoint final. |
| `abyss-seal` | scene: grupo alinha as doze marcas, Luan toca o sino do lado de cima; a fenda fecha. `abyss-sealed`. A operação é **narrativa**, não quebra-cabeça obrigatório nem interatividade fictícia. |
| `abyss-choice` | choice final: `record-truth` → `abyss-ending-truth`, `abyss-truth-recorded` (publicar memorial narrativo com responsabilidade e nomes); `preserve-vigil` → `abyss-ending-vigil`, `abyss-vigil-recorded` (entregar registros a guardiões e famílias, memorial discreto; sem ocultar erro). |
| `abyss-ending-truth` / `abyss-ending-vigil` | ending: mesmo fechamento da fenda, epílogos próprios e pequenas vinhetas condicionais. Campanha concluída, sem capítulo seguinte. |

**Diálogos:** `npc-luan.seal` “Quando a pedra estiver alinhada, darei doze toques. Não um a mais.” `npc-luan.truth` “Que se saiba o que custou a décima terceira nota. Talvez ninguém ouse repeti-la.” `npc-luan.vigil` “Guardaremos o manual, mas não esconderemos o erro. As famílias saberão.” A decisão é memorial, não modifica dano/loot nem cria nova monetização.

**Intro 22 s:**
| Tempo | Locução | Prompt Flow |
|---|---|---|
| 0–7 s | “A contrachave voltara ao bronze. Restava descer à origem do décimo terceiro toque.” | Slow tracking down massive ancient stone steps under Valdoria bell tower, carved twelve marks along stationary bronze rim, cold blue light rises from depth. |
| 7–14 s | “Na fenda, a ressonância tomara forma entre ruínas que existiam antes da cidade.” | Broad cavern chamber with broken antique bronze mechanisms and dark stone pillars, cold blue energy flickers from fissure, natural still atmosphere, stable walkable floor. |
| 14–22 s | “Antes que outro amanhecer se perdesse, Valdória precisava ouvir apenas as doze badaladas.” | Slow push toward monumental dark bronze guardian silhouette with restrained icy blue cracks, still beyond the far arch, no explosion, no victory; cut before confrontation. |

**Prosa fallback:** As doze marcas estão alinhadas no mecanismo de bronze, e a passagem aos alicerces se abriu. Da fenda sobe uma ressonância que tornou inquietos os mortos e despertou antigas sentinelas. No coração das ruínas, um guardião de bronze partido parece impedir que o sino volte à sua afinação. A única saída é enfrentá-lo e fechar a fenda.

**Desfecho inevitável:** o guardião cai, a pedra se acomoda em seu encaixe e Luan executa doze toques. A vibração azul desaparece e a cidade amanhece em silêncio antes de voltar a respirar. O grupo decide a forma do memorial. A cidade venceu graças a escolhas e combates, não porque a dificuldade foi rebaixada artificialmente.

### Epílogo condicional (texto; filmar apenas o plano invariável)
- `crypt-names-kept`: Celina lê os nomes dos mortos para as famílias.
- `bridge-refugees-helped`: Brena retorna à ponte com os viajantes a salvo.
- `forest-healer-rescued`: Nilo volta aos cuidados dos feridos; se não salvo, omitir afirmações sobre seu destino.
- `tower-manifest-kept`: o documento identifica os contratantes e distingue trabalhadores coagidos; investigação continua pela cidade.
- `aqueduct-path-marked` / `city-refuge-warned`: viajantes usaram as rotas marcadas ou ouviram o aviso; jamais afirmar isso se escolha não ocorreu.
- `tome-rescued` e `copper-truce` existentes: Mara reencontra Tomé e mineiros livres retornam ao vale (menção apenas quando comprovada).
- `bell-odran-heard`: o erro do sineiro fica registrado com seu depoimento; `bell-odran-secured`: manual e relatos permitem revisão sem depoimento. Em ambos, o responsável responde pelo que fez.
- Filme final opcional, **invariante**: amanhecer sobre Valdória, sino reparado/estável soando doze vezes em montagem abreviada sem contagem contraditória, muralhas e rio. Voz Charon: “Valdória não esqueceu o décimo terceiro toque. Aprendeu que a proteção não mora apenas no bronze, mas também nas escolhas daqueles que o guardam.” Exibir decisões específicas só em texto depois. Não mostrar todos os NPCs vivos por padrão.

## 13. Plano de produção

1. **Primeira onda (04–06):** história/roster aprovados; preparar ch04–06 intros em paralelo com código, começando pelo ch04. Confirmar os ativos de esqueletos/carniçal, ficha dedicada do arqueiro e footprint aranha grande. Produzir 9 shots (3 × capítulo), montar separadamente; Charon e legendas sincronizadas por filme. Entregar cortes para revisão antes de publicar, com prosa em jogo independentemente.
2. **Segunda onda (07–09):** usar os takes de pedra/bronze da primeira onda como referência. Testar mapas e footprints 2×2/3×3; priorizar recuperação real da contrachave na torre.
3. **Terceira onda (10–12):** filmes de cidade e campanário podem ser produzidos em paralelo, evitando spoilers. Fichas autorais do sineiro/bronze/abismo devem ser validadas antes da integração; opções de roteiro continuam mesmo se regras especiais precisarem implementação separada.
4. Ordem de merge: capítulos jogáveis com prosa → vídeos finais aprovados, sem bloquear código por mídia. Checkpoints pequenos e publicados somente depois de testes e decisão de integração. Nunca publicar rascunhos de spoiler como parte de UI de jogador.
5. Para os capítulos 04–06, preparar ainda posters 16:9 de cada local, sem spoiler de fim, e único still de NPC (Celina/Brena/Dara/Nilo) como referência visual opcional. Não criar novos tokens de combate: esses NPCs são diálogos e silhuetas de cena apenas.

## 14. Critérios antes de produzir o próximo take

- Uma imagem de entrada, uma ação concreta do cenário e uma ameaça/gancho por filme. Não mostrar personagens realizando movimentos impossíveis, portas aparecendo como portais, exércitos duplicados, rostos derretendo ou cenas congeladas. Repetir geração quando necessário.
- Os takes precisam guardar direção espacial de entrada/saída, clima e iluminação. Não mostrar pedra recuperada até cap. 08; não mostrar final ou revelação de Odran antecipadamente. A miniatura é estilizada KayKit no jogo; filme tem realismo sombrio coerente, mantendo silhueta e adereços reconhecíveis.
- Locução humana e legível; sem diálogo de personagem imposto por modelo. Texto na tela somente adicionado na edição quando necessário. Revisar áudio e vídeo no Mac, comparar corte sem música e com trilha discreta antes de aprovar.
- Produção deve respeitar conta Ultra e limites reais do Flow, mesmo arquivo de referência/voz quando permitido; não usar conta pessoal por engano. Nada gerado ou publicado neste documento, que é planejamento.

## 15. Armadilhas, charadas e Mímico — expansão narrativa Sys v1 (proposta nova)

Rogério acrescentou duas capacidades à campanha: armadilhas e charadas que valorizem as perícias e a inteligência do grupo. Elas devem ter peso de aventura, e não virar uma lista de perguntas decorativas. **Nenhum mecanismo ou resolução de perícia nesta seção está implementado neste checkpoint.** As fichas já possuem perícias e totais computados; o tipo de etapa ainda não dispõe de rolagem fora da arena. Os vídeos principais não mostram o resultado dos desafios. A primeira entrega pode publicar as cenas e escolhas simples que já existem e habilitar os desafios novos somente após o módulo próprio estar pronto. Não fingir um teste de perícia que na verdade escolhe sucesso por botão.

### 15.1 Interface de jogador e regras

A cena apresenta o obstáculo, o motivo pelo qual ele interessa e as pistas observáveis, antes que uma decisão arriscada seja solicitada. Exemplos sempre ficcionais: inscrições mágicas, runas funerárias, selos de bronze, reflexos encantados. Não descrever construção/desarme físico de armadilhas reais.

**Armadilha narrativa:**
1. **Investigar**: selecionar um herói e perícia entre as opções daquele desafio (Procurar/Observar/Identificar Magia). Um resultado bom abre pista ou rota vantajosa; falha ainda permite retornar à escolha. Mostrar dado, modificador, CD, total e efeito.
2. **Desarmar**: disponível se investigação identificou mecanismo **ficcional**, opção de Operar Mecanismo ou conhecimento mágico conforme descrição. O ladino especialista tende a ser melhor, mas não é requisito para história. Mago pode interpretar runas, guerreiro pode contornar, clérigo pode reconhecer símbolos religiosos conforme perícia real/atributo. Não exigir que exista uma classe específica.
3. **Contornar**: sempre uma rota válida, sem prêmio extra e sem dano arbitrário; pode alterar caminho, registro narrativo ou perder uma pista opcional. A pista principal continua no encontro obrigatório.
4. **Arriscar**: prosseguir sabendo o perigo. Mostrar consequência possível antes de confirmar. Falha dispara encontro opcional declarado (no cap. 4, Mímico), ou perda de oportunidade opcional. Nos demais capítulos, sem nova luta se já há missão opcional planejada; convergir pela rota de retorno, sem reiniciar capítulo.

**Charada:** palavras/símbolos exibidos legivelmente como botões textuais, sem exigir reconhecer apenas cor, som ou imagem. Jogador pode responder com dedução própria sem rolagem; a perícia desbloqueia dica adicional, nunca é requisito para escolher certo. Opções aceitáveis claras, uma resposta ou conjunto aceito explicitamente definido. Erro dá feedback inteligível, pode abrir caminho menos favorável previamente informado, mas não permite farmar recompensa. Após um erro, oferecer uma pista extra e, após nova tentativa, opção “Contornar e seguir” sempre visível. Não usar contagem regressiva, execução física, pesquisa externa, acessibilidade sensorial, resposta livre julgada por LLM ou verificação de grafia. Se houver dúvida entre símbolos, fornecer rótulo e transcrição.

**CD e equidade:** utilizar os totais já existentes em `summarizeBuild(build).skills` (`total`: graduação, atributo, raça, item, talento, armadura; `lib/game/build-character.ts`). Perícias confirmadas `search` Procurar/Int, `disable-device` Operar Mecanismo/Int, `open-lock` Abrir Fechaduras/Des, `knowledge` Conhecimento/Int, `spellcraft` Identificar Magia/Int, `spot` Observar/Sab, `listen` Ouvir/Sab, `heal` Cura/Sab, `diplomacy` Diplomacia/Car, `climb` Escalar/For. Não inventar testes de Conhecimento especializado (arcano/religião) se a ficha possui só `knowledge`. Não chamar o outcome de regra SRD oficial quando for adaptação de campanha.

Proposta inicial de CD por tier narrativo: 12/14/16 para investigar/desarmar/dica, calibradas em grupo iniciante; para campanha nível livre, ajustar por **tier relativo à faixa do grupo na entrada da etapa** (ex.: +0 até nível 4, +2 entre 5–9, +4 entre 10–14, +6 entre 15–20), difficulty modifier Explorador −2, Aventureiro 0, Heroico +2, Pesadelo +3. Calibrar contra totais reais, especialmente solo. D20 de perícia + modificador total ≥ CD, sem 1/20 automáticos para perícia. Uma tentativa por abordagem/herói? V1 **uma rolagem por checkKey em todo o grupo**; escolher bem o herói antes, pois mudar só para refazer dado facilita farm. Seed derivada do ID da campanha/etapa/desafio e herói escolhido, registrada antes de mostrar resultado. Recarregar, retornar ao hub, retry da batalha ou trocar personagem não muda a rolagem. O jogador não perde vida ou item por falhar fora do combate nesta v1; um efeito de PV/consumível requer projeto separado de estado entre encontros, explicitamente anunciado e testado. Falha pode valer custo narrativo/rota, mas sem cobrar itens que não existem, ouro global ou perda real.

**Recompensas:** acertar uma charada ou contornar não é combate. Reconhecimento/pista/evento opcional por ID, sem XP de inimigos nem saque imaginário. Uma relíquia útil somente se ID real do catálogo e ledger do desafio implementado; por padrão, nenhuma recompensa material para charadas/armadilhas. Mímico derrotado recebe XP/loot do único encontro real com ID próprio; fugir/evitar não recebe. Recompensas opcionais uma vez e somente após resultado confirmado. As pistas essenciais sempre são recuperáveis no percurso principal.

### 15.2 Adaptação concreta no roteiro 04–12

Os IDs `*-trap` e `*-riddle` abaixo são adições **propostas** de novos tipos. Quando implementados, entram entre etapas existentes e se convergem nos destinos declarados. Onde a side quest é narrativa, manter só uma. Apenas cap. 04 acrescenta o Mímico como encontro opcional, substituindo o desvio puramente narrativo do livro de nomes. Todas as demais armadilhas podem ser desviadas por prosa, e nenhum erro cria terceira batalha obrigatória.

| Cap | Armadilha (ID / cena e opções concretas) | Charada (ID / pistas, respostas, dica) | Consequência e destino |
|---|---|---|---|
| 04 | `crypt-trap`: nicho funerário com selo frio; investigar `search` encontra marca repetida no selo e ausência de poeira na arca; desarmar `disable-device` silencia apenas selo mágico, não o inimigo; contornar acessa o registro obrigatório, arriscar pode despertar Mímico opcional. | `crypt-riddle`: inscrição “doze marcas guardam o bronze; a décima terceira rompe a vigília”. Opções: sino de doze marcas / sino de treze / círculo vazio. **Solução: sino de doze**. Dica `knowledge` aponta o entalhe idêntico ao registro; `spellcraft` destaca a marca extra quebrada. | Acerto registra `crypt-inscription-understood`; falha permite pista/rota principal. Mímico e nomes são um único desvio opcional (ver abaixo), nunca impedir `crypt-hunter`. |
| 05 | `bridge-trap`: marco de pedágio encantado anuncia o local de quem o toca. Investigar `spot` nota brasão duplicado; desarmar `disable-device` ou `spellcraft` abre via de serviço em texto; contornar pelas escadas; arriscar pode perder informação opcional de Brena. | `bridge-riddle`: três brasões da passagem, torre, rio e foice; Celina disse “portão do rio” e o selo tem três ondas. **Rio**. Dica `knowledge`: selo repete as ondas. | `bridge-mark-understood` ou `bridge-mark-bypassed`; itinerário obrigatório sempre no manifesto do capitão, sem segundo combate extra. |
| 06 | `forest-trap`: caminho marcado por teia luminosa ilusória, investigar `spot` percebe que marcas de carroça desviam; `spellcraft` identifica imagem enganosa; contornar pelo trilho firme; arriscar pode perder pista opcional de resgate, mas nunca bloquear a rota. | `forest-riddle`: postes de Dara: folha aponta à mata, pedra à garganta, erva ao abrigo. Pista “para a entrega, sigam a pedra; para o curandeiro, a erva”. Para passagem principal: **pedra**; resposta erva abre oferta voluntária de resgate, não erro punitivo. Dica Procurar destaca sulcos que seguem a pedra. | `forest-route-read`. Rota errada retorna à bifurcação; encontro opcional original de Nilo único e idempotente. |
| 07 | `gorge-trap`: falsa sentinela de pedra emite eco que confunde a direção; investigar `listen` distingue eco natural; `spellcraft` reconhece ressonância, contornar plataforma firme, arriscar perde cópia opcional das runas. | `gorge-riddle`: duas inscrições, “o bronze toca” e “a pedra mantém”; opções A bronze mantém concordância / B pedra mantém concordância / C vento. **B**, clue explícita nas inscrições. Dica Conhecimento esclarece a palavra “concordância”. | `gorge-key-purpose-understood`; inscrição essencial visível após derrota das gárgulas em qualquer caso. Sem queda física ou combate adicional. |
| 08 | `tower-trap`: pedestal mágico exibe duas silhuetas idênticas da pedra; investigar `search` vê diferença nas doze marcas; desarmar `spellcraft` dissipa ilusão; contornar vai direto à luta; arriscar revela uma imagem vazia e perde o registro opcional. | `tower-riddle`: manual parcial mostra sulco aberto, sulco inteiro, ausência de sulco. Pista “a contrachave é íntegra; o bronze rachou”. **Sulco inteiro**, dica Conhecimento destaca o desenho correto. | `tower-key-identified`. A pedra real e manual sempre são conquistados após Racha-Pedra, não se perdem por erro. |
| 09 | `aqueduct-trap`: reflexo mágico simula saída no beco molhado. Investigar `spot` vê que luz não coincide com arquitetura; `spellcraft` identifica miragem; contornar por passarela seca; arriscar retorna ao piso seco e perde marcação para evacuados. | `aqueduct-riddle`: três entalhes possuem 11, 12 ou 13 marcas, manual e inscrição anterior falam em doze. **12**. Dica Procurar conta sulcos e mostra transcrição textual. | `aqueduct-slot-understood`; encaixe essencial encontrado após cubo; nada de afogamento ou água como dano inventado. |
| 10 | `city-trap`: falsa chamada de socorro emitida por eco espectral; investigar `listen` percebe repetição idêntica; `knowledge` ajuda reconhecer canto funerário; desarmar o eco com `spellcraft` se validado, contornar pela rua guardada; arriscar perde tempo narrativo e possibilidade de aviso (nunca civis mortos fora de tela automaticamente). | `city-riddle`: placas “torre do sino”, “arquivo”, “mercado”; Luan diz “subam à torre, onde ficou Odran”. Solução **torre**; dica Diplomacia solicita indicação a guarda adulta. | `city-route-confirmed`; sempre encontra Luan mesmo se deixa a placa; sem timer ou combate adicional. |
| 11 | `bell-trap`: três arcos de ressonância, um emite nota proibida, pacto de ruído visual azul. Investigar `spellcraft` + pistas textuais identifica fenda; desarmar selo mágico permite ler confissão opcional; contornar segue ao salão; arriscar ativa eco e perde relato opcional. | `bell-riddle`: manual mostra sequência de 12 marcas, e 13ª riscada. Solução botão **“Doze; não acrescentar nota”** entre 11, 12, 13. Dica Conhecimento compara com criptas/gargantas. | `bell-sequence-understood` ou guia de Luan garante fórmula após derrota de Odran; nada de minigame por áudio. |
| 12 | `abyss-trap`: cópias luminosas da contrachave tentam mudar o símbolo verdadeiro. Investigar `search` lê encaixe, `spellcraft` reconhece eco; desarmar em texto dissipa a imagem; contornar consulta o manual de Luan; arriscar perde pequena vinheta opcional, não a pedra. | `abyss-riddle`: sinais de doze marcas em círculo, solitário décimo terceiro separado. Inscrição “fechar a vigília, não criar nova nota”; escolher **círculo das doze marcas e silenciar a 13ª**. Dica Conhecimento ou Luan relembra todas as evidências acumuladas; após erro oferecer confirmação guiada, não soft lock. | `abyss-order-understood` e `abyss-sealed` em percursos distintos; a luta final ocorre antes do fechamento. Nenhum erro gera AOE/dano ou exige repetir luta concluída. Epílogo segue escolha memorial. |

### 15.3 Capítulo 4 – o Mímico como surpresa autoral e tesouro-isca

A escolha de Irmã Celina ganha um desvio com um **baú aparentemente comum** próximo do nicho dos nomes. O baú está fechado, afastado da rota obrigatória; sem olho grotesco na apresentação inicial, sem câmera denunciando o truque. O jogador vê o registro funerário na estante lateral e percebe que há um objeto fora do lugar. Se ignorar este baú, pode continuar o jogo normalmente (e até recolher o livro da estante, caso desarmar/evitar narrativamente permita; deixar o nicho para trás continua o ramo original). Não confundir mimetismo da criatura com armadilha física.

- `crypt-choice.restore-names` passa a levar a `crypt-trap`. `crypt-trap` apresenta os controles investigar, desarmar o selo rúnico, contornar, arriscar. `crypt-riddle` pode ajudar a distinguir a estante autêntica do selo duplicado.
- Pistas concretas: Celina disse que o livro está “no nicho junto à inscrição de doze marcas, não em um cofre”; baú tem treze marcas, não possui poeira e não coincide com os registros; Procurar/Observar ou Identificar Magia oferecem dica de padrão estranho, não uma certeza universal. Após saber, o jogador escolhe **Evitar** (`crypt-mimic-avoided`, sem XP/loot, pode guardar os nomes) ou **Enfrentar** (`crypt-mimic-fight`) voluntariamente. Sem investigar e ao arriscar, confirmação: “Pode ser uma criatura. Insistir?”; se aceitar, revela-se e abre encontro opcional. Não cobrar PV antes da luta.
- `crypt-mimic-fight` → encontro opcional `valdoria-ch04-mimic` seed 4302. A ficha existente no SRD usa ID `mimic`, Large 2×2, ND 4; confirmar parser e ataque Slam suportado. O adulto é usado só quando budget e ficha permitem: design para grupo normal acima da referência, não Num inimigo fixo para solo Nv1. Jovem autoral calibrado (estimativa ND 1–2, variante pequena/média apenas com ficha, modelo/escala e footprint congruentes após teste de todo o tabuleiro); sem validação da variante/arte, mostrar rota segura e deixar a opção de combater indisponível/adiada nos grupos não suportados, jamais forçar a luta. A arte do Mímico está **em produção**, não publicada neste plano.
- Colisão: reservar antes da cena uma origem 2×2 vazia na sala de desvio e validar todas as células e caminho livre com as zonas dos PJs. Um cofre de aparência 1×1 não pode ampliar sobre unidade, parede ou posição ocupada. Se a transformação de cena não tiver suporte, cortar de cena narrativa para mapa de encontro já montado com Mímico revelado, em posição 2×2 validada; usar animação de abertura/revelação só quando o GLB e o recurso forem aprovados. Não deslocar PCs no meio da ação. Mimetismo, adesivo e esmagar são mecânicas SRD especiais que precisam de verificação; ataque Slam básico é a alternativa explícita local, sem agarramento automático fictício.
- Vitória `crypt-mimic-defeated`: prêmio real de encontro único + livro de nomes por evento. Derrota: retry daquele encontro com mesmo plano/seed, ou retirar `crypt-mimic-retreated` sem prêmio, manter luta principal da cripta e pista do rio. Evento `crypt-names-kept` só se efetivamente recolhido; livro não é item mágico automático. A conquista de tesouro do Mímico não é concedida por evitá-lo.
- **Sem retcon do capítulo 1.** O Núcleo já publicado de Alden e lobos não muda. Ideia original do caixote na caravana pode, se aprovada futuramente, virar evento opcional de uma edição nova: nunca inserir batalha em saves ch01 concluídos, nem sobrescrever vitória/recompensas antigas. O primeiro uso planejado é a Cripta. Não anunciar Mímico no vídeo introdutório; usar baús e urnas neutros como fundo do arquivo após a entrada.

### 15.4 Especificação futura de dados e API local

Proposta pequena, declarativa, separada do engine de combate. Não alterar banco, API global ou criar backend novo. Estender localmente o union `CampaignStage`. Campos mínimos (ilustrativos):

```ts
type SkillCheckSpec = {
  id: string; skillId: string; dcBase: number;
  successEvent?: string; failureEvent?: string;
  successNext: string; failureNext: string;
  description: string; requiresClue?: string;
};
type CampaignTrapStage = {
  kind: "trap"; id: string; title: string; prose: string[];
  investigate?: SkillCheckSpec; disarm?: SkillCheckSpec;
  bypass: { nextStageId: string; event: string; text: string };
  risk: { nextStageId: string; event: string; warning: string };
};
type CampaignRiddleStage = {
  kind: "riddle"; id: string; title: string; prose: string[];
  clues: string[];
  options: { id: string; label: string }[];
  acceptedOptionIds: string[]; hint?: SkillCheckSpec;
  correctNext: string; wrongText: string; bypassNext: string;
  eventCorrect: string; eventBypass: string;
  maxAnswers: 2;
};
type ChallengeRecord = {
  challengeId: string; stageId: string; version: 1;
  seed: number; status: "in-progress" | "resolved";
  rolls: Record<string, { heroId: string; skillId: string; dc: number; d20: number; total: number; success: boolean }>;
  answers: string[]; outcomeId?: string;
  eventIds: string[]; rewardClaimId?: string;
};
// Extensão opcional do CampaignJourneyProgress: challenges?: Record<string, ChallengeRecord>;
// Resolver no save local por pure functions e commitCampaignSave; sem write em API global.
```

Funções propostas: `openChallenge(save, stageId)` prepara seed, CD e opções a partir do checkpoint do grupo; `resolveChallengeCheck(save, { stageId, checkId, heroId })` valida herói/perícia real e rola uma vez; `answerRiddle(save, { stageId, answerId })` valida opções/limite e persiste; `bypassChallenge(save, stageId)` encaminha ao caminho seguro; `commitChallengeOutcome(save, stageId)` avança uma única vez. Sem chamar cálculo ou RNG no corpo do React; rolar no reducer puro usando o RNG do jogo `createRng` e seed, e persistir antes de render. Validar cada stage/next/event e guardar versões: save antigo sem desafios mantém o roteiro anterior; não retroinserir em trecho vencido, salvo início de nova campanha. Checkpoint de combate continua imutável. Se etapa nova estiver ausente de save velho, nunca trocar jornada nem apagar ledger; novas etapas só surgem depois do ponto atual se compatíveis, ou apenas em novas campanhas (definir versionamento da jornada antes de publicar mudança retrospectiva).

**Testes necessários antes de habilitar:** check com ladino/sem ladino, mago/sem mago, níveis 1/10/20 e 4 dificuldades; rolagem determinística e persistida; opção não elegível e dupla chamada; reload entre investigação e decisão, voltar ao hub e retomar; erro de símbolo dá feedback, bypass sempre; nenhuma recompensa em negociação, erro, recuo ou resposta repetida; única concessão material em vitória efetiva do Mímico. Teste de GLB/combatente Mímico 2×2 e mapa com 1/6 heróis, sem invasão de paredes/PCs; caso sem posição válida, caminho seguro. UI com contraste e instruções claras, símbolos legíveis por leitor de tela, foco de teclado, opção textual. Não habilitar traps/riddles na produção sem esses testes.

## Checkpoint de entrega — 26/12/2026 (VI–XII)

Gameplays VI–XII implementados em 15 novos encontros (26 cenários de batalha II–XII auditados), integração `6ee9ef0`, merge `c7dadbd` sobre produção `8662f1d`. Neon validou VI–IX em desktop/mobile; QA adicional em Chromium real validou os seis encontros X–XII em 1280/390 px, com 18 capturas de cenários, turno avançado e persistido em 6/6, tokens/terrenos HTTP 200 e zero exceções JavaScript/overflow. Build e 59 testes focados pós-merge aprovados, além da regressão abrangente 2.398 no checkpoint anterior. A publicação do gameplay foi expressamente autorizada em 26/12 08h47. Gameplay VI–XII incorporado à main publicada. Aberturas VI–VIII (`ad5abda`), IX–XII (`2858665`) e locução Charon nos sete filmes (`d39604d`) também publicadas: 720p/24fps, 23–24s, legendas e poster, vídeo preservado no remux, 65 testes verdes; [registro técnico](../campaign-valdoria-cinematics.md). A validação auditiva humana da pronúncia literal permanece uma revisão possível, não uma ausência de locução. **Persistem os complementos desta seção 15: perícias, charadas, armadilhas e sua homologação e versionamento; não arquivar integralmente.** Não reabrir implementação dos capítulos ou sete intros já entregues.
