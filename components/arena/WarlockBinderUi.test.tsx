// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CompendiumProvider } from "@/components/compendium/CompendiumContext";
import { ActionBar, canCastDefensively } from "@/components/arena/ActionBar";
import { HeroLine } from "@/components/arena/HeroCard";
import { ClassesPanel } from "@/components/sheet/ClassesPanel";
import { StatBlock } from "@/components/sheet/StatBlock";
import { buildBaltazarCandidateExecutableBlueprint } from "@/lib/game/baltazar-legacy";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { ArenaMap, CombatAction } from "@/lib/rules/types";
import { compileAndValidateCharacterBlueprint } from "@/lib/server/gm-copilot/character-build";

afterEach(cleanup);

const OPEN_MAP: ArenaMap = { width: 14, height: 10, walls: [] };

function makeBaltazarInCombat(opts?: { conDamage?: number; noCon?: boolean; armedShield?: boolean }) {
  const compiled = compileAndValidateCharacterBlueprint(
    buildBaltazarCandidateExecutableBlueprint(),
    {
      seed: 2701,
      allowLegacyImport: true,
      legacyImportActor: { userId: "gm-test", campaignId: "camp-test" },
    },
  );
  const build = compiled.build!;
  const baltazar = combatantFromBuild(build, { x: 5, y: 5 });
  if (opts?.conDamage) {
    baltazar.abilityDamage = { con: opts.conDamage };
  }
  if (opts?.noCon) {
    baltazar.hasNoConScore = true;
    baltazar.construct = true;
  }
  if (opts?.armedShield) {
    baltazar.hellfireShieldArmed = true;
  }
  const goblin = makeCombatant({
    id: "m-goblin",
    name: "Goblin Guardião",
    team: "monsters",
    kind: "monster",
    position: { x: 7, y: 5 }, // 10 ft / 3 m -> in range of BOTH Eldritch Blast AND Eldritch Glaive!
    abilities: { str: 12, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
    hp: 30,
    bab: 2,
    attacks: [
      {
        id: "spear",
        name: "Lança",
        kind: "melee",
        damage: "1d6",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 1,
      },
    ],
  });
  const combat = startCombat({ seed: 11, party: [baltazar], monsters: [goblin], map: OPEN_MAP });
  combat.turnIndex = combat.initiative.findIndex((i) => i.id === baltazar.id);
  const liveActor = combat.combatants.find((c) => c.id === baltazar.id)!;
  if (opts?.conDamage) {
    liveActor.abilityDamage = { con: opts.conDamage };
  }
  return { build, summary: summarizeBuild(build), combat, actor: liveActor };
}

describe("Fatia F — Warlock, Hellfire, Binder & GSA UI (390px phone + desktop + sheet)", () => {
  test("390px phone ActionBar exposes Rajada, Glaive, Fogo Infernal toggle (-1 CON), essences, CON badge & Naberius badge", () => {
    const { combat, actor } = makeBaltazarInCombat({ conDamage: 1 });
    const legal = getLegalActions(combat, actor.id);
    const onAction = vi.fn<(a: CombatAction) => void>();

    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Escolha uma ação"
        disabled={false}
        phone
        combatantNames={{ "m-goblin": "Goblin Guardião" }}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    // Status pills visible in contextual strip
    expect(screen.getByText(/CON 14\/15/i)).toBeTruthy();
    expect(screen.getByText(/Naberius \(Bom\)/i)).toBeTruthy();

    // Quick toggle Fogo Infernal flips Rajada 6d6 -> Infernal 12d6
    expect(screen.getByRole("button", { name: /Rajada 6d6/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Fogo Infernal −1 CON/i }));
    const invBtn = screen.getByRole("button", { name: /Infernal 12d6/i });
    fireEvent.click(invBtn);

    // BottomSheet opens with essence chips, Rajada Infernal & Glaive Infernal
    expect(screen.getByText(/Invocações do Bruxo/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Rajada de Enxofre/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Glaive Infernal → Goblin Guardião/i })).toBeTruthy();

    // Select Brimstone essence and fire Hellfire Blast
    fireEvent.click(screen.getByRole("button", { name: /Rajada de Enxofre/i }));
    fireEvent.click(screen.getByRole("button", { name: /Rajada Infernal → Goblin Guardião/i }));
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "eldritch-blast",
        actorId: actor.id,
        targetId: "m-goblin",
        hellfire: true,
        essenceId: "brimstone-blast",
      }),
    );
  });

  test.each([false, true])("known choices stay visible on desktop/mobile, even out of range or after the standard action (phone=%s)", (phone) => {
    const { combat, actor } = makeBaltazarInCombat();
    const target = combat.combatants.find((c) => c.id === "m-goblin")!;
    target.position = { x: 11, y: 5 }; // 30 ft: no Glaive action
    actor.usedStandard = true;
    const legal = getLegalActions(combat, actor.id);
    expect(legal.some(a => a.type === "eldritch-glaive" || a.type === "eldritch-blast")).toBe(false);
    const onAction = vi.fn();
    render(<ActionBar actor={actor} mode="attack" spellId={null} legal={legal} hint="Escolha" disabled={false}
      phone={phone} combatantNames={{"m-goblin":"Goblin Guardião"}} onMode={() => {}} onSpell={() => {}} onAction={onAction}/>);
    fireEvent.click(screen.getByRole("button", {name:/Invocações · Rajada 6d6/i}));
    expect(screen.getByText(/Glaive Mística \(rodada completa/i)).toBeTruthy();
    expect(screen.getByText(/Rodada completa indisponível/i)).toBeTruthy();
    expect(screen.getByRole("button",{name:/Lança Mística/i})).toBeTruthy();
    expect(screen.getByRole("button",{name:/Rajada de Enxofre/i})).toBeTruthy();
    expect(screen.getByRole("button",{name:/Rajada de Geada Infernal/i})).toBeTruthy();
    expect(screen.getByRole("button",{name:/Rajada Vitriólica/i})).toBeTruthy();
    expect((screen.getByRole("button",{name:/Voo Sinistro/i}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button",{name:/Ver o Invisível/i}) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button",{name:/→ Goblin Guardião/i})).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  test("Arena/Mesa shared defensive toggle accepts Warlock-only actions, without spell slots", () => {
    const { combat, actor } = makeBaltazarInCombat();
    combat.combatants.find(c => c.id === "m-goblin")!.position = { x: 6, y: 5 };
    const legal = getLegalActions(combat, actor.id);
    expect(legal.some(a => a.type === "cast" && a.defensive)).toBe(false);
    expect(legal.some(a => a.type === "warlock-invocation" && a.defensive)).toBe(true);
    expect(canCastDefensively(legal)).toBe(true);
    expect(canCastDefensively(legal.filter(a=>!a.defensive))).toBe(false);
  });

  test("clicking utility invocation uses the exact host action; the Glaive remains distinct", () => {
    const { combat, actor } = makeBaltazarInCombat();
    const legal = getLegalActions(combat, actor.id);
    const onAction = vi.fn();
    render(<ActionBar actor={actor} mode="attack" spellId={null} legal={legal} hint="Escolha" disabled={false}
      combatantNames={{"m-goblin":"Goblin Guardião"}} onMode={() => {}} onSpell={() => {}} onAction={onAction}/>);
    fireEvent.click(screen.getByRole("button",{name:/Invocações · Rajada 6d6/i}));
    expect(screen.getByRole("button",{name:/Glaive Mística → Goblin Guardião/i})).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:/Voo Sinistro/i}));
    expect(onAction).toHaveBeenCalledWith({type:"warlock-invocation",actorId:actor.id,targetId:actor.id,abilityId:"fell-flight"});
  });

  test("disables Fogo Infernal when actor has no CON score (Construct / GSA 10) and renders Hellfire Shield consent buttons when pending", () => {
    const { combat: noConCombat, actor: noConActor } = makeBaltazarInCombat({ noCon: true });
    render(
      <ActionBar
        actor={noConActor}
        mode="attack"
        spellId={null}
        legal={getLegalActions(noConCombat, noConActor.id)}
        hint="Escolha"
        disabled={false}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    const hfBtn = screen.getByRole("button", { name: /Fogo Infernal −1 CON/i }) as HTMLButtonElement;
    expect(hfBtn.disabled).toBe(true);
    expect(screen.getByText(/Sem CON/i)).toBeTruthy();

    cleanup();

    // Pending Hellfire Shield prompt actions appear as urgent consent buttons
    const { combat, actor } = makeBaltazarInCombat({ armedShield: true });
    const orcTurn = applyAction(combat, { type: "end-turn", actorId: actor.id });
    const goblin = orcTurn.combatants.find((c) => c.id === "m-goblin")!;
    goblin.position = { x: 6, y: 5 };
    const prompted = applyAction(orcTurn, {
      type: "attack",
      actorId: "m-goblin",
      targetId: actor.id,
      attackId: "spear",
    });
    expect(prompted.pendingHellfireShield).toBeDefined();
    const shieldLegal = getLegalActions(prompted, actor.id);
    const onAction = vi.fn<(a: CombatAction) => void>();

    render(
      <ActionBar
        actor={prompted.combatants.find((c) => c.id === actor.id)!}
        mode="attack"
        spellId={null}
        legal={shieldLegal}
        hint="Reação pendente"
        disabled={false}
        phone
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ativar Escudo Infernal/i }));
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ type: "hellfire-shield-react", actorId: actor.id }),
    );
  });

  test("HeroLine, StatBlock and ClassesPanel display separate tracks, separate DRs, historical HP and honest support states", () => {
    const { build, summary, combat, actor } = makeBaltazarInCombat({ conDamage: 1 });
    actor.eldritchGlaiveActive = { reachFeet: 10 };

    render(
      <CompendiumProvider>
        <div>
          <HeroLine hero={actor} combat={combat} />
          <StatBlock summary={summary} />
          <ClassesPanel build={build} editable={false} />
        </div>
      </CompendiumProvider>,
    );

    // HeroLine mobile badges
    expect(screen.getByText(/CON 14\/15/i)).toBeTruthy();
    expect(screen.getByText(/⚔ Glaive 3 m/i)).toBeTruthy();

    // StatBlock separate DRs (never summed to 3!), Hellfire dice, Fire Resistance 10, historical HP
    expect(screen.getByText(/6d6 \(12d6 Infernal\)/i)).toBeTruthy();
    expect(screen.getByText(/RD 2\/cold iron · RD 1\/adamantine/i)).toBeTruthy();
    expect(screen.getAllByText(/Resistência a Fogo/i).length).toBeGreaterThanOrEqual(2);

    // ClassesPanel separate real vs effective invoking vs CL, Binder NVE, GSA Lv 1, honest badges
    expect(screen.getByText(/Real nv 8 · Efetivo nv 11 · NC 12/i)).toBeTruthy();
    expect(screen.getByText(/Pactuante \(Pacto de Alma · NVE 1\)/i)).toBeTruthy();
    expect(screen.getByText(/Capacidades do Adepto da Estrela Verde \(nv 1\)/i)).toBeTruthy();
    expect(screen.getAllByText(/Executável/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Manual/i).length).toBeGreaterThan(0);
  });
});

