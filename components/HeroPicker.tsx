"use client";
import { isPersonal } from "@/lib/minis/personal";
import { PersonalTokens, type TokenSheet } from "./PersonalTokens";
import { useState } from "react";
import { elandor } from "@/lib/minis/elandor";
import { SOLAR_ROLES } from "@/lib/minis/solar-roles";
import { CLASSES } from "@/lib/data/srd";
import {
  HERO_TOKENS,
  defaultTokenForClass,
  suggestedTokenForWeapon,
} from "@/lib/minis/kaykit";
import { visualRole, visualKit } from "@/lib/minis/token-gear";
import { getCatalogItem } from "@/lib/data/srd";
export { visualRole };
export function HeroPicker({
  value,
  onChange,
  options = HERO_TOKENS,
  role,
  weapon,
  sheet,
}: {
  value: string;
  onChange: (id: string) => void;
  options?: typeof HERO_TOKENS;
  role?: string;
  weapon?: string;
  sheet?: TokenSheet;
}) {
  const [personal, setPersonal] = useState(isPersonal(value));
  const [cls, setCls] = useState(""),
    [gender, setGender] = useState("");
  const rows = options.filter(
    (t) =>
      (!cls || visualRole(t.id) === cls) &&
      (!gender ||
        (gender === "m" && elandor(t.id)) ||
        (t.id.startsWith("solar-") && t.id.endsWith("-" + gender))),
  );
  const field =
    "min-w-0 rounded-lg border border-[#705439] bg-[#211812] p-2 text-sm text-[#f3e6d0]";
  return (
    <div className="min-w-0">
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-[#513721] bg-[#110d0a] p-1">
        {["Catálogo DVinte", "Meus tokens"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-current={personal === Boolean(i) ? "page" : undefined}
            className={
              "rounded-lg px-2 py-2 text-sm " +
              (personal === Boolean(i)
                ? "bg-[#54321c] text-[#ffdfa5]"
                : "text-[#d7bc99]")
            }
            onClick={() => setPersonal(Boolean(i))}
          >
            {label}
          </button>
        ))}
      </div>
      {personal ? (
        <PersonalTokens
          sheet={sheet}
          value={value}
          onChange={onChange}
          resetId={defaultTokenForClass(role ?? "fighter")}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <select
              id="hero-picker-class"
              name="heroPickerClass"
              aria-label="Classe visual"
              className={field}
              value={cls}
              onChange={(e) => setCls(e.target.value)}
            >
              <option value="">Classe visual</option>
              {SOLAR_ROLES.map((c) => (
                <option key={c.id} value={c.id}>
                  {CLASSES.find((role) => role.id === c.id)?.name ?? c.m}
                </option>
              ))}
            </select>
            <select
              id="hero-picker-gender"
              name="heroPickerGender"
              aria-label="Apresentação"
              className={field}
              value={gender}
              onChange={(e) => setGender(e.target.value)}
            >
              <option value="">Apresentação</option>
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
              const tag = elandor(t.id)
                ? "Elandor"
                : t.id.startsWith("solar-")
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
                  className={`flex items-center gap-3 rounded-xl border p-2 text-left text-sm text-[#ffebce] focus-visible:outline-2 focus-visible:outline-white ${selected ? "border-[#ffc36e] bg-[#51301c]" : "border-[#493524] bg-[#211812] hover:border-[#cd9358]"}`}
                >
                  {tag === "Solar" && (
                    <span
                      aria-hidden="true"
                      className="h-12 w-12 shrink-0 rounded-lg bg-cover"
                      style={{
                        backgroundImage: `url(/minis/solar/portraits/${t.id.slice(6)}.webp)`,
                      }}
                    />
                  )}
                  <span>
                    <strong>
                      {selected ? "✓ " : ""}
                      {t.label}
                    </strong>
                    <span className="block text-xs text-[#d9b894]">
                      {id === "ranger"
                        ? "Arco"
                        : (getCatalogItem(visualKit(t.id)?.weaponId)?.name ??
                          CLASSES.find((c) => c.id === id)?.name)}{" "}
                      · {tag}
                      {role && t.id === defaultTokenForClass(role)
                        ? " · padrão"
                        : role &&
                            weapon &&
                            t.id === suggestedTokenForWeapon(weapon, role)
                          ? " · sugerido"
                          : ""}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
