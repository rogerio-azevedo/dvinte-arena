import type { CampaignChapter, CampaignDefinition } from "./types";
import { CHAPTER02_JOURNEY, CHAPTER02_MEDIA } from "./ch02";
import { CHAPTER03_JOURNEY } from "./ch03";
import { CHAPTER04_JOURNEY } from "./ch04";
import { CHAPTER05_JOURNEY } from "./ch05";
import { CHAPTER06_JOURNEY } from "./ch06";
import { CHAPTER07_JOURNEY } from "./ch07";
import { CHAPTER08_JOURNEY } from "./ch08";
import { CHAPTER09_JOURNEY } from "./ch09";
import { CHAPTER10_JOURNEY } from "./ch10";
import { CHAPTER11_JOURNEY } from "./ch11";
import { CHAPTER12_JOURNEY } from "./ch12";

/**
 * Contrato público de mídia da campanha "O Último Sino de Valdória".
 * Os arquivos provisórios são servidos em public/campaign/valedoria/ e serão
 * substituídos pelas mídias finais sem necessidade de alterar o código.
 */
export const VALDORIA_MEDIA = {
  cover: "/campaign/valedoria/cover.webp",
  worldMap: "/campaign/valedoria/scenes/world-map.webp",
  prologueVideo: "/campaign/valedoria/prologue.mp4",
  chapter01Poster: "/campaign/valedoria/ch01-poster.webp",
  chapter01IntroVideo: "/campaign/valedoria/ch01-intro.mp4",
  chapter03Poster: "/campaign/valedoria/scenes/ch03-poster.webp",
  chapter04Poster: "/campaign/valedoria/scenes/ch04-poster.webp",
  chapter05Poster: "/campaign/valedoria/scenes/ch05-poster.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch06-poster.webp` ser publicado. */
  chapter06Poster: "/campaign/valedoria/ground/forest-moss-trail.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch07-poster.webp` ser publicado. */
  chapter07Poster: "/campaign/valedoria/ground/gorge-slate-pass.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch08-poster.webp` ser publicado. */
  chapter08Poster: "/campaign/valedoria/ground/fortress-cobble-keep.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch09-poster.webp` ser publicado. */
  chapter09Poster: "/campaign/valedoria/ground/aqueduct-wet-stone.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch10-poster.webp` ser publicado. */
  chapter10Poster: "/campaign/valedoria/ground/valdoria-siege-square.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch11-poster.webp` ser publicado. */
  chapter11Poster: "/campaign/valedoria/ground/copper-stone.webp",
  /** Fallback local até o asset final `/campaign/valedoria/scenes/ch12-poster.webp` ser publicado. */
  chapter12Poster: "/campaign/valedoria/ground/crypt-slate.webp",
} as const;

