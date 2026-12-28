/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { applyEconomyCommand } from "@/lib/server/economy";
import { equipItemByInstance } from "@/lib/game/inventory";
import { LOCAL_ROUND_ITEM_JOURNAL } from "@/lib/game/local-round-items";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import type { EquipmentCommand } from "@/lib/client/equipment";
import type { CombatState, CharacterBuild, CombatAction, StageReward } from "@/lib/rules/types";
import { EncounterEndOverlay } from "./arena/EncounterEndOverlay";
import { LocalArena } from "./LocalArena";

const {
  push,
  roster,
  refreshCharacters,
  fetchPlayableCampaignHeroes,
  requestLocalSandboxSnapshots,
} = vi.hoisted(() => ({
  push: vi.fn(),
  roster: [] as CharacterBuild[],
  refreshCharacters: vi.fn(),
  fetchPlayableCampaignHeroes: vi.fn(async () => ({
    sandboxEnabled: false,
    campaignHeroes: [] as unknown[],
  })),
  requestLocalSandboxSnapshots: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/client/characters", () => ({
  EMPTY_CHARACTERS: roster,
  loadCharacters: () => roster,
  subscribeCharacters: () => () => {},
  ensureCharacters: vi.fn(),
  refreshCharacters,
}));
vi.mock("@/lib/client/arena-sandbox", () => ({
  fetchPlayableCampaignHeroes,
  requestLocalSandboxSnapshots,
}));
let last: CombatState;
let lastBuilds: CharacterBuild[];
let lastSandbox: boolean | undefined;
let lastAccessibleTargets: boolean | undefined;
let lastAction: (action: CombatAction) => void;
let lastEquipment: ((buildId: string, command: EquipmentCommand) => Promise<CharacterBuild>) | undefined;
let lastReward: StageReward | null | undefined;
let lastNextStage: (() => void) | undefined;
vi.mock("./ArenaClient", () => ({
  ArenaClient: ({
    combat,
    builds,
    sandbox,
    accessibleTargets,
    reward,
    onSandboxEquipment,
    onNextStage,
    onAction,
    onReturn,
    onRematch,
    shell,
  }: {
    combat: CombatState;
    builds: CharacterBuild[];
    sandbox?: boolean;
    accessibleTargets?: boolean;
    reward?: StageReward | null;
    onSandboxEquipment?: (buildId: string, command: EquipmentCommand) => Promise<CharacterBuild>;
    onNextStage?: () => void;
    onAction: (action: CombatAction) => void;
    onReturn: () => void;
    onRematch: () => void;
    shell: { onExit: () => void };
  }) => {
    last = combat;
    lastAction = onAction;
    lastEquipment = onSandboxEquipment;
    lastReward = reward;
    lastNextStage = onNextStage;
    lastBuilds = builds;
    lastSandbox = sandbox;
    lastAccessibleTargets = accessibleTargets;
    return (
      <>
        <button onClick={shell.onExit}>Voltar à seleção</button>
        {combat.status === "active" && (
          <button
            onClick={() => {
              const pendingRolls = combat.interactiveRolls?.pending ?? [];
              if (pendingRolls.length > 0) {
                onAction({
                  type: "resolve-rolls-batch",
                  actorId: pendingRolls[0]!.actorId,
                  rollRequestIds: pendingRolls.map((r) => r.id),
                });
                return;
              }
              const pending = combat.pendingAoo;
              onAction(
                pending
                  ? { type: "decline-aoo", actorId: pending.reactorId }
                  : { type: "end-turn", actorId: currentActor(combat).id },
              );
            }}
          >
            Passar
          </button>
        )}
        <EncounterEndOverlay
          combat={combat}
          builds={builds}
          xpEach={0}
          reward={reward}
          sandbox={sandbox}
          onReturn={onReturn}
          onRematch={onRematch}
        />
      </>
    );
  },
}));
beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers();
  push.mockClear();
  refreshCharacters.mockClear();
  fetchPlayableCampaignHeroes.mockResolvedValue({
    sandboxEnabled: false,
    campaignHeroes: [],
  });
  requestLocalSandboxSnapshots.mockReset();
  roster.length = 0;
  lastSandbox = undefined;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