test.each([false,true])("Apagar chamas only when a full round is legal (phone=%s)", phone => {
  const {combat,actor} = makeBaltazarInCombat();
  actor.activeEffects = [{id:"flame",effectSpecId:"invocation:brimstone-burn",appliedRound:1,
    conditions:[],remainingRounds:2,label:"Chamas de Enxofre",dotDamageDice:"2d6",dotDamageType:"fire"}];
  const onAction = vi.fn();
  render(<ActionBar actor={actor} mode="attack" spellId={null} legal={getLegalActions(combat,actor.id)}
    hint="Escolha uma ação" disabled={false} phone={phone} onAction={onAction}
    onMode={()=>{}} onSpell={()=>{}} />);
  fireEvent.click(screen.getByRole("button",{name:/apagar chamas/i}));
  expect(onAction).toHaveBeenCalledWith({type:"extinguish-brimstone",actorId:actor.id});
});

test.each([false,true])("local infusion supplies exact wand/target CTA while manual badge stays outside pilot (phone=%s)",phone=>{
 const {actor}=makeBaltazarInCombat();
 actor.consumableInstances=[{instanceId:"qa-wand-abcdef01",itemId:"wand-magic-missile-5th",namePt:"Varinha de Mísseis Mágicos NC5",kind:"wand",spellId:"magic-missile",casterLevel:5,charges:2,maxCharges:50}];
 const exact:CombatAction={type:"hellfire-practice-enlarge",actorId:actor.id,itemId:actor.consumableInstances[0]!.itemId,consumableInstanceId:actor.consumableInstances[0]!.instanceId,targetId:"m-goblin"};
 const onAction=vi.fn();
 render(<ActionBar actor={actor} mode="attack" spellId={null} legal={[exact]} hint="Escolha" disabled={false} phone={phone} combatantNames={{"m-goblin":"Goblin Guardião"}} onMode={()=>{}} onSpell={()=>{}} onAction={onAction}/>);
 fireEvent.click(screen.getByRole("button",{name:/Invocações · Rajada 6d6/i}));
 expect(screen.getByText("Infusão Infernal · Treino local")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:/Sacar e infundir Varinha de Mísseis Mágicos NC5 \(2 cargas\).*Goblin Guardião.*abcdef01/i}));
 expect(onAction).toHaveBeenCalledWith(exact);
});
