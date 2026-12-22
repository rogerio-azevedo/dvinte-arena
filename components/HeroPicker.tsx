"use client";
import { useState } from "react";
import { CLASSES } from "@/lib/data/srd";
import {
  HERO_TOKENS,
  defaultTokenForClass,
  suggestedTokenForWeapon,
} from "@/lib/minis/kaykit";
const roles: Record<string, string> = {
  knight: "fighter",
  ranger: "ranger",
  mage: "wizard",
  "rogue-unhooded": "rogue",
  "rogue-hooded": "rogue",
  barbarian: "barbarian",
  "mago-de-safira": "wizard",
  "dvinte-guerreiro": "fighter",
  "dvinte-mago": "wizard",
  "dvinte-arqueiro": "ranger",
  "dvinte-clerigo": "cleric",
  "dvinte-ladino": "rogue",
};
export const visualRole = (id: string) => roles[id] ?? id.split("-")[1];
export function HeroPicker({
  value,
  onChange,
  options = HERO_TOKENS,
  role,
  weapon,
}: {
  value: string;
  onChange: (id: string) => void;
  options?: typeof HERO_TOKENS;
  role?: string;
  weapon?: string;
}) {
  const [cls, setCls] = useState(""),
    [gender, setGender] = useState("");
  const rows = options.filter(
    (t) =>
      (!cls || visualRole(t.id) === cls) &&
      (!gender || (t.id.startsWith("solar-") && t.id.endsWith("-" + gender))),
  );
  const field =
    "min-w-0 rounded-lg border border-[#705439] bg-[#211812] p-2 text-sm text-[#f3e6d0]";
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="Classe visual"
          className={field}
          value={cls}
          onChange={(e) => setCls(e.target.value)}
        >
          <option value="">Todas as classes</option>
          {CLASSES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Apresentação"
          className={field}
          value={gender}
          onChange={(e) => setGender(e.target.value)}
        >
          <option value="">Todas as apresentações</option>
          <option value="f">Feminino</option>
          <option value="m">Masculino</option>
        </select>
      </div>
      <div className="my-2 flex justify-between text-xs text-[#dfbb86]">
        <span aria-live="polite">
          {rows.length} de {options.length} miniaturas
        </span>
        <button
          type="button"
          onClick={() => {
            setGender("");
            setCls("");
          }}
        >
          Limpar filtros
        </button>
      </div>
      <div className="grid max-h-48 gap-2 overflow-y-auto overscroll-contain p-1 sm:grid-cols-2 lg:max-h-96 lg:grid-cols-1">
        {rows.map((t) => {
          const selected = value === t.id,
            id = visualRole(t.id);
          const tag = t.id.startsWith("solar-")
            ? "Solar"
            : t.id.startsWith("dvinte-")
              ? "DVinte"
              : t.id === "mago-de-safira"
                ? "Especial"
                : "KayKit";
          return (
            <button
              type="button"
              key={t.id}
              aria-pressed={selected}
              onClick={() => onChange(t.id)}
              className={`rounded-xl border p-3 text-left text-sm text-[#ffebce] focus-visible:outline-2 focus-visible:outline-white ${selected ? "border-[#ffc36e] bg-[#51301c]" : "border-[#493524] bg-[#211812] hover:border-[#cd9358]"}`}
            >
              <strong>
                {selected ? "✓ " : ""}
                {t.label}
              </strong>
              <span className="block text-xs text-[#d9b894]">
                {CLASSES.find((c) => c.id === id)?.name} · {tag}
                {role && t.id === defaultTokenForClass(role)
                  ? " · padrão"
                  : role &&
                      weapon &&
                      t.id === suggestedTokenForWeapon(weapon, role)
                    ? " · sugerido"
                    : ""}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
