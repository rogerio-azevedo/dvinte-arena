import {
  EXPLORATION_VERSION,
  type ExplorationTargetSpec,
  type ExplorationTrapSpec,
  type PerceptionSignalSpec,
} from "./types";

export const CRYPT_STAIR_TRAP: ExplorationTrapSpec = {
  id: "crypt-stair-pressure-plate",
  name: "Placa de pressão das catacumbas",
  save: "ref",
  dc: 15,
  damageDice: "2d6",
  halfOnSave: true,
  evasionEligible: true,
  targetScope: "actor",
};

/** SRD 3.5 Basic Arrow Trap: ataque físico +10, dano 1d6, crítico ×3. */
export const BASIC_ARROW_TRAP: ExplorationTrapSpec = {
  id:"basic-arrow-trap",name:"Armadilha de flecha",kind:"attack",attackBonus:10,
  attackRange:"ranged",critRange:20,critMultiplier:3,damageType:"piercing",damageDice:"1d6",targetScope:"actor",
};

export const CH01_COMPLETE_STAGE_ID = "ch01-complete" as const;

export const NEUTRAL_NO_ACTIONS_MESSAGE =
  "Nenhuma ação contextual disponível neste momento. Você pode seguir pela história.";

export const NEUTRAL_NO_SIGNAL_MESSAGE =
  "Nenhuma percepção pôde ser confirmada neste momento.";

const SOCIAL_ADAPTATION_NOTE =
  "Adaptação DVinte: CD social calibrada para esta ronda (teste oposto completo previsto com perfis de NPC).";

