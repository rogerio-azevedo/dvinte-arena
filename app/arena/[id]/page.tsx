import type { Viewport } from "next";
import { Suspense } from "react";
import { MultiplayerArena } from "@/components/MultiplayerArena";

export const viewport: Viewport = { viewportFit: "cover" };

export default function ArenaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Abrindo a arena...</p>}>
      <ArenaLoader params={params} />
    </Suspense>
  );
}

async function ArenaLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MultiplayerArena arenaId={id} />;
}
