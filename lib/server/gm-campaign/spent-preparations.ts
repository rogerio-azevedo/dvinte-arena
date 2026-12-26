import { defaultGrimoireListId, parseGrimoireCircleKey } from "@/lib/game/grimoire-view";
import { effectiveCasterProgressions } from "@/lib/game/multiclass";
import type { CharacterBuild } from "@/lib/rules/types";

function fingerprints(build:CharacterBuild,listId:string,circle:number,domain:boolean,throughIndex?:number):string {
  const defaultList=defaultGrimoireListId(build,effectiveCasterProgressions(build));
  const map=domain ? build.grimoire?.domainPreparedSpells : build.grimoire?.preparedSpells;
  const entries=Object.entries(map??{}).filter(([key])=>{
    const parsed=parseGrimoireCircleKey(key,defaultList);
    return parsed?.listId===listId&&parsed.circle===circle;
  }).map(([key,spells])=>{
    if(domain)return [key,spells,build.grimoire?.domainPreparedMetamagic?.[key]??null];
    const list=Array.isArray(spells)?spells:[];
    const prefix=throughIndex===undefined?list:list.slice(0,throughIndex+1);
    return [key,prefix,prefix.map((_,i)=>build.grimoire?.preparedMetamagic?.[key]?.[i]??null)];
  });
  return JSON.stringify(entries);
}

/** A identidade gasta inclui magia/índice; não permita trocar a identidade para
 * recuperar uma utilização diária. Repreparo de outro círculo e preenchimento
 * de vaga normal ainda não usada ao final do mesmo círculo permanecem legais.
 * Só o descanso real da campanha zera os IDs gastos, não a edição da ficha. */
export function validateSpentPreparationMutation(before:CharacterBuild,after:CharacterBuild,spent:readonly string[]|undefined):string|null {
  for(const entryId of spent??[]){
    const match=/^prep:([^:]+):([0-9]):(dom|[0-9]+):/.exec(entryId);
    if(!match)continue;
    const [,listId,circleValue,occurrence]=match;
    const circle=Number(circleValue),domain=occurrence==="dom";
    const throughIndex=domain?undefined:Number(occurrence);
    if(fingerprints(before,listId!,circle,domain,throughIndex)!==fingerprints(after,listId!,circle,domain,throughIndex)){
      return `O espaço ${domain?"de domínio":"normal"} do ${circle}º círculo já foi gasto hoje. Aguarde o descanso longo na Mesa.`;
    }
  }
  return null;
}
