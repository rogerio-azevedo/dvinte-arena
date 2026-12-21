type Gender = "m" | "f";

interface CreatureName {
  pt: string;
  gender: Gender;
}

function creature(pt: string, gender: Gender = "m"): CreatureName {
  return { pt, gender };
}

/** Nomes-base. O que não está aqui permanece como nome próprio. */
const BASE: Record<string, CreatureName> = {
  "Aboleth Mage": creature("Aboleth mago"),
  "Abyssal Greater Basilisk": creature("Basilisco abissal maior"),
  Angel: creature("Anjo"),
  "Animated Object": creature("Objeto animado"),
  Ant: creature("Formiga", "f"),
  Ape: creature("Símio"),
  "Assassin Vine": creature("Vinha assassina", "f"),
  "Astral Construct": creature("Construto astral"),
  Baboon: creature("Babuíno"),
  Badger: creature("Texugo"),
  "Baleen Whale": creature("Baleia de barbatana", "f"),
  "Barbed Devil": creature("Diabo farpado"),
  Basilisk: creature("Basilisco"),
  Bat: creature("Morcego"),
  Bear: creature("Urso"),
  "Bearded Devil": creature("Diabo barbado"),
  Bee: creature("Abelha", "f"),
  "Behemoth Eagle": creature("Águia colossal", "f"),
  "Behemoth Gorilla": creature("Gorila colossal"),
  Bison: creature("Bisão"),
  "Black Pudding": creature("Pudim negro"),
  "Blink Dog": creature("Cão teleporte"),
  Boar: creature("Javali"),
  "Bombardier Beetle": creature("Besouro-bombardeiro"),
  "Bone Devil": creature("Diabo dos ossos"),
  "Brain Mole": creature("Toupeira cerebral", "f"),
  Bugbear: creature("Bugbear"),
  "Cachalot Whale": creature("Cachalote"),
  Camel: creature("Camelo"),
  Cat: creature("Gato"),
  "Celestial Charger": creature("Corcel celestial"),
  Centaur: creature("Centauro"),
  Centipede: creature("Centopeia", "f"),
  "Chain Devil": creature("Diabo das correntes"),
  "Chaos Beast": creature("Fera do caos", "f"),
  Cheetah: creature("Guepardo"),
  Chimera: creature("Quimera", "f"),
  Choker: creature("Estrangulador"),
  Cloaker: creature("Manto vivo"),
  "Cloud Giant": creature("Gigante das nuvens"),
  Cockatrice: creature("Cocatriz", "f"),
  "Constrictor Snake": creature("Cobra constritora", "f"),
  Crocodile: creature("Crocodilo"),
  "Dark Naga": creature("Naga sombria", "f"),
  Darkmantle: creature("Manto negro"),
  Delver: creature("Escavador"),
  "Devastation Beetle": creature("Besouro da devastação"),
  "Devastation Centipede": creature("Centopeia da devastação", "f"),
  "Devastation Scorpion": creature("Escorpião da devastação"),
  "Devastation Spider": creature("Aranha da devastação", "f"),
  Devourer: creature("Devorador"),
  Digester: creature("Digeridor"),
  Djinni: creature("Djinn"),
  Dog: creature("Cão"),
  Donkey: creature("Burro"),
  Doppelganger: creature("Duplicante"),
  "Dragon Turtle": creature("Tartaruga-dragão", "f"),
  Dragonne: creature("Dragão-leão"),
  Drider: creature("Dríder"),
  "Dread Wraith": creature("Aparição pavorosa", "f"),
  "Dream Larva": creature("Larva do sonho", "f"),
  Dryad: creature("Dríade", "f"),
  Dwarf: creature("Anão"),
  Eagle: creature("Águia", "f"),
  Efreeti: creature("Ifrit"),
  Elephant: creature("Elefante"),
  Elf: creature("Elfo"),
  Erinyes: creature("Erínia", "f"),
  "Ethereal Filcher": creature("Ladrão etéreo"),
  "Ethereal Marauder": creature("Saqueador etéreo"),
  "Fire Beetle": creature("Besouro de fogo"),
  "Fire Giant": creature("Gigante do fogo"),
  "Flamebrother Salamander": creature("Salamandra irmã da chama", "f"),
  "Formian Myrmarch": creature("Formiano mirmarcha"),
  "Formian Queen": creature("Formiana rainha", "f"),
  "Formian Taskmaster": creature("Formiano feitor"),
  "Formian Warrior": creature("Formiano guerreiro"),
  "Formian Worker": creature("Formiano operário"),
  "Frost Giant": creature("Gigante do gelo"),
  "Frost Giant Jarl": creature("Jarl gigante do gelo"),
  "Frost Worm": creature("Verme do gelo"),
  Gargoyle: creature("Gárgula", "f"),
  "Gelatinous Cube": creature("Cubo gelatinoso"),
  "Genius Loci": creature("Gênio do lugar"),
  Ghast: creature("Necrófago"),
  Ghoul: creature("Carniçal"),
  "Gibbering Mouther": creature("Boca balbuciante", "f"),
  "Gibbering Orb": creature("Orbe balbuciante"),
  Gnoll: creature("Gnoll"),
  Gnome: creature("Gnomo"),
  Goblin: creature("Goblin"),
  Gorgon: creature("Górgona", "f"),
  "Gray Glutton": creature("Glutão cinzento"),
  "Gray Ooze": creature("Gosma cinzenta", "f"),
  "Gray Render": creature("Rasgador cinzento"),
  "Green Hag": creature("Bruxa verde", "f"),
  Griffon: creature("Grifo"),
  "Guardian Naga": creature("Naga guardiã", "f"),
  "Ha-Naga": creature("Ha-naga", "f"),
  "Half-Giant": creature("Meio-gigante"),
  Harpy: creature("Harpia", "f"),
  "Harpy Archer": creature("Harpia arqueira", "f"),
  Hawk: creature("Gavião"),
  Hellcat: creature("Gato infernal"),
  Hellhound: creature("Cão infernal"),
  "Hill Giant": creature("Gigante das colinas"),
  Hippogriff: creature("Hipogrifo"),
  "Hoary Hunter": creature("Caçador grisalho"),
  "Hoary Steed": creature("Corcel grisalho"),
  Hobgoblin: creature("Hobgoblin"),
  Homunculus: creature("Homúnculo"),
  "Horned Devil": creature("Diabo chifrudo"),
  Horse: creature("Cavalo"),
  "Hound Archon": creature("Arconte canino"),
  "Hound Archon Hero": creature("Herói arconte canino"),
  Howler: creature("Uivador"),
  Hyena: creature("Hiena", "f"),
  Hydra: creature("Hidra", "f"),
  "Ice Devil": creature("Diabo do gelo"),
  Imp: creature("Diabrete"),
  "Intellect Devourer": creature("Devorador de intelecto"),
  "Invisible Stalker": creature("Espreitador invisível"),
  Janni: creature("Jann"),
  Kobold: creature("Kobold"),
  "Lantern Archon": creature("Arconte da lanterna"),
  Lavawight: creature("Aparição de lava", "f"),
  Leopard: creature("Leopardo"),
  Lion: creature("Leão"),
  "Living Vault": creature("Cofre vivo"),
  Lizard: creature("Lagarto"),
  Lizardfolk: creature("Homem-lagarto"),
  Locust: creature("Gafanhoto"),
  Maenad: creature("Mênade", "f"),
  "Manta Ray": creature("Raia-manta", "f"),
  Manticore: creature("Manticora", "f"),
  Medusa: creature("Medusa", "f"),
  Merfolk: creature("Povo do mar"),
  Mimic: creature("Mímico"),
  Minotaur: creature("Minotauro"),
  Monkey: creature("Macaco"),
  "Mu Spore": creature("Esporo mu"),
  Mule: creature("Mula", "f"),
  Mummy: creature("Múmia", "f"),
  "Mummy Lord": creature("Senhor múmia"),
  "Nessian Warhound": creature("Cão de guerra nessiano"),
  Nightcrawler: creature("Rastejador noturno"),
  "Night Hag": creature("Bruxa noturna", "f"),
  Nightmare: creature("Pesadelo"),
  Nightwalker: creature("Andarilho noturno"),
  Nightwing: creature("Asa noturna", "f"),
  Nymph: creature("Ninfa", "f"),
  "Ochre Jelly": creature("Gelatina ocre", "f"),
  Octopus: creature("Polvo"),
  Ogre: creature("Ogro"),
  "Ogre Mage": creature("Ogro mago"),
  Orc: creature("Orc"),
  Orca: creature("Orca", "f"),
  Owl: creature("Coruja", "f"),
  Owlbear: creature("Urso-coruja"),
  Pegasus: creature("Pégaso"),
  "Phantom Fungus": creature("Fungo fantasma"),
  "Phase Spider": creature("Aranha etérea", "f"),
  "Pit Fiend": creature("Diabo do fosso"),
  Pony: creature("Pônei"),
  Porpoise: creature("Boto"),
  "Praying Mantis": creature("Louva-a-deus"),
  Pseudodragon: creature("Pseudodragão"),
  Psicrystal: creature("Psicristal"),
  "Psion-Killer": creature("Mata-psions"),
  Puppeteer: creature("Marionetista"),
  "Purple Worm": creature("Verme púrpura"),
  Rat: creature("Rato"),
  Raven: creature("Corvo"),
  Retriever: creature("Recuperador"),
  Rhinoceros: creature("Rinoceronte"),
  Roc: creature("Roca", "f"),
  Roper: creature("Enlaçador"),
  "Ruin Swarm": creature("Enxame da ruína"),
  "Rust Monster": creature("Monstro da ferrugem"),
  Salamander: creature("Salamandra", "f"),
  Satyr: creature("Sátiro"),
  Scorpion: creature("Escorpião"),
  "Sea Cat": creature("Gato marinho"),
  "Sea Hag": creature("Bruxa marinha", "f"),
  Shadow: creature("Sombra", "f"),
  "Shadow Mastiff": creature("Mastim sombrio"),
  "Shambling Mound": creature("Monte cambaleante"),
  Shark: creature("Tubarão"),
  "Shield Guardian": creature("Guardião de escudo"),
  "Shocker Lizard": creature("Lagarto elétrico"),
  Shrieker: creature("Gritador"),
  Snake: creature("Cobra", "f"),
  Spectre: creature("Espectro"),
  "Spider Eater": creature("Come-aranhas"),
  Spider: creature("Aranha", "f"),
  "Spirit Naga": creature("Naga espiritual", "f"),
  Squid: creature("Lula", "f"),
  "Stag Beetle": creature("Besouro-veado"),
  Stirge: creature("Stirge"),
  "Stone Giant": creature("Gigante da pedra"),
  "Storm Giant": creature("Gigante da tempestade"),
  Succubus: creature("Súcubo"),
  "Temporal Filcher": creature("Ladrão temporal"),
  "Thought Eater": creature("Come-pensamentos"),
  "Thought Slayer": creature("Mata-pensamentos"),
  Tiefling: creature("Tiferino"),
  Tiger: creature("Tigre"),
  Titan: creature("Titã"),
  Toad: creature("Sapo"),
  Treant: creature("Ente"),
  Triceratops: creature("Tricerátops"),
  Triton: creature("Tritão"),
  Troglodyte: creature("Troglodita"),
  Troll: creature("Troll"),
  "Troll Hunter": creature("Caçador troll"),
  "Trumpet Archon": creature("Arconte da trombeta"),
  Tyrannosaurus: creature("Tiranossauro"),
  "Umbral Blot": creature("Mancha umbral", "f"),
  Unbodied: creature("Incorpóreo"),
  Unicorn: creature("Unicórnio"),
  "Vampire Spawn": creature("Cria de vampiro", "f"),
  "Violet Fungus": creature("Fungo violeta"),
  Warhorse: creature("Cavalo de guerra"),
  Wasp: creature("Vespa", "f"),
  "Water Naga": creature("Naga da água", "f"),
  Weasel: creature("Doninha", "f"),
  Werebear: creature("Licantropo-urso"),
  Wereboar: creature("Licantropo-javali"),
  Wererat: creature("Licantropo-rato"),
  Weretiger: creature("Licantropo-tigre"),
  Werewolf: creature("Lobisomem"),
  "Werewolf Lord": creature("Senhor lobisomem"),
  "Winter Wolf": creature("Lobo invernal"),
  Winterwight: creature("Aparição do inverno", "f"),
  Wolf: creature("Lobo"),
  Wolverine: creature("Carcaju"),
  Wyvern: creature("Viverna", "f"),
  Worg: creature("Worg"),
  Wraith: creature("Aparição", "f"),
  "Yeth Hound": creature("Cão de yeth"),
  Androsphinx: creature("Androsfinge", "f"),
  Criosphinx: creature("Criosfinge", "f"),
  Gynosphinx: creature("Ginosfinge", "f"),
  Hieracosphinx: creature("Hieracosfinge", "f"),
  Hecatoncheires: creature("Hecatônquiro"),
  Elasmosaurus: creature("Elasmossauro"),
};