export const EXPLORATION_TARGETS: readonly ExplorationTargetSpec[] = [
  {
    id: "caravan-wagon-marks",
    version: EXPLORATION_VERSION,
    chapterId: "ch01-caravana-perdida",
    stageId: CH01_COMPLETE_STAGE_ID,
    label: "Vestígios na madeira da carroça",
    intro:
      "A carroça tombada traz lascas fundas na lateral e manchas de barro avermelhado junto ao eixo.",
    kind: "object",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "inspect-caravan-seal",
        label: "Examinar as marcas na madeira",
        description: "Procurar sinais de arrombamento ou marcas deixadas pela carga.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "caravan-copper-mark-found",
          journalTitle: "Selo antigo na carroça",
          text: "Sob uma lasca de carvalho há um selo antigo entalhado a fogo — a mesma marca usada em caixotes de carga que seguem além da colina. O registro da jornada foi atualizado.",
        },
        onFailure: {
          kind: "none",
          text: "As lascas e o barro parecem apenas sinais da emboscada. Nada conclusivo foi identificado.",
        },
      },
      {
        id: "spot-wagon-tracks",
        label: "Observar os sulcos das rodas",
        description: "Analisar a lama em volta da carroça para distinguir a direção da carga.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "caravan-copper-mark-found",
          journalTitle: "Arrasto pesado fora da trilha dos lobos",
          text: "Entre os sulcos das rodas, vocês distinguem o padrão de um arrasto pesado que se separa das pegadas da matilha e aponta direto para o moinho. O registro da jornada foi atualizado.",
        },
        onFailure: {
          kind: "none",
          text: "A lama revirada pelos lobos impede distinguir outro rastro além da indicação de Alden.",
        },
      },
    ],
  },
  {
    id: "mill-cargo-traces",
    version: EXPLORATION_VERSION,
    chapterId: "ch02-moinho-abandonado",
    stageId: "mill-investigate",
    label: "Marcas de carga na farinha úmida",
    intro:
      "O piso empoeirado do moinho conserva arrastos retos e pegadas calçadas que não pertencem aos goblins da trilha.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "spot-mill-scrape",
        label: "Observar o arrasto junto às engrenagens",
        description: "Avaliar o formato e o sentido das marcas deixadas na farinha.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "mill-scrape-seen",
          journalTitle: "Arrasto de caixote ferrado no moinho",
          text: "O arrasto tem a largura exata de um caixote reforçado e segue para a saída dos fundos, indicando transporte organizado para fora da colina.",
        },
        onFailure: {
          kind: "none",
          text: "A farinha pisoteada confunde o sentido dos arrastos. Nada conclusivo se destacou.",
        },
      },
      {
        id: "search-mill-sacks",
        label: "Vasculhar os sacos rasgados",
        description: "Procurar resíduos presos à lona e às frestas das tábuas.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "mill-scrape-seen",
          journalTitle: "Resíduos avermelhados nos sacos",
          text: "Presas ao tecido rasgado há pequenas lascas de minério avermelhado e pó de cobre — sinal de que o carro segue em direção às antigas galerias.",
        },
        onFailure: {
          kind: "none",
          text: "Apenas sacos velhos e farelo úmido entre as engrenagens paradas.",
        },
      },
    ],
  },
  {
    id: "copper-gallery-entrance",
    version: EXPLORATION_VERSION,
    chapterId: "ch03-minas-de-cobre",
    stageId: "copper-arrival",
    label: "Eco das galerias internas",
    intro:
      "Da boca da mina sobe ar frio e úmido, trazendo sons abafados além do brilho das tochas.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "listen-copper-picks",
        label: "Ouvir os sons vindos do fundo",
        description: "Escutar com atenção para distinguir o que ecoa além da patrulha.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "copper-picks-heard",
          journalTitle: "Picaretas e correntes além da entrada",
          text: "Vocês distinguem o ritmo regular de picaretas e correntes atrás do primeiro posto — sinal claro de trabalhadores mantidos à força na mina.",
        },
        onFailure: {
          kind: "none",
          text: "O gotejar da rocha abafa os ecos da galeria, impedindo distinguir o que se move lá dentro.",
        },
      },
    ],
  },
  {
    id: "copper-lateral-echo",
    version: EXPLORATION_VERSION,
    chapterId: "ch03-minas-de-cobre",
    stageId: "copper-arrival",
    label: "Corredor lateral de onde veio o eco metálico",
    intro:
      "Você notou um tilintar metálico seco vindo da galeria secundária. Escutar a cadência pode revelar o movimento além do posto de entrada.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "mine-metal-echo" },
    actions: [
      {
        id: "listen-lateral-ronda",
        label: "Acompanhar o ritmo do eco na lateral",
        description: "Usar Ouvir para estimar a movimentação na galeria secundária.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "hint",
          clueId: "copper-ronda-shift-hint",
          journalTitle: "Troca de ronda na galeria lateral",
          text: "Pelo compasso das hastes de lança contra a pedra, vocês identificam uma ronda organizada patrulhando o corredor lateral — informação valiosa caso precisem negociar ou contornar o contramestre.",
        },
        onFailure: {
          kind: "none",
          text: "O eco se perde nas curvas da rocha antes que seja possível distinguir a origem ou o número de guardas.",
        },
      },
    ],
  },
  {
    id: "copper-ronda-outpost",
    version: EXPLORATION_VERSION,
    chapterId: "ch03-minas-de-cobre",
    stageId: "copper-ronda",
    label: "Posto da ronda do contramestre",
    intro:
      "O contramestre kobold e seus guardas ainda observam a aproximação do grupo antes de fechar a passagem. Há uma única chance de resolver a travessia pela conversa antes do combate.",
    kind: "npc",
    attemptPolicy: "once-per-party",
    visibility: "public",
    requiredStageFlag: "optional-encounter-ready",
    actions: [
      {
        id: "bluff-ronda",
        label: "Blefar ordem de passagem lateral",
        description:
          "Apresentar-se como enviados com ordem do livro de carga para atravessar pelo túnel lateral.",
        category: "social",
        skillId: "bluff",
        check: {
          kind: "dc",
          base: 14,
          revealBefore: true,
          adaptationNote: SOCIAL_ADAPTATION_NOTE,
        },
        riskText:
          "Sucesso libera a passagem sem combate (sem XP ou saque); falha leva ao encontro da ronda. Uma tentativa para todo o grupo.",
        onSuccess: {
          kind: "avoid-optional-encounter",
          encounterId: "valdoria-ch03-ronda",
          eventId: "copper-ronda-bluff-succeeded",
          journalTitle: "Ronda enganada por Blefar",
          text: "Citando marcas do livro de carga com firmeza, vocês convencem o contramestre de que têm ordem de passagem pelo corredor lateral. A ronda baixa as lanças e abre caminho.",
          confirmLabel: "Passar sem combate",
        },
        onFailure: {
          kind: "proceed-optional-encounter",
          encounterId: "valdoria-ch03-ronda",
          eventId: "copper-ronda-social-failed",
          journalTitle: "Blefar descoberto pelo contramestre",
          text: "O contramestre desconfia da história imediatamente e bate a lança na pedra, fechando a galeria para o combate.",
          confirmLabel: "Enfrentar a ronda",
        },
      },
      {
        id: "diplomacy-ronda",
        label: "Negociar passagem com Diplomacia",
        description:
          "Mostrar que o alvo do grupo está mais adiante e que o confronto só traria perdas à ronda.",
        category: "social",
        skillId: "diplomacy",
        check: {
          kind: "dc",
          base: 14,
          revealBefore: true,
          adaptationNote: SOCIAL_ADAPTATION_NOTE,
        },
        riskText:
          "Sucesso libera a passagem sem combate (sem XP ou saque); falha leva ao encontro da ronda. Uma tentativa para todo o grupo.",
        onSuccess: {
          kind: "avoid-optional-encounter",
          encounterId: "valdoria-ch03-ronda",
          eventId: "copper-ronda-parley-succeeded",
          journalTitle: "Passagem negociada com a ronda",
          text: "Vocês deixam claro que não buscam conflito com a patrulha. O contramestre concorda em manter distância enquanto o grupo cruza pelo túnel lateral.",
          confirmLabel: "Passar sem combate",
        },
        onFailure: {
          kind: "proceed-optional-encounter",
          encounterId: "valdoria-ch03-ronda",
          eventId: "copper-ronda-social-failed",
          journalTitle: "Negociação recusada pela ronda",
          text: "O contramestre rejeita o acordo e ordena que os guardas bloqueiem a travessia.",
          confirmLabel: "Enfrentar a ronda",
        },
      },
      {
        id: "intimidate-ronda",
        label: "Pressionar recuo com Intimidar",
        description:
          "Demonstrar determinação e fazer o contramestre reconsiderar o custo do confronto.",
        category: "social",
        skillId: "intimidate",
        check: {
          kind: "dc",
          base: 15,
          revealBefore: true,
          adaptationNote: SOCIAL_ADAPTATION_NOTE,
        },
        riskText:
          "Sucesso libera a passagem sem combate (sem XP ou saque); falha leva ao encontro da ronda. Uma tentativa para todo o grupo.",
        onSuccess: {
          kind: "avoid-optional-encounter",
          encounterId: "valdoria-ch03-ronda",
          eventId: "copper-ronda-intimidate-succeeded",
          journalTitle: "Ronda recua diante da postura do grupo",
          text: "Diante da postura firme do grupo, o contramestre avalia que não vale perder guardas naquela galeria e recua, liberando o túnel lateral.",
          confirmLabel: "Passar sem combate",
        },
        onFailure: {
          kind: "proceed-optional-encounter",
          encounterId: "valdoria-ch03-ronda",
          eventId: "copper-ronda-social-failed",
          journalTitle: "Ronda fecha fileira para o combate",
          text: "Os guardas cerram fileira em vez de recuar; o contramestre ergue a lança para iniciar o combate.",
          confirmLabel: "Enfrentar a ronda",
        },
      },
    ],
  },
  {
    id: "crypt-stair-trap",
    version: EXPLORATION_VERSION,
    chapterId: "ch04-cripta-sem-descanso",
    stageId: "crypt-arrival",
    label: "Degrau frouxo na escada das catacumbas",
    intro:
      "Um dos degraus de pedra na descida das catacumbas está ligeiramente desnivelado, com ranhuras finas nas paredes laterais.",
    kind: "object",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-crypt-stair-trap",
        trapSearch: true,
        label: "Procurar o gatilho do degrau",
        description: "Examinar as frestas do degrau com Procurar para mapear o mecanismo sem acioná-lo.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "crypt-stair-trap-spotted",
          journalTitle: "Placa de pressão identificada na escada",
          text: "Vocês identificam os contrapesos sob o degrau frouxo e marcam a borda segura para descer sem acionar o mecanismo.",
        },
        onFailure: {
          kind: "none",
          text: "A poeira e o musgo escondem o encaixe interno do degrau; nada conclusivo foi encontrado.",
        },
      },
      {
        id: "disable-crypt-stair-trap",
        label: "Desarmar a placa com Operar Mecanismo",
        description:
          "Travar o contrapeso da armadilha (exige treino). Falha por 5 ou mais dispara a placa (Reflexos CD 15 para metade de 2d6).",
        category: "interaction",
        skillId: "disable-device",
        requiresTrained: true,
        check: { kind: "dc", base: 15, revealBefore: true },
        riskText: "Falha por 5 ou mais dispara a placa (Reflexos CD 15 para metade de 2d6 de dano carregado para o combate).",
        trapTrigger: {
          onFailureMargin: 5,
          trap: CRYPT_STAIR_TRAP,
        },
        onSuccess: {
          kind: "discovery",
          eventId: "crypt-stair-trap-disarmed",
          journalTitle: "Placa de pressão desarmada",
          text: "Com firmeza, vocês travam o contrapeso de ferro e inutilizam a placa de pressão na escada das catacumbas.",
        },
        onFailure: {
          kind: "none",
          text: "O pino escapa antes de travar o mecanismo.",
        },
      },
    ],
  },
  {
    id:"crypt-arrow-trap",version:EXPLORATION_VERSION,chapterId:"ch04-cripta-sem-descanso",stageId:"crypt-arrival",
    label:"Fresta com mecanismo de flecha",
    intro:"Ao lado da escada, uma fenda deixa à vista um arco tensionado. É possível seguir sem mexer ou tentar travá-lo.",
    kind:"object",attemptPolicy:"once-per-party",visibility:"public",actions:[{
      id:"disable-crypt-arrow-trap",label:"Travar o mecanismo da flecha",
      description:"Operar Mecanismo (CD base 20). Falha por 5 ou mais dispara uma flecha contra quem estiver trabalhando.",
      category:"interaction",skillId:"disable-device",requiresTrained:true,check:{kind:"dc",base:20,revealBefore:true},
      riskText:"Ataque físico +10 contra CA; 1d6, crítico ×3, sem teste de Reflexos. Uma tentativa nesta cena.",
      trapTrigger:{onFailureMargin:5,trap:BASIC_ARROW_TRAP},
      onSuccess:{kind:"discovery",eventId:"crypt-arrow-trap-disarmed",journalTitle:"Mecanismo de flecha travado",text:"A corda perde tensão e a fresta permanece segura."},
      onFailure:{kind:"none",text:"O rasgo de pedra impede acesso firme ao mecanismo."},
    }],
  },
  {
    id: "crypt-inscription-alcove",
    version: EXPLORATION_VERSION,
    chapterId: "ch04-cripta-sem-descanso",
    stageId: "crypt-riddle",
    label: "Sulcos antigos na lateral do registro",
    intro:
      "O reflexo breve destacou entalhes finos sob a poeira na borda da inscrição funerária.",
    kind: "symbol",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "crypt-inscription-glint" },
    actions: [
      {
        id: "spot-crypt-grooves",
        label: "Observar a profundidade dos sulcos",
        description: "Comparar o desgaste natural das marcas gravadas na pedra.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "hint",
          clueId: "crypt-rune-hint",
          journalTitle: "Desgaste desigual nas marcas da cripta",
          text: "Doze sulcos são profundos e polidos por séculos; o décimo terceiro tem borda áspera e recente, indicando uma violação e não parte da vigília original.",
        },
        onFailure: {
          kind: "none",
          text: "A pedra gasta pela umidade impede distinguir a idade exata de cada sulco.",
        },
      },
      {
        id: "knowledge-crypt-rite",
        label: "Interpretar o padrão funerário",
        description: "Usar Conhecimento treinado para reconhecer o simbolismo dos sinos de Valdória.",
        category: "exploration",
        skillId: "knowledge",
        requiresTrained: true,
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "hint",
          clueId: "crypt-rune-hint",
          journalTitle: "Padrão litúrgico das doze badaladas",
          text: "Pela tradição funerária de Valdória, o selo da vigília fecha sempre o ciclo nas doze marcas; a décima terceira representa a quebra da proteção.",
        },
        onFailure: {
          kind: "none",
          text: "Os fragmentos do rito gravados na pedra não bastam para confirmar o símbolo com certeza.",
        },
      },
      {
        id: "spellcraft-crypt-seal",
        label: "Analisar o resíduo do selo",
        description: "Usar Identificar Magia treinado para ler a simetria do encanto funerário.",
        category: "exploration",
        skillId: "spellcraft",
        requiresTrained: true,
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "hint",
          clueId: "crypt-rune-hint",
          journalTitle: "Simetria arcana em doze pontos",
          text: "O resíduo arcano se concentra em doze pontos simétricos de contenção; o décimo terceiro traço foi adicionado para romper o circuito protetor.",
        },
        onFailure: {
          kind: "none",
          text: "Os traços arcanos estão dispersos demais para uma leitura conclusiva.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 06 — Floresta Esquecida
  // -------------------------------------------------------------------------
  {
    id: "forest-satchel-clues",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-arrival",
    label: "Alforje de ervas e sulcos na terra úmida",
    intro:
      "O alforje abandonado junto às raízes conserva ramos frescos de ervas medicinais; ao lado, marcas de rodas desviam bruscamente de uma faixa brilhante de teias.",
    kind: "object",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-forest-satchel",
        label: "Vasculhar o alforje e as marcas de roda",
        description: "Usar Procurar para ler a direção do comboio e o dono do alforje.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-cart-tracks-read",
          journalTitle: "Sulcos pesados evitando as teias",
          text: "O alforje pertence a um curandeiro local que fugiu às pressas; os sulcos da carroça contornam o miolo de teias pela borda firme da mata.",
        },
        onFailure: {
          kind: "none",
          text: "As folhas caídas e o musgo encobrem os detalhes das pegadas junto às raízes.",
        },
      },
      {
        id: "spot-forest-decoy-web",
        label: "Observar a teia luminosa adiante",
        description: "Usar Observar para distinguir o trecho firme do gargalo enredado.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-cart-tracks-read",
          journalTitle: "Gargalo enredado identificado",
          text: "A luz filtrada revela um tapete grosso de teias cobrindo o centro da trilha — entrar por ali reduziria o deslocamento à metade. A crista de raízes ao norte está seca.",
        },
        onFailure: {
          kind: "none",
          text: "Sob a penumbra das copas, os fios se confundem com os galhos secos.",
        },
      },
    ],
  },
  {
    id: "forest-ambush-roots",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-arrival",
    label: "Fio tenso e sombra nas raízes elevadas",
    intro:
      "Você percebeu a vibração seca de uma linha de teia e agulhas de pinheiro caindo das raízes adiante — sinal claro de batedoras esperando na clareira.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "forest-web-vibration" },
    actions: [
      {
        id: "listen-forest-ambush",
        label: "Acompanhar o estalo nas copas",
        description: "Usar Ouvir para mapear onde as aranhas batedoras se escondem.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-ambush-read",
          journalTitle: "Emboscada mapeada antes da trilha",
          text: "As batedoras aguardam a leste da clareira, mirando o miolo de teias para prender quem avançar em linha reta. A crista de raízes ao norte oferece flanco limpo e terreno elevado.",
        },
        onFailure: {
          kind: "none",
          text: "O farfalhar do vento nas folhas abafa a posição exata das aranhas.",
        },
      },
      {
        id: "spot-forest-ridge",
        label: "Avaliar o acesso à crista norte",
        description: "Usar Observar para localizar as rampas firmes de raiz antes do combate.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-ambush-read",
          journalTitle: "Rampas firmes na crista norte",
          text: "Duas raízes inclinadas formam rampas naturais até a crista de 1,5 m ao norte, permitindo contornar as teias sem exigir teste de Escalar.",
        },
        onFailure: {
          kind: "none",
          text: "A vegetação densa oculta a inclinação exata das raízes até que se aproximem.",
        },
      },
    ],
  },
  {
    id: "forest-dara-posts",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-choice",
    label: "Postes entalhados da bifurcação",
    intro:
      "Três marcos de madeira gastos pelo tempo trazem entalhes de uma folha, uma pedra e um ramo de erva apontando para trilhos distintos.",
    kind: "symbol",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-dara-posts",
        label: "Comparar os entalhes com os sulcos de roda",
        description: "Usar Procurar para confirmar para onde seguiu o comboio e o acesso ao abrigo.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-route-read",
          journalTitle: "Leitura dos marcos da mata",
          text: "Os sulcos do comboio seguem a marca da pedra rumo à garganta; a marca da erva leva ao abrigo de Nilo, acessível tanto pela passarela alta de raízes quanto pela baixada sul.",
        },
        onFailure: {
          kind: "none",
          text: "O musgo nos postes esconde parte dos entalhes, mas a explicação de Dara basta para escolher o caminho.",
        },
      },
    ],
  },
  {
    id: "forest-shelter-scout",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-rescue",
    label: "Orla do abrigo de Nilo",
    intro:
      "Antes de atravessar a clareira iluminada pela lanterna do abrigo, vocês observam o tronco central que separa a passarela elevada norte da baixada sul.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "spot-shelter-routes",
        label: "Inspecionar as duas rotas até o abrigo",
        description: "Usar Observar para identificar teias e posições de guarda antes do combate.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-shelter-scouted",
          journalTitle: "Rotas do abrigo reconhecidas",
          text: "A passarela de raízes ao norte (1,5 m) está livre de teias e oferece vantagem para ataques à distância; a baixada sul tem uma mancha de teias no atalho central, mas permite flanquear pela borda sul.",
        },
        onFailure: {
          kind: "none",
          text: "O brilho da lanterna cria sombras fundas atrás do tronco central, dificultando ler todos os detalhes.",
        },
      },
    ],
  },
  {
    id: "forest-weaver-tracks",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-nest-clue",
    label: "Carapaça trocada e fios na borda do oco",
    intro:
      "Na descida para o oco ancestral há fragmentos de quitina enorme e cabos de seda grossos esticados entre os pilares de raízes.",
    kind: "object",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-weaver-nest",
        label: "Examinar a estrutura do ninho",
        description: "Usar Procurar ou Observar para identificar as zonas de teia e cobertura antes do combate.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-weaver-intel",
          journalTitle: "Leitura tática do Ninho da Tecelã",
          text: "As duas manchas centrais de teia dobram o custo de movimento, mas existe passagem seca entre os pilares e um terraço elevado ao norte. Os pilares maciços concedem cobertura contra disparos de teia a até 15 m.",
        },
        onFailure: {
          kind: "none",
          text: "Os fios se cruzam em vários planos sob a penumbra, escondendo a extensão exata do ninho.",
        },
      },
      {
        id: "knowledge-weaver-nature",
        label: "Avaliar os hábitos da predadora",
        description: "Usar Conhecimento treinado para antecipar alcance, veneno e tática da Tecelã.",
        category: "exploration",
        skillId: "knowledge",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "forest-weaver-intel",
          journalTitle: "Fraquezas e alcance da Tecelã das Raízes",
          text: "Uma aranha monstruosa Grande tem alcance de 3 metros na mordida venenosa (enfraquece Força) e dispara teias até 15 metros. Eliminar primeiro as crias do corredor sul ou segurar o terraço norte evita ser cercado.",
        },
        onFailure: {
          kind: "none",
          text: "O porte incomum da criatura foge ao padrão das aranhas comuns descritas nos registros.",
        },
      },
    ],
  },
  {
    id: "forest-nest-survey",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-nest-clue",
    label: "Eco de patas no corredor sul do ninho",
    intro:
      "Você distinguiu um estalar grave no centro do oco acompanhado de passadas rápidas se deslocando pelo corredor coberto ao sul.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "forest-weaver-hiss" },
    actions: [
      {
        id: "listen-weaver-patrol",
        label: "Ouvir a separação entre a Tecelã e as crias",
        description: "Usar Ouvir para confirmar a posição da patrulha menor antes de escolher a entrada.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "hint",
          clueId: "forest-weaver-patrol-hint",
          journalTitle: "Patrulha isolada no corredor sul",
          text: "A Tecelã permanece ancorada no salão central enquanto crias menores patrulham separadas pelo corredor sul e pela rampa leste — entrar pelo sul permite abater a patrulha sob cobertura antes de enfrentar a mãe.",
        },
        onFailure: {
          kind: "none",
          text: "O eco nas raízes ocas confunde a distância exata das crias menores.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 07 — Desfiladeiro
  // -------------------------------------------------------------------------
  {
    id: "gorge-resonance-stone",
    version: EXPLORATION_VERSION,
    chapterId: "ch07-desfiladeiro",
    stageId: "gorge-arrival",
    label: "Pedra de ressonância na entrada da garganta",
    intro:
      "Um marco de ardósia entalhado vibra levemente sob o vento do desfiladeiro, devolvendo um zumbido fino semelhante ao sino partido.",
    kind: "object",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "listen-gorge-echo",
        label: "Escutar o padrão do eco na garganta",
        description: "Usar Ouvir para distinguir o zumbido natural da rocha da ressonância do sino.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "gorge-echo-understood",
          journalTitle: "Ressonância do sino nas escarpas",
          text: "O zumbido na pedra segue um pulso irregular de treze vibrações — explicando por que morcegos e sentinelas perderam o discernimento na passagem.",
        },
        onFailure: {
          kind: "none",
          text: "As rajadas de vento contra os paredões confundem os ecos vindos do desfiladeiro.",
        },
      },
      {
        id: "spellcraft-gorge-resonance",
        label: "Analisar a ressonância das sentinelas",
        description: "Usar Identificar Magia treinado para reconhecer o efeito sobre a pedra talhada.",
        category: "exploration",
        skillId: "spellcraft",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "gorge-echo-understood",
          journalTitle: "Concordância desregulada na garganta",
          text: "A assinatura arcana confirma que o entalhe de pedra fora concebido para estabilizar o bronze, não como arma — sem a contrachave, a nota extra agita as sentinelas.",
        },
        onFailure: {
          kind: "none",
          text: "A vibração intermitente não basta para isolar o padrão arcano completo.",
        },
      },
    ],
  },
  {
    id: "gorge-arch-scouting",
    version: EXPLORATION_VERSION,
    chapterId: "ch07-desfiladeiro",
    stageId: "gorge-arrival",
    label: "Vão do Arco de Pedra e esporão norte",
    intro:
      "Você percebeu o bater largo de asas no alto e o eco seco vindo do arco baixo ao sul — uma chance real de planejar o combate vertical antes de entrar.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "gorge-wing-echo" },
    actions: [
      {
        id: "spot-gorge-arch-ceiling",
        label: "Avaliar o teto do arco sul e o esporão norte",
        description: "Usar Observar para mapear teto baixo, rampas e cascalho solto antes da batalha.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "gorge-arch-intel",
          journalTitle: "Leitura vertical da Passagem dos Ecos",
          text: "O Arco de Pedra ao sul tem teto de apenas 6 metros — qualquer morcego atroz grande que entrar ali é obrigado a baixar para o alcance corpo a corpo. Ao norte, rampas levam a um patamar firme com um esporão escalável de 3 metros.",
        },
        onFailure: {
          kind: "none",
          text: "A neblina cinzenta dificulta estimar a altura exata das rochas à distância.",
        },
      },
      {
        id: "listen-gorge-wings",
        label: "Estimar a altitude do bando de morcegos",
        description: "Usar Ouvir para antecipar a manobra de rasante dos morcegos atrozes.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "gorge-arch-intel",
          journalTitle: "Rasante dos morcegos antecipado",
          text: "Os morcegos circulam entre 3 e 4,5 metros de altura e dependem de mordidas em mergulho — usar ataques à distância, o esporão de 3 m ou o teto baixo do arco sul retira sua principal vantagem.",
        },
        onFailure: {
          kind: "none",
          text: "Os ecos nas escarpas multiplicam o som das asas em todas as direções.",
        },
      },
    ],
  },
  {
    id: "gorge-sentinel-inscriptions",
    version: EXPLORATION_VERSION,
    chapterId: "ch07-desfiladeiro",
    stageId: "gorge-choice",
    label: "Inscrições das doze sentinelas junto a Eron",
    intro:
      "Os pilares preservados ao lado do pedreiro exibem doze traços verticais e plantas antigas do altar das gárgulas adiante.",
    kind: "symbol",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "knowledge-gorge-twelve",
        label: "Interpretar o sentido de 'concordância'",
        description: "Usar Conhecimento treinado para ligar as doze marcas à pedra da caravana.",
        category: "exploration",
        skillId: "knowledge",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "gorge-sentinel-lore",
          journalTitle: "O papel da contrachave no sino",
          text: "Nos registros dos antigos construtores, 'concordância' designa o equilíbrio estrutural entre o sino de bronze e sua contrachave de pedra — confirmando que a peça precisa ser devolvida intacta.",
        },
        onFailure: {
          kind: "none",
          text: "As palavras antigas desgastadas pelo vento resistem à tradução imediata.",
        },
      },
      {
        id: "search-gorge-masonry",
        label: "Examinar os degraus de serviço dos pedreiros",
        description: "Usar Procurar para identificar a melhor posição tática no Altar das Sentinelas.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "gorge-sentinel-lore",
          journalTitle: "Tática do Altar das Doze Sentinelas",
          text: "O altar combina um Terraço dos Pedreiros ao norte (1,5 m, com Pedestal escalável de 3 m) e uma Galeria Coberta ao sul (teto de 6 m). Gárgulas perdem vantagem aérea sob a galeria e podem ser alcançadas do pedestal.",
        },
        onFailure: {
          kind: "none",
          text: "A poeira de ardósia cobre os entalhes menores das plantas de obra.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 08 — Torre de Racha-Pedra
  // -------------------------------------------------------------------------
  {
    id: "tower-courtyard-crates",
    version: EXPLORATION_VERSION,
    chapterId: "ch08-torre-de-racha-pedra",
    stageId: "tower-arrival",
    label: "Caixotes empilhados e sulcos junto ao portão",
    intro:
      "Engradados marcados com o selo das caravanas de Valdória cercam o portão aberto; rastros profundos de rodas seguem para o interior da torre.",
    kind: "object",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-tower-crates",
        label: "Examinar os selos de carga e a brecha lateral",
        description: "Usar Procurar para identificar cobertura útil e acessos menos vigiados do pátio.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "tower-cargo-traced",
          journalTitle: "Rota da carga e brecha da muralha",
          text: "A pedra foi levada diretamente à câmara alta. Os caixotes no portão dão cobertura sólida contra flechas, e uma brecha lateral a noroeste dá acesso direto às rampas da muralha norte.",
        },
        onFailure: {
          kind: "none",
          text: "Os caixotes foram revirados recentemente e ocultam sinais mais precisos.",
        },
      },
      {
        id: "spot-tower-archers",
        label: "Observar a movimentação nas muralhas",
        description: "Usar Observar para localizar a posição dos arqueiros antes do assalto.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "tower-cargo-traced",
          journalTitle: "Arqueiros na muralha norte identificados",
          text: "Vocês distinguem arcos longos sobre a passarela elevada de 1,5 m ao norte, cobrindo os destroços no centro do pátio. Subir pela brecha lateral evita avançar sob fogo aberto.",
        },
        onFailure: {
          kind: "none",
          text: "A fumaça dos braseiros embaralha a silhueta dos guardas sobre a muralha.",
        },
      },
    ],
  },
  {
    id: "tower-battlement-watch",
    version: EXPLORATION_VERSION,
    chapterId: "ch08-torre-de-racha-pedra",
    stageId: "tower-arrival",
    label: "Guarita e rampa da muralha norte",
    intro:
      "Você distinguiu o ranger seco de cordas de arco sendo retesadas na muralha norte — uma chance real de mapear o terreno antes do combate no pátio.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "tower-bowstring-creak" },
    actions: [
      {
        id: "listen-tower-battlement",
        label: "Mapear a cadência dos arqueiros na muralha",
        description: "Usar Ouvir para localizar a rampa desprotegida e a guarita de 3 metros.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "tower-battlement-mapped",
          journalTitle: "Acesso livre às rampas da muralha norte",
          text: "Os arqueiros concentram a vigia na entrada central. Entrar pela brecha lateral coloca o grupo rente às rampas de alvenaria, permitindo silenciar os atiradores no primeiro turno.",
        },
        onFailure: {
          kind: "none",
          text: "Ordens gritadas no pátio abafam o som das passadas na muralha.",
        },
      },
    ],
  },
  {
    id: "tower-silva-ledger",
    version: EXPLORATION_VERSION,
    chapterId: "ch08-torre-de-racha-pedra",
    stageId: "tower-choice",
    label: "Planta do salão e anotações do intendente Silva",
    intro:
      "Ao lado do manifesto de carga, Silva mantém anotações sobre os carregadores e o layout interno da câmara do ogro.",
    kind: "npc",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "diplomacy-silva-layout",
        label: "Tranquilizar Silva e pedir detalhes da câmara",
        description: "Usar Diplomacia para obter orientações táticas sobre Racha-Pedra e sua escolta.",
        category: "exploration",
        skillId: "diplomacy",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "tower-silva-intel",
          journalTitle: "Detalhes táticos da câmara de Racha-Pedra",
          text: "Silva confirma que Racha-Pedra usa uma clava pesada com alcance de 3 metros, mas os pilares centrais estreitam seu avanço e há um arqueiro orc vigiando a galeria elevada ao norte.",
        },
        onFailure: {
          kind: "none",
          text: "Nervoso, Silva apenas repete que a pedra está no pedestal atrás do ogro.",
        },
      },
      {
        id: "search-silva-notes",
        label: "Folhear as páginas do registro de carga",
        description: "Usar Procurar para identificar a rota de fuga citada nas entregas.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "tower-silva-intel",
          journalTitle: "Anotação sobre o selo e os dutos antigos",
          text: "As margens do registro mencionam entregas com o selo do campanário e antigas galerias de água que ligam a base da serra aos bairros baixos de Valdória.",
        },
        onFailure: {
          kind: "none",
          text: "A caligrafia apressada dos carregadores impede decifrar as anotações marginais agora.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 09 — Passagem Inundada (Aquedutos Submersos)
  // -------------------------------------------------------------------------
  {
    id: "aqueduct-drain-marks",
    version: EXPLORATION_VERSION,
    chapterId: "ch09-passagem-inundada",
    stageId: "aqueduct-arrival",
    label: "Passarelas secas e rastro viscoso no canal",
    intro:
      "As paredes dos dutos escorrem umidade constante, mas um rastro translúcido mais espesso atravessa o piso da câmara de manutenção adiante.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "spot-aqueduct-catwalk",
        label: "Observar os canais rasos e a passarela dos zeladores",
        description: "Usar Observar para distinguir o piso seco elevado dos trechos de lodo.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "aqueduct-catwalk-spotted",
          journalTitle: "Rota seca na câmara de manutenção",
          text: "Os trechos alagados rasos no centro e no sul reduzem o deslocamento à metade, enquanto a passarela elevada ao norte (1,5 m) está completamente seca e livre.",
        },
        onFailure: {
          kind: "none",
          text: "Os reflexos das arandelas na água rasa confundem onde o piso fica escorregadio.",
        },
      },
      {
        id: "knowledge-aqueduct-ooze",
        label: "Identificar o rastro ácido nas pedras",
        description: "Usar Conhecimento treinado para antecipar o comportamento da Gelatina Ocre.",
        category: "exploration",
        skillId: "knowledge",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "aqueduct-catwalk-spotted",
          journalTitle: "Hábitos da Gelatina Ocre identificados",
          text: "Gelatinas Ocres se movem devagar (3 m), mas agarram e esmagam quem fica ao alcance. Manter distância na passarela seca ou atacar pelos pilares evita o abraço ácido.",
        },
        onFailure: {
          kind: "none",
          text: "A umidade dos dutos dissolveu parte do resíduo antes de uma leitura clara.",
        },
      },
    ],
  },
  {
    id: "aqueduct-catwalk-check",
    version: EXPLORATION_VERSION,
    chapterId: "ch09-passagem-inundada",
    stageId: "aqueduct-arrival",
    label: "Gotejamento viscoso além da grade de serviço",
    intro:
      "Você distinguiu um som espesso e cadenciado na câmara adiante — diferente da água corrente dos canais.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "aqueduct-slime-drip" },
    actions: [
      {
        id: "listen-aqueduct-ooze",
        label: "Calcular a velocidade da criatura no dreno",
        description: "Usar Ouvir para antecipar a movimentação lenta da Gelatina Ocre.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "aqueduct-ooze-pace-read",
          journalTitle: "Ritmo lento da massa nos dutos",
          text: "A massa arrasta-se pelo centro inundado em ritmo lento. Subir pelas rampas da passarela seca norte permite abrir fogo antes que ela alcance o grupo.",
        },
        onFailure: {
          kind: "none",
          text: "O murmúrio constante dos canais encobre a distância exata da criatura.",
        },
      },
    ],
  },
  {
    id: "aqueduct-tavio-notches",
    version: EXPLORATION_VERSION,
    chapterId: "ch09-passagem-inundada",
    stageId: "aqueduct-choice",
    label: "Entalhes antigos de calibragem junto a Tavio",
    intro:
      "Três blocos de pedra na parede de serviço de Tavio exibem marcas antigas de 11, 12 e 13 sulcos ao lado do canal principal.",
    kind: "symbol",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-aqueduct-notches",
        label: "Comparar os entalhes com o manual de afinação",
        description: "Usar Procurar para conferir qual entalhe coincide com a contrachave.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 12, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "aqueduct-slot-understood",
          journalTitle: "Entalhe de doze sulcos confirmado",
          text: "Apenas o bloco de doze sulcos repete o encaixe exato da contrachave e do manual de Racha-Pedra — a mesma medida usada nas fundações do campanário.",
        },
        onFailure: {
          kind: "none",
          text: "O limo nos tijolos dificulta contar cada sulco sob a luz fraca da lanterna.",
        },
      },
      {
        id: "spellcraft-aqueduct-cube",
        label: "Avaliar o reservatório adiante",
        description: "Usar Identificar Magia treinado para inspecionar a ressonância no reservatório.",
        category: "exploration",
        skillId: "spellcraft",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "aqueduct-slot-understood",
          journalTitle: "Ameaça translúcida no reservatório",
          text: "A água não guarda magia perigosa — o perigo real é o Cubo Gelatinoso Enorme (3×3) deslizando pelo piso baixo; a passarela seca norte (largura 2 casas) é estreita demais para ele subir.",
        },
        onFailure: {
          kind: "none",
          text: "A ressonância distante do sino no alto da cidade mascara outros vestígios arcanos.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 10 — Cidade Sitiada (Praças de Valdória)
  // -------------------------------------------------------------------------
  {
    id: "city-barricade-signs",
    version: EXPLORATION_VERSION,
    chapterId: "ch10-cidade-sitiada",
    stageId: "city-arrival",
    label: "Placas das praças e marcas na barricada",
    intro:
      "Sinais entalhados na esquina apontam para a Torre do Sino, o Arquivo e o Mercado; a barricada adiante mostra riscos de garras e passos arrastados.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "spot-city-barricade",
        label: "Observar a barricada e a passarela dos guardas",
        description: "Usar Observar para mapear terreno elevado e obstáculos na avenida.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "city-route-confirmed",
          journalTitle: "Linha da barricada e passarela mapeadas",
          text: "A barricada despedaçada no meio da rua dificulta avançar em linha reta, mas a passarela elevada dos guardas ao norte (1,5 m / guarita 3 m) domina todo o cruzamento.",
        },
        onFailure: {
          kind: "none",
          text: "A névoa fria entre as casas fechadas encobre parte do cruzamento.",
        },
      },
      {
        id: "knowledge-city-undead",
        label: "Avaliar o comportamento dos zumbis e carniçais",
        description: "Usar Conhecimento treinado para antecipar fraquezas e prioridades no combate.",
        category: "exploration",
        skillId: "knowledge",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "city-route-confirmed",
          journalTitle: "Prioridades contra os mortos na praça",
          text: "Zumbis resistem melhor a golpes não cortantes, mas agem devagar; os carniçais são ágeis e tentam cercar. Abater os carniçais primeiro impede o flanqueamento.",
        },
        onFailure: {
          kind: "none",
          text: "A pouca luz do crepúsculo não permite distinguir todos os mortos-vivos no cruzamento.",
        },
      },
    ],
  },
  {
    id: "city-spectral-echo-check",
    version: EXPLORATION_VERSION,
    chapterId: "ch10-cidade-sitiada",
    stageId: "city-arrival",
    label: "Chamado repetitivo ecoando da praça do campanário",
    intro:
      "Você distinguiu um eco frio e perfeitamente idêntico repetindo-se na praça adiante — sinal de um espectro rondando o acesso à torre.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "city-false-cry" },
    actions: [
      {
        id: "listen-city-spectral-echo",
        label: "Distinguir o eco espectral da voz humana",
        description: "Usar Ouvir para não cair na isca sonora e localizar o foco da ameaça.",
        category: "exploration",
        skillId: "listen",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "city-spectral-echo-exposed",
          journalTitle: "Eco espectral desmascarado",
          text: "A repetição mecânica não vem de sobreviventes, mas da ressonância espectral diante do campanário — evitando emboscadas ao chegar à praça principal.",
        },
        onFailure: {
          kind: "none",
          text: "O vento nas ruas vazias mistura os ecos antes que você localize a origem exata.",
        },
      },
    ],
  },
  {
    id: "city-maira-briefing",
    version: EXPLORATION_VERSION,
    chapterId: "ch10-cidade-sitiada",
    stageId: "city-choice",
    label: "Relato tático de Capitã Maíra sobre a praça",
    intro:
      "Capitã Maíra mantém um esboço rápido da Praça do Campanário e dos pontos seguros perto da Arcada do Mercado.",
    kind: "npc",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "diplomacy-maira-briefing",
        label: "Coordenar rotas com Capitã Maíra",
        description: "Usar Diplomacia para alinhar o aviso aos civis e o avanço ao campanário.",
        category: "exploration",
        skillId: "diplomacy",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "city-maira-intel",
          journalTitle: "Tática da Praça do Campanário",
          text: "Maíra confirma que o Espectro flutua sobre a praça mas respeita alvenaria sólida e o teto baixo (6 m) da Arcada do Mercado ao sul. Os degraus norte dão acesso ao Plinto Duplo de 3 metros.",
        },
        onFailure: {
          kind: "none",
          text: "Entre alertas dos sentinelas, Maíra apenas reforça que o portão interior do campanário fica a leste.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 11 — Último Sineiro (Campanário de Bronze)
  // -------------------------------------------------------------------------
  {
    id: "bell-spiral-arches",
    version: EXPLORATION_VERSION,
    chapterId: "ch11-ultimo-sineiro",
    stageId: "bell-arrival",
    label: "Três arcos de ressonância na escada do campanário",
    intro:
      "Três arcos de bronze ladeiam a subida ao salão principal; apenas um vibra com clarão azul irregular, marcando o descompasso da décima terceira nota.",
    kind: "symbol",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "spellcraft-bell-arches",
        label: "Identificar o arco em descompasso",
        description: "Usar Identificar Magia treinado para ler a assinatura da fenda nos arcos.",
        category: "exploration",
        skillId: "spellcraft",
        requiresTrained: true,
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "bell-sequence-understood",
          journalTitle: "Fenda isolada na décima terceira marca",
          text: "Doze pontos no arco mantêm o circuito de proteção de Valdória; o décimo terceiro foi forçado de fora para dentro — e o cetro de Odran canaliza esse pulso em linha reta.",
        },
        onFailure: {
          kind: "none",
          text: "A vibração constante do sino rachado mistura os harmônicos dos três arcos.",
        },
      },
      {
        id: "knowledge-bell-sequence",
        label: "Comparar os entalhes com as criptas e a garganta",
        description: "Usar Conhecimento treinado para conferir a sequência de doze badaladas.",
        category: "exploration",
        skillId: "knowledge",
        requiresTrained: true,
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "bell-sequence-understood",
          journalTitle: "Harmonia das doze marcas confirmada",
          text: "O padrão coincide com as catacumbas, as sentinelas do desfiladeiro e os dutos: doze toques sem nota extra restauram a vigília sem destruir o sino.",
        },
        onFailure: {
          kind: "none",
          text: "A poeira metálica nos arcos dificulta comparar cada inscrição na subida.",
        },
      },
    ],
  },
  {
    id: "bell-balcony-scouting",
    version: EXPLORATION_VERSION,
    chapterId: "ch11-ultimo-sineiro",
    stageId: "bell-arrival",
    label: "Galeria das cordas acima do salão de bronze",
    intro:
      "Você distinguiu passos metálicos cadenciados no salão principal e o rangido das cordas acima — sinal dos autômatos de guarda.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "bell-bronze-vibration" },
    actions: [
      {
        id: "spot-bell-automata",
        label: "Avaliar o alcance dos Guardiões de Bronze",
        description: "Usar Observar para mapear os corredores e a galeria das cordas antes do combate.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 13, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "bell-automata-scouted",
          journalTitle: "Postura dos Guardiões de Bronze mapeada",
          text: "Os autômatos ocupam porte Grande (2×2) com alcance de 3 metros e blindagem pesada. Subir pelas rampas da Galeria das Cordas ao norte dá vantagem de altura e linha de tiro segura.",
        },
        onFailure: {
          kind: "none",
          text: "O clarão azul atravessando as frestas ofusca o fundo do salão.",
        },
      },
    ],
  },
  // -------------------------------------------------------------------------
  // Capítulo 12 — Coração do Abismo (Fenda Sob Valdória)
  // -------------------------------------------------------------------------
  {
    id: "abyss-twelve-marks",
    version: EXPLORATION_VERSION,
    chapterId: "ch12-coracao-do-abismo",
    stageId: "abyss-arrival",
    label: "Anel das doze marcas no limiar dos alicerces",
    intro:
      "Gravadas em círculo na borda de bronze dos degraus estão doze marcas idênticas — e uma décima terceira separada, emitindo reflexos falsos da contrachave.",
    kind: "symbol",
    attemptPolicy: "once-per-hero",
    visibility: "public",
    actions: [
      {
        id: "search-abyss-slot",
        label: "Ler o encaixe verdadeiro das doze marcas",
        description: "Usar Procurar para distinguir os doze entalhes reais do eco da 13ª nota.",
        category: "exploration",
        skillId: "search",
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "abyss-order-understood",
          journalTitle: "Círculo das doze marcas confirmado",
          text: "O encaixe verdadeiro fecha a vigília quando as doze marcas se alinham em silêncio — sem acrescentar nenhuma nota extra. A contrachave já está pronta para selar a fenda assim que o guardião cair.",
        },
        onFailure: {
          kind: "none",
          text: "O reflexo azul dos degraus embaralha a leitura minuciosa dos sulcos; o manual de Luan continua válido.",
        },
      },
      {
        id: "spellcraft-abyss-echo",
        label: "Reconhecer a ressonância da fenda",
        description: "Usar Identificar Magia treinado para avaliar a natureza da manifestação no fundo.",
        category: "exploration",
        skillId: "spellcraft",
        requiresTrained: true,
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "abyss-order-understood",
          journalTitle: "Manifestação de bronze partido identificada",
          text: "A fenda projeta ressonância glacial através de construtos de bronze antigo. Na câmara principal, o corpo Enorme 3×3 do guardião é lento e incapaz de subir o estreito Anel de Bronze norte.",
        },
        onFailure: {
          kind: "none",
          text: "A vibração profunda sob as lajes impede isolar a assinatura completa da fenda.",
        },
      },
    ],
  },
  {
    id: "abyss-fissure-scouting",
    version: EXPLORATION_VERSION,
    chapterId: "ch12-coracao-do-abismo",
    stageId: "abyss-arrival",
    label: "Arco antigo e terraço do limiar da fenda",
    intro:
      "Você distinguiu o zumbido grave do abismo sob as lajes e o farfalhar frio de espectros pairando sobre as fissuras adiante.",
    kind: "location",
    attemptPolicy: "once-per-hero",
    visibility: "revealed",
    unlockCondition: { kind: "confirmed-signal", id: "abyss-rift-hum" },
    actions: [
      {
        id: "spot-abyss-threshold",
        label: "Mapear teto do arco sul e terraço dos alicerces",
        description: "Usar Observar para escolher a melhor posição contra os Espectros da Fenda.",
        category: "exploration",
        skillId: "spot",
        check: { kind: "dc", base: 14, revealBefore: false },
        onSuccess: {
          kind: "discovery",
          eventId: "abyss-threshold-mapped",
          journalTitle: "Tática do Limiar dos Alicerces",
          text: "O Arco Antigo ao sul tem teto baixo de 6 metros (forçando espectros voadores a baixar ao alcance corpo a corpo), enquanto o Terraço norte (1,5 m / Monólito 3 m) dá linha de tiro limpa e acesso ao Anel de Bronze no salão final.",
        },
        onFailure: {
          kind: "none",
          text: "A névoa gelada que sobe das fendas turva o fundo da galeria.",
        },
      },
    ],
  },
];

