import { RoomRequestError } from "@/lib/client/lobby";
import { PILOT_CLASS_OPTIONS } from "@/lib/campaign/party";
import type {
  myCampaigns,
  readCampaign,
  presence,
  CampaignRequest,
} from "@/lib/server/campaign/store";

export type Entry = Awaited<ReturnType<typeof myCampaigns>>[number];
export type TableState = Awaited<ReturnType<typeof readCampaign>>;
export type Presence = Awaited<ReturnType<typeof presence>>;
export type Command = CampaignRequest["command"];
export type Play = (cmd: Command) => Promise<void>;
export const root = "/lobby/campanhas";
export function Classes() {
  return (
    <label>
      Classe do meu herói
      <select name="classId">
        {PILOT_CLASS_OPTIONS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Alias() {
  return (
    <label>
      Meu apelido
      <input
        required
        name="alias"
        minLength={2}
        maxLength={30}
        placeholder="Como o grupo me conhece"
      />
    </label>
  );
}
export async function api<T>(path: string, body?: object): Promise<T> {
  const send = () =>
    fetch("/api/coop" + path, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
  const response = await send().catch((error) => {
    if (body && "key" in body) return send();
    throw error;
  });
  const data = await response.json();
  if (!response.ok) throw new RoomRequestError(data.error, response.status);
  return data;
}
