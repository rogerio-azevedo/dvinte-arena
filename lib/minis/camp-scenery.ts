import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ArenaMap } from "@/lib/rules/types";
import { CARAVAN_ASSET_ROOT, fitSceneryAsset, type SceneryProp } from "./caravan-scenery";
import { disposeObject } from "./figure";
import { groundUvTransform } from "./campaign-ground";

export const CAMP_NIGHT_PRESET = "camp-night" as const;

const CAMP_WIDTH = 16;
const CAMP_HEIGHT = 11;
const CAMPFIRE_CELL_KEY = "7,5";

export interface CampFireFlickerHandle {
  light: THREE.PointLight;
  flames: THREE.Mesh[];
  embers: THREE.MeshStandardMaterial;
  baseIntensity: number;
}

export function matchesCampNightPreset(map: ArenaMap): boolean {
  return (
    map.width === CAMP_WIDTH &&
    map.height === CAMP_HEIGHT &&
    map.walls.includes(CAMPFIRE_CELL_KEY)
  );
}

const world = (x: number, y: number) => ({
  x: x + 0.5 - CAMP_WIDTH / 2,
  z: y + 0.5 - CAMP_HEIGHT / 2,
});

function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const CAMP_WALL_PROPS: SceneryProp[] = [
  { asset: "barrel.gltf", ...world(4, 4), width: 0.78, depth: 0.78, maxHeight: 0.72, yaw: 0.3, blockedCell: "4,4" },
  { asset: "crate_A_big.gltf", ...world(11, 4), width: 0.82, depth: 0.82, maxHeight: 0.76, yaw: -0.25, blockedCell: "11,4" },
  { asset: "sack.gltf", ...world(4, 7), width: 0.84, depth: 0.84, maxHeight: 0.55, yaw: 0.6, blockedCell: "4,7" },
  { asset: "rock_single_A.gltf", ...world(10, 7), width: 0.86, depth: 0.86, maxHeight: 0.66, yaw: 0.4, blockedCell: "10,7" },
  { asset: "rock_single_B.gltf", ...world(2, 2), width: 0.88, depth: 0.88, maxHeight: 0.74, yaw: 0.8, blockedCell: "2,2" },
  { asset: "rock_single_C.gltf", ...world(13, 2), width: 0.88, depth: 0.88, maxHeight: 0.72, yaw: -0.5, blockedCell: "13,2" },
  { asset: "barrel.gltf", ...world(13, 8), width: 0.8, depth: 0.8, maxHeight: 0.7, yaw: 1.1, blockedCell: "13,8" },
];

export function campNightFoliage(): SceneryProp[] {
  const out: SceneryProp[] = [];
  const rnd = random(6311);
  // Dense dark forest perimeter outside the 16x11 playable clearing
  for (let i = 0; i < 36; i += 1) {
    const side = i % 4;
    let x: number;
    let z: number;
    if (side === 0) {
      // North treeline (where shadows & branch snaps emerge!)
      x = -9.6 + Math.floor(i / 4) * 2.35 + (rnd() - 0.5) * 0.7;
      z = -6.85 - rnd() * 1.3;
    } else if (side === 1) {
      // South treeline
      x = -9.4 + Math.floor(i / 4) * 2.35 + (rnd() - 0.5) * 0.7;
      z = 6.95 + rnd() * 1.2;
    } else if (side === 2) {
      // West treeline
      x = -9.4 - rnd() * 1.1;
      z = -5.2 + Math.floor(i / 4) * 1.35 + (rnd() - 0.5) * 0.5;
    } else {
      // East treeline
      x = 9.4 + rnd() * 1.1;
      z = -5.2 + Math.floor(i / 4) * 1.35 + (rnd() - 0.5) * 0.5;
    }
    out.push({
      asset: i % 2 === 0 ? "tree_single_A.gltf" : "tree_single_B.gltf",
      x,
      z,
      width: 1.9,
      depth: 1.9,
      maxHeight: 2.9 + rnd() * 0.8,
      yaw: rnd() * Math.PI * 2,
    });
  }
  return out;
}

