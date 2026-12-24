import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position } from "@/lib/rules/types";
import { LIGHT_SOURCE_PRESETS } from "@/lib/rules/vision";
import { CAMPFIRE_CELL, CAMPFIRE_CLEARING_MAP } from "@/lib/tabletop/scene";

const campPartySpawns: Position[] = [
  { x: 6, y: 4 },
  { x: 8, y: 4 },
  { x: 5, y: 5 },
  { x: 9, y: 5 },
  { x: 6, y: 6 },
  { x: 8, y: 6 },
];

const campEnemySpawns: Position[] = [
  { x: 5, y: 0 },
  { x: 9, y: 0 },
  { x: 12, y: 1 },
  { x: 3, y: 1 },
  { x: 14, y: 4 },
  { x: 1, y: 4 },
];

const galleryPartySpawns: Position[] = [
  { x: 3, y: 6 },
  { x: 3, y: 7 },
  { x: 2, y: 5 },
  { x: 2, y: 8 },
  { x: 1, y: 6 },
  { x: 1, y: 7 },
];

const galleryEnemySpawns: Position[] = [
  { x: 11, y: 6 },
  { x: 12, y: 8 },
  { x: 10, y: 3 },
  { x: 10, y: 10 },
  { x: 15, y: 5 },
  { x: 16, y: 8 },
];

const galleryOpaqueWalls: string[] = [
  // Moldura oeste da entrada e corredor estreito até x=7
  "1,4", "2,4", "3,4", "4,4", "4,5", "5,5",
  "1,9", "2,9", "3,9", "4,9", "4,8", "5,8",
  // Paredes oeste das curvas em L norte e sul (obrigam alcançar x=7 antes de bifurcar)
  "6,2", "6,3", "6,4", "6,5",
  "6,8", "6,9", "6,10", "6,11",
  // Paredão central em x=8 separando a entrada das câmaras internas (bloqueio real de luz e LOS)
  "8,4", "8,5", "8,6", "8,7", "8,8", "8,9",
  // Pilares internos da câmara central (x=9..13)
  "10,5", "10,8",
  // Divisória de arcos entre a câmara central e a câmara leste (passagem aberta em y=6..7)
  "14,2", "14,3", "14,4", "14,5",
  "14,8", "14,9", "14,10", "14,11",
  // Paredes norte/sul da segunda câmara rumo à saída leste (x=18..19)
  "15,4", "16,4", "17,4",
  "15,9", "16,9", "17,9",
];

/** Obstáculos baixos da galeria: bloqueiam movimento, não viram paredes opacas. */
const galleryTransparentWalls: string[] = ["11,4", "12,6", "11,9"];

const galleryWalls: string[] = [...galleryOpaqueWalls, ...galleryTransparentWalls];

const bridgePartySpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 4 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 1, y: 6 },
];

const bridgeEnemySpawns: Position[] = [
  { x: 11, y: 5 },
  { x: 11, y: 6 },
  { x: 10, y: 2 },
  { x: 10, y: 9 },
  { x: 14, y: 4 },
  { x: 14, y: 7 },
];

const blockadeOpaqueWalls: string[] = [
  // Pilares de pedra e guaritas da passarela da ponte
  "6,2", "6,9",
  "8,2", "8,3", "8,8", "8,9",
  "13,2", "13,9",
];

/** Carroça parada (10,5–10,6) e caixotes de carga: cobertura baixa, nunca paredes opacas. */
const blockadeTransparentWalls: string[] = ["10,5", "10,6", "10,4", "11,7", "5,8"];
const blockadeWalls: string[] = [...blockadeOpaqueWalls, ...blockadeTransparentWalls];

const archivePartySpawns: Position[] = [
  { x: 1, y: 5 },
  { x: 1, y: 6 },
  { x: 2, y: 4 },
  { x: 2, y: 7 },
  { x: 3, y: 4 },
  { x: 3, y: 7 },
];

const archiveEnemySpawns: Position[] = [
  { x: 13, y: 5 },
  { x: 13, y: 6 },
  { x: 12, y: 2 },
  { x: 12, y: 9 },
  { x: 15, y: 5 },
  { x: 15, y: 6 },
];

