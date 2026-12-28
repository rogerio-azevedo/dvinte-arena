import { getCatalogItem } from "@/lib/data/srd";
import { summarizeBuild } from "@/lib/game/build-character";
import { createRng, rollDie } from "@/lib/rules/dice";
import { chebyshevSquares, findPath, inBounds } from "@/lib/rules/grid";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import { occupiedTerrainKeys } from "@/lib/rules/terrain";
import type { ArenaMap, CharacterBuild, CombatState, Position } from "@/lib/rules/types";
import type { EphemeralCueBroadcast } from "@/lib/tabletop/scene";
import type { BoardExplorationMarker } from "@/lib/minis/board-scene";
import {
  hasBlockingPostCombatSecondaryEncounter,
  isCh05StrongboxMimicTrigger,
  parsePostCombatSecondaryEncounter,
  projectPostCombatSecondaryForViewer,
  triggerStrongboxMimicEncounter,
  type PostCombatSecondaryEncounterState,
} from "./post-combat-mimic";
import { getCampaignChapter, FIRST_CHAPTER_ID } from "./valdoria";
import { syncCampaignCombatVision } from "./vision";
import type { CampaignSaveV1 } from "./types";

export type PostCombatInteractableKind = "chest" | "clue" | "secret" | "mechanism";
export type PostCombatSense = "listen" | "spot";
export type PostCombatCueSense = PostCombatSense | "mixed";
export type PostCombatCueFxKind = "sound_ripple" | "silhouette_pass" | "ground_rustle";

export interface PostCombatUnlockCheck {
  skillId: "open-lock" | "disable-device" | "search" | "knowledge" | "spellcraft";
  dc: number;
  label: string;
}

export interface PostCombatReward {
  goldPieces?: number;
  itemIds?: string[];
  journalTitle?: string;
  journalText?: string;
}

export interface PostCombatInteractableSpec {
  id: string;
  label: string;
  description: string;
  kind: PostCombatInteractableKind;
  appearance?: "chest";
  position: Position;
  visibility: "visible" | "hidden";
  searchDc?: number;
  unlockCheck?: PostCombatUnlockCheck;
  reward: PostCombatReward;
}

export function postCombatInteractableAppearance(
  item: PostCombatInteractableSpec,
): PostCombatInteractableKind {
  return item.appearance ?? item.kind;
}

export function postCombatInteractableLabel(item: PostCombatInteractableSpec): string {
  return postCombatInteractableAppearance(item) === "chest" ? "Baú de recompensa" : item.label;
}

export interface PostCombatCueSpec {
  id: string;
  sense: PostCombatCueSense;
  position: Position;
  triggerRadiusSquares: number;
  soundId: string;
  fxKind: PostCombatCueFxKind;
  accessibleLabel: string;
  prompt: string;
  options: Array<{ id: string; label: string }>;
  correctOptionId: string;
  dc: number;
  revealsInteractableId?: string;
  successText: string;
  failureText: string;
}

export interface PostCombatExplorationSpec {
  intro: string;
  interactables: PostCombatInteractableSpec[];
  cues: PostCombatCueSpec[];
}

export interface PostCombatActiveCue {
  cueId: string;
  occurrenceId: string;
  triggeredAtMs: number;
  expiresAtMs: number;
  soundId: string;
  fxKind: PostCombatCueFxKind;
  position: Position;
}

export interface PostCombatEntry {
  id: string;
  at: string;
  heroId: string;
  heroName: string;
  kind: "cue" | "search" | "interact" | "info";
  text: string;
  roll?: {
    skillName: string;
    d20: number;
    bonus: number;
    total: number;
    dc: number;
    success: boolean;
  };
}

export interface PostCombatState {
  encounterId: string;
  active: boolean;
  revealedInteractableIds: string[];
  lootedInteractableIds: string[];
  triggeredCueIds: string[];
  resolvedCueIds: string[];
  activeCue?: PostCombatActiveCue | null;
  searchedKeys: string[];
  entries: PostCombatEntry[];
  seedCounter: number;
  /** Ocorrência secundária opcional (ex.: Cofre do Pedágio no Cap. 5). Ausente antes da revelação. */
  secondaryEncounter?: PostCombatSecondaryEncounterState | null;
}

const CUE_WINDOW_MS = 45_000;

const SKILL_NAMES: Record<string, string> = {
  listen: "Ouvir",
  spot: "Observar",
  search: "Procurar",
  "open-lock": "Abrir Fechaduras",
  "disable-device": "Operar Mecanismo",
  knowledge: "Conhecimento",
  spellcraft: "Identificar Magia",
};

