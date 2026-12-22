import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ManifestEntry } from "./build-batch1";
import { PROD_ROOT } from "./lib/paths";

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

function normalizeClone(scene: THREE.Object3D, targetHeight: number): THREE.Box3 {
  const clone = scene.clone(true);
  clone.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(clone);
  const rawSize = raw.getSize(new THREE.Vector3());
  const scale = rawSize.y > 0 ? targetHeight / rawSize.y : 1;
  clone.scale.setScalar(scale);
  clone.updateMatrixWorld(true);
  const scaled = new THREE.Box3().setFromObject(clone);
  const center = scaled.getCenter(new THREE.Vector3());
  clone.position.x -= center.x;
  clone.position.z -= center.z;
  clone.position.y -= scaled.min.y;
  clone.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(clone);
}

async function validateModel(entry: ManifestEntry): Promise<CheckResult[]> {
  const checks: CheckResult[] = [];
  const filePath = resolve(PROD_ROOT, entry.file);
  const push = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  push("Arquivo existe", existsSync(filePath), filePath);
  if (!existsSync(filePath)) return checks;

  const buf = readFileSync(filePath);
  const magic = buf.subarray(0, 4).toString("utf8");
  const version = buf.readUInt32LE(4);
  push("Cabeçalho GLB v2 válido", magic === "glTF" && version === 2, `magic=${magic} v${version} (${(buf.length / 1024).toFixed(0)} KB)`);

  const jsonLen = buf.readUInt32LE(12);
  const doc = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
    buffers?: { uri?: string }[];
    images?: { uri?: string }[];
    nodes?: { name?: string }[];
    animations?: { name: string }[];
  };

  const externalUris = [
    ...(doc.buffers ?? []).map((b) => b.uri).filter(Boolean),
    ...(doc.images ?? []).map((i) => i.uri).filter(Boolean),
  ];
  push("GLB autocontido (sem URIs externos)", externalUris.length === 0, externalUris.length === 0 ? "0 dependências externas" : externalUris.join(", "));

  const loader = new GLTFLoader();
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await loader.parseAsync(ab, "");
  gltf.scene.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(gltf.scene);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const finite = [rawSize.x, rawSize.y, rawSize.z, rawBox.min.y].every(Number.isFinite);
  push("Dimensões finitas e positivas", finite && rawSize.x > 0 && rawSize.y > 0 && rawSize.z > 0, `${rawSize.x.toFixed(3)}×${rawSize.y.toFixed(3)}×${rawSize.z.toFixed(3)}`);
  push("Apoio no solo (|minY| <= 0.03)", Math.abs(rawBox.min.y) <= 0.03, `minY=${rawBox.min.y.toFixed(4)}`);

  const clipMap = new Map(gltf.animations.map((c) => [c.name, c]));
  const required = Object.values(entry.clips);
  const missing = required.filter((name) => !clipMap.has(name));
  push("Todos os 5 clipes obrigatórios presentes", missing.length === 0, missing.length === 0 ? required.join(", ") : `ausentes: ${missing.join(", ")}`);

  // Verifica cue de impacto dentro da duração do clipe de ataque
  const atkClip = clipMap.get(entry.attackClip);
  const atkMs = (atkClip?.duration ?? 0) * 1000;
  push(
    "Cue de impacto válido dentro do ataque",
    entry.impactCueMs > 0 && entry.impactCueMs < atkMs,
    `cue=${entry.impactCueMs} ms / dur=${atkMs.toFixed(0)} ms`,
  );

  // Verifica tracks órfãos
  const nodeNames = new Set<string>();
  gltf.scene.traverse((o) => {
    if (o.name) nodeNames.add(o.name);
  });
  const orphanTracks: string[] = [];
  for (const clip of gltf.animations) {
    for (const tr of clip.tracks) {
      const node = tr.name.slice(0, tr.name.lastIndexOf("."));
      if (!nodeNames.has(node)) orphanTracks.push(`${clip.name}:${tr.name}`);
    }
  }
  push("Todos os tracks ligados a nós reais", orphanTracks.length === 0, orphanTracks.length === 0 ? "0 tracks órfãos" : orphanTracks.slice(0, 5).join(", "));

  // Verifica ZERO root drift via AnimationMixer
  const primaryMoveNode =
    gltf.scene.getObjectByName("hips") ??
    gltf.scene.getObjectByName("Spider_Core") ??
    gltf.scene.children[0];
  const rootBone = gltf.scene.getObjectByName("root");
  const driftIssues: string[] = [];

  for (const [role, clipName] of Object.entries(entry.clips)) {
    const clip = clipMap.get(clipName);
    if (!clip) continue;
    const testRoot = gltf.scene.clone(true);
    const mixer = new THREE.AnimationMixer(testRoot);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();

    const mover = testRoot.getObjectByName(primaryMoveNode.name)!;
    const rb = rootBone ? testRoot.getObjectByName("root") : null;

    mixer.setTime(0);
    testRoot.updateMatrixWorld(true);
    const pStart = new THREE.Vector3();
    mover.getWorldPosition(pStart);

    let maxRootMove = 0;
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      mixer.setTime((i / steps) * clip.duration);
      testRoot.updateMatrixWorld(true);
      if (rb) {
        const rp = new THREE.Vector3();
        rb.getWorldPosition(rp);
        maxRootMove = Math.max(maxRootMove, rp.length());
      }
    }

    const pEnd = new THREE.Vector3();
    mover.getWorldPosition(pEnd);
    const netXZ = Math.hypot(pEnd.x - pStart.x, pEnd.z - pStart.z);

    if (maxRootMove > 0.002) {
      driftIssues.push(`${clipName}: root moveu ${maxRootMove.toFixed(4)}`);
    }
    if (role !== "death" && netXZ > 0.005) {
      driftIssues.push(`${clipName}: drift XZ líquido=${netXZ.toFixed(4)}`);
    }
    if (role === "death" && pEnd.y >= pStart.y - 0.08) {
      driftIssues.push(`${clipName}: morte não rebaixou o corpo (y0=${pStart.y.toFixed(2)} -> y1=${pEnd.y.toFixed(2)})`);
    }
  }
  push("Sem root drift (e morte desce ao solo)", driftIssues.length === 0, driftIssues.length === 0 ? "drift líquido < 0.005 em todos os clipes vivos" : driftIssues.join(" | "));

  // Verifica escala normalizada no tabuleiro (usando a mesma regra de figure.ts)
  const normBox = normalizeClone(gltf.scene, entry.targetHeight);
  const normSize = normBox.getSize(new THREE.Vector3());
  push(
    "Normalização no tabuleiro (altura e apoio)",
    Math.abs(normSize.y - entry.targetHeight) < 0.005 && Math.abs(normBox.min.y) < 0.005,
    `board=(${normSize.x.toFixed(2)}×${normSize.y.toFixed(2)}×${normSize.z.toFixed(2)}) u, minY=${normBox.min.y.toFixed(4)}`,
  );

  return checks;
}

async function main(): Promise<void> {
  const manifest = JSON.parse(
    readFileSync(resolve(PROD_ROOT, "batch1-manifest.json"), "utf8"),
  ) as { batch: string; models: ManifestEntry[] };

  let failed = 0;
  console.log(`\n=== VALIDAÇÃO AUTOMATIZADA: ${manifest.batch} ===\n`);

  for (const entry of manifest.models) {
    console.log(`● ${entry.name} (${entry.file})`);
    const checks = await validateModel(entry);
    for (const c of checks) {
      const icon = c.ok ? "  [OK]  " : "  [FAIL]";
      console.log(`${icon} ${c.name}: ${c.detail}`);
      if (!c.ok) failed++;
    }
    console.log("");
  }

  if (failed > 0) {
    console.error(`Validação falhou com ${failed} problema(s).`);
    process.exit(1);
  }
  console.log("Todos os contratos de qualidade dos GLBs passaram!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