const archiveOpaqueWalls: string[] = [
  // Colunas do vestíbulo
  "4,2", "4,9",
  // Parede maciça central separando dois corredores (norte y=1..3, sul y=8..10)
  "6,5", "6,6", "7,5", "7,6", "8,5", "8,6", "9,5", "9,6",
  // Divisória do arquivo do capitão com entrada central (y=5..6) e flancos norte/sul acessíveis
  "11,3", "11,4", "11,7", "11,8",
];

/** Mesas quebradas e caixotes de arquivo: cobertura baixa transparente à visão/luz. */
const archiveTransparentWalls: string[] = ["13,4", "13,7", "15,3", "15,8"];
const archiveWalls: string[] = [...archiveOpaqueWalls, ...archiveTransparentWalls];

const torchPreset = LIGHT_SOURCE_PRESETS.torch;
const brazierPreset = LIGHT_SOURCE_PRESETS.brazier;
const campfirePreset = LIGHT_SOURCE_PRESETS.campfire;

export const BRIDGE_CAMP_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch05-camp",
  title: "Noite antes da travessia",
  objective: "Derrote os orcs batedores que cercaram a clareira antes da Ponte dos Exilados.",
  recommendedLevel: 4,
  map: {
    width: CAMPFIRE_CLEARING_MAP.width,
    height: CAMPFIRE_CLEARING_MAP.height,
    walls: [...CAMPFIRE_CLEARING_MAP.walls],
    transparentWalls: [...(CAMPFIRE_CLEARING_MAP.transparentWalls ?? [])],
    background: "/maps/clareira.jpg",
    scenarioName: "Acampamento antes da Ponte",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "darkness",
    lightSources: [
      {
        id: "ch05-camp-campfire",
        label: campfirePreset.label,
        kind: "campfire",
        anchor: { kind: "cell", position: { ...CAMPFIRE_CELL } },
        brightFeet: campfirePreset.brightFeet,
        dimFeet: campfirePreset.dimFeet,
        active: true,
        colorHex: campfirePreset.colorHex,
      },
    ],
  },
  partySpawns: campPartySpawns,
  enemySpawns: campEnemySpawns,
  rosterStrategy: "orcs-bridge-camp",
  baseSeed: 5300,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Vigília antes da ponte",
    clueItems: ["Orcs batedores patrulhavam a clareira na estrada que leva à Ponte dos Exilados."],
  },
};

export const BRIDGE_GALLERY_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch05-gallery",
  title: "Galeria das correntes",
  objective: "Atravesse a galeria subterrânea sob a ponte e derrote os orcs batedores ocultos no breu.",
  recommendedLevel: 4,
  map: {
    width: 20,
    height: 14,
    walls: galleryWalls,
    transparentWalls: galleryTransparentWalls,
    background: "/maps/masmorra.jpg",
    scenarioName: "Galeria das Correntes — Sob a Ponte",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "darkness",
    lightSources: [
      {
        id: "ch05-gallery-entry-torch",
        label: "Tocha da entrada",
        kind: "torch",
        anchor: { kind: "cell", position: { x: 3, y: 6 } },
        brightFeet: torchPreset.brightFeet,
        dimFeet: torchPreset.dimFeet,
        active: true,
        colorHex: torchPreset.colorHex,
      },
      {
        id: "ch05-gallery-east-sconce",
        label: "Arandela da saída leste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 17, y: 7 } },
        brightFeet: brazierPreset.brightFeet,
        dimFeet: brazierPreset.dimFeet,
        active: true,
        colorHex: brazierPreset.colorHex,
      },
    ],
  },
  partySpawns: galleryPartySpawns,
  enemySpawns: galleryEnemySpawns,
  rosterStrategy: "orcs-bridge-gallery",
  baseSeed: 5302,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Galeria das correntes",
    clueItems: ["A galeria de manutenção desemboca atrás do posto da ponte."],
  },
};

