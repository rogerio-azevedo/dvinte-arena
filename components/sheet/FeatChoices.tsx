import { SKILLS } from "@/lib/data/srd";
import {
  focusWeaponsFor,
  metamagicFeatsIn,
  spellSchoolsInGame,
  type FeatSelection,
} from "@/lib/game/feats";

export function FeatChoices({
  classId,
  feats,
  weaponFocusId,
  spellFocusSchool,
  skillFocusId,
  divineMetamagicFeatId = "",
  disabled,
  onChange,
}: {
  classId: string;
  feats: string[];
  weaponFocusId: string;
  spellFocusSchool: string;
  skillFocusId: string;
  divineMetamagicFeatId?: string;
  disabled?: boolean;
  onChange: (
    next: Pick<
      FeatSelection,
      "weaponFocusId" | "spellFocusSchool" | "skillFocusId" | "divineMetamagicFeatId"
    >,
  ) => void;
}) {
  const weapons = focusWeaponsFor(classId);
  const metamagicOptions = metamagicFeatsIn(feats);
  return (
    <div className="grid gap-2">
      {feats.includes("weapon-focus") && (
        <label className="grid gap-1 text-sm text-[#d4a054]">
          Arma do Foco em Arma
          <select
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            value={weaponFocusId}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                weaponFocusId: event.target.value,
                spellFocusSchool,
                skillFocusId,
                divineMetamagicFeatId,
              })
            }
          >
            <option value="" disabled>
              Escolha a arma
            </option>
            {weapons.map((weapon) => (
              <option key={weapon.id} value={weapon.id}>
                {weapon.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {feats.includes("spell-focus") && (
        <label className="grid gap-1 text-sm text-[#d4a054]">
          Escola do Foco em Magia
          <select
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            value={spellFocusSchool}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                weaponFocusId,
                spellFocusSchool: event.target.value,
                skillFocusId,
                divineMetamagicFeatId,
              })
            }
          >
            <option value="" disabled>
              Escolha a escola
            </option>
            {spellSchoolsInGame().map((school) => (
              <option key={school.id} value={school.id}>
                {school.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {feats.includes("skill-focus") && (
        <label className="grid gap-1 text-sm text-[#d4a054]">
          Perícia do Foco em Perícia
          <select
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            value={skillFocusId}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                weaponFocusId,
                spellFocusSchool,
                skillFocusId: event.target.value,
                divineMetamagicFeatId,
              })
            }
          >
            <option value="" disabled>
              Escolha a perícia
            </option>
            {SKILLS.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {feats.includes("divine-metamagic") && (
        <label className="grid gap-1 text-sm text-[#d4a054]">
          Talento metamágico da Metamagia Divina
          <select
            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            value={divineMetamagicFeatId}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                weaponFocusId,
                spellFocusSchool,
                skillFocusId,
                divineMetamagicFeatId: event.target.value,
              })
            }
          >
            <option value="" disabled>
              {metamagicOptions.length > 0
                ? "Escolha o talento metamágico"
                : "Escolha um talento metamágico primeiro"}
            </option>
            {metamagicOptions.map((feat) => (
              <option key={feat.id} value={feat.id}>
                {feat.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
