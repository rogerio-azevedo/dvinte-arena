import type { ExtendedEquipmentCommand } from "./equipment";
import type {
  PlayableHeroRef,
  SelectableCampaignHeroSummary,
} from "@/lib/game/arena-sandbox";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";

export interface PlayableCampaignHeroesResponse {
  sandboxEnabled: boolean;
  campaignHeroes: SelectableCampaignHeroSummary[];
  accountCompanions?: AnimalCompanionRecord[];
}

export async function fetchPlayableCampaignHeroes(): Promise<PlayableCampaignHeroesResponse> {
  const res = await fetch("/api/arena/playable-heroes", { cache: "no-store" });
  if (!res.ok) {
    return { sandboxEnabled: false, campaignHeroes: [], accountCompanions: [] };
  }
  const body = (await res.json().catch(() => ({}))) as Partial<PlayableCampaignHeroesResponse>;
  return {
    sandboxEnabled: Boolean(body.sandboxEnabled),
    campaignHeroes: Array.isArray(body.campaignHeroes) ? body.campaignHeroes : [],
    accountCompanions: Array.isArray(body.accountCompanions) ? body.accountCompanions : [],
  };
}

export async function changeSandboxArenaEquipment(
  arenaId: string,
  command: ExtendedEquipmentCommand,
): Promise<CharacterBuild> {
  const res = await fetch(`/api/arena/${encodeURIComponent(arenaId)}/equipment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = (await res.json().catch(() => ({}))) as {
    character?: CharacterBuild;
    error?: string;
  };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível ajustar o equipamento temporário.");
  }
  return body.character;
}

export async function requestLocalSandboxSnapshots(
  heroRefs: PlayableHeroRef[],
): Promise<{
  progressionPolicy: "sandbox";
  builds: CharacterBuild[];
  companions: AnimalCompanionRecord[];
}> {
  const res = await fetch("/api/arena/local/sandbox-snapshot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ heroRefs }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    progressionPolicy?: "sandbox";
    builds?: CharacterBuild[];
    companions?: AnimalCompanionRecord[];
    error?: string;
  };
  if (!res.ok || !Array.isArray(body.builds) || body.progressionPolicy !== "sandbox") {
    throw new Error(
      body.error ?? "Não foi possível preparar a cópia isolada de treino.",
    );
  }
  return {
    progressionPolicy: "sandbox",
    builds: body.builds,
    companions: Array.isArray(body.companions) ? body.companions : [],
  };
}
