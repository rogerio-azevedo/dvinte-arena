"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import type { ArenaBoardHandle } from "@/components/ArenaBoard3D";
import type { AttackFx } from "@/lib/game/attack-fx";
import { CAMPAIGN_MONSTER_TOKENS, type MonsterToken } from "@/lib/minis/monster-tokens";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CombatState, Combatant, Position } from "@/lib/rules/types";

const ArenaBoard3D = dynamic(
  () => import("@/components/ArenaBoard3D").then((mod) => mod.ArenaBoard3D),
  { ssr: false, loading: () => <p className="p-6 text-sm text-[#b9a48a]">Carregando palco 3D...</p> },
);

type PreviewMode = "single" | "scale-orc-ogre" | "fallback-generic" | "fallback-broken";

function dummyHero(position: Position, hp = 20): Combatant {
  const hero = makeCombatant({
    id: "preview-hero",
    name: "Cavaleiro KayKit (Ref. 0,90)",
    team: "party",
    kind: "pc",
    miniId: "knight",
    position,
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp,
    bab: 1,
    attacks: [
      {
        id: "longsword",
        name: "Espada longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  hero.facing = 90;
  return hero;
}

function previewMonster(token: MonsterToken, position: Position, id = "preview-monster"): Combatant {
  const ranged = token.attack === "bow";
  const spell = token.attack === "spell";
  const monster = makeCombatant({
    id,
    name: token.displayName ?? token.label,
    team: "monsters",
    kind: "monster",
    miniId: token.monsterIds[0] ?? token.id,
    size: token.size,
    position,
    abilities: { str: 14, dex: 14, con: 14, int: 6, wis: 10, cha: 8 },
    hp: 20,
    bab: 2,
    attacks: [
      {
        id: ranged ? "shortbow" : "signature",
        name: ranged ? "Arco curto" : spell ? "Magia (prévia)" : "Ataque",
        kind: ranged ? "ranged" : spell || token.attackClips.rangedContact ? "ranged-touch" : token.attackClips.natural === token.attackClips.melee ? "natural" : "melee",
        damage: "1d8",
        damageType: ranged ? "piercing" : "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: ranged || spell ? 60 : 0,
        reachFeet: token.size === "large" ? 10 : 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  monster.facing = 270;
  return monster;
}

function previewMonsterId(mode: PreviewMode, tokenId: string): string {
  return mode === "single" ? `preview-monster-${tokenId}` : `preview-monster-${mode}`;
}

function buildPreviewCombat(
  token: MonsterToken,
  mode: PreviewMode,
  stepToggle: boolean,
  dead: boolean,
): CombatState {
  const map = {
    width: 8,
    height: 5,
    walls: [] as string[],
    background: "/maps/clareira.jpg",
    scenarioName: "Palco de Inspeção 3D",
  };

  if (mode === "scale-orc-ogre") {
    const orc = CAMPAIGN_MONSTER_TOKENS.find((t) => t.id === "orc-guerreiro")!;
    const ogre = CAMPAIGN_MONSTER_TOKENS.find((t) => t.id === "ogro-racha-pedra")!;
    const archer = CAMPAIGN_MONSTER_TOKENS.find((t) => t.id === "orc-arqueiro")!;
    return {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [],
      combatants: [
        dummyHero({ x: 1, y: 2 }),
        previewMonster(orc, { x: 3, y: 2 }, "scale-orc"),
        previewMonster(archer, { x: 4, y: 3 }, "scale-archer"),
        previewMonster(ogre, { x: 5, y: 2 }, "scale-ogre"),
      ],
      map,
      log: [],
      status: "active",
      actionLog: [],
    };
  }

  if (mode === "fallback-generic" || mode === "fallback-broken") {
    const fallbackMonster = makeCombatant({
      id: previewMonsterId(mode, token.id),
      name: mode === "fallback-generic" ? "Modelo genérico KayKit" : "Sem GLB (Peão fallback)",
      team: "monsters",
      kind: "monster",
      miniId: mode === "fallback-generic" ? "prismatic-dragon-young-adult" : "unknown-missing-token-id",
      size: "medium",
      position: { x: 5, y: 2 },
      abilities: { str: 12, dex: 10, con: 12, int: 0, wis: 10, cha: 1 },
      hp: dead ? 0 : 12,
      bab: 1,
      attacks: [],
      conditions: dead ? ["dead"] : [],
    });
    fallbackMonster.facing = 270;
    return {
      seed: 1,
      rngState: 1,
      round: 1,
      turnIndex: 0,
      initiative: [],
      combatants: [dummyHero({ x: 2, y: 2 }), fallbackMonster],
      map,
      log: [],
      status: "active",
      actionLog: [],
    };
  }

  const [baseMonsterPos, movedMonsterPos] = inspectionPositions(token);
  const heroPos = { x: token.attack !== "melee" || token.size === "huge" ? 1 : 2, y: 2 };
  const monsterPos = stepToggle ? movedMonsterPos : baseMonsterPos;
  const monster = previewMonster(token, monsterPos, previewMonsterId(mode, token.id));
  if (dead) {
    monster.hp = 0;
    monster.conditions = ["dead"];
  }

  return {
    seed: 1,
    rngState: 1,
    round: 1,
    turnIndex: 0,
    initiative: [],
    combatants: [dummyHero(heroPos), monster],
    map,
    log: [],
    status: "active",
    actionLog: [],
  };
}

function inspectionPositions(token: MonsterToken): readonly [Position, Position] {
  if (token.attack !== "melee") return [{ x: 6, y: 2 }, { x: 5, y: 3 }];
  if (token.size === "huge") return [{ x: 4, y: 1 }, { x: 3, y: 1 }];
  return [{ x: 4, y: 2 }, { x: 3, y: 2 }];
}

/**
 * Ferramenta interna de QA/inspeção de lotes 3D (não montada nas rotas públicas;
 * o Bestiário público reside em `/compendio?tab=monsters` via `MonsterTokenPreview`).
 */
export function MonsterTokenShowcase() {
  const [query,setQuery]=useState("");
  const [sizeFilter,setSizeFilter]=useState("");
  const fold=(text:string)=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const matches=CAMPAIGN_MONSTER_TOKENS.filter(t=>(!sizeFilter||t.size===sizeFilter)&&fold([t.label,t.id,...t.monsterIds].join(" ")).includes(fold(query.trim())));
  const [selectedId, setSelectedId] = useState<string>(CAMPAIGN_MONSTER_TOKENS[0]!.id);
  const [mode, setMode] = useState<PreviewMode>("single");
  const [stepToggle, setStepToggle] = useState(false);
  const [dead, setDead] = useState(false);
  const [lastMove, setLastMove] = useState<CombatState["lastMove"]>(undefined);
  const [fx, setFx] = useState<AttackFx[]>([]);
  const [statusNote, setStatusNote] = useState("Pronto em Idle.");
  const boardRef = useRef<ArenaBoardHandle | null>(null);

  const token = useMemo(
    () => CAMPAIGN_MONSTER_TOKENS.find((t) => t.id === selectedId) ?? CAMPAIGN_MONSTER_TOKENS[0]!,
    [selectedId],
  );

  const combat = useMemo(() => {
    const built = buildPreviewCombat(token, mode, stepToggle, dead);
    return lastMove ? { ...built, lastMove } : built;
  }, [token, mode, stepToggle, dead, lastMove]);

  function selectToken(nextId: string) {
    setSelectedId(nextId);
    setMode("single");
    setDead(false);
    setStepToggle(false);
    setLastMove(undefined);
    setFx([]);
    const found = CAMPAIGN_MONSTER_TOKENS.find((item) => item.id === nextId);
    setStatusNote(`Carregado: ${found?.displayName ?? found?.label ?? nextId} (${found?.clips.idle ?? "Idle"}).`);
  }

  function triggerMove() {
    if (mode !== "single") setMode("single");
    setDead(false);
    const [start, moved] = inspectionPositions(token);
    const [from, to] = stepToggle ? [moved, start] : [start, moved];
    setStepToggle((current) => !current);
    setLastMove({
      actorId: previewMonsterId("single", token.id),
      path: [from, to],
      tag: `move-${Date.now()}`,
    });
    setStatusNote(`Movimento (${token.clips.walk}) de (${from.x},${from.y}) para (${to.x},${to.y}).`);
  }

  function triggerAttack() {
    if (mode !== "single") setMode("single");
    setDead(false);
    setLastMove(undefined);
    const ranged = token.attack === "bow";
    const spell = token.attack === "spell";
    const attackClip = ranged
      ? token.attackClips.rangedDraw
        ? `${token.attackClips.rangedDraw} → ${token.attackClips.ranged ?? token.attackClips.melee}`
        : (token.attackClips.ranged ?? token.attackClips.melee)
      : spell ? token.attackClips.spell ?? token.attackClips.melee : token.attackClips.melee;
    setFx([
      {
        actorId: previewMonsterId("single", token.id),
        targetId: "preview-hero",
        attackKind: ranged ? "ranged" : spell || token.attackClips.rangedContact ? "ranged-touch" : token.attackClips.natural === token.attackClips.melee ? "natural" : "melee",
        outcome: "hit",
        damage: 6,
        killed: false,
      },
    ]);
    setStatusNote(
      ranged
        ? `Ataque à distância (${attackClip})${token.projectileReleaseMs ? ` · disparo em ${token.projectileReleaseMs} ms` : ""} + flecha saindo de ${token.projectileSocket ?? "arco"}.`
        : spell && token.spellReleaseMs
          ? `Magia (${attackClip}) · lançamento em ${token.spellReleaseMs} ms pelo socket ${token.projectileSocket ?? "Spell_Origin"}.`
          : `Ataque (${attackClip})${token.impactCueMs ? ` · cue de impacto ${token.impactCueMs} ms` : ""}.`,
    );
  }

  function triggerHit() {
    if (mode !== "single") setMode("single");
    setDead(false);
    setLastMove(undefined);
    setFx([
      {
        actorId: "preview-hero",
        targetId: previewMonsterId("single", token.id),
        attackKind: "melee",
        outcome: "hit",
        damage: 5,
        killed: false,
        gesture: false,
      },
    ]);
    setStatusNote(`Reação ao dano (${token.clips.hit ?? "fallback tremor"}).`);
  }

  function triggerDeath() {
    if (mode !== "single") setMode("single");
    setLastMove(undefined);
    setDead(true);
    setFx([
      {
        actorId: "preview-hero",
        targetId: previewMonsterId("single", token.id),
        attackKind: "melee",
        outcome: "hit",
        damage: 20,
        killed: true,
        gesture: false,
      },
    ]);
    setStatusNote(
      token.clips.death
        ? `Morte (${token.clips.death})${token.elevation ? " · descendo do voo para o chão" : ""}.`
        : "Morte sem clipe dedicado (fallback suave de tombamento).",
    );
  }

  function resetIdle() {
    setMode("single");
    setDead(false);
    setStepToggle(false);
    setLastMove(undefined);
    setFx([]);
    setStatusNote(`Restaurado em ${token.clips.idle}.`);
  }

  return (
    <section
      aria-labelledby="monster-showcase-heading"
      className="mt-6 rounded-2xl border border-[#d4a054]/30 bg-[#1a120e] p-3 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#c45c26]">
            Catálogo integrado · {CAMPAIGN_MONSTER_TOKENS.length} GLBs autorais
          </p>
          <h2 id="monster-showcase-heading" className="mt-1 text-xl font-semibold text-[#d4a054]">
            Inspeção 3D de Miniaturas Animadas
          </h2>
          <p className="mt-1 hidden text-xs leading-5 text-[#b9a48a] lg:block">
            Cada modelo carrega o GLB real servido em <code className="text-[#e6d7be]">/minis/tokens/monsters/</code>,
            preservando o porte das fichas SRD. Artes sem ficha usam um porte sugerido apenas para esta prévia.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("scale-orc-ogre");
              setFx([]);
              setLastMove(undefined);
              setStatusNote("Comparação de proporção: Herói (0,90) · Orc Guerreiro (1,053) · Orc Arqueiro (1,035) · Ogro (1,755 ≈ 1,67×).");
            }}
            className={`rounded-full px-3 py-1.5 text-xs ${
              mode === "scale-orc-ogre"
                ? "bg-[#c45c26] text-white"
                : "border border-[#d4a054]/40 bg-[#221812] text-[#d4a054]"
            }`}
          >
            Comparar Orc vs Ogro
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("fallback-generic");
              setDead(false);
              setFx([]);
              setStatusNote("Fallback SRD sem token próprio: Esqueleto genérico (Skeleton_Minion.glb).");
            }}
            className={`rounded-full px-3 py-1.5 text-xs ${
              mode === "fallback-generic"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] bg-[#221812] text-[#b9a48a]"
            }`}
          >
            Fallback genérico
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("fallback-broken");
              setDead(false);
              setFx([]);
              setStatusNote("Fallback sem entrada/falha de carregamento: peão geométrico seguro.");
            }}
            className={`rounded-full px-3 py-1.5 text-xs ${
              mode === "fallback-broken"
                ? "bg-[#c45c26] text-white"
                : "border border-[#3a2a1c] bg-[#221812] text-[#b9a48a]"
            }`}
          >
            Fallback peão
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="flex gap-2">
            <input type="search" placeholder="Nome ou ID" aria-label="Buscar miniatura" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-[#715131] bg-[#211812] p-2 text-sm text-[#ffe6c4]" />
            <select aria-label="Porte" value={sizeFilter} onChange={e=>setSizeFilter(e.target.value)} className="rounded-lg border border-[#715131] bg-[#211812] p-2 text-sm text-[#ffe6c4]"><option value="">Todos</option>{Array.from(new Map(CAMPAIGN_MONSTER_TOKENS.map(t=>[t.size,t.footprintLabel.split("·")[0]])),([key,label])=><option key={key} value={key}>{label}</option>)}</select>
          </div>
          <div className="mt-2 h-32 space-y-2 overflow-y-auto overscroll-contain p-1 lg:h-[420px]">
          {!matches.length && <button type="button" className="text-sm text-[#ffda93]" onClick={()=>{setQuery("");setSizeFilter("")}}>Sem resultados · Limpar filtros</button>}
          {matches.map((item) => {
            const active = mode === "single" && item.id === token.id;
            return (
              <button
                key={item.id} aria-pressed={active}
                type="button"
                onClick={() => selectToken(item.id)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-[#ffcb7b] bg-[#51301c]"
                    : "border-[#3a2a1c] bg-[#221812] hover:border-[#d4a054]/45"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#f3e6d0]">{item.label}</span>
                  <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#d4a054]">
                    {item.footprintLabel.split("·")[0]?.trim()}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#cfb497]">{active?"✓ Em cena · ":""}{item.attack === "bow" ? "Arco" : item.attack === "spell" ? "Magia" : "Corpo a corpo"}{(item.elevation || item.embeddedFlight) ? " · Voo" : ""}{item.artOnly ? " · Arte de campanha" : ""}</p>
              </button>
            );
          })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-sm text-[#ffda93]">{mode==="single"?token.label+" · "+token.footprintLabel:"Comparação e diagnóstico"}</p>
          <div className="h-[245px] lg:h-[390px] w-full overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#120d0a]">
            <ArenaBoard3D
              ref={boardRef}
              combat={combat}
              inspectionView
              highlights={[]}
              canDragCurrent={false}
              fx={fx}
              onSquare={() => {}}
              onToken={() => {}}
              onDrop={() => false}
              onFxDone={() => setFx([])}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetIdle}
                className="rounded-full bg-[#3a2a1c] px-3 py-1.5 text-xs text-[#f3e6d0] hover:bg-[#4e3826]"
              >
                Idle
              </button>
              <button
                type="button"
                onClick={triggerMove}
                className="rounded-full bg-[#3a2a1c] px-3 py-1.5 text-xs text-[#f3e6d0] hover:bg-[#4e3826]"
              >
                Mover
              </button>
              <button
                type="button"
                onClick={triggerAttack}
                className="rounded-full bg-[#c45c26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#d46b2c]"
              >
                Atacar
              </button>
              <button
                type="button"
                onClick={triggerHit}
                className="rounded-full bg-[#3a2a1c] px-3 py-1.5 text-xs text-[#f3e6d0] hover:bg-[#4e3826]"
              >
                Reagir (Hit)
              </button>
              <button
                type="button"
                onClick={triggerDeath}
                className="rounded-full bg-[#6d2219] px-3 py-1.5 text-xs text-white hover:bg-[#8a2a1c]"
              >
                Morrer
              </button>
              <button
                type="button"
                onClick={() => boardRef.current?.resetCamera()}
                className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#b9a48a]"
              >
                Centralizar
              </button>
            </div>
            <p role="status" className="text-xs text-[#d4a054]">
              {statusNote}
            </p>
          </div>

          {mode === "single" && (
            <div className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs text-[#b9a48a] sm:grid-cols-2">
              <p>
                <strong className="text-[#d4a054]">Arquivo GLB:</strong>{" "}
                <code className="text-[#f3e6d0]">{token.url}</code>
              </p>
              <p>
                <strong className="text-[#d4a054]">Porte / Altura:</strong> {token.footprintLabel} ·{" "}
                {token.targetHeight.toFixed(3)} u
              </p>
              <p>
                <strong className="text-[#d4a054]">Clipes reais:</strong> {token.clips.idle},{" "}
                {token.clips.walk},{" "}
                {token.attackClips.rangedDraw
                  ? `${token.attackClips.rangedDraw}, ${token.attackClips.ranged}`
                  : token.attackClips.melee}
                {token.clips.hit ? `, ${token.clips.hit}` : ""}
                {token.clips.death ? `, ${token.clips.death}` : " (sem Death → tombamento)"}
                {token.inspection && `, ${token.inspection.disguise}, ${token.inspection.reveal} (na ficha)`}
              </p>
              <p>
                <strong className="text-[#d4a054]">Nota:</strong> {token.notes}
              </p>
              {token.projectileReleaseMs && (
                <p>
                  <strong className="text-[#d4a054]">Saída do projétil:</strong>{" "}
                  <code>{token.projectileSocket ?? "Arrow_Origin"}</code> · {token.projectileReleaseMs} ms
                </p>
              )}
              {token.spellReleaseMs && (
                <p>
                  <strong className="text-[#d4a054]">Saída visual:</strong>{" "}
                  <code>{token.projectileSocket ?? "Spell_Origin"}</code> · {token.spellReleaseMs} ms
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