const EXACT: Record<string, string> = {
  "Caller in Darkness": "Chamador na escuridão",
  "Golden Protector (Celestial Half-Dragon Lammasu)": "Protetor dourado (lammasu celestial meio-dragão)",
  "Hill Giant Dire Wereboar Dire Boar Form":
    "Gigante das colinas licantropo-javali atroz em forma de javali atroz",
  "Hill Giant Dire Wereboar Giant Form": "Gigante das colinas licantropo-javali atroz em forma de gigante",
  "Hill Giant Dire Wereboar Hybrid Boar Form":
    "Gigante das colinas licantropo-javali atroz em forma híbrida de javali",
  "Shadow of the Void": "Sombra do vazio",
  "Shape of Fire": "Forma de fogo",
  "Will-O'-Wisp": "Fogo-fátuo",
  "Worm that Walks": "Verme que anda",
};

const DRAGON_COLOR: Record<string, string> = {
  Black: "negro",
  Blue: "azul",
  Brass: "de latão",
  Bronze: "de bronze",
  Copper: "de cobre",
  Force: "da força",
  Gold: "dourado",
  Green: "verde",
  Prismatic: "prismático",
  Red: "vermelho",
  Silver: "de prata",
  White: "branco",
};

const DRAGON_AGES = [
  "Great wyrm",
  "Mature adult",
  "Young adult",
  "Very young",
  "Very old",
  "Wyrmling",
  "Juvenile",
  "Ancient",
  "Adult",
  "Young",
  "Wyrm",
  "Old",
];

