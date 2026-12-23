"use client";

import { useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import {
  ORIGIN_PRESETS,
  SoundboardPanel,
  type OriginPresetId,
  type SoundFireMode,
} from "@/components/tabletop/SoundboardPanel";
import { setEffectVolume } from "@/lib/audio/scene-cues";
import type { SoundCatalogEntry } from "@/lib/audio/sound-catalog";
import { GM_MAP_PRESETS } from "@/lib/game/gm-campaign/presets";
import type {
  GmEncounterOutcome,
  GmSessionCommand,
  GmSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import type { Condition, Position, SaveType } from "@/lib/rules/types";
import type { CueAudience } from "@/lib/tabletop/scene";

const COMMON_CONDITIONS: Array<{ id: Condition; label: string }> = [
  { id: "prone", label: "Caído" },
  { id: "paralyzed", label: "Paralisado" },
  { id: "shaken", label: "Abalado" },
  { id: "frightened", label: "Assustado" },
  { id: "dazed", label: "Atordoado" },
  { id: "entangled", label: "Enredado" },
  { id: "fatigued", label: "Fatigado" },
  { id: "sleeping", label: "Dormindo" },
];

const QUICK_SKILLS = [
  { id: "listen", label: "Ouvir" },
  { id: "spot", label: "Observar" },
  { id: "search", label: "Procurar" },
  { id: "sense-motive", label: "Sentir Motivação" },
  { id: "disable-device", label: "Operar Mecanismo" },
  { id: "climb", label: "Escalar" },
  { id: "hide", label: "Esconder-se" },
  { id: "move-silently", label: "Furtividade" },
  { id: "diplomacy", label: "Diplomacia" },
  { id: "heal", label: "Cura" },
];

interface GmSessionControlPanelProps {
  snapshot: GmSessionSnapshot;
  busy: boolean;
  pickingMoveTargetId: string | null;
  onTogglePickMoveTarget: (combatantId: string | null) => void;
  pickingSoundOrigin: boolean;
  customSoundOrigin: Position;
  onTogglePickSoundOrigin: () => void;
  onSend: (cmd: GmSessionCommand) => Promise<void>;
}

export function GmSessionControlPanel({
  snapshot,
  busy,
  pickingMoveTargetId,
  onTogglePickMoveTarget,
  pickingSoundOrigin,
  customSoundOrigin,
  onTogglePickSoundOrigin,
  onSend,
}: GmSessionControlPanelProps) {
  const { openSearch } = useCompendium();
  const [subTab, setSubTab] = useState<"director" | "intervene" | "checks" | "loot" | "sound">(
    "director",
  );

  // Loot / Identify / Manual arbitration state (Fase 6)
  const partyMembersWithHero = snapshot.members.filter((m) => Boolean(m.heroId));
  const [lootHeroId, setLootHeroId] = useState(partyMembersWithHero[0]?.heroId ?? "");
  const effectiveLootHeroId = partyMembersWithHero.some((m) => m.heroId === lootHeroId)
    ? lootHeroId
    : (partyMembersWithHero[0]?.heroId ?? "");
  const [lootGoldGp, setLootGoldGp] = useState("50");
  const [lootItemId, setLootItemId] = useState("");
  const [lootIdentified, setLootIdentified] = useState(true);
  const [lootNote, setLootNote] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualSummary, setManualSummary] = useState("");
  const [manualRollExpr, setManualRollExpr] = useState("");
  const [manualVisibility, setManualVisibility] = useState<"public" | "gm-secret">("public");

  const unidentifiedPartyItems = snapshot.scene.party.flatMap((hero) =>
    (hero.inventoryInstances ?? [])
      .filter((inst) => inst.identified === false)
      .map((inst) => ({
        heroId: hero.id,
        heroName: hero.name,
        instanceId: inst.instanceId,
        realName: inst.resolved?.namePt ?? inst.itemId,
      })),
  );

  // Director state
  const [selectedRevId, setSelectedRevId] = useState(
    snapshot.publishedEncounters[0]?.revisionId ?? "",
  );
  const [fromScene, setFromScene] = useState(true);
  const [finishOutcome, setFinishOutcome] = useState<GmEncounterOutcome>("party_won");
  const [finishNote, setFinishNote] = useState("");

  // Intervention state
  const combatants = snapshot.encounter?.combat.combatants ?? [];
  const [targetId, setTargetId] = useState(combatants[0]?.id ?? "");
  const effectiveTargetId = combatants.some((c) => c.id === targetId)
    ? targetId
    : (combatants[0]?.id ?? "");
  const [hpDelta, setHpDelta] = useState("-5");
  const [condPick, setCondPick] = useState<Condition>("prone");
  const [condRounds, setCondRounds] = useState("");
  const [initValue, setInitValue] = useState("15");
  const [reason, setReason] = useState("Arbitragem do mestre");

  // Check / Roll state
  const allTargets =
    combatants.length > 0
      ? combatants.map((c) => ({ id: c.id, name: c.name }))
      : snapshot.members
          .filter((m) => m.heroId)
          .map((m) => ({ id: m.heroId!, name: m.heroName ?? m.alias }));
  const [checkMode, setCheckMode] = useState<"save" | "skill" | "dice">("save");
  const [checkTargetId, setCheckTargetId] = useState(allTargets[0]?.id ?? "");
  const effectiveCheckTarget = allTargets.some((t) => t.id === checkTargetId)
    ? checkTargetId
    : (allTargets[0]?.id ?? "");
  const [saveType, setSaveType] = useState<SaveType>("ref");
  const [skillId, setSkillId] = useState("listen");
  const [checkDc, setCheckDc] = useState(14);
  const [failDamage, setFailDamage] = useState(0);
  const [checkLabel, setCheckLabel] = useState("Armadilha / Perigo");
  const [diceExpr, setDiceExpr] = useState("1d20");
  const [checkVisibility, setCheckVisibility] = useState<"public" | "gm-secret">("public");

  // Soundboard state
  const [fireMode, setFireMode] = useState<SoundFireMode>("perception");
  const [originPreset, setOriginPreset] = useState<OriginPresetId>("north");
  const [effectVolume, setEffects] = useState(1);
  const [audienceKind, setAudienceKind] = useState<"watch_only" | "awake_only" | "all">(
    "watch_only",
  );

  const activeLoops = new Set(snapshot.scene.activeAmbientLoops);
  const effectiveOrigin: Position =
    originPreset === "custom" ? customSoundOrigin : ORIGIN_PRESETS[originPreset].pos;
  const audience: CueAudience = { kind: audienceKind };

  function handleFireSound(entry: SoundCatalogEntry) {
    void onSend({
      type: "soundboard_fire_cue",
      soundId: entry.id,
      fireMode,
      audience,
      origin: effectiveOrigin,
    });
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-1.5">
        <span className="text-[11px] text-[#b9a48a]">Consulta rápida SRD 3.5</span>
        <button
          type="button"
          onClick={() => openSearch({ kind: "rule" })}
          className="rounded-full border border-[#a67c37]/70 bg-[#2a1d12] px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a] hover:border-[#f0c36a]"
        >
          Compêndio ↗
        </button>
      </div>
      <div className="grid grid-cols-5 gap-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-1">
        {(
          [
            ["director", "Direção"],
            ["intervene", "Intervir"],
            ["checks", "Testes"],
            ["loot", "Saque"],
            ["sound", "Sons"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`rounded-md py-1.5 text-[11px] font-medium ${
              subTab === id ? "bg-[#c45c26] text-white" : "text-[#b9a48a] hover:text-[#f3e6d0]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === "director" && (
        <div className="space-y-3">
          {snapshot.phase === "scene" && (
            <>
              <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">Cena 3D Atual</p>
                <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                  Trocar cenário da cena
                  <select
                    value={snapshot.scene.mapPresetId}
                    disabled={busy}
                    onChange={(e) =>
                      void onSend({ type: "scene_set_map", mapPresetId: e.target.value })
                    }
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                  >
                    {GM_MAP_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onSend({ type: "scene_alert_party" })}
                    className="rounded-lg border border-[#d4a054]/50 px-2.5 py-1.5 text-[11px] text-[#f0c36a]"
                  >
                    Acordar / Alertar grupo
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({ type: "rest_party", fullHeal: true, clearConditions: true })
                    }
                    className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200"
                  >
                    Descanso completo (curar PV)
                  </button>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-[#d4a054]/40 bg-[#1a120e] p-3">
                <p className="font-semibold text-[#f0c36a]">Iniciar Encontro Publicado</p>
                {snapshot.publishedEncounters.length === 0 ? (
                  <p className="text-[11px] text-[#8f7b65]">
                    Publique um encontro na aba <strong>Encontros & Ensaio</strong> da campanha para iniciar iniciativa aqui.
                  </p>
                ) : (
                  <>
                    <select
                      value={selectedRevId || snapshot.publishedEncounters[0]!.revisionId}
                      onChange={(e) => setSelectedRevId(e.target.value)}
                      className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                    >
                      {snapshot.publishedEncounters.map((enc) => (
                        <option key={enc.revisionId} value={enc.revisionId}>
                          {enc.title} (v{enc.revisionNumber} · {enc.unitCount} un.)
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
                      <input
                        type="checkbox"
                        checked={fromScene}
                        onChange={(e) => setFromScene(e.target.checked)}
                        className="accent-[#c45c26]"
                      />
                      Transicionar direto da cena atual (preserva posições e dormindo → caído)
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSend({
                          type: "start_encounter",
                          revisionId:
                            selectedRevId || snapshot.publishedEncounters[0]!.revisionId,
                          fromCurrentScene: fromScene,
                        })
                      }
                      className="w-full rounded-lg bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                    >
                      Rolar Iniciativa e Começar Combate
                    </button>
                  </>
                )}
              </div>
            </>
          )}

          {snapshot.encounter && (
            <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
              <p className="font-semibold text-[#f0c36a]">
                Encerrar Encontro ({snapshot.encounter.title})
              </p>
              <select
                value={finishOutcome}
                onChange={(e) => setFinishOutcome(e.target.value as GmEncounterOutcome)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="party_won">Vitória do grupo</option>
                <option value="retreat">Fuga / Retirada</option>
                <option value="surrender">Rendição / Negociação</option>
                <option value="party_lost">Derrota do grupo</option>
                <option value="custom">Outro desfecho</option>
              </select>
              <input
                value={finishNote}
                onChange={(e) => setFinishNote(e.target.value)}
                placeholder="Resumo do desfecho (opcional)"
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSend({
                    type: "finish_encounter",
                    outcome: finishOutcome,
                    note: finishNote.trim() || undefined,
                    returnToScene: true,
                  })
                }
                className="w-full rounded-lg border border-amber-600/60 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-900/50"
              >
                Confirmar desfecho e voltar à Cena 3D
              </button>
            </div>
          )}

          {snapshot.encounter && snapshot.encounter.hiddenUnits.length > 0 && (
            <div className="space-y-2 rounded-xl border border-purple-700/50 bg-purple-950/25 p-3">
              <p className="font-semibold text-purple-200">
                Reforços Ocultos ({snapshot.encounter.hiddenUnits.length})
              </p>
              {snapshot.encounter.hiddenUnits.map((u) => (
                <div key={u.unitId} className="flex items-center justify-between gap-2">
                  <span className="text-[#e6d7be]">
                    {u.label} ({u.position.x},{u.position.y})
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "reveal_unit",
                          unitId: u.unitId,
                          reason: "Reforço revelado pelo mestre",
                        },
                      })
                    }
                    className="rounded bg-purple-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-purple-600"
                  >
                    Revelar agora
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "intervene" && (
        <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
          <p className="font-semibold text-[#f0c36a]">Intervenção Auditada do Mestre</p>
          {!snapshot.encounter ? (
            <p className="text-[11px] text-[#8f7b65]">
              Intervenções de combate ficam disponíveis durante um encontro ativo ou pausado.
            </p>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Combatente alvo
                <select
                  value={effectiveTargetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {combatants.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.hp}/{c.maxHp} PV)
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                Motivo (registrado no histórico)
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>

              {/* PV */}
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                <p className="text-[11px] text-[#b9a48a]">Ajustar PV (+/-)</p>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    value={hpDelta}
                    onChange={(e) => setHpDelta(e.target.value)}
                    className="w-20 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "adjust_hp",
                          combatantId: effectiveTargetId,
                          delta: Number(hpDelta) || 0,
                          reason: reason.trim() || "Ajuste de PV",
                        },
                      })
                    }
                    className="flex-1 rounded bg-[#c45c26] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    Aplicar Δ PV
                  </button>
                </div>
              </div>

              {/* Condição */}
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                <p className="text-[11px] text-[#b9a48a]">Condição / ActiveEffect</p>
                <div className="flex gap-1.5">
                  <select
                    value={condPick}
                    onChange={(e) => setCondPick(e.target.value as Condition)}
                    className="flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  >
                    {COMMON_CONDITIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={condRounds}
                    onChange={(e) => setCondRounds(e.target.value)}
                    placeholder="Rod."
                    className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  />
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "add_condition",
                          combatantId: effectiveTargetId,
                          condition: condPick,
                          durationRounds: condRounds ? Number(condRounds) : null,
                          reason: reason.trim() || "Aplicar condição",
                        },
                      })
                    }
                    className="flex-1 rounded bg-[#3a2a1c] px-2 py-1 text-xs text-[#f3e6d0]"
                  >
                    + Aplicar
                  </button>
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "remove_condition",
                          combatantId: effectiveTargetId,
                          condition: condPick,
                          reason: reason.trim() || "Remover condição",
                        },
                      })
                    }
                    className="flex-1 rounded border border-[#3a2a1c] px-2 py-1 text-xs text-[#b9a48a]"
                  >
                    − Remover
                  </button>
                </div>
              </div>

              {/* Reposicionar / Iniciativa / Pular turno */}
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onTogglePickMoveTarget(
                        pickingMoveTargetId === effectiveTargetId ? null : effectiveTargetId,
                      )
                    }
                    className={`flex-1 rounded px-2.5 py-1.5 text-xs font-medium ${
                      pickingMoveTargetId === effectiveTargetId
                        ? "bg-amber-600 text-white"
                        : "bg-[#3a2a1c] text-[#f3e6d0]"
                    }`}
                  >
                    {pickingMoveTargetId === effectiveTargetId
                      ? "Clique no tabuleiro 3D..."
                      : "Mover token livremente"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "skip_turn",
                          reason: reason.trim() || "Jogador ausente / avançar turno",
                        },
                      })
                    }
                    className="rounded border border-[#3a2a1c] px-2.5 py-1.5 text-xs text-[#b9a48a]"
                  >
                    Pular turno
                  </button>
                </div>
                <div className="flex gap-1.5 pt-1">
                  <input
                    type="number"
                    value={initValue}
                    onChange={(e) => setInitValue(e.target.value)}
                    className="w-20 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void onSend({
                        type: "gm_intervene",
                        intervention: {
                          kind: "set_initiative",
                          combatantId: effectiveTargetId,
                          total: Number(initValue) || 10,
                          reason: reason.trim() || "Ajuste de iniciativa",
                        },
                      })
                    }
                    className="flex-1 rounded border border-[#3a2a1c] px-2 py-1 text-xs text-[#d6c3a9]"
                  >
                    Definir iniciativa
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === "checks" && (
        <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-[#f0c36a]">Testes checks-v3 & Dados</p>
            <div className="inline-flex rounded border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setCheckVisibility("public")}
                className={`rounded px-2 py-0.5 ${
                  checkVisibility === "public" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
                }`}
              >
                Público
              </button>
              <button
                type="button"
                onClick={() => setCheckVisibility("gm-secret")}
                className={`rounded px-2 py-0.5 ${
                  checkVisibility === "gm-secret" ? "bg-purple-700 text-white" : "text-[#b9a48a]"
                }`}
              >
                Secreto GM
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["save", "Resistência"],
                ["skill", "Perícia"],
                ["dice", "Dado Livre"],
              ] as const
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                onClick={() => setCheckMode(m)}
                className={`rounded py-1 text-[11px] ${
                  checkMode === m ? "bg-[#3a2a1c] text-[#f0c36a]" : "bg-[#140f0c] text-[#8f7b65]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {checkMode !== "dice" && (
            <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
              Personagem
              <select
                value={effectiveCheckTarget}
                onChange={(e) => setCheckTargetId(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {allTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {checkMode === "save" && (
            <div className="grid grid-cols-3 gap-2">
              <select
                value={saveType}
                onChange={(e) => setSaveType(e.target.value as SaveType)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="fort">Fortitude</option>
                <option value="ref">Reflexos</option>
                <option value="will">Vontade</option>
              </select>
              <input
                type="number"
                min={1}
                max={50}
                value={checkDc}
                onChange={(e) => setCheckDc(Number(e.target.value) || 10)}
                placeholder="CD"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
              <input
                type="number"
                min={0}
                max={500}
                value={failDamage}
                onChange={(e) => setFailDamage(Number(e.target.value) || 0)}
                placeholder="Dano falha"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
            </div>
          )}

          {checkMode === "skill" && (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={skillId}
                onChange={(e) => setSkillId(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {QUICK_SKILLS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={50}
                value={checkDc}
                onChange={(e) => setCheckDc(Number(e.target.value) || 10)}
                placeholder="CD"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
            </div>
          )}

          {checkMode === "dice" && (
            <input
              value={diceExpr}
              onChange={(e) => setDiceExpr(e.target.value)}
              placeholder="Ex.: 1d20+5 ou 2d6"
              className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            />
          )}

          <input
            value={checkLabel}
            onChange={(e) => setCheckLabel(e.target.value)}
            placeholder="Descrição do teste"
            className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
          />

          <button
            type="button"
            disabled={busy || (checkMode !== "dice" && !effectiveCheckTarget)}
            onClick={() => {
              if (checkMode === "dice") {
                void onSend({
                  type: "roll_check",
                  check: {
                    mode: "dice",
                    expr: diceExpr.trim() || "1d20",
                    label: checkLabel.trim() || "Rolagem livre",
                    visibility: checkVisibility,
                  },
                });
              } else if (checkMode === "save") {
                void onSend({
                  type: "roll_check",
                  check: {
                    mode: "save",
                    targetId: effectiveCheckTarget,
                    saveType,
                    dc: checkDc,
                    sourceLabel: checkLabel.trim() || "Resistência",
                    visibility: checkVisibility,
                    ...(failDamage > 0 ? { failDamage } : {}),
                  },
                });
              } else {
                void onSend({
                  type: "roll_check",
                  check: {
                    mode: "skill",
                    targetId: effectiveCheckTarget,
                    skillId,
                    dc: checkDc,
                    sourceLabel: checkLabel.trim() || "Teste de Perícia",
                    visibility: checkVisibility,
                  },
                });
              }
            }}
            className="w-full rounded-lg bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
          >
            Rolar agora ({checkVisibility === "gm-secret" ? "Secreto GM" : "Público"})
          </button>
        </div>
      )}

      {subTab === "loot" && (
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-[#f0c36a]">Conceder Saque / Ouro</p>
              <button
                type="button"
                onClick={() => openSearch({ kind: "magic-item" })}
                className="text-[11px] text-[#d4a054] hover:underline"
              >
                Consultar itens ↗
              </button>
            </div>
            {partyMembersWithHero.length === 0 ? (
              <p className="text-[11px] text-[#8f7b65]">Nenhum herói ativo na mesa.</p>
            ) : (
              <>
                <select
                  value={effectiveLootHeroId}
                  onChange={(e) => setLootHeroId(e.target.value)}
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {partyMembersWithHero.map((m) => (
                    <option key={m.heroId!} value={m.heroId!}>
                      {m.heroName ?? m.alias}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                    Ouro (PO, ±)
                    <input
                      type="number"
                      value={lootGoldGp}
                      onChange={(e) => setLootGoldGp(e.target.value)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                    ID do item (opcional)
                    <input
                      value={lootItemId}
                      onChange={(e) => setLootItemId(e.target.value)}
                      placeholder="ex.: ring-protection-1"
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
                  <input
                    type="checkbox"
                    checked={!lootIdentified}
                    onChange={(e) => setLootIdentified(!e.target.checked)}
                    className="accent-[#c45c26]"
                  />
                  Ocultar propriedades mágicas (Não identificado para jogadores)
                </label>
                <input
                  value={lootNote}
                  onChange={(e) => setLootNote(e.target.value)}
                  placeholder="Nota opcional (ex.: Baú da cripta)"
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                />
                <button
                  type="button"
                  disabled={busy || !effectiveLootHeroId}
                  onClick={() => {
                    const gp = Number(lootGoldGp);
                    const goldDeltaCp =
                      Number.isFinite(gp) && gp !== 0 ? Math.round(gp * 100) : undefined;
                    const trimmedItem = lootItemId.trim() || undefined;
                    if (!goldDeltaCp && !trimmedItem) return;
                    void onSend({
                      type: "gm_grant_loot",
                      heroId: effectiveLootHeroId,
                      ...(goldDeltaCp ? { goldDeltaCp } : {}),
                      ...(trimmedItem ? { itemId: trimmedItem, quantity: 1 } : {}),
                      identified: lootIdentified,
                      ...(lootNote.trim() ? { note: lootNote.trim() } : {}),
                    });
                    setLootItemId("");
                  }}
                  className="w-full rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  Conceder agora
                </button>
              </>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <p className="font-semibold text-[#f0c36a]">
              Itens Não Identificados ({unidentifiedPartyItems.length})
            </p>
            {unidentifiedPartyItems.length === 0 ? (
              <p className="text-[11px] text-[#8f7b65]">
                Nenhum item oculto aguardando identificação na mesa.
              </p>
            ) : (
              <div className="space-y-1.5">
                {unidentifiedPartyItems.map((entry) => (
                  <div
                    key={entry.instanceId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#f3e6d0]">{entry.realName}</p>
                      <p className="text-[10px] text-[#8f7b65]">Com {entry.heroName}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onSend({
                          type: "gm_identify_item",
                          heroId: entry.heroId,
                          instanceId: entry.instanceId,
                        })
                      }
                      className="shrink-0 rounded border border-emerald-700/60 bg-emerald-950/40 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-900/50"
                    >
                      Identificar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-3">
            <p className="font-semibold text-[#f0c36a]">Registrar Efeito / Regra Manual</p>
            <input
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Título (ex.: Desejo, Armadilha de Fosso)"
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
            />
            <textarea
              rows={2}
              value={manualSummary}
              onChange={(e) => setManualSummary(e.target.value)}
              placeholder="Resultado arbitrado pelo mestre..."
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={manualRollExpr}
                onChange={(e) => setManualRollExpr(e.target.value)}
                placeholder="Rolagem opcional (2d6+3)"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
              <select
                value={manualVisibility}
                onChange={(e) => setManualVisibility(e.target.value as "public" | "gm-secret")}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="public">Visível a todos</option>
                <option value="gm-secret">Segredo do mestre</option>
              </select>
            </div>
            <button
              type="button"
              disabled={busy || manualTitle.trim().length < 2 || manualSummary.trim().length < 2}
              onClick={() => {
                void onSend({
                  type: "gm_log_manual_effect",
                  title: manualTitle.trim(),
                  summary: manualSummary.trim(),
                  ...(manualRollExpr.trim() ? { rollExpr: manualRollExpr.trim() } : {}),
                  visibility: manualVisibility,
                });
                setManualTitle("");
                setManualSummary("");
                setManualRollExpr("");
              }}
              className="w-full rounded-lg border border-[#d4a054]/60 bg-[#261b14] px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#332418] disabled:opacity-50"
            >
              Registrar no histórico da sessão
            </button>
          </div>
        </div>
      )}

      {subTab === "sound" && (
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#d4a054]">Audiência do estímulo</span>
              <select
                value={audienceKind}
                onChange={(e) =>
                  setAudienceKind(e.target.value as "watch_only" | "awake_only" | "all")
                }
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[11px] text-[#f3e6d0]"
              >
                <option value="watch_only">Só vigia</option>
                <option value="awake_only">Acordados</option>
                <option value="all">Todos</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSend({
                    type: "soundboard_fire_cue",
                    cueId: "camp-shadow-pass",
                    fireMode: "perception",
                    audience,
                  })
                }
                className="rounded border border-[#d4a054]/50 bg-[#261b14] px-2.5 py-1 text-[10px] text-[#f0c36a]"
              >
                Disparar vulto tênue
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSend({
                    type: "soundboard_fire_cue",
                    cueId: "camp-bush-rustle",
                    fireMode: "perception",
                    audience,
                  })
                }
                className="rounded border border-[#d4a054]/50 bg-[#261b14] px-2.5 py-1 text-[10px] text-[#f0c36a]"
              >
                Disparar arbusto mexendo
              </button>
            </div>
          </div>

          <SoundboardPanel
            effectVolume={effectVolume}
            onEffectVolumeChange={(value) => {
              setEffects(value);
              setEffectVolume(value);
            }}
            activeLoops={activeLoops}
            ambientVolume={snapshot.scene.ambientVolume}
            onToggleLoop={(soundId) => {
              const next = new Set(activeLoops);
              if (next.has(soundId)) next.delete(soundId);
              else next.add(soundId);
              void onSend({
                type: "soundboard_set_loops",
                loops: Array.from(next),
                volume: snapshot.scene.ambientVolume,
              });
            }}
            onAmbientVolumeChange={(vol) =>
              void onSend({
                type: "soundboard_set_loops",
                loops: Array.from(activeLoops),
                volume: vol,
              })
            }
            onStopAllLoops={() =>
              void onSend({
                type: "soundboard_set_loops",
                loops: [],
                volume: snapshot.scene.ambientVolume,
              })
            }
            fireMode={fireMode}
            onFireModeChange={setFireMode}
            originPreset={originPreset}
            customOrigin={customSoundOrigin}
            pickingOrigin={pickingSoundOrigin}
            onSelectOriginPreset={(preset) => setOriginPreset(preset)}
            onTogglePickOrigin={() => {
              setOriginPreset("custom");
              onTogglePickSoundOrigin();
            }}
            onFireSound={(entry) => handleFireSound(entry)}
          />
        </div>
      )}
    </div>
  );
}
