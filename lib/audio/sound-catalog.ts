export type SoundCategoryId =
  | "forest"
  | "creatures"
  | "dungeon"
  | "traps"
  | "weather"
  | "magic"
  | "village";

export type SoundLayer = "ambience" | "perception" | "impact";

export type SynthProfile =
  | "twig-snap"
  | "leaves-steps"
  | "mud-steps"
  | "bush-rustle"
  | "owl-hoot"
  | "fire-pop"
  | "wolf-howl"
  | "pack-howl"
  | "low-growl"
  | "heavy-roar"
  | "dragon-roar"
  | "goblin-chatter"
  | "heavy-wings"
  | "claws-stone"
  | "bones-rattle"
  | "chains-drag"
  | "chains-rattle"
  | "wood-creak"
  | "stone-grind"
  | "iron-gate"
  | "rats-skitter"
  | "metal-echo"
  | "plate-click"
  | "rope-snap"
  | "arrow-whiz"
  | "chest-creak"
  | "coins-jingle"
  | "blade-draw"
  | "glass-shatter"
  | "thunder-far"
  | "thunder-close"
  | "rockslide"
  | "dark-bell"
  | "whispers"
  | "arcane-hum"
  | "spell-spark"
  | "ghost-wind"
  | "ward-chime"
  | "mugs-clink"
  | "wagon-hooves"
  | "alarm-bell"
  | "door-slam"
  | "loop-campfire"
  | "loop-night-forest"
  | "loop-dungeon-drip"
  | "loop-rain-light"
  | "loop-storm-wind"
  | "loop-tavern";

export interface SoundCatalogEntry {
  id: string;
  name: string;
  category: SoundCategoryId;
  layer: SoundLayer;
  /** Short stimulus description shown in perception confirmation choices (never spoils the hidden monster). */
  stimulusChoiceLabel: string;
  /** Short summary shown in the GM soundboard. */
  gmHint: string;
  /** Default Listen DC when fired as a perception stimulus. */
  defaultListenDc?: number;
  /** Relative path under public/ when a real recording is added (e.g. /audio/cues/chains-drag.mp3). */
  audioPath: string;
  /** Built-in WebAudio synthesis profile used automatically when the MP3/OGG file is not present yet. */
  synth: SynthProfile;
  /** Default pinned in the camp clearing preset. */
  campFavorite?: boolean;
  /** Accessible caption used ONLY when player enables opt-in ambient captions. */
  accessibleAmbientText: string;
  successNarrative: string;
  failureNarrative: string;
  keywords: string[];
}

export const SOUND_CATEGORIES: ReadonlyArray<{ id: SoundCategoryId; label: string }> = [
  { id: "forest", label: "Floresta" },
  { id: "creatures", label: "Criaturas" },
  { id: "dungeon", label: "Masmorra" },
  { id: "traps", label: "Armadilhas" },
  { id: "weather", label: "Clima" },
  { id: "magic", label: "Magia" },
  { id: "village", label: "Vila" },
];

function entry(
  spec: Omit<SoundCatalogEntry, "audioPath">,
): SoundCatalogEntry {
  return {
    ...spec,
    audioPath: `/audio/cues/${spec.id}.mp3`,
  };
}