const TAIL_ADJ: Record<string, [string, string]> = {
  Tiny: ["minúsculo", "minúscula"],
  Small: ["pequeno", "pequena"],
  Medium: ["médio", "média"],
  Large: ["grande", "grande"],
  Huge: ["enorme", "enorme"],
  Gargantuan: ["imenso", "imensa"],
  Colossal: ["colossal", "colossal"],
  Elder: ["ancião", "anciã"],
  Greater: ["maior", "maior"],
  Primal: ["primordial", "primordial"],
  Wyrmling: ["filhote", "filhote"],
  "Very young": ["muito jovem", "muito jovem"],
  Young: ["jovem", "jovem"],
  Juvenile: ["juvenil", "juvenil"],
  "Young adult": ["jovem adulto", "jovem adulta"],
  Adult: ["adulto", "adulta"],
  "Mature adult": ["adulto maduro", "adulta madura"],
  Old: ["velho", "velha"],
  "Very old": ["muito velho", "muito velha"],
  Ancient: ["ancião", "anciã"],
  Wyrm: ["wyrm", "wyrm"],
  "Great wyrm": ["grande wyrm", "grande wyrm"],
  Black: ["negro", "negra"],
  Brown: ["pardo", "parda"],
  Polar: ["polar", "polar"],
  Heavy: ["pesado", "pesada"],
  Light: ["leve", "leve"],
  Giant: ["gigante", "gigante"],
  Psionic: ["psiônico", "psiônica"],
};