function openTraining(useDemo = true) {
  expect(screen.queryByRole("button", { name: /Arena Vertical/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Abrir Treino Tático" }));
  expect(screen.getByRole("heading", { name: "Treino Tático", level: 1 })).toBeTruthy();
  if (useDemo) fireEvent.click(screen.getByLabelText(/Usar grupo de demonstração/));
}
function lose() {
 for(let i=0;i<260 && last.status==="active";i++){
   if((last.interactiveRolls?.pending.length ?? 0) > 0 || last.pendingAoo || currentActor(last).team==="party") fireEvent.click(screen.getByRole("button",{name:"Passar"}));
   else act(()=>vi.advanceTimersByTime(700));
 }
 expect(last.status).toBe("party_lost");
 expect(screen.getByText("O grupo caiu")).toBeTruthy();
}

test("vertical scenario defeat, rematch with full HP and fresh state, then lobby return clears cached component", async ()=>{
 render(<LocalArena/>);
 openTraining();
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Arena Vertical \(Caixotes, Patamar e Rampa\)/}));
 });
 const seed=last.seed;
 const full = last.combatants.filter(c=>c.team==="party").map(c=>c.maxHp);
 const heroes=lastBuilds.map(c=>c.id);
 lose();
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:"Revanche"}));
 });
 expect(last.status).toBe("active");
 expect(last.round).toBe(1);
 expect(last.seed).not.toBe(seed);
 expect(last.combatants.filter(c=>c.team==="party").map(c=>c.hp)).toEqual(full);
 expect(lastBuilds.map(c=>c.id)).toEqual(heroes);
 expect(last.combatants.filter(c=>c.team==="party").every(c=>c.conditions.length===0)).toBe(true);
 expect(last.map.terrainLayout?.revision).toBe("arena-vertical-v1");
 lose();
 fireEvent.click(screen.getByRole("button",{name:"Voltar ao lobby"}));
 expect(push).toHaveBeenCalledWith("/lobby");
 // Simulate cached local page surviving navigation: it must already be clean.
 expect(screen.getByRole("heading",{name:"Arena local"})).toBeTruthy();
 expect(screen.queryByText("O grupo caiu")).toBeNull();
 openTraining();
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Matilha de Lobos/}));
 });
 expect(last.status).toBe("active");
 expect(last.round).toBe(1);
 expect(last.combatants.filter(c=>c.team==="party").map(c=>c.hp)).toEqual(full);
});
test("leaving interrupted local match returns to selection and starts a different tactical scenario", async ()=>{
 render(<LocalArena/>);
 openTraining();
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Arena Vertical \(Caixotes, Patamar e Rampa\)/}));
 });
 fireEvent.click(screen.getByRole("button",{name:"Voltar à seleção"}));
 expect(screen.getByRole("heading",{name:"Arena local"})).toBeTruthy();
 openTraining();
 await act(async () => {
   fireEvent.click(screen.getByRole("button",{name:/Mímico de Caixote/}));
 });
 expect(last.status).toBe("active");
 expect(last.map.terrainLayout).toBeUndefined();
});

