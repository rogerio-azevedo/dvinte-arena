"use client";

import { RoomRequestError } from "@/lib/client/lobby";
import { isValidCampaignHero, PILOT_CLASS_OPTIONS } from "@/lib/campaign/party";
import { summarizeBuild } from "@/lib/game/build-character";
import type { CharacterBuild } from "@/lib/rules/types";
import type {
  myCampaigns,
  readCampaign,
  presence,
  CampaignRequest,
} from "@/lib/server/campaign/store";
import s from "./coop.module.css";

export type Entry = Awaited<ReturnType<typeof myCampaigns>>[number];
export type TableState = Awaited<ReturnType<typeof readCampaign>>;
export type Presence = Awaited<ReturnType<typeof presence>>;
export type Command = CampaignRequest["command"];
export type Play = (cmd: Command) => Promise<void>;
export const root = "/lobby/campanhas";

export function Classes({
  value,
  onChange,
  disabled,
}: {
  value?: string;
  onChange?: (classId: string) => void;
  disabled?: boolean;
} = {}) {
  return (
    <label>
      Classe do meu herói
      <select
        name="classId"
        disabled={disabled}
        {...(value !== undefined && onChange
          ? { value, onChange: (e) => onChange(e.target.value) }
          : {})}
      >
        {PILOT_CLASS_OPTIONS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Alias({
  value,
  onChange,
  disabled,
}: {
  value?: string;
  onChange?: (alias: string) => void;
  disabled?: boolean;
} = {}) {
  return (
    <label>
      Meu apelido
      <input
        required
        name="alias"
        minLength={2}
        maxLength={30}
        disabled={disabled}
        placeholder="Como o grupo me conhece"
        {...(value !== undefined && onChange
          ? { value, onChange: (e) => onChange(e.target.value) }
          : {})}
      />
    </label>
  );
}

function safeSummarize(hero: CharacterBuild) {
  try {
    return summarizeBuild(hero);
  } catch {
    return null;
  }
}

export function CoopHeroPicker({
  characters,
  mode,
  characterId,
  classId,
  disabled = false,
  onModeChange,
  onCharacterChange,
  onClassChange,
  onOpenWizard,
}: {
  characters: CharacterBuild[];
  mode: "character" | "class";
  characterId: string;
  classId: string;
  disabled?: boolean;
  onModeChange: (mode: "character" | "class") => void;
  onCharacterChange: (character: CharacterBuild) => void;
  onClassChange: (classId: string) => void;
  onOpenWizard: () => void;
}) {
  const validCharacters = characters.filter(isValidCampaignHero);

  return (
    <div className={s.heroPicker}>
      <div className={s.heroPickerHeader}>
        <strong>Seu herói</strong>
        <button
          type="button"
          className={s.wizardBtn}
          disabled={disabled}
          onClick={onOpenWizard}
        >
          + Criar herói no wizard
        </button>
      </div>

      <div className={s.heroTabs} role="group" aria-label="Origem do herói">
        <button
          type="button"
          className={s.tabBtn}
          aria-pressed={mode === "character"}
          disabled={disabled}
          onClick={() => onModeChange("character")}
        >
          Meus personagens ({validCharacters.length})
        </button>
        <button
          type="button"
          className={s.tabBtn}
          aria-pressed={mode === "class"}
          disabled={disabled}
          onClick={() => onModeChange("class")}
        >
          Gerar por classe
        </button>
      </div>

      {mode === "character" ? (
        validCharacters.length > 0 ? (
          <>
            <div className={s.heroList} role="radiogroup" aria-label="Meus personagens">
              {validCharacters.map((hero) => {
                const summary = safeSummarize(hero);
                if (!summary) return null;
                const selected = characterId === hero.id;
                return (
                  <label
                    key={hero.id}
                    className={`${s.heroOption} ${selected ? s.heroOptionSelected : ""}`}
                  >
                    <input
                      type="radio"
                      name="characterId"
                      value={hero.id}
                      checked={selected}
                      disabled={disabled}
                      onChange={() => onCharacterChange(hero)}
                    />
                    <span>
                      <strong>
                        {hero.name} · Nv {hero.level}
                      </strong>
                      <span className={s.heroOptionMeta}>
                        {summary.race.name} · {summary.cls.name} · PV {summary.hp} · CA {summary.ac}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className={s.heroHint}>
              A ficha escolhida entra como cópia isolada no nível real; sua ficha original em Meus
              personagens não é alterada.
            </p>
          </>
        ) : (
          <p className={s.heroHint}>
            Você ainda não tem personagens salvos. Clique em “+ Criar herói no wizard” para montar
            sua ficha agora ou use “Gerar por classe”.
          </p>
        )
      ) : (
        <>
          <Classes value={classId} onChange={onClassChange} disabled={disabled} />
          <p className={s.heroHint}>
            Um herói pronto será gerado automaticamente na classe escolhida.
          </p>
        </>
      )}
    </div>
  );
}

export async function api<T>(path: string, body?: object): Promise<T> {
  const send = () =>
    fetch("/api/coop" + path, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  const response = await send().catch((error) => {
    if (body && "key" in body) return send();
    throw error;
  });
  const data = await response.json();
  if (!response.ok) throw new RoomRequestError(data.error, response.status);
  return data;
}
