import { describe,expect,it } from "vitest";
import { makeCombatant } from "../../combat/factory";
import { resolveCriticalNonDamagingSpellRay,resolveNonDamagingSpellRay,startCombat } from "../../combat/engine";
import type { Rng } from "../../dice";
import type { Combatant } from "../../types";

function fixture(override: Partial<Combatant> = {}) {
  const caster = makeCombatant({id:"caster",name:"Mago",team:"party",position:{x:2,y:2},hp:50,abilities:{str:10,dex:14,con:12,int:18,wis:10,cha:10},bab:5,attacks:[],speed:30});
  const target = Object.assign(makeCombatant({id:"target",name:"Alvo",team:"monsters",position:{x:5,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[],speed:30}),override);
  const state = startCombat({seed:501,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3"});
  state.turnIndex = state.initiative.findIndex(e=>e.id===caster.id);
  return state;
}
function trustedRolls(...values:number[]) {
  let count = 0;
  const rng:Rng = {next:()=>{if(count>=values.length)throw new Error("rolagem extra inesperada");return values[count++]!;},state:()=>count};
  return rng;
}
const spell = {id:"ray-of-exhaustion",name:"Raio da Exaustão"};
describe("primitiva interna de raio sem dano (nenhuma rota registrada)",()=>{
  it("natural 20 e CA de toque não produzem dano, crítico, riders nem gasto de turno/slot",()=>{
    for(const roll of [0.999,0.65]) {
      const s=fixture();const rng=trustedRolls(roll);
      const hp=s.combatants.find(c=>c.id==="target")!.hp;
      const cursor=s.turnIndex, start=s.log.length;
      expect(resolveNonDamagingSpellRay(s,"caster","target",spell,35,rng)).toBe(true);
      expect(rng.state()).toBe(1);
      expect(s.combatants.find(c=>c.id==="target")!.hp).toBe(hp);
      expect(s.turnIndex).toBe(cursor);
      const events=s.log.slice(start);
      expect(events.some(e=>e.type==="hit"&&e.attackKind==="ranged-touch")).toBe(true);
      expect(events.some(e=>e.type==="damage"||e.type.startsWith("crit"))).toBe(false);
    }
  });
  it("natural 1 falha mesmo com bônus e não chama nenhuma rolagem de dano",()=>{
    const s=fixture(),rng=trustedRolls(0);
    expect(resolveNonDamagingSpellRay(s,"caster","target",spell,35,rng)).toBe(false);
    expect(rng.state()).toBe(1);
    expect(s.combatants.find(c=>c.id==="target")!.hp).toBe(100);
  });
  it("camuflagem resolve após a CA de toque: hit intermediário não entrega a magia",()=>{
    const s=fixture({activeEffects:[{id:"blur",effectSpecId:"spell:blur",conditions:[],appliedRound:1,concealmentPercent:20}]});
    const rng=trustedRolls(0.999,0);
    expect(resolveNonDamagingSpellRay(s,"caster","target",spell,35,rng)).toBe(false);
    expect(rng.state()).toBe(2);
    expect(s.combatants.find(c=>c.id==="target")!.hp).toBe(100);
    expect(s.log.some(e=>e.type==="miss"&&e.attackKind==="ranged-touch")).toBe(true);
  });
  it("LoE bloqueada não consome RNG",()=>{
    const s=fixture(),rng=trustedRolls();
    s.map.walls=["3,2","3,1","3,3"];
    const frozen=structuredClone(s);
    expect(resolveNonDamagingSpellRay(s,"caster","target",spell,35,rng)).toBe(false);
    expect(s).toEqual(frozen);
  });
  it("alcance inválido/longínquo rejeita sem RNG ou mutação",()=>{
    const s=fixture(),frozen=structuredClone(s),rng=trustedRolls();
    expect(resolveNonDamagingSpellRay(s,"caster","target",spell,5,rng)).toBe(false);
    expect(resolveNonDamagingSpellRay(s,"caster","target",spell,NaN,rng)).toBe(false);
    expect(s).toEqual(frozen);
  });
});

describe("raio sem dano com crítico explicitamente suportado",()=>{
  const ray={id:"enervation",name:"Enervação"};
  it.each([[0.999,true],[0,false]])("confirma ameaça por CA toque sem dano: %s",(confirm,criticalConfirmed)=>{
    const state=fixture(),rng=trustedRolls(0.999,confirm),result=resolveCriticalNonDamagingSpellRay(state,"caster","target",ray,35,rng);
    expect(result).toEqual({hit:true,criticalConfirmed});
    expect(rng.state()).toBe(2);
    expect(state.combatants.find(c=>c.id==="target")!.hp).toBe(100);
    expect(state.log.some(e=>e.type==="damage")).toBe(false);
  });
  it("imunidade a crítico não rola confirmação nem aplica dano",()=>{
    const state=fixture({undead:true}),rng=trustedRolls(0.999);
    expect(resolveCriticalNonDamagingSpellRay(state,"caster","target",ray,35,rng)).toEqual({hit:true,criticalConfirmed:false});
    expect(rng.state()).toBe(1);
  });
  it("camuflagem impede confirmação e entrega",()=>{
    const state=fixture({activeEffects:[{id:"blur",effectSpecId:"spell:blur",conditions:[],appliedRound:1,concealmentPercent:20}]}),rng=trustedRolls(0.999,0);
    expect(resolveCriticalNonDamagingSpellRay(state,"caster","target",ray,35,rng)).toEqual({hit:false,criticalConfirmed:false});
    expect(rng.state()).toBe(2);
  });
});
