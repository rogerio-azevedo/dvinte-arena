import { FEATS } from "@/lib/data/srd";

export function FeatsPanel({ feats }: { feats: string[] }) {
  if (feats.length === 0) return <p className="text-sm text-[#b9a48a]">Nenhum talento.</p>;
  return (
    <ul className="grid gap-2">
      {feats.map((id) => {
        const feat = FEATS.find((item) => item.id === id);
        return (
          <li key={id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-[#f0e2c0]">{feat?.name ?? id}</p>
              {feat && !feat.active && (
                <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                  ainda sem efeito na arena
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#b9a48a]">{feat?.summary}</p>
          </li>
        );
      })}
    </ul>
  );
}