export const POST_COMBAT_CATALOG: Record<string, PostCombatExplorationSpec> = {
  "valdoria-ch01-wolves": {
    intro:
      "A matilha caiu na Estrada da Clareira. Movam-se entre os destroços da carroça para procurar suprimentos e pistas dos invasores.",
    interactables: [
      {
        id: "ch01-wagon-chest",
        label: "Baú tombado da carroça",
        description: "Um cofre de madeira rachada caído junto à carroça de Alden.",
        kind: "chest",
        position: { x: 8, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 18,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Suprimentos salvos da caravana",
          journalText:
            "Entre tecidos rasgados no baú da carroça, vocês recuperam 18 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch01-boot-tracks",
        label: "Rastro oculto na lama",
        description: "Pegadas de botas ferradas e um retalho de capa preso a um galho quebrado.",
        kind: "clue",
        position: { x: 11, y: 3 },
        visibility: "hidden",
        searchDc: 11,
        reward: {
          goldPieces: 6,
          journalTitle: "Retalho do moinho",
          journalText:
            "O retalho está manchado de farinha antiga e óleo de engrenagem — prova de que os invasores vieram do Moinho Abandonado. Junto à moita havia 6 po perdidos na fuga.",
        },
      },
    ],
    cues: [
      {
        id: "ch01-bush-rustle",
        sense: "mixed",
        position: { x: 11, y: 3 },
        triggerRadiusSquares: 4,
        soundId: "bush-rustle",
        fxKind: "ground_rustle",
        accessibleLabel: "Algo farfalhou nos arbustos ao norte e um tecido brilhou preso aos galhos.",
        prompt: "O que você percebeu perto dos arbustos?",
        options: [
          { id: "cloth-rustle", label: "Um farfalhar seco nos arbustos e um retalho preso no galho." },
          { id: "distant-bell", label: "O som distante de um sino de bronze ecoando no vale." },
          { id: "wagon-wheel", label: "Uma roda da carroça deslizando sozinha na lama." },
          { id: "rain-drop", label: "Gotejamento forte caindo das copas das árvores." },
        ],
        correctOptionId: "cloth-rustle",
        dc: 10,
        revealsInteractableId: "ch01-boot-tracks",
        successText: "Você identifica pegadas de botas e um retalho preso nos arbustos ao norte!",
        failureText: "O vento balança as folhas e encobre o sinal antes que você distinga a origem.",
      },
    ],
  },

  "valdoria-ch02-ambush": {
    intro:
      "A trilha do moinho está livre. Investiguem os arbustos onde os goblins se escondiam.",
    interactables: [
      {
        id: "ch02-goblin-satchel",
        label: "Alforje escondido dos goblins",
        description: "Uma bolsa de couro mal amarrada atrás das pedras da emboscada.",
        kind: "chest",
        position: { x: 10, y: 4 },
        visibility: "visible",
        reward: {
          goldPieces: 15,
          journalTitle: "Saque dos batedores",
          journalText: "Dentro do alforje goblin vocês encontram 15 po e desenhos toscos da estrada do moinho.",
        },
      },
      {
        id: "ch02-hidden-cache",
        label: "Esconderijo sob a raiz",
        description: "Um pequeno buraco coberto por folhas secas com moedas tilintando.",
        kind: "secret",
        position: { x: 12, y: 8 },
        visibility: "hidden",
        searchDc: 12,
        reward: {
          goldPieces: 22,
          itemIds: ["alchemists-fire"],
          journalTitle: "Reserva incendiária",
          journalText: "Escondidos sob a raiz havia 22 po e um frasco de Fogo Alquímico.",
        },
      },
    ],
    cues: [
      {
        id: "ch02-coins-jingle",
        sense: "listen",
        position: { x: 12, y: 8 },
        triggerRadiusSquares: 4,
        soundId: "coins-jingle",
        fxKind: "sound_ripple",
        accessibleLabel: "Um tilintar metálico suave veio do chão perto das pedras ao sul.",
        prompt: "O que você ouviu vindo da lateral sul?",
        options: [
          { id: "coins", label: "Um tilintar baixo de moedas e vidro rolando sob folhas." },
          { id: "owl", label: "O pio curto de uma coruja no alto da colina." },
          { id: "mill-sail", label: "O ranger lento das pás do moinho ao longe." },
          { id: "horse", label: "Cascos de cavalo batendo na estrada de terra." },
        ],
        correctOptionId: "coins",
        dc: 11,
        revealsInteractableId: "ch02-hidden-cache",
        successText: "O tilintar entrega um esconderijo raso coberto por folhas secas!",
        failureText: "O ruído cessa antes de você localizar exatamente de onde veio.",
      },
    ],
  },

  "valdoria-ch02-tome": {
    intro: "O galpão junto à vala está seguro. Vasculhem os caixotes antes de voltar com Tomé.",
    interactables: [
      {
        id: "ch02-shed-chest",
        label: "Caixote trancado dos guardas",
        description: "Um baú pequeno com cadeado simples junto à parede do galpão.",
        kind: "chest",
        position: { x: 11, y: 5 },
        visibility: "visible",
        unlockCheck: { skillId: "open-lock", dc: 12, label: "Destrancar cadeado" },
        reward: {
          goldPieces: 25,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Caixa dos captores",
          journalText: "O cadeado cede e revela 25 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch02-loose-plank",
        label: "Tábua solta no assoalho",
        description: "Uma prancha oca rangendo sob a poeira do canto norte.",
        kind: "secret",
        position: { x: 7, y: 2 },
        visibility: "hidden",
        searchDc: 11,
        reward: {
          goldPieces: 16,
          journalTitle: "Economias escondidas",
          journalText: "Sob a tábua solta havia um saquinho com 16 po e uma chave marcada com o símbolo do moinho.",
        },
      },
    ],
    cues: [
      {
        id: "ch02-wood-creak",
        sense: "listen",
        position: { x: 7, y: 2 },
        triggerRadiusSquares: 4,
        soundId: "door-wood-creak",
        fxKind: "sound_ripple",
        accessibleLabel: "Uma tábua oca rangeu no piso próximo ao muro norte.",
        prompt: "O que você ouviu no galpão?",
        options: [
          { id: "plank", label: "O estalo oco de uma tábua solta no piso." },
          { id: "wind", label: "O uivo do vento passando pelo telhado." },
          { id: "chains", label: "Correntes pesadas sendo arrastadas do lado de fora." },
          { id: "drip", label: "Água pingando dentro da vala." },
        ],
        correctOptionId: "plank",
        dc: 10,
        revealsInteractableId: "ch02-loose-plank",
        successText: "Você encontra exatamente qual tábua está solta no piso!",
        failureText: "A madeira velha do galpão range por toda parte, dificultando localizar o ponto.",
      },
    ],
  },

  "valdoria-ch02-capataz": {
    intro: "O Capataz caiu no interior do moinho. Explorem os sacos e a mesa de carga antes de partir para as minas.",
    interactables: [
      {
        id: "ch02-foreman-strongbox",
        label: "Cofre de carga do Capataz",
        description: "Cofre metálico guardado atrás das engrenagens do moinho.",
        kind: "chest",
        position: { x: 12, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 35,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Caixa do Capataz",
          journalText: "Vocês recuperam 35 po, uma Poção de Curar Ferimentos Leves e recibos timbrados das Minas de Cobre.",
        },
      },
      {
        id: "ch02-flour-stash",
        label: "Saco de farinha com fundo falso",
        description: "Um saco entreaberto que esconde uma pequena bolsa selada.",
        kind: "secret",
        position: { x: 8, y: 8 },
        visibility: "hidden",
        searchDc: 12,
        reward: {
          goldPieces: 24,
          itemIds: ["torch"],
          journalTitle: "Suprimentos de túnel",
          journalText: "Dentro do saco havia 24 po e uma Tocha seca pronta para descer às galerias.",
        },
      },
    ],
    cues: [
      {
        id: "ch02-chest-creak",
        sense: "spot",
        position: { x: 8, y: 8 },
        triggerRadiusSquares: 4,
        soundId: "chest-lid-creak",
        fxKind: "ground_rustle",
        accessibleLabel: "Um fio fino de farinha escorreu de um saco rasgado junto ao muro sul.",
        prompt: "O que chamou sua atenção no interior do moinho?",
        options: [
          { id: "flour-sift", label: "Farinha escorrendo de um saco remendado no canto sul." },
          { id: "spark", label: "Faíscas azuis saindo das pedras do moinho." },
          { id: "shadow", label: "Uma sombra alada cruzando o telhado." },
          { id: "rat", label: "Ratos correndo em direção à porta de entrada." },
        ],
        correctOptionId: "flour-sift",
        dc: 11,
        revealsInteractableId: "ch02-flour-stash",
        successText: "Você nota a costura falsa no saco de farinha ao sul!",
        failureText: "A poeira fina no ar disfarça onde o movimento ocorreu.",
      },
    ],
  },

  "valdoria-ch03-patrol": {
    intro: "A patrulha kobold foi vencida na galeria de extração. Explorem os trilhos e paredes de cobre.",
    interactables: [
      {
        id: "ch03-ore-cart",
        label: "Vagoneta de minério",
        description: "Uma vagoneta parada com ferramentas e um bornal dos mineiros.",
        kind: "chest",
        position: { x: 11, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 28,
          itemIds: ["torch"],
          journalTitle: "Equipamento da vagoneta",
          journalText: "Vocês encontram 28 po em pepitas de cobre trabalhadas e uma Tocha reserva.",
        },
      },
      {
        id: "ch03-lateral-crevice",
        label: "Fenda metálica na galeria",
        description: "Uma passagem estreita atrás de escoras soltas onde ecoava metal.",
        kind: "secret",
        position: { x: 9, y: 2 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 30,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Nicho oculto dos kobolds",
          journalText: "Atrás das escoras havia 30 po e uma Poção de Curar Ferimentos Leves roubada dos mineiros.",
        },
      },
    ],
    cues: [
      {
        id: "ch03-pickaxe-echo",
        sense: "listen",
        position: { x: 9, y: 2 },
        triggerRadiusSquares: 4,
        soundId: "mine-pickaxe-echo",
        fxKind: "sound_ripple",
        accessibleLabel: "Um breve tilintar metálico ecoou de uma fenda na rocha ao norte.",
        prompt: "O que você ouviu ecoando na galeria?",
        options: [
          { id: "metal-echo", label: "Um tilintar metálico seco vindo de uma fenda ao norte." },
          { id: "water", label: "Água escorrendo sobre os trilhos da vagoneta." },
          { id: "wind", label: "Vento forte soprando da boca da mina." },
          { id: "rock", label: "Cascalho solto caindo junto aos seus pés." },
        ],
        correctOptionId: "metal-echo",
        dc: 12,
        revealsInteractableId: "ch03-lateral-crevice",
        successText: "Você rastreia o eco até uma fenda oculta atrás das escoras ao norte!",
        failureText: "Os ecos da mina se confundem entre as paredes de pedra.",
      },
    ],
  },

  "valdoria-ch03-ronda": {
    intro: "A ronda do contramestre caiu. Verifiquem o posto de vigia antes de seguir ao guardião.",
    interactables: [
      {
        id: "ch03-foreman-crate",
        label: "Caixote de suprimentos da ronda",
        description: "Caixote reforçado usado pelo contramestre kobold.",
        kind: "chest",
        position: { x: 11, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 32,
          itemIds: ["alchemists-fire"],
          journalTitle: "Provisões da ronda",
          journalText: "No caixote do contramestre há 32 po e um frasco de Fogo Alquímico.",
        },
      },
      {
        id: "ch03-chain-stash",
        label: "Alçapão das correntes",
        description: "Um pequeno compartimento de ferramentas sob o posto de vigia.",
        kind: "secret",
        position: { x: 8, y: 8 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 26,
          journalTitle: "Mapa rústico das minas",
          journalText: "Vocês acham 26 po e um esboço mostrando o caminho direto até as catacumbas do vale.",
        },
      },
    ],
    cues: [
      {
        id: "ch03-chains-rattle",
        sense: "listen",
        position: { x: 8, y: 8 },
        triggerRadiusSquares: 4,
        soundId: "chains-rattle",
        fxKind: "sound_ripple",
        accessibleLabel: "Correntes tilintaram sob uma tampa metálica no canto sul.",
        prompt: "Que som chamou sua atenção na galeria da ronda?",
        options: [
          { id: "chains", label: "Um leve chacoalhar de correntes sob o piso ao sul." },
          { id: "pickaxe", label: "Golpes rítmicos de picareta em outra galeria." },
          { id: "laughter", label: "Risadas agudas vindo da entrada da mina." },
          { id: "torch", label: "O estalo rápido de uma tocha se apagando." },
        ],
        correctOptionId: "chains",
        dc: 12,
        revealsInteractableId: "ch03-chain-stash",
        successText: "Você encontra o anel de ferro de um alçapão camuflado no piso!",
        failureText: "O barulho some no silêncio úmido da galeria.",
      },
    ],
  },

  "valdoria-ch03-guardian": {
    intro: "O Guardião Kobold foi derrotado. Examinem o elevador antigo e a câmara de transferência.",
    interactables: [
      {
        id: "ch03-transfer-chest",
        label: "Arca do elevador de carga",
        description: "Arca de ferro esquecida junto às roldanas do elevador.",
        kind: "chest",
        position: { x: 12, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 45,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Espólio da câmara de transferência",
          journalText: "Vocês encontram 45 po e uma Poção de Curar Ferimentos Leves junto ao livro das catacumbas.",
        },
      },
      {
        id: "ch03-stone-seal",
        label: "Laje deslocada no muro",
        description: "Uma pedra mal encaixada escondendo uma bolsa selada.",
        kind: "secret",
        position: { x: 8, y: 2 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 34,
          journalTitle: "Selo antigo das catacumbas",
          journalText: "Atrás da laje havia 34 po e um medalhão de bronze com doze riscos gravados.",
        },
      },
    ],
    cues: [
      {
        id: "ch03-stone-grind",
        sense: "mixed",
        position: { x: 8, y: 2 },
        triggerRadiusSquares: 4,
        soundId: "stone-grind",
        fxKind: "ground_rustle",
        accessibleLabel: "Um leve ranger de pedra e poeira solta veio de uma laje na parede norte.",
        prompt: "O que você notou perto da parede norte?",
        options: [
          { id: "stone", label: "Poeira fina caindo de uma laje mal encaixada na parede." },
          { id: "bell", label: "O badalar distante de um sino funerário." },
          { id: "water", label: "Um fio de água inundando o poço do elevador." },
          { id: "bats", label: "Asas batendo no teto escuro da caverna." },
        ],
        correctOptionId: "stone",
        dc: 12,
        revealsInteractableId: "ch03-stone-seal",
        successText: "Você identifica a junta solta na parede e puxa a laje oculta!",
        failureText: "Poeira cai de vários pontos da rocha sem revelar o esconderijo.",
      },
    ],
  },

  "valdoria-ch04-skeletons": {
    intro: "A vigília de ossos se desfez entre as urnas. Explorem a galeria funerária com cautela.",
    interactables: [
      {
        id: "ch04-funerary-urn",
        label: "Urna selada da vigília",
        description: "Uma urna intacta com fecho de bronze trabalhado.",
        kind: "chest",
        position: { x: 11, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 40,
          itemIds: ["holy-water"],
          journalTitle: "Oferenda consagrada",
          journalText: "Dentro da urna selada vocês recuperam 40 po e um frasco de Água Benta preservado.",
        },
      },
      {
        id: "ch04-ward-niche",
        label: "Nicho das campainhas",
        description: "Um pequeno relicário oculto atrás de uma lápide rachada.",
        kind: "clue",
        position: { x: 8, y: 2 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 28,
          journalTitle: "Nota do antigo sineiro",
          journalText: "Um pergaminho dobrado diz: 'Doze badaladas guardam o vale; a décima terceira abre a fenda.' Junto havia 28 po.",
        },
      },
    ],
    cues: [
      {
        id: "ch04-ward-chime",
        sense: "listen",
        position: { x: 8, y: 2 },
        triggerRadiusSquares: 4,
        soundId: "ward-chime",
        fxKind: "sound_ripple",
        accessibleLabel: "Um tinido cristalino de campainha funerária vibrou atrás de uma lápide ao norte.",
        prompt: "O que você ouviu vibrando na cripta?",
        options: [
          { id: "chime", label: "O tinido suave de uma campainha de bronze atrás de uma lápide." },
          { id: "bones", label: "Ossos se arrastando lentamente sobre o piso de pedra." },
          { id: "thunder", label: "Um trovão abafado vindo da superfície." },
          { id: "door", label: "Uma porta pesada se fechando no corredor atrás." },
        ],
        correctOptionId: "chime",
        dc: 12,
        revealsInteractableId: "ch04-ward-niche",
        successText: "Você encontra o nicho oculto de onde vinha a vibração da campainha!",
        failureText: "O som metálico se dissipa pelas catacumbas silenciosas.",
      },
    ],
  },

  "valdoria-ch04-ghouls": {
    intro: "O carniçal caiu no corredor oeste. Examinem a alcova das inscrições antes de decifrar o selo.",
    interactables: [
      {
        id: "ch04-crypt-reliquary",
        label: "Relicário da alcova",
        description: "Caixa de pedra gravada com o antigo emblema de Valdória.",
        kind: "chest",
        position: { x: 12, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 50,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Relicário preservado",
          journalText: "Dentro do relicário descansam 50 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch04-glint-alcove",
        label: "Sulco oculto nas doze marcas",
        description: "Um compartimento raso na lateral da pedra do registro.",
        kind: "clue",
        position: { x: 8, y: 8 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 35,
          itemIds: ["holy-water"],
          journalTitle: "Simetria das doze marcas",
          journalText: "O compartimento contém 35 po, Água Benta e o desenho completo do selo usado na Ponte dos Exilados.",
        },
      },
    ],
    cues: [
      {
        id: "ch04-whispers-glint",
        sense: "spot",
        position: { x: 8, y: 8 },
        triggerRadiusSquares: 4,
        soundId: "whispers-dark",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um brilho breve percorreu os sulcos na lateral do pilar sul.",
        prompt: "O que você viu junto aos pilares da cripta?",
        options: [
          { id: "glint", label: "Um reflexo breve percorrendo sulcos gravados na pedra ao sul." },
          { id: "mist", label: "Uma nuvem espessa de neblina entrando pelo teto." },
          { id: "rats", label: "Vultos pequenos correndo entre as urnas quebradas." },
          { id: "candle", label: "Uma vela se acendendo sozinha no fundo do corredor." },
        ],
        correctOptionId: "glint",
        dc: 12,
        revealsInteractableId: "ch04-glint-alcove",
        successText: "Você localiza os sulcos secretos e destrava o compartimento na pedra!",
        failureText: "A sombra volta a cobrir os pilares antes de você distinguir o desenho.",
      },
    ],
  },

  "valdoria-ch05-gallery": {
    intro:
      "Os batedores da Galeria das Correntes foram derrotados. Usem a luz ou visão no escuro para explorar os cantos ainda sob neblina!",
    interactables: [
      {
        id: "ch05-gallery-pack",
        label: "Mochila impermeável dos batedores",
        description: "Presa junto à parede da câmara central, fora da água.",
        kind: "chest",
        position: { x: 12, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 48,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Provisões da galeria",
          journalText: "Vocês encontram 48 po e uma Poção de Curar Ferimentos Leves na mochila dos batedores.",
        },
      },
      {
        id: "ch05-chain-chest",
        label: "Cofre preso às correntes",
        description: "Uma arca de ferro escondida no nicho escuro sob a abóbada leste.",
        kind: "secret",
        appearance: "chest",
        position: { x: 16, y: 6 },
        visibility: "hidden",
        searchDc: 13,
        unlockCheck: { skillId: "open-lock", dc: 13, label: "Abrir fechadura enferrujada" },
        reward: {
          goldPieces: 65,
          itemIds: ["sunrod"],
          journalTitle: "Contrabando da galeria",
          journalText: "A fechadura cede: dentro há 65 po e um Bastão Solar intacto para iluminar os próximos passos.",
        },
      },
    ],
    cues: [
      {
        id: "ch05-chains-drag",
        sense: "listen",
        position: { x: 16, y: 6 },
        triggerRadiusSquares: 5,
        soundId: "chains-drag",
        fxKind: "sound_ripple",
        accessibleLabel: "Uma corrente de ferro rangeu suavemente perto da câmara leste.",
        prompt: "O que você ouviu no fundo escuro da galeria?",
        options: [
          { id: "iron-chain", label: "O ranger de correntes de ferro puxando algo pesado na câmara leste." },
          { id: "river-boat", label: "O som de remos batendo na superfície do rio lá fora." },
          { id: "goblin", label: "Gritos de reforços descendo pela grade oeste." },
          { id: "rain", label: "Chuva forte batendo na estrada de pedra acima." },
        ],
        correctOptionId: "iron-chain",
        dc: 12,
        revealsInteractableId: "ch05-chain-chest",
        successText: "Seguindo o som das correntes, vocês encontram um cofre de ferro preso no nicho escuro!",
        failureText: "O eco da água nas paredes abafa a direção exata do som.",
      },
    ],
  },

  "valdoria-ch05-blockade": {
    intro: "O posto da ponte foi rompido. Investiguem a carroça atravessada e os arcos sob a neblina.",
    interactables: [
      {
        id: "ch05-wagon-supplies",
        label: "Carga da carroça bloqueada",
        description: "Caixas retidas pelos mercenários orcs no meio da passarela.",
        kind: "chest",
        position: { x: 9, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 45,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Carga do bloqueio",
          journalText: "Entre as caixas vocês recuperam 45 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch05-arch-stash",
        label: "Bolsa oculta sob o parapeito",
        description: "Escondida numa reentrância do pilar leste da ponte.",
        kind: "secret",
        position: { x: 14, y: 8 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 55,
          itemIds: ["torch"],
          journalTitle: "Fundo de pedágio",
          journalText: "Um saco de pedágio desviado pelos guardas contém 55 po e uma Tocha seca.",
        },
      },
    ],
    cues: [
      {
        id: "ch05-rats-skitter",
        sense: "mixed",
        position: { x: 14, y: 8 },
        triggerRadiusSquares: 5,
        soundId: "rats-skitter",
        fxKind: "ground_rustle",
        accessibleLabel: "Algo se moveu rápido junto ao parapeito leste derrubando um saquinho de couro.",
        prompt: "O que você percebeu perto do parapeito leste?",
        options: [
          { id: "skitter", label: "Um movimento rápido no pilar derrubando um volume escondido." },
          { id: "arrow", label: "O assobio de uma flecha disparada da outra margem." },
          { id: "bell", label: "O sino de alarme tocando dentro da cidade." },
          { id: "fire", label: "Um dos braseiros desabando na água." },
        ],
        correctOptionId: "skitter",
        dc: 12,
        revealsInteractableId: "ch05-arch-stash",
        successText: "Você encontra a reentrância no pilar onde os guardas escondiam o pedágio!",
        failureText: "A neblina densa sobre o rio esconde o que se moveu.",
      },
    ],
  },

  "valdoria-ch05-captain": {
    intro:
      "O Capitão Orc caiu na Casa de Pedágio. Explorem os corredores no escuro e examinem o arquivo antes de seguir para a Floresta Esquecida.",
    interactables: [
      {
        id: "ch05-toll-strongbox",
        label: "Cofre do Pedágio",
        description:
          "Cofre de ferro junto à mesa do Capitão Orc, com riscos estranhos no chão e dobradiças sem ferrugem.",
        kind: "chest",
        position: { x: 14, y: 5 },
        visibility: "visible",
        reward: {},
      },
      {
        id: "ch05-secret-ledger",
        label: "Compartimento secreto do arquivo",
        description: "Fundo falso sob o piso da sala do arquivo com notas sobre a Mata Antiga.",
        kind: "clue",
        position: { x: 12, y: 2 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 45,
          journalTitle: "Mapa das trilhas da Mata Antiga",
          journalText:
            "Vocês descobrem 45 po e anotações indicando as clareiras usadas pelo comboio na Floresta Esquecida (Cap. 6).",
        },
      },
    ],
    cues: [
      {
        id: "ch05-archive-click",
        sense: "mixed",
        position: { x: 12, y: 2 },
        triggerRadiusSquares: 5,
        soundId: "pressure-plate-click",
        fxKind: "sound_ripple",
        accessibleLabel: "Uma trava metálica discreta estalou junto à parede norte do arquivo.",
        prompt: "O que você percebeu no corredor norte do arquivo?",
        options: [
          { id: "latch", label: "O clique seco de uma trava oculta na pedra ao norte." },
          { id: "door-slam", label: "O portão principal da ponte batendo com força." },
          { id: "wolves", label: "Uivos distantes vindos da floresta." },
          { id: "wind", label: "Uma corrente de ar apagando o braseiro do vestíbulo." },
        ],
        correctOptionId: "latch",
        dc: 13,
        revealsInteractableId: "ch05-secret-ledger",
        successText: "Você aciona a trava secreta e abre o compartimento oculto do arquivo!",
        failureText: "Você examina a parede, mas o mecanismo permanece disfarçado na sombra.",
      },
    ],
  },

  "valdoria-ch06-scouts": {
    intro:
      "A emboscada na Trilha das Raízes foi rompida. Explorem a crista elevada de raízes e as moitas ao sul antes de seguir até a bifurcação de Dara.",
    interactables: [
      {
        id: "ch06-scouts-satchel",
        label: "Bolsa presa nas raízes altas",
        description: "Um alforje de viajante enroscado no topo da crista elevada de raízes ao norte.",
        kind: "chest",
        position: { x: 10, y: 2 },
        visibility: "visible",
        reward: {
          goldPieces: 52,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Suprimentos na crista das raízes",
          journalText: "Presos entre as raízes altas vocês recuperam 52 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch06-scouts-caravan-box",
        label: "Caixote arrastado para a moita sul",
        description: "Um caixote de suprimentos coberto por seda e folhas secas junto ao flanco sul.",
        kind: "clue",
        position: { x: 14, y: 9 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 40,
          itemIds: ["alchemists-fire"],
          journalTitle: "Fogo alquímico contra teias",
          journalText: "Dentro do caixote há 40 po e um frasco de Fogo Alquímico, além de um bilhete rasgado citando a trilha de Nilo.",
        },
      },
    ],
    cues: [
      {
        id: "ch06-scouts-web-glint",
        sense: "mixed",
        position: { x: 14, y: 9 },
        triggerRadiusSquares: 5,
        soundId: "bush-rustle",
        fxKind: "ground_rustle",
        accessibleLabel: "Um frasco tilintou entre folhas secas e fios de teia na moita sudeste.",
        prompt: "O que você percebeu junto à moita sudeste?",
        options: [
          { id: "flask-glint", label: "Folhas farfalhando e um brilho de vidro sob fios de teia." },
          { id: "bridge-bell", label: "Um sino de vigia soando longe da mata." },
          { id: "orc-shout", label: "Gritos de orcs perseguindo o grupo atrás." },
          { id: "rain-storm", label: "Uma tempestade súbita atravessando o céu." },
        ],
        correctOptionId: "flask-glint",
        dc: 12,
        revealsInteractableId: "ch06-scouts-caravan-box",
        successText: "Você afasta as folhas e encontra um caixote de suprimentos oculto nas teias!",
        failureText: "As sombras da copa encobrem o brilho antes que você identifique o ponto exato.",
      },
    ],
  },

  "valdoria-ch06-rescue": {
    intro:
      "O abrigo de Nilo está livre das aranhas. Verifiquem os suprimentos junto à lanterna e a baixada ao sul antes de ouvir o curandeiro.",
    interactables: [
      {
        id: "ch06-rescue-herbs",
        label: "Arca de ervas do abrigo",
        description: "Caixa de provisões que Nilo manteve lacrada ao lado da lanterna.",
        kind: "chest",
        position: { x: 15, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 55,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Provisões do abrigo de Nilo",
          journalText: "Nilo compartilha 55 po em provisões salvas e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch06-rescue-bundle",
        label: "Trouxa oculta sob as pedras do sul",
        description: "Um fardo esquecido por viajantes escondido na borda sul da baixada.",
        kind: "secret",
        position: { x: 9, y: 10 },
        visibility: "hidden",
        searchDc: 13,
        reward: {
          goldPieces: 48,
          itemIds: ["sunrod"],
          journalTitle: "Fardo preservado na baixada",
          journalText: "Entre mantas úmidas vocês recuperam 48 po e um Bastão Solar útil para o ninho à frente.",
        },
      },
    ],
    cues: [
      {
        id: "ch06-rescue-twig",
        sense: "listen",
        position: { x: 9, y: 10 },
        triggerRadiusSquares: 5,
        soundId: "twig-snap",
        fxKind: "sound_ripple",
        accessibleLabel: "Um galho seco estalou junto às pedras da borda sul revelando um volume de couro.",
        prompt: "O que você ouviu perto das pedras ao sul?",
        options: [
          { id: "leather-drop", label: "Um galho seco estalando e algo pesado rolando entre pedras." },
          { id: "waterfall", label: "O barulho forte de uma cachoeira dentro do abrigo." },
          { id: "wagon-wheels", label: "Rodas de carroça atravessando a passarela elevada." },
          { id: "hammer", label: "Marteladas metálicas vindas das minas de cobre." },
        ],
        correctOptionId: "leather-drop",
        dc: 12,
        revealsInteractableId: "ch06-rescue-bundle",
        successText: "Entre as pedras ao sul vocês localizam uma trouxa bem preservada!",
        failureText: "O vento nas copas confunde a origem do estalo.",
      },
    ],
  },

  "valdoria-ch06-predator": {
    intro:
      "A Tecelã das Raízes caiu no oco ancestral. Explorem os casulos preservados e a encosta rochosa a leste antes de seguir para o Desfiladeiro.",
    interactables: [
      {
        id: "ch06-predator-cocoon",
        label: "Casulo de carga da caravana",
        description: "Um fardo robusto de suprimentos envolvido em seda junto ao centro do ninho.",
        kind: "chest",
        position: { x: 16, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 85,
          itemIds: ["potion-cure-light-wounds", "alchemists-fire"],
          journalTitle: "Saque recuperado do Ninho da Tecelã",
          journalText:
            "Cortando os fios espessos, vocês recuperam 85 po, uma Poção de Curar Ferimentos Leves e um frasco de Fogo Alquímico.",
        },
      },
      {
        id: "ch06-gorge-mark",
        label: "Inscrição da torre na escarpa leste",
        description: "Um marco entalhado na pedra sob o musgo indicando o caminho da Garganta de Pedra.",
        kind: "clue",
        position: { x: 17, y: 8 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 50,
          journalTitle: "Rota da Garganta e Torre de Racha-Pedra",
          journalText:
            "Sob o musgo na escarpa leste há 50 po de uma bolsa rasgada e o desenho nítido de uma torre com seta apontando para o Desfiladeiro (Cap. 7).",
        },
      },
    ],
    cues: [
      {
        id: "ch06-predator-carving",
        sense: "spot",
        position: { x: 17, y: 8 },
        triggerRadiusSquares: 5,
        soundId: "stone-grind",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um risco geométrico entalhado na rocha brilhou sob o musgo da escarpa leste.",
        prompt: "O que chamou sua atenção na escarpa leste?",
        options: [
          { id: "tower-glyph", label: "Um símbolo geométrico de torre entalhado sob o musgo da rocha." },
          { id: "river-boat", label: "Um barco atravessando o Rio Cinzento abaixo das árvores." },
          { id: "bell-rope", label: "Uma corda de sino pendurada nos galhos mais altos." },
          { id: "camp-smoke", label: "Fumaça fresca de uma fogueira acesa no corredor sul." },
        ],
        correctOptionId: "tower-glyph",
        dc: 13,
        revealsInteractableId: "ch06-gorge-mark",
        successText: "Você limpa o musgo e revela a marca do comboio apontando para a Garganta de Pedra!",
        failureText: "A penumbra na escarpa disfarça os entalhes sob o musgo úmido.",
      },
    ],
  },

  "valdoria-ch07-bats": {
    intro:
      "A Passagem dos Ecos está silenciosa outra vez. Investiguem os destroços da caravana e o interior do Arco de Pedra ao sul antes de prosseguir.",
    interactables: [
      {
        id: "ch07-bats-caravan-crate",
        label: "Caixa de provisões na passagem",
        description: "Um caixote de madeira reforçada tombado no lado leste da garganta.",
        kind: "chest",
        position: { x: 14, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 65,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Provisões da Passagem dos Ecos",
          journalText: "Dentro do caixote intacto há 65 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch07-bats-mason-cache",
        label: "Nicho dos pedreiros sob o arco sul",
        description: "Um compartimento talhado na parede do arco baixo com marcas de doze traços.",
        kind: "clue",
        position: { x: 9, y: 10 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 55,
          itemIds: ["sunrod"],
          journalTitle: "Ferramentas e notas dos pedreiros",
          journalText:
            "O nicho guarda 55 po, um Bastão Solar e anotações de pedreiros explicando o uso de arcos baixos contra predadores alados.",
        },
      },
    ],
    cues: [
      {
        id: "ch07-bats-arch-chime",
        sense: "listen",
        position: { x: 9, y: 10 },
        triggerRadiusSquares: 5,
        soundId: "ward-chime",
        fxKind: "sound_ripple",
        accessibleLabel: "Um zumbido suave de pedra ressonou no interior do Arco de Pedra ao sul.",
        prompt: "O que você ouviu ressoando sob o arco sul?",
        options: [
          { id: "arch-hum", label: "Uma vibração rítmica vinda de um nicho entalhado na parede do arco." },
          { id: "forest-wolf", label: "Uivos de lobos ecoando da estrada da clareira." },
          { id: "ship-bell", label: "O sino de um barco atracando no Rio Cinzento." },
          { id: "forge-fire", label: "O estalo de brasas dentro da Torre de Racha-Pedra." },
        ],
        correctOptionId: "arch-hum",
        dc: 12,
        revealsInteractableId: "ch07-bats-mason-cache",
        successText: "Você encontra o nicho oculto dos pedreiros gravado sob o arco sul!",
        failureText: "O vento uivando pela garganta encobre a origem exata do eco.",
      },
    ],
  },

  "valdoria-ch07-gargoyles": {
    intro:
      "A Sentinela da Garganta caiu no altar das doze marcas. Explorem a base do altar e a Galeria Coberta ao sul antes de seguir para a Torre de Racha-Pedra.",
    interactables: [
      {
        id: "ch07-gargoyles-pedestal-coffer",
        label: "Cofre votivo do altar das sentinelas",
        description: "Uma arca de bronze oxidado preservada ao lado do braseiro leste.",
        kind: "chest",
        position: { x: 16, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 95,
          itemIds: ["potion-cure-light-wounds", "alchemists-fire"],
          journalTitle: "Oferendas das Sentinelas",
          journalText:
            "Dentro da arca de bronze descansam 95 po, uma Poção de Curar Ferimentos Leves e um frasco de Fogo Alquímico.",
        },
      },
      {
        id: "ch07-gargoyles-twelve-seal",
        label: "Laje das doze marcas na galeria sul",
        description: "Inscrição preservada sob o teto de pedra da galeria coberta.",
        kind: "clue",
        position: { x: 10, y: 11 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 60,
          journalTitle: "Concordância da Pedra e rota da Torre",
          journalText:
            "A laje revela 60 po em moedas antigas e o texto integral: 'O bronze mantém a vigília; a pedra mantém a concordância.' A seta talhada aponta para a Torre de Racha-Pedra (Cap. 8).",
        },
      },
    ],
    cues: [
      {
        id: "ch07-gargoyles-stone-hum",
        sense: "spot",
        position: { x: 10, y: 11 },
        triggerRadiusSquares: 5,
        soundId: "stone-grind",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um sulco simétrico de doze traços refletiu a luz sob a galeria coberta ao sul.",
        prompt: "O que chamou sua atenção sob a galeria coberta?",
        options: [
          { id: "twelve-carving", label: "Um sulco simétrico de doze marcas sob a poeira da laje sul." },
          { id: "spider-web", label: "Uma teia gigante esticada entre árvores da mata." },
          { id: "mine-cart", label: "Uma vagoneta de cobre descendo pela encosta." },
          { id: "torch-smoke", label: "Fumaça densa saindo de uma fogueira de acampamento." },
        ],
        correctOptionId: "twelve-carving",
        dc: 13,
        revealsInteractableId: "ch07-gargoyles-twelve-seal",
        successText: "Você limpa a poeira e revela a laje integral das doze sentinelas!",
        failureText: "A sombra dos arcos esconde o entalhe entre as pedras partidas.",
      },
    ],
  },

  "valdoria-ch08-orcs": {
    intro:
      "O pátio da Fortaleza de Racha-Pedra foi conquistado. Vasculhem os caixotes de suprimento e a muralha norte antes de conversar com Silva.",
    interactables: [
      {
        id: "ch08-orcs-armory-crate",
        label: "Caixa de armamentos da guarnição",
        description: "Engradado reforçado deixado junto ao braseiro da entrada da torre.",
        kind: "chest",
        position: { x: 14, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 75,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Saque da guarnição do pátio",
          journalText: "Na caixa de suprimentos mercenários há 75 po e uma Poção de Curar Ferimentos Leves.",
        },
      },
      {
        id: "ch08-orcs-archer-quiver",
        label: "Esconderijo dos arqueiros no baluarte sul",
        description: "Um alforje de couro oculto atrás das muretas do corredor sul.",
        kind: "secret",
        position: { x: 9, y: 10 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 60,
          itemIds: ["alchemists-fire"],
          journalTitle: "Reserva de cerco dos arqueiros",
          journalText:
            "Vocês encontram 60 po e um frasco de Fogo Alquímico, junto a ordens rabiscadas para não deixar ninguém alcançar a câmara do ogro.",
        },
      },
    ],
    cues: [
      {
        id: "ch08-orcs-latch-click",
        sense: "listen",
        position: { x: 9, y: 10 },
        triggerRadiusSquares: 5,
        soundId: "coins-jingle",
        fxKind: "sound_ripple",
        accessibleLabel: "Um tinido leve de moedas e fivelas veio detrás do baluarte sul.",
        prompt: "O que você ouviu junto ao baluarte sul?",
        options: [
          { id: "pouch-jingle", label: "Moedas e fivelas tilintando num alforje escondido atrás do baluarte." },
          { id: "wolf-howl", label: "Uivos de lobos vindos da estrada da clareira." },
          { id: "spider-silk", label: "Fios de teia se esticando sobre o portão." },
          { id: "boat-oar", label: "Remos batendo num rio subterrâneo." },
        ],
        correctOptionId: "pouch-jingle",
        dc: 12,
        revealsInteractableId: "ch08-orcs-archer-quiver",
        successText: "Atrás do baluarte sul vocês encontram o alforje reserva dos arqueiros!",
        failureText: "O crepitar dos braseiros abafa a direção do ruído.",
      },
    ],
  },

  "valdoria-ch08-ogre": {
    intro:
      "Racha-Pedra foi derrotado e a contrachave está segura! Explorem o cofre do ogro e a alcova sul antes de descer aos aquedutos.",
    interactables: [
      {
        id: "ch08-ogre-hoard-chest",
        label: "Arca de pagamento de Racha-Pedra",
        description: "Cofre chapeado em ferro guardado junto ao pedestal da contrachave.",
        kind: "chest",
        position: { x: 16, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 120,
          itemIds: ["potion-cure-light-wounds", "sunrod"],
          journalTitle: "Ouro prometido a Racha-Pedra",
          journalText:
            "Dentro da arca de ferro há 120 po em moedas de pagamento, uma Poção de Curar Ferimentos Leves e um Bastão Solar para a descida aos aquedutos.",
        },
      },
      {
        id: "ch08-ogre-aqueduct-chart",
        label: "Planta antiga dos Aquedutos Submersos",
        description: "Rolo de pergaminho guardado num nicho da alcova sul.",
        kind: "clue",
        position: { x: 10, y: 11 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 55,
          journalTitle: "Mapa dos dutos de retorno a Valdória",
          journalText:
            "Além de 55 po, a planta marca as passarelas secas dos Aquedutos Submersos (Cap. 9) que contornam a estrada bloqueada até os bairros baixos de Valdória.",
        },
      },
    ],
    cues: [
      {
        id: "ch08-ogre-scroll-tube",
        sense: "spot",
        position: { x: 10, y: 11 },
        triggerRadiusSquares: 5,
        soundId: "chest-lid-creak",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um tubo de bronze selado refletiu o brilho dos braseiros na alcova sul.",
        prompt: "O que chamou sua atenção na alcova sul?",
        options: [
          { id: "bronze-tube", label: "Um tubo de bronze com plantas antigas guardado num nicho da alcova." },
          { id: "bat-flock", label: "Um bando de morcegos cruzando o teto do salão." },
          { id: "bridge-chain", label: "Uma corrente de ponte levadiça caindo do alto." },
          { id: "goblin-tracks", label: "Pegadas frescas de goblins fugindo pelo balcão." },
        ],
        correctOptionId: "bronze-tube",
        dc: 13,
        revealsInteractableId: "ch08-ogre-aqueduct-chart",
        successText: "Você recupera o tubo de bronze com a planta detalhada dos Aquedutos Submersos!",
        failureText: "As sombras das colunas encobrem o nicho sob a alcova sul.",
      },
    ],
  },

  "valdoria-ch09-ochre": {
    intro:
      "A Gelatina Ocre se dissolveu pelos drenos. Explorem a comporta leste e o canal sul antes de encontrar o zelador Tavio.",
    interactables: [
      {
        id: "ch09-ochre-tool-chest",
        label: "Caixa impermeável dos zeladores",
        description: "Arca vedada com cera deixada junto à comporta leste.",
        kind: "chest",
        position: { x: 14, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 85,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Reserva da manutenção dos aquedutos",
          journalText: "Dentro da caixa vedada há 85 po e uma Poção de Curar Ferimentos Leves intacta.",
        },
      },
      {
        id: "ch09-ochre-drain-grate",
        label: "Bolsa presa na grade sul",
        description: "Um bornal de couro retido contra as barras de ferro do escoadouro sul.",
        kind: "secret",
        position: { x: 9, y: 9 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 65,
          itemIds: ["alchemists-fire"],
          journalTitle: "Suprimentos retidos no dreno",
          journalText:
            "Vocês resgatam 65 po e um frasco de Fogo Alquímico preservado num estojo de cobre.",
        },
      },
    ],
    cues: [
      {
        id: "ch09-ochre-grate-clink",
        sense: "listen",
        position: { x: 9, y: 9 },
        triggerRadiusSquares: 5,
        soundId: "coins-jingle",
        fxKind: "sound_ripple",
        accessibleLabel: "Um estojo metálico bateu contra as barras da grade sul sob o fio d'água.",
        prompt: "O que você ouviu vindo da grade sul?",
        options: [
          { id: "grate-case", label: "Um estojo metálico batendo contra a grade de ferro do dreno sul." },
          { id: "church-bell", label: "O grande sino tocando em paz no alto da cidade." },
          { id: "bat-screech", label: "Morcegos atrozes entrando pela comporta." },
          { id: "orc-horn", label: "Trompas de guerra orcs ecoando da torre." },
        ],
        correctOptionId: "grate-case",
        dc: 12,
        revealsInteractableId: "ch09-ochre-drain-grate",
        successText: "Preso contra a grade do dreno sul vocês recuperam um estojo intacto!",
        failureText: "O barulho da água corrente esconde a origem do tilintar.",
      },
    ],
  },

  "valdoria-ch09-cube": {
    intro:
      "O Cubo do Reservatório foi dissipado! Examinem os objetos preservados no piso do tanque e o entalhe de bronze junto à escada para Valdória.",
    interactables: [
      {
        id: "ch09-cube-recovered-gear",
        label: "Espólio intocado no centro do reservatório",
        description: "Moedas de ouro e frascos de vidro que o cubo jamais conseguiu dissolver.",
        kind: "chest",
        position: { x: 15, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 135,
          itemIds: ["potion-cure-light-wounds", "holy-water"],
          journalTitle: "Objetos preservados no reservatório",
          journalText:
            "Vocês recolhem 135 po limpas pelo ácido, uma Poção de Curar Ferimentos Leves e um frasco de Água Benta útil contra os mortos em Valdória.",
        },
      },
      {
        id: "ch09-cube-twelve-notch",
        label: "Entalhe de bronze das doze marcas",
        description: "Placa fundida na parede sul das comportas espelhando a contrachave.",
        kind: "clue",
        position: { x: 10, y: 11 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 60,
          journalTitle: "Alinhamento das doze marcas confirmado",
          journalText:
            "Além de 60 po num relicário de bronze, o entalhe prova que a contrachave trava em doze posições exatas sob o campanário de Valdória (Cap. 10).",
        },
      },
    ],
    cues: [
      {
        id: "ch09-cube-bronze-glint",
        sense: "spot",
        position: { x: 10, y: 11 },
        triggerRadiusSquares: 5,
        soundId: "ward-chime",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um aro de bronze com doze sulcos refletiu a lanterna junto à parede sul.",
        prompt: "O que você avistou na parede sul do reservatório?",
        options: [
          { id: "bronze-twelve", label: "Um aro de bronze gravado com doze sulcos idênticos aos da contrachave." },
          { id: "spider-nest", label: "Um ninho de aranhas gigantes pendurado na abóbada." },
          { id: "wagon-axle", label: "Os destroços da carroça de Alden boiando na água." },
          { id: "wooden-bridge", label: "Uma ponte levadiça de madeira baixando do teto." },
        ],
        correctOptionId: "bronze-twelve",
        dc: 13,
        revealsInteractableId: "ch09-cube-twelve-notch",
        successText: "Você encontra o entalhe original de bronze que confirma o encaixe da contrachave!",
        failureText: "Os reflexos úmidos nas pedras escondem o brilho do bronze.",
      },
    ],
  },

  "valdoria-ch10-gate": {
    intro:
      "A barricada do bairro baixo foi segura. Recolham os suprimentos da guarda antes de falar com Capitã Maíra.",
    interactables: [
      {
        id: "ch10-gate-guard-chest",
        label: "Caixa de provisões da guarda de Valdória",
        description: "Arca lacrada com o brasão da guarda deixada junto à esquina leste.",
        kind: "chest",
        position: { x: 14, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 95,
          itemIds: ["potion-cure-light-wounds", "holy-water"],
          journalTitle: "Suprimentos da guarda do bairro baixo",
          journalText:
            "Vocês recuperam 95 po em reservas de emergência, uma Poção de Curar Ferimentos Leves e Água Benta.",
        },
      },
      {
        id: "ch10-gate-fallen-satchel",
        label: "Diário do vigia junto ao pátio sul",
        description: "Pasta de couro esquecida sob os degraus de uma casa fechada.",
        kind: "clue",
        position: { x: 9, y: 10 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 70,
          journalTitle: "Registro da noite do 13º toque",
          journalText:
            "As anotações do vigia registram que ninguém viu inimigos escalarem a torre antes do toque proibido — apenas uma luz acesa no alto com Mestre Odran. Junto havia 70 po.",
        },
      },
    ],
    cues: [
      {
        id: "ch10-gate-page-flutter",
        sense: "spot",
        position: { x: 9, y: 10 },
        triggerRadiusSquares: 5,
        soundId: "bush-rustle",
        fxKind: "ground_rustle",
        accessibleLabel: "Páginas de um caderno com o brasão da guarda tremularam sob a porta sul.",
        prompt: "O que você viu perto das casas ao sul?",
        options: [
          { id: "guard-journal", label: "Um caderno de registros da guarda preso sob os degraus ao sul." },
          { id: "spider-silk", label: "Teias frescas fechando o portão dos aquedutos." },
          { id: "mine-cart", label: "Uma vagoneta de cobre abandonada no meio da rua." },
          { id: "gargoyle-statue", label: "Uma gárgula intacta pousando sobre a lanterna." },
        ],
        correctOptionId: "guard-journal",
        dc: 12,
        revealsInteractableId: "ch10-gate-fallen-satchel",
        successText: "Você recupera o diário de turno do vigia da noite do 13º toque!",
        failureText: "A neblina baixa esconde os papéis sob a sombra dos degraus.",
      },
    ],
  },

  "valdoria-ch10-spectres": {
    intro:
      "A Praça do Campanário foi limpa da névoa fria. Verifiquem o altar da praça e a arcada sul antes de ouvir o depoimento de Luan.",
    interactables: [
      {
        id: "ch10-spectres-reliquary",
        label: "Cofre consagrado da Praça do Campanário",
        description: "Arca de bronze polido guardada diante da entrada da torre do sino.",
        kind: "chest",
        position: { x: 16, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 150,
          itemIds: ["potion-cure-light-wounds", "holy-water"],
          journalTitle: "Provisões consagradas do Campanário",
          journalText:
            "Vocês encontram 150 po, uma Poção de Curar Ferimentos Leves e um frasco de Água Benta para a subida final.",
        },
      },
      {
        id: "ch10-spectres-odran-note",
        label: "Anotação rasgada sob a Arcada do Mercado",
        description: "Folha de partitura de bronze caída sob os arcos baixos ao sul.",
        kind: "clue",
        position: { x: 10, y: 11 },
        visibility: "hidden",
        searchDc: 14,
        reward: {
          goldPieces: 65,
          journalTitle: "Partitura rasgada da décima terceira nota",
          journalText:
            "A folha mostra doze intervalos harmônicos regulares e uma décima terceira marca rabiscada à margem, junto a 65 po de uma bolsa deixada para trás.",
        },
      },
    ],
    cues: [
      {
        id: "ch10-spectres-bronze-hum",
        sense: "mixed",
        position: { x: 10, y: 11 },
        triggerRadiusSquares: 5,
        soundId: "ward-chime",
        fxKind: "sound_ripple",
        accessibleLabel: "Um tilintar agudo de diapasão de bronze vibrou sob a Arcada do Mercado ao sul.",
        prompt: "O que você percebeu sob a Arcada do Mercado?",
        options: [
          { id: "tuning-fork", label: "Um pequeno diapasão de bronze e folhas de partitura sob a arcada sul." },
          { id: "wolf-pack", label: "Lobos atravessando a muralha norte da cidade." },
          { id: "flood-gate", label: "As comportas dos aquedutos rompendo no meio da praça." },
          { id: "goblin-wagon", label: "Goblins arrastando a carroça de Alden pela esquina." },
        ],
        correctOptionId: "tuning-fork",
        dc: 13,
        revealsInteractableId: "ch10-spectres-odran-note",
        successText: "Sob a arcada você encontra o diapasão e a partitura rasgada de Odran!",
        failureText: "Os ecos do sino rachado abafam a vibração antes que você localize o ponto.",
      },
    ],
  },

  "valdoria-ch11-bronze": {
    intro:
      "Os Guardiões de Bronze silenciaram no salão intermediário. Recolham os recursos da oficina do campanário antes de subir até Mestre Odran.",
    interactables: [
      {
        id: "ch11-bronze-workshop-chest",
        label: "Arca da oficina de fundição",
        description: "Cofre de bronze onde os sineiros guardavam suprimentos de manutenção.",
        kind: "chest",
        position: { x: 14, y: 5 },
        visibility: "visible",
        reward: {
          goldPieces: 110,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Reservas da oficina do campanário",
          journalText: "Vocês recolhem 110 po e uma Poção de Curar Ferimentos Leves intacta.",
        },
      },
      {
        id: "ch11-bronze-chime-drawer",
        label: "Gaveta oculta sob o púlpito sul",
        description: "Compartimento travado sob as engrenagens junto ao muro sul.",
        kind: "clue",
        position: { x: 9, y: 10 },
        visibility: "hidden",
        searchDc: 15,
        reward: {
          goldPieces: 75,
          itemIds: ["holy-water"],
          journalTitle: "Diário técnico dos autômatos",
          journalText:
            "As notas explicam que os autômatos respondem ao toque do cetro de Odran; derrubando o sineiro ou quebrando sua linha de visão, perde-se a cadência da 13ª nota. Junto havia 75 po e Água Benta.",
        },
      },
    ],
    cues: [
      {
        id: "ch11-bronze-spring-click",
        sense: "listen",
        position: { x: 9, y: 10 },
        triggerRadiusSquares: 5,
        soundId: "pressure-plate-click",
        fxKind: "sound_ripple",
        accessibleLabel: "Uma mola de bronze destravou com um clique seco junto ao muro sul.",
        prompt: "O que você ouviu no salão de bronze?",
        options: [
          { id: "bronze-latch", label: "O clique de uma mola metálica destravando uma gaveta oculta ao sul." },
          { id: "wolf-howl", label: "Lobos uivando na estrada da clareira." },
          { id: "bat-wings", label: "Asas de morcegos ecoando no desfiladeiro." },
          { id: "wagon-axle", label: "Eixos de carroça girando na ponte." },
        ],
        correctOptionId: "bronze-latch",
        dc: 13,
        revealsInteractableId: "ch11-bronze-chime-drawer",
        successText: "Você localiza a gaveta oculta da oficina com as anotações dos autômatos!",
        failureText: "O estalo se perde nos ecos metálicos das engrenagens.",
      },
    ],
  },

  "valdoria-ch11-sineiro": {
    intro:
      "A influência sobre Odran foi quebrada sob o sino rachado. Examinem a câmara do campanário antes de decidir sobre a custódia e descer aos alicerces.",
    interactables: [
      {
        id: "ch11-sineiro-bell-coffer",
        label: "Cofre dos antigos guardiões do sino",
        description: "Relicário preservado junto ao pedestal central sob o grande sino.",
        kind: "chest",
        position: { x: 16, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 180,
          itemIds: ["potion-cure-light-wounds", "holy-water"],
          journalTitle: "Espólio consagrado dos Sineiros",
          journalText:
            "Vocês recolhem 180 po, uma Poção de Curar Ferimentos Leves e Água Benta preparados para a descida à Fenda Sob Valdória.",
        },
      },
      {
        id: "ch11-sineiro-twelve-ledger",
        label: "Registro completo dos trezentos anos",
        description: "Volume selado sob o coro sul contendo os nomes dos antigos sineiros e a fórmula exata dos doze toques.",
        kind: "clue",
        position: { x: 10, y: 11 },
        visibility: "hidden",
        searchDc: 15,
        reward: {
          goldPieces: 80,
          journalTitle: "Registro integral das doze badaladas",
          journalText:
            "O volume confirma que o abismo existia antes da cidade e sempre foi mantido selado pela contrachave e pelos doze toques — nunca treze. Junto havia 80 po.",
        },
      },
    ],
    cues: [
      {
        id: "ch11-sineiro-book-glint",
        sense: "spot",
        position: { x: 10, y: 11 },
        triggerRadiusSquares: 5,
        soundId: "ward-chime",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um fecho de bronze polido brilhou sob os arcos do coro sul.",
        prompt: "O que chamou sua atenção sob o coro sul?",
        options: [
          { id: "bronze-ledger", label: "Um volume selado com fecho de bronze polido guardado sob o coro sul." },
          { id: "spider-cocoon", label: "Um casulo gigante preso às cordas do sino." },
          { id: "cube-slime", label: "Resíduos translúcidos escorrendo pelo telhado." },
          { id: "mine-lantern", label: "Uma lanterna de cobre dos kobolds no chão." },
        ],
        correctOptionId: "bronze-ledger",
        dc: 13,
        revealsInteractableId: "ch11-sineiro-twelve-ledger",
        successText: "Você recolhe o registro completo dos trezentos anos do Campanário!",
        failureText: "O reflexo frio do sino rachado disfarça o fecho sob o coro sul.",
      },
    ],
  },

  "valdoria-ch12-shades": {
    intro:
      "As sombras do limiar foram dissipadas. Revisem o terreno dos alicerces e recolham provisões antes do confronto final com o Guardião do Abismo.",
    interactables: [
      {
        id: "ch12-shades-founders-chest",
        label: "Cofre dos fundadores de Valdória",
        description: "Arca de pedra lacrada junto às colunas do arco leste.",
        kind: "chest",
        position: { x: 14, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 190,
          itemIds: ["potion-cure-light-wounds", "holy-water"],
          journalTitle: "Reserva antiga dos fundadores",
          journalText:
            "Vocês encontram 190 po, uma Poção de Curar Ferimentos Leves e Água Benta deixadas pelos antigos construtores do sino.",
        },
      },
      {
        id: "ch12-shades-blueprint-tablet",
        label: "Tábua de bronze dos alicerces",
        description: "Placa gravada oculta sob o Arco Antigo sul mostrando a câmara final.",
        kind: "clue",
        position: { x: 9, y: 10 },
        visibility: "hidden",
        searchDc: 15,
        reward: {
          goldPieces: 85,
          journalTitle: "Planta do Coração do Abismo",
          journalText:
            "A placa mostra o Anel de Bronze elevado (estreito demais para a massa Enorme do Guardião) e os dois grandes pilares que quebram sua linha direta na caverna. Junto havia 85 po.",
        },
      },
    ],
    cues: [
      {
        id: "ch12-shades-plate-ring",
        sense: "listen",
        position: { x: 9, y: 10 },
        triggerRadiusSquares: 5,
        soundId: "ward-chime",
        fxKind: "sound_ripple",
        accessibleLabel: "Uma placa de bronze vibrou sob as pedras do Arco Antigo ao sul.",
        prompt: "O que você ouviu vibrando sob o arco sul?",
        options: [
          { id: "bronze-tablet", label: "O tinido grave de uma placa de bronze gravada sob o Arco Antigo." },
          { id: "wagon-wheel", label: "Rodas de carroça descendo a estrada da clareira." },
          { id: "river-waves", label: "Ondas do Rio Cinzento batendo contra a ponte." },
          { id: "bat-screech", label: "Guinchos de morcegos ecoando no desfiladeiro." },
        ],
        correctOptionId: "bronze-tablet",
        dc: 14,
        revealsInteractableId: "ch12-shades-blueprint-tablet",
        successText: "Você retira a tábua de bronze com a planta da câmara final!",
        failureText: "O zumbido constante da fenda encobre a vibração da placa.",
      },
    ],
  },

  "valdoria-ch12-guardian": {
    intro:
      "O Guardião do Abismo desmoronou em bronze silencioso! Examinem a câmara dos alicerces antes de alinhar as Doze Marcas com Luan.",
    interactables: [
      {
        id: "ch12-guardian-heart-reliquary",
        label: "Relicário das Doze Badaladas",
        description: "Cofre cerimonial preservado no centro dos alicerces sob o sino.",
        kind: "chest",
        position: { x: 16, y: 6 },
        visibility: "visible",
        reward: {
          goldPieces: 250,
          itemIds: ["potion-cure-light-wounds"],
          journalTitle: "Legado dos Guardiões de Valdória",
          journalText:
            "Entre placas antigas de bronze selado, vocês encontram 250 po e uma Poção de Curar Ferimentos Leves junto ao anel de alinhamento intacto.",
        },
      },
      {
        id: "ch12-guardian-first-bell-seal",
        label: "Inscrição da Primeira Vigília",
        description: "Marco oculto junto aos pilares sul trazendo os nomes dos primeiros doze guardiões.",
        kind: "clue",
        position: { x: 9, y: 12 },
        visibility: "hidden",
        searchDc: 15,
        reward: {
          goldPieces: 100,
          journalTitle: "Juramento da Primeira Vigília",
          journalText:
            "O marco traz gravado há trezentos anos: 'Doze badaladas bastam enquanto houver quem lembre por que o bronze soa.' Junto havia 100 po em moedas antigas.",
        },
      },
    ],
    cues: [
      {
        id: "ch12-guardian-seal-glow",
        sense: "spot",
        position: { x: 9, y: 12 },
        triggerRadiusSquares: 5,
        soundId: "stone-grind",
        fxKind: "silhouette_pass",
        accessibleLabel: "Um brilho dourado suave destacou uma inscrição antiga junto às comportas sul.",
        prompt: "O que chamou sua atenção na borda sul da caverna?",
        options: [
          { id: "first-vigil", label: "Um marco dourado da Primeira Vigília gravado junto à parede sul." },
          { id: "new-crack", label: "Uma nova rachadura se abrindo sob a entrada da mina." },
          { id: "spider-nest", label: "Fios de teia surgindo no teto da caverna." },
          { id: "orc-banner", label: "Um estandarte de mercenários orcs tremulando no fundo." },
        ],
        correctOptionId: "first-vigil",
        dc: 14,
        revealsInteractableId: "ch12-guardian-first-bell-seal",
        successText: "Você encontra o marco original da Primeira Vigília de Valdória!",
        failureText: "Os últimos reflexos azuis da fenda se apagam antes que você distinga a pedra.",
      },
    ],
  },
};

function findFirstWalkableNear(map: ArenaMap, preferred: Position): Position {
  const walls = new Set(map.walls);
  if (inBounds(preferred, map) && !walls.has(`${preferred.x},${preferred.y}`)) {
    return preferred;
  }
  for (let r = 1; r <= 6; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const candidate = { x: preferred.x + dx, y: preferred.y + dy };
        if (inBounds(candidate, map) && !walls.has(`${candidate.x},${candidate.y}`)) {
          return candidate;
        }
      }
    }
  }
  return { x: 1, y: 1 };
}

export function hasPostCombatExplorationSpec(encounterId: string): boolean {
  return Object.prototype.hasOwnProperty.call(POST_COMBAT_CATALOG, encounterId);
}

export function getPostCombatSpec(
  encounterId: string,
  map: ArenaMap,
): PostCombatExplorationSpec {
  const curated = POST_COMBAT_CATALOG[encounterId];
  if (curated) return curated;
  const center = findFirstWalkableNear(map, {
    x: Math.floor(map.width * 0.65),
    y: Math.floor(map.height / 2),
  });
  return {
    intro: "A área está segura. Movam seus heróis livremente para explorar e procurar pistas antes de avançar.",
    interactables: [
      {
        id: `${encounterId}-default-stash`,
        label: "Suprimentos deixados para trás",
        description: "Pequena bolsa abandonada após o combate.",
        kind: "chest",
        position: center,
        visibility: "visible",
        reward: {
          goldPieces: 15,
          journalTitle: "Saque da exploração",
          journalText: "Vocês encontram 15 po ao vasculhar o local após a batalha.",
        },
      },
    ],
    cues: [],
  };
}

export function resolveCurrentEncounterId(save: CampaignSaveV1): string {
  if (save.checkpoint?.encounterId) return save.checkpoint.encounterId;
  const chapter = getCampaignChapter(save.activeChapterId) ?? getCampaignChapter(FIRST_CHAPTER_ID)!;
  const progress = save.journeys?.[chapter.id];
  const stage = chapter.journey?.stages.find((s) => s.id === progress?.stageId);
  if (stage?.kind === "encounter" || stage?.kind === "camp") return stage.encounter.id;
  return chapter.encounter?.id ?? `${chapter.id}-encounter`;
}

export function parsePostCombatState(raw: unknown): PostCombatState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<PostCombatState>;
  if (typeof r.encounterId !== "string" || typeof r.active !== "boolean") return null;
  const secondaryEncounter = parsePostCombatSecondaryEncounter(r.secondaryEncounter);
  return {
    encounterId: r.encounterId,
    active: r.active,
    revealedInteractableIds: Array.isArray(r.revealedInteractableIds)
      ? r.revealedInteractableIds.filter((x): x is string => typeof x === "string")
      : [],
    lootedInteractableIds: Array.isArray(r.lootedInteractableIds)
      ? r.lootedInteractableIds.filter((x): x is string => typeof x === "string")
      : [],
    triggeredCueIds: Array.isArray(r.triggeredCueIds)
      ? r.triggeredCueIds.filter((x): x is string => typeof x === "string")
      : [],
    resolvedCueIds: Array.isArray(r.resolvedCueIds)
      ? r.resolvedCueIds.filter((x): x is string => typeof x === "string")
      : [],
    activeCue:
      r.activeCue &&
      typeof r.activeCue === "object" &&
      typeof r.activeCue.cueId === "string" &&
      typeof r.activeCue.occurrenceId === "string"
        ? r.activeCue
        : null,
    searchedKeys: Array.isArray(r.searchedKeys)
      ? r.searchedKeys.filter((x): x is string => typeof x === "string")
      : [],
    entries: Array.isArray(r.entries) ? r.entries.slice(-30) : [],
    seedCounter: typeof r.seedCounter === "number" && Number.isFinite(r.seedCounter) ? r.seedCounter : 0,
    ...(secondaryEncounter ? { secondaryEncounter } : {}),
  };
}

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

function heroSkillBonus(hero: CharacterBuild, skillId: string): number {
  const summary = summarizeBuild(hero);
  return summary.skills.find((s) => s.id === skillId)?.total ?? 0;
}

function nextCombatEventSeq(combat: CombatState): number {
  let max = combat.log.length - 1;
  for (let i = 0; i < combat.log.length; i += 1) {
    const seq = combat.log[i]?.seq ?? i;
    if (seq > max) max = seq;
  }
  return max + 1;
}

function rollSkillD20(save: CampaignSaveV1, postCombat: PostCombatState, salt: number): number {
  const baseSeed = (save.activeCombat?.seed ?? 1337) + postCombat.seedCounter * 97 + salt * 31;
  const rng = createRng(baseSeed);
  return rollDie(rng, 20);
}

export function buildPostCombatMarkers(
  save: CampaignSaveV1,
): BoardExplorationMarker[] {
  const pc = save.postCombat;
  const combat = save.activeCombat;
  if (!pc?.active || !combat) return [];
  const spec = getPostCombatSpec(pc.encounterId, combat.map);
  const revealed = new Set(pc.revealedInteractableIds);
  const looted = new Set(pc.lootedInteractableIds);
  return spec.interactables
    .filter((item) => revealed.has(item.id))
    .map((item) => ({
      id: item.id,
      x: item.position.x,
      y: item.position.y,
      kind: postCombatInteractableAppearance(item),
      label: postCombatInteractableLabel(item),
      looted: looted.has(item.id),
    }));
}

export function buildPostCombatLiveCue(
  activeCue: PostCombatActiveCue | null | undefined,
): EphemeralCueBroadcast | null {
  if (!activeCue) return null;
  const effect =
    activeCue.fxKind === "silhouette_pass"
      ? "silhouette_pass"
      : activeCue.fxKind === "ground_rustle"
        ? "bush_rustle"
        : "rune_glint";
  return {
    cueOccurrenceId: activeCue.occurrenceId,
    firedAt: activeCue.triggeredAtMs,
    kind:
      activeCue.fxKind === "silhouette_pass"
        ? "silhouette_pass"
        : activeCue.fxKind === "ground_rustle"
          ? "prop_twitch"
          : "glint",
    origin: activeCue.position,
    visual: {
      effect,
      from: activeCue.position,
      to:
        effect === "silhouette_pass"
          ? { x: Math.max(0, activeCue.position.x - 2), y: activeCue.position.y }
          : undefined,
      durationMs: 2200,
      opacity: 0.24,
    },
  };
}

/**
 * Constrói (ou preserva sem reiniciar) o estado de exploração pós-combate
 * automaticamente na liquidação canônica de vitória, somente quando o encontro
 * possui uma especificação legítima no catálogo curado.
 */
export function createAutoPostCombatState(
  save: CampaignSaveV1,
  encounterId: string,
  combat: CombatState,
  timestamp?: string,
): PostCombatState | undefined {
  if (combat.status !== "party_won") return undefined;
  if (!hasPostCombatExplorationSpec(encounterId)) return undefined;
  if (save.postCombat && save.postCombat.encounterId === encounterId) {
    return save.postCombat.active ? save.postCombat : { ...save.postCombat, active: true };
  }
  const spec = POST_COMBAT_CATALOG[encounterId]!;
  const visibleIds = spec.interactables
    .filter((item) => item.visibility === "visible")
    .map((item) => item.id);
  return {
    encounterId,
    active: true,
    revealedInteractableIds: visibleIds,
    lootedInteractableIds: [],
    triggeredCueIds: [],
    resolvedCueIds: [],
    activeCue: null,
    searchedKeys: [],
    entries: [
      {
        id: `intro-${encounterId}`,
        at: nowIso(timestamp),
        heroId: save.party[0]?.id ?? "party",
        heroName: "Grupo",
        kind: "info",
        text: spec.intro,
      },
    ],
    seedCounter: 1,
  };
}

export function beginPostCombatExploration(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  const combat = save.activeCombat;
  if (save.phase !== "combat" || !combat || combat.status !== "party_won") {
    throw new Error("Exploração pós-combate só fica disponível após vencer o encontro.");
  }
  if (hasBlockingPostCombatSecondaryEncounter(save)) {
    throw new Error("Encerre o combate em andamento antes de retomar a exploração.");
  }
  const encounterId = resolveCurrentEncounterId(save);
  if (!hasPostCombatExplorationSpec(encounterId)) {
    throw new Error("Este encontro não possui exploração pós-combate.");
  }
  if (save.postCombat && save.postCombat.encounterId === encounterId) {
    if (save.postCombat.active) return save;
    return {
      ...save,
      revision: save.revision + 1,
      updatedAt: nowIso(timestamp),
      postCombat: { ...save.postCombat, active: true },
    };
  }
  const postCombat = createAutoPostCombatState(save, encounterId, combat, timestamp)!;
  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: nowIso(timestamp),
    postCombat,
  };
}

export function getMatchingActiveCue(
  save: CampaignSaveV1,
  sense: PostCombatSense,
  nowMs = Date.now(),
): { spec: PostCombatCueSpec; active: PostCombatActiveCue } | null {
  const pc = save.postCombat;
  const combat = save.activeCombat;
  if (!pc?.active || !pc.activeCue || !combat) return null;
  if (nowMs > pc.activeCue.expiresAtMs) return null;
  if (pc.resolvedCueIds.includes(pc.activeCue.cueId)) return null;
  const spec = getPostCombatSpec(pc.encounterId, combat.map).cues.find(
    (c) => c.id === pc.activeCue!.cueId,
  );
  if (!spec) return null;
  if (spec.sense !== "mixed" && spec.sense !== sense) return null;
  return { spec, active: pc.activeCue };
}

export type PostCombatQuizChoice = { id: string; label: string };

/** Deterministic Fisher–Yates, independent of combat RNG and of the answer key.
 * The occurrence ID is persisted and shared by solo/Coop viewers (whose combat seed may be redacted).
 * Project only choice IDs and labels; never add a correctness flag or expose the spec itself.
 */
export function orderPostCombatQuizChoices(
  options: readonly PostCombatQuizChoice[],
  occurrenceId: string,
): PostCombatQuizChoice[] {
  let seed = 0x811c9dc5;
  for (const character of `post-combat-quiz:${occurrenceId}`) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 0x01000193);
  }
  const rng = createRng(seed >>> 0);
  const ordered = options.map(({id,label}) => ({id,label}));
  for (let i = ordered.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [ordered[i], ordered[j]] = [ordered[j]!, ordered[i]!];
  }
  return ordered;
}

export function getPostCombatQuizForViewer(save: CampaignSaveV1, sense: PostCombatSense, nowMs = Date.now()): {
  occurrenceId: string;
  prompt: string;
  choices: PostCombatQuizChoice[];
} | null {
  const matching = getMatchingActiveCue(save, sense, nowMs);
  if (!matching) return null;
  return {
    occurrenceId: matching.active.occurrenceId,
    prompt: matching.spec.prompt,
    choices: orderPostCombatQuizChoices(matching.spec.options, matching.active.occurrenceId),
  };
}

/** Explicit Coop viewer allowlist: even future/internal cue data stays on the authority. */
export function projectPostCombatForViewer(state: PostCombatState): PostCombatState {
  const cue = state.activeCue;
  const secondaryEncounter = projectPostCombatSecondaryForViewer(state.secondaryEncounter);
  return {
    encounterId: state.encounterId, active: state.active,
    revealedInteractableIds: [...state.revealedInteractableIds], lootedInteractableIds: [...state.lootedInteractableIds],
    triggeredCueIds: [...state.triggeredCueIds], resolvedCueIds: [...state.resolvedCueIds], searchedKeys: [...state.searchedKeys],
    activeCue: cue && cue.position && Number.isFinite(cue.position.x) && Number.isFinite(cue.position.y) ? {
      cueId: cue.cueId, occurrenceId: cue.occurrenceId, triggeredAtMs: cue.triggeredAtMs,
      expiresAtMs: cue.expiresAtMs, soundId: cue.soundId, fxKind: cue.fxKind,
      position: {x:cue.position.x,y:cue.position.y},
    } : null,
    entries: state.entries.map(({id, at, heroId, heroName, kind, text, roll}) => ({
      id, at, heroId, heroName, kind, text,
      ...(roll ? {roll:{skillName:roll.skillName,d20:roll.d20,bonus:roll.bonus,total:roll.total,dc:roll.dc,success:roll.success}} : {}),
    })),
    seedCounter: state.seedCounter,
    ...(secondaryEncounter ? { secondaryEncounter } : {}),
  };
}

export function moveHeroInPostCombat(
  save: CampaignSaveV1,
  heroId: string,
  destination: Position,
  nowMs = Date.now(),
  timestamp?: string,
): CampaignSaveV1 {
  const combat = save.activeCombat;
  const pc = save.postCombat;
  if (save.phase !== "combat" || !combat || combat.status !== "party_won" || !pc?.active) {
    throw new Error("Exploração pós-combate não está ativa.");
  }
  const unit = combat.combatants.find((c) => c.id === heroId && c.team === "party");
  if (!unit) throw new Error("Herói não encontrado no tabuleiro.");
  if (!inBounds(destination, combat.map)) throw new Error("Posição fora do mapa.");
  if (unit.position.x === destination.x && unit.position.y === destination.y) return save;

  const blocked = occupiedTerrainKeys(combat, heroId);
  const path = findPath(unit.position, destination, combat.map, blocked, 400);
  if (!path || path.length < 2) {
    throw new Error("Destino bloqueado.");
  }

  const nextCombat: CombatState = {
    ...combat,
    combatants: combat.combatants.map((c) =>
      c.id === heroId ? { ...c, position: { ...destination } } : c,
    ),
    lastMove: { actorId: heroId, path },
  };
  const nextVision = save.activeCombatVision
    ? syncCampaignCombatVision(save.activeCombatVision, nextCombat)
    : save.activeCombatVision;

  const spec = getPostCombatSpec(pc.encounterId, nextCombat.map);
  let nextActiveCue = pc.activeCue && nowMs <= pc.activeCue.expiresAtMs ? pc.activeCue : null;
  const nextTriggered = [...pc.triggeredCueIds];

  // Verifica se o herói entrou no raio de algum estímulo sensorial ainda não disparado
  if (!nextActiveCue) {
    for (const cue of spec.cues) {
      if (nextTriggered.includes(cue.id) || pc.resolvedCueIds.includes(cue.id)) continue;
      const dist = chebyshevSquares(destination, cue.position);
      if (dist <= cue.triggerRadiusSquares) {
        nextTriggered.push(cue.id);
        nextActiveCue = {
          cueId: cue.id,
          occurrenceId: `${cue.id}:${pc.seedCounter + 1}:${nowMs}`,
          triggeredAtMs: nowMs,
          expiresAtMs: nowMs + CUE_WINDOW_MS,
          soundId: cue.soundId,
          fxKind: cue.fxKind,
          position: cue.position,
        };
        break;
      }
    }
  }

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: nowIso(timestamp),
    activeCombat: nextCombat,
    activeCombatVision: nextVision,
    postCombat: {
      ...pc,
      triggeredCueIds: nextTriggered,
      activeCue: nextActiveCue,
      seedCounter: pc.seedCounter + 1,
    },
  };
}