export const SOUND_CATALOG: readonly SoundCatalogEntry[] = [
  // =========================================================================
  // 1. Floresta & Acampamento (8)
  // =========================================================================
  entry({
    id: "campfire-loop",
    name: "Fogueira crepitando",
    category: "forest",
    layer: "ambience",
    stimulusChoiceLabel: "Crepitar contínuo da fogueira",
    gmHint: "Loop quente de chamas e brasas no acampamento",
    synth: "loop-campfire",
    campFavorite: true,
    accessibleAmbientText: "A fogueira crepita suavemente no centro da clareira.",
    successNarrative: "Apenas a lenha cedendo ao calor das brasas.",
    failureNarrative: "O estalo se mistura ao calor constante da fogueira.",
    keywords: ["fogueira", "fogo", "acampamento", "brasa", "loop", "ambiente"],
  }),
  entry({
    id: "night-forest-loop",
    name: "Noite na floresta",
    category: "forest",
    layer: "ambience",
    stimulusChoiceLabel: "Grilos e brisa noturna nas copas",
    gmHint: "Loop noturno de grilos e vento leve",
    synth: "loop-night-forest",
    campFavorite: true,
    accessibleAmbientText: "Grilos e uma brisa baixa ecoam entre as árvores escuras.",
    successNarrative: "Os insetos diminuem o ritmo por um instante, como se algo os perturbasse.",
    failureNarrative: "A noite segue seu coro habitual de grilos e folhagem.",
    keywords: ["noite", "floresta", "grilos", "mata", "brisa", "loop", "ambiente"],
  }),
  entry({
    id: "twig-snap",
    name: "Estalo de galho quebrado",
    category: "forest",
    layer: "perception",
    stimulusChoiceLabel: "Um galho seco estalando sob peso",
    gmHint: "Som seco na mata · clássico de emboscada",
    defaultListenDc: 12,
    synth: "twig-snap",
    campFavorite: true,
    accessibleAmbientText: "Um galho seco estala discretamente na orla da mata.",
    successNarrative:
      "Você distingue o peso de passos contidos entre as árvores — algo se aproxima devagar pela borda.",
    failureNarrative:
      "Você força os ouvidos em direção à escuridão, mas o vento e a fogueira encobrem a origem exata.",
    keywords: ["galho", "estalo", "quebrado", "madeira", "mata", "emboscada"],
  }),
  entry({
    id: "footsteps-dry-leaves",
    name: "Caminhar nas folhas secas",
    category: "forest",
    layer: "perception",
    stimulusChoiceLabel: "Passos suaves sobre folhas secas",
    gmHint: "Cadência cautelosa em folhagem seca",
    defaultListenDc: 12,
    synth: "leaves-steps",
    campFavorite: true,
    accessibleAmbientText: "Folhas secas rangem em passos cadenciados fora da luz.",
    successNarrative:
      "Não é um animal pequeno: o ritmo dos passos indica alguém contornando o perímetro em silêncio.",
    failureNarrative:
      "O farfalhar para abruptamente; não dá para ter certeza de onde veio ou se foi só o vento.",
    keywords: ["folhas", "secas", "passos", "caminhar", "andar", "furtivo"],
  }),
  entry({
    id: "footsteps-mud",
    name: "Passos na lama / barro",
    category: "forest",
    layer: "perception",
    stimulusChoiceLabel: "Passos pesados chapinhando na lama",
    gmHint: "Trilha molhada, brejo ou canal do moinho",
    defaultListenDc: 11,
    synth: "mud-steps",
    accessibleAmbientText: "Algo pisa devagar no solo encharcado próximo à trilha.",
    successNarrative:
      "Pelo peso dos passos na lama, mais de uma criatura avança pela beira do caminho.",
    failureNarrative:
      "A umidade abafa o ritmo dos passos antes que você identifique quantos são.",
    keywords: ["lama", "barro", "passos", "pantano", "trilha", "molhado"],
  }),
  entry({
    id: "bush-rustle",
    name: "Arbusto sendo afastado",
    category: "forest",
    layer: "perception",
    stimulusChoiceLabel: "Galhos e arbustos se mexendo com força",
    gmHint: "Folhagem abrindo na borda da clareira",
    defaultListenDc: 13,
    synth: "bush-rustle",
    campFavorite: true,
    accessibleAmbientText: "Folhas e ramos se agitam brevemente na borda da clareira.",
    successNarrative:
      "O movimento vai contra o vento: há algo agachado espreitando por trás da vegetação.",
    failureNarrative:
      "A folhagem volta a ficar imóvel; pode ter sido apenas uma rajada ou bicho pequeno.",
    keywords: ["arbusto", "folhagem", "mato", "galhos", "espreitar"],
  }),
  entry({
    id: "owl-hoot",
    name: "Coruja noturna distante",
    category: "forest",
    layer: "impact",
    stimulusChoiceLabel: "Pio grave de coruja na copa das árvores",
    gmHint: "Quebra de silêncio ou falso alarme natural",
    defaultListenDc: 10,
    synth: "owl-hoot",
    accessibleAmbientText: "Uma coruja pia ao longe no alto da floresta.",
    successNarrative:
      "O pio vem de uma árvore alta; em seguida, a ave levanta voo assustada por algo no chão.",
    failureNarrative: "Apenas o chamado solitário de uma coruja cortando a madrugada.",
    keywords: ["coruja", "ave", "noite", "pio", "falso alarme"],
  }),
  entry({
    id: "fire-pop",
    name: "Estalo de brasa na fogueira",
    category: "forest",
    layer: "impact",
    stimulusChoiceLabel: "Estalo agudo de lenha rachando no fogo",
    gmHint: "Tensão natural / falso alarme junto à fogueira",
    defaultListenDc: 10,
    synth: "fire-pop",
    accessibleAmbientText: "Uma tora estala alto na fogueira, soltando faíscas.",
    successNarrative: "É apenas resina estourando na lenha — nada fora do fogo.",
    failureNarrative: "O susto momentâneo faz todos olharem para as faíscas subindo.",
    keywords: ["brasa", "lenha", "fogueira", "estalo", "faisca"],
  }),

  // =========================================================================
  // 2. Criaturas & Ameaças (9)
  // =========================================================================
  entry({
    id: "wolf-howl-distant",
    name: "Uivo de lobo ao longe",
    category: "creatures",
    layer: "impact",
    stimulusChoiceLabel: "Um uivo longo e melancólico ao longe",
    gmHint: "Caçada noturna se aproximando do acampamento",
    defaultListenDc: 10,
    synth: "wolf-howl",
    campFavorite: true,
    accessibleAmbientText: "Um uivo de lobo rasga o silêncio distante da floresta.",
    successNarrative:
      "Pelo eco nas colinas, o uivo veio do norte — e não está tão longe quanto pareceu.",
    failureNarrative: "O uivo reverbera entre as árvores, difícil de precisar a direção exata.",
    keywords: ["uivo", "lobo", "uivos", "ouvios", "noite", "matilha", "fera"],
  }),
  entry({
    id: "wolf-pack-howl",
    name: "Matilha uivando em resposta",
    category: "creatures",
    layer: "impact",
    stimulusChoiceLabel: "Vários uivos respondendo de direções diferentes",
    gmHint: "Escalonamento de cerco na floresta",
    defaultListenDc: 10,
    synth: "pack-howl",
    accessibleAmbientText: "Múltiplos uivos respondem uns aos outros ao redor da mata.",
    successNarrative:
      "São pelo menos três ou quatro vozes distintas se coordenando de dois lados da clareira.",
    failureNarrative: "Os uivos se sobrepõem na escuridão, dando a impressão de cerco.",
    keywords: ["matilha", "uivo", "uivos", "lobos", "cerco", "caçada"],
  }),
  entry({
    id: "beast-growl-low",
    name: "Rosnado baixo no escuro",
    category: "creatures",
    layer: "perception",
    stimulusChoiceLabel: "Um rosnado gutural e contido bem próximo",
    gmHint: "Predador já na borda da clareira",
    defaultListenDc: 11,
    synth: "low-growl",
    campFavorite: true,
    accessibleAmbientText: "Um rosnado baixo e tenso vibra perto da orla escura.",
    successNarrative:
      "O som é grave e próximo demais: uma fera grande está agachada pronta para saltar.",
    failureNarrative:
      "A vibração grave morre no ar; você sabe que há algo ali, mas não distingue a distância exata.",
    keywords: ["rosnado", "fera", "lobo", "urso", "escuro", "ameaca"],
  }),
  entry({
    id: "monster-roar-heavy",
    name: "Rugido de monstro grande",
    category: "creatures",
    layer: "impact",
    stimulusChoiceLabel: "Um rugido poderoso sacudindo o ambiente",
    gmHint: "Chefe, urso-coruja, ogro ou criatura alfa",
    defaultListenDc: 10,
    synth: "heavy-roar",
    campFavorite: true,
    accessibleAmbientText: "Um rugido cavernoso e feroz ecoa com força impressionante.",
    successNarrative:
      "A potência do pulmão denuncia uma criatura grande aproximando-se em passo pesado.",
    failureNarrative: "O rugido enche o ar e faz até a mata ao redor emudecer.",
    keywords: ["rugido", "rugidos", "monstro", "chefe", "ogro", "besta", "urso"],
  }),
  entry({
    id: "dragon-roar",
    name: "Rugido dracônico",
    category: "creatures",
    layer: "impact",
    stimulusChoiceLabel: "Um rugido metálico e ancestral de dragão",
    gmHint: "Aparição épica ou ameaça nos céus",
    defaultListenDc: 10,
    synth: "dragon-roar",
    accessibleAmbientText: "Um rugido colossal e vibrante atravessa o céu como trovão.",
    successNarrative:
      "O rugido vem do alto, acompanhado do deslocamento de ar de asas imensas.",
    failureNarrative: "O bramido colossal paralisa os sons da natureza por longos segundos.",
    keywords: ["dragao", "rugido", "rugidos", "epico", "chefe", "fogo"],
  }),
  entry({
    id: "goblin-snicker",
    name: "Guincho / risada de goblin",
    category: "creatures",
    layer: "perception",
    stimulusChoiceLabel: "Um chiado agudo e abafado, quase uma risadinha",
    gmHint: "Emboscada de goblins ou kobolds escondidos",
    defaultListenDc: 12,
    synth: "goblin-chatter",
    accessibleAmbientText: "Um guincho abafado e nervoso escapa de trás das pedras.",
    successNarrative:
      "Você reconhece a cadência de goblins ou kobolds sussurrando sinais entre si.",
    failureNarrative:
      "O ruído agudo some rápido demais para saber se era bicho ou humanoide.",
    keywords: ["goblin", "kobold", "risada", "guincho", "emboscada", "sussurro"],
  }),
  entry({
    id: "heavy-wings",
    name: "Bater de asas pesadas",
    category: "creatures",
    layer: "perception",
    stimulusChoiceLabel: "Batidas densas de asas cortando o ar acima",
    gmHint: "Criatura alada sobrevoando o grupo",
    defaultListenDc: 11,
    synth: "heavy-wings",
    accessibleAmbientText: "Um bater de asas largo e grave passa acima das copas.",
    successNarrative:
      "Algo grande circula sobre a clareira, diminuindo a altitude a cada volta.",
    failureNarrative:
      "Uma rajada estranha agita as folhas no alto, mas o céu escuro não revela a silhueta.",
    keywords: ["asas", "voo", "morcego", "dragao", "harpia", "ceu"],
  }),
  entry({
    id: "claws-stone",
    name: "Garras arranhando pedra",
    category: "creatures",
    layer: "perception",
    stimulusChoiceLabel: "Arranhões secos e ritmados contra rocha",
    gmHint: "Carniçal ou fera espreitando corredor",
    defaultListenDc: 13,
    synth: "claws-stone",
    accessibleAmbientText: "Algo afiado raspa lentamente contra a superfície de pedra.",
    successNarrative:
      "São garras se apoiando na curva do corredor — a criatura está se preparando para avançar.",
    failureNarrative:
      "O chiado na pedra ecoa demais para saber de qual parede partiu.",
    keywords: ["garras", "arranhar", "pedra", "carnical", "ghoul", "cripta"],
  }),
  entry({
    id: "skeleton-rattle",
    name: "Ossos chacoalhando",
    category: "creatures",
    layer: "perception",
    stimulusChoiceLabel: "Estalos secos e ocos, como ossos se chocando",
    gmHint: "Esqueletos se erguendo no escuro",
    defaultListenDc: 12,
    synth: "bones-rattle",
    accessibleAmbientText: "Um chacoalhar seco de ossos ecoa no fundo da sala.",
    successNarrative:
      "O som é inconfundível: vários esqueletos estão se levantando entre as colunas.",
    failureNarrative:
      "Estalos secos ecoam na escuridão sem revelar quantas figuras se movem.",
    keywords: ["ossos", "esqueleto", "morto-vivo", "cripta", "chacoalhar"],
  }),

  // =========================================================================
  // 3. Masmorra, Cripta & Subterrâneo (8)
  // =========================================================================
  entry({
    id: "dungeon-drip-loop",
    name: "Goteira ecoando na pedra",
    category: "dungeon",
    layer: "ambience",
    stimulusChoiceLabel: "Gotejamento ritmado ecoando em caverna",
    gmHint: "Loop subterrâneo de minas, grutas e criptas",
    synth: "loop-dungeon-drip",
    accessibleAmbientText: "Gotas de água caem e ecoam lentamente na pedra úmida.",
    successNarrative: "Apenas infiltração constante no teto da galeria.",
    failureNarrative: "O eco das gotas mascara sons mais distantes.",
    keywords: ["goteira", "agua", "caverna", "masmorra", "cripta", "loop", "ambiente"],
  }),
  entry({
    id: "chains-drag",
    name: "Correntes pesadas arrastando",
    category: "dungeon",
    layer: "perception",
    stimulusChoiceLabel: "Elos pesados de corrente arrastando no chão",
    gmHint: "Prisioneiros, guardas ou morto-vivo acorrentado",
    defaultListenDc: 11,
    synth: "chains-drag",
    campFavorite: true,
    accessibleAmbientText: "Correntes de ferro pesadas arrastam devagar pelo chão de pedra.",
    successNarrative:
      "O arrasto é lento e regular, vindo do corredor adiante — alguém (ou algo) acorrentado está em movimento.",
    failureNarrative:
      "O som metálico se perde nos ecos das paredes sem entregar a distância exata.",
    keywords: ["correntes", "corrente", "ferro", "arrastar", "masmorra", "prisao", "minas"],
  }),
  entry({
    id: "chains-rattle",
    name: "Correntes chacoalhando",
    category: "dungeon",
    layer: "perception",
    stimulusChoiceLabel: "Um tranco súbito de correntes metálicas",
    gmHint: "Movimento brusco de algemas ou corrente suspensa",
    defaultListenDc: 12,
    synth: "chains-rattle",
    accessibleAmbientText: "Correntes metálicas chacoalham bruscamente na penumbra.",
    successNarrative:
      "O esticão seco veio da lateral — algo preso acabou de reagir à presença do grupo.",
    failureNarrative:
      "Os elos tilintam e silenciam antes que você consiga localizar a cela ou gancho.",
    keywords: ["correntes", "corrente", "chacoalhar", "algemas", "metal", "cela"],
  }),
  entry({
    id: "door-wood-creak",
    name: "Porta pesada rangendo",
    category: "dungeon",
    layer: "perception",
    stimulusChoiceLabel: "Dobradiças antigas rangendo ao abrir",
    gmHint: "Porta de madeira se movendo devagar",
    defaultListenDc: 11,
    synth: "wood-creak",
    accessibleAmbientText: "Uma porta de madeira pesada range lentamente nas dobradiças.",
    successNarrative:
      "A porta não bateu com o vento — foi empurrada devagar por alguém tentando não fazer barulho.",
    failureNarrative: "Um rangido demorado corta o silêncio da sala ao lado.",
    keywords: ["porta", "rangido", "madeira", "dobradica", "abrir", "masmorra"],
  }),
  entry({
    id: "stone-grind",
    name: "Pedra arrastando (passagem)",
    category: "dungeon",
    layer: "perception",
    stimulusChoiceLabel: "Bloco de pedra deslizando com atrito grave",
    gmHint: "Passagem secreta ou tampa de sarcófago",
    defaultListenDc: 12,
    synth: "stone-grind",
    accessibleAmbientText: "Pedra contra pedra range profundamente em algum ponto próximo.",
    successNarrative:
      "O atrito vem de trás de uma parede falsa — um mecanismo oculto acabou de ser acionado.",
    failureNarrative:
      "O estrondo abafado vibra pelo piso, difícil de dizer se veio acima ou atrás da parede.",
    keywords: ["pedra", "sarcofago", "passagem", "secreta", "tumba", "cripta"],
  }),
  entry({
    id: "portcullis-drop",
    name: "Grade de ferro caindo",
    category: "dungeon",
    layer: "impact",
    stimulusChoiceLabel: "Estrondo metálico de grade travando a saída",
    gmHint: "Armadilha de corredor ou fechamento de fortaleza",
    defaultListenDc: 10,
    synth: "iron-gate",
    accessibleAmbientText: "Uma grade de ferro despenca com estrondo metálico.",
    successNarrative: "As correntes do contrapeso ainda vibram acima do arco de pedra.",
    failureNarrative: "O impacto reverbera por toda a galeria.",
    keywords: ["grade", "ferro", "portao", "armadilha", "estrondo", "fechar"],
  }),
  entry({
    id: "rats-skitter",
    name: "Ratos correndo na pedra",
    category: "dungeon",
    layer: "perception",
    stimulusChoiceLabel: "Patas minúsculas disparando pelos cantos",
    gmHint: "Falso alarme ou sinal de criatura vindo atrás",
    defaultListenDc: 14,
    synth: "rats-skitter",
    accessibleAmbientText: "Pequenas patas correm apressadas pelas frestas da parede.",
    successNarrative:
      "Os ratos estão fugindo todos na mesma direção — algo maior os espantou adiante.",
    failureNarrative: "Apenas o correr agitado de roedores escondendo-se nas sombras.",
    keywords: ["ratos", "roedores", "esgoto", "masmorra", "falso alarme"],
  }),
  entry({
    id: "mine-pickaxe-echo",
    name: "Eco metálico / picaretas",
    category: "dungeon",
    layer: "perception",
    stimulusChoiceLabel: "Tilintar metálico seco ecoando na galeria",
    gmHint: "Minas de Cobre, guardas ou trabalho forçado",
    defaultListenDc: 13,
    synth: "metal-echo",
    accessibleAmbientText: "Um tilintar metálico seco ecoa vindo de um túnel lateral.",
    successNarrative:
      "Você reconhece a cadência de ferramentas e lanças batendo na rocha no corredor secundário.",
    failureNarrative: "O eco metálico se dissipa nas curvas do túnel.",
    keywords: ["metal", "eco", "picareta", "mina", "minas", "tilintar"],
  }),

  // =========================================================================
  // 4. Armadilhas, Objetos & Furtividade (7)
  // =========================================================================
  entry({
    id: "pressure-plate-click",
    name: "Clique de placa de pressão",
    category: "traps",
    layer: "perception",
    stimulusChoiceLabel: "Um clique metálico seco sob o piso",
    gmHint: "Instante de tensão antes da armadilha disparar",
    defaultListenDc: 14,
    synth: "plate-click",
    accessibleAmbientText: "Um clique curto e mecânico ressoa sob as pedras do chão.",
    successNarrative:
      "O som veio de uma laje afundando milímetros — uma placa de pressão acabou de armar!",
    failureNarrative: "Um estalo seco surge sob os pés, sem tempo de ver o mecanismo.",
    keywords: ["armadilha", "placa", "clique", "mecanismo", "gatilho"],
  }),
  entry({
    id: "rope-mechanism-snap",
    name: "Corda / mecanismo estalando",
    category: "traps",
    layer: "perception",
    stimulusChoiceLabel: "Tensão de corda ou mola cedendo de repente",
    gmHint: "Ponte instável, alçapão ou laço armado",
    defaultListenDc: 13,
    synth: "rope-snap",
    accessibleAmbientText: "Uma corda retesada estala alto sob tensão.",
    successNarrative:
      "Um cabo de sustentação está prestes a romper — dá tempo de avisar quem está na frente.",
    failureNarrative: "O estalo tenso reverbera sem mostrar qual suporte cedeu.",
    keywords: ["corda", "mecanismo", "ponte", "armadilha", "estalo"],
  }),
  entry({
    id: "arrow-whiz",
    name: "Flecha / dardo zunindo",
    category: "traps",
    layer: "impact",
    stimulusChoiceLabel: "Um assobio cortante atravessando o ar",
    gmHint: "Disparo oculto de emboscada ou armadilha",
    defaultListenDc: 12,
    synth: "arrow-whiz",
    accessibleAmbientText: "Um projétil zune rapidamente cortando o ar.",
    successNarrative:
      "Pelo ângulo do zunido, você identifica a direção exata de onde o tiro partiu.",
    failureNarrative: "O assobio corta o ar rápido demais para localizar o atirador.",
    keywords: ["flecha", "dardo", "arco", "armadilha", "emboscada", "tiro"],
  }),
  entry({
    id: "chest-lid-creak",
    name: "Tampa de baú rangendo (Mímico)",
    category: "traps",
    layer: "perception",
    stimulusChoiceLabel: "Um rangido curto e úmido vindo de madeira fechada",
    gmHint: "Baú se mexendo sutilmente — perfeito para Mímico",
    defaultListenDc: 14,
    synth: "chest-creak",
    accessibleAmbientText: "Madeira range brevemente, como uma tampa se acomodando sozinha.",
    successNarrative:
      "Ninguém encostou no baú, mas a tampa deslocou um fio de cabelo — há algo vivo disfarçado ali.",
    failureNarrative: "Um estalo de madeira velha ecoa no canto da sala.",
    keywords: ["bau", "mimico", "tampa", "rangido", "armadilha", "madeira"],
  }),
  entry({
    id: "coins-jingle",
    name: "Saco de moedas tilintando",
    category: "traps",
    layer: "perception",
    stimulusChoiceLabel: "Tilintar leve de moedas se encostando",
    gmHint: "Batedor de carteira, saque ou suborno",
    defaultListenDc: 13,
    synth: "coins-jingle",
    accessibleAmbientText: "Moedas tilintam discretamente perto do grupo.",
    successNarrative: "Você percebe o tilintar de uma bolsa sendo mexida às escondidas.",
    failureNarrative: "Um tinido leve se mistura aos passos ao redor.",
    keywords: ["moedas", "ouro", "ouro", "ladino", "bolsa", "saque"],
  }),
  entry({
    id: "blade-unsheathe",
    name: "Lâmina sacada da bainha",
    category: "traps",
    layer: "perception",
    stimulusChoiceLabel: "O deslizar fino de aço saindo de uma bainha",
    gmHint: "Alguém preparando ataque furtivo nas sombras",
    defaultListenDc: 11,
    synth: "blade-draw",
    accessibleAmbientText: "O som metálico de uma lâmina sendo sacada corta o silêncio.",
    successNarrative:
      "Aço fresco saindo do couro bem atrás do pilar — alguém está prestes a atacar!",
    failureNarrative: "O deslizar metálico arrepia a nuca sem revelar de qual sombra veio.",
    keywords: ["espada", "lamina", "adaga", "bainha", "aco", "ataque"],
  }),
  entry({
    id: "glass-shatter",
    name: "Frasco / vidro quebrando",
    category: "traps",
    layer: "impact",
    stimulusChoiceLabel: "Estilhaços de vidro estourando no chão",
    gmHint: "Poção derrubada, alquimia ou distração",
    defaultListenDc: 10,
    synth: "glass-shatter",
    accessibleAmbientText: "Um frasco de vidro se estilhaça com força.",
    successNarrative: "O estilhaço veio da sala vizinha — alguém derrubou algo na pressa.",
    failureNarrative: "O som de vidro quebrado ecoa abruptamente.",
    keywords: ["vidro", "frasco", "pocao", "quebrar", "alquimia"],
  }),

  // =========================================================================
  // 5. Clima & Natureza (5)
  // =========================================================================
  entry({
    id: "rain-light-loop",
    name: "Chuva fina nas folhas",
    category: "weather",
    layer: "ambience",
    stimulusChoiceLabel: "Chuva fina tamborilando nas folhas",
    gmHint: "Loop de chuva leve (tensão + reduz visibilidade)",
    synth: "loop-rain-light",
    accessibleAmbientText: "Uma chuva fina e constante cai sobre a vegetação.",
    successNarrative: "A chuva encobre passos leves na terra molhada.",
    failureNarrative: "O chiado contínuo da garoa ocupa todo o ambiente.",
    keywords: ["chuva", "garoa", "clima", "loop", "ambiente"],
  }),
  entry({
    id: "storm-wind-loop",
    name: "Vento forte / tempestade",
    category: "weather",
    layer: "ambience",
    stimulusChoiceLabel: "Rajadas fortes uivando pela área",
    gmHint: "Loop de tempestade em ponte, penhasco ou noite fechada",
    synth: "loop-storm-wind",
    accessibleAmbientText: "Rajadas fortes de vento uivam ao redor do grupo.",
    successNarrative: "Entre duas rajadas, você percebe um intervalo estranho no som.",
    failureNarrative: "O vento forte abafa quase qualquer ruído distante.",
    keywords: ["vento", "tempestade", "clima", "uivo", "loop", "ambiente"],
  }),
  entry({
    id: "thunder-distant",
    name: "Trovão distante",
    category: "weather",
    layer: "impact",
    stimulusChoiceLabel: "Um ribombar grave de trovão no horizonte",
    gmHint: "Presságio sombrio ou tempestade chegando",
    defaultListenDc: 10,
    synth: "thunder-far",
    accessibleAmbientText: "Um trovão grave ribomba ao longe no céu noturno.",
    successNarrative: "A tempestade está se aproximando rápido do vale.",
    failureNarrative: "O estrondo distante faz o ar parecer mais pesado.",
    keywords: ["trovao", "tempestade", "clima", "pressagio", "raio"],
  }),
  entry({
    id: "thunder-close",
    name: "Trovão próximo / raio",
    category: "weather",
    layer: "impact",
    stimulusChoiceLabel: "Estalo seco e estrondo violento de raio próximo",
    gmHint: "Clímax dramático ou revelação num clarão",
    defaultListenDc: 10,
    synth: "thunder-close",
    accessibleAmbientText: "Um trovão violento explode quase sobre a clareira.",
    successNarrative: "O estalo ilumina e sacode tudo ao redor por uma fração de segundo.",
    failureNarrative: "O estrondo ensurdecedor abafa tudo por alguns instantes.",
    keywords: ["raio", "trovao", "relampago", "tempestade", "climax"],
  }),
  entry({
    id: "rockslide-small",
    name: "Cascalho / pedras rolando",
    category: "weather",
    layer: "perception",
    stimulusChoiceLabel: "Pedrinhas e cascalho deslizando por uma encosta",
    gmHint: "Alguém descendo barranco ou teto instável",
    defaultListenDc: 12,
    synth: "rockslide",
    accessibleAmbientText: "Cascalho solto rola rapidamente por perto.",
    successNarrative:
      "Alguém escorregou descendo a encosta acima do grupo — não foi um deslizamento natural.",
    failureNarrative: "Pequenas pedras terminam de rolar e o silêncio volta.",
    keywords: ["pedras", "cascalho", "deslizamento", "encosta", "caverna"],
  }),

  // =========================================================================
  // 6. Sobrenatural & Magia (6)
  // =========================================================================
  entry({
    id: "bell-toll-dark",
    name: "Sino fúnebre (13º toque)",
    category: "magic",
    layer: "impact",
    stimulusChoiceLabel: "Uma badalada grave e sombria de sino de bronze",
    gmHint: "Assinatura de Valdória · presságio ou ritual",
    defaultListenDc: 10,
    synth: "dark-bell",
    campFavorite: true,
    accessibleAmbientText: "Uma badalada grave e longa de sino ressoa pelo vale.",
    successNarrative:
      "O timbre metálico e fora de hora lembra o aviso do 13º toque de Valdória.",
    failureNarrative: "A vibração profunda do sino deixa um frio na espinha.",
    keywords: ["sino", "valdoria", "funebre", "badalada", "13", "climax"],
  }),
  entry({
    id: "whispers-dark",
    name: "Sussurros no escuro",
    category: "magic",
    layer: "perception",
    stimulusChoiceLabel: "Sussurros múltiplos e indistintos bem baixos",
    gmHint: "Presença espectral, maldição ou ritual próximo",
    defaultListenDc: 14,
    synth: "whispers",
    accessibleAmbientText: "Sussurros abafados parecem flutuar na penumbra.",
    successNarrative:
      "Não é delírio: há uma cadência litúrgica sendo entoada em voz baixa além da escuridão.",
    failureNarrative: "Os murmúrios se dissolvem antes que você entenda uma única sílaba.",
    keywords: ["sussurros", "vozes", "fantasma", "espectro", "ritual", "terror"],
  }),
  entry({
    id: "arcane-hum",
    name: "Zumbido arcano / runa",
    category: "magic",
    layer: "perception",
    stimulusChoiceLabel: "Uma vibração grave e constante de energia mágica",
    gmHint: "Selo arcano despertando ou portal próximo",
    defaultListenDc: 13,
    synth: "arcane-hum",
    accessibleAmbientText: "Um zumbido arcano suave vibra no ar próximo.",
    successNarrative:
      "A ressonância cresce quando alguém se aproxima — há uma runa ativa reagindo ao grupo.",
    failureNarrative: "Você sente o ar arrepiar, mas não consegue apontar a fonte do zumbido.",
    keywords: ["arcano", "magia", "runa", "selo", "zumbido", "portal"],
  }),
  entry({
    id: "spell-spark",
    name: "Estalo / descarga mágica",
    category: "magic",
    layer: "impact",
    stimulusChoiceLabel: "Um estalo elétrico e vibrante de magia solta",
    gmHint: "Conjuração súbita ou proteção mágica disparando",
    defaultListenDc: 11,
    synth: "spell-spark",
    accessibleAmbientText: "Uma descarga arcana estala bruscamente no ambiente.",
    successNarrative: "O estalo tem o cheiro de ozônio de um encanto recém-liberado.",
    failureNarrative: "A faísca sonora corta o ar sem mostrar quem a conjurava.",
    keywords: ["magia", "feitico", "raio", "estalo", "arcano", "energia"],
  }),
  entry({
    id: "ghostly-wind",
    name: "Rajada gélida espectral",
    category: "magic",
    layer: "perception",
    stimulusChoiceLabel: "Um sopro gélido e assobiante que passa rápido",
    gmHint: "Passagem de aparição ou morto-vivo incorpóreo",
    defaultListenDc: 13,
    synth: "ghost-wind",
    accessibleAmbientText: "Uma corrente de ar gelado atravessa o local com um lamento suave.",
    successNarrative:
      "As chamas se inclinam em sentido contrário ao vento — algo incorpóreo acabou de passar perto.",
    failureNarrative: "Um arrepio súbito percorre o grupo e some no silêncio.",
    keywords: ["fantasma", "espectro", "gelido", "vento", "assombracao", "morto-vivo"],
  }),
  entry({
    id: "ward-chime",
    name: "Alarme / chime mágico",
    category: "magic",
    layer: "impact",
    stimulusChoiceLabel: "Um toque cristalino e agudo de sino mágico",
    gmHint: "Magia Alarme disparada no perímetro do acampamento",
    defaultListenDc: 10,
    synth: "ward-chime",
    accessibleAmbientText: "Um sino cristalino de alarme mágico ressoa brevemente.",
    successNarrative: "Algo acabou de cruzar o limite da proteção arcana!",
    failureNarrative: "O toque agudo alerta que a barreira foi tocada.",
    keywords: ["alarme", "chime", "protecao", "magia", "sino", "acampamento"],
  }),

  // =========================================================================
  // 7. Taverna, Estrada & Vila (5)
  // =========================================================================
  entry({
    id: "tavern-murmur-loop",
    name: "Murmúrio de taverna",
    category: "village",
    layer: "ambience",
    stimulusChoiceLabel: "Conversas abafadas e lareira de estalagem",
    gmHint: "Loop social para cenas em taverna e vila",
    synth: "loop-tavern",
    accessibleAmbientText: "Um murmúrio acolhedor de vozes e lareira preenche a taverna.",
    successNarrative: "Em meio às vozes, você capta alguém baixando o tom numa mesa de canto.",
    failureNarrative: "O burburinho da taverna segue animado.",
    keywords: ["taverna", "estalagem", "pessoas", "vila", "loop", "ambiente"],
  }),
  entry({
    id: "mugs-clink",
    name: "Canecas batendo / brinde",
    category: "village",
    layer: "impact",
    stimulusChoiceLabel: "Som de canecas se chocando num brinde",
    gmHint: "Clima de comemoração ou mesa de taverna",
    defaultListenDc: 10,
    synth: "mugs-clink",
    accessibleAmbientText: "Canecas batem juntas num brinde próximo.",
    successNarrative: "O brinde vem da mesa de viajantes que observavam o grupo.",
    failureNarrative: "Apenas fregueses celebrando no salão.",
    keywords: ["caneca", "brinde", "taverna", "cerveja", "vila"],
  }),
  entry({
    id: "wagon-hooves",
    name: "Carroça e cascos ao longe",
    category: "village",
    layer: "perception",
    stimulusChoiceLabel: "Rodas de madeira e cascos se aproximando na estrada",
    gmHint: "Comboio, caravana ou patrulha montada",
    defaultListenDc: 11,
    synth: "wagon-hooves",
    accessibleAmbientText: "Cascos e rodas rangentes ecoam pela estrada distante.",
    successNarrative:
      "Pelo ritmo das rodas pesadas, uma carroça carregada está a poucos minutos pela estrada.",
    failureNarrative: "O trote distante se confunde com o vento nas curvas do caminho.",
    keywords: ["carroca", "cavalo", "cascos", "estrada", "caravana", "patrulha"],
  }),
  entry({
    id: "village-alarm-bell",
    name: "Sino de alerta da vila",
    category: "village",
    layer: "impact",
    stimulusChoiceLabel: "Toques rápidos e urgentes de sino de bronze",
    gmHint: "Ataque, incêndio ou emergência na vila",
    defaultListenDc: 10,
    synth: "alarm-bell",
    accessibleAmbientText: "Um sino toca em ritmo acelerado chamando atenção.",
    successNarrative: "Os toques rápidos são o sinal de emergência dos guardas locais.",
    failureNarrative: "O repique urgente ecoa pela região.",
    keywords: ["sino", "alerta", "vila", "ataque", "guarda", "emergencia"],
  }),
  entry({
    id: "heavy-door-slam",
    name: "Porta batendo com força",
    category: "village",
    layer: "impact",
    stimulusChoiceLabel: "Um estrondo seco de porta sendo fechada ou escancarada",
    gmHint: "Entrada dramática de NPC ou saída trancada",
    defaultListenDc: 10,
    synth: "door-slam",
    accessibleAmbientText: "Uma porta pesada bate com estrondo.",
    successNarrative: "O impacto faz a poeira cair das vigas — alguém entrou com pressa.",
    failureNarrative: "A batida seca silencia o ambiente por um instante.",
    keywords: ["porta", "batida", "estrondo", "taverna", "entrada"],
  }),
];