const TAIL_PHRASE: Record<string, string> = {
  Queen: "rainha",
  Soldier: "soldado",
  Worker: "operária",
  Riding: "de montaria",
  War: "de guerra",
  Monitor: "monitor",
  Cauchemar: "cauchemar",
  "Astral Deva": "deva astral",
  Planetar: "planetar",
  Solar: "solar",
  "Flesh Harrower": "esfolador de carne",
  "Bear Form": "em forma de urso",
  "Human Form": "em forma humana",
  "Hybrid Form": "em forma híbrida",
  "Boar Form": "em forma de javali",
  "Dire Rat Form": "em forma de rato atroz",
  "Tiger Form": "em forma de tigre",
  "Wolf Form": "em forma de lobo",
  "Dire Wolf Form": "em forma de lobo atroz",
};

const CLASS_PT: Record<string, string> = {
  Warrior: "guerreiro",
  Wizard: "mago",
  Psion: "psion",
  Cleric: "clérigo",
  Fighter: "guerreiro",
  Blackguard: "guarda negro",
  Barbarian: "bárbaro",
  Ranger: "patrulheiro",
  Paladin: "paladino",
};

const SPEC_PT: Record<string, string> = {
  Telepath: "telepata",
};

const ELEMENT_PT: Record<string, string> = {
  Air: "do ar",
  Dust: "da poeira",
  Earth: "da terra",
  Fire: "do fogo",
  Ice: "do gelo",
  Magma: "do magma",
  Ooze: "do lodo",
  Salt: "do sal",
  Steam: "do vapor",
  Water: "da água",
};

