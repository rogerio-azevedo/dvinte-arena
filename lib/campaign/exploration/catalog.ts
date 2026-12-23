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