test("A14: treino local com personagem de campanha e avulso ativa Arena Sandbox isolado sem chamar local/settle", async () => {
 vi.useRealTimers();
 const fetchSpy = vi.fn();
 vi.stubGlobal("fetch", fetchSpy);
 const accountHero = { ...generateCharacter({ classId: "fighter", level: 2, seed: 9 }), id: "pc_local_1", name: "Avulso Local" };
 roster.push(accountHero);
 const sbxCampaign = { ...generateCharacter({ classId: "fighter", level: 13, seed: 10 }), id: "sbx_kael_run1", name: "Sintético Kael" };
 const sbxAccount = { ...accountHero, id: "sbx_pc_run1" };

 fetchPlayableCampaignHeroes.mockResolvedValue({
   sandboxEnabled: true,
   campaignHeroes: [
     {
       ref: { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_1" },
       name: "Sintético Kael",
       raceId: "human",
       classId: "fighter",
       classes: [
         { classId: "fighter", level: 7 },
         { classId: "justiciar", level: 6 },
       ],
       level: 13,
       campaignTitle: "Campanha Sintética",
       sourceRevision: "rev_a",
     },
   ],
 });
 requestLocalSandboxSnapshots.mockResolvedValue({
   progressionPolicy: "sandbox",
   builds: [sbxAccount, sbxCampaign],
 });

 render(<LocalArena />);

 await waitFor(() => {
   expect(screen.getByText("Personagens de campanha")).toBeTruthy();
 });

 fireEvent.click(screen.getByLabelText(/Avulso Local/));
 fireEvent.click(screen.getByLabelText(/Sintético Kael/));

 expect(screen.getByText("Arena Sandbox")).toBeTruthy();
 expect(screen.getByText(/Grupo misto · modo isolado para todos/)).toBeTruthy();

 fireEvent.click(screen.getByRole("button", { name: "Entrar na arena" }));

 await waitFor(() => {
   expect(requestLocalSandboxSnapshots).toHaveBeenCalledWith([
     { kind: "account-character", characterId: "pc_local_1" },
     { kind: "campaign-hero", campaignId: "camp_1", heroId: "hero_1" },
   ]);
   expect(lastSandbox).toBe(true);
   expect(lastAccessibleTargets).toBe(true);
   expect(lastBuilds.map((b) => b.id)).toEqual(["sbx_pc_run1", "sbx_kael_run1"]);
 });

 expect(fetchSpy).not.toHaveBeenCalled();
 expect(refreshCharacters).not.toHaveBeenCalled();
 vi.unstubAllGlobals();
});

test("Fatia B: Arena Local Sandbox e Treino Tático com Summit + Dino Sauro (sbx_comp_*), comandos e revanche sem duplicação", async () => {
 vi.useRealTimers();
 const fetchSpy = vi.fn();
 vi.stubGlobal("fetch", fetchSpy);
 const sbxSummit: CharacterBuild = {
   id: "sbx_summit_local_1",
   name: "Summit Sintético",
   ownerId: "player-jardel-synthetic",
   raceId: "human",
   classId: "druid",
   level: 13,
   classes: [
     { classId: "druid", level: 8 },
     { classId: "warshaper", level: 5 },
   ],
   alignment: "NB",
   baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
   levelScores: { wis: 1 },
   skillRanks: { handleAnimal: 8 },
   feats: ["natural-spell"],
   weaponId: "quarterstaff",
   armorId: "leather",
   shieldId: null,
   spells: ["barkskin"],
   xp: 0,
 };
 const sbxDino = {
   id: "sbx_comp_dino_local_1",
   ownerContext: "gm_hero" as const,
   ownerEntityId: sbxSummit.id,
   ownerUserId: "player-jardel-synthetic",
   kind: "animal-companion" as const,
   name: "Dino Sauro",
   speciesId: "fleshraker",
   miniId: "fleshraker-dino",
   status: "active" as const,
   knownTricks: ["attack" as const, "defend" as const, "heel" as const],
   bonusTricks: ["guard" as const],
   feats: [],
   skillRanks: {},
   legacyAudit: {
     sourceRef: "ficha-legada-29",
     historicalMaxHp: 39,
     authorizedByUserId: "gm-synthetic",
     authorizedAt: "2026-12-25T00:00:00.000Z",
     pendingReviewNotesPt: [],
   },
   vitals: {
     currentHp: 39,
     maxHp: 39,
     nonlethalDamage: 0,
     conditions: [],
     updatedAt: "2026-12-25T00:00:00.000Z",
   },
   revision: 0,
   createdAt: "2026-12-25T00:00:00.000Z",
   updatedAt: "2026-12-25T00:00:00.000Z",
 };

 fetchPlayableCampaignHeroes.mockResolvedValue({
   sandboxEnabled: true,
   campaignHeroes: [
     {
       ref: { kind: "campaign-hero", campaignId: "camp_syn", heroId: "hero_summit_syn" },
       name: "Summit Sintético",
       raceId: "human",
       classId: "druid",
       classes: [
         { classId: "druid", level: 8 },
         { classId: "warshaper", level: 5 },
       ],
       level: 13,
       campaignTitle: "Campanha Sintética",
       sourceRevision: "rev_summit",
       activeCompanion: {
         name: "Dino Sauro",
         speciesId: "fleshraker",
         speciesLabelPt: "Fleshraker (Dinossauro)",
         miniId: "fleshraker-dino",
       },
     },
   ],
 });
 requestLocalSandboxSnapshots.mockResolvedValue({
   progressionPolicy: "sandbox",
   builds: [sbxSummit],
   companions: [sbxDino],
 });

 render(<LocalArena />);
 await waitFor(() => {
   expect(screen.getByText(/Companheiro: Dino Sauro/)).toBeTruthy();
 });

 fireEvent.click(screen.getByLabelText(/Summit Sintético/));
 fireEvent.click(screen.getByRole("button", { name: "Entrar na arena" }));

 await waitFor(() => {
   expect(lastSandbox).toBe(true);
   expect(lastBuilds).toHaveLength(1);
   const party = last.combatants.filter((c) => c.team === "party");
   expect(party.map((c) => `${c.id}:${c.name}`)).toEqual([
     `${sbxSummit.id}:Summit Sintético`,
     `${sbxDino.id}:Dino Sauro`,
   ]);
   const dinoToken = party.find((c) => c.companionMeta?.companionId === sbxDino.id);
   expect(dinoToken).toBeDefined();
   expect(dinoToken!.miniId).toBe("fleshraker-dino");
   expect(dinoToken!.hp).toBe(39);
   expect(dinoToken!.maxHp).toBe(39);
   expect(dinoToken!.ownerId).toBe("player-jardel-synthetic");
   // Dino entra adjacente ao Summit sem sobrepor sua casa!
   const summitToken = party.find((c) => c.id === sbxSummit.id)!;
   expect(
     Math.max(
       Math.abs(dinoToken!.position.x - summitToken.position.x),
       Math.abs(dinoToken!.position.y - summitToken.position.y),
     ),
   ).toBe(1);
   // Iniciativa interativa ativa com pedidos separados para Summit e Dino Sauro
   expect(last.interactiveRolls?.phase).toBe("initiative");
   expect(last.interactiveRolls?.pending.map((r) => r.actorId).sort()).toEqual(
     [sbxSummit.id, sbxDino.id].sort(),
   );
 });

 // Voltar à seleção e iniciar Treino Tático com Summit + Dino Sauro
 fireEvent.click(screen.getByRole("button", { name: "Voltar à seleção" }));
 openTraining(false);
 fireEvent.click(screen.getByRole("button", { name: /Arena Vertical \(Caixotes, Patamar e Rampa\)/ }));

 await waitFor(() => {
   const party = last.combatants.filter((c) => c.team === "party");
   expect(party.filter((c) => c.companionMeta)).toHaveLength(1);
   expect(party.find((c) => c.companionMeta)?.miniId).toBe("fleshraker-dino");
 });

 expect(fetchSpy).not.toHaveBeenCalled();
 vi.unstubAllGlobals();
});


test("Treino Tático permanece no painel próprio, pede confirmação do grupo demo e reseta regra opcional ao voltar", async () => {
  render(<LocalArena />);
  openTraining(false);
  const scenario = screen.getByRole("button", { name: /Arena Vertical \(Caixotes, Patamar e Rampa\)/ }) as HTMLButtonElement;
  expect(scenario.disabled).toBe(true);
  expect((screen.getByRole("button", { name: /Arena Vertical \(Salto curto\)/ }) as HTMLButtonElement).disabled).toBe(true);
  const impact = screen.getByLabelText(/Impacto de criaturas em queda/) as HTMLInputElement;
  expect(impact.checked).toBe(false);
  fireEvent.click(impact);
  fireEvent.click(screen.getByRole("button", { name: /Voltar à Arena Local/ }));
  expect(screen.queryByRole("button", { name: /Arena Vertical/ })).toBeNull();
  openTraining();
  expect((screen.getByLabelText(/Impacto de criaturas em queda/) as HTMLInputElement).checked).toBe(false);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Arena Vertical \(Caixotes, Patamar e Rampa\)/ })); });
  expect(lastSandbox).toBe(true);
  expect(last.fallImpactEnabled).toBeUndefined();
});