export const VALDORIA_CHAPTERS: CampaignChapter[] = [
  {
    id: "ch01-caravana-perdida",
    number: 1,
    slug: "a-caravana-perdida",
    title: "A caravana perdida",
    location: "Estrada da Clareira",
    mapCoords: { x: 18, y: 74 },
    recommendedLevel: 1,
    summary:
      "Uma caravana vinda dos arredores de Valdória desapareceu na estrada da clareira. Rastreie a carroça, sobreviva à emboscada dos lobos e resgate quem restou.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter01Poster,
    introScene: {
      videoUrl: VALDORIA_MEDIA.chapter01IntroVideo,
      posterUrl: VALDORIA_MEDIA.chapter01Poster,
      title: "Capítulo 1 — A caravana perdida",
      subtitle: "Estrada da Clareira · Desafio adaptável",
      prose: [
        "A estrada que serpenteia pela clareira ao norte de Valdória está estranhamente silenciosa. Restos de caixotes quebrados e marcas fundas de rodas levam até uma carroça tombada no meio da lama.",
        "De trás dos destroços, um grito rouco pede socorro — alguém ainda respira preso sob a lona rasgada. Antes que o grupo alcance a carroça, rosnados cortam a neblina entre as árvores.",
        "Lobos de olhos acesos cercam a estrada, inquietos e ferozes desde a noite do 13º toque. Para salvar o sobrevivente, será preciso romper o cerco e derrotar a matilha.",
      ],
    },
    encounter: {
      id: "valdoria-ch01-wolves",
      title: "Capítulo 1: A caravana perdida",
      objective: "Derrote todos os lobos na Estrada da Clareira para resgatar o sobrevivente.",
      recommendedLevel: 1,
      map: {
        width: 16,
        height: 12,
        walls: ["7,4", "8,4", "7,5", "5,8", "10,8", "9,2"],
        background: "/maps/clareira.jpg",
        scenarioName: "Estrada da Clareira — Caravana Perdida",
      },
      partySpawns: [
        { x: 5, y: 5 },
        { x: 5, y: 7 },
        { x: 4, y: 4 },
        { x: 3, y: 6 },
        { x: 3, y: 4 },
        { x: 4, y: 7 },
      ],
      enemySpawns: [
        { x: 10, y: 5 },
        { x: 10, y: 7 },
        { x: 11, y: 4 },
        { x: 11, y: 6 },
        { x: 12, y: 5 },
        { x: 12, y: 7 },
      ],
      rosterStrategy: "wolves-caravan-ch01",
      baseSeed: 1301,
      pilotRewards: {
        storyXpEach: 300,
        milestoneTitle: "Resgate na Estrada da Clareira",
        clueItems: ["Pista da Caravana: Pedra levada ao Moinho Abandonado"],
      },
    },
    victoryResolution: {
      headline: "Sobrevivente resgatado na Estrada da Clareira",
      survivorName: "Alden",
      survivorRole: "Carroceiro sobrevivente de Valdória",
      survivorQuote:
        "“Os lobos vieram logo depois dos vultos... Eles arrancaram a pedra gravada do baú da caravana e fugiram pela trilha do moinho abandonado!”",
      prose: [
        "Com o último lobo abatido na beira da clareira, o silêncio retorna à estrada. Vocês erguem a madeira quebrada da carroça e retiram Alden, ferido mas vivo.",
        "Trêmulo, o carroceiro conta que a caravana transportava uma pedra gravada recolhida junto às fundações antigas de Valdória. Pouco antes da matilha atacar, invasores encapuzados saquearam o baú e seguiram para o moinho abandonado na colina.",
        "O caminho até o próximo mistério do 13º toque está traçado — o rastro leva diretamente ao Moinho Abandonado.",
      ],
      nextHook: "Seguir o rastro da pedra roubada até o Moinho Abandonado.",
      nextChapterId: "ch02-moinho-abandonado",
    },
    defeatResolution: {
      headline: "A matilha tomou a Estrada da Clareira",
      prose: [
        "Os lobos cercam os destroços da caravana e forçam o grupo a recuar antes de alcançar o sobrevivente.",
        "Reorganize sua tática e recomece a partir do checkpoint do Capítulo 1. Nenhuma recompensa é perdida nem duplicada ao tentar novamente.",
      ],
    },
  },
  {
    id: "ch02-moinho-abandonado",
    number: 2,
    slug: "moinho-abandonado",
    title: "Moinho abandonado",
    location: "Colina do Moinho Velho",
    mapCoords: { x: 20, y: 36 },
    recommendedLevel: 2,
    summary:
      "Investigue o moinho abandonado indicado pelo sobrevivente e descubra quem roubou a pedra da caravana.",
    status: "playable",
    posterUrl: CHAPTER02_MEDIA.posterUrl,
    journey: CHAPTER02_JOURNEY,
  },
  {
    id: "ch03-minas-de-cobre",
    number: 3,
    slug: "minas-de-cobre",
    title: "Minas de cobre",
    location: "Galerias de Cobre de Valdória",
    mapCoords: { x: 33, y: 24 },
    recommendedLevel: 2,
    summary: "Desça às antigas minas de cobre onde ecos metálicos ressoam desde a rachadura do sino.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter03Poster,
    journey: CHAPTER03_JOURNEY,
  },
  {
    id: "ch04-cripta-sem-descanso",
    number: 4,
    slug: "cripta-sem-descanso",
    title: "Cripta sem descanso",
    location: "Catacumbas do Vale",
    mapCoords: { x: 48, y: 21 },
    recommendedLevel: 3,
    summary: "Enfrente os mortos despertados pelo 13º toque nas criptas sob o antigo cemitério e descubra o selo do rio.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter04Poster,
    journey: CHAPTER04_JOURNEY,
  },
  {
    id: "ch05-ponte-dos-exilados",
    number: 5,
    slug: "ponte-dos-exilados",
    title: "Ponte dos exilados",
    location: "Travessia do Rio Cinzento",
    mapCoords: { x: 45, y: 75 },
    recommendedLevel: 4,
    summary:
      "Atravesse a ponte vigiada ao cair da noite — pela passarela em penumbra ou pela galeria subterrânea no breu — e recupere o manifesto do capitão.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter05Poster,
    journey: CHAPTER05_JOURNEY,
  },
  {
    id: "ch06-floresta-esquecida",
    number: 6,
    slug: "floresta-esquecida",
    title: "Floresta esquecida",
    location: "Mata Antiga de Valdória",
    mapCoords: { x: 70, y: 72 },
    recommendedLevel: 4,
    summary:
      "Cruze as trilhas tomadas por raízes e teias sob a copa antiga, decida se resgata o curandeiro Nilo e enfrente a Tecelã das Raízes na saída para a garganta.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter06Poster,
    journey: CHAPTER06_JOURNEY,
  },
  {
    id: "ch07-desfiladeiro",
    number: 7,
    slug: "desfiladeiro",
    title: "Desfiladeiro",
    location: "Garganta de Pedra",
    mapCoords: { x: 88, y: 55 },
    recommendedLevel: 5,
    summary:
      "Atravesse as escarpas sob o voo dos morcegos atrozes, decida se copia as doze runas com Eron e vença a Sentinela da Garganta para descobrir o propósito da contrachave.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter07Poster,
    journey: CHAPTER07_JOURNEY,
  },
  {
    id: "ch08-torre-de-racha-pedra",
    number: 8,
    slug: "torre-de-racha-pedra",
    title: "Torre de Racha-Pedra",
    location: "Fortaleza da Serra",
    mapCoords: { x: 83, y: 21 },
    recommendedLevel: 6,
    summary:
      "Conquiste o pátio guardado por guerreiros e arqueiros orcs, decida sobre o manifesto do intendente Silva e derrote o ogro Racha-Pedra para recuperar a contrachave intacta.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter08Poster,
    journey: CHAPTER08_JOURNEY,
  },
  {
    id: "ch09-passagem-inundada",
    number: 9,
    slug: "passagem-inundada",
    title: "Passagem inundada",
    location: "Aquedutos Submersos",
    mapCoords: { x: 47, y: 57 },
    recommendedLevel: 6,
    summary:
      "Transporte a contrachave intacta pelos aquedutos antigos sob a serra, marque a rota seca com Tavio e vença a Gelatina Ocre e o Cubo Gelatinoso Enorme para voltar a Valdória.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter09Poster,
    journey: CHAPTER09_JOURNEY,
  },
  {
    id: "ch10-cidade-sitiada",
    number: 10,
    slug: "cidade-sitiada",
    title: "Cidade sitiada",
    location: "Praças de Valdória",
    mapCoords: { x: 60, y: 42 },
    recommendedLevel: 7,
    summary:
      "Rompa o cerco dos mortos nas praças de Valdória, ajude Capitã Maíra a orientar os refugiados, vença o Espectro do Campanário e ouça o depoimento de Luan sobre Mestre Odran.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter10Poster,
    journey: CHAPTER10_JOURNEY,
  },
  {
    id: "ch11-ultimo-sineiro",
    number: 11,
    slug: "ultimo-sineiro",
    title: "Último sineiro",
    location: "Campanário de Bronze",
    mapCoords: { x: 68, y: 24 },
    recommendedLevel: 8,
    summary:
      "Suba os degraus do Campanário de Bronze, desative os Guardiões de Bronze, confronte Mestre Odran sob o sino rachado e abra o caminho aos alicerces de Valdória.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter11Poster,
    journey: CHAPTER11_JOURNEY,
  },
  {
    id: "ch12-coracao-do-abismo",
    number: 12,
    slug: "coracao-do-abismo",
    title: "Coração do abismo",
    location: "Fenda Sob Valdória",
    mapCoords: { x: 86, y: 44 },
    recommendedLevel: 9,
    summary:
      "Desça aos alicerces sob o campanário, vença as sombras da fenda e o Guardião do Abismo, alinhe as doze marcas com Luan e decida como Valdória lembrará esta noite.",
    status: "playable",
    posterUrl: VALDORIA_MEDIA.chapter12Poster,
    journey: CHAPTER12_JOURNEY,
  },
];

