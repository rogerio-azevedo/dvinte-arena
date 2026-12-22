"use client";

import { getCatalogItem } from "@/lib/data/srd";
import { canUseItem, compareItem } from "@/lib/game/inventory";
import { formatSigned } from "@/lib/game/labels";
import type { ArenaTrade } from "@/lib/game/trade";
import type { CharacterBuild } from "@/lib/rules/types";
import { ItemIcon } from "../sheet/ItemIcon";

export function TradePanel({
  builds,
  you,
  trade,
  busy = false,
  onOpen,
  onOffer,
  onConfirm,
  onCancel,
  onClose,
}: {
  builds: CharacterBuild[];
  you: string;
  trade: ArenaTrade | null;
  busy?: boolean;
  onOpen: (partnerUserId: string) => void;
  onOffer: (tradeId: string, items: string[]) => void;
  onConfirm: (tradeId: string, revision: number) => void;
  onCancel: (tradeId: string) => void;
  onClose: () => void;
}) {
  const own = builds.find((build) => build.ownerId === you) ?? null;
  const partners = builds.filter((build) => build.ownerId && build.ownerId !== you);

  return (
    <div className="absolute inset-0 z-[70] overflow-auto bg-black/75 p-4 phone:fixed phone:p-2 phone:pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div className="mx-auto max-w-3xl rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-xl text-[#d4a054]">Trocar itens</h2>
          <button
            type="button"
            className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs phone:h-11 phone:px-5 phone:text-sm"
            onClick={onClose}
          >
            Fechar
          </button>
        </div>
        {!own ? (
          <p className="text-sm text-[#b9a48a]">Seu herói não está nesta arena.</p>
        ) : !trade ? (
          <PartnerPicker partners={partners} busy={busy} onOpen={onOpen} />
        ) : (
          <OpenTrade
            trade={trade}
            own={own}
            partner={builds.find((build) => build.id === partnerId(trade, you)) ?? null}
            you={you}
            busy={busy}
            onOffer={onOffer}
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        )}
      </div>
    </div>
  );
}

function PartnerPicker({
  partners,
  busy,
  onOpen,
}: {
  partners: CharacterBuild[];
  busy: boolean;
  onOpen: (partnerUserId: string) => void;
}) {
  if (partners.length === 0) {
    return <p className="text-sm text-[#b9a48a]">Não há outro jogador para trocar.</p>;
  }
  return (
    <ul className="grid gap-2">
      {partners.map((partner) => (
        <li key={partner.id}>
          <button
            type="button"
            className="w-full rounded-xl border border-[#3a2a1c] px-3 py-2 text-left text-sm text-[#f3e6d0] disabled:opacity-40"
            disabled={busy || !partner.ownerId}
            onClick={() => partner.ownerId && onOpen(partner.ownerId)}
          >
            Trocar com {partner.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function OpenTrade({
  trade,
  own,
  partner,
  you,
  busy,
  onOffer,
  onConfirm,
  onCancel,
}: {
  trade: ArenaTrade;
  own: CharacterBuild;
  partner: CharacterBuild | null;
  you: string;
  busy: boolean;
  onOffer: (tradeId: string, items: string[]) => void;
  onConfirm: (tradeId: string, revision: number) => void;
  onCancel: (tradeId: string) => void;
}) {
  const mine = trade.sides.find((side) => side.userId === you);
  const theirs = trade.sides.find((side) => side.userId !== you);
  if (!mine || !theirs) return <p className="text-sm text-[#b9a48a]">Troca não encontrada.</p>;
  const bag = remainingBag(own.bag ?? [], mine.items);
  const partnerName = partner?.name ?? "o colega";

  return (
    <div className="grid gap-4">
      <p className="text-sm text-[#b9a48a]">
        Toque nos itens da mochila para oferecer. Os dois precisam confirmar.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <OfferColumn
          title="Você oferece"
          items={mine.items}
          confirmed={mine.confirmed}
          editable
          busy={busy}
          onRemove={(index) =>
            onOffer(
              trade.id,
              mine.items.filter((_, itemIndex) => itemIndex !== index),
            )
          }
        />
        <OfferColumn
          title={`${partnerName} oferece`}
          items={theirs.items}
          confirmed={theirs.confirmed}
          own={own}
        />
      </div>
      <div>
        <p className="mb-2 text-sm text-[#d4a054]">Sua mochila</p>
        {bag.length === 0 ? (
          <p className="text-sm text-[#b9a48a]">Nada sobrou na mochila para oferecer.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {bag.map((id, index) => {
              const item = getCatalogItem(id);
              return (
                <li key={`${id}-${index}`}>
                  <button
                    type="button"
                    className="flex h-24 w-full flex-col items-center justify-center rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-1 text-center disabled:opacity-40"
                    disabled={busy}
                    onClick={() => onOffer(trade.id, [...mine.items, id])}
                  >
                    <ItemIcon slot={item?.slot ?? "weapon"} magical={item?.magical} />
                    <span className="mt-1 line-clamp-2 text-[10px] leading-3 text-[#b9a48a]">
                      {item?.name ?? id}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white disabled:opacity-40"
          disabled={busy || mine.confirmed}
          onClick={() => onConfirm(trade.id, trade.revision)}
        >
          {mine.confirmed ? "Você confirmou" : "Confirmar"}
        </button>
        <button
          type="button"
          className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm disabled:opacity-40"
          disabled={busy}
          onClick={() => onCancel(trade.id)}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

function OfferColumn({
  title,
  items,
  confirmed,
  editable = false,
  busy = false,
  own,
  onRemove,
}: {
  title: string;
  items: string[];
  confirmed: boolean;
  editable?: boolean;
  busy?: boolean;
  own?: CharacterBuild;
  onRemove?: (index: number) => void;
}) {
  return (
    <section className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm text-[#f0e2c0]">{title}</p>
        <span className="text-xs text-[#b9a48a]">{confirmed ? "Confirmou" : "Montando"}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-[#b9a48a]">Nenhum item.</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((id, index) => {
            const item = getCatalogItem(id);
            return (
              <li key={`${id}-${index}`}>
                {editable ? (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg border border-[#3a2a1c] px-2 py-2 text-left disabled:opacity-40"
                    disabled={busy}
                    onClick={() => onRemove?.(index)}
                  >
                    <ItemIcon slot={item?.slot ?? "weapon"} magical={item?.magical} />
                    <span className="text-xs text-[#f3e6d0]">{item?.name ?? id}</span>
                  </button>
                ) : (
                  <PartnerItem id={id} own={own} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PartnerItem({ id, own }: { id: string; own?: CharacterBuild }) {
  const item = getCatalogItem(id);
  const preview = own ? previewItem(own, id) : null;
  return (
    <div className="rounded-lg border border-[#3a2a1c] px-2 py-2">
      <div className="flex items-center gap-2">
        <ItemIcon slot={item?.slot ?? "weapon"} magical={item?.magical} />
        <span className="text-xs text-[#f3e6d0]">{item?.name ?? id}</span>
      </div>
      {preview && <p className="mt-1 text-[10px] text-[#d4a054]">{preview}</p>}
    </div>
  );
}

function previewItem(build: CharacterBuild, itemId: string): string | null {
  const item = getCatalogItem(itemId);
  if (!item) return null;
  if (!canUseItem(build, item)) {
    const compared = compareItem({ ...build, bag: [...(build.bag ?? []), itemId] }, itemId);
    return compared.error ?? "Esta classe não usa este item.";
  }
  if (item.slot === "goods") return "Fica na mochila.";
  const compared = compareItem({ ...build, bag: [...(build.bag ?? []), itemId] }, itemId);
  if (!compared.ok) return compared.error ?? null;
  const ac = compared.ac.to - compared.ac.from;
  const attack = compared.attack.to - compared.attack.from;
  return `CA ${compared.ac.from} → ${compared.ac.to} (${formatSigned(ac)}) · Ataque ${formatSigned(compared.attack.from)} → ${formatSigned(compared.attack.to)} (${formatSigned(attack)})`;
}

function partnerId(trade: ArenaTrade, you: string): string {
  return trade.sides.find((side) => side.userId !== you)?.characterId ?? "";
}

function remainingBag(bag: string[], offered: string[]): string[] {
  const left = [...bag];
  for (const id of offered) {
    const index = left.indexOf(id);
    if (index >= 0) left.splice(index, 1);
  }
  return left;
}
