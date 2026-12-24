import { useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { FEATS, WEAPONS, getCatalogItem, getSkillLabel } from "@/lib/data/srd";
import { focusedWeaponId } from "@/lib/game/build-character";
import {
  featBlockReason,
  featSlotsFor,
  focusWeaponsFor,
  isStackableFeat,
  matchesFeatQuery,
  metamagicFeatsIn,
  replaceFeats,
  selectableFeats,
  spellSchoolsInGame,
  type FeatSelection,
} from "@/lib/game/feats";
import { FeatChoices } from "./FeatChoices";
import type { CharacterBuild } from "@/lib/rules/types";

function groupFeats(ids: string[]): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()].map(([id, count]) => ({ id, count }));
}

export function FeatsPanel({
  build,
  editable,
  busy,
  onSave,
}: {
  build: CharacterBuild;
  editable: boolean;
  busy: boolean;
  onSave: (selection: FeatSelection) => Promise<boolean>;
}) {
  const { openEntry } = useCompendium();
  const [editing, setEditing] = useState(false);
  const slots = featSlotsFor(build.raceId, build.classId, build.level);
  const open = slots - build.feats.length;
  const focusName = WEAPONS.find((weapon) => weapon.id === focusedWeaponId(build))?.name;
  const schoolName = spellSchoolsInGame().find((school) => school.id === build.spellFocusSchool)?.name;
  const skillName = build.skillFocusId ? getSkillLabel(build.skillFocusId) : undefined;
  const divineMetamagicName = FEATS.find((feat) => feat.id === build.divineMetamagicFeatId)?.name;

  if (editing && editable) {
    return (
      <FeatsEditor
        build={build}
        slots={slots}
        busy={busy}
        onCancel={() => setEditing(false)}
        onSave={async (selection) => {
          if (await onSave(selection)) setEditing(false);
        }}
      />
    );
  }

  return (
    <div className="grid gap-2">
      {editable && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[#d4a054]">
            {open > 0 ? `${open} talento${open > 1 ? "s" : ""} para escolher` : ""}
          </p>
          <button
            type="button"
            className="rounded-full border border-[#3a2a1c] px-3 py-1 text-xs text-[#d4a054]"
            onClick={() => setEditing(true)}
          >
            Editar talentos
          </button>
        </div>
      )}
      {build.feats.length === 0 && <p className="text-sm text-[#b9a48a]">Nenhum talento.</p>}
      <ul className="grid gap-2">
        {groupFeats(build.feats).map(({ id, count }) => {
          const feat = FEATS.find((item) => item.id === id);
          return (
            <li key={id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-[#f0e2c0]">
                  {feat?.name ?? id}
                  {count > 1 ? ` ×${count}` : ""}
                  {id === "weapon-focus" && focusName ? ` (${focusName})` : ""}
                  {id === "spell-focus" && schoolName ? ` (${schoolName})` : ""}
                  {id === "skill-focus" && skillName ? ` (${skillName})` : ""}
                  {id === "divine-metamagic" && divineMetamagicName
                    ? ` (${divineMetamagicName})`
                    : ""}
                </p>
                <div className="flex items-center gap-1.5">
                  {feat && feat.effect === "none" && <InactiveTag />}
                  {feat && feat.effect === "sheet" && <SheetTag />}
                  <button
                    type="button"
                    aria-label={`Consultar talento ${feat?.name ?? id} no compêndio`}
                    title="Ver regra completa no Compêndio"
                    onClick={() => openEntry(id, { kind: "feat" })}
                    className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                  >
                    ⓘ
                  </button>
                </div>
              </div>
              <p className="mt-1 text-xs text-[#b9a48a]">{feat?.summary}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FeatsEditor({
  build,
  slots,
  busy,
  onCancel,
  onSave,
}: {
  build: CharacterBuild;
  slots: number;
  busy: boolean;
  onCancel: () => void;
  onSave: (selection: FeatSelection) => void;
}) {
  const weapons = focusWeaponsFor(build.classId);
  const [feats, setFeats] = useState(build.feats);
  const [query, setQuery] = useState("");
  const [weaponFocusId, setWeaponFocusId] = useState(() => {
    const current = focusedWeaponId(build) ?? getCatalogItem(build.weaponId)?.baseId ?? build.weaponId;
    return weapons.some((weapon) => weapon.id === current) ? current : "";
  });
  const [spellFocusSchool, setSpellFocusSchool] = useState(build.spellFocusSchool ?? "");
  const [skillFocusId, setSkillFocusId] = useState(build.skillFocusId ?? "");
  const [divineMetamagicFeatId, setDivineMetamagicFeatId] = useState(
    build.divineMetamagicFeatId ?? "",
  );
  const effectiveDivineMetamagicId = metamagicFeatsIn(feats).some(
    (feat) => feat.id === divineMetamagicFeatId,
  )
    ? divineMetamagicFeatId
    : "";
  const focused = feats.includes("weapon-focus");
  const selection: FeatSelection = {
    feats,
    ...(focused ? { weaponFocusId } : {}),
    ...(feats.includes("spell-focus") ? { spellFocusSchool } : {}),
    ...(feats.includes("skill-focus") ? { skillFocusId } : {}),
    ...(feats.includes("divine-metamagic")
      ? { divineMetamagicFeatId: effectiveDivineMetamagicId }
      : {}),
  };
  const check = replaceFeats(build, selection);

  function toggle(id: string) {
    setFeats((current) => {
      const count = current.filter((item) => item === id).length;
      if (isStackableFeat(id) && count > 0 && current.length < slots) return [...current, id];
      if (count > 0) {
        const index = current.lastIndexOf(id);
        return current.filter((_, itemIndex) => itemIndex !== index);
      }
      return current.length < slots ? [...current, id] : current;
    });
  }

  function removeOne(id: string) {
    setFeats((current) => {
      const index = current.lastIndexOf(id);
      if (index < 0) return current;
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
  }

  const visible = selectableFeats({ feats: build.feats }).filter((feat) =>
    matchesFeatQuery(feat, query),
  );

  return (
    <div className="grid gap-2">
      <p className="text-xs text-[#b9a48a]">
        {feats.length} de {slots} escolhidos. Para trocar, desmarque um talento e marque outro.
      </p>
      <input
        className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
        placeholder="Buscar talento"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {visible.map((feat) => {
        const selected = feats.includes(feat.id);
        const blocked = !selected ? featBlockReason(build, feat.id, feats) : null;
        const count = feats.filter((item) => item === feat.id).length;
        const stackable = isStackableFeat(feat.id);
        return (
          <div key={feat.id} className="flex items-stretch gap-2">
            <button
              type="button"
              aria-pressed={selected}
              disabled={busy || Boolean(blocked) || (!selected && feats.length >= slots)}
              className={`w-full rounded-xl border px-3 py-3 text-left ${
                selected ? "border-[#c45c26] bg-[#2a1c14]" : "border-[#3a2a1c] bg-[#140f0c]"
              } disabled:opacity-40`}
              onClick={() => toggle(feat.id)}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm text-[#f0e2c0]">
                  {feat.name}
                  {count > 1 ? ` ×${count}` : ""}
                </span>
                {feat.effect === "none" && <InactiveTag />}
                {feat.effect === "sheet" && <SheetTag />}
              </span>
              <span className="mt-1 block text-xs text-[#b9a48a]">{blocked ?? feat.summary}</span>
            </button>
            {stackable && count > 0 && (
              <button
                type="button"
                aria-label={`Remover uma cópia de ${feat.name}`}
                disabled={busy}
                className="shrink-0 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 text-xs text-[#d4a054] hover:border-[#c45c26] disabled:opacity-40"
                onClick={() => removeOne(feat.id)}
              >
                −1
              </button>
            )}
          </div>
        );
      })}
      <FeatChoices
        classId={build.classId}
        feats={feats}
        weaponFocusId={weaponFocusId}
        spellFocusSchool={spellFocusSchool}
        skillFocusId={skillFocusId}
        divineMetamagicFeatId={effectiveDivineMetamagicId}
        disabled={busy}
        onChange={(next) => {
          if (next.weaponFocusId !== undefined) setWeaponFocusId(next.weaponFocusId);
          if (next.spellFocusSchool !== undefined) setSpellFocusSchool(next.spellFocusSchool);
          if (next.skillFocusId !== undefined) setSkillFocusId(next.skillFocusId);
          if (next.divineMetamagicFeatId !== undefined) {
            setDivineMetamagicFeatId(next.divineMetamagicFeatId);
          }
        }}
      />
      {!check.ok && <p className="text-xs text-[#b9a48a]">{check.error}</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm disabled:opacity-40"
          disabled={busy}
          onClick={onCancel}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white disabled:opacity-40"
          disabled={busy || !check.ok}
          onClick={() => onSave(selection)}
        >
          Salvar talentos
        </button>
      </div>
    </div>
  );
}

function InactiveTag() {
  return (
    <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
      ainda sem efeito na arena
    </span>
  );
}

function SheetTag() {
  return (
    <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#d4a054]">
      vale só na ficha
    </span>
  );
}