test("Treino Tático com personagem avulso é isolado: vitória sem XP/saque ou próxima fase, equipamento editado somente na cópia", async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const hero = {
    ...generateCharacter({ raceId: "human", classId: "fighter", level: 20, seed: 12, weaponId: "longsword" }),
    id: "pc_tactical_isolated", name: "Herói de treino", bag: ["dagger"],
  };
  const before = structuredClone(hero);
  roster.push(hero);
  render(<LocalArena />);
  fireEvent.click(screen.getByLabelText(/Herói de treino/));
  openTraining(false);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Matilha de Lobos/ })); });
  expect(lastSandbox).toBe(true);
  expect(lastNextStage).toBeUndefined();
  for (let i = 0; i < 320 && last.status === "active"; i++) {
    const pendingRolls = last.interactiveRolls?.pending ?? [];
    if (pendingRolls.length > 0) {
      act(() =>
        lastAction({
          type: "resolve-rolls-batch",
          actorId: pendingRolls[0]!.actorId,
          rollRequestIds: pendingRolls.map((r) => r.id),
        }),
      );
    } else if (last.pendingAoo) act(() => lastAction({ type: "decline-aoo", actorId: last.pendingAoo!.reactorId }));
    else if (currentActor(last).team === "party") act(() => lastAction(chooseMonsterAction(last)));
    else act(() => vi.advanceTimersByTime(700));
  }
  expect(last.status).toBe("party_won");
  expect(lastReward).toEqual({ stage: 1, xpEach: 0, items: {} });
  expect(screen.queryByText("Calculando o saque...")).toBeNull();
  expect(screen.queryByRole("button", { name: "Próxima etapa" })).toBeNull();
  await act(async () => { await lastEquipment!(hero.id, { action: "equip", itemId: "dagger", slot: "weapon" }); });
  expect(lastBuilds[0].weaponId).toBe("dagger");
  expect(roster[0]).toEqual(before);
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(refreshCharacters).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test("Treino de escalada usa demonstração desarmada própria mesmo com herói equipado selecionado", async () => {
  const own = { ...generateCharacter({ raceId: "human", classId: "fighter", level: 6, seed: 99, weaponId: "longsword" }),
    id: "pc_own_armed", name: "Aventureiro equipado" };
  const before = structuredClone(own);
  roster.push(own);
  render(<LocalArena />);
  fireEvent.click(screen.getByLabelText(/Aventureiro equipado/));
  openTraining(false);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Treino de escalada com apoios/ })); });
  expect(lastSandbox).toBe(true);
  expect(last.map.terrainLayout?.revision).toBe("arena-vertical-hop-v4");
  expect(lastBuilds.map(b => b.id)).toEqual(["handhold-demo"]);
  expect(last.combatants.find(c => c.id === "handhold-demo")?.position).toEqual({x:10,y:5});
  expect(last.combatants.some(c => c.id === own.id)).toBe(false);
  expect(own).toEqual(before);
  expect(requestLocalSandboxSnapshots).not.toHaveBeenCalled();
});

