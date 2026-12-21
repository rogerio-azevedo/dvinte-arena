import { readFileSync } from "node:fs";

export interface GltfNode {
  name?: string;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  mesh?: number;
  skin?: number;
}

export interface GltfDoc {
  nodes: GltfNode[];
  scenes: { nodes: number[] }[];
}

export function readGlbJson(path: string): GltfDoc {
  const data = readFileSync(path);
  const jsonLength = data.readUInt32LE(12);
  return JSON.parse(data.subarray(20, 20 + jsonLength).toString("utf8")) as GltfDoc;
}

export function sanitizeNodeName(name: string): string {
  return name.replace(/\s/g, "_").replace(/[\[\].:\/]/g, "");
}
