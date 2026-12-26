"use client";

import { useCompendium } from "@/components/compendium/CompendiumContext";
import type { SkillLine } from "@/lib/game/build-character";
import { ABILITY_LABEL, formatSigned } from "@/lib/game/labels";
import type { EffectiveSkillView } from "@/lib/rules/effective-sheet";

export function SkillsPanel({
  skills,
  effectiveSkills,
  viewMode = "base",
}: {
  skills: SkillLine[];
  effectiveSkills?: readonly EffectiveSkillView[];
  viewMode?: "base" | "current";
}) {
  const { openEntry } = useCompendium();
  const useLive = Boolean(viewMode === "current" && effectiveSkills && effectiveSkills.length > 0);
  const liveById = useLive ? new Map(effectiveSkills!.map((s) => [s.id, s])) : null;

  const visible = skills.filter((skill) => {
    const live = liveById?.get(skill.id);
    const total = live ? live.currentTotal : skill.total;
    return (
      skill.ranks > 0 ||
      skill.classSkill ||
      (live && live.delta !== 0) ||
      (!skill.id.startsWith("knowledge-") && total !== 0)
    );
  });

  return (
    <ul className="grid max-h-[28rem] min-w-0 gap-2 overflow-auto pr-1">
      {visible.map((skill) => {
        const live = liveById?.get(skill.id);
        const total = live ? live.currentTotal : skill.total;
        const delta = live ? live.delta : 0;
        return (
          <li
            key={skill.id}
            className="min-w-0 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-sm text-[#f0e2c0]">
                {skill.name}
                {skill.classSkill && (
                  <span className="ml-2 rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">
                    classe
                  </span>
                )}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                {delta !== 0 && live && (
                  <span className="text-[10px] text-[#8f7b65]">
                    base {formatSigned(live.baseTotal)}
                  </span>
                )}
                <p className="text-sm font-semibold text-[#d4a054]">{formatSigned(total)}</p>
                {delta !== 0 && (
                  <span
                    className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold ${
                      delta > 0
                        ? "border-emerald-500/45 bg-emerald-950/65 text-emerald-300"
                        : "border-rose-500/45 bg-rose-950/65 text-rose-300"
                    }`}
                  >
                    {formatSigned(delta)}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`Consultar perícia ${skill.name} no compêndio`}
                  title="Ver regra e sinergias no Compêndio"
                  onClick={() => openEntry(skill.id, { kind: "skill" })}
                  className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#d4a054]"
                >
                  ⓘ
                </button>
              </div>
            </div>
            <p className="mt-1 text-[11px] text-[#b9a48a]">
              {ABILITY_LABEL[skill.ability]} ·{" "}
              {(live ? live.contributions : skill.parts)
                .filter((part) => part.value !== 0)
                .map((part) => `${part.label} ${formatSigned(part.value)}`)
                .join(" · ") || "sem modificador"}
            </p>
            {live && live.contextual.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {live.contextual.map((ctx, idx) => (
                  <span
                    key={idx}
                    title={ctx.reasonPt}
                    className="rounded-full border border-sky-500/35 bg-sky-950/40 px-2 py-0 text-[10px] text-sky-200"
                  >
                    {ctx.label} ({formatSigned(ctx.value)})
                  </span>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
