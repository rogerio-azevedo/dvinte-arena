import { Suspense } from "react";
import { connection } from "next/server";
import { LobbyClient } from "@/components/LobbyClient";

async function Directory() {
  await connection();
  return (
    <LobbyClient
      passwordsEnabled={process.env.LOBBY_PASSWORDS_ENABLED === "true"}
    />
  );
}

export default function LobbyPage() {
  return (
    <Suspense fallback={<p>Carregando salas…</p>}>
      <Directory />
    </Suspense>
  );
}