export const BRIDGE_BLOCKADE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch05-blockade",
  title: "Posto da ponte",
  objective: "Rompa o bloqueio orc na passarela da Ponte dos Exilados.",
  recommendedLevel: 4,
  map: {
    width: 18,
    height: 12,
    walls: blockadeWalls,
    transparentWalls: blockadeTransparentWalls,
    background: "/maps/ruinas.jpg",
    scenarioName: "Ponte dos Exilados — Posto de Passagem",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch05-blockade-brazier-west",
        label: "Braseiro do posto oeste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 5, y: 3 } },
        brightFeet: brazierPreset.brightFeet,
        dimFeet: brazierPreset.dimFeet,
        active: true,
        colorHex: brazierPreset.colorHex,
      },
      {
        id: "ch05-blockade-brazier-east",
        label: "Braseiro da cancela leste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 12, y: 8 } },
        brightFeet: brazierPreset.brightFeet,
        dimFeet: brazierPreset.dimFeet,
        active: true,
        colorHex: brazierPreset.colorHex,
      },
    ],
  },
  partySpawns: bridgePartySpawns,
  enemySpawns: bridgeEnemySpawns,
  rosterStrategy: "orcs-bridge-blockade",
  baseSeed: 5301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Posto da ponte",
    clueItems: ["O bloqueio da ponte cedeu e abriu acesso ao posto de inspeção."],
  },
};

export const BRIDGE_CAPTAIN_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch05-captain",
  title: "Arquivo do capitão",
  objective: "Derrote o Capitão Orc e sua guarda para recuperar o manifesto da carga.",
  recommendedLevel: 4,
  map: {
    width: 18,
    height: 12,
    walls: archiveWalls,
    transparentWalls: archiveTransparentWalls,
    background: "/maps/ruinas.jpg",
    scenarioName: "Arquivo do Capitão — Casa de Pedágio",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "darkness",
    lightSources: [
      {
        id: "ch05-captain-vestibule-brazier",
        label: "Braseiro do vestíbulo",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 3, y: 5 } },
        brightFeet: brazierPreset.brightFeet,
        dimFeet: brazierPreset.dimFeet,
        active: true,
        colorHex: brazierPreset.colorHex,
      },
      {
        id: "ch05-captain-archive-brazier",
        label: "Braseiro do arquivo",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 14, y: 6 } },
        brightFeet: brazierPreset.brightFeet,
        dimFeet: brazierPreset.dimFeet,
        active: true,
        colorHex: brazierPreset.colorHex,
      },
    ],
  },
  partySpawns: archivePartySpawns,
  enemySpawns: archiveEnemySpawns,
  rosterStrategy: "orcs-bridge-captain",
  baseSeed: 5303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Arquivo do capitão",
    clueItems: ["Manifesto da ponte: o comboio seguiu para a Mata Antiga de Valdória."],
  },
};