test("reload mid-initiative restores active local combat from sessionStorage without resetting deadlineAtMs", async () => {
  vi.useRealTimers();
  const first = render(<LocalArena />);
  await act(async () => {
    await Promise.resolve();
  });
  openTraining();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Matilha de Lobos/ }));
  });
  expect(last.interactiveRolls?.phase).toBe("initiative");
  const firstReq = last.interactiveRolls!.pending[0]!;
  const secondReq = last.interactiveRolls!.pending[1]!;
  const originalDeadline = secondReq.deadlineAtMs;

  // Rola apenas o 1º herói; 2º continua pendente
  await act(async () => {
    lastAction({
      type: "resolve-roll",
      actorId: firstReq.actorId,
      rollRequestId: firstReq.id,
    });
  });
  expect(last.interactiveRolls!.pending).toHaveLength(1);
  expect(last.interactiveRolls!.pending[0]!.id).toBe(secondReq.id);

  // Simula reload (unmount + novo mount do LocalArena)
  first.unmount();
  render(<LocalArena />);
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Voltar à seleção" })).toBeTruthy();
  });
  expect(last.interactiveRolls?.phase).toBe("initiative");
  expect(last.interactiveRolls?.pending).toHaveLength(1);
  expect(last.interactiveRolls?.pending[0]!.id).toBe(secondReq.id);
  expect(last.interactiveRolls?.pending[0]!.deadlineAtMs).toBe(originalDeadline);
});


