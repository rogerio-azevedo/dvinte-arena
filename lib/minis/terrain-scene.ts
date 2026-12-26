import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BoardObstacle } from "@/lib/dice3d/throw";
import { elevationAt, hasTerrain, parseCellKey } from "@/lib/rules/terrain";
import type { ArenaMap, Position, TerrainSurface } from "@/lib/rules/types";
import { CARAVAN_ASSET_ROOT } from "./caravan-scenery";
import { disposeObject } from "./figure";

export const FEET_PER_WORLD_UNIT = 5;

export function elevationToWorldY(feet: number): number {
  return feet / FEET_PER_WORLD_UNIT;
}

export interface RampSlope {
  midY: number;
  dx: number;
  dz: number;
  angle: number;
}

export function rampSlopeAt(map: ArenaMap, pos: Position): RampSlope | null {
  const layout = map.terrainLayout;
  if (!layout) return null;
  const cell = `${pos.x},${pos.y}`;
  const surf = layout.surfaces.find((s) => s.cell === cell);
  if (!surf || surf.kind !== "ramp") return null;
  const edge = layout.transitions.find((e) => e.from === cell && e.mode === "ramp");
  if (!edge) return null;
  const target = parseCellKey(edge.to, map);
  if (!target) return null;
  const fromY = elevationToWorldY(surf.elevationFeet);
  const toY = elevationToWorldY(elevationAt(map, target));
  const deltaY = Math.max(0.05, toY - fromY);
  return {
    midY: fromY + deltaY / 2,
    dx: target.x - pos.x,
    dz: target.y - pos.y,
    angle: Math.atan2(deltaY, 0.98),
  };
}

export function surfaceWorldY(map: ArenaMap, pos: Position): number {
  if (!hasTerrain(map)) return 0;
  const ramp = rampSlopeAt(map, pos);
  if (ramp) return ramp.midY;
  return elevationToWorldY(elevationAt(map, pos));
}

export function terrainLayoutKey(map: ArenaMap): string {
  if (!map.terrainLayout) return "";
  return `t${map.terrainLayout.version}:${map.terrainLayout.revision}`;
}

export function terrainDiceObstacles(map: ArenaMap): BoardObstacle[] {
  if (!map.terrainLayout) return [];
  const obstacles: BoardObstacle[] = [];
  const seen = new Set<string>();
  for (const solid of map.terrainLayout.solids) {
    if (seen.has(solid.cell)) continue;
    const pos = parseCellKey(solid.cell, map);
    if (!pos) continue;
    seen.add(solid.cell);
    obstacles.push({
      x: pos.x + 0.5 - map.width / 2,
      z: pos.y + 0.5 - map.height / 2,
      radius: 0.5,
      height: Math.max(0.35, elevationToWorldY(solid.topFeet) + 0.05),
      kind: "wall",
    });
  }
  return obstacles;
}

function cellWorldCenter(map: ArenaMap, pos: Position): { x: number; z: number } {
  return {
    x: pos.x + 0.5 - map.width / 2,
    z: pos.y + 0.5 - map.height / 2,
  };
}

function makeCrateFallback(height: number): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, height, 0.92),
    new THREE.MeshStandardMaterial({ color: 0x7c5434, roughness: 0.88 }),
  );
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Moldura superior calibrada exatamente no topo físico y = height.
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.05, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x9b6d43, roughness: 0.82 }),
  );
  cap.position.y = height - 0.025;
  cap.castShadow = true;
  cap.receiveShadow = true;
  group.add(cap);

  // Ripas laterais escuras para leitura tátil de caixote.
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b331f, roughness: 0.9 });
  for (const offset of [-0.43, 0.43]) {
    const postA = new THREE.Mesh(new THREE.BoxGeometry(0.08, height, 0.08), trimMat);
    postA.position.set(offset, height / 2, -0.43);
    const postB = new THREE.Mesh(new THREE.BoxGeometry(0.08, height, 0.08), trimMat);
    postB.position.set(offset, height / 2, 0.43);
    group.add(postA, postB);
  }
  return group;
}

function fitCrateGltfToHeight(model: THREE.Object3D, height: number): THREE.Group | null {
  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (size.x <= 0 || size.y <= 0 || size.z <= 0 || ![size.x, size.y, size.z].every(Number.isFinite)) {
    return null;
  }
  const scaleXZ = Math.min(0.94 / size.x, 0.94 / size.z);
  const scaleY = height / size.y;
  if (!Number.isFinite(scaleXZ) || !Number.isFinite(scaleY) || scaleXZ <= 0 || scaleY <= 0) {
    return null;
  }
  const wrapped = new THREE.Group();
  pivot.position.set(-center.x, -box.min.y, -center.z);
  wrapped.add(pivot);
  wrapped.scale.set(scaleXZ, scaleY, scaleXZ);
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return wrapped;
}

