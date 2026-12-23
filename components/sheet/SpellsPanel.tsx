"use client";

import { useEffect, useMemo, useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { fetchCompendiumSearch } from "@/lib/client/compendium";
import {
  runCharacterGrimoireCommand,
  type GrimoireCommandInput,
} from "@/lib/client/grimoire";
import {
  ABILITY_NAME_PT,
  SUPPORT_BADGE_STYLE,
  formatSpellListPt,
  type CompendiumCharacterContext,
} from "@/lib/data/compendium/display";
import { SCHOOL_PT, SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import type { CompendiumIndexEntry } from "@/lib/data/compendium/schema";
import { SPELLS, getClass } from "@/lib/data/srd";
import {
  casterLevelForClass,
  spellSlotsFor,
  spellsKnownFor,
} from "@/lib/game/build-character";
import type { CharacterBuild } from "@/lib/rules/types";

export function SpellsPanel({
  spells,
  remaining,
  character,
  build,
  editable = false,
  onChanged,
  performGrimoire = runCharacterGrimoireCommand,
}: {
  spells: string[];
  remaining?: { id: string; remaining: number }[];
  character?: CompendiumCharacterContext;
  build?: CharacterBuild;
  editable?: boolean;
  onChanged?: (next: CharacterBuild) => void;
  performGrimoire?: (id: string, command: GrimoireCommandInput) => Promise<CharacterBuild>;
}) {
  const { openEntry } = useCompendium();
  const [browsing, setBrowsing] = useState(false);
  const [browseCircle, setBrowseCircle] = useState<string>("all");
  const [browseQuery, setBrowseQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [catalogState, setCatalogState] = useState<{
    key: string;
    items: CompendiumIndexEntry[];
    total: number;
  }>({ key: "", items: [], total: 0 });

  const cls = build ? getClass(build.classId) : null;
  const isCaster = Boolean(cls && cls.caster !== "none" && cls.casting && cls.spellAbility);
  const casterLevel = build && cls ? casterLevelForClass(cls.id, build.level) : 0;
  const spellAbilityMod = character?.spellAbilityMod ?? 0;
  const spellAbilityScore = 10 + spellAbilityMod * 2;

  const dailySlots = useMemo(() => {
    if (!build || !cls || !isCaster) return [];
    const base = spellSlotsFor(cls.id, build.level, spellAbilityScore);
    if (cls.id === "cleric" && (build.domains?.length ?? 0) > 0) {
      return base.map((count, circle) =>
        circle >= 1 && spellAbilityScore >= 10 + circle ? count + 1 : count,
      );
    }
    return base;
  }, [build, cls, isCaster, spellAbilityScore]);

  const knownBudget = useMemo(() => {
    if (!build || !cls || cls.casting !== "spontaneous") return [];
    return spellsKnownFor(cls.id, build.level);
  }, [build, cls]);

  useEffect(() => {
    if (!browsing) return;
    const timer = window.setTimeout(() => setDebouncedQuery(browseQuery), 160);
    return () => window.clearTimeout(timer);
  }, [browsing, browseQuery]);

  const browseKey = build
    ? `${build.classId}::${browseCircle}::${debouncedQuery.trim()}`
    : "";

  useEffect(() => {
    if (!browsing || !build || !isCaster || catalogState.key === browseKey) return;
    const controller = new AbortController();
    fetchCompendiumSearch(
      {
        q: debouncedQuery.trim() || undefined,
        kinds: ["spell"],
        spellList: build.classId,
        spellLevel: browseCircle !== "all" ? Number(browseCircle) : undefined,
        sort: "name",
        page: 1,
        pageSize: 40,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setCatalogState({ key: browseKey, items: res.items, total: res.total });
        }
      })
      .catch(() => {
        // silent fallback
      });
    return () => controller.abort();
  }, [browsing, build, isCaster, browseCircle, debouncedQuery, browseKey, catalogState.key]);

  async function runGrimoire(command: GrimoireCommandInput, okText: string) {
    if (!build || !editable || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = await performGrimoire(build.id, command);
      onChanged?.(next);
      setFeedback({ kind: "ok", text: okText });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Erro ao atualizar grimório.",
      });
    } finally {
      setBusy(false);
    }
  }

  const grimoire = build?.grimoire;
  const snapshots = grimoire?.spellSnapshots ?? {};
  const knownIds = grimoire?.knownSpells ?? [];
  const spellbookIds = grimoire?.spellbook ?? [];
  const preparedMap = grimoire?.preparedSpells ?? {};

  if (!isCaster && spells.length === 0) {
    return <p className="text-sm text-[#b9a48a]">Este herói não conjura magias.</p>;
  }

  return (
    <div className="grid gap-3">
      {/* Caster Header: NC, Ability, Daily Slots & DC per circle (0º–9º) */}
      {build && cls && isCaster && (
        <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[#d4a054]">
                Grimório SRD 3.5 · {cls.name} ({cls.casting === "spontaneous" ? "Espontânea" : "Preparada"})
              </span>
              <span className="ml-2 text-[#9b866e]">
                NC {casterLevel} · {ABILITY_NAME_PT[cls.spellAbility!]} ({spellAbilityMod >= 0 ? `+${spellAbilityMod}` : spellAbilityMod})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBrowsing((v) => !v)}
              className="rounded-full border border-[#d4a054]/70 bg-[#2a1d12] px-3 py-1 text-[11px] font-medium text-[#f0c36a] hover:border-[#f0c36a]"
            >
              {browsing ? "Fechar lista da classe" : `Catálogo ${cls.name} (0º–9º)`}
            </button>
          </div>

          {casterLevel === 0 ? (
            <p className="mt-2 text-[#b9a48a]">
              {cls.name} desbloqueia conjuração divina a partir do 4º nível (NC = metade do nível).
            </p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {dailySlots.map((slots, circle) => {
                const knownCap = knownBudget[circle];
                const canCast = spellAbilityScore >= 10 + circle;
                if (slots === 0 && !knownCap) return null;
                const dc = 10 + circle + spellAbilityMod;
                return (
                  <div
                    key={circle}
                    className={`rounded-lg border px-2 py-1 text-[11px] ${
                      canCast
                        ? "border-[#3a2a1c] bg-[#18110c] text-[#f3e6d0]"
                        : "border-amber-800/60 bg-amber-950/30 text-amber-200"
                    }`}
                  >
                    <div className="font-semibold text-[#d4a054]">{circle}º círculo</div>
                    <div>
                      {slots}/dia · CD {dc}
                      {knownCap !== undefined && knownCap > 0 ? ` · ${knownCap} conh.` : ""}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {build.domains && build.domains.length > 0 && (
            <p className="mt-2 text-[11px] text-[#b9a48a]">
              <strong className="text-[#d4a054]">Domínios:</strong>{" "}
              {build.domains.map(formatSpellListPt).join(" · ")}
            </p>
          )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-200"
              : "border-red-800/70 bg-red-950/40 text-red-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Full Class Spell Browser (0º–9º, backed by /api/compendium) */}
      {browsing && build && cls && isCaster && (
        <section className="grid gap-2.5 rounded-xl border border-[#4a3522] bg-[#18110c] p-3">
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label="Buscar magia na lista da classe"
              placeholder={`Buscar na lista de ${cls.name} (PT ou EN)...`}
              value={browseQuery}
              onChange={(e) => setBrowseQuery(e.target.value)}
              className="min-w-[10rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            />
            <select
              aria-label="Filtrar círculo no grimório"
              value={browseCircle}
              onChange={(e) => setBrowseCircle(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            >
              <option value="all">Todos os círculos (0º–9º)</option>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => (
                <option key={c} value={String(c)}>
                  {c}º círculo
                </option>
              ))}
            </select>
          </div>

          <p className="text-[11px] text-[#9b866e]">
            {catalogState.key !== browseKey
              ? "Consultando compêndio..."
              : `${catalogState.total} magias na lista de ${cls.name} (círculos acima do seu nível aparecem para consulta)`}
          </p>

          <ul className="grid max-h-72 gap-1.5 overflow-auto pr-1">
            {catalogState.items.map((item) => {
              const circle = item.spellLevels?.[build.classId] ?? 0;
              const unlocked =
                cls.casting === "spontaneous"
                  ? (knownBudget[circle] ?? 0) > 0
                  : (dailySlots[circle] ?? 0) > 0;
              const alreadyKnown = knownIds.includes(item.id);
              const inSpellbook = spellbookIds.includes(item.id);

              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-[#f0e2c0]">{item.namePt}</span>
                      <span className="rounded bg-[#2a1d12] px-1.5 py-0 text-[10px] text-[#d4a054]">
                        {circle}º
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0 text-[9px] ${SUPPORT_BADGE_STYLE[item.support]}`}
                      >
                        {SUPPORT_LEVEL_PT[item.support]?.label ?? item.support}
                      </span>
                      {!unlocked && (
                        <span className="text-[10px] text-amber-300/80">
                          (nível insuficiente)
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9b866e]">
                      {item.summaryPt}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Consultar magia ${item.namePt} no compêndio`}
                      onClick={() => openEntry(item.id, { kind: "spell", character })}
                      className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054]"
                    >
                      ⓘ
                    </button>

                    {editable && cls.casting === "spontaneous" && (
                      <button
                        type="button"
                        disabled={busy || !unlocked || alreadyKnown}
                        onClick={() =>
                          void runGrimoire(
                            { action: "learn", spellId: item.id },
                            `${item.namePt} aprendida`,
                          )
                        }
                        className="rounded-full bg-[#c45c26] px-2.5 py-0.5 text-[11px] text-white disabled:opacity-40"
                      >
                        {alreadyKnown ? "Conhecida" : "Aprender"}
                      </button>
                    )}

                    {editable && cls.id === "wizard" && (
                      <>
                        {!inSpellbook && circle > 0 ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runGrimoire(
                                { action: "learn", spellId: item.id },
                                `${item.namePt} inscrita no grimório`,
                              )
                            }
                            className="rounded-full border border-[#d4a054] px-2.5 py-0.5 text-[11px] text-[#f0c36a] disabled:opacity-40"
                          >
                            Inscrever
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || !unlocked}
                            onClick={() =>
                              void runGrimoire(
                                { action: "prepare", spellId: item.id, slotCircle: circle },
                                `${item.namePt} preparada (${circle}º)`,
                              )
                            }
                            className="rounded-full bg-[#c45c26] px-2.5 py-0.5 text-[11px] text-white disabled:opacity-40"
                          >
                            Preparar
                          </button>
                        )}
                      </>
                    )}

                    {editable && cls.casting === "prepared" && cls.id !== "wizard" && (
                      <button
                        type="button"
                        disabled={busy || !unlocked}
                        onClick={() =>
                          void runGrimoire(
                            { action: "prepare", spellId: item.id, slotCircle: circle },
                            `${item.namePt} preparada (${circle}º)`,
                          )
                        }
                        className="rounded-full bg-[#c45c26] px-2.5 py-0.5 text-[11px] text-white disabled:opacity-40"
                      >
                        Preparar
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Grimoire Learned / Prepared Spells (0º–9º) */}
      {knownIds.length > 0 && (
        <section className="grid gap-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
            Magias Conhecidas no Grimório ({knownIds.length})
          </h4>
          <ul className="grid gap-1.5">
            {knownIds.map((id) => {
              const snap = snapshots[id];
              const label = snap?.namePt ?? id;
              return (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-[#f0e2c0]">{label}</span>
                      {snap && (
                        <span className="text-[10px] text-[#d4a054]">
                          {snap.circle}º · {SCHOOL_PT[snap.school] ?? snap.school}
                        </span>
                      )}
                    </div>
                    {snap && <p className="mt-0.5 text-[11px] text-[#9b866e]">{snap.summaryPt}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Consultar magia ${label} no compêndio`}
                      onClick={() => openEntry(id, { kind: "spell", character })}
                      className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054]"
                    >
                      ⓘ
                    </button>
                    {editable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runGrimoire({ action: "forget", spellId: id }, `${label} removida`)
                        }
                        className="text-[11px] text-[#c45c26] hover:underline"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {Object.entries(preparedMap).some(([, arr]) => arr.length > 0) && (
        <section className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
              Preparadas no Grimório
            </h4>
            {editable && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runGrimoire({ action: "rest", clearPrepared: true }, "Espaços limpos para novo preparo")
                }
                className="text-[11px] text-[#b9a48a] hover:text-[#f3e6d0]"
              >
                Limpar preparo (Descanso)
              </button>
            )}
          </div>
          <ul className="grid gap-1.5">
            {Object.entries(preparedMap).flatMap(([circleKey, list]) => {
              const parts = circleKey.split(":");
              const circleNum = Number(parts[parts.length - 1]);
              const listPrefix = parts.length > 1 ? `${formatSpellListPt(parts[0]!)} · ` : "";
              return list.map((id, idx) => {
                const snap = snapshots[id];
                const label = snap?.namePt ?? id;
                return (
                  <li
                    key={`${circleKey}-${id}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#f0e2c0]">{label}</span>
                      <span className="ml-2 text-[10px] text-[#d4a054]">
                        {listPrefix}Espaço {circleNum}º
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Consultar magia ${label} no compêndio`}
                        onClick={() => openEntry(id, { kind: "spell", character })}
                        className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054]"
                      >
                        ⓘ
                      </button>
                      {editable && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runGrimoire(
                              { action: "unprepare", spellId: id, slotCircle: circleNum },
                              `${label} despreparada`,
                            )
                          }
                          className="text-[11px] text-[#c45c26] hover:underline"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </li>
                );
              });
            })}
          </ul>
        </section>
      )}

      {/* Active Arena Combat Spells (existing compatibility) */}
      {spells.length > 0 && (
        <ul className="grid gap-2">
          {spells.map((id) => {
            const spell = SPELLS.find((item) => item.id === id);
            const uses = remaining?.find((item) => item.id === id);
            const label = spell?.name ?? id;
            return (
              <li key={id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="text-sm text-[#f0e2c0]">{label}</p>
                    <button
                      type="button"
                      aria-label={`Consultar magia ${label} no compêndio`}
                      title="Ver regra completa, CD e alcance no Compêndio"
                      onClick={() => openEntry(id, { kind: "spell", character })}
                      className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                    >
                      ⓘ
                    </button>
                  </div>
                  {uses && (
                    <span className="text-xs text-[#d4a054]">
                      {uses.remaining} pronta{uses.remaining === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#b9a48a]">{spell?.description}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