export function reactToPostCombatSense(
  save: CampaignSaveV1,
  heroId: string,
  sense: PostCombatSense,
  choiceId?: string,
  nowMs = Date.now(),
  timestamp?: string,
): CampaignSaveV1 {
  const combat = save.activeCombat;
  const pc = save.postCombat;
  if (save.phase !== "combat" || !combat || combat.status !== "party_won" || !pc?.active) {
    throw new Error("Exploração pós-combate não está ativa.");
  }
  const hero = save.party.find((h) => h.id === heroId);
  if (!hero) throw new Error("Herói não encontrado.");

  const at = nowIso(timestamp);
  const matching = getMatchingActiveCue(save, sense, nowMs);
  if (!matching) {
    const neutral =
      sense === "listen"
        ? `${hero.name} apura os ouvidos, mas só escuta o eco silencioso da masmorra.`
        : `${hero.name} varre as sombras com o olhar, mas nada fora do comum se revela.`;
    return {
      ...save,
      revision: save.revision + 1,
      updatedAt: at,
      postCombat: {
        ...pc,
        entries: [
          ...pc.entries.slice(-24),
          {
            id: `sense-none-${pc.seedCounter + 1}`,
            at,
            heroId: hero.id,
            heroName: hero.name,
            kind: "cue",
            text: neutral,
          },
        ],
        seedCounter: pc.seedCounter + 1,
      },
    };
  }

  const { spec } = matching;
  const resolved = [...pc.resolvedCueIds, spec.id];
  if (!choiceId || choiceId !== spec.correctOptionId) {
    return {
      ...save,
      revision: save.revision + 1,
      updatedAt: at,
      postCombat: {
        ...pc,
        activeCue: null,
        resolvedCueIds: resolved,
        entries: [
          ...pc.entries.slice(-24),
          {
            id: `sense-miss-${pc.seedCounter + 1}`,
            at,
            heroId: hero.id,
            heroName: hero.name,
            kind: "cue",
            text: `${hero.name} tenta confirmar o sinal, mas a impressão se perde antes de identificar a origem.`,
          },
        ],
        seedCounter: pc.seedCounter + 1,
      },
    };
  }

  const d20 = rollSkillD20(save, pc, sense === "listen" ? 11 : 17);
  const bonus = heroSkillBonus(hero, sense);
  const total = d20 + bonus;
  const success = total >= spec.dc;
  const skillName = SKILL_NAMES[sense] ?? sense;
  const revealed =
    success &&
    spec.revealsInteractableId &&
    !pc.revealedInteractableIds.includes(spec.revealsInteractableId)
      ? [...pc.revealedInteractableIds, spec.revealsInteractableId]
      : pc.revealedInteractableIds;

  const outcomeText = success ? spec.successText : spec.failureText;
  const sign = bonus >= 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
  const logMsg = `${hero.name} testa ${skillName}: d20 ${d20} ${sign} = ${total} vs CD ${spec.dc} — ${outcomeText}`;

  const nextCombat: CombatState = {
    ...combat,
    log: [
      ...combat.log,
      {
        seq: nextCombatEventSeq(combat),
        type: "info",
        tag: "save",
        actorId: hero.id,
        dice: [{ sides: 20, value: d20 }],
        bonus,
        total,
        dc: spec.dc,
        message: logMsg,
      },
    ],
  };

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: at,
    activeCombat: nextCombat,
    postCombat: {
      ...pc,
      activeCue: null,
      resolvedCueIds: resolved,
      revealedInteractableIds: revealed,
      entries: [
        ...pc.entries.slice(-24),
        {
          id: `sense-${pc.seedCounter + 1}`,
          at,
          heroId: hero.id,
          heroName: hero.name,
          kind: "cue",
          text: outcomeText,
          roll: { skillName, d20, bonus, total, dc: spec.dc, success },
        },
      ],
      seedCounter: pc.seedCounter + 1,
    },
  };
}

