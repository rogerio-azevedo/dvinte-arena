"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { formatPriceCpPt } from "@/lib/data/compendium/display";

export interface ForgeBaseOption {
  id: string;
  namePt: string;
  nameEn?: string;
  priceCp: number;
}

function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR")
    .replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}

export function ForgeBaseCombobox({ options, value, onChange }: {
  options: readonly ForgeBaseOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = options.find(option => option.id === value);
  const filtered = useMemo(() => {
    const tokens = normalizeSearch(query).split(" ").filter(Boolean);
    return options.filter(option => {
      const searchable = normalizeSearch(`${option.namePt} ${option.nameEn ?? ""} ${option.id}`);
      return tokens.every(token => searchable.includes(token));
    });
  }, [options, query]);
  const active = Math.min(Math.max(activeIndex, 0), filtered.length - 1);

  function close() {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }
  function show() {
    setOpen(true);
    setQuery("");
    setActiveIndex(Math.max(0, options.findIndex(option => option.id === value)));
  }
  function choose(option: ForgeBaseOption) {
    onChange(option.id);
    close();
  }
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { show(); return; }
      if (!filtered.length) return;
      const next = (active + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) % filtered.length;
      setActiveIndex(next);
      document.getElementById(`${id}-option-${next}`)?.scrollIntoView?.({ block: "nearest" });
    } else if (!open && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setOpen(true);
      setQuery(event.key);
      setActiveIndex(0);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    }
  }

  return <div className="grid min-w-0 content-start gap-1 text-xs text-[#b9a48a]">
    <label htmlFor={`${id}-input`}>Item Base</label>
    <div className="relative min-w-0">
      <input
        ref={inputRef}
        id={`${id}-input`}
        role="combobox"
        type="text"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
        disabled={!options.length}
        value={open ? query : selected ? `${selected.namePt} (${formatPriceCpPt(selected.priceCp)})` : ""}
        placeholder={options.length ? "Buscar item por nome, inglês ou ID" : "Carregando itens…"}
        onFocus={show}
        onClick={() => { if (!open) show(); }}
        onChange={event => { setOpen(true); setQuery(event.target.value); setActiveIndex(0); }}
        onBlur={close}
        onKeyDown={handleKeyDown}
        className="min-h-11 w-full min-w-0 rounded-lg border border-[#3a2a1c] bg-[#18110c] px-2.5 py-1.5 pr-10 text-sm text-[#f3e6d0] placeholder:text-[#9b866e] focus:border-[#d4a054] focus:outline-none disabled:opacity-60"
      />
      <button type="button" aria-label={open ? "Fechar opções de Item Base" : "Abrir opções de Item Base"}
        disabled={!options.length} tabIndex={-1} onMouseDown={event => event.preventDefault()}
        onClick={() => { if (open) close(); else { inputRef.current?.focus(); show(); } }}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-[#d4a054]">
        <svg aria-hidden="true" className={open ? "rotate-180" : ""} width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
    </div>
    {open && <div className="min-w-0 overflow-hidden rounded-lg border border-[#d4a054]/35 bg-[#18110c]">
      <p role="status" className="border-b border-[#3a2a1c] px-2.5 py-2 text-xs text-[#b9a48a]">{filtered.length ? `${filtered.length} item(ns)` : "Nenhum item encontrado."}</p>
      <ul id={`${id}-list`} role="listbox" aria-label="Opções de Item Base" className="max-h-56 overflow-y-auto overscroll-contain sm:max-h-64">
        {filtered.map((option, index) => <li key={option.id} id={`${id}-option-${index}`} role="option" aria-selected={option.id === value}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}
          className={`flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-2 border-b border-[#3a2a1c]/60 px-2.5 py-2 last:border-b-0 ${index === active ? "bg-[#362414]" : "hover:bg-[#241911]"}`}>
          <span className="min-w-0 break-words text-sm text-[#f3e6d0]">{option.namePt}{option.id === value && <span aria-hidden="true" className="ml-1 text-[#d4a054]">✓</span>}</span>
          <span className="shrink-0 whitespace-nowrap text-[#d4a054]">{formatPriceCpPt(option.priceCp)}</span>
        </li>)}
      </ul>
    </div>}
  </div>;
}