export const CHAPTER05_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "bridge-camp",
  requiredEncounterIds: [BRIDGE_CAPTAIN_ENCOUNTER.id],
  stages: [
    {
      id: "bridge-camp",
      kind: "camp",
      title: "Acampamento: a noite antes da travessia",
      posterUrl: "/campaign/valedoria/scenes/ch05-poster.webp",
      prose: [
        "Antes de alcançar o Rio Cinzento, a noite fecha a estrada entre os pinheiros. Vocês erguem um pequeno acampamento numa clareira com fogueira, sacos de dormir e troncos derrubados — o último descanso antes da Ponte dos Exilados.",
        "Cada aventureiro decide sua posição e postura: sentar junto ao fogo, deitar nos sacos de dormir, levantar ou assumir a vigília voltado à mata escura. Quem dorme tem a visão limitada pelo sono; quem vigia pode captar ruídos reais na orla e alertar o grupo a tempo.",
      ],
      encounter: BRIDGE_CAMP_ENCOUNTER,
      nextStageId: "bridge-arrival",
      lootStage: 4,
      victoryEvent: "bridge-camp-cleared",
      avoidEvent: "bridge-camp-evaded",
      alertedEvent: "bridge-camp-alerted",
      ambushedEvent: "bridge-camp-ambushed",
      victoryText:
        "Os batedores orcs recuam ou tombam sob a luz da fogueira. Com o perímetro seguro, o grupo reúne o equipamento e parte rumo à Ponte dos Exilados.",
      defeatText:
        "Os invasores dominaram a clareira no escuro. Reorganizem a resposta e retomem o combate a partir do checkpoint do acampamento.",
    },
    {
      id: "bridge-arrival",
      kind: "scene",
      title: "Chegada ao anoitecer",
      posterUrl: "/campaign/valedoria/scenes/ch05-poster.webp",
      prose: [
        "A marca dos coveiros conduz à antiga ponte de pedra sobre o Rio Cinzento. O dia já cedeu lugar à penumbra; dois braseiros queimam junto aos arcos enquanto a neblina do rio encobre a outra margem.",
        "Junto ao cais baixo, a barqueira Brena observa viajantes adultos barrados no posto. “A ponte servia para atravessar. Agora serve para selecionar quem pode fugir. Vi um carro coberto de lona passar ao cair da noite, pesado demais para mercadoria comum.”",
        "Mercenários orcs cobram a passagem lá em cima e revistam cada carroça. Abaixo dos arcos, porém, existe a velha galeria de manutenção das correntes — mergulhada em breu fechado.",
      ],
      nextStageId: "bridge-approach",
    },
    {
      id: "bridge-approach",
      kind: "choice",
      title: "A passagem sem luz",
      posterUrl: "/campaign/valedoria/scenes/ch05-brena-ponte-poster.webp",
      videoUrl: "/campaign/valedoria/ch05-brena-ponte.mp4",
      prose: [
        "Brena aponta para a grade enferrujada sob o arco oeste. “Lá embaixo não entra lua nem braseiro; só sobrou uma tocha velha na boca do túnel e uma arandela junto à saída. A chama denuncia o grupo, mas andar sem luz em galeria fechada é arriscado.”",
        "As duas rotas levam ao posto interno onde o capitão guarda o manifesto da carga. Nenhuma exige magia ou composição específica: se ninguém carregar fonte de luz, Brena empresta uma tocha reserva ao escolher a galeria.",
      ],
      options: [
        {
          id: "route-gallery",
          label: "Entrar na Galeria das Correntes (rota subterrânea)",
          description:
            "Contornar o bloqueio pelo túnel em escuridão real sob a ponte. Brena empresta uma tocha se o grupo não tiver fonte de luz.",
          imageUrl: "/campaign/valedoria/scenes/ch05-branch-gallery.webp",
          routeBadge: "Subterrâneo · Escuridão total",
          nextStageId: "bridge-gallery",
          event: "bridge-route-gallery",
          lendLightIfNone: { itemId: "torch", event: "bridge-brena-torch-lent" },
        },
        {
          id: "route-blockade",
          label: "Abordar o Posto da Ponte (rota direta)",
          description:
            "Avançar pela passarela vigiada sob penumbra e neblina do rio contra o bloqueio orc.",
          imageUrl: "/campaign/valedoria/scenes/ch05-branch-blockade.webp",
          routeBadge: "Passarela · Penumbra e neblina",
          nextStageId: "bridge-blockade",
          event: "bridge-route-blockade",
        },
      ],
    },
    {
      id: "bridge-gallery",
      kind: "encounter",
      title: "Galeria das correntes",
      videoUrl: "/campaign/valedoria/ch05-brena-torch.mp4",
      videoRequiresEvent: "bridge-brena-torch-lent",
      videoPosterUrl: "/campaign/valedoria/scenes/ch05-brena-torch-poster.webp",
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-gallery.webp",
      prose: [
        "O ar úmido do rio enche a galeria estreita. Uma tocha fixa ilumina apenas a boca do corredor; além da bifurcação, paredes de alvenaria e curvas fechadas escondem o que vigia as câmaras internas.",
        "Acenda sua fonte de luz ou use magias de iluminação se precisar enxergar no breu. Caso decidam recuar da galeria, ainda será possível voltar à superfície e enfrentar o posto da ponte.",
      ],
      encounter: BRIDGE_GALLERY_ENCOUNTER,
      nextStageId: "bridge-parley",
      lootStage: 4,
      victoryEvent: "bridge-gallery-cleared",
      optional: {
        skipToStageId: "bridge-blockade",
        event: "bridge-gallery-retreated",
      },
      victoryText:
        "Os batedores da galeria caíram. Vocês emergem atrás da barricada externa da ponte, perto do muro onde Brena aguarda.",
      defeatText:
        "A escuridão da galeria fechou o avanço. Retomem do checkpoint da entrada ou recuem para tentar o posto da ponte.",
    },
    {
      id: "bridge-blockade",
      kind: "encounter",
      title: "Posto da ponte",
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-blockade.webp",
      prose: [
        "Dois braseiros recortam a neblina na passarela de pedra. Os guardas orcs seguram posição atrás dos pilares e de uma carroça de carga atravessada na via.",
        "A penumbra limita o alcance visual sobre o tabuleiro — avancem com cautela para revelar quem vigia atrás dos arcos.",
      ],
      encounter: BRIDGE_BLOCKADE_ENCOUNTER,
      nextStageId: "bridge-parley",
      lootStage: 4,
      victoryEvent: "bridge-blockade-cleared",
      victoryText:
        "O bloqueio externo cede. O acesso ao pátio de inspeção e à casa do arquivo está livre.",
      defeatText:
        "O posto continua fechado. Retomem o combate do lado seguro da ponte.",
    },
    {
      id: "bridge-parley",
      kind: "choice",
      title: "Brena e os refugiados",
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-refugees.webp",
      prose: [
        "No abrigo junto ao parapeito, Brena reúne viajantes adultos com trouxas presas às costas. “Se abrirem espaço junto ao muro, posso levar estes viajantes ao caminho seguro antes que os reforços fechem a outra margem. Não precisam lutar por eles de novo.”",
        "A escolha é narrativa e não concede XP nem saque adicionais. Qualquer decisão mantém o acesso ao arquivo do capitão e ao manifesto da carga.",
      ],
      options: [
        {
          id: "escort-refugees",
          label: "Abrir espaço para Brena guiar os refugiados",
          description:
            "Ajudar os viajantes a alcançar a passagem segura sem combate ou recompensa fictícia.",
          imageUrl: "/campaign/valedoria/scenes/ch05-branch-refugees.webp",
          routeBadge: "Escolha narrativa · Refugiados",
          nextStageId: "bridge-refugees",
          event: "bridge-refugees-helped",
        },
        {
          id: "prioritize-trail",
          label: "Pedir a direção do posto e seguir direto ao arquivo",
          description:
            "Avançar imediatamente atrás do manifesto, preservando a pista principal.",
          imageUrl: "/campaign/valedoria/scenes/ch05-branch-archive.webp",
          routeBadge: "Rota direta · Casa de Pedágio",
          nextStageId: "bridge-captain",
          event: "bridge-trail-prioritized",
        },
      ],
    },
    {
      id: "bridge-refugees",
      kind: "scene",
      title: "A travessia silenciosa",
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-refugees.webp",
      prose: [
        "Vocês mantêm a vigília junto ao muro enquanto Brena sinaliza com uma lanterna coberta e conduz os viajantes pelo acesso lateral longe dos braseiros.",
        "“Vão lembrar de vocês”, diz a barqueira antes de se afastar. “O carro seguiu a estrada da mata, para onde o curandeiro conhecia as trilhas — o manifesto está no arquivo do capitão logo adiante.”",
      ],
      nextStageId: "bridge-captain",
    },
    {
      id: "bridge-captain",
      kind: "encounter",
      title: "Arquivo do capitão",
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-archive.webp",
      prose: [
        "A casa de pedágio ao fim da ponte está mergulhada em sombra parcial, cortada apenas por dois braseiros distantes. Paredes de pedra dividem dois corredores laterais até a sala do arquivo.",
        "Empunhando um machado pesado de guerra, o Capitão Orc mantém a guarda sobre o manifesto da carga. Derrotá-lo revelará o destino do comboio.",
      ],
      encounter: BRIDGE_CAPTAIN_ENCOUNTER,
      nextStageId: "bridge-ending",
      lootStage: 4,
      victoryEvent: "bridge-forest-route-found",
      victoryText:
        "“Eu cobrava pela passagem, não pelo segredo da carga”, grunhe o capitão ao ceder. “O manifesto está no posto. A mata é o próximo destino.”",
      defeatText:
        "O capitão mantém a ponte sob seu comando. Reorganizem o grupo e retomem do checkpoint do vestíbulo.",
    },
    {
      id: "bridge-ending",
      kind: "ending",
      title: "O manifesto da ponte",
      posterUrl: "/campaign/valedoria/scenes/ch05-branch-archive.webp",
      prose: [
        "Sobre a mesa do arquivo, o manifesto selado registra a passagem de uma carga pesada escoltada ao anoitecer: o comboio atravessou o Rio Cinzento e seguiu para a Mata Antiga de Valdória, na direção das trilhas dos curandeiros.",
        "Com a travessia conquistada e o itinerário em mãos, a busca pela pedra de ressonância segue além do rio. O Capítulo 6 (Floresta esquecida) permanecerá bloqueado até ficar jogável.",
      ],
    },
  ],
};