function buildProceduralCampfire(): { group: THREE.Group; handle: CampFireFlickerHandle } {
  const group = new THREE.Group();
  const center = world(7, 5);
  group.position.set(center.x, 0.01, center.z);
  group.userData.fogWorldPos = { x: center.x, z: center.z };

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x514c48, roughness: 0.96 });
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
    stone.scale.set(1.2, 0.65, 1.0);
    stone.position.set(Math.cos(angle) * 0.36, 0.055, Math.sin(angle) * 0.36);
    stone.rotation.y = angle;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Ash & glowing ember bed
  const embers = new THREE.MeshStandardMaterial({
    color: 0x3b170b,
    emissive: 0xff4d14,
    emissiveIntensity: 1.4,
    roughness: 0.9,
  });
  const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.05, 10), embers);
  bed.position.y = 0.03;
  group.add(bed);

  // Crossed firewood logs
  const logMat = new THREE.MeshStandardMaterial({ color: 0x4b3120, roughness: 0.95 });
  for (let i = 0; i < 4; i += 1) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 0.56, 7), logMat);
    log.rotation.z = Math.PI / 2 - 0.28;
    log.rotation.y = (i * Math.PI) / 2 + 0.3;
    log.position.y = 0.1;
    log.castShadow = true;
    group.add(log);
  }

  // Stylized multi-layered flame cones
  const flames: THREE.Mesh[] = [];
  const flameSpecs = [
    { r: 0.14, h: 0.42, color: 0xff5a18, y: 0.25, x: 0, z: 0, opacity: 0.9 },
    { r: 0.095, h: 0.34, color: 0xffa629, y: 0.23, x: 0.04, z: -0.03, opacity: 0.92 },
    { r: 0.065, h: 0.24, color: 0xffe484, y: 0.19, x: -0.03, z: 0.02, opacity: 0.95 },
  ];
  for (const spec of flameSpecs) {
    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: spec.opacity,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(spec.r, spec.h, 6), mat);
    cone.position.set(spec.x, spec.y, spec.z);
    cone.raycast = () => {};
    group.add(cone);
    flames.push(cone);
  }

  // Warm flickering campfire PointLight illuminating the clearing!
  const light = new THREE.PointLight(0xff8e3c, 11.5, 11.5, 1.5);
  light.position.set(0, 1.05, 0);
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  light.shadow.bias = -0.002;
  group.add(light);

  return {
    group,
    handle: { light, flames, embers, baseIntensity: 11.5 },
  };
}

function buildCampBedrolls(): THREE.Group {
  const group = new THREE.Group();
  const matRoll = new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.95 });
  const matBlanket = new THREE.MeshStandardMaterial({ color: 0x7a4f34, roughness: 0.94 });
  const matBlanketAlt = new THREE.MeshStandardMaterial({ color: 0x5f4632, roughness: 0.94 });
  const spots = [
    { x: 5, y: 5, yaw: 0.12 },
    { x: 9, y: 5, yaw: -0.1 },
    { x: 7, y: 7, yaw: Math.PI / 2 },
    { x: 6, y: 7, yaw: Math.PI / 2 + 0.15 },
    { x: 8, y: 7, yaw: Math.PI / 2 - 0.14 },
    { x: 5, y: 6, yaw: 0.25 },
  ];
  spots.forEach((spot, index) => {
    const p = world(spot.x, spot.y);
    const roll = new THREE.Group();
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.035, 0.46),
      index % 2 === 0 ? matBlanket : matBlanketAlt,
    );
    mat.position.y = 0.02;
    mat.receiveShadow = true;
    mat.raycast = () => {};
    const pillow = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.44, 7), matRoll);
    pillow.rotation.x = Math.PI / 2;
    pillow.position.set(-0.33, 0.065, 0);
    pillow.raycast = () => {};
    roll.add(mat, pillow);
    roll.position.set(p.x, 0, p.z);
    roll.rotation.y = spot.yaw;
    roll.userData.fogWorldPos = { x: p.x, z: p.z };
    group.add(roll);
  });
  return group;
}