export const CAMPAIGN_VALDORIA: CampaignDefinition = {
  id: "valdoria",
  title: "O Último Sino de Valdória",
  subtitle: "Campanha Original · Modo História",
  tagline: "Trezentos anos de paz encerrados por um 13º toque.",
  coverUrl: VALDORIA_MEDIA.cover,
  worldMapUrl: VALDORIA_MEDIA.worldMap,
  loreSummary: [
    "Durante trezentos anos, Valdória foi protegida pelo grande sino de bronze no alto do campanário. Seus doze toques mantinham a escuridão além das fronteiras do vale.",
    "Em uma noite sem lua, ouviu-se um 13º toque. O bronze secular rachou com um estampido que ecoou pelas montanhas — e, desde então, monstros avançam pelas estradas e os mortos deixam seus túmulos.",
  ],
  prologue: {
    videoUrl: VALDORIA_MEDIA.prologueVideo,
    posterUrl: VALDORIA_MEDIA.cover,
    title: "Prólogo — O 13º Toque",
    subtitle: "O Último Sino de Valdória",
    prose: [
      "Por trezentos anos, nenhum exército nem criatura das sombras ousou cruzar os limites de Valdória. No alto da cidade, o grande sino de bronze marcava doze badaladas firmes que selavam o vale em vigília antiga.",
      "Na noite em que a névoa cobriu as torres, porém, o sino soou uma décima terceira vez. Nenhuma mão humana puxou a corda. Com o 13º toque, uma fenda abriu o bronze de alto a baixo e silenciou a proteção secular.",
      "Antes do amanhecer, lobos enfurecidos tomaram os caminhos, caravanas deixaram de chegar e sepulturas antigas começaram a se abrir. Agora cabe a um grupo de aventureiros seguir o primeiro rastro fora dos portões: a caravana perdida na estrada da clareira.",
    ],
  },
  chapters: VALDORIA_CHAPTERS,
};

export const FIRST_CHAPTER_ID = VALDORIA_CHAPTERS[0]!.id;

export function getCampaignChapter(chapterId: string): CampaignChapter | undefined {
  return CAMPAIGN_VALDORIA.chapters.find((chapter) => chapter.id === chapterId);
}

export function getNextChapter(chapterId: string): CampaignChapter | undefined {
  const index = CAMPAIGN_VALDORIA.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (index < 0) return undefined;
  return CAMPAIGN_VALDORIA.chapters[index + 1];
}

export function isChapterPlayable(chapter: CampaignChapter | undefined): boolean {
  return Boolean(chapter && chapter.status === "playable" && (chapter.encounter || chapter.journey));
}

/** Disponibilidade de código não é o mesmo que desbloqueio do progresso. */
export function canAccessChapter(chapter: CampaignChapter | undefined, completedChapterIds: readonly string[]): boolean {
  if (!isChapterPlayable(chapter) || !chapter) return false;
  return chapter.number === 1 || VALDORIA_CHAPTERS.filter((item) => item.number < chapter.number).every((item) => completedChapterIds.includes(item.id));
}
