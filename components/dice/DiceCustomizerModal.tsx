"use client";

import { useEffect, useMemo, useState } from "react";
import { SUPPORTED_DICE, type DieSides } from "@/lib/dice3d/polyhedra";
import {
  DEFAULT_DIE_APPEARANCE,
  DICE_PRESETS,
  DIE_FINISHES,
  DIE_FINISH_META,
  DIE_PATTERNS,
  DIE_PATTERN_META,
  appearancesEqual,
  countCustomOverrides,
  derivePatternColor,
  hasLowContrast,
  isValidHexColor,
  resolveDieAppearance,
  suggestedLabelColor,
  type DiceCustomization,
  type DieAppearance,
  type DieFinish,
  type DiePattern,
} from "@/lib/dice3d/styles";
import { useMyDiceStyle } from "@/lib/client/dice-style";
import { DiePreview3D } from "./DiePreview3D";

type ScopeTarget = "all" | DieSides;

function cloneCustomization(value: DiceCustomization | null): DiceCustomization {
  if (!value) {
    return { all: { ...DEFAULT_DIE_APPEARANCE } };
  }
  const bySides: Partial<Record<DieSides, DieAppearance>> = {};
  if (value.bySides) {
    for (const sides of SUPPORTED_DICE) {
      const entry = value.bySides[sides];
      if (entry) bySides[sides] = { ...entry };
    }
  }
  return Object.keys(bySides).length > 0
    ? { all: { ...value.all }, bySides }
    : { all: { ...value.all } };
}

function ColorField({
  id,
  label,
  value,
  onChange,
  actionLabel,
  onAction,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const [editingText, setEditingText] = useState<string | null>(null);
  const displayedText = editingText ?? value;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-[18px] items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="whitespace-nowrap text-xs font-medium text-[#d9c7ae]"
        >
          {label}
        </label>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="shrink-0 whitespace-nowrap text-[11px] text-[#d4a054] underline-offset-2 hover:underline"
          >
            {actionLabel}
          </button>
        )}
      </div>
      <div className="flex items-center gap-2 rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5">
        <input
          id={id}
          name={id}
          type="color"
          value={value}
          onChange={(e) => {
            setEditingText(null);
            onChange(e.target.value.toLowerCase());
          }}
          className="h-7 w-9 shrink-0 cursor-pointer rounded border border-[#4a3726] bg-transparent p-0"
          aria-label={label}
        />
        <input
          id={`${id}-hex`}
          name={`${id}-hex`}
          type="text"
          value={displayedText}
          onChange={(e) => {
            const next = e.target.value;
            setEditingText(next);
            const normalized = next.startsWith("#") ? next : `#${next}`;
            if (isValidHexColor(normalized)) {
              onChange(normalized.toLowerCase());
            }
          }}
          onBlur={() => setEditingText(null)}
          spellCheck={false}
          maxLength={7}
          aria-label={`Código hex para ${label}`}
          className="w-full bg-transparent font-mono text-xs text-[#f3e6d0] focus:outline-none"
        />
      </div>
    </div>
  );
}

export function DiceCustomizerModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <DiceCustomizerDialog onClose={onClose} />;
}

