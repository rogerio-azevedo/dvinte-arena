import {validateSpentPreparationMutation} from "@/lib/server/gm-campaign/spent-preparations";
import {describe,expect,test} from "vitest";
import {applyGrimoireCommand} from "@/lib/server/grimoire";
import {buildGrimoireView} from "@/lib/game/grimoire-view";
import {combatantFromBuild} from "@/lib/game/build-character";
import {applyHeroVitalsToCombatant,extractHeroVitals} from "@/lib/game/gm-campaign/engine";
import {resolvePreparedSceneBuff,applyAction,startCombat} from "../combat/engine";
import {makeCombatant} from "../combat/factory";
import type {CharacterBuild} from "../types";

const abilities={str:14,dex:12,con:14,int:10,wis:20,cha:18};
const build=(overrides:Partial<CharacterBuild>={}):CharacterBuild=>({
  id:"domain-fixture",ownerId:"fixture",name:"Clérigo domínio",raceId:"human",classId:"cleric",level:13,alignment:"NB",
  deityId:"pelor",domains:["domain:sun","domain:strength"],baseScores:abilities,levelScores:{wis:3},
  skillRanks:{concentration:16},feats:["extend-spell","persistent-spell","divine-metamagic","extra-turning","extra-turning"],
  divineMetamagicFeatId:"persistent-spell",weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:78000,...overrides,
});
const map={width:12,height:10,walls:[]};
const prep=(b:CharacterBuild,spellId:string,slotCircle:number,metamagicFeatId:"extend-spell"|"persistent-spell")=>
 applyGrimoireCommand(b,{action:"prepare",spellId,slotCircle,slotKind:"domain",listId:"cleric",metamagicFeatId});
