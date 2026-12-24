import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position } from "@/lib/rules/types";

export const CHAPTER02_MEDIA = {
  posterUrl: "/campaign/valedoria/ch02-poster.webp",
  videoUrl: "/campaign/valedoria/ch02-intro.mp4",
} as const;

const partySpawns: Position[] = [
  { x: 2, y: 4 }, { x: 2, y: 6 }, { x: 3, y: 3 }, { x: 3, y: 7 }, { x: 1, y: 3 }, { x: 1, y: 7 },
];
const enemySpawns: Position[] = [
  { x: 11, y: 4 }, { x: 11, y: 6 }, { x: 12, y: 3 }, { x: 12, y: 7 }, { x: 13, y: 4 }, { x: 13, y: 6 },
];

function encounter(input: {
  id: string; title: string; objective: string; mapName: string; background: string;
  walls: string[]; strategy: CampaignEncounterSpec["rosterStrategy"]; seed: number; clue: string;
}): CampaignEncounterSpec {
  return {
    id: input.id, title: input.title, objective: input.objective, recommendedLevel: 2,
    map: { width: 16, height: 11, walls: input.walls, background: input.background, scenarioName: input.mapName },
    partySpawns, enemySpawns, rosterStrategy: input.strategy, baseSeed: input.seed,
    pilotRewards: { storyXpEach: 0, milestoneTitle: input.title, clueItems: [input.clue] },
  };
}

const ambush = encounter({
  id: "valdoria-ch02-ambush", title: "Emboscada no caminho do moinho",
  objective: "Derrote os goblins que guardam a trilha do moinho.",
  mapName: "Caminho do Moinho Velho", background: "/maps/clareira.jpg",
  walls: ["7,3","7,4","7,6","7,7","9,2","9,8"], strategy: "goblins-mill-ambush", seed: 2301,
  clue: "Pegadas conduzem ao moinho.",
});
const rescue = encounter({
  id: "valdoria-ch02-tome", title: "O galpão junto à vala",
  objective: "Derrote os guardas e liberte Tomé.",
  mapName: "Galpão junto à vala", background: "/maps/ruinas.jpg",
  walls: ["5,2","5,3","5,7","5,8","8,3","8,4","8,6","8,7"], strategy: "goblins-mill-rescue", seed: 2302,
  clue: "Tomé está livre e pode voltar para Mara.",
});
const boss = encounter({
  id: "valdoria-ch02-capataz", title: "O capataz do moinho",
  objective: "Derrote o Hobgoblin Capataz e recupere o rastro da pedra.",
  mapName: "Interior do Moinho Abandonado", background: "/maps/ruinas.jpg",
  walls: ["6,2","6,3","6,8","9,2","9,3","9,8","10,5"], strategy: "hobgoblin-mill-boss", seed: 2303,
  clue: "Marcas no livro de carga apontam para as antigas minas de cobre.",
});