function DiceCustomizerDialog({ onClose }: { onClose: () => void }) {
  const { style: savedStyle, authenticated, save } = useMyDiceStyle();

  const [dirty, setDirty] = useState(false);
  const [draftState, setDraftState] = useState<DiceCustomization>(() =>
    cloneCustomization(savedStyle),
  );
  const [usingTableDefaultState, setUsingTableDefaultState] = useState(!savedStyle);
  const [target, setTarget] = useState<ScopeTarget>(() =>
    savedStyle && countCustomOverrides(savedStyle) >= SUPPORTED_DICE.length
      ? 20
      : "all",
  );
  const [previewSides, setPreviewSides] = useState<DieSides>(20);
  const [rollNonce, setRollNonce] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const draft = useMemo(
    () => (dirty ? draftState : cloneCustomization(savedStyle)),
    [dirty, draftState, savedStyle],
  );
  const usingTableDefault = dirty ? usingTableDefaultState : !savedStyle;

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const activeAppearance: DieAppearance = useMemo(() => {
    if (target === "all") return draft.all;
    return draft.bySides?.[target] ?? draft.all;
  }, [draft, target]);

  const targetHasOverride =
    target !== "all" &&
    Boolean(
      draft.bySides?.[target] &&
        !appearancesEqual(draft.bySides[target]!, draft.all),
    );

  const overrideCount = useMemo(() => countCustomOverrides(draft), [draft]);

  const lowContrast = useMemo(
    () => hasLowContrast(activeAppearance.diceColor, activeAppearance.labelColor),
    [activeAppearance.diceColor, activeAppearance.labelColor],
  );

  function selectTarget(next: ScopeTarget) {
    setTarget(next);
    if (next !== "all") {
      setPreviewSides(next);
    }
  }

  function mutateDraft(updater: (current: DiceCustomization) => DiceCustomization) {
    const base = dirty ? draftState : cloneCustomization(savedStyle);
    setDirty(true);
    setDraftState(updater(base));
  }

  function updateActiveAppearance(patch: Partial<DieAppearance>) {
    setUsingTableDefaultState(false);
    setFeedback(null);
    setError(null);
    mutateDraft((current) => {
      if (target === "all") {
        const nextAll = { ...current.all, ...patch };
        return {
          ...current,
          all: nextAll,
        };
      }
      const base = current.bySides?.[target] ?? current.all;
      const nextDie = { ...base, ...patch };
      const nextBySides: Partial<Record<DieSides, DieAppearance>> = {
        ...(current.bySides ?? {}),
      };
      if (appearancesEqual(nextDie, current.all)) {
        delete nextBySides[target];
      } else {
        nextBySides[target] = nextDie;
      }
      return Object.keys(nextBySides).length > 0
        ? { all: current.all, bySides: nextBySides }
        : { all: current.all };
    });
  }

  function clearCurrentDieOverride() {
    if (target === "all") return;
    setFeedback(null);
    mutateDraft((current) => {
      if (!current.bySides?.[target]) return current;
      const nextBySides = { ...current.bySides };
      delete nextBySides[target];
      return Object.keys(nextBySides).length > 0
        ? { all: current.all, bySides: nextBySides }
        : { all: current.all };
    });
  }

  function applyPreset(presetCustomization: DiceCustomization) {
    setUsingTableDefaultState(false);
    setFeedback(null);
    setError(null);
    const cloned = cloneCustomization(presetCustomization);
    if (target === "all" || cloned.bySides) {
      setDirty(true);
      setDraftState(cloned);
      if (cloned.bySides) {
        setTarget(20);
        setPreviewSides(20);
      }
    } else {
      // Applying a single-style preset while focused on a specific die applies it just to that die
      updateActiveAppearance(cloned.all);
    }
    setRollNonce((n) => n + 1);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = usingTableDefault ? null : draft;
      const res = await save(payload);
      if (!res.ok) {
        setError(res.error ?? "Não foi possível salvar seus dados.");
        return;
      }
      setFeedback(
        usingTableDefault
          ? "Padrão automático da mesa restaurado!"
          : res.savedToAccount
            ? "Kit de dados salvo na sua conta!"
            : "Kit salvo neste navegador.",
      );
      window.setTimeout(() => {
        onClose();
      }, 450);
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreDefault() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await save(null);
      if (!res.ok) {
        setError(res.error ?? "Não foi possível restaurar o padrão.");
        return;
      }
      setDirty(true);
      setDraftState({ all: { ...DEFAULT_DIE_APPEARANCE } });
      setUsingTableDefaultState(true);
      setTarget("all");
      setFeedback("Padrão automático da mesa restaurado!");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dice-customizer-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#5a412a] bg-[#18110d] text-[#f3e6d0] shadow-2xl">
        {/* Header */}
        <header className="flex items-start justify-between gap-4 border-b border-[#3a2a1c] bg-[#140e0a] px-5 py-4">
          <div>
            <h2
              id="dice-customizer-title"
              className="text-lg font-semibold tracking-wide text-[#f0c36a]"
            >
              Meus Dados 3D
            </h2>
            <p className="mt-0.5 text-xs text-[#b9a48a]">
              Personalize cores, estampa e acabamento para todo o conjunto ou
              individualmente por dado. Na mesa online, todos veem seus dados.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar personalizador de dados"
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-sm text-[#b9a48a] transition-colors hover:border-[#d4a054]/60 hover:text-[#f3e6d0]"
          >
            ✕
          </button>
        </header>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[310px_1fr]">
          {/* Left column: 3D preview & die selector */}
          <div className="flex flex-col gap-3">
            <DiePreview3D
              sides={previewSides}
              appearance={activeAppearance}
              rollNonce={rollNonce}
              className="h-56 w-full sm:h-64"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-[#b9a48a]">
                Editando:{" "}
                <strong className="text-[#f0c36a]">
                  {target === "all" ? "Conjunto inteiro" : `Somente d${target}`}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setRollNonce((n) => n + 1)}
                className="rounded-lg border border-[#d4a054]/45 bg-[#2a1e15] px-3 py-1.5 text-xs font-medium text-[#f0c36a] transition-colors hover:bg-[#3a2a1c]"
              >
                Girar d{previewSides}
              </button>
            </div>

            {/* Scope tabs: Todos + d4..d20 */}
            <div className="rounded-xl border border-[#322317] bg-[#120d0a] p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#b9a48a]">
                  Escopo do conjunto
                </span>
                {overrideCount > 0 && (
                  <span className="rounded-full bg-[#d4a054]/15 px-2 py-0.5 text-[10px] text-[#f0c36a]">
                    {overrideCount} customizado{overrideCount > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Escolher dado para personalizar">
                <button
                  type="button"
                  role="tab"
                  aria-selected={target === "all"}
                  onClick={() => selectTarget("all")}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    target === "all"
                      ? "border-[#d4a054] bg-[#362618] text-[#f0c36a]"
                      : "border-[#322317] bg-[#18110d] text-[#b9a48a] hover:text-[#f3e6d0]"
                  }`}
                >
                  Todos
                </button>
                {SUPPORTED_DICE.map((sides) => {
                  const dieApp = resolveDieAppearance(draft, sides) ?? draft.all;
                  const isCustom = Boolean(
                    draft.bySides?.[sides] &&
                      !appearancesEqual(draft.bySides[sides]!, draft.all),
                  );
                  const selected = target === sides;
                  return (
                    <button
                      key={sides}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => selectTarget(sides)}
                      className={`relative flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? "border-[#d4a054] bg-[#362618] text-[#f0c36a]"
                          : "border-[#322317] bg-[#18110d] text-[#b9a48a] hover:text-[#f3e6d0]"
                      }`}
                    >
                      <span
                        className="flex h-4 w-4 items-center justify-center rounded border border-white/20 text-[9px] font-bold"
                        style={{
                          backgroundColor: dieApp.diceColor,
                          color: dieApp.labelColor,
                        }}
                      >
                        {sides}
                      </span>
                      <span>d{sides}</span>
                      {isCustom && (
                        <span
                          aria-label={`d${sides} personalizado`}
                          className="h-1.5 w-1.5 rounded-full bg-[#f0c36a]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {target === "all" ? (
                <div className="mt-2.5 flex items-center gap-1.5 border-t border-[#261b12] pt-2">
                  <span className="text-[11px] text-[#8f7b65]">Prévia 3D:</span>
                  {SUPPORTED_DICE.map((sides) => (
                    <button
                      key={sides}
                      type="button"
                      onClick={() => setPreviewSides(sides)}
                      className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                        previewSides === sides
                          ? "bg-[#3a2a1c] text-[#f0c36a]"
                          : "text-[#8f7b65] hover:text-[#f3e6d0]"
                      }`}
                    >
                      d{sides}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#261b12] pt-2 text-[11px]">
                  <span className="text-[#b9a48a]">
                    {targetHasOverride
                      ? `d${target} tem visual próprio.`
                      : `d${target} está seguindo o conjunto.`}
                  </span>
                  {targetHasOverride && (
                    <button
                      type="button"
                      onClick={clearCurrentDieOverride}
                      className="text-[#d4a054] underline-offset-2 hover:underline"
                    >
                      Igual ao conjunto
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Presets, Colors, Patterns, Finish */}
          <div className="flex flex-col gap-4">
            {/* Presets */}
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
                  Conjuntos prontos
                </h3>
                {usingTableDefault && (
                  <span className="rounded-full border border-[#3a2a1c] bg-[#120d0a] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                    Usando padrão automático da mesa
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {DICE_PRESETS.map((preset) => {
                  const sample = preset.customization.bySides?.[20] ?? preset.customization.all;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.customization)}
                      className="flex items-center gap-2.5 rounded-xl border border-[#322317] bg-[#120d0a] px-2.5 py-2 text-left transition-colors hover:border-[#d4a054]/60 hover:bg-[#1e1510]"
                    >
                      <span
                        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-xs font-bold shadow-inner"
                        style={{
                          background:
                            sample.pattern === "solid"
                              ? sample.diceColor
                              : `linear-gradient(135deg, ${sample.diceColor} 35%, ${sample.patternColor} 100%)`,
                          color: sample.labelColor,
                        }}
                      >
                        20
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium text-[#f3e6d0]">
                          {preset.name}
                        </span>
                        <span className="block truncate text-[10px] text-[#9b8670]">
                          {preset.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Colors */}
            <section className="rounded-xl border border-[#322317] bg-[#130e0a] p-3.5">
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
                Cores
              </h3>
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
                <ColorField
                  id="dice-color-body"
                  label="Cor do dado"
                  value={activeAppearance.diceColor}
                  onChange={(hex) => updateActiveAppearance({ diceColor: hex })}
                />
                <ColorField
                  id="dice-color-label"
                  label="Cor dos números"
                  value={activeAppearance.labelColor}
                  onChange={(hex) => updateActiveAppearance({ labelColor: hex })}
                />
                <ColorField
                  id="dice-color-pattern"
                  label="Cor da estampa"
                  value={activeAppearance.patternColor}
                  onChange={(hex) =>
                    updateActiveAppearance({ patternColor: hex })
                  }
                  actionLabel="Harmonizar"
                  onAction={() =>
                    updateActiveAppearance({
                      patternColor: derivePatternColor(
                        activeAppearance.diceColor,
                      ),
                    })
                  }
                />
              </div>

              {lowContrast && (
                <div
                  role="status"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-100"
                >
                  <span>
                    Baixo contraste entre o dado e os números — pode dificultar
                    a leitura no tabuleiro.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveAppearance({
                        labelColor: suggestedLabelColor(
                          activeAppearance.diceColor,
                        ),
                      })
                    }
                    className="shrink-0 rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30"
                  >
                    Ajustar contraste
                  </button>
                </div>
              )}
            </section>

            {/* Pattern */}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
                Estampa
              </h3>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {DIE_PATTERNS.map((pattern: DiePattern) => {
                  const meta = DIE_PATTERN_META[pattern];
                  const selected = activeAppearance.pattern === pattern;
                  return (
                    <button
                      key={pattern}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateActiveAppearance({ pattern })}
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        selected
                          ? "border-[#d4a054] bg-[#332316] text-[#f0c36a]"
                          : "border-[#322317] bg-[#120d0a] text-[#d9c7ae] hover:border-[#5a412a]"
                      }`}
                    >
                      <span className="block text-xs font-medium">
                        {meta.label}
                      </span>
                      <span className="block truncate text-[10px] text-[#9b8670]">
                        {meta.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Finish */}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#b9a48a]">
                Acabamento do material
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {DIE_FINISHES.map((finish: DieFinish) => {
                  const meta = DIE_FINISH_META[finish];
                  const selected = activeAppearance.finish === finish;
                  return (
                    <button
                      key={finish}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateActiveAppearance({ finish })}
                      className={`rounded-lg border px-3 py-2 text-center text-xs font-medium transition-colors ${
                        selected
                          ? "border-[#d4a054] bg-[#332316] text-[#f0c36a]"
                          : "border-[#322317] bg-[#120d0a] text-[#d9c7ae] hover:border-[#5a412a]"
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3a2a1c] bg-[#140e0a] px-5 py-3.5">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRestoreDefault()}
                className="text-xs text-[#b9a48a] underline-offset-2 hover:text-[#f0c36a] hover:underline disabled:opacity-50"
              >
                Restaurar padrão da mesa
              </button>
              <span className="text-[11px] text-[#8f7b65]">
                {authenticated
                  ? "Sincronizado com sua conta (visível no multiplayer)"
                  : "Salvo neste navegador · entre na conta para mostrar na mesa online"}
              </span>
            </div>
            {feedback && (
              <p role="status" className="text-xs text-emerald-300">
                {feedback}
              </p>
            )}
            {error && (
              <p role="alert" className="text-xs text-[#e08a7a]">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg bg-[#d4a054] px-4 py-2 text-xs font-semibold text-[#1a120e] transition-colors hover:bg-[#e5b568] disabled:opacity-60"
            >
              {saving ? "Salvando..." : "Salvar dados"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
