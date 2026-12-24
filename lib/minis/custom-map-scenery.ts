import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  getMapPropEntry,
  type GmMapDoor,
  type GmMapProp,
  type GmMapVisualSpec,
  type MapPropCatalogEntry,
} from "@/lib/game/gm-campaign/map-draft";
import { elevationAt } from "@/lib/rules/terrain";
import type { ArenaMap, Position } from "@/lib/rules/types";
import { CARAVAN_ASSET_ROOT, fitSceneryAsset, type SceneryProp } from "./caravan-scenery";
import { disposeObject } from "./figure";
import { buildTerrainGeometry, elevationToWorldY } from "./terrain-scene";

type LoadAsset = (url: string) => Promise<THREE.Object3D>;

function parseCell(cell: string): Position | null {
  const m = /^(\d+),(\d+)$/.exec(cell);
  if (!m) return null;
  return { x: Number(m[1]), y: Number(m[2]) };
}

function cellWorld(width: number, height: number, pos: Position): { x: number; z: number } {
  return {
    x: pos.x + 0.5 - width / 2,
    z: pos.y + 0.5 - height / 2,
  };
}

function makePropFallback(entry: MapPropCatalogEntry, scale: number, rotRad: number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: entry.fallbackColor, roughness: 0.88 });
  const w = entry.footprintWidth * scale;
  const d = entry.footprintDepth * scale;
  const h = entry.maxHeight * scale;

  if (entry.fallbackShape === "tree") {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08 * scale, 0.12 * scale, h * 0.45, 7),
      new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.92 }),
    );
    trunk.position.y = h * 0.225;
    trunk.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.48, h * 0.72, 7), mat);
    canopy.position.y = h * 0.62;
    canopy.castShadow = true;
    group.add(trunk, canopy);
  } else if (entry.fallbackShape === "pillar") {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.34, w * 0.38, h, 10), mat);
    col.position.y = h / 2;
    col.castShadow = true;
    col.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.1, d * 0.86), mat);
    cap.position.y = h - 0.05;
    group.add(col, cap);
  } else if (entry.fallbackShape === "rock") {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mat);
    rock.scale.set(w, h, d);
    rock.position.y = h * 0.44;
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  } else if (entry.fallbackShape === "chest") {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.75, d), mat);
    base.position.y = h * 0.375;
    base.castShadow = true;
    base.receiveShadow = true;
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.03, h * 0.14, d * 1.03),
      new THREE.MeshStandardMaterial({ color: 0xd4a054, roughness: 0.5, metalness: 0.35 }),
    );
    trim.position.y = h * 0.72;
    group.add(base, trim);
  } else if (entry.fallbackShape === "fence") {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.72, d), mat);
    rail.position.y = h * 0.36;
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    box.position.y = h / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);
  }

  group.rotation.y = rotRad;
  return group;
}

function makeDoorMesh(door: GmMapDoor): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3f2d20, roughness: 0.88 });
  const leafColor =
    door.state === "secret"
      ? 0x6b3f82
      : door.state === "locked"
        ? 0x7c3b20
        : door.state === "open"
          ? 0x6e5235
          : 0x875832;
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.8 });

  // Batentes laterais
  for (const offset of [-0.44, 0.44]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.18, 0.2), frameMat);
    post.position.set(offset, 0.59, 0);
    post.castShadow = true;
    group.add(post);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.22), frameMat);
  lintel.position.set(0, 1.12, 0);
  lintel.castShadow = true;
  group.add(lintel);

  // Folha da porta (pivô no batente esquerdo para abrir a 82°)
  const pivot = new THREE.Group();
  pivot.position.set(-0.38, 0, 0);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.02, 0.11), leafMat);
  leaf.position.set(0.38, 0.51, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  pivot.add(leaf);

  if (door.state === "locked") {
    const lock = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xf0c36a, metalness: 0.5, roughness: 0.4 }),
    );
    lock.position.set(0.62, 0.5, 0);
    pivot.add(lock);
  }
  if (door.state === "open") {
    pivot.rotation.y = Math.PI * 0.46;
  }
  group.add(pivot);

  if (door.orientation === "v") {
    group.rotation.y = Math.PI / 2;
  }
  return group;
}

export interface BuiltCustomMapScenery {
  occluders: THREE.Mesh[];
  gridMaterial: THREE.LineBasicMaterial;
  ready: Promise<void>;
}

/**
 * Constrói a cena 3D completa de um mapa customizado da campanha:
 * piso contínuo, grade discreta, paredes por célula, portas, props KayKit CC0 com fallback
 * semântico imediato, terreno/verticalidade via `buildTerrainGeometry` e marcadores de spawn.
 */
