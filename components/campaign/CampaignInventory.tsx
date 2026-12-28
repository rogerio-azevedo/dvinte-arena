"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import { summarizeBuild } from "@/lib/game/build-character";
import type { CampaignEquipmentCommand } from "@/lib/campaign/journey";
import type { CharacterBuild } from "@/lib/rules/types";

export type CampaignEquipmentHandler = (
  heroId: string,
  command: CampaignEquipmentCommand,
) => void | CharacterBuild | Promise<void | CharacterBuild>;

export type CampaignTokenHandler = (
  heroId: string,
  tokenId: string,
) => void | CharacterBuild | Promise<void | CharacterBuild>;

export function CampaignInventory({
  party,
  onChange,
  onChangeToken,
  error,
}: {
  party: CharacterBuild[];
  onChange: CampaignEquipmentHandler;
  onChangeToken?: CampaignTokenHandler;
  error?: string | null;
}) {
  const [selectedId, setSelectedId] = useState(party[0]?.id);
  const [open, setOpen] = useState(false);

  const hero = party.find((item) => item.id === selectedId) ?? party[0];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!hero) return null;

  const openFor = (heroId: string) => {
    setSelectedId(heroId);
    setOpen(true);
  };

  const singleSummary = party.length === 1 ? summarizeBuild(hero) : null;
  const singleBagCount = hero.bag?.length ?? 0;

  const modal = open ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={party.length > 1 ? "Ficha e inventário do grupo" : `Ficha de ${hero.name}`}
      className="fixed inset-0 z-[70] overflow-auto bg-black/75 p-4 phone:p-2 phone:pt-[max(0.5rem,env(safe-area-inset-top))]"
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="mx-auto max-w-6xl rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 text-[#f3e6d0]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 phone:sticky phone:top-0 phone:z-10 phone:bg-[#221812] phone:py-1">
          <p className="text-xs text-[#b9a48a]">
            Entre encontros. XP, itens, equipamento e token ficam apenas nesta campanha, sem modificar a ficha original.
          </p>
          <button
            type="button"
            className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs text-[#f3e6d0] hover:bg-[#4c3725] phone:h-11 phone:px-5 phone:text-sm"
            onClick={() => setOpen(false)}
          >
            Fechar
          </button>
        </div>
        {error && (
          <p role="alert" className="mb-3 rounded-xl bg-[#5c2017] px-3 py-2 text-xs text-[#f9d5c8]">
            {error}
          </p>
        )}
        <CharacterSheet
          build={hero}
          editable
          featsEditable={false}
          alignmentEditable={false}
          tokenEditable={Boolean(onChangeToken)}
          party={party.map((member) => ({ id: member.id, name: member.name }))}
          onSelectHero={setSelectedId}
          perform={async (heroId, command) => {
            const updated = await onChange(heroId, command);
            return updated ?? hero;
          }}
          performClasp={async (heroId, command) => {
            const updated = await onChange(heroId, command);
            return updated ?? hero;
          }}
          performToken={
            onChangeToken
              ? async (heroId, tokenId) => {
                  const updated = await onChangeToken(heroId, tokenId);
                  return updated ?? hero;
                }
              : undefined
          }
        />
      </div>
    </div>
  ) : null;

  return (
    <>
      <section className="rounded-2xl border border-[#d4a054]/30 bg-[#1a120e] p-4 text-[#e6d7be]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-[#d4a054]">
              {party.length > 1 ? "Inventário e ficha do grupo" : "Inventário e ficha"}
            </h2>
            <p className="mt-1 text-xs text-[#b9a48a]">
              Entre encontros. XP, itens, equipamento e token ficam apenas nesta campanha, sem modificar a ficha original.
            </p>
            {singleSummary && (
              <p className="mt-2 text-xs text-[#f3e6d0]">
                {hero.name} · Nível {hero.level} · CA {singleSummary.ac} · {singleSummary.weaponLabel}
                {singleBagCount > 0 ? ` · ${singleBagCount} ${singleBagCount === 1 ? "item" : "itens"} na mochila` : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            className="shrink-0 rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c]"
            onClick={() => openFor(hero.id)}
          >
            Abrir ficha
          </button>
        </div>
        {party.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {party.map((member) => {
              const summary = summarizeBuild(member);
              const bagCount = member.bag?.length ?? 0;
              return (
                <button
                  key={member.id}
                  type="button"
                  className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-left text-xs transition hover:border-[#d4a054]/60"
                  onClick={() => openFor(member.id)}
                >
                  <span className="block font-medium text-[#f3e6d0]">{member.name}</span>
                  <span className="mt-0.5 block text-[11px] text-[#b9a48a]">
                    Nv {member.level} · CA {summary.ac}
                    {bagCount > 0 ? ` · ${bagCount} ${bagCount === 1 ? "item" : "itens"}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
      {modal && typeof document !== "undefined" ? createPortal(modal, document.body) : null}
    </>
  );
}