function buildCampSeatingLogs(): THREE.Group {
  const group = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4c3422, roughness: 0.96 });
  const cutMat = new THREE.MeshStandardMaterial({ color: 0x8f6b47, roughness: 0.9 });
  // Rustic sitting logs placed just behind the inner campfire ring spots (non-blocking, non-raycastable)
  const logs = [
    { x: 6, y: 4, offsetX: -0.22, offsetZ: -0.22, yaw: Math.PI / 4, len: 0.86 },
    { x: 8, y: 4, offsetX: 0.22, offsetZ: -0.22, yaw: -Math.PI / 4, len: 0.86 },
    { x: 6, y: 6, offsetX: -0.22, offsetZ: 0.22, yaw: -Math.PI / 4, len: 0.86 },
    { x: 8, y: 6, offsetX: 0.22, offsetZ: 0.22, yaw: Math.PI / 4, len: 0.86 },
  ];
  for (const spec of logs) {
    const p = world(spec.x, spec.y);
    const logGroup = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, spec.len, 8), barkMat);
    trunk.rotation.z = Math.PI / 2;
    trunk.position.y = 0.11;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    trunk.raycast = () => {};
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(0.11, 8), cutMat);
      cap.position.set((side * spec.len) / 2, 0.11, 0);
      cap.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      cap.raycast = () => {};
      logGroup.add(cap);
    }
    logGroup.add(trunk);
    logGroup.position.set(p.x + spec.offsetX, 0, p.z + spec.offsetZ);
    logGroup.rotation.y = spec.yaw;
    logGroup.userData.fogWorldPos = { x: p.x, z: p.z };
    group.add(logGroup);
  }
  return group;
}

function fallbackProp(spec: SceneryProp): THREE.Group {
  const group = new THREE.Group();
  const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.96 });
  if (spec.blockedCell) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.85, spec.maxHeight * 0.72, spec.depth * 0.85),
      mat(spec.asset.includes("rock") ? 0x4c4d52 : 0x5e422c),
    );
    mesh.position.y = spec.maxHeight * 0.36;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  } else {
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.16), mat(0x3a2a1e));
    trunk.position.y = 0.475;
    trunk.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.85, 6), mat(0x1f3624));
    canopy.position.y = 1.52;
    canopy.castShadow = true;
    group.add(trunk, canopy);
  }
  group.position.set(spec.x, 0, spec.z);
  group.userData.fogWorldPos = { x: spec.x, z: spec.z };
  group.userData.fogPerimeter = !spec.blockedCell;
  return group;
}

/**
 * Updates the flickering campfire light and subtle flame sway each animation frame.
 */
export function updateCampFireFlicker(
  handle: CampFireFlickerHandle,
  timeSec: number,
  reducedMotion: boolean,
  lit = true,
): void {
  if (!lit) {
    handle.light.intensity = 0;
    handle.embers.emissiveIntensity = 0.04;
    for (const flame of handle.flames) {
      flame.visible = false;
    }
    return;
  }
  for (const flame of handle.flames) {
    flame.visible = true;
  }
  if (reducedMotion) {
    handle.light.intensity = handle.baseIntensity;
    handle.embers.emissiveIntensity = 1.35;
    return;
  }
  const wave =
    Math.sin(timeSec * 7.3) * 0.08 +
    Math.sin(timeSec * 13.7 + 1.1) * 0.05 +
    Math.sin(timeSec * 23.1) * 0.025;
  handle.light.intensity = handle.baseIntensity * (1 + wave);
  handle.embers.emissiveIntensity = 1.35 + wave * 1.4;
  handle.flames.forEach((flame, index) => {
    const phase = timeSec * (8.5 + index * 2.9) + index * 1.7;
    flame.scale.set(
      1 + Math.sin(phase * 0.9) * 0.08,
      1 + Math.sin(phase) * 0.16,
      1 + Math.cos(phase * 0.8) * 0.08,
    );
    flame.rotation.y = phase * 0.35;
  });
}

type LoadProp = (url: string) => Promise<THREE.Object3D>;