const MATERIAL_PT: Record<string, string> = {
  Adamantine: "adamante",
  Clay: "barro",
  Flesh: "carne",
  Iron: "ferro",
  Mithral: "mithral",
  Stone: "pedra",
};

const HEAD_COUNT: Record<string, string> = {
  One: "uma",
  Two: "duas",
  Three: "três",
  Four: "quatro",
  Five: "cinco",
  Six: "seis",
  Seven: "sete",
  Eight: "oito",
  Nine: "nove",
  Ten: "dez",
  Eleven: "onze",
  Twelve: "doze",
};

const SWARM_PT: Record<string, string> = {
  Bat: "morcegos",
  Centipede: "centopeias",
  Hellwasp: "vespas infernais",
  Locust: "gafanhotos",
  Rat: "ratos",
  Spider: "aranhas",
};

const HUMAN_ROLE: Record<string, string> = {
  Warrior: "Guerreiro",
  Commoner: "Plebeu",
};

const PREFIXES: { en: string; m: string; f: string }[] = [
  { en: "Pseudonatural", m: "pseudonatural", f: "pseudonatural" },
  { en: "Legendary", m: "lendário", f: "lendária" },
  { en: "Monstrous", m: "monstruoso", f: "monstruosa" },
  { en: "Advanced", m: "avançado", f: "avançada" },
  { en: "Juvenile", m: "juvenil", f: "juvenil" },
  { en: "Average", m: "comum", f: "comum" },
  { en: "Greater", m: "maior", f: "maior" },
  { en: "Noble", m: "nobre", f: "nobre" },
  { en: "Minor", m: "menor", f: "menor" },
  { en: "Adult", m: "adulto", f: "adulta" },
  { en: "Elder", m: "ancião", f: "anciã" },
  { en: "Dire", m: "atroz", f: "atroz" },
];

const FEMININE_PROPER = new Set(["Tojanida"]);

function decap(text: string): string {
  return text.charAt(0).toLocaleLowerCase("pt-BR") + text.slice(1);
}

function sameWord(text: string, word: string): boolean {
  return text.toLocaleLowerCase("en-US") === word.toLocaleLowerCase("en-US");
}

function startsWithWord(text: string, word: string): boolean {
  const lower = text.toLocaleLowerCase("en-US");
  const needle = word.toLocaleLowerCase("en-US");
  return lower === needle || lower.startsWith(`${needle} `);
}