test("Treino Tático com Manto maior conserva saldo no journal e reload, sem gravar ficha global",async()=>{
  vi.useRealTimers();
  const original={...generateCharacter({classId:"cleric",raceId:"human",level:13,seed:131,name:"Ramza com Manto QA"}),id:"ramza-cloak-local-ui",goldCp:10000000};
  const bought=applyEconomyCommand(original,{action:"buy",itemId:"cloak-of-displacement-major",quantity:1});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error("synthetic cloak missing");
  const instanceId=bought.ledgerEntry.instanceId;
  const equipped=equipItemByInstance(bought.build,{instanceId,slot:"shoulders"});
  if(!equipped.ok)throw new Error(equipped.error);
  roster.push(equipped.build);
  const before=structuredClone(equipped.build);
  const mount=render(<LocalArena/>);
  await waitFor(()=>expect(screen.getByLabelText(/Ramza com Manto QA/)).toBeTruthy());
  fireEvent.click(screen.getByLabelText(/Ramza com Manto QA/));
  openTraining(false);
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:/Matilha de Lobos/}));});
  expect(last.roundItemContext?.ledgers[instanceId]?.chargedRoundIds).toHaveLength(0);
  // Resolve owner initiative on the host and wait for the actual player's turn.
  await act(async()=>{
    const req=last.interactiveRolls?.pending[0];
    if(req)lastAction({type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id});
  });
  await waitFor(()=>expect(getLegalActions(last,original.id).some(a=>a.type==="major-cloak-command")).toBe(true),{timeout:10000});
  const command=getLegalActions(last,original.id).find(a=>a.type==="major-cloak-command")!;
  await act(async()=>lastAction(command));
  expect(last.roundItemContext?.ledgers[instanceId]?.chargedRoundIds).toHaveLength(1);
  expect(window.sessionStorage.getItem(LOCAL_ROUND_ITEM_JOURNAL)).toContain(instanceId);
  const expected=structuredClone(last.roundItemContext);
  mount.unmount();render(<LocalArena/>);
  await waitFor(()=>expect(screen.getByRole("button",{name:"Voltar à seleção"})).toBeTruthy());
  expect(last.roundItemContext).toEqual(expected);
  expect(equipped.build).toEqual(before);
  expect(refreshCharacters).not.toHaveBeenCalled();
});

