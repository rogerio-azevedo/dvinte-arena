import { combatantFromBuild } from "./build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import type { CharacterBuild } from "@/lib/rules/types";

export type PvpSide = "azul" | "vermelho";
export type PvpTeams = Record<string, PvpSide>;

export function validTeams(ids: string[], teams: PvpTeams) {
  return (ids.length === 4 || ids.length === 6) &&
    Object.keys(teams).length === ids.length &&
    ids.filter(id => teams[id] === "azul").length === ids.length / 2 &&
    ids.filter(id => teams[id] === "vermelho").length === ids.length / 2;
}

export function shuffleTeams(players: { id: string; level: number }[], balanced: boolean, random = Math.random): PvpTeams {
  const n = players.length;
  if (n !== 4 && n !== 6) throw Error("PvP requer 4 ou 6 jogadores.");
  let best = Infinity;
  const candidates: number[] = [];
  for (let mask = 0; mask < 2 ** n; mask++) {
    const blue = players.filter((_, i) => mask & (1 << i));
    if (blue.length !== n / 2) continue;
    const diff = balanced ? Math.abs(2 * blue.reduce((s, p) => s + p.level, 0) - players.reduce((s, p) => s + p.level, 0)) : 0;
    if (diff < best) { candidates.length = 0; best = diff; }
    if (diff === best) candidates.push(mask);
  }
  const mask = candidates[Math.floor(random() * candidates.length)];
  return Object.fromEntries(players.map(({ id }, i) => [id, mask & (1 << i) ? "azul" : "vermelho"]));
}

export function startPvpCombat(builds: CharacterBuild[], teams: PvpTeams, seed: number) {
  if (!validTeams(builds.map(b => b.ownerId ?? ""), teams)) throw Error("Times inválidos.");
  const units = (side: PvpSide) => builds.filter(b => teams[b.ownerId!] === side).map((b, i) => ({
    ...combatantFromBuild(b, { x: side === "azul" ? 2 : 9, y: 2 + i * 2 }),
    team: (side === "azul" ? "party" : "monsters") as "party" | "monsters",
  }));
  return startCombat({ seed, party: units("azul"), monsters: units("vermelho"), map: { width: 12, height: 9, walls: [] } });
}
