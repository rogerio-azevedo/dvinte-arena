/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PostCombatBar } from "./PostCombatBar";
import { createInitialCampaignSave, startChapterCombat, updateActiveCombat } from "@/lib/campaign/storage";
import { defaultPilotParty } from "@/lib/campaign/party";
import { beginPostCombatExploration, getMatchingActiveCue, getPostCombatQuizForViewer, orderPostCombatQuizChoices, interactInPostCombat, moveHeroInPostCombat, reactToPostCombatSense } from "@/lib/campaign/post-combat";

function fixture() {
  const base=startChapterCombat(createInitialCampaignSave(defaultPilotParty(),"2026-12-24T00:00:00.000Z"));
  const combat=structuredClone(base.activeCombat!);
  for(const unit of combat.combatants) if(unit.team==="monsters"){unit.hp=-10;unit.conditions=["dead"];}
  combat.status="party_won";
  let save=beginPostCombatExploration(updateActiveCombat(base,combat,"2026-12-24T00:01:00.000Z"),"2026-12-24T00:02:00.000Z");
  const heroId=save.party[0]!.id;
  save=moveHeroInPostCombat(save,heroId,{x:10,y:3},Date.now());
  const active=save;
  save={...save,party:save.party.map(h=>h.id===heroId?{...h,skillRanks:{...h.skillRanks,listen:20,search:20}}:h)};
  save=reactToPostCombatSense(save,heroId,"listen","cloth-rustle",Date.now());
  const result=interactInPostCombat(save,heroId,"ch01-boot-tracks");
  return {active,result,heroId};
}
afterEach(cleanup);

test("exibe integralmente a pista real do retalho em legenda legível e mantém Procurar acionável",()=>{
  const {result,heroId}=fixture();
  const onSearch=vi.fn();
  render(<PostCombatBar save={result} combat={result.activeCombat!} postCombat={result.postCombat!} builds={result.party} activeHeroId={heroId} muted
    canSwitchHero onSelectHero={vi.fn()} onSense={vi.fn()} onSearch={onSearch} onInteract={vi.fn()}/>);
  const status=screen.getByRole("status",{name:"Resultado da exploração"});
  expect(status.textContent).toContain("O retalho está manchado de farinha antiga e óleo de engrenagem");
  expect(status.textContent).toContain("6 po perdidos na fuga");
  expect(status.className).toContain("text-sm");
  expect(status.className).toContain("sm:text-base");
  expect(status.className).toContain("leading-relaxed");
  expect(status.className).toContain("overflow-y-auto");
  expect(status.className).toContain("max-w-full");
  fireEvent.click(screen.getByRole("button",{name:/Procurar/}));expect(onSearch).toHaveBeenCalledWith(heroId);
});

test("CC segue opcional e legenda sensorial não substitui o resultado nem os controles",()=>{
  const {active,heroId}=fixture();
  const onSearch=vi.fn();
  render(<PostCombatBar save={active} combat={active.activeCombat!} postCombat={active.postCombat!} builds={active.party} activeHeroId={heroId} muted
    onSense={vi.fn()} onSearch={onSearch} onInteract={vi.fn()}/>);
  const cc=screen.getByRole("button",{name:"CC"});
  expect(screen.queryByRole("status",{name:"Legenda sensorial"})).toBeNull();
  fireEvent.click(cc);
  const sensory=screen.getByRole("status",{name:"Legenda sensorial"});
  expect(sensory.textContent).toContain("Legenda sensorial:");
  expect(sensory.className).toContain("text-sm");
  expect(screen.getByRole("status",{name:"Resultado da exploração"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Procurar/}));expect(onSearch).toHaveBeenCalledWith(heroId);
  fireEvent.click(cc);expect(screen.queryByRole("status",{name:"Legenda sensorial"})).toBeNull();
});


test("pergunta mostra somente escolhas embaralhadas e envia o ID canônico; abrir novamente mantém a ordem",()=>{
  const {active,heroId}=fixture();
  const spec=getMatchingActiveCue(active,"listen")!.spec;
  const cue=active.postCombat!.activeCue!;
  let n=0; while(orderPostCombatQuizChoices(spec.options,cue.occurrenceId)[0]?.id===spec.correctOptionId){cue.occurrenceId=`${spec.id}:test:${n++}`;}
  const quiz=getPostCombatQuizForViewer(active,"listen")!;
  const onSense=vi.fn();
  render(<PostCombatBar save={active} combat={active.activeCombat!} postCombat={active.postCombat!} builds={active.party} activeHeroId={heroId} muted
    onSense={onSense} onSearch={vi.fn()} onInteract={vi.fn()}/>);
  const open=()=>fireEvent.click(screen.getByRole("button",{name:/Ouvi algo/}));
  const labels=()=>within(screen.getByRole("dialog",{name:"Confirmação de percepção"})).getAllByRole("button").slice(1).map(btn=>btn.textContent);
  open();expect(labels()).toEqual(quiz.choices.map(c=>c.label));
  const dialog=screen.getByRole("dialog",{name:"Confirmação de percepção"});
  expect(dialog.outerHTML).not.toMatch(/correctOptionId|isCorrect|data-correct/);
  fireEvent.click(within(dialog).getByRole("button",{name:"×"}));open();
  expect(labels()).toEqual(quiz.choices.map(c=>c.label));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:quiz.choices.find(c=>c.id===spec.correctOptionId)!.label}));
  expect(onSense).toHaveBeenCalledWith(heroId,"listen",spec.correctOptionId);
});