function makeLedgeBlock(height: number, highTower: boolean): THREE.Group {
  const group = new THREE.Group();
  const baseColor = highTower ? 0x5c5751 : 0x6b6256;
  const topColor = highTower ? 0x847c71 : 0x8f8371;
  const capH = 0.08;
  const bodyH = Math.max(0.05, height - capH);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.985, bodyH, 0.985),
    new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.93 }),
  );
  body.position.y = bodyH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(0.995, capH, 0.995),
    new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.85 }),
  );
  cap.position.y = height - capH / 2;
  cap.castShadow = true;
  cap.receiveShadow = true;
  group.add(cap);

  // Contorno discreto no topo para demarcar a célula elevada.
  const topOutline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.98, 0.98)),
    new THREE.LineBasicMaterial({ color: 0xf3e6d0, transparent: true, opacity: 0.28 }),
  );
  topOutline.rotation.x = -Math.PI / 2;
  topOutline.position.y = height + 0.004;
  group.add(topOutline);

  return group;
}

function makeRampWedge(targetHeight: number, dx: number, dz: number): THREE.Group {
  const group = new THREE.Group();
  const s = 0.49;
  const h = targetHeight;

  // Rampa canônica subindo de x = -s (y = 0) até x = +s (y = h).
  const vertices = new Float32Array([
    // Face inclinada superior
    -s, 0, -s, -s, 0, s, s, h, s,
    -s, 0, -s, s, h, s, s, h, -s,
    // Face vertical traseira (+X)
    s, 0, s, s, 0, -s, s, h, -s,
    s, 0, s, s, h, -s, s, h, s,
    // Lateral +Z
    -s, 0, s, s, 0, s, s, h, s,
    // Lateral -Z
    -s, 0, -s, s, h, -s, s, 0, -s,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geo.computeVertexNormals();

  const wedge = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0x87765d, roughness: 0.9 }),
  );
  wedge.castShadow = true;
  wedge.receiveShadow = true;
  group.add(wedge);

  // Degraus/travessas visuais na rampa para leitura imediata de passagem caminhável.
  const treadMat = new THREE.MeshStandardMaterial({ color: 0x5c4a35, roughness: 0.88 });
  const slopeAngle = Math.atan2(h, s * 2);
  const steps = 4;
  for (let i = 1; i <= steps; i++) {
    const frac = i / (steps + 1);
    const rx = -s + frac * (s * 2);
    const ry = frac * h + 0.015;
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.88), treadMat);
    tread.position.set(rx, ry, 0);
    tread.rotation.z = slopeAngle;
    tread.castShadow = true;
    tread.receiveShadow = true;
    group.add(tread);
  }

  group.rotation.y = Math.atan2(-dz, dx);
  return group;
}

function makeClimbFaceRungs(fromY: number, toY: number, dx: number, dz: number): THREE.Group {
  const group = new THREE.Group();
  const span = Math.max(0.2, toY - fromY);
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3b2616, roughness: 0.85 });
  const rungMat = new THREE.MeshStandardMaterial({
    color: 0xd4a054,
    emissive: 0x6b4514,
    emissiveIntensity: 0.35,
    roughness: 0.65,
  });

  // Monta no plano local enfrentando +X (x = 0.495), depois rotaciona para (dx, dz).
  const faceX = 0.492;
  for (const rz of [-0.22, 0.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, span, 0.04), railMat);
    rail.position.set(faceX, fromY + span / 2, rz);
    group.add(rail);
  }
  const rungCount = Math.max(3, Math.round(span * 4));
  for (let i = 0; i < rungCount; i++) {
    const frac = (i + 0.6) / (rungCount + 0.2);
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.038, 0.48), rungMat);
    rung.position.set(faceX + 0.005, fromY + frac * span, 0);
    group.add(rung);
  }
  // Filete superior dourado na borda escalável visível de cima.
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.68), rungMat);
  lip.position.set(faceX - 0.03, toY + 0.012, 0);
  group.add(lip);

  group.rotation.y = Math.atan2(-dz, dx);
  return group;
}

export interface BuiltTerrainScene {
  occluders: THREE.Mesh[];
  ready: Promise<void>;
}

type LoadAsset = (url: string) => Promise<THREE.Object3D>;