function unwrap(result:ReturnType<typeof applyGrimoireCommand>):CharacterBuild {
 if(!result.ok)throw new Error(result.error);
 return result.build;
}
describe("Metamagia convencional de domínio — slot e origem",()=>{
 test("Vestimenta Mágica Estendida ocupa domínio 4, deixa espaços normais intactos, débito por ocorrência e duração x2",()=>{
   const base=build(), b=unwrap(prep(base,"magic-vestment",4,"extend-spell"));
   expect(b.grimoire?.domainPreparedSpells?.["4"]).toBe("magic-vestment");
   expect(b.grimoire?.domainPreparedMetamagic?.["4"]).toEqual({spellId:"magic-vestment",featId:"extend-spell",nativeCircle:3,domainId:"domain:strength"});
   const view=buildGrimoireView(b).progressions[0]!.circles[4]!;
   expect(view.domainPrepared).toBe(1);expect(view.normalPrepared).toBe(0);
   expect(view.domainOccurrence).toMatchObject({nativeCircle:3,slotCircle:4,slotKind:"domain",metamagic:{kind:"extend-spell",projectedDurationPt:"×2"}});
   const hero=combatantFromBuild(b,{x:2,y:2});const entry=hero.preparedEntries!.find(e=>e.domainRestricted)!;
   expect(entry).toMatchObject({circle:4,executable:true,nativeDomainCircle:3,preparedMetamagic:{featId:"extend-spell"}});
   const buffed=resolvePreparedSceneBuff({party:[hero],actorId:hero.id,targetId:hero.id,preparedEntryId:entry.entryId,map,seed:123,elapsedRounds:1,magicVestmentTarget:"armor"}).party[0]!;
   expect(buffed.turnUndeadRemaining).toBe(hero.turnUndeadRemaining);
   expect(buffed.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
   expect(buffed.activeEffects?.find(e=>e.effectSpecId==="spell:magic-vestment:armor")).toMatchObject({durationRounds:15600,metamagic:{paidWithDmm:false}});
   const reloaded=combatantFromBuild(b,{x:2,y:2});
   applyHeroVitalsToCombatant(reloaded,extractHeroVitals(buffed,"2026-12-26T00:00:00Z"));
   expect(reloaded.preparedEntries?.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
   expect(()=>resolvePreparedSceneBuff({party:[reloaded],actorId:hero.id,targetId:hero.id,preparedEntryId:entry.entryId,map,seed:123,elapsedRounds:2})).toThrow(/indisponível/);
 });
 test("bloqueia círculo errado, domínio não possuído, alcance toque Persistente, ausência de talento, duplo slot e metadado adulterado",()=>{
   const base=build();
   expect(prep(base,"magic-vestment",5,"extend-spell").ok).toBe(false);
   expect(prep(base,"barkskin",3,"extend-spell").ok).toBe(false);
   expect(prep(base,"bulls-strength",8,"persistent-spell").ok).toBe(false);
   expect(prep({...base,feats:[]},"magic-vestment",4,"extend-spell").ok).toBe(false);
   const b=unwrap(prep(base,"magic-vestment",4,"extend-spell"));
   expect(prep(b,"magic-vestment",4,"extend-spell").ok).toBe(false);
   const corrupt=structuredClone(b);corrupt.grimoire!.domainPreparedMetamagic!["4"]!.domainId="domain:war";
   const actor=combatantFromBuild(corrupt,{x:2,y:2});
   expect(actor.preparedEntries?.find(e=>e.domainRestricted)).toMatchObject({executable:false});
 });
 test("Persistente convencional de Recitação do domínio Purificação usa nativo 3 e slot 9, sem DMM e sem virar carga comum",()=>{
   const base=build({level:17,domains:["domain:sun","domain:purification"]});
   const b=unwrap(prep(base,"recitation",9,"persistent-spell"));
   const actor=combatantFromBuild(b,{x:2,y:2});actor.initiativeBonus=99;
   const entry=actor.preparedEntries!.find(e=>e.domainRestricted)!;
   expect(entry).toMatchObject({circle:9,nativeDomainCircle:3,executable:true});
   const foe=makeCombatant({id:"foe",name:"alvo",team:"monsters",kind:"monster",position:{x:10,y:8},abilities,bab:0,hp:100,attacks:[]});
   const state=startCombat({party:[actor],monsters:[foe],map,seed:200});
   const cast={type:"cast",actorId:actor.id,targetId:actor.id,spellId:"recitation",preparedEntryId:entry.entryId} as const;
   expect(()=>applyAction(state,{...cast,preparedEntryId:undefined})).toThrow();
   expect(()=>applyAction(state,{...cast,metamagic:{featId:"persistent-spell",paidWithDmm:true}})).toThrow();
   const updated=applyAction(state,cast).combatants.find(c=>c.id===actor.id)!;
   expect(updated.turnUndeadRemaining).toBe(actor.turnUndeadRemaining);
   expect(updated.activeEffects?.find(e=>e.effectSpecId==="spell:recitation")).toMatchObject({durationRounds:14400,metamagic:{paidWithDmm:false}});
 });
 test("substituir, remover, descansar e retirar domínio não deixam metamagia órfã",()=>{
   const b=unwrap(prep(build(),"magic-vestment",4,"extend-spell"));
   const replace=unwrap(applyGrimoireCommand(b,{action:"replace",removeSpellId:"magic-vestment",addSpellId:"bulls-strength",slotCircle:4,listId:"cleric",slotKind:"domain",storageKey:"4"}));
   expect(replace.grimoire?.domainPreparedSpells?.["4"]).toBe("bulls-strength");
   expect(replace.grimoire?.domainPreparedMetamagic?.["4"]).toBeUndefined();
   const removed=unwrap(applyGrimoireCommand(b,{action:"unprepare",spellId:"magic-vestment",slotCircle:4,slotKind:"domain",storageKey:"4"}));
   expect(removed.grimoire?.domainPreparedMetamagic?.["4"]).toBeUndefined();
   const rest=unwrap(applyGrimoireCommand(b,{action:"rest",clearPrepared:false}));
   expect(rest.grimoire?.domainPreparedMetamagic?.["4"]).toEqual(b.grimoire?.domainPreparedMetamagic?.["4"]);
   const clear=unwrap(applyGrimoireCommand(b,{action:"rest",clearPrepared:true,listId:"cleric",circle:4}));
   expect(clear.grimoire?.domainPreparedMetamagic?.["4"]).toBeUndefined();
   const domains=unwrap(applyGrimoireCommand(b,{action:"set-domains",domains:["domain:sun","domain:healing"]}));
   expect(domains.grimoire?.domainPreparedSpells?.["4"]).toBeUndefined();
   expect(domains.grimoire?.domainPreparedMetamagic?.["4"]).toBeUndefined();
 });
 test("DMM de domínio usa o preparo normal reservado, debitando pool em vez de slot adicional",()=>{
   const b=unwrap(applyGrimoireCommand(build({domains:["domain:sun","domain:purification"]}),{action:"prepare",spellId:"recitation",slotCircle:3,slotKind:"domain"}));
   const hero=combatantFromBuild(b,{x:2,y:2});
   const e=hero.preparedEntries!.find(x=>x.domainRestricted)!;expect(e.nativeDomainCircle).toBe(3);
   const result=resolvePreparedSceneBuff({party:[hero],actorId:hero.id,targetId:hero.id,preparedEntryId:e.entryId,map,seed:123,elapsedRounds:1,metamagic:{featId:"persistent-spell",paidWithDmm:true}}).party[0]!;
   expect(result.turnUndeadRemaining).toBe((hero.turnUndeadRemaining??0)-7);
   expect(result.preparedEntries?.find(x=>x.entryId===e.entryId)?.spent).toBe(true);
   expect(result.activeEffects?.find(x=>x.effectSpecId==="spell:recitation")).toMatchObject({durationRounds:14400});
 });
});

test("slot reservado gasto não pode ser trocado para recarregar, mas slot de outro círculo pode; preparo normal mantém identidade",()=>{
 const b=unwrap(prep(build(),"magic-vestment",4,"extend-spell"));
 const domain="prep:cleric:4:dom:magic-vestment";
 const replacement=unwrap(applyGrimoireCommand(b,{action:"replace",removeSpellId:"magic-vestment",addSpellId:"bulls-strength",slotCircle:4,slotKind:"domain"}));
 expect(validateSpentPreparationMutation(b,replacement,[domain])).toMatch(/domínio.*gasto/);
 const free=unwrap(applyGrimoireCommand(b,{action:"prepare",spellId:"bulls-strength",slotCircle:3,slotKind:"domain"}));
 expect(validateSpentPreparationMutation(b,free,[domain])).toBeNull();
 const normal=unwrap(applyGrimoireCommand(b,{action:"prepare",spellId:"bless",slotCircle:1}));
 const spent="prep:cleric:1:0:bless";
 const remove=unwrap(applyGrimoireCommand(normal,{action:"unprepare",spellId:"bless",slotCircle:1,slotKind:"normal"}));
 expect(validateSpentPreparationMutation(normal,remove,[spent])).toMatch(/normal.*gasto/);
 const append=unwrap(applyGrimoireCommand(normal,{action:"prepare",spellId:"bless",slotCircle:1,slotKind:"normal"}));
 expect(validateSpentPreparationMutation(normal,append,[spent])).toBeNull();
});

test("dados legados não criam segunda reserva de domínio por alias ou preparo implícito",()=>{
 const base=build({domains:["domain:sun","domain:plant"],grimoire:{preparedSpells:{"3":["barkskin"]}}});
 expect(prep(base,"barkskin",3,"extend-spell").ok).toBe(false);
 const prepared=unwrap(prep(build(),"magic-vestment",4,"extend-spell"));
 const duplicate=structuredClone(prepared);duplicate.grimoire!.domainPreparedSpells!["cleric:4"]="magic-vestment";
 duplicate.grimoire!.domainPreparedMetamagic!["cleric:4"]=duplicate.grimoire!.domainPreparedMetamagic!["4"]!;
 const actor=combatantFromBuild(duplicate,{x:2,y:2});
 expect(actor.preparedEntries?.filter(e=>e.domainRestricted&&e.circle===4)).toHaveLength(1);
});
