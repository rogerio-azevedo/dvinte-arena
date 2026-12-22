"use client";

export type PhonePanel = "log" | "damage";

export function PhoneNav({
  onOpen,
  onOpenSheet,
}: {
  onOpen: (panel: PhonePanel) => void;
  onOpenSheet: () => void;
}) {
  const button = "h-11 text-sm text-[#b9a48a] active:bg-white/10";
  return (
    <nav
      aria-label="Painéis da arena"
      className="grid shrink-0 grid-cols-3 border-t border-[#d4a054]/15 pb-[env(safe-area-inset-bottom)]"
    >
      <button type="button" className={button} onClick={() => onOpen("log")}>
        Registro
      </button>
      <button type="button" className={button} onClick={() => onOpen("damage")}>
        Dano
      </button>
      <button type="button" className={button} onClick={onOpenSheet}>
        Ficha
      </button>
    </nav>
  );
}