export const CHAPTER02_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "mill-arrival",
  requiredEncounterIds: [ambush.id, boss.id],
  stages: [
    { id: "mill-arrival", kind: "scene", title: "A trilha do moinho",
      prose: ["A pista de Alden leva o grupo por um caminho estreito entre a encosta e o antigo canal do moinho.",
        "Marcas de botas e rastros pequenos cruzam a lama. Mais adiante, mãos empunham armas atrás dos arbustos. A passagem não está abandonada."],
      ...CHAPTER02_MEDIA, nextStageId: "mill-ambush" },
    { id: "mill-ambush", kind: "encounter", title: "Emboscada dos goblins",
      prose: ["Goblins vigiam a trilha para que ninguém se aproxime do moinho. Eles saltam do mato e bloqueiam a estrada."],
      encounter: ambush, nextStageId: "mill-investigate", lootStage: 1,
      victoryText: "A trilha está livre. Há marcas de carroça e um caminho recente em direção ao moinho.",
      defeatText: "O grupo precisa recuar até o começo da trilha. Sua equipe e os itens são restaurados ao checkpoint deste encontro." },
    { id: "mill-investigate", kind: "scene", title: "As pistas na farinha",
      prose: ["O moinho está parado há décadas. Entre sacos rasgados, farinha úmida e engrenagens imóveis, vocês encontram marcas de uma carga pesada.",
        "Uma testemunha assustada sai de trás do muro baixo e chama o grupo."],
      nextStageId: "mara-choice" },
    { id: "mara-choice", kind: "choice", title: "O pedido de Mara",
      posterUrl: "/campaign/valedoria/scenes/ch02-mara-poster.webp",
      videoUrl: "/campaign/valedoria/ch02-mara.mp4",
      prose: ["Mara procura seu filho adulto, Tomé, que foi capturado quando seguia pela estrada. Ela viu os captores levá-lo ao galpão próximo da vala.",
        "O moinho fica logo adiante. Ajudar Mara é uma escolha sua e não é obrigatório para continuar a investigação."],
      options: [
        { id: "accept", label: "Aceitar missão: encontrar Tomé", description: "Investigar o galpão próximo da vala.", imageUrl: "/campaign/valedoria/scenes/ch02-branch-rescue.webp", routeBadge: "Desvio opcional · Resgate", nextStageId: "mill-rescue", event: "mara-accepted" },
        { id: "decline", label: "Recusar e seguir ao moinho", description: "Prosseguir com a missão principal.", imageUrl: "/campaign/valedoria/scenes/ch02-branch-mill.webp", routeBadge: "Rota direta · Moinho", nextStageId: "mill-boss", event: "mara-declined" },
      ] },
    { id: "mill-rescue", kind: "encounter", title: "Resgate no galpão",
      posterUrl: "/campaign/valedoria/scenes/ch02-branch-rescue.webp",
      prose: ["No galpão junto à vala, guardas mantêm a porta fechada. Tomé está vivo; liberte-o sem perder o rastro da pedra."],
      encounter: rescue, nextStageId: "tome-home", lootStage: 1, victoryEvent: "tome-rescued",
      optional: { skipToStageId: "mill-boss", event: "mara-abandoned" },
      victoryText: "O galpão está seguro. Tomé sai do esconderijo e agradece ao grupo.",
      defeatText: "Os guardas resistem. Você pode tentar novamente ou deixar a busca para seguir ao moinho." },
    { id: "tome-home", kind: "scene", title: "Tomé está a salvo",
      posterUrl: "/campaign/valedoria/scenes/ch02-branch-rescue.webp",
      prose: ["Tomé se reúne com Mara. Os dois agradecem a ajuda e partem para um lugar seguro.",
        "O resgate fica registrado na história do grupo. Agora é hora de retornar ao rastro da pedra."],
      nextStageId: "mill-boss" },
    { id: "mill-boss", kind: "encounter", title: "O Hobgoblin Capataz",
      posterUrl: "/campaign/valedoria/scenes/ch02-branch-mill.webp",
      prose: ["No interior do moinho, um hobgoblin de armadura e escudo comanda os últimos guardas.",
        "A pedra já seguiu viagem, mas o capataz guarda os registros da carga. Derrote-o para descobrir o próximo destino."],
      encounter: boss, nextStageId: "mill-ending", lootStage: 2, victoryEvent: "mill-captured",
      victoryText: "O capataz foi derrotado. O livro de carga traz uma marca antiga das minas de cobre.",
      defeatText: "O capataz defende a passagem. Reorganize o grupo e retome este encontro." },
    { id: "mill-ending", kind: "ending", title: "A pista das minas de cobre",
      posterUrl: "/campaign/valedoria/scenes/ch03-poster.webp",
      prose: ["O livro de carga revela que a pedra foi levada às antigas galerias de cobre, além da colina.",
        "Com o moinho seguro, o grupo pode se reorganizar antes de descer às minas."] },
  ],
};