export const PERCEPTION_SIGNALS: readonly PerceptionSignalSpec[] = [
  {
    id: "mine-metal-echo",
    version: EXPLORATION_VERSION,
    chapterId: "ch03-minas-de-cobre",
    stageId: "copper-arrival",
    cue: {
      kind: "mixed",
      presentationId: "mine-metal-echo",
      label: "Um breve tilintar metálico ecoou na galeria lateral.",
      accessibleDescription:
        "Acontecimento na cena: um breve tilintar metálico seco ecoou vindo de um corredor lateral.",
    },
    confirmation: {
      prompt: "O que você percebeu?",
      options: [
        { id: "metal-ring", label: "Um tilintar metálico breve vindo da lateral." },
        { id: "water-drip", label: "Gotejamento rápido sobre pedra molhada." },
        { id: "torch-crackle", label: "Estalo curto da chama de uma tocha." },
        { id: "gravel-slide", label: "Cascalho solto rolando junto à entrada." },
      ],
      correctOptionId: "metal-ring",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "copper-lateral-echo",
    onMissed: {
      text: "O eco se dissipou nas galerias. A aventura segue normalmente.",
    },
  },
  {
    id: "crypt-inscription-glint",
    version: EXPLORATION_VERSION,
    chapterId: "ch04-cripta-sem-descanso",
    stageId: "crypt-riddle",
    cue: {
      kind: "visual",
      presentationId: "crypt-inscription-glint",
      label: "Um reflexo breve percorreu a lateral da pedra do registro.",
      accessibleDescription:
        "Acontecimento na cena: uma cintilação sutil atravessou os sulcos laterais da pedra antiga.",
    },
    confirmation: {
      prompt: "O que você percebeu?",
      options: [
        { id: "stone-glint", label: "Um reflexo breve percorrendo a lateral da pedra." },
        { id: "falling-dust", label: "Poeira fina se soltando do teto da cripta." },
        { id: "bell-hum", label: "Um zumbido baixo vindo do corredor atrás." },
        { id: "candle-shadow", label: "Uma sombra alongada cruzando o piso." },
      ],
      correctOptionId: "stone-glint",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["spot", "knowledge", "spellcraft"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "crypt-inscription-alcove",
    onMissed: {
      text: "O reflexo desapareceu, mas o registro e suas notas continuam acessíveis.",
    },
  },
  {
    id: "forest-web-vibration",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-arrival",
    cue: {
      kind: "mixed",
      presentationId: "forest-web-vibration",
      label: "Uma linha de teia estalou seca acima da trilha e agulhas de pinheiro caíram das raízes altas.",
      accessibleDescription:
        "Acontecimento na cena: uma linha de teia vibrou tensa sob as copas e derrubou folhas secas da crista de raízes adiante.",
    },
    confirmation: {
      prompt: "O que você percebeu acima da trilha?",
      options: [
        { id: "web-snap", label: "Uma linha de teia vibrando seca e folhas caindo das raízes altas." },
        { id: "river-horn", label: "Uma trompa de vigia soando distante na ponte do rio." },
        { id: "cart-axle", label: "Um eixo de carroça rangendo atrás do grupo." },
        { id: "owl-call", label: "Um piado longo de ave noturna no alto do morro." },
      ],
      correctOptionId: "web-snap",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "spot"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "forest-ambush-roots",
    onMissed: {
      text: "O silêncio volta à mata. Você ainda pode escolher entre flanquear ou seguir pelo trilho firme.",
    },
  },
  {
    id: "forest-weaver-hiss",
    version: EXPLORATION_VERSION,
    chapterId: "ch06-floresta-esquecida",
    stageId: "forest-nest-clue",
    cue: {
      kind: "sound",
      presentationId: "forest-weaver-hiss",
      label: "Um estalar pesado ecoou do centro do oco enquanto passadas rápidas correram pelo corredor sul.",
      accessibleDescription:
        "Acontecimento na cena: som grave de quelíceras no centro do ninho acompanhado por passadas ágeis no corredor lateral sul.",
    },
    confirmation: {
      prompt: "O que você ouviu vindo do ninho?",
      options: [
        { id: "weaver-split", label: "Um estalar grave no centro e passadas rápidas separadas no corredor sul." },
        { id: "stone-collapse", label: "Pedras desabando sobre a entrada da garganta." },
        { id: "orc-march", label: "Passos pesados de mercenários orcs marchando pela estrada." },
        { id: "bell-echo", label: "Um toque metálico fraco vindo do campanário." },
      ],
      correctOptionId: "weaver-split",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "forest-nest-survey",
    onMissed: {
      text: "Os sons se dispersam entre as raízes, mas os sinais físicos na borda do oco continuam visíveis.",
    },
  },
  {
    id: "gorge-wing-echo",
    version: EXPLORATION_VERSION,
    chapterId: "ch07-desfiladeiro",
    stageId: "gorge-arrival",
    cue: {
      kind: "mixed",
      presentationId: "gorge-wing-echo",
      label: "Um bater largo de asas cortou o vento no alto enquanto cascalho ecoou sob o arco de pedra ao sul.",
      accessibleDescription:
        "Acontecimento na cena: batida grave de asas nas alturas acompanhada pelo eco oco do arco baixo de pedra ao sul.",
    },
    confirmation: {
      prompt: "O que você percebeu na garganta adiante?",
      options: [
        { id: "wing-arch-echo", label: "Asas largas no alto das escarpas e eco oco sob um arco baixo ao sul." },
        { id: "wagon-bell", label: "O sino de uma carroça descendo em disparada pela mata." },
        { id: "mine-collapse", label: "Vigas de madeira desabando nas galerias de cobre." },
        { id: "river-tide", label: "A correnteza do Rio Cinzento subindo sobre os pilares." },
      ],
      correctOptionId: "wing-arch-echo",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "spot"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "gorge-arch-scouting",
    onMissed: {
      text: "O vento dispersa o eco nas rochas. As duas abordagens da passagem continuam disponíveis.",
    },
  },
  {
    id: "tower-bowstring-creak",
    version: EXPLORATION_VERSION,
    chapterId: "ch08-torre-de-racha-pedra",
    stageId: "tower-arrival",
    cue: {
      kind: "sound",
      presentationId: "tower-bowstring-creak",
      label: "O ranger seco de cordas de arco esticadas ecoou da muralha norte acima do pátio.",
      accessibleDescription:
        "Acontecimento na cena: som breve de arcos sendo preparados no alto da muralha norte enquanto guardas marcham junto ao portão.",
    },
    confirmation: {
      prompt: "O que você ouviu vindo da fortaleza?",
      options: [
        { id: "bowstrings-north", label: "Cordas de arco sendo retesadas na muralha norte acima do pátio." },
        { id: "gargoyle-wings", label: "Asas de pedra batendo sobre o desfiladeiro atrás." },
        { id: "water-flood", label: "Água jorrando de comportas abertas sob o portão." },
        { id: "bell-toll", label: "Doze badaladas firmes soando no alto da torre." },
      ],
      correctOptionId: "bowstrings-north",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "spot"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "tower-battlement-watch",
    onMissed: {
      text: "O estalo dos braseiros abafa o som, mas a brecha lateral e o portão principal seguem acessíveis.",
    },
  },
  {
    id: "aqueduct-slime-drip",
    version: EXPLORATION_VERSION,
    chapterId: "ch09-passagem-inundada",
    stageId: "aqueduct-arrival",
    cue: {
      kind: "sound",
      presentationId: "aqueduct-slime-drip",
      label: "Um arrasto viscoso e pesado deslizou pelas lajes além da água corrente dos canais.",
      accessibleDescription:
        "Acontecimento na cena: som úmido e espesso de massa orgânica arrastando-se devagar na câmara de manutenção adiante.",
    },
    confirmation: {
      prompt: "O que você ouviu vindo da câmara de manutenção?",
      options: [
        { id: "ooze-slide", label: "Um arrasto viscoso e lento sobre pedra molhada, distinto da água do canal." },
        { id: "ogre-club", label: "Passos pesados de outro ogro descendo as escadas." },
        { id: "arrow-volley", label: "Flechas batendo contra escudos de madeira." },
        { id: "carriage-wheel", label: "Uma carroça puxada por cavalos dentro do túnel." },
      ],
      correctOptionId: "ooze-slide",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "spot"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "aqueduct-catwalk-check",
    onMissed: {
      text: "O barulho da água abafa o eco; a passarela seca e o piso dos pilares continuam abertos.",
    },
  },
  {
    id: "city-false-cry",
    version: EXPLORATION_VERSION,
    chapterId: "ch10-cidade-sitiada",
    stageId: "city-arrival",
    cue: {
      kind: "sound",
      presentationId: "city-false-cry",
      label: "Um pedido de socorro idêntico repetiu-se duas vezes no mesmo tom frio vindo da praça do campanário.",
      accessibleDescription:
        "Acontecimento na cena: eco repetitivo e gelado imitando uma voz distante sob o brilho azul do campanário.",
    },
    confirmation: {
      prompt: "O que você percebeu nas ruas de Valdória?",
      options: [
        { id: "spectral-repeat", label: "Um eco frio repetindo a mesma frase idêntica vindo do campanário." },
        { id: "mill-gear", label: "Engrenagens de madeira girando no alto do moinho." },
        { id: "ogre-roar", label: "O rugido de um ogro perseguindo o grupo pela escada." },
        { id: "river-barge", label: "Balsas de comerciantes atravessando a praça inundada." },
      ],
      correctOptionId: "spectral-repeat",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "knowledge"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "city-spectral-echo-check",
    onMissed: {
      text: "O eco se perde no crepúsculo; as barricadas e a rota até Maíra seguem acessíveis.",
    },
  },
  {
    id: "bell-bronze-vibration",
    version: EXPLORATION_VERSION,
    chapterId: "ch11-ultimo-sineiro",
    stageId: "bell-arrival",
    cue: {
      kind: "sound",
      presentationId: "bell-bronze-vibration",
      label: "Passos pesados de metal ecoaram cadenciados no salão acima enquanto as cordas do sino rangeram.",
      accessibleDescription:
        "Acontecimento na cena: marcha ritmada de autômatos de bronze no piso principal e leve vibração das cordas da galeria superior.",
    },
    confirmation: {
      prompt: "O que você ouviu vindo do salão do campanário?",
      options: [
        { id: "bronze-steps", label: "Passos pesados de metal cadenciados no salão e cordas rangendo no alto." },
        { id: "water-sluice", label: "Água subindo das comportas dos aquedutos." },
        { id: "orc-cheers", label: "Gritos de orcs comemorando no pátio da torre." },
        { id: "forest-wind", label: "Vento forte sacudindo folhas na Mata Antiga." },
      ],
      correctOptionId: "bronze-steps",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "spot"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "bell-balcony-scouting",
    onMissed: {
      text: "O zumbido do bronze encobre os passos; as duas entradas do salão permanecem disponíveis.",
    },
  },
  {
    id: "abyss-rift-hum",
    version: EXPLORATION_VERSION,
    chapterId: "ch12-coracao-do-abismo",
    stageId: "abyss-arrival",
    cue: {
      kind: "mixed",
      presentationId: "abyss-rift-hum",
      label: "Uma vibração profunda subiu dos alicerces enquanto vultos azuis cruzaram sob o arco antigo.",
      accessibleDescription:
        "Acontecimento na cena: zumbido frio da fenda sob Valdória acompanhado por silhuetas espectrais pairando sobre o limiar.",
    },
    confirmation: {
      prompt: "O que você percebeu ao descer aos alicerces?",
      options: [
        { id: "rift-shades", label: "Uma vibração fria subindo da fenda e vultos espectrais sobre o limiar." },
        { id: "mill-wind", label: "O vento batendo nas pás do moinho abandonado." },
        { id: "spider-webs", label: "Teias secas estalando entre raízes gigantes." },
        { id: "goblin-horns", label: "Trombetas de goblins soando na estrada da caravana." },
      ],
      correctOptionId: "rift-shades",
      assistedModeAllowed: true,
    },
    eligibleSkills: ["listen", "spot"],
    noticeWindowMs: 25_000,
    answerWindowMs: 45_000,
    targetId: "abyss-fissure-scouting",
    onMissed: {
      text: "O eco azul dissolve-se nas lajes; tanto o Terraço norte quanto o Arco Antigo sul seguem acessíveis.",
    },
  },
];

const TARGET_MAP = new Map(EXPLORATION_TARGETS.map((target) => [target.id, target]));
const SIGNAL_MAP = new Map(PERCEPTION_SIGNALS.map((signal) => [signal.id, signal]));

export function getExplorationTarget(targetId: string): ExplorationTargetSpec | undefined {
  return TARGET_MAP.get(targetId);
}

export function getPerceptionSignal(signalId: string): PerceptionSignalSpec | undefined {
  return SIGNAL_MAP.get(signalId);
}

export function getSignalsForLocation(
  chapterId: string,
  stageId: string,
): PerceptionSignalSpec[] {
  return PERCEPTION_SIGNALS.filter(
    (signal) => signal.chapterId === chapterId && signal.stageId === stageId,
  );
}

export function getLegalExplorationEventIds(chapterId: string): string[] {
  const events = new Set<string>();
  for (const target of EXPLORATION_TARGETS) {
    if (target.chapterId !== chapterId) continue;
    for (const action of target.actions) {
      for (const effect of [action.onSuccess, action.onFailure]) {
        if (
          effect.kind === "discovery" ||
          effect.kind === "avoid-optional-encounter" ||
          effect.kind === "proceed-optional-encounter"
        ) {
          events.add(effect.eventId);
        } else if (effect.kind === "hint") {
          events.add(effect.clueId);
        }
      }
    }
  }
  return [...events];
}