function endsWithWord(text: string, word: string): boolean {
  const lower = text.toLocaleLowerCase("en-US");
  const needle = word.toLocaleLowerCase("en-US");
  return lower === needle || lower.endsWith(` ${needle}`);
}

function ciGet<T>(table: Record<string, T>, key: string): T | undefined {
  if (Object.prototype.hasOwnProperty.call(table, key)) return table[key];
  const lower = key.toLocaleLowerCase("en-US");
  for (const [candidate, value] of Object.entries(table)) {
    if (candidate.toLocaleLowerCase("en-US") === lower) return value;
  }
  return undefined;
}

function unknown(name: string): CreatureName {
  return { pt: name, gender: FEMININE_PROPER.has(name) ? "f" : "m" };
}

function matchTemplate(head: string, suffix: "Skeleton" | "Zombie", label: string): CreatureName | null {
  if (!endsWithWord(head, suffix) || sameWord(head, suffix)) return null;
  const innerEn = head.slice(0, -(suffix.length + 1)).trim();
  if (!innerEn) return null;
  const inner = translateHead(innerEn);
  return { pt: `${label} de ${decap(inner.pt)}`, gender: "m" };
}

function matchHeaded(head: string): CreatureName | null {
  const match = head.match(/^([A-Za-z]+)-Headed (.+)$/);
  if (!match) return null;
  const count = ciGet(HEAD_COUNT, match[1]);
  if (!count) return null;
  const inner = translateHead(match[2]);
  const noun = count === "uma" ? "cabeça" : "cabeças";
  return { pt: `${inner.pt} de ${count} ${noun}`, gender: inner.gender };
}

function matchDragon(head: string): CreatureName | null {
  let rest = head;
  let age: [string, string] | null = null;
  for (const candidate of DRAGON_AGES) {
    if (!startsWithWord(rest, candidate) || sameWord(rest, candidate)) continue;
    age = ciGet(TAIL_ADJ, candidate) ?? null;
    rest = rest.slice(candidate.length).trim();
    break;
  }
  if (!endsWithWord(rest, "Dragon") || sameWord(rest, "Dragon")) return null;
  const colorKey = rest.slice(0, -"Dragon".length).trim();
  const color = DRAGON_COLOR[colorKey];
  if (!color) return null;
  return { pt: `Dragão ${color}${age ? ` ${age[0]}` : ""}`, gender: "m" };
}

function matchElemental(head: string): CreatureName | null {
  const match = head.match(/^(Air|Earth|Fire|Water) Elemental$/);
  if (!match) return null;
  return { pt: `Elemental ${ELEMENT_PT[match[1]]}`, gender: "m" };
}

function matchMephit(head: string): CreatureName | null {
  const match = head.match(/^(Air|Dust|Earth|Fire|Ice|Magma|Ooze|Salt|Steam|Water) Mephit$/);
  if (!match) return null;
  return { pt: `Mefite ${ELEMENT_PT[match[1]]}`, gender: "m" };
}

function matchMadeOf(head: string, kind: "Golem" | "Colossus", label: string): CreatureName | null {
  const match = head.match(/^(Adamantine|Clay|Flesh|Iron|Mithral|Stone) (Golem|Colossus)$/);
  if (!match || match[2] !== kind) return null;
  return { pt: `${label} de ${MATERIAL_PT[match[1]]}`, gender: "m" };
}

function matchSwarm(head: string): CreatureName | null {
  const match = head.match(/^(.*) Swarm$/);
  if (!match) return null;
  const plural = SWARM_PT[match[1]];
  if (!plural) return null;
  return { pt: `Enxame de ${plural}`, gender: "m" };
}

function matchHuman(head: string): CreatureName | null {
  const match = head.match(/^Human (.+)$/);
  if (!match) return null;
  const role = HUMAN_ROLE[match[1]];
  if (!role) return null;
  return { pt: `${role} humano`, gender: "m" };
}

