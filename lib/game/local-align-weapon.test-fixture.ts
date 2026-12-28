import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {startCombat} from "@/lib/rules/combat/engine";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {CharacterBuild} from "@/lib/rules/types";
export function createLocalAlignFixture(){
  const base:CharacterBuild={id:"align-ui-synth",name:"Ramza synthetic",raceId:"human",classId:"cleric",level:13,
    alignment:"NB",baseScores:{str:18,dex:10,con:14,int:10,wis:17,cha:14},levelScores:{},skillRanks:{},feats:[],
    weaponId:"mace",armorId:null,shieldId:null,gear:{},spells:[],grimoire:{preparedSpells:{"cleric:2":["align-weapon","align-weapon"]}},
    xp:78000,goldCp:15000000};
  const b=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:["ability-weap-flaming"]});
  if(!b.ok||!b.ledgerEntry?.instanceId)throw new Error("fixture");
  const equipped=equipItemByInstance(b.build,{instanceId:b.ledgerEntry.instanceId,slot:"weapon"});
  if(!equipped.ok)throw new Error(equipped.error);
  const hero=combatantFromBuild(equipped.build,{x:2,y:2});
  const enemy=makeCombatant({id:"align-ui-enemy",name:"Alvo",team:"monsters",position:{x:8,y:8},hp:1000,bab:1,
    abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const state=startCombat({seed:7002,party:[hero],monsters:[enemy],map:{width:16,height:16,walls:[]},rulesVersion:"tactics-v2"});
  const actor=state.combatants.find(c=>c.id===hero.id)!;
  state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
  return {state,actor,build:equipped.build,instanceId:b.ledgerEntry.instanceId};
}