export function buildCustomMapScenery(
  group: THREE.Group,
  visual: GmMapVisualSpec,
  compiledMap: ArenaMap,
  alive: () => boolean,
  load: LoadAsset = async (url) => (await new GLTFLoader().loadAsync(url)).scene,
): BuiltCustomMapScenery {
  const { width, height } = visual;

  // Base e moldura externa contínua (evita faixas pretas secas nas bordas do tabuleiro)
  const baseColor = new THREE.Color(visual.floorColor);
  const extendHex = visual.backgroundTransform?.extendEdgeColor ?? visual.floorColor;
  const outerColor = new THREE.Color(extendHex).multiplyScalar(
    visual.backgroundUrl ? 0.85 : 0.52,
  );
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(120, width * 8), Math.max(120, height * 8)),
    new THREE.MeshStandardMaterial({ color: outerColor, roughness: 0.98 }),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.06;
  outer.receiveShadow = true;
  group.add(outer);

  const rimColor = new THREE.Color(extendHex).multiplyScalar(0.32);
  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.36, 0.1, height + 0.36),
    new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.85 }),
  );
  rim.position.y = -0.055;
  rim.receiveShadow = true;
  group.add(rim);

  // Piso em células instanciadas com sutil variação tonal (serve de fallback instantâneo sob imagem)
  const cellGeo = new THREE.PlaneGeometry(0.996, 0.996);
  cellGeo.rotateX(-Math.PI / 2);
  const floorInst = new THREE.InstancedMesh(
    cellGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }),
    width * height,
  );
  const mat4 = new THREE.Matrix4();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const world = cellWorld(width, height, { x, y });
      floorInst.setMatrixAt(idx, mat4.makeTranslation(world.x, 0, world.z));
      const checker = (x + y) % 2 === 0 ? 1 : 0.93;
      const c = baseColor.clone().multiplyScalar(checker);
      floorInst.setColorAt(idx, c);
    }
  }
  floorInst.receiveShadow = true;
  group.add(floorInst);

  // Imagem de fundo (arte pura: nunca dita colisões, com ClampToEdge + extensão de borda sem faixas pretas)
  let bgReady: Promise<void> = Promise.resolve();
  if (visual.backgroundUrl) {
    const bgMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.02,
      transparent: true,
      opacity: 0,
    });
    const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), bgMat);
    bgPlane.rotation.x = -Math.PI / 2;
    bgPlane.position.y = 0.004;
    bgPlane.receiveShadow = true;
    group.add(bgPlane);

    const loader = new THREE.TextureLoader();
    loader.setWithCredentials(true);
    bgReady = new Promise<void>((resolve) => {
      loader.load(
        visual.backgroundUrl!,
        (texture) => {
          if (!alive()) {
            texture.dispose();
            resolve();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.wrapS = THREE.ClampToEdgeWrapping;
          texture.wrapT = THREE.ClampToEdgeWrapping;
          texture.center.set(0.5, 0.5);
          const tf = visual.backgroundTransform;
          const scale = Math.max(0.25, tf?.scale ?? 1);
          const offsetX = tf?.offsetX ?? 0;
          const offsetY = tf?.offsetY ?? 0;
          const rotationDeg = tf?.rotationDeg ?? 0;
          texture.repeat.set(1 / scale, 1 / scale);
          texture.offset.set(-offsetX / width, offsetY / height);
          texture.rotation = (rotationDeg * Math.PI) / 180;
          texture.needsUpdate = true;

          bgMat.map = texture;
          bgMat.opacity = 1;
          bgMat.transparent = false;
          bgMat.needsUpdate = true;
          resolve();
        },
        undefined,
        () => {
          // Mantém o piso estilizado se a imagem ainda não puder ser carregada.
          resolve();
        },
      );
    });
  }

  // Grade discreta
  const gridPoints: number[] = [];
  for (let x = 0; x <= width; x += 1) {
    gridPoints.push(x - width / 2, 0.008, -height / 2, x - width / 2, 0.008, height / 2);
  }
  for (let y = 0; y <= height; y += 1) {
    gridPoints.push(-width / 2, 0.008, y - height / 2, width / 2, 0.008, y - height / 2);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
  const gridMaterial = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.2,
  });
  const gridLines = new THREE.LineSegments(gridGeo, gridMaterial);
  group.add(gridLines);

  // Paredes (excluindo células ocupadas por portas para não sobrepor a folha)
  const doorCellSet = new Set(visual.doors.map((d) => d.cell));
  const wallGeo = new THREE.BoxGeometry(0.96, 1.15, 0.96);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.92 });
  const wallCapGeo = new THREE.BoxGeometry(0.98, 0.08, 0.98);
  const wallCapMat = new THREE.MeshStandardMaterial({ color: 0x57483b, roughness: 0.86 });
  for (const cell of visual.walls) {
    if (doorCellSet.has(cell)) continue;
    const pos = parseCell(cell);
    if (!pos) continue;
    const world = cellWorld(width, height, pos);
    const block = new THREE.Mesh(wallGeo, wallMat);
    block.position.set(world.x, 0.575, world.z);
    block.userData.fogWorldPos = { x: world.x, z: world.z };
    block.castShadow = true;
    block.receiveShadow = true;
    const cap = new THREE.Mesh(wallCapGeo, wallCapMat);
    cap.position.set(world.x, 1.15, world.z);
    cap.userData.fogWorldPos = { x: world.x, z: world.z };
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(block, cap);
  }

  // Portas
  for (const door of visual.doors) {
    const pos = parseCell(door.cell);
    if (!pos) continue;
    const world = cellWorld(width, height, pos);
    const mesh = makeDoorMesh(door);
    mesh.position.set(world.x, 0, world.z);
    mesh.userData.fogWorldPos = { x: world.x, z: world.z };
    group.add(mesh);
  }

  // Terreno / Elevações (reutiliza 100% do buildTerrainGeometry de terrain-scene.ts!)
  let occluders: THREE.Mesh[] = [];
  let terrainReady: Promise<void> = Promise.resolve();
  if (compiledMap.terrainLayout) {
    const terrainGroup = new THREE.Group();
    group.add(terrainGroup);
    const builtTerrain = buildTerrainGeometry(terrainGroup, compiledMap, alive, load);
    occluders = builtTerrain.occluders;
    terrainReady = builtTerrain.ready;
  }

  // Marcadores de spawn (apenas na visão do editor/GM)
  for (const sp of visual.spawns) {
    const pos = parseCell(sp.cell);
    if (!pos) continue;
    const world = cellWorld(width, height, pos);
    const y = elevationToWorldY(elevationAt(compiledMap, pos));
    const color = sp.kind === "party" ? 0x38bdf8 : sp.kind === "enemy" ? 0xf97316 : 0xa3e635;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.34, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(world.x, y + 0.025, world.z);
    ring.userData.fogWorldPos = { x: world.x, z: world.z };
    group.add(ring);
  }

  // Props KayKit CC0 com fallback imediato e substituição assíncrona sem bloqueio
  const propEntries: Array<{
    prop: GmMapProp;
    catalog: MapPropCatalogEntry;
    spec: SceneryProp;
    yBase: number;
    fallback: THREE.Group;
  }> = [];

  for (const prop of visual.props) {
    const pos = parseCell(prop.cell);
    if (!pos) continue;
    const catalog = getMapPropEntry(prop.kind);
    const world = cellWorld(width, height, pos);
    const yBase = elevationToWorldY(elevationAt(compiledMap, pos));
    const yaw = (prop.rotationDeg * Math.PI) / 180;
    const fallback = makePropFallback(catalog, prop.scale, yaw);
    fallback.position.set(world.x, yBase, world.z);
    fallback.userData.fogWorldPos = { x: world.x, z: world.z };
    group.add(fallback);

    const spec: SceneryProp = {
      asset: catalog.asset,
      x: world.x,
      z: world.z,
      width: catalog.footprintWidth * prop.scale,
      depth: catalog.footprintDepth * prop.scale,
      maxHeight: catalog.maxHeight * prop.scale,
      yaw,
      ...(prop.blocksMovement ? { blockedCell: prop.cell } : {}),
    };
    propEntries.push({ prop, catalog, spec, yBase, fallback });
  }

  const uniqueAssets = [...new Set(propEntries.map((e) => e.catalog.asset))];
  const propsReady = Promise.all(
    uniqueAssets.map(async (asset) => {
      try {
        const source = await load(`${CARAVAN_ASSET_ROOT}/${asset}`);
        if (!alive()) {
          disposeObject(source);
          return;
        }
        for (const entry of propEntries.filter((e) => e.catalog.asset === asset)) {
          const fitted = fitSceneryAsset(source.clone(true), entry.spec);
          if (!fitted) continue;
          fitted.position.y = entry.yBase + 0.012;
          fitted.visible = entry.fallback.visible;
          group.remove(entry.fallback);
          disposeObject(entry.fallback);
          group.add(fitted);
        }
        disposeObject(source);
      } catch {
        // Mantém o fallback geométrico semântico se um ativo não carregar.
      }
    }),
  ).then(() => undefined);

  return {
    occluders,
    gridMaterial,
    ready: Promise.all([terrainReady, propsReady, bgReady]).then(() => undefined),
  };
}