const SOUND_BY_ID = new Map(SOUND_CATALOG.map((item) => [item.id, item]));

/** Backwards-compatible aliases from v1 prototype IDs */
const LEGACY_SOUND_ALIASES: Record<string, string> = {
  "footsteps-leaves": "footsteps-dry-leaves",
  "wood-creak": "door-wood-creak",
  "metal-clink": "mine-pickaxe-echo",
};

export function getSoundEntry(id: string): SoundCatalogEntry | undefined {
  return SOUND_BY_ID.get(id) ?? SOUND_BY_ID.get(LEGACY_SOUND_ALIASES[id] ?? "");
}

export function getAmbientLoops(): SoundCatalogEntry[] {
  return SOUND_CATALOG.filter((item) => item.layer === "ambience");
}

export function getOneShotSounds(): SoundCatalogEntry[] {
  return SOUND_CATALOG.filter((item) => item.layer !== "ambience");
}

export function searchSoundCatalog(
  query: string,
  category: SoundCategoryId | "favorites" | "all",
  favoriteIds?: ReadonlySet<string>,
): SoundCatalogEntry[] {
  const normalized = query
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  return getOneShotSounds().filter((item) => {
    if (category === "favorites") {
      const isFav = favoriteIds ? favoriteIds.has(item.id) : Boolean(item.campFavorite);
      if (!isFav) return false;
    } else if (category !== "all" && item.category !== category) {
      return false;
    }

    if (!normalized) return true;
    const haystack = [item.name, item.gmHint, item.id, ...item.keywords]
      .join(" ")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return haystack.includes(normalized);
  });
}
