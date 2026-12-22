import { Suspense } from "react";
import { LobbyRoom } from "@/components/LobbyRoom";

export default function LobbyRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Abrindo a sala...</p>}>
      <LobbyRoomLoader params={params} />
    </Suspense>
  );
}

async function LobbyRoomLoader({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <LobbyRoom key={code} code={code.toUpperCase()} />;
}