export function buildTerrainGeometry(
  group: THREE.Group,
  map: ArenaMap,
  alive: () => boolean,
  load: LoadAsset = async (url) => (await new GLTFLoader().loadAsync(url)).scene,
): BuiltTerrainScene {
  const layout = map.terrainLayout;
  const occluders: THREE.Mesh[] = [];
  if (!layout) return { occluders, ready: Promise.resolve() };

  const surfaceByCell = new Map<string, TerrainSurface>();
  for (const s of layout.surfaces) surfaceByCell.set(s.cell, s);

  const crateEntries: { cell: string; pos: Position; height: number; fallback: THREE.Group; x: number; z: number }[] = [];

  for (const surface of layout.surfaces) {
    const pos = parseCellKey(surface.cell, map);
    if (!pos) continue;
    const { x, z } = cellWorldCenter(map, pos);

    if (surface.roughTerrain) {
      const marker = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 0.92),
        new THREE.MeshBasicMaterial({ color: 0x795035, transparent: true, opacity: 0.72, depthWrite: false }),
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x, elevationToWorldY(surface.elevationFeet) + 0.012, z);
      marker.userData.fogWorldPos = { x, z };
      group.add(marker);
      // Sinalização física do solo irregular, visível inclusive sob o alcance verde.
      const y = elevationToWorldY(surface.elevationFeet) + 0.03;
      const stripePoints = [
        -0.43, -0.08, -0.08, -0.43,
        -0.43, 0.36, 0.36, -0.43,
        0.08, 0.43, 0.43, 0.08,
      ];
      const points: THREE.Vector3[] = [];
      for (let i = 0; i < stripePoints.length; i += 2) {
        points.push(new THREE.Vector3(x + stripePoints[i], y, z + stripePoints[i + 1]));
      }
      const stripe = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: 0xf3c77c, transparent: true, opacity: 0.85 }),
      );
      stripe.userData.fogWorldPos = { x, z };
      group.add(stripe);
    }
    if (surface.kind === "ramp") {
      const rampEdge = layout.transitions.find(
        (edge) => edge.from === surface.cell && edge.mode === "ramp",
      );
      if (rampEdge) {
        const targetPos = parseCellKey(rampEdge.to, map);
        if (targetPos) {
          const targetElev = elevationAt(map, targetPos);
          const deltaH = elevationToWorldY(Math.max(1, targetElev - surface.elevationFeet));
          const wedge = makeRampWedge(deltaH, targetPos.x - pos.x, targetPos.y - pos.y);
          wedge.position.set(x, elevationToWorldY(surface.elevationFeet), z);
          wedge.userData.fogWorldPos = { x, z };
          group.add(wedge);
        }
      }
      continue;
    }

    if (surface.elevationFeet <= 0) continue;
    const height = elevationToWorldY(surface.elevationFeet);

    if (surface.kind === "crate-top") {
      const fb = makeCrateFallback(height);
      fb.position.set(x, 0, z);
      fb.userData.fogWorldPos = { x, z };
      group.add(fb);
      crateEntries.push({ cell: surface.cell, pos, height, fallback: fb, x, z });
    } else {
      const block = makeLedgeBlock(height, surface.elevationFeet >= 10);
      block.position.set(x, 0, z);
      block.userData.fogWorldPos = { x, z };
      group.add(block);
    }

    // Proxy sólido invisível para impedir cliques através de blocos/paredes verticais.
    const occluder = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, Math.max(0.05, height - 0.02), 0.96),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    occluder.position.set(x, (height - 0.02) / 2, z);
    occluder.userData.terrainOccluder = true;
    occluder.userData.surfaceCell = { ...pos };
    occluders.push(occluder);
    group.add(occluder);
  }

  // Degraus/apoios visuais explícitos nas faces escaláveis (subida).
  for (const edge of layout.transitions) {
    if (edge.mode !== "climb") continue;
    const fromPos = parseCellKey(edge.from, map);
    const toPos = parseCellKey(edge.to, map);
    if (!fromPos || !toPos) continue;
    const fromElev = elevationAt(map, fromPos);
    const toElev = elevationAt(map, toPos);
    if (toElev <= fromElev) continue;
    const { x, z } = cellWorldCenter(map, toPos);
    const rungs = makeClimbFaceRungs(
      elevationToWorldY(fromElev),
      elevationToWorldY(toElev),
      fromPos.x - toPos.x,
      fromPos.y - toPos.y,
    );
    rungs.position.set(x, 0, z);
    rungs.userData.fogWorldPos = { x, z };
    group.add(rungs);
  }

  // Aprimora caixotes com o GLTF KayKit calibrado exatamente para y = height (mantendo fallback se 404).
  const ready =
    crateEntries.length === 0
      ? Promise.resolve()
      : load(`${CARAVAN_ASSET_ROOT}/crate_A_big.gltf`)
          .then((source) => {
            if (!alive()) {
              disposeObject(source);
              return;
            }
            for (const entry of crateEntries) {
              const fitted = fitCrateGltfToHeight(source.clone(true), entry.height);
              if (!fitted) continue;
              fitted.position.set(entry.x, 0, entry.z);
              fitted.userData.fogWorldPos = { x: entry.x, z: entry.z };
              fitted.visible = entry.fallback.visible;
              group.remove(entry.fallback);
              disposeObject(entry.fallback);
              group.add(fitted);
            }
            disposeObject(source);
          })
          .catch(() => {
            // Mantém fallback de caixote calibrado exatamente na mesma altura lógica.
          });

  return { occluders, ready };
}