export function buildCampNightScenery(
  group: THREE.Group,
  alive: () => boolean,
  load: LoadProp = async (url) => (await new GLTFLoader().loadAsync(url)).scene,
  loadGround: (url: string) => Promise<THREE.Texture> = (url) => new THREE.TextureLoader().loadAsync(url),
): { flicker: CampFireFlickerHandle; ready: Promise<void> } {
  // Deep moonlit forest floor surrounding the board
  const outerMat = new THREE.MeshStandardMaterial({ color: 0x161f18, roughness: 0.98 });
  const outerFloor = new THREE.Mesh(new THREE.PlaneGeometry(768, 768), outerMat);
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.02;
  outerFloor.receiveShadow = true;
  outerFloor.raycast = () => {};
  outerFloor.name = "camp-ground-texture";
  group.add(outerFloor);

  // Tile clearing with subtle earth clearing around the fire fading to dark forest grass
  const cellGeo = new THREE.PlaneGeometry(0.998, 0.998);
  cellGeo.rotateX(-Math.PI / 2);
  const tiles = new THREE.InstancedMesh(
    cellGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.96 }),
    CAMP_WIDTH * CAMP_HEIGHT,
  );
  const rnd = random(7741);
  const clearingEarth = [0x3d3225, 0x382d22, 0x423526];
  const forestGrass = [0x212e21, 0x1d291e, 0x253324, 0x1a261c];
  const mat4 = new THREE.Matrix4();
  for (let y = 0; y < CAMP_HEIGHT; y += 1) {
    for (let x = 0; x < CAMP_WIDTH; x += 1) {
      const p = world(x, y);
      tiles.setMatrixAt(y * CAMP_WIDTH + x, mat4.makeTranslation(p.x, 0.002, p.z));
      const distFromFire = Math.hypot(x - 7, y - 5);
      const palette = distFromFire < 3.1 ? clearingEarth : forestGrass;
      const color = new THREE.Color(palette[Math.floor(rnd() * palette.length)]!);
      if (distFromFire >= 3.1 && distFromFire < 4.5) {
        color.lerp(new THREE.Color(0x362d22), 0.35);
      }
      tiles.setColorAt(y * CAMP_WIDTH + x, color);
    }
  }
  tiles.receiveShadow = true;
  tiles.raycast = () => {};
  group.add(tiles);

  // Same photoreal top-down clearing as the Arena. Scale it beyond the 16×11
  // playable board so the forest/rock border sits beneath the perimeter props.
  // Keep the procedural floor until the image is loaded; lighting and fog are
  // unchanged because the texture uses a shadow-receiving standard material.
  const groundReady = Promise.resolve().then(() => loadGround("/maps/clareira.jpg")).then((texture) => {
    if (!alive()) {
      texture.dispose();
      return;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
    const uv = groundUvTransform(24, 18);
    texture.repeat.set(uv.repeatX, uv.repeatY);
    texture.offset.set(uv.offsetX, uv.offsetY);
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    outerMat.map = texture;
    outerMat.color.set(0xffffff);
    outerMat.needsUpdate = true;
    outerFloor.position.y = 0.001;
    group.remove(tiles);
    disposeObject(tiles);
  }).catch(() => {
    // Preserve the old playable clearing if the texture fails to load.
  });

  // Campfire + bedrolls + rustic sitting logs
  const { group: fireGroup, handle: flicker } = buildProceduralCampfire();
  group.add(fireGroup, buildCampBedrolls(), buildCampSeatingLogs());

  // Props + forest ring
  const entries = [...CAMP_WALL_PROPS, ...campNightFoliage()].map((spec) => ({
    spec,
    fallback: fallbackProp(spec),
  }));
  for (const entry of entries) group.add(entry.fallback);

  const urls = [...new Set(entries.map((e) => e.spec.asset))];
  const propsReady = Promise.all(
    urls.map(async (asset) => {
      try {
        const source = await load(`${CARAVAN_ASSET_ROOT}/${asset}`);
        if (!alive()) {
          disposeObject(source);
          return;
        }
        for (const entry of entries.filter((e) => e.spec.asset === asset)) {
          const fitted = fitSceneryAsset(source.clone(true), entry.spec);
          if (!fitted) continue;
          fitted.visible = entry.fallback.visible;
          group.remove(entry.fallback);
          disposeObject(entry.fallback);
          group.add(fitted);
        }
      } catch {
        // Keep primitive fallback silently.
      }
    }),
  ).then(() => undefined);

  return { flicker, ready: Promise.all([propsReady, groundReady]).then(() => undefined) };
}
