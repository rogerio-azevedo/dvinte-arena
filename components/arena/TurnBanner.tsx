"use client";

export function TurnBanner({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div key={text} className="pointer-events-none absolute left-1/2 top-4 z-40 -translate-x-1/2">
      <div className="turn-banner rounded-full border border-[#d4a054]/40 bg-[#1a120e]/85 px-5 py-2 text-sm text-[#f0c36a] shadow-2xl backdrop-blur-md">
        {text}
      </div>
    </div>
  );
}
