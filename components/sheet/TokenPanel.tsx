"use client";

import { tokenLabel } from "@/lib/minis/personal";
import { HeroPicker } from "@/components/HeroPicker";
import { getCatalogItem } from "@/lib/data/srd";
import { defaultTokenForClass, heroToken } from "@/lib/minis/kaykit";
import type { CharacterBuild } from "@/lib/rules/types";

export function TokenPanel({
  build,
  selectedTokenId,
  editable,
  busy,
  onSelect,
  onCancel,
  onSave,
}: {
  build: CharacterBuild;
  selectedTokenId: string;
  editable: boolean;
  busy: boolean;
  onSelect: (tokenId: string) => void;
  onCancel: () => void;
  onSave: (id?: string) => Promise<boolean>;
}) {
  const savedTokenId = build.tokenId ?? defaultTokenForClass(build.classId);
  const savedToken = heroToken(savedTokenId);
  const previewToken = heroToken(selectedTokenId);
  const dirty = selectedTokenId !== savedTokenId;
  const baseWeaponId = getCatalogItem(build.weaponId)?.baseId ?? build.weaponId;

  return (
    <div className="grid gap-3">
      <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
        <p className="text-xs uppercase tracking-wider text-[#b9a48a]">
          {dirty ? "Prévia do token" : "Token atual"}
        </p>
        <p className="mt-1 text-sm font-medium text-[#f0e2c0]">
          {previewToken?.label ?? tokenLabel(selectedTokenId)}
        </p>
        {dirty && (
          <p className="mt-1 text-xs text-[#d4a054]">
            Atual: {savedToken?.label ?? tokenLabel(savedTokenId)} · alteração ainda não salva.
          </p>
        )}
        <p className="mt-1 text-xs text-[#b9a48a]">
          A aparência não altera a classe, os atributos ou o equipamento.
        </p>
      </div>
      {editable && (
        <>
          <HeroPicker
            value={selectedTokenId}
            role={build.classId}
            weapon={baseWeaponId}
            onChange={onSelect}
            sheet={{ savedTokenId, onSave, busy }}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {dirty && (
              <button
                type="button"
                className="rounded-full border border-[#3a2a1c] px-4 py-2 text-sm disabled:opacity-40"
                disabled={busy}
                onClick={onCancel}
              >
                Cancelar
              </button>
            )}
            <button
              type="button"
              className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white disabled:opacity-40"
              disabled={busy || !dirty}
              onClick={() => void onSave()}
            >
              Salvar token
            </button>
          </div>
        </>
      )}
    </div>
  );
}