function matchLevelCreature(head: string): CreatureName | null {
  const match = head.match(/^(\d+)(?:st|nd|rd|th)-Level (.+)$/);
  if (!match) return null;
  const inner = translateHead(match[2]);
  return { pt: `${inner.pt} de ${match[1]}º nível`, gender: inner.gender };
}

function matchPrefix(head: string): CreatureName | null {
  for (const prefix of PREFIXES) {
    if (!startsWithWord(head, prefix.en) || sameWord(head, prefix.en)) continue;
    const rest = head.slice(prefix.en.length).trim();
    if (!rest) continue;
    const inner = compose(rest) ?? unknown(rest);
    const adj = inner.gender === "f" ? prefix.f : prefix.m;
    return { pt: `${inner.pt} ${adj}`, gender: inner.gender };
  }
  if (startsWithWord(head, "Giant") && !sameWord(head, "Giant")) {
    const rest = head.slice("Giant".length).trim();
    const inner = compose(rest);
    if (inner) return { pt: `${inner.pt} gigante`, gender: inner.gender };
  }
  return null;
}

function compose(head: string): CreatureName | null {
  const known = BASE[head];
  if (known) return known;
  return (
    matchTemplate(head, "Skeleton", "Esqueleto") ??
    matchTemplate(head, "Zombie", "Zumbi") ??
    matchHeaded(head) ??
    matchDragon(head) ??
    matchElemental(head) ??
    matchMephit(head) ??
    matchMadeOf(head, "Golem", "Golem") ??
    matchMadeOf(head, "Colossus", "Colosso") ??
    matchSwarm(head) ??
    matchHuman(head) ??
    matchLevelCreature(head) ??
    matchPrefix(head)
  );
}

function translateHead(head: string): CreatureName {
  return compose(head) ?? unknown(head);
}

const CLASS_FEMININE: Record<string, string> = {
  guerreiro: "guerreira",
  mago: "maga",
  clérigo: "clériga",
  "guarda negro": "guarda negra",
  bárbaro: "bárbara",
  patrulheiro: "patrulheira",
  paladino: "paladina",
};

function applyClass(headPt: string, classPt: string, level: string, spec: string): string {
  const extra = spec ? ` (${spec})` : "";
  const role = classPt.split(" ")[0]?.toLocaleLowerCase("pt-BR") ?? classPt;
  if (headPt.toLocaleLowerCase("pt-BR").endsWith(role)) {
    return `${headPt} de ${level} nível${extra}`;
  }
  return `${headPt} ${classPt} de ${level} nível${extra}`;
}

export function monsterNamePt(name: string): string {
  const exact = EXACT[name];
  if (exact) return exact;

  const comma = name.indexOf(",");
  const headEn = (comma === -1 ? name : name.slice(0, comma)).trim();
  const tail = comma === -1 ? "" : name.slice(comma + 1).trim();
  const head = translateHead(headEn);
  if (!tail) return head.pt;

  if (headEn === "Snake" && tail.endsWith("Viper")) {
    const size = tail.slice(0, -"Viper".length).trim();
    const pair = ciGet(TAIL_ADJ, size);
    if (pair) return `Víbora ${pair[1]}`;
  }

  const phrase = ciGet(TAIL_PHRASE, tail);
  if (phrase) return `${head.pt} ${phrase}`;

  const pair = ciGet(TAIL_ADJ, tail);
  if (pair) return `${head.pt} ${head.gender === "f" ? pair[1] : pair[0]}`;

  const level = tail.match(/^(\d+)(?:st|nd|rd|th)-Level ([A-Za-z]+)(?: \(([^)]+)\))?$/);
  if (level) {
    const classPt = CLASS_PT[level[2]] ?? level[2].toLowerCase();
    const agreed = head.gender === "f" ? (CLASS_FEMININE[classPt] ?? classPt) : classPt;
    const spec = level[3] ? (SPEC_PT[level[3]] ?? level[3].toLowerCase()) : "";
    return applyClass(head.pt, agreed, `${level[1]}º`, spec);
  }

  return `${head.pt} ${tail}`;
}