export function searchAreaInPostCombat(
  save: CampaignSaveV1,
  heroId: string,
  timestamp?: string,
): CampaignSaveV1 {
  const combat = save.activeCombat;
  const pc = save.postCombat;
  if (save.phase !== "combat" || !combat || combat.status !== "party_won" || !pc?.active) {
    throw new Error("Exploração pós-combate não está ativa.");
  }
  const hero = save.party.find((h) => h.id === heroId);
  const unit = combat.combatants.find((c) => c.id === heroId && c.team === "party");
  if (!hero || !unit) throw new Error("Herói não encontrado.");

  const at = nowIso(timestamp);
  const spec = getPostCombatSpec(pc.encounterId, combat.map);
  const nearbyHidden = spec.interactables.filter(
    (item) =>
      !pc.revealedInteractableIds.includes(item.id) &&
      chebyshevSquares(unit.position, item.position) <= 3,
  );

  const cellKey = `${hero.id}:cell:${Math.floor(unit.position.x / 3)},${Math.floor(unit.position.y / 3)}`;
  const targetKey =
    nearbyHidden.length > 0
      ? `${hero.id}:${nearbyHidden.map((i) => i.id).sort().join(",")}`
      : cellKey;

  if (pc.searchedKeys.includes(targetKey)) {
    return {
      ...save,
      revision: save.revision + 1,
      updatedAt: at,
      postCombat: {
        ...pc,
        entries: [
          ...pc.entries.slice(-24),
          {
            id: `search-dup-${pc.seedCounter + 1}`,
            at,
            heroId: hero.id,
            heroName: hero.name,
            kind: "search",
            text: `${hero.name} já vasculhou este trecho. Caminhe para outra parte da sala ou tente com outro aliado.`,
          },
        ],
        seedCounter: pc.seedCounter + 1,
      },
    };
  }

  const d20 = rollSkillD20(save, pc, 23);
  const bonus = heroSkillBonus(hero, "search");
  const total = d20 + bonus;
  const dc = nearbyHidden.length > 0 ? Math.min(...nearbyHidden.map((i) => i.searchDc ?? 12)) : 12;
  const found = nearbyHidden.filter((item) => total >= (item.searchDc ?? 12));
  const success = found.length > 0;
  const revealed = [...pc.revealedInteractableIds, ...found.map((item) => item.id)];

  const outcomeText =
    found.length > 0
      ? `${hero.name} encontrou: ${found.map((f) => f.label).join(", ")}!`
      : nearbyHidden.length > 0
        ? `${hero.name} vasculhou o trecho mas não encontrou nada oculto aqui.`
        : `${hero.name} vasculhou ao redor; não há compartimentos escondidos neste ponto.`;

  const sign = bonus >= 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
  const nextCombat: CombatState = {
    ...combat,
    log: [
      ...combat.log,
      {
        seq: nextCombatEventSeq(combat),
        type: "info",
        actorId: hero.id,
        dice: [{ sides: 20, value: d20 }],
        bonus,
        total,
        dc,
        message: `${hero.name} usa Procurar: d20 ${d20} ${sign} = ${total} — ${outcomeText}`,
      },
    ],
  };

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: at,
    activeCombat: nextCombat,
    postCombat: {
      ...pc,
      revealedInteractableIds: revealed,
      searchedKeys: [...new Set([...pc.searchedKeys, targetKey, cellKey])],
      entries: [
        ...pc.entries.slice(-24),
        {
          id: `search-${pc.seedCounter + 1}`,
          at,
          heroId: hero.id,
          heroName: hero.name,
          kind: "search",
          text: outcomeText,
          roll: { skillName: SKILL_NAMES.search!, d20, bonus, total, dc, success },
        },
      ],
      seedCounter: pc.seedCounter + 1,
    },
  };
}

