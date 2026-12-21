import { writeFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

class NodeFileReader {
  result: ArrayBuffer | null = null;
  onloadend: ((event: { target: NodeFileReader }) => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;
  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then(
      (buffer) => {
        this.result = buffer;
        this.onloadend?.({ target: this });
      },
      (error) => this.onerror?.(error),
    );
  }
}

function ensureExporterPolyfills(): void {
  const g = globalThis as typeof globalThis & { FileReader?: unknown };
  if (typeof g.FileReader === "undefined") {
    g.FileReader = NodeFileReader as unknown as typeof FileReader;
  }
}

export async function exportGlb(
  root: THREE.Object3D,
  clips: THREE.AnimationClip[],
  path: string,
): Promise<number> {
  ensureExporterPolyfills();
  const exporter = new GLTFExporter();
  const scene = new THREE.Scene();
  scene.add(root);
  const result = await exporter.parseAsync(scene, {
    binary: true,
    animations: clips,
    onlyVisible: false,
  });
  if (!(result instanceof ArrayBuffer)) {
    throw new Error("O exportador não devolveu um GLB binário.");
  }
  const bytes = Buffer.from(result);
  writeFileSync(path, bytes);
  return bytes.byteLength;
}
