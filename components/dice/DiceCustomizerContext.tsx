"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useMyDiceStyle } from "@/lib/client/dice-style";
import { DEFAULT_DIE_APPEARANCE, resolveDieAppearance } from "@/lib/dice3d/styles";
import { DiceCustomizerModal } from "./DiceCustomizerModal";

interface DiceCustomizerContextValue {
  open: boolean;
  openCustomizer: () => void;
  closeCustomizer: () => void;
}

const DiceCustomizerContext = createContext<DiceCustomizerContextValue | null>(
  null,
);

export function DiceCustomizerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  const openCustomizer = useCallback(() => setOpen(true), []);
  const closeCustomizer = useCallback(() => setOpen(false), []);

  const value = useMemo(
    () => ({ open, openCustomizer, closeCustomizer }),
    [open, openCustomizer, closeCustomizer],
  );

  return (
    <DiceCustomizerContext.Provider value={value}>
      {children}
      <DiceCustomizerModal open={open} onClose={closeCustomizer} />
    </DiceCustomizerContext.Provider>
  );
}

export function useDiceCustomizer() {
  return useContext(DiceCustomizerContext);
}

export function DiceCustomizerButton({
  compact = false,
  className = "",
  label = "Dados",
}: {
  compact?: boolean;
  className?: string;
  label?: string;
}) {
  const ctx = useDiceCustomizer();
  const { style } = useMyDiceStyle();
  const [localOpen, setLocalOpen] = useState(false);

  const preview = resolveDieAppearance(style, 20) ?? DEFAULT_DIE_APPEARANCE;

  const handleClick = () => {
    if (ctx) {
      ctx.openCustomizer();
    } else {
      setLocalOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Personalizar cores, estampa e acabamento dos seus dados 3D"
        className={
          className ||
          (compact
            ? "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#3a2a1c] px-2.5 py-1 text-xs text-[#f3e6d0] transition-colors hover:bg-[#4a3624] sm:px-3 phone:h-9"
            : "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#4a3726] bg-[#221711] px-3 py-1 text-xs font-medium text-[#f3e6d0] transition-colors hover:border-[#d4a054]/70 hover:text-[#f0c36a]")
        }
      >
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 items-center justify-center rounded border border-white/25 text-[8px] font-bold leading-none shadow-sm"
          style={{
            background:
              preview.pattern === "solid"
                ? preview.diceColor
                : `linear-gradient(135deg, ${preview.diceColor} 35%, ${preview.patternColor} 100%)`,
            color: preview.labelColor,
          }}
        >
          20
        </span>
        <span>{label}</span>
      </button>
      {!ctx && (
        <DiceCustomizerModal
          open={localOpen}
          onClose={() => setLocalOpen(false)}
        />
      )}
    </>
  );
}