export function interactInPostCombat(
  save: CampaignSaveV1,
  heroId: string,
  interactableId: string,
  timestamp?: string,
  options?: { interactiveRolls?: InteractiveRollConfig },
): CampaignSaveV1 {
  const combat = save.activeCombat;
  const pc = save.postCombat;
  if (
    save.phase !== "combat" ||
    !combat ||
    combat.status !== "party_won" ||
    !pc?.active ||
    hasBlockingPostCombatSecondaryEncounter(save)
  ) {
    throw new Error("Exploração pós-combate não está ativa.");
  }
  const hero = save.party.find((h) => h.id === heroId);
  const unit = combat.combatants.find((c) => c.id === heroId && c.team === "party");
  if (!hero || !unit) throw new Error("Herói não encontrado.");

  const spec = getPostCombatSpec(pc.encounterId, combat.map);
  const target = spec.interactables.find((item) => item.id === interactableId);
  if (!target || !pc.revealedInteractableIds.includes(target.id)) {
    throw new Error("Objeto não encontrado ou ainda oculto.");
  }
  if (pc.lootedInteractableIds.includes(target.id)) {
    return save;
  }
  // Transição atômica do Cofre do Pedágio (Cap. 5) ANTES do ramo genérico de saque
  if (isCh05StrongboxMimicTrigger(pc.encounterId, target.id)) {
    return triggerStrongboxMimicEncounter(save, heroId, target.position, timestamp, options);
  }
  if (chebyshevSquares(unit.position, target.position) > 2) {
    throw new Error("Aproxime-se para inspecionar este objeto.");
  }

  const at = nowIso(timestamp);
  let rollSummary: PostCombatEntry["roll"] | undefined;
  let nextCombat = combat;

  if (target.unlockCheck) {
    const check = target.unlockCheck;
    const d20 = rollSkillD20(save, pc, 37);
    const bonus = heroSkillBonus(hero, check.skillId);
    const total = d20 + bonus;
    const success = total >= check.dc;
    const skillName = SKILL_NAMES[check.skillId] ?? check.label;
    rollSummary = { skillName, d20, bonus, total, dc: check.dc, success };
    const sign = bonus >= 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
    nextCombat = {
      ...combat,
      log: [
        ...combat.log,
        {
          seq: nextCombatEventSeq(combat),
          type: "info",
          actorId: hero.id,
          dice: [{ sides: 20, value: d20 }],
          bonus,
          total,
          dc: check.dc,
          message: `${hero.name} tenta ${check.label} (${skillName}): d20 ${d20} ${sign} = ${total} vs CD ${check.dc} — ${success ? "sucesso!" : "não abriu."}`,
        },
      ],
    };
    if (!success) {
      return {
        ...save,
        revision: save.revision + 1,
        updatedAt: at,
        activeCombat: nextCombat,
        postCombat: {
          ...pc,
          entries: [
            ...pc.entries.slice(-24),
            {
              id: `interact-fail-${pc.seedCounter + 1}`,
              at,
              heroId: hero.id,
              heroName: hero.name,
              kind: "interact",
              text: `${hero.name} não conseguiu abrir ${target.label}. Tente novamente ou com outro aliado.`,
              roll: rollSummary,
            },
          ],
          seedCounter: pc.seedCounter + 1,
        },
      };
    }
  }

  // Recompensa idempotente aplicada à ficha do herói
  const gp = target.reward.goldPieces ?? 0;
  const itemIds = target.reward.itemIds ?? [];
  const nextParty = save.party.map((member) => {
    if (member.id !== hero.id) return member;
    return {
      ...member,
      goldCp: (member.goldCp ?? 0) + gp * 100,
      bag: [...(member.bag ?? []), ...itemIds],
    };
  });

  const parts: string[] = [];
  if (gp > 0) parts.push(`+${gp} po`);
  for (const id of itemIds) {
    parts.push(getCatalogItem(id)?.name ?? id);
  }
  const rewardSummary =
    target.reward.journalText ??
    `${hero.name} investigou ${target.label}${parts.length ? ` (${parts.join(" · ")})` : ""}.`;

  nextCombat = {
    ...nextCombat,
    log: [
      ...nextCombat.log,
      {
        seq: nextCombatEventSeq(nextCombat),
        type: "info",
        actorId: hero.id,
        message: `${hero.name} examinou ${target.label}: ${rewardSummary}`,
      },
    ],
  };

  return {
    ...save,
    revision: save.revision + 1,
    updatedAt: at,
    party: nextParty,
    activeCombat: nextCombat,
    postCombat: {
      ...pc,
      lootedInteractableIds: [...pc.lootedInteractableIds, target.id],
      entries: [
        ...pc.entries.slice(-24),
        {
          id: `interact-${pc.seedCounter + 1}`,
          at,
          heroId: hero.id,
          heroName: hero.name,
          kind: "interact",
          text: rewardSummary,
          roll: rollSummary,
        },
      ],
      seedCounter: pc.seedCounter + 1,
    },
  };
}