test("Treino Tático Alinhar Arma exige preparo expresso, consome slot, persiste reload sem writeback",async()=>{
  vi.useRealTimers();
  const original={...generateCharacter({classId:"cleric",raceId:"human",level:13,seed:131,name:"Ramza Alinhar QA"}),
    id:"ramza-align-local",alignment:"NB" as const,goldCp:10000000,
    baseScores:{str:18,dex:18,con:14,int:10,wis:18,cha:10},feats:["improved-initiative"],
    grimoire:{preparedSpells:{"cleric:2":["align-weapon","align-weapon"]}}};
  const bought=applyEconomyCommand(original,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:["ability-weap-flaming"]});
  if(!bought.ok||!bought.ledgerEntry?.instanceId)throw new Error("synthetic weapon missing");
  const instanceId=bought.ledgerEntry.instanceId;
  const equipped=equipItemByInstance(bought.build,{instanceId,slot:"weapon"});
  if(!equipped.ok)throw new Error(equipped.error);
  roster.push(equipped.build);
  const before=structuredClone(equipped.build);
  const mounted=render(<LocalArena/>);
  await waitFor(()=>expect(screen.getByLabelText(/Ramza Alinhar QA/)).toBeTruthy());
  fireEvent.click(screen.getByLabelText(/Ramza Alinhar QA/));openTraining(false);
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:/Arena Vertical \(Caixotes, Patamar e Rampa\)/}));});
  expect(last.alignWeaponPilot).toBe(true);
  expect(last.alignWeaponLocalEligibleEntries?.[original.id]).toHaveLength(2);
  await act(async()=>{
    const req=last.interactiveRolls?.pending[0];
    if(req)lastAction({type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id});
  });
  await waitFor(()=>expect(getLegalActions(last,original.id).some(a=>a.spellId==="align-weapon")).toBe(true),{timeout:10000});
  const choice=getLegalActions(last,original.id).find(a=>a.spellId==="align-weapon"&&a.weaponAlignment==="good")!;
  await act(async()=>lastAction(choice));
  const hero=last.combatants.find(c=>c.id===original.id)!;
  expect(hero.preparedEntries?.filter(e=>e.spellId==="align-weapon"&&e.spent)).toHaveLength(1);
  expect(hero.activeEffects?.find(e=>e.alignedWeapon)?.alignedWeapon).toEqual({instanceId,alignment:"good"});
  const expected=structuredClone(last);
  mounted.unmount();render(<LocalArena/>);
  await waitFor(()=>expect(screen.getByRole("button",{name:"Voltar à seleção"})).toBeTruthy());
  expect(last.alignWeaponPilot).toBe(true);
  expect(last.combatants.find(c=>c.id===original.id)?.activeEffects).toEqual(expected.combatants.find(c=>c.id===original.id)?.activeEffects);
  expect(last.combatants.find(c=>c.id===original.id)?.preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
  expect(equipped.build).toEqual(before);
  expect(refreshCharacters).not.toHaveBeenCalled();
},15000);

test("Arena Local de progressão não ativa piloto; Arena Sandbox de campanha ativa apenas cópia isolada",async()=>{
  vi.useRealTimers();
  const {createLocalAlignFixture}=await import("@/lib/game/local-align-weapon.test-fixture");
  const fixture=createLocalAlignFixture();
  const build={...fixture.build,name:"Clérigo avulso QA"};
  roster.push(build);
  const sbx={...build,id:"sbx_align_campaign",name:"Ramza campanha QA"};
  fetchPlayableCampaignHeroes.mockResolvedValue({sandboxEnabled:true,campaignHeroes:[{
    ref:{kind:"campaign-hero",campaignId:"camp_test",heroId:"ramza_test"},
    name:sbx.name,raceId:"human",classId:"cleric",level:13,campaignTitle:"Campanha sintética",sourceRevision:"fixture"
  }]});
  requestLocalSandboxSnapshots.mockResolvedValue({progressionPolicy:"sandbox",builds:[sbx],companions:[]});
  render(<LocalArena/>);
  await waitFor(()=>expect(screen.getByLabelText(/Ramza campanha QA/)).toBeTruthy());
  fireEvent.click(screen.getByLabelText(/Clérigo avulso QA/));
  await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Entrar na arena"})));
  expect(last.alignWeaponPilot).toBeUndefined();
  expect(lastSandbox).toBe(false);
  fireEvent.click(screen.getByRole("button",{name:"Voltar à seleção"}));
  fireEvent.click(screen.getByLabelText(/Ramza campanha QA/));
  await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Entrar na arena"})));
  await waitFor(()=>expect(lastSandbox).toBe(true));
  expect(last.alignWeaponPilot).toBe(true);
  expect(last.alignWeaponLocalEligibleEntries?.[sbx.id]).toHaveLength(2);
  expect(refreshCharacters).not.toHaveBeenCalled();
});
