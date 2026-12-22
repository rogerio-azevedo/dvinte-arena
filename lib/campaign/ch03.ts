import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position } from "@/lib/rules/types";

const partySpawns: Position[] = [{x:2,y:4},{x:2,y:6},{x:3,y:3},{x:3,y:7},{x:1,y:3},{x:1,y:7}];
const enemySpawns: Position[] = [{x:11,y:4},{x:11,y:6},{x:12,y:3},{x:12,y:7},{x:13,y:4},{x:13,y:6}];
function chamber(id:string,title:string,objective:string,scenarioName:string,walls:string[],rosterStrategy:CampaignEncounterSpec["rosterStrategy"],baseSeed:number,clue:string):CampaignEncounterSpec {
  return {id,title,objective,recommendedLevel:2,map:{width:16,height:11,walls,background:"/maps/masmorra.jpg",scenarioName},partySpawns,enemySpawns,rosterStrategy,baseSeed,pilotRewards:{storyXpEach:0,milestoneTitle:title,clueItems:[clue]}};
}
const patrol=chamber("valdoria-ch03-patrol","Patrulha das galerias","Derrote os kobolds lanceiros que vigiam a entrada.","Galeria de extração",["5,2","5,3","5,7","5,8","8,4","8,6","10,2","10,8"],"kobolds-copper-patrol",3301,"As marcas do livro coincidem com as da entrada.");
const ronda=chamber("valdoria-ch03-ronda","Ronda do contramestre","Derrote o contramestre kobold e os guardas da galeria.","Galeria da ronda",["6,2","6,3","6,7","6,8","9,4","9,6"],"kobolds-copper-ronda",3302,"Uma passagem secundária contorna o posto de vigia.");
const guardian=chamber("valdoria-ch03-guardian","Guardião das minas","Derrote o Guardião Kobold e encontre o registro da transferência.","Câmara do guardião",["6,2","6,3","6,8","9,2","9,8","10,5"],"kobolds-copper-guardian",3303,"A pedra foi levada às catacumbas.");

export const CHAPTER03_JOURNEY:CampaignJourneyDefinition={
 firstStageId:"copper-arrival",
 requiredEncounterIds:[patrol.id,guardian.id],
 stages:[
  {id:"copper-arrival",kind:"scene",title:"A entrada das Minas de Cobre",prose:["O livro de carga do capataz aponta para uma galeria desativada além da colina. O último carro deixou sulcos profundos e poeira avermelhada nas pedras.","Lá dentro, tochas tremem sobre a rocha. Kobolds guardam a passagem por onde a pedra foi transportada. Mais ao fundo, vocês ouvem o som de correntes e picaretas."],nextStageId:"copper-patrol"},
  {id:"copper-patrol",kind:"encounter",title:"Patrulha de kobolds lanceiros",prose:["Uma patrulha bloqueia a galeria estreita. As lanças estão erguidas; a trilha da carga passa por trás dos guardas."],encounter:patrol,nextStageId:"copper-parley",lootStage:2,victoryText:"A patrulha cede. Atrás do posto de ronda, vocês encontram mineiros adultos obrigados a trabalhar nas galerias.",defeatText:"A patrulha fecha a passagem. Retomem o encontro da entrada sem perder as recompensas anteriores."},
  {id:"copper-parley",kind:"choice",title:"A trégua na galeria",prose:["Um mineiro se aproxima, acompanhado por um vigia desconfiado. Ele viu o carro da pedra atravessar as minas; poderá apontar um atalho se o grupo mostrar o livro de carga e prometer libertar os trabalhadores.","A outra rota passa pelo contramestre e pela ronda armada. É possível confrontá-los ou seguir em segurança pelo túnel indicado."],options:[
    {id:"truce",label:"Mostrar o livro e prometer libertar os mineiros",description:"Negociar passagem segura; sem combate ou recompensa fictícia.",nextStageId:"copper-safe-passage",event:"copper-truce"},
    {id:"force",label:"Forçar a passagem",description:"Enfrentar o contramestre e sua ronda.",nextStageId:"copper-ronda",event:"copper-force"},
  ]},
  {id:"copper-safe-passage",kind:"scene",title:"Passagem segura",prose:["O vigia reconhece as marcas do capataz e permite que vocês passem. Os mineiros se dirigem ao túnel de saída; o grupo mantém a promessa e segue pelo atalho.","Sem um novo combate, não há XP nem saque adicionais."],nextStageId:"copper-guardian"},
  {id:"copper-ronda",kind:"encounter",title:"A ronda do contramestre",prose:["O contramestre ergue a lança, e os guardas tomam posição na galeria lateral. Derrotá-los abre a passagem, mas o caminho de retorno continua disponível."],encounter:ronda,nextStageId:"copper-guardian",lootStage:2,victoryEvent:"copper-ronda-won",optional:{skipToStageId:"copper-retreat",event:"copper-ronda-retreated"},victoryText:"A ronda foi derrotada. Os mineiros indicam a câmara onde o registro de transferência foi guardado.",defeatText:"A ronda resiste. Vocês podem tentar novamente ou recuar por um túnel lateral em direção ao guardião."},
  {id:"copper-retreat",kind:"scene",title:"O túnel lateral",prose:["O grupo contorna a ronda pelo corredor secundário. Não há prêmio por esse encontro; a busca pela pedra continua."],nextStageId:"copper-guardian"},
  {id:"copper-guardian",kind:"encounter",title:"O Guardião Kobold",prose:["Um guardião de elmo e lança de sílex protege a câmara de transferência. Os registros da carga estão no fundo, junto aos restos de um antigo elevador.","É o último obstáculo antes de descobrir o destino da pedra."],encounter:guardian,nextStageId:"copper-ending",lootStage:3,victoryEvent:"copper-guardian-won",victoryText:"O guardião foi vencido. O registro revela que a pedra desceu às catacumbas.",defeatText:"O guardião mantém a câmara fechada. Retomem este encontro; os marcos anteriores continuam salvos."},
  {id:"copper-ending",kind:"ending",title:"O registro das catacumbas",prose:["No livro de transferência, há uma anotação: a pedra desceu às catacumbas do vale. Ao lado, um desenho mostra a entrada da antiga cripta.","Com o caminho das minas encerrado, o grupo pode se reorganizar antes de descer entre os mortos inquietos."]},
 ]
};
