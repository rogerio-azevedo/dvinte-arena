// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { SPELLS } from "@/lib/rules/spells/catalog";
import type { ArenaMap, AttackProfile, CombatAction, Combatant } from "@/lib/rules/types";
import { ActionBar, actorHasMagic, readySpells } from "./ActionBar";

afterEach(cleanup);

const openMap: ArenaMap = { width: 12, height: 10, walls: [] };

const longbow: AttackProfile = {
  id: "longbow",
  name: "Arco longo",
  kind: "ranged",
  damage: "1d8",
  damageType: "piercing",
  critRange: 20,
  critMultiplier: 3,
  rangeIncrement: 100,
  reachFeet: 5,
  attackBonus: 1,
  damageBonus: 0,
};

const greatsword: AttackProfile = {
  id: "greatsword",
  name: "Espada grande",
  kind: "melee",
  damage: "2d6",
  damageType: "slashing",
  critRange: 19,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 2,
  damageBonus: 3,
  twoHanded: true,
};

const mace: AttackProfile = {
  id: "heavy-mace",
  name: "Maça pesada",
  kind: "melee",
  damage: "1d8",
  damageType: "bludgeoning",
  critRange: 20,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 1,
  damageBonus: 1,
};

function makeGoblin(id = "m-goblin", name = "Goblin 3", x = 6, y = 5): Combatant {
  return makeCombatant({
    id,
    name,
    team: "monsters",
    kind: "monster",
    position: { x, y },
    abilities: { str: 11, dex: 13, con: 12, int: 10, wis: 9, cha: 6 },
    hp: 6,
    bab: 1,
    attacks: [
      {
        id: "morningstar",
        name: "Maça-estrela",
        kind: "melee",
        damage: "1d6",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
}

describe("ActionBar UX reorganization (desktop & mobile)", () => {
  test("hides Magia and top-level Poder buttons for non-caster fighter with longbow, ignores G hotkey", () => {
    const onMode = vi.fn();
    const onAction = vi.fn<(action: CombatAction) => void>();
    const aldric = makeCombatant({
      id: "pc-aldric",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 12,
      bab: 2,
      feats: ["power-attack"],
      attacks: [longbow],
    });
    const combat = startCombat({ seed: 1, party: [aldric], monsters: [makeGoblin("m-1", "Lobo", 8, 5)], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-aldric")!;
    const legal = getLegalActions(combat, actor.id);

    expect(actorHasMagic(actor)).toBe(false);

    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Clique no inimigo"
        disabled={false}
        onMode={onMode}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    // No Magia button for Fighter
    expect(screen.queryByRole("button", { name: /Magia/i })).toBeNull();
    // No 3 top-level Poder buttons cluttering the bar
    expect(screen.queryByRole("button", { name: /Poder −/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Poderoso/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Poder \+/i })).toBeNull();

    // Pressing G does not switch a non-caster to cast mode
    fireEvent.keyDown(window, { key: "g" });
    expect(onMode).not.toHaveBeenCalledWith("cast");

    // Opening Táticas explains Power Attack needs a non-light melee weapon
    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const dialog = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    expect(within(dialog).getByText(/requer arma corpo a corpo não leve/i)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /Defesa total/i })).toBeTruthy();
  });

  test("groups Power Attack and Combat Expertise into compact steppers inside Táticas for melee fighter", () => {
    const onAction = vi.fn<(action: CombatAction) => void>();
    const fighter = makeCombatant({
      id: "pc-grom",
      name: "Grom",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 14, wis: 10, cha: 10 },
      hp: 24,
      bab: 3,
      feats: ["power-attack", "combat-expertise"],
      attacks: [greatsword],
    });
    const combat = startCombat({ seed: 2, party: [fighter], monsters: [makeGoblin()], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-grom")!;
    actor.powerAttack = 2;
    const legal = getLegalActions(combat, actor.id);

    render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Clique no inimigo"
        disabled={false}
        combatantNames={{ "m-goblin": "Goblin 3" }}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    // Main bar shows compact active stance badge instead of 6 separate buttons
    const tacticsBtn = screen.getByRole("button", { name: /Táticas.*Poder 2/i });
    expect(tacticsBtn).toBeTruthy();

    fireEvent.click(tacticsBtn);
    const dialog = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    // Two-handed greatsword shows -2 attack / +4 damage
    expect(within(dialog).getByText(/−2 ataque · \+4 dano \(2 mãos\)/i)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: /Aumentar Ataque Poderoso/i }));
    expect(onAction).toHaveBeenCalledWith({ type: "power-attack", actorId: "pc-grom", amount: 3 });

    fireEvent.click(within(dialog).getByRole("button", { name: /Aumentar Especialização em Combate/i }));
    expect(onAction).toHaveBeenCalledWith({ type: "combat-expertise", actorId: "pc-grom", amount: 1 });

    // Grapple maneuver uses readable combatant name even if targets is empty
    expect(within(dialog).getByRole("button", { name: /Agarrar · Goblin 3/i })).toBeTruthy();
  });

  test("desktop spell popover opens above the bar without overlapping accessible targets and closes upon selecting a spell", () => {
    const onSpell = vi.fn();
    const onTarget = vi.fn();
    const helena = makeCombatant({
      id: "pc-helena",
      name: "Helena",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 12, dex: 10, con: 12, int: 10, wis: 16, cha: 12 },
      hp: 27,
      bab: 2,
      spellcasting: "prepared",
      spellAbility: "wis",
      casterLevel: 3,
      spells: [
        { id: "cure-moderate-wounds", remaining: 1 },
        { id: "bulls-strength", remaining: 1 },
        { id: "resistance", remaining: 2 },
      ],
      spellSlots: [
        { level: 0, remaining: 4, max: 4 },
        { level: 2, remaining: 2, max: 2 },
      ],
      attacks: [mace],
    });
    const combat = startCombat({ seed: 3, party: [helena], monsters: [makeGoblin()], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-helena")!;
    const legal = getLegalActions(combat, actor.id);

    expect(actorHasMagic(actor)).toBe(true);
    expect(readySpells(actor).map((s) => s.id)).toEqual([
      "resistance",
      "cure-moderate-wounds",
      "bulls-strength",
    ]);

    const targets = [
      { id: "pc-helena", name: "Helena" },
      { id: "pc-ulka", name: "Ulka" },
    ];

    const { rerender } = render(
      <ActionBar
        actor={actor}
        mode="cast"
        spellId="bulls-strength"
        legal={legal}
        hint="Escolha o alvo"
        disabled={false}
        accessibleTargets
        targets={targets}
        onTarget={onTarget}
        onMode={() => {}}
        onSpell={onSpell}
        onAction={() => {}}
      />,
    );

    // Initially popover is closed: active spell chip + targets are visible cleanly
    expect(screen.queryByRole("dialog", { name: /Magias/i })).toBeNull();
    expect(screen.getByRole("button", { name: /Força do Touro/i })).toBeTruthy();
    expect(screen.getByLabelText("Alvos ao alcance")).toBeTruthy();

    // Opening Magias popover hides targets so they never overlap ("remonta")
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    const spellDialog = screen.getByRole("dialog", { name: /Magias/i });
    expect(spellDialog).toBeTruthy();
    expect(screen.queryByLabelText("Alvos ao alcance")).toBeNull();

    // Verify popover appears BEFORE (above) the main action bar in DOM order
    const endTurnBtn = screen.getByRole("button", { name: /Encerrar turno/i });
    expect(
      Boolean(spellDialog.compareDocumentPosition(endTurnBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    const search = within(spellDialog).getByRole("searchbox", { name: "Buscar magia" });
    expect(within(spellDialog).getByText("3 de 3 magias")).toBeTruthy();
    fireEvent.change(search, { target: { value: "FORCA" } });
    expect(within(spellDialog).getByRole("button", { name: /Força do Touro/i })).toBeTruthy();
    expect(within(spellDialog).queryByRole("button", { name: /Curar Ferimentos Moderados/i })).toBeNull();
    fireEvent.keyDown(search, { key: "g" });
    fireEvent.change(search, { target: { value: "nao existe" } });
    expect(within(spellDialog).getByText(/Nenhuma magia encontrada/i)).toBeTruthy();
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.change(within(spellDialog).getByRole("combobox", { name: "Filtrar por círculo" }), { target: { value: "2" } });
    expect(within(spellDialog).queryByRole("button", { name: /Resistência/i })).toBeNull();
    expect(within(spellDialog).getByText("2 de 3 magias")).toBeTruthy();

    // Selecting a filtered spell closes the popover and calls onSpell
    fireEvent.click(within(spellDialog).getByRole("button", { name: /Curar Ferimentos Moderados/i }));
    expect(onSpell).toHaveBeenCalledWith("cure-moderate-wounds");
    expect(screen.queryByRole("dialog", { name: /Magias/i })).toBeNull();

    // Rerender with selected spell shows target buttons again
    rerender(
      <ActionBar
        actor={actor}
        mode="cast"
        spellId="cure-moderate-wounds"
        legal={legal}
        hint="Escolha o alvo"
        disabled={false}
        accessibleTargets
        targets={targets}
        onTarget={onTarget}
        onMode={() => {}}
        onSpell={onSpell}
        onAction={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Alvo: Ulka/i }));
    expect(onTarget).toHaveBeenCalledWith("pc-ulka");
  });

  test("mobile spell drawer searches accents, filters circles and resets on reopen without casting", () => {
    const onMode = vi.fn();
    const onSpell = vi.fn();
    const onAction = vi.fn();
    const actor = makeCombatant({
      id: "ramza-qa", name: "Ramza QA", team: "party", position: { x: 5, y: 5 },
      abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 12 }, hp: 40, bab: 3,
      spellcasting: "prepared", spellAbility: "wis", casterLevel: 7,
      spells: [{ id: "resistance", remaining: 1 }, { id: "bulls-strength", remaining: 2 }, { id: "cure-moderate-wounds", remaining: 3 }],
      attacks: [mace],
    });
    render(<ActionBar actor={actor} mode="cast" spellId={null} legal={[]} hint="Escolha" disabled={false} phone onMode={onMode} onSpell={onSpell} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    let dialog = screen.getByRole("dialog", { name: "Magias" });
    const search = within(dialog).getByRole("searchbox", { name: "Buscar magia" });
    fireEvent.change(search, { target: { value: "resistencia" } });
    expect(within(dialog).getByRole("button", { name: /Resistência/i })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Força do Touro/i })).toBeNull();
    fireEvent.keyDown(search, { key: "a" });
    expect(onMode).not.toHaveBeenCalledWith("attack");
    expect(onSpell).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
    dialog = screen.getByRole("dialog", { name: "Magias" });
    expect((within(dialog).getByRole("searchbox", { name: "Buscar magia" }) as HTMLInputElement).value).toBe("");
    expect(within(dialog).getByText("3 de 3 magias")).toBeTruthy();
  });

  test("mobile layout omits Magia for non-casters (3-col dock) and opens BottomSheet for Táticas", () => {
    const onAction = vi.fn<(action: CombatAction) => void>();
    const aldric = makeCombatant({
      id: "pc-aldric",
      name: "Aldric",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 18,
      bab: 2,
      feats: ["power-attack"],
      attacks: [greatsword],
    });
    const combat = startCombat({ seed: 4, party: [aldric], monsters: [makeGoblin()], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-aldric")!;
    const legal = getLegalActions(combat, actor.id);

    render(
      <ActionBar
        actor={actor}
        mode="move"
        spellId={null}
        legal={legal}
        hint="Toque em um quadrado verde"
        disabled={false}
        phone
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    expect(screen.queryByRole("button", { name: /Magia/i })).toBeNull();
    expect(screen.getByRole("button", { name: /Mover/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Atacar/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Encerrar/i })).toBeTruthy();

    // Tapping Táticas opens BottomSheet with Power Attack stepper
    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const sheet = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    fireEvent.click(within(sheet).getByRole("button", { name: /Aumentar Ataque Poderoso/i }));
    expect(onAction).toHaveBeenCalledWith({ type: "power-attack", actorId: "pc-aldric", amount: 1 });
  });

  test("spontaneous caster sees Magia and respects higher-level slot availability", () => {
    const sorcerer = makeCombatant({
      id: "pc-sorc",
      name: "Sariel",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 16 },
      hp: 10,
      bab: 1,
      spellcasting: "spontaneous",
      spellAbility: "cha",
      casterLevel: 3,
      spells: [{ id: "magic-missile", remaining: 1 }],
      spellSlots: [
        { level: 1, remaining: 0, max: 4 },
        { level: 2, remaining: 2, max: 2 },
      ],
      attacks: [mace],
    });

    expect(actorHasMagic(sorcerer)).toBe(true);
    const list = readySpells(sorcerer);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "magic-missile", remaining: 2, spontaneous: true });
  });

  test("caster with 0 remaining spells keeps Magia disabled with informative tooltip", () => {
    const exhaustedWizard = makeCombatant({
      id: "pc-lirael",
      name: "Lirael",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
      hp: 8,
      bab: 0,
      spellcasting: "prepared",
      spellAbility: "int",
      casterLevel: 1,
      spells: [{ id: "magic-missile", remaining: 0 }],
      spellSlots: [{ level: 1, remaining: 0, max: 2 }],
      attacks: [mace],
    });
    const combat = startCombat({ seed: 5, party: [exhaustedWizard], monsters: [makeGoblin()], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-lirael")!;
    const legal = getLegalActions(combat, actor.id);

    render(
      <ActionBar
        actor={actor}
        mode="move"
        spellId={null}
        legal={legal}
        hint="Arraste a miniatura"
        disabled={false}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );

    const castBtn = screen.getByRole("button", { name: /Magia/i });
    expect(castBtn.hasAttribute("disabled")).toBe(true);
    expect(castBtn.getAttribute("title")).toMatch(/Sem magias prontas/i);
  });

  test("exposes Passo 1,5 m as a distinct mode with P hotkey and disables it after walking", () => {
    const onMode = vi.fn();
    const fighter = makeCombatant({
      id: "pc-ulka",
      name: "Ulka",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 31,
      bab: 3,
      attacks: [greatsword],
    });
    const combat = startCombat({ seed: 6, party: [fighter], monsters: [makeGoblin("m-1", "Kobold", 8, 5)], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-ulka")!;
    const legal = getLegalActions(combat, actor.id);

    const { rerender } = render(
      <ActionBar
        actor={actor}
        mode="move"
        spellId={null}
        legal={legal}
        hint="Clique ou arraste"
        disabled={false}
        onMode={onMode}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );

    const stepBtn = screen.getByRole("button", { name: /Passo 1,5 m/i });
    expect(stepBtn.hasAttribute("disabled")).toBe(false);
    fireEvent.click(stepBtn);
    expect(onMode).toHaveBeenCalledWith("step");

    onMode.mockClear();
    fireEvent.keyDown(window, { key: "p" });
    expect(onMode).toHaveBeenCalledWith("step");

    // After walking normally, five-foot-step disappears from legal actions and button is disabled
    const movedActor = { ...actor, movedFeet: 5, movedThisTurn: true };
    const legalAfterMove = legal.filter((a) => a.type !== "five-foot-step");
    rerender(
      <ActionBar
        actor={movedActor}
        mode="move"
        spellId={null}
        legal={legalAfterMove}
        hint="Clique ou arraste"
        disabled={false}
        onMode={onMode}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    const disabledStepBtn = screen.getByRole("button", { name: /Passo 1,5 m/i });
    expect(disabledStepBtn.hasAttribute("disabled")).toBe(true);
    expect(disabledStepBtn.getAttribute("title")).toMatch(/após se mover/i);
  });

  test("keeps Táticas popover mounted while busy/disabled during stance updates and closes when turn ends", () => {
    const onAction = vi.fn<(action: CombatAction) => void>();
    const fighter = makeCombatant({
      id: "pc-mira",
      name: "Mira",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 16, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
      hp: 39,
      bab: 4,
      feats: ["power-attack"],
      attacks: [greatsword],
    });
    const combat = startCombat({ seed: 2, party: [fighter], monsters: [makeGoblin()], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-mira")!;
    const legal = getLegalActions(combat, actor.id);

    const { rerender } = render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Clique no inimigo"
        disabled={false}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const dialogBefore = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    fireEvent.click(within(dialogBefore).getByRole("button", { name: /Aumentar Ataque Poderoso/i }));
    expect(onAction).toHaveBeenCalledWith({ type: "power-attack", actorId: "pc-mira", amount: 1 });

    // Simulate co-op busy state during network roundtrip
    rerender(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Sincronizando ação..."
        disabled
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    const dialogDuringBusy = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    expect(dialogDuringBusy).toBe(dialogBefore);
    expect(
      within(dialogDuringBusy).getByRole("button", { name: /Aumentar Ataque Poderoso/i }).hasAttribute("disabled"),
    ).toBe(true);

    // Server returns updated stance and clears busy
    const updatedActor = { ...actor, powerAttack: 1 };
    rerender(
      <ActionBar
        actor={updatedActor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Clique no inimigo"
        disabled={false}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    const dialogAfter = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    expect(dialogAfter).toBe(dialogBefore);
    expect(within(dialogAfter).getByLabelText("Valor de Ataque Poderoso").textContent).toBe("1");

    // When turn passes away (actor becomes null), popover closes
    rerender(
      <ActionBar
        actor={null}
        mode="attack"
        spellId={null}
        legal={[]}
        hint="Os monstros estão agindo"
        disabled
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );
    expect(screen.queryByRole("dialog", { name: /Talentos e táticas/i })).toBeNull();
  });

  test.each([false,true])("mantém Poderoso/Especialização com lista legal transitória vazia, autoriza somente valor exato (%s mobile)",phone=>{
    const onAction=vi.fn<(action:CombatAction)=>void>();
    const actor=makeCombatant({id:"stance-qa",name:"Guerreiro QA",team:"party",position:{x:3,y:3},hp:30,bab:5,abilities:{str:16,dex:12,con:14,int:14,wis:10,cha:10},feats:["power-attack","combat-expertise"],attacks:[greatsword]});
    actor.powerAttack=2;actor.combatExpertise=2;
    const combat=startCombat({seed:2,party:[actor],monsters:[makeGoblin()],map:openMap});
    const live=combat.combatants.find(c=>c.id===actor.id)!;live.powerAttack=2;live.combatExpertise=2;
    const legal=getLegalActions(combat,actor.id);
    const view=(a:Combatant|null,actions:CombatAction[],disabled=false)=><ActionBar actor={a} legal={actions} mode="attack" spellId={null} hint="QA" disabled={disabled} phone={phone} onMode={()=>{}} onSpell={()=>{}} onAction={onAction}/>;
    const {rerender}=render(view(live,legal));
    fireEvent.click(screen.getByRole("button",{name:/Táticas.*P2\/E2/i}));
    const drawer=screen.getByRole("dialog",{name:/Talentos e táticas/i});
    fireEvent.click(within(drawer).getByRole("button",{name:/Aumentar Ataque Poderoso/i}));
    expect(onAction).toHaveBeenLastCalledWith({type:"power-attack",actorId:actor.id,amount:3});
    rerender(view(live,[],true));
    expect(screen.getByRole("dialog",{name:/Talentos e táticas/i})).toBe(drawer);
    expect(within(drawer).getByLabelText("Valor de Ataque Poderoso").textContent).toBe("2");
    expect(within(drawer).getByLabelText("Valor de Especialização em Combate").textContent).toBe("2");
    expect(screen.getByRole("button",{name:/Táticas.*P2\/E2/i})).toBeTruthy();
    for(const name of ["Ataque Poderoso","Especialização em Combate"])for(const direction of ["Aumentar","Diminuir"]){
      const button=within(drawer).getByRole("button",{name:`${direction} ${name}`});expect(button.hasAttribute("disabled")).toBe(true);fireEvent.click(button);
    }
    expect(onAction).toHaveBeenCalledTimes(1);
    const confirmed={...live,powerAttack:3,combatExpertise:3};
    // Only these two exact values are authorized (even if UI is not busy).
    const restricted:CombatAction[]=[{type:"power-attack",actorId:actor.id,amount:2},{type:"combat-expertise",actorId:actor.id,amount:4}];
    rerender(view(confirmed,restricted));
    expect(screen.getByRole("dialog",{name:/Talentos e táticas/i})).toBe(drawer);
    expect(within(drawer).getByLabelText("Valor de Ataque Poderoso").textContent).toBe("3");
    expect(within(drawer).getByLabelText("Valor de Especialização em Combate").textContent).toBe("3");
    expect(within(drawer).getByRole("button",{name:"Aumentar Ataque Poderoso"}).hasAttribute("disabled")).toBe(true);
    expect(within(drawer).getByRole("button",{name:"Diminuir Especialização em Combate"}).hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(drawer).getByRole("button",{name:"Diminuir Ataque Poderoso"}));
    fireEvent.click(within(drawer).getByRole("button",{name:"Aumentar Especialização em Combate"}));
    expect(onAction.mock.calls.map(c=>c[0])).toEqual([{type:"power-attack",actorId:actor.id,amount:3},...restricted]);
    rerender(view({...live,id:"other",feats:[],powerAttack:0,combatExpertise:0},[]));
    expect(screen.queryByRole("dialog",{name:/Talentos e táticas/i})).toBeNull();
    expect(screen.queryByRole("button",{name:/Táticas/i})).toBeNull();
  });

  test("disables Mover and Passo 1,5 m when prone, keeps Atacar enabled for melee (-4) and disables Atacar for bows", () => {
    const onMode = vi.fn();
    const onAction = vi.fn<(action: CombatAction) => void>();
    const proneFighter = makeCombatant({
      id: "pc-fizzwick",
      name: "Fizzwick",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 15,
      bab: 2,
      conditions: ["prone"],
      attacks: [greatsword],
    });
    const combat = startCombat({ seed: 11, party: [proneFighter], monsters: [makeGoblin()], map: openMap });
    combat.initiative = [
      { id: "pc-fizzwick", total: 20, dex: 12 },
      { id: "m-goblin", total: 1, dex: 13 },
    ];
    combat.turnIndex = 0;
    const actor = combat.combatants.find((c) => c.id === "pc-fizzwick")!;
    const legal = getLegalActions(combat, actor.id);

    const { rerender } = render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Caído: use Levantar (L, provoca AoO) ou ataque corpo a corpo do chão (−4 no ataque)"
        disabled={false}
        onMode={onMode}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    const moveBtn = screen.getByRole("button", { name: /Mover/i });
    const stepBtn = screen.getByRole("button", { name: /Passo 1,5 m/i });
    const attackBtn = screen.getByRole("button", { name: /Atacar/i });
    const standBtn = screen.getByRole("button", { name: /Levantar/i });

    expect(moveBtn.hasAttribute("disabled")).toBe(true);
    expect(moveBtn.getAttribute("title")).toMatch(/Bloqueado: caído/i);
    expect(stepBtn.hasAttribute("disabled")).toBe(true);
    expect(attackBtn.hasAttribute("disabled")).toBe(false);
    expect(attackBtn.getAttribute("title")).toMatch(/−4/);
    expect(standBtn.hasAttribute("disabled")).toBe(false);

    // Hotkey M is ignored while prone
    fireEvent.keyDown(window, { key: "m" });
    expect(onMode).not.toHaveBeenCalledWith("move");

    // Prone archer with only a longbow also has Atacar disabled
    const proneArcher = makeCombatant({
      id: "pc-archer",
      name: "Aldric",
      team: "party",
      position: { x: 3, y: 5 },
      abilities: { str: 12, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 12,
      bab: 2,
      conditions: ["prone"],
      attacks: [longbow],
    });
    const bowCombat = startCombat({ seed: 12, party: [proneArcher], monsters: [makeGoblin("m-1", "Lobo", 7, 5)], map: openMap });
    const bowActor = bowCombat.combatants.find((c) => c.id === "pc-archer")!;
    const bowLegal = getLegalActions(bowCombat, bowActor.id);

    rerender(
      <ActionBar
        actor={bowActor}
        mode="move"
        spellId={null}
        legal={bowLegal}
        hint="Caído: arma à distância bloqueada"
        disabled={false}
        onMode={onMode}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    const bowAttackBtn = screen.getByRole("button", { name: /Atacar/i });
    expect(bowAttackBtn.hasAttribute("disabled")).toBe(true);
    expect(bowAttackBtn.getAttribute("title")).toMatch(/Bloqueado: caído/i);

    onMode.mockClear();
    fireEvent.keyDown(window, { key: "a" });
    expect(onMode).not.toHaveBeenCalledWith("attack");
  });

  test("Justiciar exibe alternância Letal / Sob Custódia com mesma arma, além de Imobilizar e Algemar somente quando legais", () => {
    const onDamageMode = vi.fn<(mode: "lethal" | "nonlethal") => void>();
    const onAction = vi.fn<(action: CombatAction) => void>();
    const justiciar = makeCombatant({
      id: "pc-just",
      name: "Kael",
      team: "party",
      position: { x: 5, y: 5 },
      abilities: { str: 17, dex: 14, con: 16, int: 14, wis: 10, cha: 8 },
      hp: 90,
      bab: 13,
      justiciarLevel: 7,
      restraints: [{ kind: "manacles", itemId: "manacles", label: "Algemas", strengthDc: 26, count: 1 }],
      attacks: [greatsword],
    });
    const bandit = makeGoblin("m-bandit", "Bandido", 6, 5);
    const combat = startCombat({ seed: 13, party: [justiciar], monsters: [bandit], map: openMap });
    const actor = combat.combatants.find((c) => c.id === "pc-just")!;
    const legal = getLegalActions(combat, actor.id);

    const { rerender } = render(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={legal}
        hint="Escolha o alvo"
        disabled={false}
        damageMode="lethal"
        onDamageMode={onDamageMode}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    const nonlethalBtn = screen.getByRole("button", { name: /Sob Custódia \(não letal\)/i });
    expect(nonlethalBtn).toBeTruthy();
    fireEvent.click(nonlethalBtn);
    expect(onDamageMode).toHaveBeenCalledWith("nonlethal");
    // Fora de Agarrar, Imobilizar e Algemar não aparecem
    expect(screen.queryByRole("button", { name: /Imobilizar/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Algemar/i })).toBeNull();

    // Com alvo imobilizado no Agarrar, botão Algemar (Algemas) aparece e dispara grapple-hog-tie
    const hogTieAction: CombatAction = {
      type: "grapple-hog-tie",
      actorId: actor.id,
      targetId: "m-bandit",
      holdId: "hold-1",
      restraintKind: "manacles",
    };
    const pinAction: CombatAction = {
      type: "grapple-pin",
      actorId: actor.id,
      targetId: "m-bandit",
      holdId: "hold-1",
    };
    rerender(
      <ActionBar
        actor={actor}
        mode="attack"
        spellId={null}
        legal={[pinAction, hogTieAction, { type: "end-turn", actorId: actor.id }]}
        combatantNames={{ "m-bandit": "Bandido" }}
        hint="No agarrar"
        disabled={false}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Imobilizar Bandido/i }));
    expect(onAction).toHaveBeenCalledWith(pinAction);
    fireEvent.click(screen.getByRole("button", { name: /Algemar \(Algemas\)/i }));
    expect(onAction).toHaveBeenCalledWith(hogTieAction);
  });

  test("suporta monster-ability, stabilize, withdraw, extraContextSlot e ignora hotkeys com <select> focado", () => {
    const onAction = vi.fn<(action: CombatAction) => void>();
    const onMode = vi.fn();
    const onExtra = vi.fn();
    const dragon = makeCombatant({
      id: "m-dragon",
      name: "Dragão Jovem",
      team: "monsters",
      kind: "monster",
      position: { x: 5, y: 5 },
      abilities: { str: 18, dex: 10, con: 16, int: 12, wis: 12, cha: 12 },
      hp: 60,
      bab: 6,
      attacks: [greatsword],
    });
    dragon.abilitiesSpec = [
      {
        id: "fire-breath",
        name: "Sopro de Fogo",
        trigger: "active",
        cost: "standard",
        effect: {
          kind: "breath-weapon",
          save: "ref",
          saveDc: 15,
          damage: "4d6",
          damageType: "fire",
        },
      },
    ];

    const breathAction: CombatAction = {
      type: "monster-ability",
      actorId: "m-dragon",
      abilityId: "fire-breath",
      targetId: "pc-kael",
    };
    const stabilizeAction: CombatAction = {
      type: "stabilize",
      actorId: "m-dragon",
      targetId: "m-ally",
    };
    const withdrawAction: CombatAction = {
      type: "withdraw",
      actorId: "m-dragon",
    };
    const wakeAction: CombatAction = {
      type: "wake-ally",
      actorId: "m-dragon",
      targetId: "m-ally",
    };

    render(
      <div>
        <select aria-label="Seletor externo">
          <option value="a">A</option>
        </select>
        <ActionBar
          actor={dragon}
          mode="move"
          spellId={null}
          legal={[
            breathAction,
            stabilizeAction,
            wakeAction,
            withdrawAction,
            { type: "attack", actorId: "m-dragon", targetId: "pc-kael" },
            { type: "end-turn", actorId: "m-dragon" },
          ]}
          combatantNames={{ "pc-kael": "Kael", "m-ally": "Goblin Caído" }}
          hint="Turno do monstro"
          disabled={false}
          onMode={onMode}
          onSpell={() => {}}
          onAction={onAction}
          extraContextSlot={
            <button type="button" onClick={onExtra}>
              ✦ Poder de Artefato
            </button>
          }
        />
      </div>,
    );

    // Extra context slot renderiza na faixa contextual
    fireEvent.click(screen.getByRole("button", { name: /Poder de Artefato/i }));
    expect(onExtra).toHaveBeenCalledTimes(1);

    // Hotkey é ignorada quando foco está em <select>
    const select = screen.getByLabelText("Seletor externo");
    select.focus();
    fireEvent.keyDown(select, { key: "a" });
    expect(onMode).not.toHaveBeenCalled();

    // Táticas exibe monster-ability com nome traduzido, stabilize e withdraw
    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const dialog = screen.getByRole("dialog", { name: /Talentos e táticas/i });

    fireEvent.click(within(dialog).getByRole("button", { name: /Sopro de Fogo → Kael/i }));
    expect(onAction).toHaveBeenCalledWith(breathAction);

    // Reabre para testar stabilize e withdraw
    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const dialog2 = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    fireEvent.click(within(dialog2).getByRole("button", { name: /Estabilizar/i }));
    expect(onAction).toHaveBeenCalledWith(stabilizeAction);

    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const wakeDialog = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    fireEvent.click(within(wakeDialog).getByRole("button", { name: /Acordar · Goblin Caído/i }));
    expect(onAction).toHaveBeenCalledWith(wakeAction);

    fireEvent.click(screen.getByRole("button", { name: /Táticas/i }));
    const dialog3 = screen.getByRole("dialog", { name: /Talentos e táticas/i });
    fireEvent.click(within(dialog3).getByRole("button", { name: /Retirada/i }));
    expect(onAction).toHaveBeenCalledWith(withdrawAction);
  });
});

test("Metamagia Divina oferece gasto explícito e envia preparo exato", () => {
  const actor = makeCombatant({
    id: "cleric-meta", name: "Clérigo DMM", team: "party", position: {x: 2, y: 2},
    abilities: {str: 14,dex: 12,con: 14,int: 10,wis: 18,cha: 18}, hp: 40, bab: 6,
    attacks: [mace], feats: ["extend-spell","persistent-spell","divine-metamagic"],
    spells: [{id:"bless",remaining:1}], spellcasting:"prepared", casterLevel:13, spellAbility:"wis",
  });
  actor.divineMetamagicFeatId = "persistent-spell";
  actor.turnUndeadRemaining = 7;
  actor.turnUndeadMax = 7;
  actor.preparedEntries = [{entryId:"prep-cleric-bless",spellId:"bless",circle:1,progressionId:"cleric",domainRestricted:false,spent:false,executable:true}];
  actor.casterProgressions = [{listId:"cleric",labelPt:"Clérigo",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:13,effectiveTableLevel:13,maxUnlockedCircle:7,baseSlotsPerDay:[5,5,5]}];
  const legal: CombatAction[] = [{type:"cast",actorId:actor.id,targetId:actor.id,spellId:"bless"}];
  const onAction = vi.fn();
  render(<ActionBar actor={actor} mode="cast" spellId={null} legal={legal}
    hint="Escolha" disabled={false} phone onMode={()=>{}} onSpell={()=>{}} onAction={onAction} />);
  fireEvent.click(screen.getByRole("button",{name:/Magia/i}));
  expect(screen.getByText(/Metamagia Divina · 7\/7 expulsões/)).toBeTruthy();
  expect(screen.getByText(/Persistir \(24h\) · 7 expulsões/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Clérigo DMM"}));
  expect(onAction).toHaveBeenCalledWith({...legal[0],preparedEntryId:"prep-cleric-bless",metamagic:{featId:"persistent-spell",paidWithDmm:true}});
});


test.each([false, true])("seletor amplo de 33 magias mantém busca/filtro e fechamento fora da área rolável (phone=%s)", (phone) => {
  const onSpell = vi.fn(), onAction = vi.fn();
  const spellIds = [...new Set(["bulls-strength", "cure-moderate-wounds", "resistance", ...SPELLS.map(s => s.id)])].slice(0, 33);
  const actor = makeCombatant({
    id: "many-spells", name: "Conjurador de treino", team: "party", position: { x: 5, y: 5 },
    abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 18, cha: 12 }, hp: 40, bab: 3,
    spellcasting: "prepared", spellAbility: "wis", casterLevel: 13,
    spells: spellIds.map(id => ({ id, remaining: 1 })), attacks: [mace],
  });
  render(<ActionBar actor={actor} mode="cast" spellId={null} legal={[]} hint="Escolha" disabled={false} phone={phone}
    onMode={() => {}} onSpell={onSpell} onAction={onAction} />);
  fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
  const dialog = screen.getByRole("dialog", { name: "Magias" });
  const list = within(dialog).getByRole("region", { name: "Lista de magias" });
  const search = within(dialog).getByRole("searchbox", { name: "Buscar magia" });
  const close = within(dialog).getByRole("button", { name: /Fechar/i });
  expect(list.contains(search)).toBe(false);
  expect(list.contains(close)).toBe(false);
  expect(list.contains(within(dialog).getByRole("combobox", { name: "Filtrar por círculo" }))).toBe(false);
  expect(within(list).getAllByRole("button")).toHaveLength(33);
  expect(within(dialog).getByText("33 de 33 magias")).toBeTruthy();
  list.scrollTop = 180;
  fireEvent.change(search, { target: { value: "FORCA DO TOURO" } });
  expect(list.scrollTop).toBe(0);
  expect(within(list).getByRole("button", { name: /Força do Touro/i })).toBeTruthy();
  expect(onAction).not.toHaveBeenCalled();
  fireEvent.keyDown(search, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Magias" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Magia/i }));
  expect(screen.getByText("33 de 33 magias")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Força do Touro/i }));
  expect(onSpell).toHaveBeenCalledExactlyOnceWith("bulls-strength");
  expect(onAction).not.toHaveBeenCalled();
});
