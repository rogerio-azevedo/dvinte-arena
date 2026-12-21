import type { SkillLine } from "@/lib/game/build-character";
import { ABILITY_LABEL, formatSigned } from "@/lib/game/labels";

export function SkillsPanel({ skills }: { skills: SkillLine[] }) {
  const visible = skills.filter((skill) => skill.ranks > 0 || skill.classSkill || skill.total !== 0);
  return (
    <ul className="grid max-h-[28rem] gap-2 overflow-auto pr-1">
      {visible.map((skill) => (
        <li key={skill.id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-[#f0e2c0]">
              {skill.name}
              {skill.classSkill && (
                <span className="ml-2 rounded-full bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#d4a054]">classe</span>
              )}
            </p>
            <p className="text-sm text-[#d4a054]">{formatSigned(skill.total)}</p>
          </div>
          <p className="mt-1 text-[11px] text-[#b9a48a]">
            {ABILITY_LABEL[skill.ability]} ·{" "}
            {skill.parts
              .filter((part) => part.value !== 0)
              .map((part) => `${part.label} ${formatSigned(part.value)}`)
              .join(" · ") || "sem modificador"}
          </p>
        </li>
      ))}
    </ul>
  );
}
