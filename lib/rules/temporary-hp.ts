import type { ActiveEffect, TemporaryHpSource } from "./types";

type TempHpState = { tempHp?: number; tempHpSources?: TemporaryHpSource[]; activeEffects?: ActiveEffect[] };

function normalize(value: number | undefined): number {
  return Math.max(0, Math.floor(Number.isFinite(value) ? value! : 0));
}

/** Snapshots antigos sem origem identificada preservam seu saldo, sem inventar fonte. */
function initialize(state:TempHpState):TemporaryHpSource[] {
  state.tempHpSources ??= normalize(state.tempHp) > 0
    ? [{sourceId:"legacy",remaining:normalize(state.tempHp)}]
    : [];
  return state.tempHpSources;
}

function sum(state:TempHpState):void {
  state.tempHpSources = (state.tempHpSources ?? []).filter(p=>p.remaining>0);
  state.tempHp = state.tempHpSources.reduce((total,p)=>total+p.remaining,0);
}

/** 3.5 Rules Compendium/FAQ: mesma fonte não soma; fontes distintas somam.
 * Reservas são ordenadas pela aquisição para consumir primeiro a mais antiga. */
export function grantTemporaryHp(state:TempHpState,sourceId:string,amount:number,effectId:string):void {
  let value=normalize(amount);
  if(value<=0)return;
  const pools=initialize(state);
  const legacyIndex=pools.findIndex(p=>p.sourceId==="legacy");
  if(legacyIndex>=0) {
    const legacy=pools[legacyIndex]!;
    const known=new Set(["spell:aid","spell:divine-power","spell:vampiric-touch","spell:false-life"]);
    const candidates=(state.activeEffects??[]).filter(e=>e.id!==effectId&&known.has(e.effectSpecId));
    // Um único efeito antigo distinto permite atribuir o saldo pré-migração.
    // Sem origem verificável não some arbitrariamente uma segunda aplicação.
    const distinct=candidates.length===1 && candidates[0]!.effectSpecId!==sourceId &&
      !pools.some(p=>p.sourceId===candidates[0]!.effectSpecId);
    if(distinct) {
      legacy.sourceId=candidates[0]!.effectSpecId;
      legacy.effectId=candidates[0]!.id;
    } else {
      value=Math.max(value,legacy.remaining);
      pools.splice(legacyIndex,1);
    }
  }
  const prior=pools.findIndex(p=>p.sourceId===sourceId);
  const old=prior>=0?pools[prior]:undefined;
  if(old && old.remaining>=value) {
    // Reaplicação do mesmo efeito pode trocar o ID interno preservando a duração maior.
    if(!state.activeEffects?.some(e=>e.id===old.effectId))old.effectId=effectId;
  } else {
    if(prior>=0)pools.splice(prior,1);
    pools.push({sourceId,remaining:value,effectId});
  }
  sum(state);
}

/** Retira dano dos PV temporários cronologicamente. */
export function absorbTemporaryHp(state:TempHpState,amount:number):number {
  const pools=initialize(state);
  let remaining=Math.max(0,amount);
  for(const pool of pools){
    const used=Math.min(pool.remaining,remaining);
    pool.remaining-=used;remaining-=used;
    if(remaining<=0)break;
  }
  // False Life ends when its single pool is fully discharged (no residual buff label).
  if(pools.some(p=>p.sourceId==="spell:false-life"&&p.remaining===0)) {
    state.activeEffects=state.activeEffects?.filter(e=>e.effectSpecId!=="spell:false-life");
  }
  sum(state);
  return amount-remaining;
}

/** Remove exclusivamente a reserva cujo efeito não existe mais. Legado sem origem
 * é mantido até limpeza/descanso explícito (comportamento anterior). */
export function reconcileTemporaryHpSources(state:TempHpState):void {
  if(!state.tempHpSources)return;
  const active=new Set((state.activeEffects??[]).map(e=>e.id));
  state.tempHpSources=state.tempHpSources.filter(p=>!p.effectId||active.has(p.effectId));
  sum(state);
}

export function clearLegacyTemporaryHp(state:TempHpState):void {
  if(!state.tempHpSources){delete state.tempHp;return;}
  state.tempHpSources=state.tempHpSources.filter(p=>p.sourceId!=="legacy");
  sum(state);
}

export function clearTemporaryHp(state:TempHpState):void {
  if(state.tempHpSources)state.tempHpSources=[];
  state.tempHp=0;
}
